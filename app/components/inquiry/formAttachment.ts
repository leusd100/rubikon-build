import type { InquiryAttachment } from '../../lib/inquiry/attachment';

// How the one inquiry form treats what a page's configurator or planner attached: whether that brief already went out
// with a saved lead, and what becomes of the visitor's own «Орієнтовні розміри» while a brief is attached.

/**
 * What identifies a brief as sent: its kind, version and the lead text it carries. A saved lead leaves this key with the
 * page (InquiryAttachmentProvider), and the attached brief counts as sent while it still has it. A change in the
 * configurator changes the text, so the changed brief is a new one and goes with the next submit (04.10).
 */
export function sentAttachmentKey(attachment: InquiryAttachment): string {
  return `${attachment.kind}@${attachment.version}\n${attachment.text}`;
}

/** A different version of the same kind counts as history, but the current brief can still be sent. */
export function attachmentSentState(attachment: InquiryAttachment | null, sentKeys: readonly string[]) {
  if (!attachment) return { sent: false, sentBefore: false };
  const prefix = `${attachment.kind}@`;
  return {
    sent: sentKeys.includes(sentAttachmentKey(attachment)),
    sentBefore: sentKeys.some((key) => key.startsWith(prefix)),
  };
}

/** The sent briefs, in this browser only (08.10): no name, no phone — the brief's own text — the last 10, for 30 days */
const SENT_STORAGE_KEY = 'rubikon-inquiry-sent';
const SENT_DAYS = 30;
const SENT_KEEP = 10;

export function readSentKeys(): string[] {
  try {
    const stored = JSON.parse(window.localStorage.getItem(SENT_STORAGE_KEY) ?? 'null') as { at: number; keys: unknown } | null;
    if (!stored || typeof stored.at !== 'number' || !Array.isArray(stored.keys)) return [];
    if (Date.now() - stored.at > SENT_DAYS * 24 * 3600 * 1000) return [];
    return stored.keys.filter((key): key is string => typeof key === 'string').slice(-SENT_KEEP);
  } catch {
    return [];
  }
}

export function saveSentKeys(keys: string[]) {
  try {
    window.localStorage.setItem(SENT_STORAGE_KEY, JSON.stringify({ at: Date.now(), keys: keys.slice(-SENT_KEEP) }));
  } catch {
    // storage off: the sent state lasts this visit only
  }
}
