import { describe, expect, it } from 'vitest';
import { clampNote, formatMetres, parseMetres } from '../../../app/components/configurator/controls/dimensionInput';

describe('dimension input', () => {
  it('accepts either decimal separator and shows the Ukrainian comma', () => {
    expect(parseMetres(' 7,5 ')).toBe(7.5);
    expect(parseMetres('7.5')).toBe(7.5);
    expect(formatMetres(7.5)).toBe('7,5');
  });

  it.each(['', '  ', '-', '.', ',', '7,2.3', 'Infinity', 'abc'])('leaves %j uncommitted', (draft) => {
    expect(parseMetres(draft)).toBeNull();
  });

  it('explains a restored, bounded or rounded value and stays quiet for an exact one', () => {
    const note = (typed: number | null, kept: number) => clampNote(typed, 4, 12, kept, 0.5);
    expect(note(null, 7.5)).toContain('залишено 7,5\u00a0м');
    expect(note(3, 4)).toContain('від 4\u00a0м');
    expect(note(15, 12)).toContain('до 12\u00a0м');
    expect(note(6.7, 6.5)).toContain('Округлено до 6,5\u00a0м');
    expect(note(6.5, 6.5)).toBeNull();
  });
});
