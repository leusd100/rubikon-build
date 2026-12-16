'use client';

import { useState, useSyncExternalStore } from 'react';
import { Send } from 'lucide-react';
import { company, companyContactLinks } from '../data/company';
import type { ContactMethod } from '../data/contactMethods';
import { siteRoutes } from '../data/navigation';
import { useInquiryAttachment } from './inquiry/InquiryAttachmentProvider';
import { InquiryAttachmentSummary } from './inquiry/InquiryAttachmentSummary';
import { InquiryContactFields } from './inquiry/InquiryContactFields';
import { InquiryProjectFields } from './inquiry/InquiryProjectFields';
import { DetachedBriefLine, InquirySentPanel, InquiryStatus } from './inquiry/InquiryFeedback';
import { enabledFieldName, usePhoneField } from './inquiry/useInquiryField';
import { useInquirySubmission } from './inquiry/useInquirySubmission';

const subscribeToHydration = () => () => undefined;
const CONSENT_MESSAGE = 'Підтвердьте згоду на обробку персональних даних.';

type ProjectInquiryFormProps = {
  defaultDirection?: string;
  /** Delivery Model format labels for «Формат співпраці»; the stored value is the label. */
  cooperationOptions: readonly string[];
  /** The saved-state text, ending in the model's frozen first-contact statement. */
  successMessage: string;
};

export default function ProjectInquiryForm({ defaultDirection = '', cooperationOptions, successMessage }: Readonly<ProjectInquiryFormProps>) {
  // Whatever the page's configurator or planner attached — the form knows neither of them.
  const inquiryAttachment = useInquiryAttachment();
  const attachment = inquiryAttachment?.attachment ?? null;
  // A brief that went out with a saved lead stays on the form, says so, and is not sent again until it changes (04.10)
  const briefSent = Boolean(inquiryAttachment?.sent);
  // A brief went out, then the configuration changed (08.10, audit): «Дякуємо!» under a card showing the changed brief
  // let the visitor think the manager had it. The status says the changed one has not gone yet.
  const changedSinceSent = Boolean(attachment && inquiryAttachment?.sentBefore && !briefSent);
  // A brief from the page's own tool already says what the work is: the page's preset direction becomes a line in the
  // brief card and is submitted unchanged (owner, 03.10). «Не додавати» brings the select back — with the visitor's own
  // choice in it: the select used to come back on the preset, what they had chosen lost (sweep 03.10).
  const fixedDirection = attachment && defaultDirection ? defaultDirection : undefined;
  const [contactMethod, setContactMethod] = useState<ContactMethod>('Дзвінок');
  const { phone, phoneRef, tidyPhone } = usePhoneField();
  const {
    formRef, statusRef, sentPanelRef, turnstileRef, turnstile,
    handleSubmit, isSubmitting, outcome, clearOutcome, shownSent, sendAnother,
    consentError, setConsentError, setConsentAt,
  } = useInquirySubmission(inquiryAttachment, contactMethod);
  // Server markup is deliberately non-submittable. Hydration enables both successful-control
  // names and the submit button; without JS, no personal field can enter a native URL/query.
  const jsReady = useSyncExternalStore(subscribeToHydration, () => true, () => false);

  return (
    <form ref={formRef} className="inquiry-form" aria-label="Короткий запит" method="post" onSubmit={(event) => void handleSubmit(event)}>
      <div className="inquiry-form-heading">
        <p className="inquiry-form-kicker"><span aria-hidden="true" /> Короткий запит</p>
        <p className="inquiry-required-note">Поля, позначені *, обов’язкові</p>
      </div>

      {shownSent && <InquirySentPanel panelRef={sentPanelRef} sent={shownSent} onAnother={sendAnother} />}
      <div className="inquiry-form-fields" hidden={Boolean(shownSent)}>
        {!attachment && <DetachedBriefLine source={inquiryAttachment} />}
        {/* Owner, 03.10: an attached brief opens the form, above «Контакт» — after «Обговорити цю конфігурацію» a phone shows
            the brief, the name and the phone on one screen. Without a brief the form starts with «Контакт» as before. */}
        {attachment && inquiryAttachment && (
          <div className="inquiry-form-section inquiry-form-section-brief">
            <InquiryAttachmentSummary attachment={attachment} onDetach={inquiryAttachment.detach} direction={fixedDirection} sent={briefSent} />
            {fixedDirection && <input name={enabledFieldName(jsReady, 'direction')} type="hidden" value={fixedDirection} />}
          </div>
        )}

        <InquiryContactFields
          jsReady={jsReady}
          phoneState={phone}
          phoneRef={phoneRef}
          tidyPhone={tidyPhone}
          contactMethod={contactMethod}
          onMethodChange={(method) => {
            setContactMethod(method);
            clearOutcome();
          }}
        />
        <InquiryProjectFields
          jsReady={jsReady}
          defaultDirection={defaultDirection}
          fixedDirection={fixedDirection}
          cooperationOptions={cooperationOptions}
          attachment={attachment}
          briefSent={briefSent}
        />

        {/* Consent and the button close the form without a step of their own. */}
        <section className="inquiry-form-section inquiry-form-section-submit" aria-label="Згода і відправка">
          <div className={`inquiry-form-section-body inquiry-form-submit-layout${turnstile.challengeVisible ? ' has-turnstile-challenge' : ''}`}>
            <label className={`inquiry-consent${consentError ? ' is-invalid' : ''}`}>
              <input
                name={enabledFieldName(jsReady, 'privacyConsent')}
                type="checkbox"
                value="accepted"
                required
                aria-invalid={consentError}
                aria-describedby={consentError ? 'privacy-consent-error' : undefined}
                onInvalid={(event) => {
                  event.currentTarget.setCustomValidity(CONSENT_MESSAGE);
                  setConsentError(true);
                }}
                onChange={(event) => {
                  event.currentTarget.setCustomValidity('');
                  setConsentError(false);
                  if (event.target.checked) setConsentAt(new Date().toISOString());
                }}
              />
              <span>
                Погоджуюся на обробку персональних даних для опрацювання мого запиту відповідно до{' '}
                <a href={siteRoutes.privacy}>Політики конфіденційності</a>.
              </span>
              {consentError && <small id="privacy-consent-error">{CONSENT_MESSAGE}</small>}
            </label>

            <div className="inquiry-submit-group">
              {/* Empty and zero-height unless Cloudflare asks for an interaction. */}
              <div ref={turnstileRef} className="inquiry-turnstile" data-turnstile-state={turnstile.state} />
              {/* busy, not disabled, while sending: a disabled button drops the keyboard focus (08.10, audit F157); a
                  second press is ignored by handleSubmit */}
              <button className="button button-primary inquiry-submit" type="submit" disabled={!jsReady} aria-disabled={isSubmitting || undefined} onClick={tidyPhone}>
                {isSubmitting ? 'Надсилаємо…' : 'Надіслати запит'}{' '}
                {!isSubmitting && <Send aria-hidden="true" />}
              </button>
              <p className="inquiry-submit-note">
                Після надсилання спеціаліст зв’яжеться з вами обраним способом.
              </p>
              <noscript>
                <p className="inquiry-noscript">
                  Для онлайн-заявки потрібен JavaScript. Зателефонуйте нам напряму:{' '}
                  <a href={companyContactLinks.phone}>{company.phone.display}</a>.
                </p>
              </noscript>
            </div>
          </div>
        </section>

        <label className="form-trap" aria-hidden="true">
          Сайт компанії
          {' '}
          <input name={enabledFieldName(jsReady, 'companyWebsite')} type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <InquiryStatus
        statusRef={statusRef}
        outcome={outcome}
        successMessage={successMessage}
        changedSinceSent={changedSinceSent}
      />
    </form>
  );
}
