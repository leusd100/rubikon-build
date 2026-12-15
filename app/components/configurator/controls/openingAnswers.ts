import { withConfirmed, type ConfiguratorState, type GatesCount } from '../../../lib/configurator/types';

type ShownOpenings = Pick<ConfiguratorState, 'gates' | 'gateType' | 'doors'>;

/**
 * An answer about the openings (04.10: each control sets only its own choice). The example's openings the sizes leave no
 * room for are nobody's to keep (10.10, QA: walls of 4 m showed «0» gates, and a door answered put the example's
 * 4 × 4 m gate under «Вибрана конфігурація»): the first answer takes the rest as the drawing shows them. A choice the
 * visitor made is still held, never cleared — deriveDomainModel places what fits, and the rest returns with the room.
 */
export function withOpeningsAnswer(state: ConfiguratorState, shown: ShownOpenings, answer: Partial<ShownOpenings>): ConfiguratorState {
  const base = state.confirmed.includes('openings') ? state : { ...state, ...shown };
  return withConfirmed({ ...base, ...answer }, 'openings');
}

/** The shown gate count pressed: an answer — and where it is not the one held (walls too low for the gates), it becomes
 *  the choice: «0» says «без воріт» (10.10, QA). Null for a count not shown: its own change answers it. */
export function shownGatesPressed(state: ConfiguratorState, shown: ShownOpenings, option: GatesCount): ConfiguratorState | null {
  if (shown.gates !== option) return null;
  // always from what is shown: confirming the raw state made the example's hidden door (no room for it at 10–15 m beside
  // two gates, 19.11) the visitor's choice. Answered openings that match give the same state as before.
  return withOpeningsAnswer(state, shown, { gates: option });
}
