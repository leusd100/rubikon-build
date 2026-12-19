import { describe, expect, it } from 'vitest';
import { dimensionsFieldView } from '../../../app/components/inquiry/dimensionsFieldView';
import { attachmentSentState, sentAttachmentKey } from '../../../app/components/inquiry/formAttachment';
import type { InquiryAttachment } from '../../../app/lib/inquiry/attachment';

// How the inquiry form treats what is attached (sweep 03.10, 04.10): a brief sent with a saved lead counts as sent until
// it changes, and the visitor's own «Орієнтовні розміри» are never replaced by a brief's sizes without a word.

const SIZES = '30 × 60 × 8 м';

function brief(overrides: Partial<InquiryAttachment> = {}): InquiryAttachment {
  return {
    kind: 'hangar-configuration',
    version: 'hangar-configurator@1.3.0',
    title: 'До заявки додано вашу конфігурацію',
    headline: `${SIZES} · Холодний`,
    sections: [],
    text: `Вибрана конфігурація:\nГабарити: ${SIZES}`,
    editHref: '#configurator',
    dimensionsField: { mode: 'fixed', value: SIZES },
    ...overrides,
  };
}

describe('sent brief', () => {
  const sent = [sentAttachmentKey(brief())];

  it('recognises the same content even when it is not the most recent brief', () => {
    const keys = [...sent, sentAttachmentKey(brief({ kind: 'grain-brief' }))];
    const same = brief({ sections: [{ id: 'x', heading: 'x', rows: [] }] });
    expect(attachmentSentState(same, keys)).toEqual({ sent: true, sentBefore: true });
  });

  it('treats a change to text or version as a new brief with history', () => {
    const changed = { sent: false, sentBefore: true };
    expect(attachmentSentState(brief({ text: 'Вибрана конфігурація:\nГабарити: 30 × 72 × 8 м' }), sent)).toEqual(changed);
    expect(attachmentSentState(brief({ version: 'hangar-configurator@1.4.0' }), sent)).toEqual(changed);
  });

  it('ignores history from another kind of brief', () => {
    expect(attachmentSentState(brief({ kind: 'grain-brief' }), sent)).toEqual({ sent: false, sentBefore: false });
  });

  it('has no history without an attachment or before any lead was saved', () => {
    expect(attachmentSentState(null, sent)).toEqual({ sent: false, sentBefore: false });
    expect(attachmentSentState(brief(), [])).toEqual({ sent: false, sentBefore: false });
  });
});

describe('«Орієнтовні розміри» beside an attached brief', () => {
  it('is the plain field with nothing attached, or with a brief that leaves the sizes to the form', () => {
    const manual = { input: true, inputNamed: true, fixedValue: null, note: null };
    expect(dimensionsFieldView(null, '', false, false)).toEqual(manual);
    expect(dimensionsFieldView({ mode: 'manual' }, '18 × 36 × 6 м', true, false)).toEqual(manual);
  });

  it('gives way to a brief with sizes of its own while the visitor has typed nothing', () => {
    expect(dimensionsFieldView({ mode: 'fixed', value: SIZES }, '', false, false))
      .toEqual({ input: false, inputNamed: false, fixedValue: SIZES, note: null });
  });

  it('keeps what the visitor typed, sends it, and shows the brief\'s sizes beside it', () => {
    expect(dimensionsFieldView({ mode: 'fixed', value: SIZES }, '18 × 36 × 6 м', true, false))
      .toEqual({ input: true, inputNamed: true, fixedValue: null, note: `У конфігурації, доданій до заявки: ${SIZES}.` });
  });

  it('stays on screen when the visitor empties it, and the brief\'s sizes fill the lead again', () => {
    expect(dimensionsFieldView({ mode: 'fixed', value: SIZES }, '  ', true, false))
      .toEqual({ input: true, inputNamed: false, fixedValue: SIZES, note: `У конфігурації, доданій до заявки: ${SIZES}.` });
  });

  it('does not send a sent brief\'s sizes again: the field is the visitor\'s', () => {
    expect(dimensionsFieldView({ mode: 'fixed', value: SIZES }, '', false, true))
      .toEqual({ input: true, inputNamed: true, fixedValue: null, note: null });
  });

  it('beside a brief without sizes (the grain brief) shows only what the visitor already typed', () => {
    expect(dimensionsFieldView({ mode: 'omit' }, '', false, false)).toEqual({ input: false, inputNamed: false, fixedValue: null, note: null });
    expect(dimensionsFieldView({ mode: 'omit' }, '18 × 36 × 6 м', true, false)).toEqual({ input: true, inputNamed: true, fixedValue: null, note: null });
    expect(dimensionsFieldView({ mode: 'omit' }, '', false, true)).toEqual({ input: false, inputNamed: false, fixedValue: null, note: null });
  });
});
