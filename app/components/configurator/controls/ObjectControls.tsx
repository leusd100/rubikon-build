import { NBSP } from '../../../lib/configurator/deriveSummary';
import { withPurpose } from '../../../lib/configurator/domainModel';
import {
  BUILD_REGIONS,
  LIFTING_EQUIPMENT_ANSWERS,
  LIFTING_EQUIPMENT_ANSWER_ORDER,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_ORDER,
  PURPOSE_LABELS,
  PURPOSE_ORDER,
  TEMPERATURE_ORDER,
  UNKNOWN_REGION_LABEL,
  isBuildRegion,
  type ColdStoreTemperature,
  type ObjectProfile,
} from '../../../lib/configurator/objectProfile';
import {
  INTERNAL_SUPPORTS_ANSWERS,
  INTERNAL_SUPPORTS_ORDER,
  type ConfiguratorState,
} from '../../../lib/configurator/types';
import { keepShortWords } from '../../../lib/typography';
import { formatNumber } from '../../../lib/configurator/formatNumber';
import {
  ControlGroup,
  type ControlProps,
  type ModelControlProps,
  NOT_YET,
  TileLabel,
  type TileWords,
} from './ControlGroup';

/** «Яка температура всередині?» — a cold store's one more question (10.10, owner); its answer goes to the manager only */
const TEMPERATURE_WORDS: Record<ColdStoreTemperature, TileWords> = {
  // what it does, and on which side of zero (10.10, owner: «краще писати не "плюсова"»)
  chilled: { word: 'Охолодження', detail: `від 0${NBSP}°C` },
  frozen: { word: 'Заморозка', detail: `нижче 0${NBSP}°C` },
  unknown: { word: NOT_YET },
};

function withObjectProfile(state: ConfiguratorState, answer: Partial<ObjectProfile>): ConfiguratorState {
  return { ...state, objectProfile: { ...state.objectProfile, ...answer } };
}

export function NeedControls({ state, onChange }: ControlProps) {
  const { objectProfile } = state;

  return (
    <ControlGroup id="need">
      {/* «Відповіді», not «Дві відповіді» (10.10): a cold store adds a third */}
      <p className="hc-field-note hc-object-note">Відповіді можна пропустити: від них залежить, що запропонуємо.</p>
      <div className="hc-field">
        <div className="hc-field-head">
          <span id="hc-purpose-label">Для чого ангар?</span>
        </div>
        {/* «Ще не знаю» is a chip of its own (07.10): a chosen chip pressed again used to take the answer back, which no
            radio button does */}
        <div className="hc-option-cards hc-chips" role="radiogroup" aria-labelledby="hc-purpose-label">
          {PURPOSE_ORDER.map((option) => (
            <label key={option} className="hc-option-card">
              <input
                type="radio"
                name="hc-purpose"
                value={option}
                checked={objectProfile.purpose === option}
                // a cold store brings the warm hangar as the example's, until the visitor answers (10.10)
                onChange={() => onChange(withPurpose(state, option))}
              />
              <span>{PURPOSE_LABELS[option]}</span>
            </label>
          ))}
          <label className="hc-option-card">
            <input
              type="radio"
              name="hc-purpose"
              value=""
              checked={objectProfile.purpose === null}
              onChange={() => onChange(withPurpose(state, null))}
            />
            <span>Ще не знаю</span>
          </label>
        </div>
      </div>
      {/* A cold store's one more question, under its purpose (10.10, owner). The answer goes to the manager as said: the
          configurator draws nothing from it and claims nothing — no panel, no insulation value. */}
      {objectProfile.purpose === 'coldStore' && (
        <div className="hc-field hc-follow-up">
          <div className="hc-field-head">
            <span id="hc-temperature-label">Яка температура всередині?</span>
          </div>
          <div className="hc-option-cards hc-tiles" role="radiogroup" aria-labelledby="hc-temperature-label">
            {TEMPERATURE_ORDER.map((option) => (
              <label key={option} className="hc-option-card">
                <input
                  type="radio"
                  name="hc-temperature"
                  value={option}
                  checked={objectProfile.temperature === option}
                  onChange={() => onChange(withObjectProfile(state, { temperature: option }))}
                />
                <TileLabel {...TEMPERATURE_WORDS[option]} />
              </label>
            ))}
          </div>
        </div>
      )}
      <div className="hc-field">
        <div className="hc-field-head">
          <label htmlFor="hc-object-region">Де будуємо?</label>
        </div>
        <select
          id="hc-object-region"
          className="hc-select"
          value={objectProfile.region}
          onChange={(event) => {
            const region = event.target.value;
            if (isBuildRegion(region)) onChange(withObjectProfile(state, { region }));
          }}
        >
          <option value="unknown">{UNKNOWN_REGION_LABEL}</option>
          {BUILD_REGIONS.map((region) => (
            <option key={region} value={region}>{region}</option>
          ))}
        </select>
      </div>
    </ControlGroup>
  );
}

export function SpaceControls({ state, onChange, domain }: ModelControlProps) {
  const { objectProfile } = state;

  return (
    <ControlGroup id="space">
      <div className="hc-field">
        {/* the client's question, not the engineer's (10.10, owner): «Колони всередині ангара: Можна / Не можна» */}
        <div className="hc-field-head">
          <span id="hc-supports-label">Потрібен простір без колон усередині?</span>
        </div>
        <div className="hc-option-cards hc-chips" role="radiogroup" aria-labelledby="hc-supports-label">
          {INTERNAL_SUPPORTS_ORDER.map((option) => (
            <label key={option} className="hc-option-card">
              <input
                type="radio"
                name="hc-supports"
                value={option}
                checked={state.internalSupports === option}
                onChange={() => onChange({ ...state, internalSupports: option })}
              />
              <span>{INTERNAL_SUPPORTS_ANSWERS[option]}</span>
            </label>
          ))}
        </div>
        {/* No type of structure (10.10, audit F37): it promised «ферму» where 12–20 m draw a portal frame. In the answers'
            words since round 5 (10.10): it sent the visitor to a «Не можна» no longer there */}
        <p className="hc-field-note">
          {keepShortWords('Ряд колон посередині ділить ширину на два прольоти. Без колон — один проліт на всю ширину: '
            + 'креслення покаже такий каркас, а конструкцію під нього підбере проєктувальник.')}
        </p>
        {/* «Колони можна» where the drawing has no centre row to show — a portal frame, under 18 m (10.10, owner: the
            answer «не працює» when nothing on the drawing moved): why, and that the answer still goes on */}
        {state.internalSupports === 'allowed' && domain.structural.scheme !== 'centerSupport' && (
          <p className="hc-field-note">
            {keepShortWords(`На ширині ${formatNumber(state.dimensions.width)}${NBSP}м креслення показує раму без колон посередині. Вашу відповідь передамо проєктувальнику.`)}
          </p>
        )}
      </div>
      <div className="hc-field">
        {/* asked as the client would say it (10.10, owner); the lead names the equipment (objectProfile.ts) */}
        <div className="hc-field-head">
          <span id="hc-lifting-label">Буде кран-балка або тельфер?</span>
        </div>
        <div className="hc-option-cards hc-chips" role="radiogroup" aria-labelledby="hc-lifting-label">
          {LIFTING_EQUIPMENT_ANSWER_ORDER.map((option) => (
            <label key={option} className="hc-option-card">
              <input
                type="radio"
                name="hc-lifting"
                value={option}
                checked={objectProfile.lifting === option}
                onChange={() => onChange(withObjectProfile(state, { lifting: option }))}
              />
              <span>{LIFTING_EQUIPMENT_ANSWERS[option]}</span>
            </label>
          ))}
        </div>
      </div>
    </ControlGroup>
  );
}

export function ProjectControls({ state, onChange }: ControlProps) {
  const { objectProfile } = state;

  return (
    <ControlGroup id="project">
      <div className="hc-field">
        <div className="hc-option-cards hc-chips" role="radiogroup" aria-labelledby="hc-project-heading">
          {PROJECT_STATUS_ORDER.map((option) => (
            <label key={option} className="hc-option-card">
              <input
                type="radio"
                name="hc-project"
                value={option}
                checked={objectProfile.project === option}
                onChange={() => onChange(withObjectProfile(state, { project: option }))}
              />
              <span>{PROJECT_STATUS_LABELS[option]}</span>
            </label>
          ))}
        </div>
      </div>
    </ControlGroup>
  );
}
