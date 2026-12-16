import type { ComponentProps } from 'react';
import type { Direction } from '../../data/directions';
import type { DirectionPageConfig } from '../../types/directionPage';
import { company } from '../../data/company';
import { Breadcrumbs, HeroCallButton, HeroCallLink } from '../SiteChrome';
import { DirectionHeroImage } from '../DirectionHeroImage';
import { PhoneHeroScroll } from '../PhoneHeroScroll';
import { Arrow } from '../Arrow';
import { siteRoutes } from '../../data/navigation';
import { absoluteUrl, siteUrl } from '../../lib/seo';
import { keepHeadingWords, keepShortWords } from '../../lib/typography';
import { classNames } from '../../lib/classNames';

/** The element right after the hero's copy: the first paint waits for it (DirectionHero) */
const HERO_COPY_END_ID = 'direction-hero-copy-end';
const HERO_RENDER_LINK = {
  rel: 'expect',
  href: `#${HERO_COPY_END_ID}`,
  blocking: 'render',
} satisfies ComponentProps<'link'>;

export function DirectionHero({ direction, hero, hasEntry }: Readonly<{
  direction: Direction;
  hero: DirectionPageConfig['hero'];
  hasEntry: boolean;
}>) {
  const { href: path, number, serviceTitle, heroImage } = direction;
  const { breadcrumbLabel, title, accent, intro, introPhone, notePhone, actions } = hero;
  const firstSection = hasEntry ? '#direction-entry-title' : '#direction-content';
  const nextHref = actions?.items.find((action) => !action.openInquiry)?.href ?? firstSection;

  // Service data uses the full introduction and the service name, even when the phone shows shorter copy.
  const serviceData = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: serviceTitle,
    serviceType: serviceTitle,
    description: intro,
    url: absoluteUrl(path),
    image: absoluteUrl(heroImage.fallbackSrc),
    areaServed: company.serviceAreas.map((name, index) => ({
      '@type': index === 0 ? 'AdministrativeArea' : 'Country',
      name,
    })),
    provider: {
      // Reference the single Organization node declared in layout.tsx rather than restating it
      // inline: an inline copy produces a second, disconnected company entity in the graph.
      '@id': `${siteUrl}/#organization`,
    },
  };

  return (
    <section className={classNames('service-subhero', actions?.legacyCallLink ? undefined : 'phone-hero', actions?.sectionClassName)}>
      {/* The first paint waits until the hero's copy is in. The copy sits at the bottom of a full-height box, so when a
          stream stalls (a cold or busy server, a slow network) and the browser paints the crumbs alone, they are drawn low
          and jump up as the heading and buttons arrive — 0.25 of the screen at 1280 × 800 — and a half-parsed header
          moves its nav. React hoists the link into <head>; Chromium lifts the block once it parses the element named
          by href (its start tag), so that is an empty mark after all the hero paints. On the stamp itself, a packet
          ending between its tag and its word painted the box empty, and it grew 14 px up from its bottom edge. WebKit
          honours it too; Firefox ignores it and paints as before. direction-static-hero.spec.ts stalls the HTML on purpose. */}
      <link {...HERO_RENDER_LINK} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceData) }} />
      {/* data-hero-play / data-hero-run are set by the hero trace script before hydration (DirectionHeroImage) */}
      <div className="service-subhero-media" suppressHydrationWarning>
        <DirectionHeroImage asset={heroImage} />
      </div>
      <div className="service-subhero-overlay" />
      <div className="subhero-grid" aria-hidden="true" />
      <div className="shell service-subhero-content phone-hero-content">
        <Breadcrumbs items={[{ label: 'Головна', href: siteRoutes.home }, { label: 'Напрямки', href: siteRoutes.directions }, { label: breadcrumbLabel, href: path }]} />
        <p className="eyebrow light"><span /> Напрямок {number}</p>
        {/* No short word at a line's end (PDO-44 п. 2): the visible words only — the JSON-LD above keeps the plain data */}
        <h1>{keepHeadingWords(title)}<br /><em>{keepHeadingWords(accent)}</em></h1>
        {/* A phone gets the shorter lead (introPhone) so the call stays on the first screen; both are in the markup and
            CSS shows one, so the words never depend on JavaScript */}
        <p className="service-subhero-lead">
          {introPhone ? <><span className="lead-full">{keepShortWords(intro)}</span><span className="lead-phone">{keepShortWords(introPhone)}</span></> : keepShortWords(intro)}
        </p>
        {actions ? (
          <div className={actions.className}>
            <HeroCallButton phoneOnly={actions.legacyCallLink} />
            {actions.items.map((action) => (
              <a key={action.href} className={action.className} href={action.href} data-open-inquiry={action.openInquiry ? '' : undefined}>
                {`${action.label} `}<Arrow to={action.arrow} />
              </a>
            ))}
            {actions.legacyCallLink && <HeroCallLink />}
          </div>
        ) : (
          <div className="hero-action-row">
            <HeroCallButton />
            {/* The written request opens the folded form on a phone or tablet, as HOME's «Написати або залишити запит» */}
            <a className="button button-hero-secondary" href="#inquiry" data-open-inquiry="">
              Обговорити задачу <Arrow to="down" />
            </a>
          </div>
        )}
        {notePhone && <p className="service-subhero-note">{notePhone}</p>}
        {!actions?.legacyCallLink && <PhoneHeroScroll href={nextHref} />}
      </div>
      {/* Every direction hero is a concept image: said in the same quiet stamp as /yak-pratsyuiemo and the HOME phone hero */}
      <span className="hero-provenance">Ілюстрація</span>
      <span id={HERO_COPY_END_ID} hidden />
    </section>
  );
}
