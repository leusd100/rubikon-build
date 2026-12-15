'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { GableMesh, GateLeafMesh, PanelMesh, ThreeSceneModel } from '../../../lib/configurator/threeSceneModel';
import { claddingMaterialKey } from '../../../lib/configurator/threeSceneModel';
import type { ParametricBuildingModel } from '../../../lib/configurator/parametricModel';
import { INK } from './materials';
import {
  creaseEdges,
  faceRectangle,
  outlineSides,
  polygonAtZ,
  pushSegments,
  surfaceOutline,
  type Segments,
} from './inkOutlines';
import { InkLines } from './InkLines';
import {
  buildDoorLeafGeometry,
  buildGableCladdingOverlay,
  buildGateLeafGeometry,
  buildRidgeCapGeometry,
  sandwichSeamsM,
  profiledRibsM,
  sandwichCoursesM,
  gableRibs,
  gableCourses,
} from './envelopePanelGeometry';
import type { CladdingSystem } from '../../../lib/configurator/types';
import type { LayerTransitionStyle } from '../useLayerLifecycle';
import { envelopePlacement } from './meshTransforms';
import { envelopeGeometryFor, sharedMaterial } from './sceneResources';

export function EnvelopePanel({
  panel,
  interiorPoint,
  castShadow,
}: Readonly<{
  panel: PanelMesh;
  interiorPoint: THREE.Vector3;
  castShadow: boolean;
}>) {
  const { matrix, geometry } = useMemo(() => {
    const placement = envelopePlacement(panel, interiorPoint);
    return { matrix: placement.matrix, geometry: envelopeGeometryFor(placement.widthM, placement.heightM, panel.thicknessM, panel.claddingSystem) };
  }, [panel, interiorPoint]);

  return (
    <mesh
      geometry={geometry}
      material={sharedMaterial(panel.material)}
      matrix={matrix}
      matrixAutoUpdate={false}
      castShadow={castShadow}
      receiveShadow
    />
  );
}

/** A line along a panel's face, from one point of it to another, in the panel's own metres */
function inkAlong(matrix: THREE.Matrix4, target: Segments, [x0, y0]: readonly [number, number], [x1, y1]: readonly [number, number]) {
  const a = new THREE.Vector3(x0, y0, 0).applyMatrix4(matrix);
  const b = new THREE.Vector3(x1, y1, 0).applyMatrix4(matrix);
  target.push(a.x, a.y, a.z, b.x, b.y, b.z);
}

type EnvelopeInk = { segments: Segments; seams: Segments; ribs: Segments; joints: Segments };

/** A bay's cladding texture (10.10): a profiled sheet's ribs along its height — up the wall, down the slope; a sandwich
 *  wall's joints across it; the roof's panels' seams down the slope */
function claddingInk(panel: PanelMesh, placement: { matrix: THREE.Matrix4; widthM: number; heightM: number }, surface: 'walls' | 'roof', ribPitchM: number, ink: EnvelopeInk) {
  const { matrix, widthM, heightM } = placement;
  if (panel.claddingSystem === 'profiled-sheet') {
    for (const x of profiledRibsM(widthM, ribPitchM)) inkAlong(matrix, ink.ribs, [x, 0], [x, heightM]);
  } else if (panel.claddingSystem === 'sandwich-panel' && surface === 'walls') {
    for (const y of sandwichCoursesM(heightM)) inkAlong(matrix, ink.joints, [0, y], [widthM, y]);
  } else if (panel.claddingSystem === 'sandwich-panel') {
    for (const x of sandwichSeamsM(widthM)) inkAlong(matrix, ink.seams, [x, 0], [x, heightM]);
  }
}

/** One face's outline — its bays' outer faces with the joints between them taken out — and, for the roof, its
 *  underside's, which shows the lid's thickness where it oversails the walls */
function faceInk(facePanels: PanelMesh[], interiorPoint: THREE.Vector3, surface: 'walls' | 'roof', roofShown: boolean, ribPitchM: number, ink: EnvelopeInk) {
  const outer: Array<[THREE.Vector3, THREE.Vector3]> = [];
  const under: Array<[THREE.Vector3, THREE.Vector3]> = [];
  for (const panel of facePanels) {
    const placement = envelopePlacement(panel, interiorPoint);
    outer.push(...faceRectangle(placement.matrix, placement.widthM, placement.heightM));
    claddingInk(panel, placement, surface, ribPitchM, ink);
    if (surface === 'roof') {
      const back = placement.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -panel.thicknessM));
      under.push(...faceRectangle(back, placement.widthM, placement.heightM));
    }
  }
  const outerSides = outlineSides(surfaceOutline(outer));
  const headHidden = surface === 'roof' || roofShown;
  pushSegments(ink.segments, headHidden ? outerSides.filter((edge) => edge.side !== 'top') : outerSides);
  if (surface === 'roof') pushSegments(ink.segments, outlineSides(surfaceOutline(under)).filter((edge) => edge.side !== 'top'));
}

/** A surface's ink: each face drawn on its own — a face's joints cancel only against its own bays, grouped by the face
 *  the panel's id names (wall-left-3, roof-right-0) */
function envelopeInk(panels: PanelMesh[], interiorPoint: THREE.Vector3, surface: 'walls' | 'roof', roofShown: boolean, ribPitchM: number): EnvelopeInk {
  const ink: EnvelopeInk = { segments: [], seams: [], ribs: [], joints: [] };
  const faces = new Map<string, PanelMesh[]>();
  for (const panel of panels) {
    const face = panel.id.replace(/-\d+$/, '');
    faces.set(face, [...(faces.get(face) ?? []), panel]);
  }
  for (const facePanels of faces.values()) faceInk(facePanels, interiorPoint, surface, roofShown, ribPitchM, ink);
  return ink;
}

/**
 * One envelope surface's outline (10.10, inkOutlines.ts): every bay's outer face, placed exactly as EnvelopePanel
 * places the bay, with the joints between bays taken out — so each side wall and each roof slope is drawn as one part.
 *
 * Only the edges that can be seen, chosen by side rather than left to the depth test: the ink stands a few pixels
 * toward the camera (InkLines), so an edge hidden by less than that would show through. A wall's head is under the
 * roof — drawn only when the roof is out of the request. The roof draws its underside's eave and rakes too, which show
 * its thickness as a fascia (the lid's edge) where it oversails the walls; not its slopes' heads, which the ridge cap
 * covers (RidgeCap draws the ridge), nor the underside's, deep in the roof.
 *
 * A sandwich panel's seams in the quietest ink (`sandwichSeamsM`): the panels' rhythm, under the outlines in weight,
 * so the two cladding systems still read apart — profiled sheet by its ribs' fine texture, sandwich by its joints.
 */
export function EnvelopeOutline({
  panels,
  interiorPoint,
  layer,
  surface,
  roofShown = true,
  ribPitchM,
}: Readonly<{
  panels: PanelMesh[];
  interiorPoint: THREE.Vector3;
  layer: LayerTransitionStyle;
  surface: 'walls' | 'roof';
  roofShown?: boolean;
  /** How far apart a profiled sheet's ribs are drawn (inkRibPitchM) */
  ribPitchM: number;
}>) {
  const { segments, seams, ribs, joints } = useMemo(
    () => envelopeInk(panels, interiorPoint, surface, roofShown, ribPitchM),
    [panels, interiorPoint, surface, roofShown, ribPitchM],
  );

  return (
    <>
      {segments.length > 0 && <InkLines segments={segments} color={INK.paper} widthPx={1.25} opacity={0.9} layer={layer} />}
      {seams.length > 0 && <InkLines segments={seams} color={INK.joint} widthPx={1} opacity={0.4} layer={layer} />}
      {ribs.length > 0 && <InkLines segments={ribs} color={INK.paper} widthPx={1} opacity={0.18} layer={layer} />}
      {joints.length > 0 && <InkLines segments={joints} color={INK.joint} widthPx={1} opacity={0.45} layer={layer} />}
    </>
  );
}

/**
 * A gable end extruded from its real pentagon, with gate openings as actual holes in the mesh
 * rather than dark rectangles painted on top. Phase 3D.1 adds a cladding overlay (ribs for
 * profiled sheet, seam caps for sandwich panel — see `buildGableCladdingOverlay`'s own module
 * note) matching the side walls, as a SECOND mesh protruding from the field's existing outward
 * face rather than reshaping the field itself: the field's own geometry/position is untouched
 * (zero risk to the fit already proven against the roof/wall corners), and the overlay simply
 * sits flush against whichever end is outward.
 *
 * "Outward" flips between the front and rear gable — both extrude toward local +Z (into the
 * building) from wherever `zM` places them, but they sit at opposite ends of the building's own
 * length, so the front's outward face is its NEAR (local Z=0) end and the rear's is its FAR
 * (local Z=+thicknessM) end. See `GableMesh.face`'s own doc comment.
 */
export function Gable({ gable, castShadow, layer, roofShown, ribPitchM }: Readonly<{
  gable: GableMesh;
  castShadow: boolean;
  layer: LayerTransitionStyle;
  roofShown: boolean;
  ribPitchM: number;
}>) {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape();
    gable.outline.forEach((p, i) => (i === 0 ? shape.moveTo(p.x, p.y) : shape.lineTo(p.x, p.y)));
    shape.closePath();

    for (const hole of gable.holes) {
      const path = new THREE.Path();
      hole.forEach((p, i) => (i === 0 ? path.moveTo(p.x, p.y) : path.lineTo(p.x, p.y)));
      path.closePath();
      shape.holes.push(path);
    }

    return new THREE.ExtrudeGeometry(shape, { depth: gable.thicknessM, bevelEnabled: false });
  }, [gable]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  // The overlay is authored from its own x = 0; the cladding's pentagon starts at `gable.xM` (09.10, F68: widened to
  // the side walls), so the holes move into the overlay's frame and the mesh back out to the gable's
  const overlay = useMemo(
    () => buildGableCladdingOverlay(
      gable.widthM,
      gable.eaveM,
      gable.ridgeM,
      gable.holes.map((hole) => hole.map((p) => ({ x: p.x - gable.xM, y: p.y }))),
      gable.claddingSystem,
    ),
    [gable],
  );
  useEffect(() => () => overlay?.geometry.dispose(), [overlay]);

  let overlayZ = 0;
  if (overlay) {
    overlayZ = gable.face === 'front'
      ? gable.zM - overlay.depthM // protrudes further toward the viewer (−Z) than the field's own near face
      : gable.zM + gable.thicknessM; // protrudes further away (+Z) than the field's own far face
  }

  // The gable's outline in paper ink (10.10) on its outermost face — the overlay's crests where there is one. Its two
  // rakes (outline edges 2 and 3) only when the roof is out of the request: under the roof they are the roof's own
  // underside rakes, which EnvelopeOutline draws. The openings' edges are not drawn here: their frames are the gates'
  // own (GateLeaf), in copper.
  const ink = useMemo(() => {
    const depthM = overlay?.depthM ?? 0;
    const faceZ = gable.face === 'front' ? gable.zM - depthM : gable.zM + gable.thicknessM + depthM;
    return polygonAtZ(gable.outline, faceZ, 0, [], roofShown ? (i) => i === 2 || i === 3 : undefined);
  }, [gable, overlay, roofShown]);
  // …and its cladding's texture as the walls draw it (EnvelopeOutline, 10.10): a profiled gable's ribs upright, a
  // sandwich gable's joints across it — inside the pentagon, broken at the openings
  const { ribs, joints } = useMemo(() => {
    const depthM = overlay?.depthM ?? 0;
    const faceZ = gable.face === 'front' ? gable.zM - depthM : gable.zM + gable.thicknessM + depthM;
    const holes = gable.holes.map((hole) => hole.map((p) => ({ x: p.x - gable.xM, y: p.y })));
    if (gable.claddingSystem === 'sandwich-panel') {
      return {
        ribs: [],
        joints: gableCourses(gable.widthM, gable.eaveM, gable.ridgeM, holes)
          .flatMap(({ x0, x1, y }) => [gable.xM + x0, y, faceZ, gable.xM + x1, y, faceZ]),
      };
    }
    return {
      ribs: gableRibs(gable.widthM, gable.eaveM, gable.ridgeM, holes, ribPitchM)
        .flatMap(({ x, y0, y1 }) => [gable.xM + x, y0, faceZ, gable.xM + x, y1, faceZ]),
      joints: [],
    };
  }, [gable, overlay, ribPitchM]);

  return (
    <>
      <mesh
        geometry={geometry}
        material={sharedMaterial(gable.material)}
        position={[0, 0, gable.zM]}
        castShadow={castShadow}
        receiveShadow
      />
      {overlay && (
        <mesh
          geometry={overlay.geometry}
          material={sharedMaterial(gable.material)}
          position={[gable.xM, 0, overlayZ]}
          castShadow={castShadow}
          receiveShadow
        />
      )}
      <InkLines segments={ink} color={INK.paper} widthPx={1.25} opacity={0.9} layer={layer} />
      {ribs.length > 0 && <InkLines segments={ribs} color={INK.paper} widthPx={1} opacity={0.18} layer={layer} />}
      {joints.length > 0 && <InkLines segments={joints} color={INK.joint} widthPx={1} opacity={0.45} layer={layer} />}
    </>
  );
}

/**
 * Phase 3D.1 — the ridge cap: see `buildRidgeCapGeometry`'s own doc comment in
 * envelopePanelGeometry.ts for why this is the one finishing piece added among the brief's three
 * candidates, and for the geometry itself. Built directly from `building`'s own real dimensions
 * (no placement basis matrix needed — the shape is already authored in world (X, Y) and extrudes
 * along world Z, which is exactly the ridge's own run direction), so this component only has to
 * memoize the geometry and mount a single mesh. Shares the roof's own cladding-system material
 * with the roof panels themselves (Phase 3F: `roofSystem` picks `roof-profiled` vs
 * `roof-sandwich` — same coil colour AND response a real ridge cap is ordered in) — so it needs no
 * opacity driver of its own and fades in lockstep with the roof for free, same reasoning as
 * `Footing` sharing the slab's own material/driver in ThreeHangarView.
 */
export function RidgeCap({
  building,
  roofSystem,
  cladding,
  castShadow,
  layer,
}: Readonly<{
  building: ParametricBuildingModel;
  roofSystem: CladdingSystem;
  cladding: ThreeSceneModel['roofCladding'];
  castShadow: boolean;
  layer: LayerTransitionStyle;
}>) {
  const { widthM, lengthM } = building.footprint;
  const { ridgeM } = building.heights;
  const { pitchDeg } = building.roof;
  // On the roof's outer faces, which stand `outerM` off the rafters along each slope's normal — so meet that much over
  // the slope's cosine above the ridge line — and as long as the roof, which runs on past both end frames (09.10, F68)
  const capRidgeM = ridgeM + cladding.outerM / Math.cos((pitchDeg * Math.PI) / 180);
  const capLengthM = lengthM + 2 * cladding.endReachM;
  const geometry = useMemo(
    () => buildRidgeCapGeometry(widthM, capLengthM, capRidgeM, pitchDeg),
    [widthM, capLengthM, capRidgeM, pitchDeg],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  // The ridge in ink (10.10): the cap's crown, the one line where the two slopes meet, which the light alone drew as a
  // soft change of tone. Its skirts are left out: 22 cm down either slope, at a 12 m span they drew the ridge as three
  // lines, and they lie on the roof, within the ink's lift of it (InkLines).
  const ink = useMemo(() => {
    const creases = creaseEdges(geometry, 20, new THREE.Vector3(0, 0, -cladding.endReachM));
    let top = -Infinity;
    for (let i = 1; i < creases.length; i += 3) top = Math.max(top, creases[i]);
    const crown: Segments = [];
    for (let i = 0; i < creases.length; i += 6) {
      if (creases[i + 1] > top - 1e-4 && creases[i + 4] > top - 1e-4) crown.push(...creases.slice(i, i + 6));
    }
    return crown;
  }, [geometry, cladding.endReachM]);

  return (
    <>
      <mesh
        geometry={geometry}
        material={sharedMaterial(claddingMaterialKey('roof', roofSystem))}
        position={[0, 0, -cladding.endReachM]}
        castShadow={castShadow}
        receiveShadow
      />
      <InkLines segments={ink} color={INK.paper} widthPx={1.1} opacity={0.75} layer={layer} />
    </>
  );
}

/** How far proud of the wall's outer face an opening's frame is drawn: past the profiled overlay's 8 mm crests
 *  (envelopePanelGeometry.ts), so no rib hides a stretch of it */
const OPENING_FRAME_PROUD_M = 0.012;

/**
 * Phase 3D.1 — the gate's own door leaf. See `buildGateLeafGeometry`'s own doc comment in
 * envelopePanelGeometry.ts for the geometry and why it needs no placement basis matrix: like
 * `recesses` (the plain dark plane this sits in front of), a gate opening only ever lives on the
 * front face at a fixed depth, so a straight position translation is enough. Shares
 * `sharedMaterial('gate')` — a real, distinct material rather than the recess's near-black void —
 * and mounts on the SAME `gateLayer` as the recess it sits in front of, so the two arrive and leave
 * together with no separate driver of their own.
 */
export function GateLeaf({ leaf, castShadow, layer }: Readonly<{ leaf: GateLeafMesh; castShadow: boolean; layer: LayerTransitionStyle }>) {
  const geometry = useMemo(
    () => (leaf.kind === 'door'
      ? buildDoorLeafGeometry(leaf.widthM, leaf.heightM)
      : buildGateLeafGeometry(leaf.widthM, leaf.heightM)),
    [leaf],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);

  // The opening's frame in copper (10.10): the one part of the facade that opens, marked in the colour the site marks
  // what you act on — it is what makes a dark leaf read as a gate rather than as a hole. On the wall's outer face,
  // round the opening as the gable cuts it.
  const frame = useMemo(() => polygonAtZ(
    [{ x: 0, y: 0 }, { x: leaf.widthM, y: 0 }, { x: leaf.widthM, y: leaf.heightM }, { x: 0, y: leaf.heightM }],
    leaf.frameZM - OPENING_FRAME_PROUD_M,
    leaf.xM,
    [],
    (i) => i === 0, // no sill line: a gate's leaf meets the slab, and the slab's own edge is drawn there
  ), [leaf]);
  // A sectional gate's sections in quiet ink: the leaf's front faces' edges only (local z = 0) — the back faces' would
  // show through the gaps between the sections as a second, shifted set. A door is one flush leaf: its frame says it.
  const sections = useMemo(() => {
    if (leaf.kind === 'door') return null;
    const all = creaseEdges(geometry, 30);
    const front: Segments = [];
    for (let i = 0; i < all.length; i += 6) {
      if (Math.abs(all[i + 2]) < 1e-4 && Math.abs(all[i + 5]) < 1e-4) {
        front.push(all[i] + leaf.xM, all[i + 1], leaf.zM, all[i + 3] + leaf.xM, all[i + 4], leaf.zM);
      }
    }
    return front;
  }, [geometry, leaf]);

  return (
    <>
      <mesh
        geometry={geometry}
        material={sharedMaterial(leaf.material)}
        position={[leaf.xM, 0, leaf.zM]}
        castShadow={castShadow}
        receiveShadow
      />
      <InkLines segments={frame} color={INK.copper} widthPx={1.6} layer={layer} />
      {sections && sections.length > 0 && <InkLines segments={sections} color={INK.paper} widthPx={1} opacity={0.32} layer={layer} />}
    </>
  );
}
