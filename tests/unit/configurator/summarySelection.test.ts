import { describe, expect, it } from 'vitest';
import { deriveDomainModel, withPurpose, withRidge, withShellConfirmedAgain } from '../../../app/lib/configurator/domainModel';
import { summarySelection } from '../../../app/lib/configurator/summarySelection';
import { DEFAULT_CONFIGURATOR_STATE as base, type ConfiguratorState } from '../../../app/lib/configurator/types';

function selection(overrides: Partial<ConfiguratorState> = {}) {
  return summarySelection(deriveDomainModel({ ...base, ...overrides }));
}

describe('configurator summary selection', () => {
  it('lets the initial heading cover all untouched values without individual tags', () => {
    const result = selection();
    expect(result.example).toBe(true);
    expect(result.sizes.mode).toBe('initial');
    expect(result.status).toStrictEqual({ envelope: undefined, cladding: undefined, scope: undefined, openings: undefined });
    expect(result.task).toBeNull();
    expect(result.supports).toBeNull();
  });

  it('names and marks only the untouched sizes after editing width', () => {
    const { sizes } = selection({ dimensions: { ...base.dimensions, width: 18 } });
    expect(sizes.mode).toBe('mixed');
    expect(sizes.exampleNames).toBe('довжина, висота стін');
    expect(sizes.items).toEqual([
      { key: 'width', text: '18', fromExample: false },
      { key: 'length', text: '60', fromExample: true },
      { key: 'height', text: '8', fromExample: true },
    ]);
  });

  it('counts a confirmed width even when the number matches the example', () => {
    const { sizes } = selection({ confirmed: ['dimensions'], sizesAnswered: ['width'] });
    expect(sizes.mode).toBe('mixed');
    expect(sizes.exampleNames).toBe('довжина, висота стін');
  });

  it('does not attribute the three sizes to someone who only changed the ridge', () => {
    const result = selection(withRidge(base, 11));
    expect(result.example).toBe(false);
    expect(result.sizes.mode).toBe('example');
  });

  it('uses one approximate note instead of highlighting individual example values', () => {
    const { sizes } = selection({ sizesUnknown: true, dimensions: { ...base.dimensions, width: 18 } });
    expect(sizes.mode).toBe('approx');
    expect(sizes.items.every((item) => !item.fromExample)).toBe(true);
  });

  it('formats all answered sizes in order with a decimal comma', () => {
    const { sizes } = selection({ dimensions: { width: 18, length: 42, height: 6.5 } });
    expect(sizes.mode).toBe('own');
    expect(sizes.items.map((item) => item.text)).toEqual(['18', '42', '6,5']);
    expect(sizes.exampleNames).toBe('');
  });

  it('identifies only the cold-store shell as suggested until confirmed', () => {
    const cold = withPurpose(base, 'coldStore');
    const result = selection(cold);
    expect(result.task).toContain('Холодильний склад');
    expect(result.status).toEqual({ envelope: 'suggested', cladding: 'suggested', scope: 'example', openings: 'example' });
    const confirmed = selection(withShellConfirmedAgain(cold));
    expect(confirmed.status.envelope).toBeUndefined();
    expect(confirmed.status.cladding).toBeUndefined();
  });

  it('keeps confirmed openings distinct from unanswered scope and sizes', () => {
    const result = selection({ confirmed: ['openings'], internalSupports: 'not-allowed' });
    expect(result.supports).toBe('Без колон');
    expect(result.status.openings).toBeUndefined();
    expect(result.status.scope).toBe('example');
    expect(result.sizes.mode).toBe('example');
  });

  it('shows insulation for either surface but not for a frame alone', () => {
    expect(selection({ scopeMode: 'partial', scope: ['frame'] }).enclosed).toBe(false);
    expect(selection({ scopeMode: 'partial', scope: ['walls'] }).enclosed).toBe(true);
    expect(selection({ scopeMode: 'partial', scope: ['roof'] }).enclosed).toBe(true);
  });
});
