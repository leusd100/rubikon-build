import { NBSP } from '../../../lib/configurator/deriveSummary';
import {
  FOUNDATION_TYPE_LABELS,
  FOUNDATION_TYPE_ORDER,
  SCOPE_LABELS,
  SCOPE_ORDER,
  hasScopeItem,
  toggleScopeItem,
  withConfirmed,
  SCOPE_MODE_LABELS,
  SCOPE_MODE_ORDER,
  type ScopeMode,
  type FoundationType,
} from '../../../lib/configurator/types';
import { ControlGroup, type ModelControlProps } from './ControlGroup';

export function FoundationControls({ state, onChange, domain }: ModelControlProps) {
  const foundationInScope = domain.scope.foundation;

  function setFoundationType(foundationType: FoundationType) {
    onChange({ ...state, foundationType });
  }

  return (
    <ControlGroup id="foundation">
      <div className="hc-option-cards" role="radiogroup" aria-labelledby="hc-foundation-heading">
        {FOUNDATION_TYPE_ORDER.map((option) => (
          <label key={option} className="hc-option-card" aria-disabled={!foundationInScope}>
            <input
              type="radio"
              name="hc-foundation-type"
              checked={state.foundationType === option}
              disabled={!foundationInScope}
              onChange={() => setFoundationType(option)}
            />
            <span>{FOUNDATION_TYPE_LABELS[option]}</span>
          </label>
        ))}
      </div>
      {!foundationInScope && (
        <p className="hc-field-note hc-field-note-warning">
          Фундамент не входить в обсяг заявки.
        </p>
      )}
      <p className="hc-field-note">
        Тут можна вказати попереднє побажання: тип фундаменту визначає проєктувальник за даними майданчика й навантаженнями.
      </p>
    </ControlGroup>
  );
}

// "Обсяг заявки" is the master fact for everything else. A cladding system, a colour or an opening for a surface the
// customer is not asking for is not something they can order, and offering it is how the summary ended up
// contradicting its own Обсяг line. Those controls are DISABLED, never cleared: dropping walls to look at the frame
// and putting them back must not cost the visitor their gate choice.
export function ScopeControls({ state, onChange, domain }: ModelControlProps) {
  const wallsInScope = domain.scope.walls;
  // Gates or a door the visitor chose, left out with the walls (10.10, audit F32): said beside the box that did it
  const openingsWithoutWalls = !wallsInScope && state.confirmed.includes('openings') && (state.gates > 0 || state.doors > 0);

  // neutral (10.10, audit F42): «…після перегляду проєкту» stayed beside «Ще немає», while the stamp said «проєкту ще немає»
  let scopeNote = 'Остаточний склад робіт уточнимо разом.';
  if (state.scopeMode === 'help') scopeNote = 'Розберемо разом, що робимо ми, а що організуємо, — після перегляду ваших даних.';
  // an empty list is said so, without blocking the request (07.10, audit)
  else if (state.scopeMode === 'partial' && state.scope.length === 0) scopeNote = 'Позначте хоча б одну роботу або оберіть «Допоможіть визначити».';

  // The mode alone (07.10, audit: switching wiped the list): «Комплекс робіт» and «Допоможіть визначити» draw the whole
  // set (domainModel.ts drawnScope), «Окремі роботи» the visitor's list, kept while they looked at another mode
  function setScopeMode(scopeMode: ScopeMode) {
    onChange(withConfirmed({ ...state, scopeMode }, 'scope'));
  }

  function setScope(item: (typeof SCOPE_ORDER)[number]) {
    onChange(withConfirmed({ ...state, scope: toggleScopeItem(state.scope, item) }, 'scope'));
  }

  return (
    <ControlGroup id="scope">
      {/* The whole set, some works, or help to decide (07.10): four boxes ticked in advance read as already chosen */}
      <div className="hc-option-cards hc-chips" role="radiogroup" aria-labelledby="hc-scope-heading">
        {SCOPE_MODE_ORDER.map((option) => (
          <label key={option} className="hc-option-card">
            <input
              type="radio"
              name="hc-scope-mode"
              checked={state.scopeMode === option}
              onChange={() => setScopeMode(option)}
              onClick={() => { if (state.scopeMode === option) onChange(withConfirmed(state, 'scope')); }}
            />
            <span>{SCOPE_MODE_LABELS[option]}</span>
          </label>
        ))}
      </div>
      {state.scopeMode === 'partial' && (
        <div className="hc-option-list hc-scope-list">
          {SCOPE_ORDER.map((item) => {
            const checked = hasScopeItem(state.scope, item);
            return (
              <label key={item} className="hc-checkbox-row">
                <input type="checkbox" checked={checked} onChange={() => setScope(item)} />
                <span>{SCOPE_LABELS[item]}</span>
              </label>
            );
          })}
        </div>
      )}
      {openingsWithoutWalls && (
        <p className="hc-field-note">Ворота й{NBSP}двері без стін у{NBSP}заявку не потрапляють; ваш вибір збережеться.</p>
      )}
      <p className="hc-field-note">
        {scopeNote}
      </p>
    </ControlGroup>
  );
}
