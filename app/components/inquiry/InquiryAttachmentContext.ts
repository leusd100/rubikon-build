'use client';

import { createContext, useContext } from 'react';
import type { AttachmentStatus, InquiryAttachment } from '../../lib/inquiry/attachment';
import type { InquiryAttachmentSummary } from './InquiryAttachmentSummary';

export type InquiryAttachmentSource = {
  /** The attachment's content — present only while it is attached. */
  attachment: InquiryAttachment | null;
  status: AttachmentStatus;
  detach: () => void;
  /** Attach it again after «Не додавати» (08.10): the form offers it in place of the card it took away */
  reattach?: () => void;
};

/** What the form, the CTAs and the page read: the source's state, and whether its brief has already gone out. */
export type InquiryAttachmentState = InquiryAttachmentSource & {
  /**
   * The attached brief went out with a saved lead and has not changed since (04.10). The brief card says it was sent,
   * the next submit leaves it out, and the page's ways to the form — /angary's route node 01, the phone «До заявки» —
   * stop asking to send it. An edit in the configurator or the planner makes a new brief, and this is false again.
   */
  sent: boolean;
  /** Only the two pages with a brief need its renderer. Supply it synchronously for focus and announcements. */
  Summary: typeof InquiryAttachmentSummary;
  /** A brief went out from this page (this visit or a recent one): with `sent` false, the attached one changed since */
  sentBefore: boolean;
  /** For the form, after a saved lead that carried `attachment`. */
  markSent: (attachment: InquiryAttachment) => void;
  /**
   * For the form's «Виправити номер або надіслати ще один запит» (owner, 09.10): the request that follows is the same one
   * corrected, or another one, and either way the manager needs the brief with it — so it counts as not sent again.
   */
  unmarkSent: (attachment: InquiryAttachment) => void;
};

export const AttachmentContext = createContext<InquiryAttachmentState | null>(null);

/** For the form and CTAs: what the page's source published and whether it was sent, or null when there is no source. */
export function useInquiryAttachment() {
  return useContext(AttachmentContext);
}
