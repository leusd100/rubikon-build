import * as THREE from 'three';
import { MATERIALS } from './materials';
import { disposeRepeatedNoiseTextures, getRepeatedNoiseTexture } from './proceduralTextures';
import { buildEnvelopePanelGeometry } from './envelopePanelGeometry';
import type { CladdingSystem } from '../../../lib/configurator/types';

/**
 * ONE unit box, scaled per mesh through its own transform matrix.
 *
 * Every strut and panel used to allocate its own BoxGeometry, so a single dimension change threw
 * away and rebuilt ~40 geometries plus ~90 materials. Measured at ~24ms of work per change against
 * a 16ms budget. A unit box scaled by the matrix is the standard fix: identical output, zero
 * geometry allocation on a rebuild. Module-scoped so it also survives a Technical↔3D round trip.
 */
export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

/** Shared material instances, one per key rather than one per mesh — same reasoning. Build-up
 *  opacity (Phase 3B) mutates these SAME cached instances in place: every material key here maps
 *  to exactly one build-up layer group (frame-primary is the one exception and it
 *  is animated by growth, not opacity, so it never needs this). Reusing the instance means no new
 *  per-layer material allocation, just a `.opacity` write, so the material count stays exactly
 *  what Phase 3A measured regardless of how many transitions ever run. */
const MATERIAL_CACHE = new Map<keyof typeof MATERIALS, THREE.MeshStandardMaterial>();

export function sharedMaterial(key: keyof typeof MATERIALS): THREE.MeshStandardMaterial {
  const existing = MATERIAL_CACHE.get(key);
  if (existing) return existing;
  const spec = MATERIALS[key];
  const material = new THREE.MeshStandardMaterial({
    color: spec.color,
    roughness: spec.roughness,
    metalness: spec.metalness,
  });
  // Phase 3F — the shared micro-detail layer (proceduralTextures.ts). Both maps come from the
  // SAME two small canvas textures this whole view ever creates, tiled at whatever repeat this
  // specific material key wants (see materials.ts's own doc comment on why the repeat differs by
  // material) — never a bespoke texture asset per material.
  if (spec.roughnessNoiseRepeat) {
    material.roughnessMap = getRepeatedNoiseTexture('roughness', spec.roughnessNoiseRepeat);
  }
  if (spec.normalNoise) {
    material.normalMap = getRepeatedNoiseTexture('normal', spec.normalNoise.repeat);
    material.normalScale = new THREE.Vector2(spec.normalNoise.scale, spec.normalNoise.scale);
  }
  MATERIAL_CACHE.set(key, material);
  return material;
}

/**
 * The bracing crosses in copper (10.10), as the «Каркас» drawing draws them — so a frame-only view (walls out of the
 * request) reads in the same three inks as the drawing: paper members, muted girts and purlins, copper bracing. A
 * renderer-side material rather than a MaterialKey: the scene model keeps braces `frame-secondary` (what they are made
 * of), and this is only how the drawing language marks them. Fades with the girts' layer, on its own driver.
 */
let braceMaterial: THREE.MeshStandardMaterial | null = null;
export function sharedBraceMaterial(): THREE.MeshStandardMaterial {
  braceMaterial ??= new THREE.MeshStandardMaterial({
    color: '#b76432',
    roughness: 0.7,
    metalness: 0.1,
  });
  return braceMaterial;
}

/** Keyed on the panel's own real dimensions (rounded to the millimetre) and cladding system, not
 *  on panel identity — most bay panels in a real building share one width, so this lets neighbours
 *  reuse a single geometry instance instead of each generating its own copy of an identical wave.
 *  Cache, not `useMemo`, for the same reason `MATERIAL_CACHE` above is a cache: identity needs to
 *  survive across DIFFERENT panels, which per-component `useMemo` cannot do by itself. */
const ENVELOPE_GEOMETRY_CACHE = new Map<string, THREE.BufferGeometry>();

/**
 * Bounded, because the key is a real dimension and dimensions are a SLIDER. Every step of a drag
 * produces panel sizes that have never been seen before, so an unbounded map keeps one corrugated
 * geometry — and its GPU buffers — for every size the visitor ever passed through, none of which
 * they will pass through again. Measured before capping: sweeping length 20 -> 120 and returning
 * to the starting 60 m left 78 extra live GPU buffers held, a width sweep added 30 more, and the
 * session went from 36 live buffers to 174 without the building ever changing shape at the end.
 *
 * The cap was measured rather than picked. Sweeping length 20 -> 120 and then width 12 -> 48:
 *
 *   unbounded   +78 buffers, then +30 more   174 live
 *   cap 48      +78,                +30      174   (never reached, so it bounds nothing)
 *   cap 32      +78,                +12      156
 *   cap 24      +66,                  0      132   <- steady state reached
 *   cap 8       +18,                  -9      75   (bounds hardest, but regenerates more)
 *
 * 24 is where the second sweep stops adding anything, i.e. the cache has reached a steady state
 * instead of tracking the visitor's history. It is also comfortably above what one configuration
 * needs: the LARGEST building this tool allows (50 x 120 x 15) uses 36 GPU buffers in total for
 * the whole scene, and six re-renders that change nothing geometric allocate zero — so there is no
 * thrash inside a single configuration, which is the failure mode a too-small cap would cause.
 */
const ENVELOPE_GEOMETRY_CACHE_MAX = 24;

export function envelopeGeometryFor(widthM: number, heightM: number, thicknessM: number, system: CladdingSystem | undefined): THREE.BufferGeometry {
  const key = `${system ?? 'flat'}:${widthM.toFixed(3)}:${heightM.toFixed(3)}:${thicknessM.toFixed(3)}`;
  const existing = ENVELOPE_GEOMETRY_CACHE.get(key);
  if (existing) {
    // Re-insert so the Map's own insertion order doubles as recency — the least recently USED
    // entry is then simply the first one, which is what eviction below takes.
    ENVELOPE_GEOMETRY_CACHE.delete(key);
    ENVELOPE_GEOMETRY_CACHE.set(key, existing);
    return existing;
  }

  const geometry = buildEnvelopePanelGeometry(widthM, heightM, thicknessM, system);
  ENVELOPE_GEOMETRY_CACHE.set(key, geometry);

  while (ENVELOPE_GEOMETRY_CACHE.size > ENVELOPE_GEOMETRY_CACHE_MAX) {
    const oldestKey = ENVELOPE_GEOMETRY_CACHE.keys().next().value;
    if (oldestKey === undefined) break;
    const evicted = ENVELOPE_GEOMETRY_CACHE.get(oldestKey);
    ENVELOPE_GEOMETRY_CACHE.delete(oldestKey);
    // Disposing is the whole point of evicting: dropping the reference alone would leave the GPU
    // buffers allocated until the context goes away.
    evicted?.dispose();
  }

  return geometry;
}

/**
 * Frees the shared GPU objects as a 3D view closes (27.10, GL-04). Every renderer that draws them hangs a 'dispose'
 * listener on each, and R3F's unmount only forces the context lost — so the unit box, the cached materials, the brace
 * material, the envelope geometries, the noise variants and three's own DFG lookup texture held on to every closed
 * renderer, its lost context and its detached canvas: one more per open (8 opens, 8 live contexts, ~0.3 MB of heap and
 * 37 DOM nodes each). dispose() frees their GPU side and drops those listeners; the objects themselves stay as they
 * are, cached, and the next renderer uploads them again — as a new context has to anyway.
 *
 * The lookup texture is three's (r185 makes one per page, at first use, for every lit material) and has no export: it
 * is found on a material this renderer drew, before the materials' dispose clears the renderer's record of them.
 */
export function disposeSharedResources(gl: THREE.WebGLRenderer) {
  const dfgLookup = [...MATERIAL_CACHE.values()]
    .map((material) => (gl.properties.get(material) as { uniforms?: { dfgLUT?: { value: THREE.Texture | null } } }).uniforms?.dfgLUT?.value)
    .find(Boolean);
  UNIT_BOX.dispose();
  for (const material of MATERIAL_CACHE.values()) material.dispose();
  braceMaterial?.dispose();
  for (const geometry of ENVELOPE_GEOMETRY_CACHE.values()) geometry.dispose();
  disposeRepeatedNoiseTextures();
  dfgLookup?.dispose();
}
