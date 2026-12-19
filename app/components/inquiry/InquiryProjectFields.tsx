import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { inquiryDirectionOptions } from '../../data/directionLinks';
import { company, companyContactLinks } from '../../data/company';
import { messengerContacts } from '../../data/contactMethods';
import type { InquiryAttachment } from '../../lib/inquiry/attachment';
import { dimensionsFieldView } from './dimensionsFieldView';
import { enabledFieldName, useInquiryField } from './useInquiryField';

function taskPlaceholder(otherPurpose: boolean) {
  return otherPurpose ? 'Для чого ангар? Кілька слів' : 'Що потрібно побудувати або який етап виконати';
}

type Props = Readonly<{
  jsReady: boolean;
  defaultDirection: string;
  fixedDirection?: string;
  cooperationOptions: readonly string[];
  attachment: InquiryAttachment | null;
  briefSent: boolean;
}>;

export function InquiryProjectFields({
  jsReady, defaultDirection, fixedDirection, cooperationOptions, attachment, briefSent,
}: Props) {
  const directionState = useInquiryField('direction');
  // «Інше» as the purpose: the task field asks what for (08.10, audit — the lead said «Призначення: Інше» and nothing more)
  const otherPurpose = Boolean(attachment?.sections.some((section) => section.rows.some((row) => row.label === 'Призначення' && row.value === 'Інше')));
  const [chosenDirection, setChosenDirection] = useState(defaultDirection);
  // What the visitor typed in «Орієнтовні розміри» outlives a brief with sizes of its own (dimensionsFieldView.ts)
  const [typedDimensions, setTypedDimensions] = useState('');
  const [dimensionsTypedOnce, setDimensionsTypedOnce] = useState(false);
  const dimensions = dimensionsFieldView(attachment?.dimensionsField ?? null, typedDimensions, dimensionsTypedOnce, briefSent);

  return (
    <section className="inquiry-form-section" aria-labelledby="inquiry-project-heading">
      <h3 className="inquiry-form-section-title" id="inquiry-project-heading" tabIndex={-1}>Завдання</h3>
      <div className="inquiry-form-section-body">
        {!fixedDirection && (
          <label className={['inquiry-select', directionState.invalidClass].filter(Boolean).join(' ')}>
            <span>Напрям робіт *</span>
            <select
              name={enabledFieldName(jsReady, 'direction')}
              value={chosenDirection}
              required
              aria-invalid={directionState.invalid}
              aria-describedby={directionState.describedBy}
              onInvalid={directionState.validity.onInvalid}
              onChange={(event) => {
                directionState.validity.onInput(event);
                setChosenDirection(event.currentTarget.value);
              }}
            >
              <option value="" disabled>Оберіть напрям</option>
              {inquiryDirectionOptions.map((direction) => <option key={direction}>{direction}</option>)}
            </select>
            {directionState.note}
          </label>
        )}

        <div className="inquiry-task-summary">
          <label htmlFor="inquiry-comment"><span>Коротко про завдання</span></label>
          <textarea
            id="inquiry-comment"
            name={enabledFieldName(jsReady, 'comment')}
            rows={3}
            maxLength={800}
            placeholder={taskPlaceholder(otherPurpose)}
            aria-describedby="inquiry-comment-hint"
          />
          {/* where the drawings can go now, by the same links (and contact_click) as the header's (owner 24.10, W2-04 ·
              PDO-31 A′): the form takes no files, and «узгодимо передачу файлів у відповідь» put them off */}
          <small id="inquiry-comment-hint" className="inquiry-field-hint">
            Креслення можна надіслати на <a href={companyContactLinks.email} data-contact-method="email">{company.email}</a> або в{' '}
            <a href={messengerContacts.telegram.href} data-contact-method="telegram" target="_blank" rel="noreferrer">Telegram</a>.
          </small>
        </div>

        <details className="inquiry-details">
          <summary>
            {/* With a brief attached its parameters are already in the request: these are details to add (sweep 03.10) */}
            <span>{attachment ? 'Додати деталі до заявки' : 'Додати параметри об’єкта'}</span>
            <ChevronDown aria-hidden="true" />
          </summary>
          <div className="inquiry-details-body">
            <div className="inquiry-fields inquiry-fields-two">
              <label className={dimensions.input ? undefined : 'inquiry-field-full'}>
                <span>Місто або область</span>
                {/* the id is where the region map's «Вказати в заявці» writes and lands (RegionReach) */}
                <input id="inquiry-location" name={enabledFieldName(jsReady, 'location')} type="text" maxLength={100} autoComplete="address-level1" />
              </label>
              {dimensions.fixedValue !== null && (
                <input name={enabledFieldName(jsReady, 'dimensions')} type="hidden" value={dimensions.fixedValue} />
              )}
              {dimensions.input && (
                <label>
                  <span id="inquiry-dimensions-label">Орієнтовні розміри</span>
                  {/* Named by its caption alone: the brief's sizes under it are its description, not part of its name */}
                  <input
                    aria-labelledby="inquiry-dimensions-label"
                    name={dimensions.inputNamed ? enabledFieldName(jsReady, 'dimensions') : undefined}
                    type="text"
                    maxLength={100}
                    placeholder="Наприклад: 20 × 40 × 6 м"
                    value={typedDimensions}
                    aria-describedby={dimensions.note ? 'inquiry-dimensions-hint' : undefined}
                    onChange={(event) => {
                      setTypedDimensions(event.currentTarget.value);
                      setDimensionsTypedOnce(true);
                    }}
                  />
                  {dimensions.note && <small id="inquiry-dimensions-hint" className="inquiry-field-hint">{dimensions.note}</small>}
                </label>
              )}
            </div>
            <div className="inquiry-fields inquiry-fields-two">
              <label>
                <span>Який обсяг робіт вас цікавить?</span>
                <select name={enabledFieldName(jsReady, 'cooperation')} defaultValue="">
                  <option value="">Ще не визначено</option>
                  {cooperationOptions.map((label) => <option key={label}>{label}</option>)}
                </select>
              </label>
              <label>
                <span>Бажаний початок робіт</span>
                <input name={enabledFieldName(jsReady, 'startDate')} type="text" maxLength={80} placeholder="Наприклад: осінь 2026" />
              </label>
            </div>
          </div>
        </details>
      </div>
    </section>
  );
}
