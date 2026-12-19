import { brandedTitle } from '../lib/seo';
import { directionHeroImageAssets, type DirectionHeroImageAsset } from './directionHeroImageManifest';
import { directionLinks, type DirectionId } from './directionLinks';

export type { DirectionId } from './directionLinks';
export { inquiryDirectionOptions, undecidedDirection } from './directionLinks';

export type Direction = {
  id: DirectionId;
  number: string;
  href: string;
  title: string;
  serviceTitle: string;
  routeText: string;
  cardTitle: string;
  cardText: string;
  image: string;
  heroPoster: string;
  heroPosterMobile: string;
  heroImage: DirectionHeroImageAsset;
  imageAlt: string;
  cardClassName: string;
  seoTitle: string;
  seoDescription: string;
};

type DirectionContent = Omit<Direction, 'id' | 'href' | 'title' | 'heroImage'>;

const content: Record<DirectionId, DirectionContent> = {
  'angary': {
    number: '01',
    serviceTitle: 'Ангари та склади',
    routeText: 'Швидкомонтовані споруди під виробництво, логістику, техніку чи зберігання.',
    cardTitle: 'Ангари та склади',
    cardText: 'Каркас, огородження та ворота — під виробництво, логістику, техніку або зберігання.',
    image: '/media/concepts/direction-hangars-v2.jpg',
    heroPoster: '/media/directions/hangars-poster.webp',
    heroPosterMobile: '/media/directions/hangars-poster-768w.webp',
    imageAlt: 'Каркас промислового ангара з повторюваними сталевими рамами',
    cardClassName: 'wide',
    seoTitle: brandedTitle('Ангари та склади у Дніпрі'),
    seoDescription: 'Будівництво швидкомонтованих ангарів, складів і виробничих споруд у Дніпрі та області: конструкції, огородження, монтаж і координація робіт.',
  },
  'zernoskhovyshcha': {
    number: '02',
    serviceTitle: 'Зерносховища',
    routeText: 'Коли будівельна частина має збігтися з вимогами обладнання для зберігання й переміщення зерна.',
    cardTitle: 'Зерносховища',
    cardText: 'Основа, металевий каркас і огороджувальний контур з урахуванням вимог технологічного обладнання.',
    image: '/media/concepts/direction-grain-v2.jpg',
    heroPoster: '/media/directions/grain-poster.webp',
    heroPosterMobile: '/media/directions/grain-poster-768w.webp',
    imageAlt: 'Конструкція зерносховища з оцинкованим силосом і сталевими опорами',
    cardClassName: 'tall',
    seoTitle: brandedTitle('Зерносховища у Дніпрі'),
    seoDescription: 'Будівельна частина зерносховищ у Дніпропетровській області: основа, монтаж каркаса, огородження й покрівля в погодженому обсязі.',
  },
  'metalokonstruktsii': {
    number: '03',
    serviceTitle: 'Металоконструкції',
    // as HOME and the page say it — we organise the fabrication, we do the erection (owner 24.10, W2-04 · PDO-66)
    routeText: 'Монтуємо каркаси, ферми й окремі вузли; виготовлення організовуємо — за погодженою документацією.',
    cardTitle: 'Металоконструкції',
    cardText: 'Організовуємо виготовлення й монтуємо каркаси, ферми та вузли за документацією замовника.',
    image: '/media/concepts/direction-steel-v2.jpg',
    heroPoster: '/media/directions/steel-poster.webp',
    heroPosterMobile: '/media/directions/steel-poster-768w.webp',
    imageAlt: 'Болтовий вузол несучої металоконструкції з фасонними пластинами',
    cardClassName: 'compact',
    seoTitle: brandedTitle('Монтаж металоконструкцій у Дніпрі'),
    seoDescription: 'Організація виготовлення та монтаж металоконструкцій у Дніпропетровській області за документацією замовника.',
  },
  'betonni-roboty': {
    number: '04',
    serviceTitle: 'Бетонні роботи',
    routeText: 'Фундаменти, основи під обладнання й бетонні площадки; спеціалізовані етапи підлог — за окремим погодженням.',
    cardTitle: 'Бетонні роботи',
    cardText: 'Типові фундаменти й бетонні основи за проєктом; спеціалізовані етапи підлог погоджуємо окремо.',
    image: '/media/concepts/direction-concrete-v2.jpg',
    heroPoster: '/media/directions/concrete-poster.webp',
    heroPosterMobile: '/media/directions/concrete-poster-768w.webp',
    imageAlt: 'Армування промислового фундаменту з анкерною групою',
    cardClassName: 'concrete',
    seoTitle: brandedTitle('Бетонні роботи та фундаменти у Дніпрі'),
    seoDescription: 'Типові фундаменти й бетонні основи у Дніпропетровській області. Спеціалізовані етапи промислових підлог — за окремим погодженням.',
  },
  'pokrivelni-roboty': {
    number: '05',
    serviceTitle: 'Покрівельні роботи',
    routeText: 'Монтаж нової покрівлі, заміна старої або ремонт проблемних ділянок і примикань.',
    cardTitle: 'Покрівельні роботи',
    cardText: 'Монтаж і ремонт промислових, складських і комерційних покрівель — з увагою до вузлів і герметичності.',
    image: '/media/concepts/direction-roofing-v2.jpg',
    heroPoster: '/media/directions/roofing-poster.webp',
    heroPosterMobile: '/media/directions/roofing-poster-768w.webp',
    imageAlt: 'Монтаж вузла металевої покрівлі промислової споруди',
    cardClassName: 'roof',
    seoTitle: brandedTitle('Промислові покрівлі: монтаж, ремонт у Дніпрі'),
    seoDescription: 'Монтаж і ремонт промислових покрівель у Дніпрі та області: профільований лист, утеплені системи, герметизація вузлів і примикань.',
  },
};

export const directions: readonly Direction[] = directionLinks.map((link) => ({
  ...link,
  ...content[link.id],
  heroImage: directionHeroImageAssets[link.id],
}));
