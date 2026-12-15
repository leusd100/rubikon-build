'use client';

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { FootingMesh, PanelMesh, StrutMesh } from '../../../lib/configurator/threeSceneModel';
import { INK } from './materials';
import { boxEdges } from './inkOutlines';
import { InkLines } from './InkLines';
import type { LayerTransitionStyle } from '../useLayerLifecycle';
import { useBuildProgress } from './useBuildProgress';
import { initialProgressForFreshMount } from './buildUpAnimation';
import { grownMatrix, panelMatrix, toVector3 } from './meshTransforms';
import { UNIT_BOX, sharedBraceMaterial, sharedMaterial } from './sceneResources';

/** Girts: exactly Phase 3A's original component, byte-for-byte — a single static matrix, no
 *  `useFrame`, no build-up hook of any kind. Girts get a plain opacity reveal instead (driven by
 *  `MaterialOpacityDriver`, keyed on their shared `frame-secondary` material), so there is nothing
 *  for this component to animate — and it costs nothing extra to render one, unlike a growth-
 *  capable strut which needs a `useFrame` subscription whether or not it is currently animating. */
export function StaticStrut({ strut, castShadow }: Readonly<{ strut: StrutMesh; castShadow: boolean }>) {
  const matrix = useMemo(() => grownMatrix(toVector3(strut.a), toVector3(strut.b), strut.sectionM, 1), [strut]);
  return (
    <mesh
      geometry={UNIT_BOX}
      material={strut.role === 'brace' ? sharedBraceMaterial() : sharedMaterial(strut.material)}
      matrix={matrix}
      matrixAutoUpdate={false}
      castShadow={castShadow}
      receiveShadow
    />
  );
}

/** Columns and rafters: the brief's "grow from base" / "materialize along the rafter axis"
 *  vocabulary (§23). `layer` is required (unlike the old single `Strut`) precisely so a girt can
 *  never accidentally pay for this component's `useFrame` subscription — see StaticStrut above. */
export function AnimatedStrut({
  strut,
  castShadow,
  layer,
}: Readonly<{
  strut: StrutMesh;
  castShadow: boolean;
  layer: LayerTransitionStyle;
}>) {
  const meshRef = useRef<THREE.Mesh>(null);
  const progressRef = useBuildProgress(layer);
  const a = useMemo(() => toVector3(strut.a), [strut]);
  const b = useMemo(() => toVector3(strut.b), [strut]);

  // Correct on the very FIRST paint of a fresh materialize (progress starts at 0 — see
  // initialProgressForFreshMount, called directly here rather than reading `progressRef.current`:
  // refs must not be read during render) as well as on any later geometry change (a dimension
  // edit recomputes `strut.a`/`b` immediately, independent of whatever this layer's animation is
  // doing — dimension changes are not supposed to replay the build sequence). `useFrame` below is
  // what keeps the mesh current on every subsequent animation frame; this memo only has to be
  // right at the instant `a`/`b`/`layer.phase` actually change.
  const matrix = useMemo(
    () => grownMatrix(a, b, strut.sectionM, initialProgressForFreshMount(layer.phase)),
    [a, b, strut.sectionM, layer.phase],
  );

  useFrame(() => {
    if (!meshRef.current) return;
    meshRef.current.matrix.copy(grownMatrix(a, b, strut.sectionM, progressRef.current));
  });

  return (
    <mesh
      ref={meshRef}
      geometry={UNIT_BOX}
      material={sharedMaterial(strut.material)}
      matrix={matrix}
      matrixAutoUpdate={false}
      castShadow={castShadow}
      receiveShadow
    />
  );
}

/**
 * Phase 3D — one schematic isolated footing: a buried pad plus a short pedestal stub, both simple
 * axis-aligned boxes (no oblique-quad basis math needed, unlike `Panel`/`EnvelopePanel` — a
 * footing never tilts). The pad shares `sharedMaterial('slab')` with the continuous-slab
 * representation — same concrete, buried, never trying to stand out. The pedestal (Phase 3D.1,
 * item 6: readability via material/shadow/contrast, explicitly NOT by enlarging it again) wears
 * its own `footing` material instead — a half-step lighter, so the one part of a footing that is
 * actually visible above grade reads as a distinct object against the ground/shadow rather than
 * blending into either. Both materials have their own driver on the SAME `foundation` layer (see
 * the material drivers in ThreeHangarView), so pad and pedestal still fade in lockstep despite the split.
 */
export function Footing({ footing, castShadow, layer }: Readonly<{ footing: FootingMesh; castShadow: boolean; layer: LayerTransitionStyle }>) {
  const padMaterial = sharedMaterial(footing.material);
  const pedestalMaterial = sharedMaterial('footing');
  // The pedestal's outline in muted ink (10.10): the one part of a footing above grade, drawn as the frame drawing draws
  // its footings — quieter than the building's own outlines
  const ink = useMemo(() => boxEdges(new THREE.Matrix4().compose(
    new THREE.Vector3(0, footing.pedestalHeightM / 2, 0),
    new THREE.Quaternion(),
    new THREE.Vector3(footing.pedestalWidthM, footing.pedestalHeightM, footing.pedestalWidthM),
  )), [footing]);
  return (
    <group position={[footing.xM, 0, footing.zM]}>
      <InkLines segments={ink} color={INK.muted} widthPx={1} layer={layer} />
      {/* Pad: centred on the column, buried below grade. */}
      <mesh
        geometry={UNIT_BOX}
        material={padMaterial}
        position={[0, -footing.padThicknessM / 2, 0]}
        scale={[footing.padWidthM, footing.padThicknessM, footing.padWidthM]}
        receiveShadow
      />
      {/* Pedestal: the short stub the column base actually sits on, rising above grade. */}
      <mesh
        geometry={UNIT_BOX}
        material={pedestalMaterial}
        position={[0, footing.pedestalHeightM / 2, 0]}
        scale={[footing.pedestalWidthM, footing.pedestalHeightM, footing.pedestalWidthM]}
        castShadow={castShadow}
        receiveShadow
      />
    </group>
  );
}

export function Panel({
  panel,
  interiorPoint,
  castShadow,
  thicknessDirection = 'outward',
  ink,
}: Readonly<{
  panel: PanelMesh;
  interiorPoint: THREE.Vector3;
  castShadow: boolean;
  thicknessDirection?: 'inward' | 'outward';
  /** The box's twelve edges in paper ink, on this layer (10.10): the slab's outline, which makes it a part */
  ink?: LayerTransitionStyle;
}>) {
  const matrix = useMemo(() => panelMatrix(panel, interiorPoint, thicknessDirection), [panel, interiorPoint, thicknessDirection]);
  const edges = useMemo(() => (ink ? boxEdges(matrix) : null), [ink, matrix]);

  return (
    <>
      <mesh
        geometry={UNIT_BOX}
        material={sharedMaterial(panel.material)}
        matrix={matrix}
        matrixAutoUpdate={false}
        castShadow={castShadow}
        receiveShadow
      />
      {ink && edges && <InkLines segments={edges} color={INK.paper} widthPx={1.2} opacity={0.78} layer={ink} />}
    </>
  );
}

/** Foundation's own build-up vocabulary is "opacity + a very subtle vertical settle" (brief §23),
 *  distinct from every other layer's plain opacity reveal — so the slab gets one small wrapping
 *  group instead of touching Panel's shared matrix maths for a single, one-off use. The offset is
 *  proportional to the slab's own thickness rather than a fixed metre value, so it stays
 *  "subtle" relative to the object at any hangar scale instead of reading as a fixed jolt on a
 *  small building and nothing at all on a large one. */
export function SettlingSlab({
  children,
  layer,
  thicknessM,
}: Readonly<{
  children: React.ReactNode;
  layer: LayerTransitionStyle;
  thicknessM: number;
}>) {
  // Must be called from IN here, not passed down as a ready-made ref: useBuildProgress calls
  // useThree/useFrame internally, and those only work inside <Canvas>'s own React tree — calling
  // it in ThreeHangarView's body (the component that RENDERS <Canvas>, and so sits OUTSIDE it)
  // throws "Hooks can only be used within the Canvas component" at runtime. Caught live, not by
  // any static check — typecheck/lint/unit tests all passed with the outside-Canvas version.
  const progressRef = useBuildProgress(layer);
  const groupRef = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!groupRef.current) return;
    groupRef.current.position.y = -(1 - progressRef.current) * thicknessM * 1.5;
  });
  return <group ref={groupRef}>{children}</group>;
}
