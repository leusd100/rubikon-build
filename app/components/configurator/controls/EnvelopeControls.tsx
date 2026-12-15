import { NBSP } from '../../../lib/configurator/deriveSummary';
import {
  materialsSetApart,
  withEffectiveShell,
  withShellAnswer,
  withShellConfirmedAgain,
  withShellMaterial,
} from '../../../lib/configurator/domainModel';
import {
  CLADDING_SYSTEM_LABELS,
  CLADDING_SYSTEM_ORDER,
  type CladdingSystem,
  type EnvelopeChoice,
} from '../../../lib/configurator/types';
import { keepShortWords } from '../../../lib/typography';
import {
  ControlDetails,
  ControlGroup,
  NOT_YET,
  ScopeLink,
  type ScopeLinkedProps,
  TileLabel,
  type TileWords,
} from './ControlGroup';

/** «Який ангар потрібен?» answered from the client's side (10.10, owner): the warmth and the material in one answer. It
 *  was «Чи потрібне утеплення?» over «Без утеплення / Утеплений», then the walls and the roof one by one. */
const SHELL_PRESET_ORDER: EnvelopeChoice[] = ['cold', 'insulated', 'undecided'];
const SHELL_PRESET_WORDS: Record<EnvelopeChoice, TileWords> = {
  // by the insulation, as the stamp says it (10.10, owner): «Холодний / Теплий» stood beside «Холодильний склад»
  cold: { word: 'Без утеплення', detail: 'профнастил' },
  // the material as the stamp and the brief name it (10.10, QA: «сендвіч-панелі» here, «Сендвіч-панель» there)
  insulated: { word: 'Утеплений', detail: 'сендвіч-панель' },
  undecided: { word: NOT_YET },
};

/** A cold store's note under the shell (10.10): why there is no «Без утеплення», and while its warm hangar is a
 *  suggestion, the way to answer it */
function coldStoreShellNote(suggestion: boolean): string {
  const why = 'Холодильному складу потрібні утеплені стіни й покрівля, тому «Без утеплення» тут недоступний.';
  return keepShortWords(suggestion ? `${why} Натисніть «Утеплений», щоб підтвердити.` : why);
}

/** A shell tile off: no walls or roof in the request, or a cold store's «Без утеплення» (10.10, owner) */
const shellTileOff = (option: EnvelopeChoice, hasScope: boolean, coldStore: boolean) => !hasScope || (coldStore && option === 'cold');

export function EnvelopeControls({ state, onChange, domain, openScope }: ScopeLinkedProps) {
  // the shell as shown: a cold store's suggestion over a sheet the visitor answered, theirs kept underneath (domainModel)
  const shellState = withEffectiveShell(state);
  const shellApart = materialsSetApart(shellState);
  const wallsInScope = domain.scope.walls;
  const roofInScope = domain.scope.roof;
  // "Контур" sets the wall AND roof systems together, so it stays available while either surface
  // is being asked for.
  const hasEnvelopeScope = wallsInScope || roofInScope;
  const { objectProfile } = state;
  // the warm hangar a cold store brought, not yet answered: both topics still the (purpose's) example's (10.10)
  const coldStore = objectProfile.purpose === 'coldStore';
  const coldStoreSuggestion = coldStore && domain.exampleTopics.includes('envelope') && domain.exampleTopics.includes('cladding');
  /** A cold store is never in profiled sheet (10.10, owner): its «Без утеплення» and the sheet in the fold are off */
  const sheetOff = (system: CladdingSystem) => coldStore && system === 'profiled-sheet';

  // «Який ангар потрібен?» (10.10, owner): a preset brings its materials and answers both topics; a material set under
  // «Налаштувати окремо» answers the same question in detail (domainModel.ts withShellAnswer, withShellMaterial). Still
  // a starting point, never a lock (brief §18): the fold changes either surface after the preset.
  function setShellPreset(envelope: EnvelopeChoice) {
    onChange(withShellAnswer(shellState, envelope));
  }

  function setShellMaterial(surface: 'wallSystem' | 'roofSystem', system: CladdingSystem) {
    onChange(withShellMaterial(shellState, surface, system));
  }

  return (
    <ControlGroup id="envelope">
      <div className="hc-option-cards hc-tiles" role="radiogroup" aria-labelledby="hc-envelope-heading">
        {SHELL_PRESET_ORDER.map((option) => {
          const words = SHELL_PRESET_WORDS[option];
          // the chosen preset's materials changed in the fold: its tile no longer promises them
          const apart = option === shellState.envelope && option !== 'undecided' && shellApart;
          const off = shellTileOff(option, hasEnvelopeScope, coldStore);
          return (
            <label key={option} className="hc-option-card" aria-disabled={off}>
              <input
                type="radio"
                name="hc-envelope"
                value={option}
                checked={shellState.envelope === option}
                disabled={off}
                onChange={() => setShellPreset(option)}
                onClick={() => { if (shellState.envelope === option) onChange(withShellConfirmedAgain(shellState)); }}
              />
              <TileLabel word={words.word} detail={apart ? 'налаштовано окремо' : words.detail} apart={apart} />
            </label>
          );
        })}
      </div>
      {/* a cold store: why there is no «Без утеплення», and while its warm hangar is a suggestion, the way to answer it */}
      {hasEnvelopeScope && coldStore && <p className="hc-field-note">{coldStoreShellNote(coldStoreSuggestion)}</p>}
      {!hasEnvelopeScope && (
        <p className="hc-field-note hc-field-note-warning">
          Утеплення стосується стін і{NBSP}покрівлі — увімкніть їх в{NBSP}<ScopeLink onOpen={openScope} />, щоб обрати.
        </p>
      )}
      {/* The walls and the roof one by one: the rare case, folded (10.10) — open while they stand apart from the answer */}
      <ControlDetails className="hc-more hc-shell-more" reveal={shellApart}>
        <summary>Налаштувати окремо</summary>
        <div className="hc-field">
          <div className="hc-field-head">
            <span id="hc-wall-system-label">Стіни</span>
          </div>
          <div className="hc-option-cards" role="radiogroup" aria-labelledby="hc-wall-system-label">
            {CLADDING_SYSTEM_ORDER.map((option) => (
              <label key={option} className="hc-option-card" aria-disabled={!wallsInScope || sheetOff(option)}>
                <input
                  type="radio"
                  name="hc-wall-system"
                  checked={shellState.wallSystem === option}
                  disabled={!wallsInScope || sheetOff(option)}
                  onChange={() => setShellMaterial('wallSystem', option)}
                  onClick={() => { if (shellState.wallSystem === option) setShellMaterial('wallSystem', option); }}
                />
                <span>{CLADDING_SYSTEM_LABELS[option]}</span>
              </label>
            ))}
          </div>
          {!wallsInScope && <p className="hc-field-note">Стіни не входять в обсяг робіт.</p>}
        </div>
        <div className="hc-field">
          <div className="hc-field-head">
            <span id="hc-roof-system-label">Покрівля</span>
          </div>
          <div className="hc-option-cards" role="radiogroup" aria-labelledby="hc-roof-system-label">
            {CLADDING_SYSTEM_ORDER.map((option) => (
              <label key={option} className="hc-option-card" aria-disabled={!roofInScope || sheetOff(option)}>
                <input
                  type="radio"
                  name="hc-roof-system"
                  checked={shellState.roofSystem === option}
                  disabled={!roofInScope || sheetOff(option)}
                  onChange={() => setShellMaterial('roofSystem', option)}
                  onClick={() => { if (shellState.roofSystem === option) setShellMaterial('roofSystem', option); }}
                />
                <span>{CLADDING_SYSTEM_LABELS[option]}</span>
              </label>
            ))}
          </div>
          {!roofInScope && <p className="hc-field-note">Покрівля не входить в обсяг робіт.</p>}
        </div>
      </ControlDetails>
    </ControlGroup>
  );
}
