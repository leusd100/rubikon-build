import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { PanelMesh } from '../../../app/lib/configurator/threeSceneModel';
import { envelopePlacement, grownMatrix, panelMatrix } from '../../../app/components/configurator/three/meshTransforms';

const panel: PanelMesh = {
  id: 'wall',
  corners: [{ x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }, { x: 4, y: 3, z: 0 }, { x: 0, y: 3, z: 0 }],
  thicknessM: 0.1,
  material: 'wall-profiled',
};

describe('frame member growth', () => {
  it.each([0.25, 1])('keeps the base fixed at progress %s on a diagonal', (progress) => {
    const a = new Vector3(2, 3, 4);
    const b = new Vector3(5, 7, 4);
    const matrix = grownMatrix(a, b, 0.2, progress);
    const base = new Vector3(-0.5, 0, 0).applyMatrix4(matrix);
    const tip = new Vector3(0.5, 0, 0).applyMatrix4(matrix);
    expect(base.distanceTo(a)).toBeLessThan(1e-9);
    expect(tip.distanceTo(a.clone().lerp(b, progress))).toBeLessThan(1e-9);
    expect(matrix.determinant()).toBeCloseTo(5 * progress * 0.2 ** 2);
  });

  it('keeps a just-mounted member invertible before the first frame', () => {
    const matrix = grownMatrix(new Vector3(), new Vector3(0, 4, 0), 0.2, 0);
    expect(matrix.determinant()).toBeGreaterThan(0);
  });
});

describe('panel placement', () => {
  it.each(['inward', 'outward'] as const)('places thickness %s without reflecting the box', (direction) => {
    const matrix = panelMatrix(panel, new Vector3(2, 1, 1), direction);
    expect(matrix.determinant()).toBeCloseTo(4 * 3 * panel.thicknessM);
    const centre = new Vector3().setFromMatrixPosition(matrix);
    expect(centre.toArray()).toEqual([2, 1.5, direction === 'inward' ? 0.05 : -0.05]);
  });

  it('keeps a panel without a standoff on the original plane', () => {
    const { matrix, widthM, heightM } = envelopePlacement(panel, new Vector3(2, 1, -1));
    expect([widthM, heightM]).toEqual([4, 3]);
    expect(new Vector3().applyMatrix4(matrix).toArray()).toEqual([0, 0, 0]);
    expect(new Vector3(widthM, heightM, 0).applyMatrix4(matrix).toArray()).toEqual([4, 3, 0]);
  });

  it('places a slab below the ground plane even when its corner order points upwards', () => {
    const slab: PanelMesh = {
      id: 'slab',
      material: 'slab',
      thicknessM: 0.2,
      corners: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 8 }, { x: 4, y: 0, z: 8 }, { x: 4, y: 0, z: 0 }],
    };
    const matrix = panelMatrix(slab, new Vector3(2, -1, 4), 'inward');
    expect(new Vector3(0, 0, 0.5).applyMatrix4(matrix).y).toBeCloseTo(0);
    expect(new Vector3(0, 0, -0.5).applyMatrix4(matrix).y).toBeCloseTo(-0.2);
  });

  it.each([1, -1])('keeps seams vertical and the profiled face outside when the interior is at z=%s', (z) => {
    const standoff = { startM: 0.25, endM: 0.5, riseM: 0.125, outwardM: 0.2 };
    const { matrix, widthM, heightM } = envelopePlacement({ ...panel, standoff }, new Vector3(2, 1, z));
    expect([widthM, heightM]).toEqual([4.75, 3.125]);
    expect(matrix.determinant()).toBeCloseTo(1);
    const start = new Vector3().applyMatrix4(matrix);
    const end = new Vector3(widthM, 0, 0).applyMatrix4(matrix);
    expect([start.x, end.x].sort((a, b) => a - b)).toEqual([-0.25, 4.5]);
    expect(start.y).toBe(-0.125);
    expect(start.z).toBeCloseTo(-z * 0.3);
    expect(new Vector3(0, heightM, -panel.thicknessM).applyMatrix4(matrix).z).toBeCloseTo(-z * 0.2);
    expect(new Vector3(0, 1, 0).transformDirection(matrix).toArray()).toEqual([0, 1, 0]);
  });
});
