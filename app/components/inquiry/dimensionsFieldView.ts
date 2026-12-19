import type { InquiryAttachment } from '../../lib/inquiry/attachment';

export type DimensionsFieldView = {
  /** The visitor's own «Орієнтовні розміри» field is on the form */
  input: boolean;
  /** …and carries the lead's «Габарити» (otherwise `fixedValue` does) */
  inputNamed: boolean;
  /** The brief's sizes, submitted from a hidden field: a brief with sizes of its own, not yet sent, nothing typed */
  fixedValue: string | null;
  /** Under the visitor's field while such a brief is attached: the two sizes side by side, neither one replaced */
  note: string | null;
};

/**
 * «Орієнтовні розміри» while something is attached (sweep 03.10). A brief with sizes of its own used to remove the
 * field and send its sizes instead: what the visitor had typed there was replaced without a word and was gone after
 * «Не додавати». Now the field stays once the visitor has typed in it (`typedOnce`, so it never disappears under their
 * hands), keeps their words, and the brief's sizes stand beside it; the brief's sizes fill the lead's «Габарити» only
 * while the field is empty. A sent brief does not send its sizes again.
 */
export function dimensionsFieldView(
  field: InquiryAttachment['dimensionsField'] | null,
  typed: string,
  typedOnce: boolean,
  sent: boolean,
): DimensionsFieldView {
  const mode = field?.mode ?? 'manual';
  if (mode === 'manual') return { input: true, inputNamed: true, fixedValue: null, note: null };
  if (sent || field?.mode !== 'fixed') {
    // A sent brief's sizes went out with it: the field is the visitor's again. «omit» (the grain brief) has no sizes.
    const input = typedOnce || (sent && mode === 'fixed');
    return { input, inputNamed: input, fixedValue: null, note: null };
  }
  const fixedValue = typed.trim() === '' ? field.value : null;
  return {
    input: typedOnce,
    inputNamed: typedOnce && fixedValue === null,
    fixedValue,
    note: typedOnce ? `У конфігурації, доданій до заявки: ${field.value}.` : null,
  };
}
