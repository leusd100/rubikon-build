import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { usePathname } from 'next/navigation';
import type { ContactMethod } from '../../data/contactMethods';
import { filterAttributionForConsent, readAttribution } from '../../lib/attribution';
import { hasAdvertisingConsent } from '../../lib/consent';
import { queueInquiryAnalyticsEvent } from '../../lib/inquiry/analytics';
import { inquiryPayload, sendLead, type LeadResult } from '../../lib/inquiry/leadRequest';
import { createSubmissionId, nextSubmissionIdAfterSuccess } from '../../lib/inquiry/submissionId';
import { acknowledgeSavedLead, attemptSubmissionId, type SubmitAttempt } from '../../lib/inquiry/submitAttempt';
import { onFirstFormInteraction } from '../../lib/inquiry/turnstileGate';
import type { InquiryAttachmentState } from './InquiryAttachmentProvider';
import { useTurnstile } from './useTurnstile';

export type SentRequest = { phone: string; method: ContactMethod; brief: string | null };

export function useInquirySubmission(inquiryAttachment: InquiryAttachmentState | null, contactMethod: ContactMethod) {
  const pathname = usePathname();
  const attachment = inquiryAttachment?.attachment ?? null;
  // A brief that went out with a saved lead stays on the form, says so, and is not sent again until it changes (04.10)
  const briefSent = Boolean(inquiryAttachment?.sent);
  const leadAttachment = briefSent ? null : attachment;
  const [outcome, setOutcome] = useState<LeadResult['outcome'] | null>(null);
  const [consentError, setConsentError] = useState(false);
  // After a saved request: what went out, shown in place of the filled form (08.10, audit F155)
  const [sentPanel, setSentPanel] = useState<SentRequest | null>(null);
  const sentPanelRef = useRef<HTMLElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const revealError = useRef(false);
  // set by a saved submit, taken by the effect that brings the panel into view: the panel comes back by itself too (a
  // configuration changed and changed back), and that must not move the page
  const revealSent = useRef(false);
  // A new brief to send (the configuration changed after the request went out) closes the panel: the form shows it
  const shownSent = leadAttachment ? null : sentPanel;
  const [consentAt, setConsentAt] = useState('');
  const [submissionId, setSubmissionId] = useState(() => createSubmissionId());
  const [isSubmitting, setIsSubmitting] = useState(false);
  // The busy state only takes effect after a re-render. This ref blocks a second submit
  // event that arrives before it (a fast double click or a double Enter).
  const submittingRef = useRef(false);
  const lastAttempt = useRef<SubmitAttempt | null>(null);
  const acknowledgedLeadIds = useRef(new Set<number>());
  const formRef = useRef<HTMLFormElement>(null);
  const turnstileRef = useRef<HTMLDivElement>(null);
  const turnstile = useTurnstile(turnstileRef);
  const { prepare: prepareTurnstile } = turnstile;

  // Turnstile loads on the visitor's first interaction with the form, never by proximity: its iframe stalls a Safari frame
  // for 120–150 ms, so it must not cost anyone who only scrolls past (turnstileGate.ts). A failure here is retried on submit,
  // and a submit before this finishes simply waits for it inside getToken().
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    return onFirstFormInteraction(form, window, () => void prepareTurnstile().catch(() => undefined));
  }, [prepareTurnstile]);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;
    setConsentError(false);
    const payload = inquiryPayload(new FormData(event.currentTarget), contactMethod, leadAttachment);
    if (!payload) return;
    submittingRef.current = true;
    setOutcome(null);
    setIsSubmitting(true);

    const signature = JSON.stringify(payload);
    const requestId = attemptSubmissionId(lastAttempt.current, signature, submissionId);
    lastAttempt.current = { id: requestId, signature };
    const parameters = { contact_method: contactMethod.toLowerCase(), project_direction: payload.direction };
    let result: LeadResult;
    try {
      // Keep campaign context but strip ad click IDs unless advertising consent is present at submit time.
      const attribution = filterAttributionForConsent(readAttribution(), {
        advertisingGranted: hasAdvertisingConsent(),
      });
      queueInquiryAnalyticsEvent('inquiry_contact_attempt', parameters);
      result = await sendLead({
        payload, submissionId: requestId, sourcePage: pathname, consentAt, attribution, getToken: turnstile.getToken,
      });
    } finally {
      // Every challenge is single-use, including when the response is lost.
      turnstile.reset();
      submittingRef.current = false;
      setIsSubmitting(false);
    }

    setOutcome(result.outcome);
    if (result.outcome !== 'saved') {
      revealError.current = true;
      return;
    }

    acknowledgeSavedLead(result.id, requestId, acknowledgedLeadIds.current, parameters);
    // Retries before success keep the same key. A confirmed save completes that lifecycle, so the
    // next explicit submit on this mounted page is a genuinely new lead with a fresh key.
    lastAttempt.current = null;
    setSubmissionId(() => nextSubmissionIdAfterSuccess());
    revealSent.current = true;
    setSentPanel({ phone: payload.phone, method: contactMethod, brief: leadAttachment?.headline ?? null });
    // The brief this lead carried counts as sent: route node 01 and the phone «До заявки» stop asking to send it, and a
    // later submit — a new lead, as above — goes without it unless the configuration changes (04.10)
    if (leadAttachment) inquiryAttachment?.markSent(leadAttachment);
  }

  // The saved request's panel takes the fields' place: the form shrinks by its whole height, and the panel was left above
  // the window on a phone (the form is taller than a screen), under the header at 1024 and 1440 px, the focus fallen from
  // the hidden button to the page (review 18.10, PDO-03). It comes into view under the header (its scroll-margin-top) and
  // takes the focus — once, after the submit that saved it. Always to its start, even when it is already in view: the
  // page scrolls smoothly (scroll-behavior), and a scroll still on its way to the button — set for the long form, now
  // past the panel — runs on unless a new one takes it over; `nearest` with nothing to do left it running.
  useEffect(() => {
    if (!revealSent.current) return;
    revealSent.current = false;
    const panel = sentPanelRef.current;
    if (!shownSent || !panel) return;
    panel.focus({ preventScroll: true });
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    panel.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
  }, [sentPanel, shownSent]);

  // A failed save or check says so under the button, with the number to call — and on every page with the form, at 390
  // and 1440 alike, that line landed wholly below the window when the visitor had scrolled just far enough to press the
  // button (22.11, 1C: its top 73 px below a 844 px window). The button only came back, as if nothing had happened. The
  // line comes into view, only as far as needed; the focus stays on the button, for the retry the message asks for.
  useEffect(() => {
    if (!revealError.current) return;
    revealError.current = false;
    const line = statusRef.current;
    if (!line || outcome === null || outcome === 'saved') return;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    line.scrollIntoView({ block: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
  }, [outcome]);

  const clearOutcome = () => setOutcome(null);
  function sendAnother() {
    setSentPanel(null);
    clearOutcome();
    // the corrected request carries the brief again (owner, 09.10): without it the manager gets a phone number alone
    if (attachment && briefSent) inquiryAttachment?.unmarkSent(attachment);
    window.requestAnimationFrame(() => formRef.current?.querySelector<HTMLInputElement>('input[type="tel"]')?.focus());
  }

  return {
    formRef, statusRef, sentPanelRef, turnstileRef, turnstile,
    handleSubmit, isSubmitting, outcome, clearOutcome, shownSent, sendAnother,
    consentError, setConsentError, setConsentAt,
  };
}
