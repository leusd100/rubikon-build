import { describe, expect, it } from 'vitest';
import { camera, frameStageTransform } from '../../../app/components/angary/frame-tour/camera';
import { frameGeometry } from '../../../app/components/angary/frame-tour/frameGeometry';
import { ROW_GAP, ROW_GAP_WIDE, VIEW } from '../../../app/components/angary/frame-tour/sheet';
import { deriveDomainModel } from '../../../app/lib/configurator/domainModel';
import { DEFAULT_CONFIGURATOR_STATE as example, type InternalSupports } from '../../../app/lib/configurator/types';

function drawing(width: number, internalSupports: InternalSupports = 'unknown', rowGap = ROW_GAP) {
  return frameGeometry(deriveDomainModel({
    ...example,
    dimensions: { ...example.dimensions, width },
    internalSupports,
  }), rowGap);
}

describe('frame tour drawing', () => {
  it.each([
    [10, false, false], [17, false, false], [18, true, false], [23, true, false],
    [24, true, true], [50, true, true],
  ] as const)('shows the expected roof and axes at %i m', (width, truss, centre) => {
    const g = drawing(width);
    expect(g.truss).toBe(truss);
    expect(g.centre).toBe(centre);
    expect(g.spanBubbles.map(({ label }) => label)).toEqual(centre ? ['А', 'Б', 'В'] : ['А', 'Б']);
    expect(g.dimLabels.L).toHaveLength(centre ? 3 : 1);
    expect(g.clear.answered).toBe(false);
    expect(g.dimLabels.L.some((item) => item.answer)).toBe(false);
  });

  it('draws one clear span when the visitor rules out internal supports', () => {
    const g = drawing(36, 'not-allowed');
    expect(g.clear).toMatchObject({ answered: true, centreRow: '' });
    expect(g.dimLabels.L).toHaveLength(1);
    expect(g.dimLabels.L[0].note).toContain('без колон');
    expect(g.answerDim).toBe(g.spanDim);
  });

  it.each([ROW_GAP, ROW_GAP_WIDE])('keeps the two half spans distinct from total width at row gap %i', (gap) => {
    const g = drawing(36, 'allowed', gap);
    const [left, right, total] = g.dimLabels.L;
    expect(g.clear.centreRow).not.toBe('');
    expect([left.value, right.value]).toEqual(['18\u00a0м', '18\u00a0м']);
    expect([left.answer, right.answer]).toEqual([true, true]);
    expect(total.value).toContain('36');
    expect(total.y - (left.y + right.y) / 2).toBeCloseTo(gap);
  });
});

describe('frame tour camera', () => {
  it('fits a wide target and its padding without crossing the sheet edge', () => {
    const { view: [x0, y0, x1, y1], zoom } = camera([700, 330], 2.4, [16, 150, 640, 280]);
    expect(zoom).toBeLessThan(2.4);
    expect(x0).toBeGreaterThanOrEqual(0);
    expect(x0).toBeLessThanOrEqual(8);
    expect(x1).toBeGreaterThanOrEqual(648);
    expect(x1).toBeLessThanOrEqual(VIEW.width);
    expect(y0).toBeLessThanOrEqual(142);
    expect(y1).toBeGreaterThanOrEqual(288);
  });

  it('accounts for the empty bands around a fitted drawing in a portrait viewport', () => {
    expect(frameStageTransform({ width: 360, height: 640 }, { focus: [240, 100], zoom: 2 }))
      .toBe('translate(180px, 320px) scale(2) translate(-120px, -320px)');
  });

  it('leaves the sheet untransformed until both size and focus are known', () => {
    expect(frameStageTransform(null, { focus: [120, 120], zoom: 2 })).toBeUndefined();
    expect(frameStageTransform(VIEW, undefined)).toBeUndefined();
  });
});
