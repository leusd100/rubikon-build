'use client';

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { InquiryAttachment } from '../../lib/inquiry/attachment';
import { AttachmentContext, type InquiryAttachmentSource, type InquiryAttachmentState } from './InquiryAttachmentContext';
import { InquiryAttachmentSummary } from './InquiryAttachmentSummary';
import { attachmentSentState, readSentKeys, saveSentKeys, sentAttachmentKey } from './formAttachment';

type AttachmentRegistry = {
  publish: (source: InquiryAttachmentSource | null) => void;
  claim: () => () => void;
};

const RegistryContext = createContext<AttachmentRegistry | null>(null);

/**
 * The page's one answer to «what is attached to the inquiry». A single source — the hangar
 * configurator or the grain planner — owns its state machine and publishes here; the form and the
 * phone CTA only read. Neither side imports the other, so the form stays free of hangar and grain.
 */
export function InquiryAttachmentProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [source, setSource] = useState<InquiryAttachmentSource | null>(null);
  // The briefs saved leads carried: kept here, not by the source, so the hangar and the grain brief share the rule — every
  // one of them, not only the last (08.10, audit: a variant sent earlier and returned to looked unsent), and in this
  // browser across a reload (formAttachment.ts readSentKeys), so a sent brief does not come back asking to be sent
  const [sentKeys, setSentKeys] = useState<string[]>([]);
  useEffect(() => {
    const stored = readSentKeys();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration: the server knows nothing of it
    if (stored.length) setSentKeys(stored);
  }, []);
  const sources = useRef(0);
  const registry = useMemo<AttachmentRegistry>(() => ({
    publish: setSource,
    claim: () => {
      sources.current += 1;
      if (sources.current > 1 && process.env.NODE_ENV !== 'production') {
        console.warn('InquiryAttachmentProvider: more than one attachment source on this page — the last one to publish wins.');
      }
      return () => {
        sources.current -= 1;
      };
    },
  }), []);
  const markSent = useCallback((attachment: InquiryAttachment) => setSentKeys((current) => {
    const sentKey = sentAttachmentKey(attachment);
    const next = [...current.filter((key) => key !== sentKey), sentKey];
    saveSentKeys(next);
    return next;
  }), []);
  const unmarkSent = useCallback((attachment: InquiryAttachment) => setSentKeys((current) => {
    const sentKey = sentAttachmentKey(attachment);
    const next = current.filter((key) => key !== sentKey);
    if (next.length === current.length) return current;
    saveSentKeys(next);
    return next;
  }), []);
  const state = useMemo<InquiryAttachmentState | null>(
    () => (source ? {
      ...source,
      Summary: InquiryAttachmentSummary,
      ...attachmentSentState(source.attachment, sentKeys),
      markSent,
      unmarkSent,
    } : null),
    [source, sentKeys, markSent, unmarkSent],
  );

  return (
    <RegistryContext.Provider value={registry}>
      <AttachmentContext.Provider value={state}>{children}</AttachmentContext.Provider>
    </RegistryContext.Provider>
  );
}

/**
 * For a source: publish the current attachment state. Layout effects, so the form updates in the
 * same paint as the source. Outside an InquiryAttachmentProvider this does nothing.
 */
export function useInquiryAttachmentSource(source: InquiryAttachmentSource) {
  const registry = useContext(RegistryContext);

  useLayoutEffect(() => {
    if (!registry) return undefined;
    const release = registry.claim();
    return () => {
      release();
      registry.publish(null);
    };
  }, [registry]);

  useLayoutEffect(() => {
    registry?.publish(source);
  }, [registry, source]);
}
