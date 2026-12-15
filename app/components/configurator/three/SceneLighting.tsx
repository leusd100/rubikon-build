'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ThreeSceneModel } from '../../../lib/configurator/threeSceneModel';
import type { ParametricBuildingModel } from '../../../lib/configurator/parametricModel';

/**
 * The technical look's light (10.10) — it replaces Phase 3F's «Premium Industrial» study, whose low fill and dark
 * backdrop were exactly what the owner found unreadable on /angary: walls and roof one grey-blue, both visible walls one
 * tone. The camera (viewProjection.ts) looks at the front gable and the left long wall from the front-left and above,
 * so the light is set against THAT view, by direction rather than by the building's metres, so every size gets the
 * same three tones:
 *   • the key, high from the front-right, lights the roof most, the front gable (the gates' wall) half, and misses the
 *     long wall — three clear value steps, lid › gable › long wall, the way an architect's axonometric shades;
 *   • a cool-to-ground hemisphere keeps every face's own value (no face goes black on a dark field);
 *   • a weak fill from the left lifts the long wall off the field just enough to stay a surface, not a hole.
 * Its shadow falls forward-left, onto the ground in front of the long wall — in view, where it seats the building.
 * No fog any more: the outlines separate near from far now (inkOutlines.ts), and fog graded the far end of a long
 * hangar into the field — the opposite of what a drawing does. Values tuned on screen against /angary's light steel
 * (materials.ts SHEET_*), at 24 × 60 × 8, 12 × 18 × 4 and 50 × 120 × 15.
 */
const KEY_DIRECTION = new THREE.Vector3(0.35, 0.8, -0.5).normalize();
const FILL_DIRECTION = new THREE.Vector3(-0.9, 0.35, 0.25).normalize();
const AMBIENT_INTENSITY = 0.3;
const HEMISPHERE_INTENSITY = 1.4;
const KEY_INTENSITY = 3.85;
const FILL_INTENSITY = 0.4;

export function SceneLighting({ scene, shadows, shadowMapSize }: Readonly<{ scene: ThreeSceneModel; shadows: boolean; shadowMapSize: number }>) {
  const { center, size: extent } = scene.bounds;
  const radius = Math.max(Math.hypot(extent.x, extent.y, extent.z), 1);
  const keyLightRef = useRef<THREE.DirectionalLight>(null);

  // A directional light aims at its `target`, which defaults to the world origin — and this
  // building's origin is its front-left-bottom CORNER, not its centre. Left at the default the key
  // light rakes across the object at an odd angle and the shadow camera is centred on the corner
  // too. This target sits at the model's real centroid.
  const target = useMemo(() => new THREE.Object3D(), []);

  // Phase 3F §14: `shadow-mapSize` is a prop THREE.js only reads when it first ALLOCATES the
  // shadow map's render target — changing it on an already-rendered light updates `.mapSize`
  // (the number) but leaves the existing GPU texture at its old resolution, since Three only
  // reallocates when `.map` is null. Explicitly disposing it here on every `shadowMapSize` change
  // is what makes the fullscreen-quality bump (embedded 1024 -> fullscreen 2048) actually visible
  // on the SAME light/SAME Canvas rather than requiring a remount (which the brief's own §14
  // explicitly rules out: "no second Canvas, no duplicated WebGL context").
  useEffect(() => {
    const light = keyLightRef.current;
    if (!light) return;
    light.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    light.shadow.map?.dispose();
    light.shadow.map = null;
  }, [shadowMapSize]);

  // Directions, placed at the building's own scale: far enough out that the shadow camera below spans the whole model
  const keyPosition = useMemo<[number, number, number]>(
    () => [center.x + KEY_DIRECTION.x * radius * 2, center.y + KEY_DIRECTION.y * radius * 2, center.z + KEY_DIRECTION.z * radius * 2],
    [center, radius],
  );
  const fillPosition = useMemo<[number, number, number]>(
    () => [center.x + FILL_DIRECTION.x * radius * 2, center.y + FILL_DIRECTION.y * radius * 2, center.z + FILL_DIRECTION.z * radius * 2],
    [center, radius],
  );

  return (
    <>
      <ambientLight intensity={AMBIENT_INTENSITY} />
      {/* warm paper sky over a dark ground: up-facing surfaces (the roof, the slab) take the sky, walls half of it */}
      <hemisphereLight args={['#f4f1ea', '#2a2c2b', HEMISPHERE_INTENSITY]} />

      <primitive object={target} position={[center.x, center.y, center.z]} />
      <directionalLight
        ref={keyLightRef}
        position={keyPosition}
        target={target}
        intensity={KEY_INTENSITY}
        castShadow={shadows}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-camera-left={-radius * 0.75}
        shadow-camera-right={radius * 0.75}
        shadow-camera-top={radius * 0.75}
        shadow-camera-bottom={-radius * 0.75}
        shadow-camera-near={0.1}
        shadow-camera-far={radius * 6}
        shadow-bias={-0.0006}
        shadow-normalBias={0.02}
      />
      <directionalLight position={fillPosition} target={target} intensity={FILL_INTENSITY} />
    </>
  );
}

/**
 * The building's contact with the ground (10.10): a soft shade hugging the slab's footprint, fading out over a couple
 * of metres — so it sits on the field rather than floating over it, on a phone too, where the key light casts no shadow
 * (HangarPreviewModes turns shadows off there). A distance-to-rectangle falloff in metres, not a stretched texture: a
 * radial texture scaled to a 24 × 60 m footprint smeared its fade along the length. One quad, one tiny shader. Under
 * the slab's footprint whatever the request holds — the frame alone, or the walls without a foundation, stand on the
 * same ground — so it belongs to no build-up layer.
 */
const CONTACT_SHADE_FALLOFF_M = 5;
const CONTACT_SHADE_STRENGTH = 0.6;

export function ContactShade({ building, yM }: Readonly<{ building: ParametricBuildingModel; yM: number }>) {
  const xs = building.slab.corners.map((c) => c.x);
  const zs = building.slab.corners.map((c) => c.z);
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const halfW = (maxX - minX) / 2;
  const halfL = (maxZ - minZ) / 2;
  const material = useMemo(() => new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      halfSize: { value: new THREE.Vector2() },
      falloff: { value: CONTACT_SHADE_FALLOFF_M },
      strength: { value: CONTACT_SHADE_STRENGTH },
    },
    vertexShader: `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec2 halfSize;
      uniform float falloff;
      uniform float strength;
      varying vec2 vLocal;
      void main() {
        float d = length(max(abs(vLocal) - halfSize, 0.0));
        float t = 1.0 - clamp(d / falloff, 0.0, 1.0);
        gl_FragColor = vec4(0.0, 0.0, 0.0, strength * t * sqrt(t));
      }`,
  }), []);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    material.uniforms.halfSize.value.set(halfW, halfL);
  }, [material, halfW, halfL]);

  return (
    <mesh position={[(minX + maxX) / 2, yM + 0.004, (minZ + maxZ) / 2]} rotation={[-Math.PI / 2, 0, 0]} material={material} renderOrder={-1}>
      <planeGeometry args={[2 * (halfW + CONTACT_SHADE_FALLOFF_M), 2 * (halfL + CONTACT_SHADE_FALLOFF_M)]} />
    </mesh>
  );
}
