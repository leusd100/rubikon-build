import { NBSP, formatSize, gatesCountPhrase } from '../../../lib/configurator/deriveSummary';
import {
  DOOR_DIMENSIONS_M,
  GATE_DIMENSIONS_M,
  doorFits,
  gateHeightFits,
  maxGateCountThatFits,
} from '../../../lib/configurator/parametricModel';
import {
  DIMENSION_BOUNDS,
  DOOR_LABELS,
  DOOR_SWITCH_ORDER,
  GATES_OPTIONS,
  GATE_TYPE_LABELS,
  GATE_TYPE_ORDER,
  type ConfiguratorState,
  type DoorCount,
  type GateType,
  type GatesCount,
} from '../../../lib/configurator/types';
import { keepShortWords } from '../../../lib/typography';
import { ControlGroup, ScopeLink, type ScopeLinkedProps, TileLabel } from './ControlGroup';
import { formatMetres } from './dimensionInput';
import { shownGatesPressed, withOpeningsAnswer } from './openingAnswers';

/** The lowest wall height, on the slider's own steps, a gate type stands under */
function wallHeightFor(gateType: GateType): number {
  const { min, max, step } = DIMENSION_BOUNDS.height;
  for (let h = min; h <= max; h += step) if (gateHeightFits(gateType, h)) return h;
  return max;
}

/** Says why the openings shown are not the ones chosen — with the reason (08.10, audit: «лише ті, що вміщуються» while
 *  none did, and the greyed options said nothing) and, since 09.10 (owner), what the scheme draws instead, in the
 *  stamp's terms (deriveSummary heldGatesReason). The choice is held and comes back with the room. */
function heldOpeningsNote(
  state: ConfiguratorState,
  shown: Readonly<{ gates: number; gateType: GateType }>,
  gatesHeld: boolean,
  doorHeld: boolean,
): string | null {
  const back = 'Ваш вибір повернеться, щойно розміри це дозволять.';
  const gate = GATE_DIMENSIONS_M[state.gateType];
  const size = formatSize(gate.widthM, gate.heightM);
  let gates: string | null = null;
  if (gatesHeld && !gateHeightFits(state.gateType, state.dimensions.height)) {
    const drawn = GATE_DIMENSIONS_M[shown.gateType];
    gates = `Ворота ${size} потребують стін від ${formatMetres(wallHeightFor(state.gateType))}${NBSP}м.`;
    if (shown.gates > 0) gates += ` У схемі показано ${GATE_TYPE_LABELS[shown.gateType].toLowerCase()}, ${formatSize(drawn.widthM, drawn.heightM)}.`;
  } else if (gatesHeld) {
    const width = `${formatMetres(state.dimensions.width)}${NBSP}м`;
    gates = shown.gates > 0
      ? `За ширини ${width} вміщуються лише ${gatesCountPhrase(shown.gates)} ${size}${NBSP}— їх показано у схемі.`
      : `Ворота ${size} у такій кількості не вміщуються за ширини ${width}.`;
  }
  const door = doorHeld ? 'Для дверей немає місця за цієї ширини й цих воріт.' : null;
  const said = [gates, door].filter(Boolean).join(' ');
  return said ? keepShortWords(`${said} ${back}`) : null;
}

export function OpeningControls({ state, onChange, domain, openScope }: ScopeLinkedProps) {
  // The openings as placed — held to what fits at these sizes (deriveDomainModel). The controls show these; the
  // visitor's own choice stays in the state and returns once it fits (04.10).
  const shown = { gates: domain.gates, gateType: domain.gateType, doors: domain.doors };
  // held: asked and not drawn — the example's openings are never held, they follow what fits (domainModel, 19.11)
  const asked = domain.requestedOpenings;
  const gatesHeld = asked.gates !== shown.gates || asked.gateType !== shown.gateType;
  const doorHeld = asked.doors !== shown.doors;
  // what the drawing, the stamp and the lead treat as asked for: the mode's works (drawnScope), not the kept list
  const wallsInScope = domain.scope.walls;
  const heldNote = wallsInScope ? heldOpeningsNote(state, shown, gatesHeld, doorHeld) : null;

  function setGates(gates: GatesCount) {
    onChange(withOpeningsAnswer(state, shown, { gates }));
  }

  function setGateType(gateType: GateType) {
    onChange(withOpeningsAnswer(state, shown, { gateType }));
  }

  function setDoors(doors: DoorCount) {
    onChange(withOpeningsAnswer(state, shown, { doors }));
  }

  return (
    <ControlGroup id="openings">
      {!wallsInScope && (
        <p className="hc-field-note hc-field-note-warning">
          Ворота й{NBSP}двері — це прорізи в{NBSP}стінах. Увімкніть «Стіни» в{NBSP}<ScopeLink onOpen={openScope} />, щоб їх
          обрати. Поточний вибір збережеться.
        </p>
      )}
      {/* The question and its short answers on one row (10.10): «Ворота» over three tiles took a row of its own */}
      <div className="hc-inline-field">
        <div className="hc-field-head">
          <span id="hc-gate-count-label">Ворота</span>
        </div>
        <div className="hc-option-cards hc-option-cards-compact" role="radiogroup" aria-labelledby="hc-gate-count-label">
          {GATES_OPTIONS.map((option) => {
            // Phase 3F.1, brief §B2-B3: a gate count is only offered if the CURRENTLY selected
            // gate type actually fits that many times at the current width/eave height — real,
            // fixed-size gates (GATE_DIMENSIONS_M), not scaled to fit. 0 is always available.
            const disabled = option > 0 && (!wallsInScope
              || !gateHeightFits(shown.gateType, state.dimensions.height)
              || option > maxGateCountThatFits(shown.gateType, state.dimensions.width));
            return (
              <label key={option} className="hc-option-card" aria-disabled={disabled}>
                <input
                  type="radio"
                  name="hc-gates"
                  checked={shown.gates === option}
                  disabled={disabled}
                  onChange={() => setGates(option)}
                  onClick={() => {
                    const next = shownGatesPressed(state, shown, option);
                    if (next) onChange(next);
                  }}
                />
                <span>{option}</span>
              </label>
            );
          })}
        </div>
      </div>
      {/* Only meaningful once there is a gate to size, so it is hidden at zero rather than
          shown disabled — a control that cannot do anything is noise. */}
      {shown.gates > 0 && (
        <div
          className="hc-option-cards hc-gate-types"
          role="radiogroup"
          aria-label="Тип воріт"
        >
          {GATE_TYPE_ORDER.map((option) => {
            // Phase 3F.1: a type is only offered if it clears the eave line at the CURRENT
            // count already selected — switching type never silently rescales anything.
            const disabled = !wallsInScope
              || !gateHeightFits(option, state.dimensions.height)
              || shown.gates > maxGateCountThatFits(option, state.dimensions.width);
            return (
              <label key={option} className="hc-option-card" aria-disabled={disabled}>
                <input
                  type="radio"
                  name="hc-gate-type"
                  checked={shown.gateType === option}
                  disabled={disabled}
                  onChange={() => setGateType(option)}
                  onClick={() => { if (shown.gateType === option) onChange(withOpeningsAnswer(state, shown, {})); }}
                />
                {/* the size in the name (07.10), not in a note under the buttons */}
                {/* the type and its size on two lines, as the shell's tiles (10.10, QA: «Стандартні ·» / «4 × 4 м»
                    broke after its «·» on a phone) */}
                <TileLabel word={GATE_TYPE_LABELS[option]} detail={formatSize(GATE_DIMENSIONS_M[option].widthM, GATE_DIMENSIONS_M[option].heightM)} />
              </label>
            );
          })}
        </div>
      )}
      {/* «Службові двері: Так / Ні» (10.10, owner): one switch on the question's row — «Двері» over «Без дверей» and «1»
          read as a count to tune. The door's size and place are said once it is asked for. */}
      <div className="hc-field hc-door-field hc-inline-field">
        <div className="hc-field-head">
          <span id="hc-doors-label">Службові двері</span>
        </div>
        <div className="hc-option-cards hc-chips hc-door-options" role="radiogroup" aria-labelledby="hc-doors-label">
          {DOOR_SWITCH_ORDER.map((option) => {
            // Disabled rather than hidden, and only ever for a real reason: at this width the
            // door has no position clear of the corners, the gates and the centre-support line —
            // where one stands, as the model decides it (09.10, audit F60: the same scheme)
            const disabled = option > 0 && (!wallsInScope
              || !doorFits(shown.gates, shown.gateType, state.dimensions.width, domain.structural.scheme === 'centerSupport'));
            return (
              <label className="hc-option-card" key={option}>
                <input
                  type="radio"
                  name="hc-doors"
                  value={option}
                  checked={shown.doors === option}
                  disabled={disabled}
                  aria-disabled={disabled}
                  onChange={() => setDoors(option)}
                  onClick={() => { if (shown.doors === option) onChange(withOpeningsAnswer(state, shown, {})); }}
                />
                <span>{DOOR_LABELS[option]}</span>
              </label>
            );
          })}
        </div>
        {/* Without gates the door goes to the quarter points of the gable end (doorCandidateXs): it said «поруч із
            воротами» there too (04.10) */}
        {wallsInScope && shown.doors > 0 && (
          <p className="hc-field-note">
            Двері {formatSize(DOOR_DIMENSIONS_M.widthM, DOOR_DIMENSIONS_M.heightM)}. Місце підбираємо автоматично{NBSP}—{' '}
            {shown.gates > 0 ? <>поруч із{NBSP}воротами, поза колонами.</> : <>у{NBSP}торцевій стіні, поза колонами.</>}
          </p>
        )}
      </div>

      {heldNote && <p className="hc-field-note hc-field-note-warning">{heldNote}</p>}
    </ControlGroup>
  );
}
