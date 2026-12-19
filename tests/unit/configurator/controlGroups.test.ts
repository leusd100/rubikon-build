import { describe, expect, it } from 'vitest';
import { CONTROL_GROUP_TITLES, CONTROL_STEPS } from '../../../app/lib/configurator/controlGroups';

describe('hangar configurator steps', () => {
  it('keeps the order used by the saved draft step index', () => {
    expect(CONTROL_STEPS.map((step) => step.id)).toEqual(['task', 'size', 'shell', 'frame', 'check']);
  });

  it('assigns each group to exactly one step', () => {
    const groups = CONTROL_STEPS.flatMap((step) => step.groups);
    expect(groups.sort()).toEqual(Object.keys(CONTROL_GROUP_TITLES).sort());
  });

  it('keeps cladding inside the envelope choice and the project question with scope', () => {
    expect(CONTROL_STEPS.map(({ title, groups }) => [title, groups.map((id) => CONTROL_GROUP_TITLES[id])])).toEqual([
      ['Задача', ['Задача']],
      ['Габарити', ['Габарити']],
      ['Стіни й ворота', ['Який ангар потрібен?', 'Фундамент', 'Ворота й двері']],
      ['Каркас', ['Простір усередині']],
      ['Обсяг', ['Обсяг робіт', 'Чи є у вас проєкт?']],
    ]);
  });
});
