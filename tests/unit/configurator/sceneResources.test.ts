import { describe, expect, it, vi } from 'vitest';
import { Texture, type WebGLRenderer } from 'three';
import {
  UNIT_BOX,
  disposeSharedResources,
  envelopeGeometryFor,
  sharedBraceMaterial,
  sharedMaterial,
} from '../../../app/components/configurator/three/sceneResources';
import { disposeRepeatedNoiseTextures, getRepeatedNoiseTexture } from '../../../app/components/configurator/three/proceduralTextures';

vi.mock('../../../app/components/configurator/three/proceduralTextures', () => ({
  getRepeatedNoiseTexture: vi.fn(() => new Texture()),
  disposeRepeatedNoiseTextures: vi.fn(),
}));

describe('shared scene resources', () => {
  it('shares materials by key while keeping independently animated layers separate', () => {
    const wall = sharedMaterial('wall-profiled');
    expect(sharedMaterial('wall-profiled')).toBe(wall);
    expect(getRepeatedNoiseTexture).toHaveBeenCalledTimes(1);
    expect(wall.roughnessMap).toBeInstanceOf(Texture);
    expect(sharedMaterial('roof-profiled')).not.toBe(wall);
    expect(sharedBraceMaterial()).not.toBe(sharedMaterial('frame-secondary'));
  });

  it('reuses panels to the nearest millimetre only within a cladding system', () => {
    const panel = envelopeGeometryFor(4, 3, 0.1, 'profiled-sheet');
    expect(envelopeGeometryFor(4.0004, 3, 0.1, 'profiled-sheet')).toBe(panel);
    expect(envelopeGeometryFor(4.001, 3, 0.1, 'profiled-sheet')).not.toBe(panel);
    expect(envelopeGeometryFor(4, 3, 0.1, 'sandwich-panel')).not.toBe(panel);
  });

  it('evicts and disposes the least recently used panel after 24 entries', () => {
    const panel = (i: number) => envelopeGeometryFor(10 + i, 2, 0.08, undefined);
    const entries = Array.from({ length: 24 }, (_, i) => panel(i));
    const dispose = vi.spyOn(entries[1], 'dispose');
    expect(panel(0)).toBe(entries[0]);
    panel(24);
    expect(dispose).toHaveBeenCalledOnce();
    expect(panel(0)).toBe(entries[0]);
    expect(panel(1)).not.toBe(entries[1]);
  });

  it('releases GPU allocations on close and reuses the objects on reopen', () => {
    const lookup = new Texture();
    const gl = { properties: { get: () => ({ uniforms: { dfgLUT: { value: lookup } } }) } } as unknown as WebGLRenderer;
    const gate = sharedMaterial('gate');
    const panel = envelopeGeometryFor(3, 2, 0.1, undefined);
    const disposals = [UNIT_BOX, panel, gate, sharedBraceMaterial(), lookup].map(resource => vi.spyOn(resource, 'dispose'));
    disposeSharedResources(gl);
    for (const dispose of disposals) expect(dispose).toHaveBeenCalledOnce();
    expect(disposeRepeatedNoiseTextures).toHaveBeenCalledOnce();
    expect(sharedMaterial('gate')).toBe(gate);
    expect(envelopeGeometryFor(3, 2, 0.1, undefined)).toBe(panel);
  });
});
