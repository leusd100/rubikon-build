import type { Ref } from 'react';
import { Phone } from 'lucide-react';
import { contactMethodOptions, messengerContacts, type ContactMethod } from '../../data/contactMethods';
import { enabledFieldName, useInquiryField } from './useInquiryField';

const METHOD_MESSENGERS: Record<Exclude<ContactMethod, 'Дзвінок'>, { icon: string }> = {
  Telegram: messengerContacts.telegram,
  WhatsApp: messengerContacts.whatsapp,
  Viber: messengerContacts.viber,
};

function ContactMethodIcon({ method }: Readonly<{ method: ContactMethod }>) {
  if (method === 'Дзвінок') return <Phone aria-hidden="true" />;

  const messenger = METHOD_MESSENGERS[method];

  // eslint-disable-next-line @next/next/no-img-element -- an 18 px SVG; see MessengerLinks in SiteChrome.tsx
  return <img src={messenger.icon} width={18} height={18} alt="" aria-hidden="true" loading="lazy" decoding="async" />;
}

type Props = Readonly<{
  jsReady: boolean;
  phoneState: ReturnType<typeof useInquiryField>;
  phoneRef: Ref<HTMLInputElement>;
  tidyPhone: () => void;
  contactMethod: ContactMethod;
  onMethodChange: (method: ContactMethod) => void;
}>;

export function InquiryContactFields({ jsReady, phoneState, phoneRef, tidyPhone, contactMethod, onMethodChange }: Props) {
  const nameState = useInquiryField('name');
  return (
    <section className="inquiry-form-section" aria-labelledby="inquiry-contact-heading">
      <h3 className="inquiry-form-section-title" id="inquiry-contact-heading">Контакт</h3>
      <div className="inquiry-form-section-body">
        <div className="inquiry-fields inquiry-fields-two">
          <label className={nameState.invalidClass}>
            <span>Ваше ім’я *</span>
            <input
              name={enabledFieldName(jsReady, 'name')}
              type="text"
              minLength={2}
              maxLength={80}
              autoComplete="name"
              required
              aria-invalid={nameState.invalid}
              aria-describedby={nameState.describedBy}
              {...nameState.validity}
            />
            {nameState.note}
          </label>
          <label className={phoneState.invalidClass}>
            <span>Телефон *</span>
            <input
              ref={phoneRef}
              name={enabledFieldName(jsReady, 'phone')}
              type="tel"
              inputMode="tel"
              pattern="\+380[1-9][0-9]{8}"
              // room for a number as people write it, «+38 (067) 123-45-67»: 13 cut the last digit off the usual
              // «0XX…» typed after the prefix, and the field held a valid-looking wrong number (PDO-01)
              maxLength={20}
              defaultValue="+380"
              title="Введіть номер у форматі +380XXXXXXXXX"
              aria-describedby={phoneState.describedBy}
              aria-invalid={phoneState.invalid}
              autoComplete="tel"
              required
              {...phoneState.validity}
              onBlur={tidyPhone}
            />
            {/* the error takes the hint's place: one line under the field, never the same thing said twice (08.10) */}
            {phoneState.note}
          </label>
        </div>

        <fieldset className="inquiry-choice">
          <legend>Як з вами зв’язатися *</legend>
          <div>
            {contactMethodOptions.map(([label, method]) => (
              <label key={method}>
                <input
                  type="radio"
                  name={enabledFieldName(jsReady, 'contactMethod')}
                  value={method}
                  required
                  checked={contactMethod === method}
                  onChange={() => onMethodChange(method)}
                />
                <span><ContactMethodIcon method={method} /> {label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </section>
  );
}
