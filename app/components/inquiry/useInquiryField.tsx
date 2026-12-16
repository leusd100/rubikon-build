import { useRef, useState, type SyntheticEvent } from 'react';
import { normalizeUaPhone } from '../../lib/inquiry/phone';

type ValidatedField = HTMLInputElement | HTMLSelectElement;

type FieldKey = 'name' | 'phone' | 'direction';
type FieldMessages = { missing: string; format?: string; empty?: (value: string) => boolean };

const NAME_MESSAGES: FieldMessages = { missing: 'Вкажіть, як до вас звертатися.', format: 'Ім’я — щонайменше 2 літери.' };
const PHONE_MESSAGES: FieldMessages = {
  missing: 'Вкажіть номер телефону.',
  // «перша не 0» (owner, 22.11): «067 123 456» after the prefix is 9 digits too, and «9 цифр» alone told such a visitor
  // they had typed it right
  format: 'Номер у форматі +380XXXXXXXXX: після +380 — 9 цифр, перша не 0.',
  empty: (value) => value.replace(/\s/g, '') === '+380',
};
const DIRECTION_MESSAGES: FieldMessages = { missing: 'Оберіть напрям робіт або «Ще не визначено».' };

export function enabledFieldName(jsReady: boolean, name: string): string | undefined {
  return jsReady ? name : undefined;
}

const messagesByField = { name: NAME_MESSAGES, phone: PHONE_MESSAGES, direction: DIRECTION_MESSAGES };

/**
 * Ukrainian words for the browser's own validation bubble — and, since 07.10, the same words kept under the field. The
 * browser keeps its behaviour — it stops the submit and focuses the first field to fix — but its default message follows
 * the visitor's system language (an audit browser said «Заполните это поле»), and the bubble vanished at the next tap
 * while the consent kept its message on the page: now every field does, until it is edited. The message is set when a
 * field is found invalid and cleared on the next edit, so the browser checks the field afresh.
 */
export function useInquiryField(key: FieldKey, hint?: { id: string; text: string }) {
  const [message, setMessage] = useState<string | null>(null);
  const messages = messagesByField[key];
  const clear = (field: ValidatedField) => {
    field.setCustomValidity('');
    setMessage(null);
  };
  const validity = {
    onInvalid: (event: SyntheticEvent<ValidatedField>) => {
      const field = event.currentTarget;
      if (!field.validity.customError) {
        // a field that only holds its own prefix is empty, not mistyped (08.10, audit F142: «+380» read as a bad format)
        const missing = field.validity.valueMissing || Boolean(messages.empty?.(field.value));
        field.setCustomValidity(missing ? messages.missing : messages.format ?? messages.missing);
      }
      setMessage(field.validationMessage);
    },
    onInput: (event: SyntheticEvent<ValidatedField>) => clear(event.currentTarget),
  };

  const errorId = 'inquiry-' + key + '-error';
  const note = message
    ? <small id={errorId} className="inquiry-field-error">{message}</small>
    : hint && <small id={hint.id} className="inquiry-field-hint">{hint.text}</small>;
  return {
    validity, clear, note,
    invalid: Boolean(message),
    invalidClass: message ? 'is-invalid' : undefined,
    describedBy: message ? errorId : hint?.id,
  };
}

export function usePhoneField() {
  const phoneRef = useRef<HTMLInputElement>(null);
  const phone = useInquiryField('phone', { id: 'phone-hint', text: 'Після +380 введіть 9 цифр' });
  // «0XX…» typed after the field's «+380», a number pasted with spaces: put as +380XXXXXXXXX where the visitor sees it, on
  // leaving the field and on «Надіслати запит» — the button's click, not the submit: the browser checks the fields
  // between the two, and Enter in a field comes through the button's click too (review 18.10, PDO-01)
  const tidyPhone = () => {
    const field = phoneRef.current;
    if (!field) return;
    const tidy = normalizeUaPhone(field.value);
    if (tidy === field.value) return;
    field.value = tidy;
    // as an edit: the field is checked afresh
    phone.clear(field);
  };
  return { phone, phoneRef, tidyPhone };
}
