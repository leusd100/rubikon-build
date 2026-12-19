import { env } from 'cloudflare:workers';
import type { D1Database } from '@cloudflare/workers-types';
import { inquiryDirectionOptions } from '../../data/directionLinks';
import { company } from '../../data/company';
import {
  GENERIC_ATTACHMENT_TELEGRAM_LABEL,
  INQUIRY_ATTACHMENT_TEXT_LIMIT,
  parseLeadAttachment,
  type InquiryAttachmentDataValidators,
  type ParsedLeadAttachment,
} from '../../lib/inquiry/attachment';
import { validateGrainPlannerState } from '../../lib/planner/grain';
import { verifyTurnstileToken } from '../../lib/inquiry/turnstileVerify';
import { normalizeUaPhone } from '../../lib/inquiry/phone';

// Bindings expected on the Worker (created via the Cloudflare Dashboard, not wrangler.jsonc
// in this project — see the Lead Architecture Spec for how each one is provisioned):
//   DB                 D1 database — leads / lead_submit_log / lead_notify_failures
//   IP_HASH_SALT       secret — mixed into the rate-limit IP hash, never the raw IP
//   TELEGRAM_BOT_TOKEN secret — notification bot
//   TELEGRAM_CHAT_ID   secret — where the bot posts new-lead notifications
//   TURNSTILE_SECRET   secret — Cloudflare Turnstile Siteverify; runtime only, never logged or returned
type Env = {
  DB: D1Database;
  IP_HASH_SALT: string;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_CHAT_ID: string;
  TURNSTILE_SECRET: string;
};

const workerEnv = env as unknown as Env;

const CONTACT_METHODS: ReadonlySet<string> = new Set(['Дзвінок', 'Telegram', 'WhatsApp', 'Viber']);
const DIRECTION_ALLOWLIST: readonly string[] = inquiryDirectionOptions;
// +380 and the 9-digit national number, which never starts with 0 (that 0 is the trunk prefix). `\d{9}` took
// «+380067123456» — «067 123 456» typed after the field's «+380», a digit short — and saved a lead nobody could call
// back (22.11, 1C). The same rule as the field's pattern (ProjectInquiryForm.tsx).
const PHONE_PATTERN = /^\+380[1-9]\d{8}$/;
const RATE_LIMIT_MAX = 3;
const RATE_LIMIT_WINDOW = '-10 minutes';

// Structured attachment data is kept only when its kind's own validator accepts it. A kind without
// a validator here (the hangar configuration) carries text only.
const ATTACHMENT_DATA_VALIDATORS: InquiryAttachmentDataValidators = {
  'grain-brief': validateGrainPlannerState,
};

type LeadPayload = {
  submissionId?: string;
  name?: string;
  phone?: string;
  contactMethod?: string;
  direction?: string;
  details?: {
    location?: string;
    dimensions?: string;
    cooperation?: string;
    startDate?: string;
    comment?: string;
    configuration?: string;
    /** { kind, version, data } of the attached brief; optional, and never a reason to reject. */
    attachment?: unknown;
  };
  sourcePage?: string;
  landingPage?: string;
  referrer?: string;
  utm?: { source?: string; medium?: string; campaign?: string; term?: string; content?: string };
  clickIds?: { gclid?: string; gbraid?: string; wbraid?: string };
  consentAt?: string;
  privacyVersion?: string;
  companyWebsite?: string; // honeypot — must stay empty
  turnstileToken?: string;
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

function clip(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

// Sanity bound for consent_at: must parse as a real date, not be from before this feature
// could possibly have shipped, and not be meaningfully in the future (small clock-skew
// allowance only). This doesn't prove the consent is genuine — that's inherent to a public
// endpoint — but it stops obviously-garbage or nonsensical timestamps from being accepted
// into an audit column whose whole purpose is to be trustworthy on inspection.
const CONSENT_EARLIEST = Date.parse('2026-08-01T00:00:00.000Z');
const CONSENT_FUTURE_SKEW_MS = 5 * 60 * 1000;

function isPlausibleConsentTimestamp(value: string): boolean {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return false;
  if (parsed < CONSENT_EARLIEST) return false;
  if (parsed > Date.now() + CONSENT_FUTURE_SKEW_MS) return false;
  return true;
}

/**
 * The attachment's metadata as extra keys of the stored details JSON — only the ones that exist, so
 * a lead without an attachment stores exactly the keys it always has. No D1 migration: details is
 * a TEXT column of JSON.
 */
function attachmentDetails(attachment: ParsedLeadAttachment | null) {
  if (!attachment) return {};
  return {
    ...(attachment.kind ? { attachmentKind: attachment.kind } : {}),
    ...(attachment.version ? { attachmentVersion: attachment.version } : {}),
    ...(attachment.data === undefined ? {} : { attachmentData: attachment.data }),
    ...(attachment.dataDropped ? { attachmentDataDropped: attachment.dataDropped } : {}),
  };
}

async function hashIp(ip: string, salt: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${salt}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** The request's JSON, or null when it is not a JSON object. */
async function readLeadBody(request: Request): Promise<LeadPayload | null> {
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as LeadPayload;
  } catch {
    return null;
  }
}

function clipContact(body: LeadPayload) {
  return {
    submissionId: clip(body.submissionId, 100),
    name: clip(body.name, 80),
    // the client tidies the number before sending; a direct caller's «+38 067 …» is tidied the same way here
    // Clipped wide, then tidied: clipped to 20 first, «+38 (067) 123-45-67 8» lost its extra digit and passed (review 22.11)
    phone: normalizeUaPhone(clip(body.phone, 40)),
    contactMethod: clip(body.contactMethod, 20),
    direction: clip(body.direction, 100),
    consentAt: clip(body.consentAt, 40),
    privacyVersion: clip(body.privacyVersion, 40),
  };
}

function invalidContactFields(contact: ReturnType<typeof clipContact>) {
  const fieldErrors: string[] = [];
  if (!contact.submissionId) fieldErrors.push('submissionId');
  if (contact.name.length < 2) fieldErrors.push('name');
  if (!PHONE_PATTERN.test(contact.phone)) fieldErrors.push('phone');
  if (!CONTACT_METHODS.has(contact.contactMethod)) fieldErrors.push('contactMethod');
  if (!DIRECTION_ALLOWLIST.includes(contact.direction)) fieldErrors.push('direction');
  if (!contact.consentAt || !isPlausibleConsentTimestamp(contact.consentAt)) fieldErrors.push('consentAt');
  // Must match the server's own current privacy-policy version, not merely be non-empty —
  // a client (or a direct API caller) claiming consent under a version we didn't actually
  // serve would make the audit column meaningless.
  if (contact.privacyVersion !== company.privacyVersion) fieldErrors.push('privacyVersion');
  return fieldErrors;
}

function clipAttribution(body: LeadPayload) {
  return {
    sourcePage: clip(body.sourcePage, 300),
    landingPage: clip(body.landingPage, 300),
    referrer: clip(body.referrer, 300),
    utmSource: clip(body.utm?.source, 200),
    utmMedium: clip(body.utm?.medium, 200),
    utmCampaign: clip(body.utm?.campaign, 200),
    utmTerm: clip(body.utm?.term, 200),
    utmContent: clip(body.utm?.content, 200),
    gclid: clip(body.clickIds?.gclid, 200),
    gbraid: clip(body.clickIds?.gbraid, 200),
    wbraid: clip(body.clickIds?.wbraid, 200),
  };
}

/** The response that ends the request when Turnstile does not pass it; null when it does. */
async function turnstileRejection(request: Request, body: LeadPayload) {
  if (!workerEnv.TURNSTILE_SECRET) {
    return json({ ok: false, error: 'server' }, 500);
  }
  const verdict = await verifyTurnstileToken({
    secret: workerEnv.TURNSTILE_SECRET,
    token: typeof body.turnstileToken === 'string' ? body.turnstileToken.trim() : '',
    remoteIp: request.headers.get('CF-Connecting-IP'),
    requestHostname: new URL(request.url).hostname,
  });
  if (verdict.ok) return null;
  return verdict.reason === 'unavailable'
    ? json({ ok: false, error: 'verification_unavailable' }, 503)
    : json({ ok: false, error: 'verification' }, 403);
}

function findLead(submissionId: string) {
  return workerEnv.DB.prepare('SELECT id FROM leads WHERE submission_id = ?')
    .bind(submissionId)
    .first<{ id: number }>();
}

// Atomic check-and-reserve: the COUNT and the reservation INSERT are one SQLite statement,
// so no concurrent request can read the same pre-increment count before either writes back
// (the previous separate SELECT-then-INSERT had exactly that race). `meta.changes === 0`
// means the WHERE clause suppressed the insert, i.e. the caller is already at the limit.
function reserveRateSlot(ipHash: string) {
  return workerEnv.DB.prepare(
    `INSERT INTO lead_submit_log (ip_hash)
     SELECT ? WHERE (
       SELECT COUNT(*) FROM lead_submit_log WHERE ip_hash = ? AND created_at > datetime('now', ?)
     ) < ?`,
  )
    .bind(ipHash, ipHash, RATE_LIMIT_WINDOW, RATE_LIMIT_MAX)
    .run();
}

async function insertLead(
  contact: ReturnType<typeof clipContact>,
  details: string,
  attribution: ReturnType<typeof clipAttribution>,
) {
  const insert = await workerEnv.DB.prepare(
    `INSERT INTO leads (
      submission_id, name, phone, contact_method, direction, details,
      source_page, landing_page, referrer,
      utm_source, utm_medium, utm_campaign, utm_term, utm_content,
      gclid, gbraid, wbraid, consent_at, privacy_version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      contact.submissionId, contact.name, contact.phone, contact.contactMethod, contact.direction, details,
      attribution.sourcePage, attribution.landingPage, attribution.referrer,
      attribution.utmSource, attribution.utmMedium, attribution.utmCampaign, attribution.utmTerm, attribution.utmContent,
      attribution.gclid, attribution.gbraid, attribution.wbraid, contact.consentAt, contact.privacyVersion,
    )
    .run();

  return Number(insert.meta.last_row_id ?? 0);
}

async function refundRateSlot(rateLogRowId: number) {
  try {
    await workerEnv.DB.prepare('DELETE FROM lead_submit_log WHERE rowid = ?').bind(rateLogRowId).run();
  } catch {
    // Best effort; a cleanup failure must not hide an accepted lead.
  }
}

async function logNotifyFailure(leadId: number, reason: unknown) {
  try {
    await workerEnv.DB.prepare(
      'INSERT INTO lead_notify_failures (lead_id, channel, error) VALUES (?, ?, ?)',
    )
      .bind(leadId, 'telegram', String(reason).slice(0, 500))
      .run();
  } catch {
    // The lead itself is already saved — that's what matters if even this logging fails.
  }
}

function isUniqueConflict(error: unknown) {
  return String(error).includes('UNIQUE constraint failed');
}

/**
 * A failed response from D1 does not prove the insert failed. Reconcile first;
 * refund only a confirmed absent lead or the losing UNIQUE-constraint request.
 */
async function reconcileFailedInsert(error: unknown, submissionId: string, rateLogRowId: number) {
  try {
    const existing = await findLead(submissionId);
    if (!existing || isUniqueConflict(error)) await refundRateSlot(rateLogRowId);
    if (existing) {
      if (!isUniqueConflict(error)) await logNotifyFailure(existing.id, 'Insert acknowledgement lost; notification not attempted');
      return json({ ok: true, id: existing.id, isNew: false });
    }
  } catch {
    // Outcome unknown: retain the reservation and let the same-ID retry reconcile.
  }
  return json({ ok: false, error: 'server' }, 500);
}

export async function POST(request: Request) {
  try {
    return await handleLead(request);
  } catch {
    // Infrastructure failures must keep the same JSON contract as validation failures.
    return json({ ok: false, error: 'server' }, 500);
  }
}

async function handleLead(request: Request) {
  const body = await readLeadBody(request);
  if (!body) {
    return json({ ok: false, error: 'validation', fields: ['body'] }, 400);
  }

  // Honeypot: a bot that fills this hidden field gets a plausible-looking success and
  // nothing is written anywhere — it should never learn that it was caught.
  if (clip(body.companyWebsite, 200)) {
    return json({ ok: true, id: 0, isNew: false });
  }

  const contact = clipContact(body);
  const fieldErrors = invalidContactFields(contact);
  if (fieldErrors.length) {
    return json({ ok: false, error: 'validation', fields: fieldErrors }, 400);
  }

  // Turnstile, before any D1 read or write: without a verified token nothing below may run — not
  // even the idempotency lookup, or a direct POST replaying a known submissionId would get a 200.
  // It also runs before the rate limiter so failed challenges never spend a visitor's slots; the
  // limiter itself is unchanged for every request that passes. Each token is single-use, so a
  // retry after any failure needs a fresh one from the widget.
  const rejection = await turnstileRejection(request, body);
  if (rejection) return rejection;

  // Idempotent retry, checked before the rate limiter: a sequential retry of an
  // already-accepted submissionId must always succeed and must never touch the rate-limit
  // bucket — regardless of whether that bucket happens to be full right now. This only runs
  // after full field validation above, so a garbage payload paired with a guessed/known
  // submissionId still can't get a 200 without ever having passed validation for that data.
  const alreadyAccepted = await findLead(contact.submissionId);
  if (alreadyAccepted) {
    return json({ ok: true, id: alreadyAccepted.id, isNew: false });
  }

  // The lead is always worth more than its attachment: nothing about details.attachment can turn
  // this request into a 400 — see parseLeadAttachment.
  const configuration = clip(body.details?.configuration, INQUIRY_ATTACHMENT_TEXT_LIMIT);
  const attachment = parseLeadAttachment(body.details?.attachment, configuration, ATTACHMENT_DATA_VALIDATORS);
  const leadDetails = {
    location: clip(body.details?.location, 100),
    dimensions: clip(body.details?.dimensions, 100),
    cooperation: clip(body.details?.cooperation, 100),
    startDate: clip(body.details?.startDate, 100),
    comment: clip(body.details?.comment, 800),
    configuration,
    ...attachmentDetails(attachment),
  };
  const details = JSON.stringify(leadDetails);
  const attribution = clipAttribution(body);

  // A missing salt must fail loudly, not silently hash with an empty string — that would
  // quietly weaken the rate-limit hash instead of surfacing the misconfiguration.
  if (!workerEnv.IP_HASH_SALT) {
    return json({ ok: false, error: 'server' }, 500);
  }

  const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
  const ipHash = await hashIp(clientIp, workerEnv.IP_HASH_SALT);
  const reservation = await reserveRateSlot(ipHash);

  if (!reservation.meta.changes) {
    return json({ ok: false, error: 'rate_limited' }, 429);
  }

  const rateLogRowId = reservation.meta.last_row_id;
  let leadId: number;

  try {
    leadId = await insertLead(contact, details, attribution);
  } catch (error) {
    return reconcileFailedInsert(error, contact.submissionId, rateLogRowId);
  }

  // D1 already has the lead — from here on, nothing can turn this response into a failure.
  // Notification is best-effort and happens after the fact is already true.
  try {
    await notifyTelegram(workerEnv, {
      name: contact.name,
      phone: contact.phone,
      direction: contact.direction,
      contactMethod: contact.contactMethod,
      sourcePage: attribution.sourcePage,
      details: leadDetails,
      attachmentLabel: attachment?.telegramLabel ?? GENERIC_ATTACHMENT_TELEGRAM_LABEL,
    });
  } catch (error) {
    await logNotifyFailure(leadId, error);
  }

  return json({ ok: true, id: leadId, isNew: true });
}

async function notifyTelegram(
  targetEnv: Env,
  lead: {
    name: string;
    phone: string;
    direction: string;
    contactMethod: string;
    sourcePage: string;
    details: {
      location: string;
      dimensions: string;
      cooperation: string;
      startDate: string;
      comment: string;
      configuration: string;
    };
    /** INQUIRY_ATTACHMENT_LABELS[kind].telegram — structured attachment data never goes to Telegram. */
    attachmentLabel: string;
  },
) {
  if (!targetEnv.TELEGRAM_BOT_TOKEN || !targetEnv.TELEGRAM_CHAT_ID) {
    throw new Error('telegram not configured');
  }

  const detailLines = [
    lead.details.location && `Локація: ${lead.details.location}`,
    lead.details.dimensions && `Габарити: ${lead.details.dimensions}`,
    lead.details.cooperation && `Формат співпраці: ${lead.details.cooperation}`,
    lead.details.startDate && `Бажаний старт: ${lead.details.startDate}`,
    lead.details.comment && `Коментар: ${lead.details.comment}`,
    lead.details.configuration && `${lead.attachmentLabel}:\n${lead.details.configuration}`,
  ].filter(Boolean);

  const text = [
    '🆕 Нова заявка з сайту',
    `Ім'я: ${lead.name}`,
    `Телефон: ${lead.phone}`,
    `Напрям: ${lead.direction}`,
    `Зв'язок: ${lead.contactMethod}`,
    `Сторінка: ${lead.sourcePage || '—'}`,
    ...detailLines,
  ].join('\n');

  const response = await fetch(`https://api.telegram.org/bot${targetEnv.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: targetEnv.TELEGRAM_CHAT_ID, text }),
    signal: AbortSignal.timeout(5_000),
  });

  if (!response.ok) {
    throw new Error(`telegram responded ${response.status}`);
  }
}
