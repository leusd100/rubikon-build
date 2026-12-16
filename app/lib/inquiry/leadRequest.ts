import { company } from '../../data/company';
import type { ContactMethod } from '../../data/contactMethods';
import type { Attribution } from '../attribution';
import { toInquiryAttachmentPayload, type InquiryAttachment } from './attachment';

type LeadApiResult = {
  ok?: boolean;
  id?: number;
  error?: string;
};

export type LeadResult =
  | { outcome: 'saved'; id: number | undefined }
  | { outcome: 'verification' | 'error' };

function value(formData: FormData, key: string) {
  const entry = formData.get(key);
  return typeof entry === 'string' ? entry.trim() : '';
}

// Only business fields belong to the retry signature. Tokens, timestamps and attribution can change on a retry.
export function inquiryPayload(formData: FormData, contactMethod: ContactMethod, leadAttachment: InquiryAttachment | null) {
  if (value(formData, 'companyWebsite')) return null;
  const name = value(formData, 'name');
  const phone = value(formData, 'phone');
  const direction = value(formData, 'direction');
  return {
    name, phone, contactMethod, direction,
    details: {
      location: value(formData, 'location'),
      dimensions: value(formData, 'dimensions'),
      cooperation: value(formData, 'cooperation'),
      startDate: value(formData, 'startDate'),
      comment: value(formData, 'comment'),
      ...(leadAttachment ? { configuration: leadAttachment.text, attachment: toInquiryAttachmentPayload(leadAttachment) } : {}),
    },
  };
}

type LeadRequest = Readonly<{
  payload: NonNullable<ReturnType<typeof inquiryPayload>>;
  submissionId: string;
  sourcePage: string;
  consentAt: string;
  attribution: Attribution;
  getToken: () => Promise<string>;
}>;

export async function sendLead({
  payload, submissionId, sourcePage, consentAt, attribution, getToken,
}: LeadRequest): Promise<LeadResult> {
  let turnstileToken: string;
  try {
    turnstileToken = await getToken();
  } catch {
    return { outcome: 'verification' };
  }

  try {
    const response = await fetch('/api/leads', {
      method: 'POST',
      signal: AbortSignal.timeout(20_000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        submissionId,
        ...payload,
        sourcePage,
        landingPage: attribution.landingPage,
        referrer: attribution.referrer,
        utm: attribution.utm,
        clickIds: attribution.clickIds,
        consentAt: consentAt || new Date().toISOString(),
        privacyVersion: company.privacyVersion,
        companyWebsite: '',
        turnstileToken,
      }),
    });
    const result = await response.json().catch(() => null) as LeadApiResult | null;
    if (response.ok && result?.ok === true) return { outcome: 'saved', id: result.id };
    if (result?.error === 'verification' || result?.error === 'verification_unavailable') {
      return { outcome: 'verification' };
    }
  } catch {
    // An interrupted response may still represent a saved request. The caller keeps the retry key.
  }
  return { outcome: 'error' };
}
