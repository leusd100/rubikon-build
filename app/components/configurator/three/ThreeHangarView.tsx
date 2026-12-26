'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import type { HangarDomainModel } from '../../../lib/configurator/domainModel';
import { buildThreeScene } from '../../../lib/configurator/threeSceneModel';
import { LAYER_DURATION_MS, layerStartOffsetMs } from '../../../lib/configurator/buildUpSequence';
import { hasLayerSettled } from '../../../lib/configurator/layerLifecycle';
import { MATERIALS } from './materials';
import { inkRibPitchM } from './envelopePanelGeometry';
import { FitOrthographicCamera } from './FitOrthographicCamera';
import { useLayerLifecycle } from '../useLayerLifecycle';
import { ScaleFigure } from './ScaleFigure';
import { AnimatedStrut, Footing, Panel, SettlingSlab, StaticStrut } from './StructureMeshes';
import { EnvelopeOutline, EnvelopePanel, Gable, GateLeaf, RidgeCap } from './EnvelopeMeshes';
import { ContactShade, SceneLighting } from './SceneLighting';
import {
  ContextLossRecovery,
  InvalidateOnChange,
  MaterialColorSync,
  MaterialOpacityDriver,
  SharedResourceRelease,
  TestRenderSyncAPI,
} from './SceneEffects';

// Own the renderer and layer timing here, shared with the SVG view through useLayerLifecycle.
// Meshes consume ThreeSceneModel. SceneEffects runs inside Canvas to access the active renderer.

export function ThreeHangarView({
  domain,
  shadows = true,
  maxDpr = 2,
  shadowMapSize = 1024,
  wallColor,
  roofColor,
  wallSandwichColor,
  roofSandwichColor,
  showScaleFigure = false,
  bottomInsetPx = 0,
  topInsetPx = 0,
}: Readonly<{
  domain: HangarDomainModel;
  shadows?: boolean;
  maxDpr?: number;
  /** SceneLighting reallocates the shadow map when switching between embedded and fullscreen quality. */
  shadowMapSize?: number;
  /** Height of the overlay band along the canvas's bottom edge, measured by the readout that
   *  draws it. Framing only — see `FitOrthographicCamera`. */
  bottomInsetPx?: number;
  /** How far down the canvas the actions laid on it reach (10.10, /angary's sheet). Framing only, as `bottomInsetPx`. */
  topInsetPx?: number;
  /** Render presets default to the base palette in materials.ts. */
  wallColor?: string;
  roofColor?: string;
  /** A sandwich panel's own colours (/angary's sheet, 10.10); unset, the panel wears the profiled sheet's */
  wallSandwichColor?: string;
  roofSandwichColor?: string;
  /** Phase 3C optional scale reference — off by default (brief §6: "do not clutter the scene"). */
  showScaleFigure?: boolean;
}>) {
  const scene = useMemo(() => buildThreeScene(domain), [domain]);
  const { visible, building } = scene;
  // the profiled sheet's ribs drawn a step apart that keeps them a texture at this building's size (envelopePanelGeometry)
  const ribPitchM = inkRibPitchM(Math.max(building.footprint.widthM, building.footprint.lengthM));
  const interiorPoint = useMemo(
    () =>
      new THREE.Vector3(
        building.footprint.widthM / 2,
        building.heights.eaveM / 2,
        building.footprint.lengthM / 2,
      ),
    [building],
  );
  // The slab's plane is the ground line and its material grows DOWN from it, so its interior reference sits below
  // grade. Memoised (10.10): built inline, it re-placed the slab — and now its outline — on every render.
  const slabInteriorPoint = useMemo(
    () => new THREE.Vector3(building.footprint.widthM / 2, -building.slab.thicknessM * 2, building.footprint.lengthM / 2),
    [building],
  );

  // Standing just outside the front face, centred on the first gate if one is configured
  // (the natural "someone walking up to the building" framing) — else centred on the front
  // facade. Never part of `scene.bounds` (computed upstream in threeSceneModel.ts from the
  // building's own geometry only), so this can never affect camera framing — same "staging, not
  // the object" rule the ground plane already follows.
  const scaleFigurePosition = useMemo<[number, number, number]>(() => {
    // Explicitly the first GATE, not the first opening: with a door present the door can be
    // opening 0, and a human figure scaled against a 1 m door instead of the 4 m gate reads wrong.
    const firstOpening = building.openings.find((o) => o.kind === 'gate') ?? building.openings[0];
    const x = firstOpening ? firstOpening.rect.xM + firstOpening.rect.widthM / 2 : building.footprint.widthM / 2;
    const FIGURE_STANDOFF_M = 1.4; // clear of the slab/gate recess, reads as standing in front of it
    return [x, 0, -FIGURE_STANDOFF_M];
  }, [building]);

  // The build-up lifecycle, reused verbatim from the SVG renderer (same hook, same timing table —
  // see the module doc). Seven layers, matching buildUpSequence.ts's BUILD_LAYER_ORDER exactly.
  //
  // Phase 3D: `visible.slab` OR `visible.footings` — never both, per deriveFoundationVisibility in
  // threeSceneModel.ts, but this ONE layer still has to track "is the foundation in scope at all",
  // the same question it always answered, regardless of which representation ends up rendering.
  // Keying it to `visible.slab` alone (as before Phase 3D, when that was the only representation)
  // silently stopped the whole foundation layer from ever mounting for isolated footings — caught
  // live, not hypothetical: footings simply never appeared under any camera angle before this fix.
  const foundation = useLayerLifecycle(visible.slab || visible.footings, LAYER_DURATION_MS.foundation, layerStartOffsetMs('foundation'));
  const columns = useLayerLifecycle(visible.frame, LAYER_DURATION_MS.columns, layerStartOffsetMs('columns'));
  const rafters = useLayerLifecycle(visible.frame, LAYER_DURATION_MS.rafters, layerStartOffsetMs('rafters'));
  const girts = useLayerLifecycle(visible.frame, LAYER_DURATION_MS.purlins, layerStartOffsetMs('purlins'));
  const walls = useLayerLifecycle(visible.walls, LAYER_DURATION_MS.walls, layerStartOffsetMs('walls'));
  const roof = useLayerLifecycle(visible.roof, LAYER_DURATION_MS.roof, layerStartOffsetMs('roof'));
  const gateLayer = useLayerLifecycle(visible.gates, LAYER_DURATION_MS.gates, layerStartOffsetMs('gates'));

  // Whether the build-up has caught up with the configuration: every layer at rest on the side its scope asks for. On
  // the canvas's wrapper as `data-build-up` (12.10), the one moment a test can wait for instead of guessing a
  // transition's length in wall time. A transition ends on its lifecycle timer, and the frame that end asks for comes
  // whenever the browser next hands one out: under software WebGL, seconds after a 250 ms roof transition began
  // (configurator-3d-buildup.spec.ts, its idle tests).
  const buildUpSettled =
    hasLayerSettled(foundation.phase, visible.slab || visible.footings) &&
    hasLayerSettled(columns.phase, visible.frame) &&
    hasLayerSettled(rafters.phase, visible.frame) &&
    hasLayerSettled(girts.phase, visible.frame) &&
    hasLayerSettled(walls.phase, visible.walls) &&
    hasLayerSettled(roof.phase, visible.roof) &&
    hasLayerSettled(gateLayer.phase, visible.gates);

  // Shadow-caster policy — a real budget decision, measured rather than assumed. Casting from
  // every mesh doubled the frame cost (175 draw calls at maximum dimensions against a 120 budget),
  // because each caster is drawn again in the shadow pass. Casting is therefore restricted to the
  // meshes that actually define the silhouette on the ground:
  //   • roof + gable ends always cast — together they ARE the building's outline;
  //   • side walls never cast — they sit directly under the eaves, so their shadow falls inside
  //     the roof's own and removing them changes nothing on screen;
  //   • the primary frame casts ONLY when there is no roof over it, which is both the cheap option
  //     and the physically honest one: an enclosed frame casts nothing outside the building. It is
  //     also the state where those shadows matter most, since ground shadows are doing much of the
  //     work of separating the portal frames in the frame-only view.
  const frameCastsShadow = shadows && roof.phase === 'hidden';
  const envelopeCastsShadow = shadows;

  // Phase 3E: the centre support column mounts on the SAME `columns` layer as the external ones —
  // one "columns arrive" moment, not a second one. The truss's bottom chord + webs mount on the
  // SAME `rafters` layer as the top chord (frame.leftRafter/rightRafter, role 'rafter') — a real
  // truss is erected as one assembled unit, not staggered chord-then-web, so it should arrive as
  // one visual moment too. Neither is a new BuildLayer (brief §14's own "prefer grouping over
  // exploding the FSM").
  const columnStruts = scene.struts.filter((s) => s.role === 'column' || s.role === 'internal-column');
  const rafterStruts = scene.struts.filter((s) => s.role === 'rafter' || s.role === 'truss-chord' || s.role === 'truss-web');
  // Phase 3E: wall bracing mounts on the SAME `girts` layer/phase — both are the same "secondary
  // steel, always present, not a user control" kind of thing (brief §11). So do the roof purlins
  // and the roof bracing (03.10, role `purlin` / `brace`).
  const girtStruts = scene.struts.filter((s) => s.role === 'girt' || s.role === 'purlin' || s.role === 'brace');
  // Phase 3F: matched against BOTH cladding-system variants — see MaterialKey's own doc comment
  // in threeSceneModel.ts for why `wall`/`roof` split into `-profiled`/`-sandwich`.
  // Memoised on the scene (10.10): the outlines (EnvelopeOutline) are computed from these, once per configuration
  const wallPanels = useMemo(() => scene.panels.filter((p) => p.material === 'wall-profiled' || p.material === 'wall-sandwich'), [scene]);
  const roofPanels = useMemo(() => scene.panels.filter((p) => p.material === 'roof-profiled' || p.material === 'roof-sandwich'), [scene]);

  // A renderer that could not be made, or a context lost for good (27.10, GL-02/GL-03): thrown while rendering this
  // component, inside ThreeErrorBoundary, so it ends as any renderer failure does — on the drawing (HangarPreviewModes).
  // Not thrown inside the Canvas: R3F's own boundary passes what it catches to reportError, an uncaught error.
  const [failure, setFailure] = useState<Error | null>(null);
  // The renderer R3F would make from props, with the same parameters — made here so its failure is seen. R3F builds it in
  // an async setup with no catch: three's «Error creating WebGL context» was an unhandled rejection, no boundary saw it,
  // and the field stayed empty. On failure the setup is left waiting rather than given nothing (R3F would then make a
  // renderer of its own, and throw the same way); it goes with the Canvas. Made once: the setup awaits this, and a render
  // of the Canvas in that pause would set up again, and ask for a second renderer on the same canvas.
  const renderer = useRef<THREE.WebGLRenderer | null>(null);
  const createRenderer = useCallback(async (defaults: THREE.WebGLRendererParameters) => {
    try {
      renderer.current ??= new THREE.WebGLRenderer({ ...defaults, antialias: true, preserveDrawingBuffer: true, alpha: true });
      return renderer.current;
    } catch (error) {
      setFailure(error instanceof Error ? error : new Error(String(error)));
      return new Promise<never>(() => {});
    }
  }, []);
  if (failure) throw failure;

  return (
    <Canvas
      // No sizing class here: R3F puts inline `width/height: 100%` on its own wrapper div, which
      // wins over any stylesheet rule. The Canvas fills the sized `.hc-preview-canvas` element
      // that HangarPreviewModes provides instead.
      orthographic
      frameloop="demand"
      // 'percentage' (PCFShadowMap), not `true`: R3F's default asks for PCFSoftShadowMap, which three 0.185 deprecates
      // and quietly replaces with PCF anyway — with a console warning on every switch to 3D (03.10). Same shadows.
      shadows={shadows ? 'percentage' : false}
      dpr={[1, maxDpr]}
      // Transparent (10.10): the page's own field shows through — /angary's sheet, the research card, the expanded
      // view — so the 3D sits on the same dark field as the line drawings beside it, in both themes (materials.ts)
      gl={createRenderer}
      // No tone mapping (10.10): ACES shifted the steel's hues and flattened the lid against the walls; with the light
      // tuned for it, the surfaces keep the values materials.ts gives them and the ink stays the drawings' own colours
      flat
      // The canvas is decorative: the controls and summary remain the canonical description of the
      // configuration, and HangarPreviewModes supplies the accessible text alternative.
      aria-hidden="true"
      data-build-up={buildUpSettled ? 'settled' : 'running'}
    >
      <FitOrthographicCamera scene={scene} bottomInsetPx={bottomInsetPx} topInsetPx={topInsetPx} />
      <InvalidateOnChange scene={scene} />
      <ContextLossRecovery onLost={setFailure} />
      <SharedResourceRelease />
      <TestRenderSyncAPI />
      <SceneLighting scene={scene} shadows={shadows} shadowMapSize={shadowMapSize} />
      {/* Phase 3F: 'wall-profiled'/'roof-profiled' default colours are the same values the old
          bare 'wall'/'roof' keys used — both cladding-system variants of each share one default
          colour by design (materialPresets.ts's own DEFAULT_WALL_PRESET/DEFAULT_ROOF_PRESET). */}
      <MaterialColorSync
        wallColor={wallColor ?? MATERIALS['wall-profiled'].color}
        roofColor={roofColor ?? MATERIALS['roof-profiled'].color}
        wallSandwichColor={wallSandwichColor}
        roofSandwichColor={roofSandwichColor}
      />

      {/* Opacity drivers — one per material key that animates by fade rather than growth. Always
          mounted (cheap: no geometry, and useFrame only runs on already-invalidated frames — see
          useBuildProgress.ts), so a layer's fade starts the instant its phase changes without
          waiting for a remount. */}
      <MaterialOpacityDriver materialKey="slab" layer={foundation} />
      {/* Phase 3D.1: the isolated footing's pedestal now wears its own material (`footing`, item 6
          — see materials.ts) rather than reusing `slab`, so it needs its own driver on the SAME
          `foundation` layer to keep fading in lockstep with the pad beside it and the slab it
          alternates with — two drivers on one layer, not a second animation system. */}
      <MaterialOpacityDriver materialKey="footing" layer={foundation} />
      <MaterialOpacityDriver materialKey="frame-secondary" layer={girts} />
      <MaterialOpacityDriver materialKey="brace" layer={girts} />
      {/* Phase 3F: one driver per cladding-system variant — only one of each pair is ever actually
          rendered (see MaterialKey's own doc comment), but both need to stay in lockstep with
          `walls`/`roof`'s build-up phase regardless of which is active, same reasoning as
          MaterialColorSync setting colour on both unconditionally. */}
      <MaterialOpacityDriver materialKey="wall-profiled" layer={walls} />
      <MaterialOpacityDriver materialKey="wall-sandwich" layer={walls} />
      <MaterialOpacityDriver materialKey="roof-profiled" layer={roof} />
      <MaterialOpacityDriver materialKey="roof-sandwich" layer={roof} />
      <MaterialOpacityDriver materialKey="gate-recess" layer={gateLayer} />
      {/* Phase 3D.1: the gate leaf (item 4) wears its own `gate` material, sitting in front of
          `gate-recess` on the very same `gateLayer` — without this it would pop in at full opacity
          instead of fading in with the recess it sits in front of. */}
      <MaterialOpacityDriver materialKey="gate" layer={gateLayer} />
      {/* The door rides the same gate layer — both are openings in the same facade and arrive
          together in the build-up, so they must fade together too or the door pops in at full
          opacity over a still-materializing gate. */}
      <MaterialOpacityDriver materialKey="door" layer={gateLayer} />

      {/* The ground (10.10): the page's field itself, with shade drawn on it — the contact shade round the slab on every
          screen, and the key light's shadow where shadows are on (below). Phase 3F's lit floor, a #262a2e pool under the
          model, read as a grey stage on the sheet's field, a third tone the drawings do not have. */}
      <ContactShade building={building} yM={scene.ground.yM} />

      {/* Shadow catcher: invisible except where the building casts onto it — the key light's shadow on the field */}
      {shadows && (
        <mesh
          position={[building.footprint.widthM / 2, scene.ground.yM, building.footprint.lengthM / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[scene.ground.sizeM, scene.ground.sizeM]} />
          <shadowMaterial opacity={0.5} />
        </mesh>
      )}

      {showScaleFigure && <ScaleFigure position={scaleFigurePosition} />}

      {/* `visible.slab` too (10.10): the slab and isolated footings are alternatives (deriveFoundationVisibility), but the
          slab mounted whenever the foundation did — isolated footings stood on a full slab as well */}
      {foundation.mounted && scene.visible.slab && scene.slab && (
        <SettlingSlab layer={foundation} thicknessM={building.slab.thicknessM}>
          <Panel
            panel={scene.slab}
            interiorPoint={slabInteriorPoint}
            thicknessDirection="inward"
            castShadow={false}
            ink={foundation}
          />
        </SettlingSlab>
      )}

      {/* Isolated footings — the slab's alternative, never both at once (scene.visible already
          resolves that mutual exclusion; see deriveFoundationVisibility in threeSceneModel.ts).
          Mounted on the SAME `foundation` layer as the slab above, so switching foundation type
          uses the identical build-up timing either representation would have used alone. */}
      {foundation.mounted && scene.visible.footings && scene.footings.map((footing) => (
        <Footing key={footing.id} footing={footing} castShadow={shadows} layer={foundation} />
      ))}

      {columns.mounted && columnStruts.map((strut) => (
        <AnimatedStrut key={strut.id} strut={strut} castShadow={frameCastsShadow} layer={columns} />
      ))}
      {rafters.mounted && rafterStruts.map((strut) => (
        <AnimatedStrut key={strut.id} strut={strut} castShadow={frameCastsShadow} layer={rafters} />
      ))}
      {girts.mounted && girtStruts.map((strut) => (
        <StaticStrut key={strut.id} strut={strut} castShadow={false} />
      ))}

      {walls.mounted && wallPanels.map((panel) => (
        <EnvelopePanel key={panel.id} panel={panel} interiorPoint={interiorPoint} castShadow={false} />
      ))}
      {walls.mounted && <EnvelopeOutline panels={wallPanels} interiorPoint={interiorPoint} layer={walls} surface="walls" roofShown={roof.mounted} ribPitchM={ribPitchM} />}
      {walls.mounted && scene.gables.map((gable) => (
        <Gable key={gable.id} gable={gable} castShadow={envelopeCastsShadow} layer={walls} roofShown={roof.mounted} ribPitchM={ribPitchM} />
      ))}

      {/* Gates mount off their OWN layer, not `walls` — matching the technical view's documented
          behaviour (a gate opening still reads even when the walls scope is off), and giving the
          gate reveal its own independently timed materialization per buildUpSequence.ts. */}
      {gateLayer.mounted && scene.recesses.map((recess) => (
        <Panel
          key={recess.id}
          panel={recess}
          interiorPoint={interiorPoint}
          thicknessDirection="inward"
          castShadow={false}
        />
      ))}
      {gateLayer.mounted && scene.leaves.map((leaf) => (
        <GateLeaf key={leaf.id} leaf={leaf} castShadow={envelopeCastsShadow} layer={gateLayer} />
      ))}

      {roof.mounted && roofPanels.map((panel) => (
        <EnvelopePanel key={panel.id} panel={panel} interiorPoint={interiorPoint} castShadow={envelopeCastsShadow} />
      ))}
      {roof.mounted && <EnvelopeOutline panels={roofPanels} interiorPoint={interiorPoint} layer={roof} surface="roof" ribPitchM={ribPitchM} />}
      {roof.mounted && <RidgeCap building={building} roofSystem={scene.envelope.roofSystem} cladding={scene.roofCladding} castShadow={envelopeCastsShadow} layer={roof} />}
    </Canvas>
  );
}

export default ThreeHangarView;
