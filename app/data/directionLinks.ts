// Shared by navigation, the form and its API. Keep page copy and image manifests out of this module.
export const directionLinks = [
  { id: 'angary', href: '/angary', title: 'Ангари та склади' },
  { id: 'zernoskhovyshcha', href: '/zernoskhovyshcha', title: 'Зерносховища' },
  { id: 'metalokonstruktsii', href: '/metalokonstruktsii', title: 'Металоконструкції' },
  { id: 'betonni-roboty', href: '/betonni-roboty', title: 'Бетонні роботи' },
  { id: 'pokrivelni-roboty', href: '/pokrivelni-roboty', title: 'Покрівельні роботи' },
] as const;

export type DirectionId = typeof directionLinks[number]['id'];

// A real answer, not a skipped field: the visitor has a task but has not picked a direction yet. /napryamky's form
// starts on it, because that page invites people who do not know their direction.
export const undecidedDirection = 'Ще не визначено';

export const inquiryDirectionOptions = [
  ...directionLinks.map(({ title }) => title),
  'Комплексне будівництво',
  'Інше',
  undecidedDirection,
] as const;
