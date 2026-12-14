const geographyBeyond = 'Проєкти в інших регіонах України розглядаємо, якщо їх формат і умови дозволяють якісно організувати виконання.';

export const company = {
  name: 'RUBIKON BUILD',
  alternateNames: ['Rubikon Build', 'rubikonbuild', 'Рубікон Білд'],
  siteUrl: 'https://rubikonbuild.com',
  description:
    'Будівництво для промислового, аграрного й комерційного бізнесу в Дніпропетровській області: комплексна реалізація в погодженому обсязі або окремі роботи.',
  serviceAreas: ['Дніпропетровська область'],
  /**
   * Where the company is, to the city — the same place `geographyShort` names on every page. No street: the business
   * serves the region and has no public office address (SEO memo 08.10, Google Business Profile as a service area).
   */
  address: { locality: 'Дніпро', region: 'Дніпропетровська область', country: 'UA' },
  geography: `Працюємо переважно в Дніпропетровській області. ${geographyBeyond}`,
  /** The second half of `geography`, for a page that names the main region on its own line (/pro-nas). */
  geographyBeyond,
  /** One line under the HOME hero actions and in the footer: where we are, said once, the same promise as `geography`. */
  geographyShort: 'Дніпро та область · інші регіони за погодженням',
  founders: ['Леус Сергій Іванович', 'Леус Дмитро Сергійович'],
  // The inquiry form sends this ID and the API checks it strictly before saving it in D1.
  // Editorial updates have their own date on the policy page. Changing this ID affects open tabs.
  privacyVersion: '2026-09-19',
  phone: {
    digits: '380682614264',
    international: '+380682614264',
    display: '+38 068 261 42 64',
    encodedInternational: '%2B380682614264',
  },
  // The one public mailbox. Other role addresses are not public channels yet.
  email: 'office@rubikonbuild.com',
} as const;

export const companyContactLinks = {
  phone: `tel:${company.phone.international}`,
  email: `mailto:${company.email}`,
  telegram: `https://t.me/+${company.phone.digits}`,
  whatsapp: `https://wa.me/${company.phone.digits}`,
  viber: `viber://chat?number=${company.phone.encodedInternational}`,
} as const;
