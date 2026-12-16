import type { Ref } from 'react';
import { Phone } from 'lucide-react';
import { company, companyContactLinks } from '../../data/company';
import type { LeadResult } from '../../lib/inquiry/leadRequest';
import type { SentRequest } from './useInquirySubmission';
import type { InquiryAttachmentState } from './InquiryAttachmentProvider';

/** After a saved request: what went out, in place of the filled form (08.10, audit F155) */
export function InquirySentPanel({ sent, onAnother, panelRef }: Readonly<{ sent: SentRequest; onAnother: () => void; panelRef: Ref<HTMLElement> }>) {
  return (
    // focused by script once the request is saved (tabIndex -1: not a stop on the keyboard's way)
    <section ref={panelRef} className="inquiry-sent" aria-labelledby="inquiry-sent-title" tabIndex={-1}>
      <h3 id="inquiry-sent-title">Запит надіслано</h3>
      <dl>
        {sent.brief && <div><dt>Конфігурація</dt><dd translate="no">{sent.brief}</dd></div>}
        <div><dt>Зв’яжемося</dt><dd translate="no">{sent.phone} · {sent.method}</dd></div>
      </dl>
      <button type="button" onClick={onAnother}>Виправити номер або надіслати ще один запит</button>
    </section>
  );
}

/** «Не додавати» leaves a line with the way back, not nothing (08.10, audit F87) */
export function DetachedBriefLine({ source }: Readonly<{ source: InquiryAttachmentState | null }>) {
  if (source?.status.status !== 'detached' || !source.reattach) return null;
  return (
    <p className="inquiry-config-detached">
      Конфігурацію не додано.{' '}
      <button type="button" onClick={source.reattach}>Додати знову</button>
    </p>
  );
}

const SAVE_FAILED_MESSAGE =
  'Не вдалося підтвердити збереження запиту. Повторіть надсилання без змін — це не створить дубль. Якщо зміните дані, надішлемо окремий запит: попередній уже міг бути збережений.';

const VERIFICATION_PREFIX = 'Не вдалося надіслати запит. Спробуйте ще раз або зателефонуйте нам: ';

type StatusProps = Readonly<{
  statusRef: Ref<HTMLParagraphElement>;
  outcome: LeadResult['outcome'] | null;
  successMessage: string;
  changedSinceSent: boolean;
}>;

function statusMessage(outcome: StatusProps['outcome'], successMessage: string, changedSinceSent: boolean) {
  if (outcome === 'error') return SAVE_FAILED_MESSAGE;
  if (outcome !== 'saved') return '';
  if (changedSinceSent) return 'Попередній варіант надіслано. Змінене ще не надіслано — натисніть «Надіслати запит».';
  return successMessage;
}

export function InquiryStatus({ statusRef, outcome, successMessage, changedSinceSent }: StatusProps) {
  const failed = outcome === 'verification' || outcome === 'error';
  const shownStatus = statusMessage(outcome, successMessage, changedSinceSent);
  return (
    <p ref={statusRef} className={'inquiry-status' + (outcome ? ' is-visible' : '') + (failed ? ' is-error' : '')} role="status" aria-live="polite">
      {outcome === 'verification' ? (
        <>{VERIFICATION_PREFIX}<a href={companyContactLinks.phone}>{company.phone.display}</a></>
      ) : <span key={shownStatus}>{shownStatus}</span>}
      {outcome === 'error' && (
        <span className="inquiry-status-actions">
          <a href={companyContactLinks.phone}><Phone aria-hidden="true" /> {company.phone.display}</a>
        </span>
      )}
    </p>
  );
}
