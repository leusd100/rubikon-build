import { NBSP, formatRoofSlope } from '../../../lib/configurator/deriveSummary';
import { resolveRidgeHeightM, withRidge, withSpanRuleRidge } from '../../../lib/configurator/domainModel';
import {
  RIDGE_HEIGHT_STEP_M,
  clampRidgeHeightM,
  ridgeHeightRangeM,
} from '../../../lib/configurator/parametricModel';
import {
  DIMENSION_BOUNDS,
  clampDimension,
  withConfirmed,
  withSizeAnswered,
  SIZE_LABELS,
  type ConfiguratorState,
  type Dimensions,
} from '../../../lib/configurator/types';
import { keepShortWords } from '../../../lib/typography';
import { ControlDetails, ControlGroup, type ModelControlProps } from './ControlGroup';
import { formatMetres } from './dimensionInput';
import { NumericField } from './NumericField';

/**
 * The ridge's hint: the range, then the slope and where it comes from (10.10, audit F102: three sentences repeated the
 * field's number and gave the slope in percent too). The visitor's ridge is kept as typed and held in the range
 * (04.10), so a ridge the sizes moved is said to be the range's end, not «ваше значення» — the hint used to call a
 * clamped 8,3 м the visitor's after they typed 11,5 м.
 */
function ridgeHintFor(state: ConfiguratorState, range: { min: number; max: number }, slope: string): string {
  const rangeText = `Від ${formatMetres(range.min)} до ${formatMetres(range.max)}${NBSP}м.`;
  const Slope = slope.charAt(0).toUpperCase() + slope.slice(1);
  if (!state.ridgeEdited) return keepShortWords(`${rangeText} ${Slope}${NBSP}— підібраний за шириною ангара.`);
  const shown = resolveRidgeHeightM(state);
  if (shown === state.ridgeHeightM) return keepShortWords(`${rangeText} ${Slope}${NBSP}— за вашою висотою в конику.`);
  const typed = `Ваші ${formatMetres(state.ridgeHeightM)}${NBSP}м повернуться, щойно розміри це дозволять.`;
  const end = shown > state.ridgeHeightM ? 'найнижчий' : 'найвищий';
  return keepShortWords(`${rangeText} Показано ${end} коник для цих розмірів, ${slope}. ${typed}`);
}

export function DimensionControls({ state, onChange, domain }: ModelControlProps) {
  // The ridge's legal range depends on the CURRENT width and eave height, so it is recomputed on every render rather
  // than read from a static table. The value shown is the resolved one: the span rule's until the visitor edits it.
  const ridgeRange = ridgeHeightRangeM(state.dimensions.width, state.dimensions.height);
  const ridgeValue = resolveRidgeHeightM(state);
  const ridgeHint = ridgeHintFor(state, ridgeRange, formatRoofSlope(domain.roof.pitchDeg));

  // At the configurator's largest sizes, the way to a larger hangar (owner, 08.10: the common sizes here, the rest in the request)
  const atLargest = state.dimensions.width === DIMENSION_BOUNDS.width.max || state.dimensions.length === DIMENSION_BOUNDS.length.max;

  // The sizes change only the sizes (04.10). The gates, the door and an edited ridge stay as the visitor chose them and are
  // held to what fits by deriveDomainModel, which the drawing, the stamp, the lead and these controls all read: dragging
  // the width to 12 and back to 24 used to cost the second gate and the door for good, and a typed «5,5» lost the
  // «Для заїзду техніки» gate to the «5» on the way. The same rule as the scope's — a choice is held, never cleared.
  function setDimension(key: keyof Dimensions, value: number) {
    // the size set is the visitor's, the other two stay the example's until set (Phase 4: the lead tells them apart)
    onChange(withSizeAnswered(withConfirmed({ ...state, dimensions: { ...state.dimensions, [key]: value } }, 'dimensions'), key));
  }

  function setRidge(ridgeHeightM: number) {
    // Only a changed value is the visitor's own ridge: focusing the field and leaving it (a blur commits the value it
    // shows) must not stop the ridge following the width.
    if (ridgeHeightM === ridgeValue) return;
    onChange(withConfirmed(withRidge(state, ridgeHeightM), 'dimensions'));
  }

  return (
    <ControlGroup id="dimensions">
      {(['width', 'length', 'height'] as const).map((key) => (
        <NumericField
          key={key}
          inputId={`hc-dimension-${key}`}
          label={SIZE_LABELS[key]}
          value={state.dimensions[key]}
          min={DIMENSION_BOUNDS[key].min}
          max={DIMENSION_BOUNDS[key].max}
          step={DIMENSION_BOUNDS[key].step}
          clamp={(v) => clampDimension(key, v)}
          onCommit={(v) => setDimension(key, v)}
        />
      ))}
      {/* «Точних розмірів ще немає» (07.10): a request without invented numbers — the drawing keeps its sizes as an
          orientation, and the lead says the sizes are still to be found */}
      <label className="hc-checkbox-row hc-sizes-unknown">
        <input type="checkbox" checked={state.sizesUnknown} onChange={() => onChange({ ...state, sizesUnknown: !state.sizesUnknown })} />
        <span>Точних розмірів ще немає — уточнимо разом</span>
      </label>
      {state.sizesUnknown && <p className="hc-field-note">На кресленні — орієнтовні розміри, їх можна змінювати.</p>}
      {atLargest && (
        <p className="hc-field-note">
          У конфігураторі — до {DIMENSION_BOUNDS.width.max}{NBSP}×{NBSP}{DIMENSION_BOUNDS.length.max}{NBSP}м. Більший ангар? Вкажіть розміри в заявці.
        </p>
      )}
      {/* The ridge is a refinement, not a first question (07.10): folded, unless the visitor set it */}
      <ControlDetails className="hc-more" reveal={state.ridgeEdited}>
        {/* what it does, not the field's name again (10.10, audit F102); the field's own label is for screen readers
            (configurator-controls.css, F51) */}
        <summary>Змінити висоту в конику</summary>
        <NumericField
          inputId="hc-dimension-ridge"
          label="Висота в конику"
          value={ridgeValue}
          min={ridgeRange.min}
          max={ridgeRange.max}
          step={RIDGE_HEIGHT_STEP_M}
          hint={ridgeHint}
          clamp={(v) => clampRidgeHeightM(v, state.dimensions.width, state.dimensions.height)}
          onCommit={setRidge}
        >
          {/* The way back to the span rule, which an edited ridge never had (04.10) */}
          {state.ridgeEdited && (
            <button
              type="button"
              className="hc-field-reset"
              onClick={() => {
                onChange(withConfirmed(withSpanRuleRidge(state), 'dimensions'));
                // the button goes with the edit: the field it belonged to keeps the focus and shows the new value
                window.requestAnimationFrame(() => document.getElementById('hc-dimension-ridge')?.focus());
              }}
            >
              {/* an action, not a mode (10.10, audit F102: «Підбирати…») */}
              Повернути ухил за шириною
            </button>
          )}
        </NumericField>
      </ControlDetails>
    </ControlGroup>
  );
}
