import { describe, expect, it } from 'vitest';
import { litStep, valueText } from '../../app/components/home-v2/proof-contour/layers';
import { meet, profileOf, squareCut } from '../../app/components/home-v2/proof-details/geometry';

describe('proof detail geometry in sheet coordinates', () => {
  it('places the intersection on both axes regardless of direction', () => {
    expect(meet([0, 0], [1, 1], [12, 0], [-1, 1])).toEqual([6, 6]);
    expect(meet([12, 0], [1, -1], [0, 0], [-1, -1])).toEqual([6, 6]);
  });

  it('keeps the local offsets perpendicular to an inclined member', () => {
    const member = profileOf({ from: [10, 20], to: [40, 60], half: 5 });
    expect(member.at(50, 0)).toEqual([40, 60]);
    expect(member.at(25, 5)).toEqual([29, 37]);
  });

  it('clips both lips and the outline at the fitted end', () => {
    const member = profileOf({
      from: [0, 0], to: [40, 0], half: 5, lip: 2, cuts: [[[8, 0], [1, 0]]],
    });
    expect(member.lips).toBe('M8 -3L40 -3M8 3L40 3');
    expect(member.fill).toContain('8 -5');
    expect(member.fill).toContain('8 5');
    expect(member.fill).not.toMatch(/[ML]0 /);
  });

  it('advances the square cut until both corners clear an oblique edge', () => {
    expect(squareCut([0, 0], [1, 0], 4, [[[10, 0], [1, 1]]])).toBe(14);
  });
});

describe('proof contour controls', () => {
  it('previews the first link over the selected one and restores the selection on leave', () => {
    expect(litStep('load', 0, 4)).toBe(0);
    expect(litStep('load', null, 4)).toBe(4);
    expect(litStep('wind', null, null)).toBeUndefined();
    expect(litStep('frame', 2, 4)).toBeUndefined();
  });

  it('describes either endpoint without claiming the other side is visible', () => {
    expect(valueText(0, 'wind')).toBe('Лише схема');
    expect(valueText(100, 'frame')).toBe('Лише фото');
  });

  it.each([
    [20, 'здебільшого схема'], [21, 'більше схеми'], [44, 'більше схеми'],
    [45, 'порівну'], [55, 'порівну'], [56, 'більше фото'],
    [79, 'більше фото'], [80, 'здебільшого фото'],
  ] as const)('announces the visible share at %i percent', (split, share) => {
    expect(valueText(split, 'load')).toBe('Фото ліворуч, схема праворуч: ' + share);
  });
});
