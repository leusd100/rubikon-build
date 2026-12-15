import { describe, expect, it } from 'vitest';
import { shownGatesPressed, withOpeningsAnswer } from '../../../app/components/configurator/controls/openingAnswers';
import { deriveDomainModel } from '../../../app/lib/configurator/domainModel';
import { DEFAULT_CONFIGURATOR_STATE as example, type ConfiguratorState } from '../../../app/lib/configurator/types';

function atWidth(state: ConfiguratorState, width: number): ConfiguratorState {
  return { ...state, dimensions: { ...state.dimensions, width } };
}

function shown(state: ConfiguratorState) {
  const { gates, gateType, doors } = deriveDomainModel(state);
  return { gates, gateType, doors };
}

describe('opening answers', () => {
  it('confirms only the visible example, leaving a hidden example door out', () => {
    const narrow = atWidth(example, 10);
    const displayed = shown(narrow);
    expect(displayed.doors).toBe(0);
    const chosen = shownGatesPressed(narrow, displayed, displayed.gates);
    expect(chosen).toMatchObject({ ...displayed, confirmed: ['openings'] });
    expect(narrow.doors).toBe(1);
    expect(narrow.confirmed).toEqual([]);
  });

  it('keeps the requested second gate through a door change until both gates fit again', () => {
    const chosen = withOpeningsAnswer(example, shown(example), { gates: 2, gateType: 'double' });
    const narrow = atWidth(chosen, 10);
    expect(shown(narrow).gates).toBe(1);
    const edited = withOpeningsAnswer(narrow, shown(narrow), { doors: 0 });
    expect(edited.gates).toBe(2);
    expect(shown(atWidth(edited, 24))).toEqual({ gates: 2, gateType: 'double', doors: 0 });
  });

  it('replaces the held count only when the visitor confirms the displayed count', () => {
    const chosen = withOpeningsAnswer(example, shown(example), { gates: 2, gateType: 'double' });
    const narrow = atWidth(chosen, 10);
    const displayed = shown(narrow);
    expect(shownGatesPressed(narrow, displayed, 0)).toBeNull();
    expect(shownGatesPressed(narrow, displayed, 1)).toMatchObject({ gates: 1, gateType: 'double' });
    expect(narrow.gates).toBe(2);
  });
});
