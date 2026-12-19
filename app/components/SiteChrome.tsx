import { Mail, Phone } from 'lucide-react';
import type { ReactNode } from 'react';
import { CookieSettingsButton } from './AnalyticsConsent';
import BrandLogo from './BrandLogo';
import { FooterSignature } from './FooterSignature';
import { HeroHeaderState } from './HeroHeaderState';
import MobileMenu from './MobileMenu';
import PrimaryNavLinks from './PrimaryNavLinks';
import { ThemeOptions, ThemeSwitch } from './ThemeControl';
import ViberContactButton from './ViberContactButton';
import { company, companyContactLinks } from '../data/company';
import { directionLinks } from '../data/directionLinks';
import { messengerContacts } from '../data/contactMethods';
import { primaryNavigation, siteRoutes } from '../data/navigation';
import { keepHeadingWords, keepShortWords } from '../lib/typography';

/** The direction pages, which the navigation marks as the «Напрямки» section (PDO-57) */
const directionPaths = directionLinks.map((direction) => direction.href);

const messengerLinks = [
  ['telegram', messengerContacts.telegram],
  ['whatsapp', messengerContacts.whatsapp],
] as const;

export function MessengerLinks({
  className,
  showFullLabels = false,
}: Readonly<{
  className: string;
  showFullLabels?: boolean;
}>) {
  return (
    <div className={className} role="group" aria-label={`Месенджери ${company.name}`}>
      {messengerLinks.map(([kind, { label, href, icon, shortName }]) => (
        <a
          className={`messenger-link messenger-${kind}`}
          href={href}
          key={kind}
          data-contact-method={kind}
          aria-label={label}
          title={label}
          target={href.startsWith('https://') ? '_blank' : undefined}
          rel={href.startsWith('https://') ? 'noreferrer' : undefined}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a 24 px SVG: next/image would only add its client chunk (~15 KB gzip) to every page */}
          <img className="messenger-brand-icon" src={icon} width={24} height={24} alt="" aria-hidden="true" loading="lazy" decoding="async" />
          <span>{showFullLabels ? messengerContacts[kind].name : shortName}</span>
        </a>
      ))}
      <ViberContactButton showFullLabel={showFullLabels} />
    </div>
  );
}

function Brand({ idPrefix }: Readonly<{ idPrefix: string }>) {
  return <BrandLogo idPrefix={idPrefix} />;
}

export function SectionHeader({
  eyebrow,
  title,
  level = 2,
  supporting,
  inverse = false,
  className = '',
  icon,
  titleId,
  aside,
}: Readonly<{
  /** The small label over the title; a subsection of the band before goes without (PDO-101) */
  eyebrow?: string;
  title: ReactNode;
  /** h2 for a section; h3 where the section continues the one before it under its own subheading */
  level?: 2 | 3;
  /** The lead under the title; a section whose title says it all goes without (PDO-101) */
  supporting?: ReactNode;
  inverse?: boolean;
  className?: string;
  /** A small decorative drawing in the empty right of the header (wide screens only; UX pass 2026-10) */
  aside?: ReactNode;
  /** A role icon beside the eyebrow's text — decoration only, never instead of the words. */
  icon?: ReactNode;
  /** For a section that names itself by its heading (aria-labelledby). */
  titleId?: string;
}>) {
  // No short word left at a line's end (PDO-44 п. 2): set (b) in the title, set (a) in the lead — at render, so the data
  // stays plain for metadata and structured data
  const heading = typeof title === 'string' ? keepHeadingWords(title) : title;
  const lead = typeof supporting === 'string' ? keepShortWords(supporting) : supporting;
  return (
    <div className={['section-header', inverse && 'section-header-inverse', aside && 'has-aside', className].filter(Boolean).join(' ')}>
      <div className="section-header-copy">
        {eyebrow && <p className={`eyebrow${inverse ? ' light' : ''}`}><span /> {icon}{eyebrow}</p>}
        {level === 3 ? <h3 id={titleId}>{heading}</h3> : <h2 id={titleId}>{heading}</h2>}
      </div>
      {lead && <p className="section-header-support">{lead}</p>}
      {aside && <div className="section-header-aside" aria-hidden="true">{aside}</div>}
    </div>
  );
}

function SectionDivider({
  variant = 'neutral',
}: Readonly<{
  variant?: 'accent' | 'neutral' | 'dark' | 'inverse';
}>) {
  return <div className={`section-divider section-divider-${variant}`} aria-hidden="true" />;
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <HeroHeaderState />
      <div className="shell nav-wrap">
        <a className="brand-link" href={siteRoutes.home}>
          <Brand idPrefix="header" />
        </a>
        <nav className="desktop-nav" aria-label="Основна навігація">
          <PrimaryNavLinks directionPaths={directionPaths} />
        </nav>
        <div className="header-actions">
          {/* <address> is a group in ARIA, so its name is read out (ARIA 1.2 does not name a plain div; axe
              aria-prohibited-attr, review 11.10), and it says what the links are without an explicit role (SonarCloud) */}
          <address className="header-contacts" aria-label="Контакти компанії">
            {/* The number itself is the label: one readable line (16 px), the icon says what it is. */}
            <a className="header-contact header-phone" href={companyContactLinks.phone} aria-label={`Телефон, ${company.phone.display}`}>
              <Phone aria-hidden="true" />
              <span><strong>{company.phone.display}</strong></span>
            </a>
            <MessengerLinks className="header-messengers" />
            <a className="messenger-link header-email" href={companyContactLinks.email} aria-label={`Email, ${company.email}`} title={company.email}>
              <Mail aria-hidden="true" />
            </a>
          </address>
          <ThemeSwitch />
        </div>
        <a className="mobile-call" href={companyContactLinks.phone} aria-label={`Зателефонувати, ${company.phone.display}`}>
          <Phone aria-hidden="true" />
        </a>
        <MobileMenu>
          <summary aria-label="Відкрити або закрити меню">
            <span>Меню</span>
            <i aria-hidden="true"><b /><b /></i>
          </summary>
          <nav aria-label="Мобільна навігація">
            <PrimaryNavLinks numbered directionPaths={directionPaths} />
            <a className="mobile-phone" href={companyContactLinks.phone}><Phone aria-hidden="true" /> {company.phone.display}</a>
            <MessengerLinks className="mobile-messengers" />
            <a className="mobile-email" href={companyContactLinks.email}><Mail aria-hidden="true" /> {company.email}</a>
            <ThemeOptions variant="menu" />
          </nav>
        </MobileMenu>
      </div>
    </header>
  );
}

/**
 * The first action of every inner hero, as HOME's: the copper button calls, with the number on it (one action language,
 * DEC-41 — PROPOSED, Phase 2). The page's own next step — its tool, the directions list or the written request — follows
 * as an outline (`.button-hero-secondary`); a page with a tool keeps the written request as a quiet text link beside
 * them, which a phone leaves out of the first screen (globals.css, «One action language»).
 */
export function HeroCallButton({ phoneOnly = false }: Readonly<{ phoneOnly?: boolean }>) {
  return (
    <a className={`button button-primary hero-call-primary hero-call-lead${phoneOnly ? ' hero-call-phone-only' : ''}`} href={companyContactLinks.phone} aria-label={`Зателефонувати, ${company.phone.display}`}>
      <Phone aria-hidden="true" />
      {/* The space keeps label and number two words of the visible text, as the name has them (axe
          label-content-name-mismatch, WCAG 2.5.3, 22.11; so on every call button); the grid lays out no whitespace */}
      <span><small>Зателефонувати</small>{' '}<strong>{company.phone.display}</strong></span>
    </a>
  );
}

/** The pre-Phase-2 quiet call beside a hero's copper tool: only /planner-preview's hero (legacyCallLink, D-04) */
export function HeroCallLink() {
  return (
    <a className="hero-call" href={companyContactLinks.phone} aria-label={`Зателефонувати, ${company.phone.display}`}>
      <Phone aria-hidden="true" />
      <span><small>Зателефонувати</small>{' '}<strong>{company.phone.display}</strong></span>
    </a>
  );
}

export function SiteFooter() {
  return (
    <footer>
      <SectionDivider variant="accent" />
      <div className="shell footer-grid">
        {/* Who we are: the logo over the company's approved one-sentence description (the site's meta description,
            company.ts — no new facts). Desktop and phones show it; tablets keep the logo alone (PDO-46, owner 21.10). */}
        <div className="footer-brand">
          <a className="brand-link" href={siteRoutes.home}>
            <Brand idPrefix="footer" />
          </a>
          <p className="footer-about">{company.description}</p>
        </div>
        {/* Two peer link groups, both labelled, so the footer reads as a small site map rather
            than one titled block sitting next to an untitled one. */}
        <nav className="footer-nav" aria-label="Навігація в нижній частині сайту">
          <p className="footer-group-title">Навігація</p>
          {primaryNavigation.map((item) => <a href={item.href} key={item.href}>{item.label}</a>)}
        </nav>
        {/* Direct routes to the five commercial pages. Deliberately plain navigation with the
            direction's own name as the anchor — the same label the cards and the /napryamky
            route list already use — not an SEO keyword list. */}
        <nav className="footer-directions" aria-label="Напрямки робіт">
          <p className="footer-group-title">Напрямки</p>
          {directionLinks.map((direction) => (
            <a href={direction.href} key={direction.id}>{direction.title}</a>
          ))}
        </nav>
        <div className="footer-contact-stack">
          <p className="footer-geo">{company.geographyShort}</p>
          <a className="footer-phone" href={companyContactLinks.phone}>
            <Phone aria-hidden="true" />
            <span>{company.phone.display}</span>
          </a>
          <a className="footer-email" href={companyContactLinks.email}>
            <Mail aria-hidden="true" />
            <span>{company.email}</span>
          </a>
          <MessengerLinks className="footer-messengers" />
        </div>
        <FooterSignature />
        {/* The legal level on a line of its own under the rest, apart from the ways to reach us (PDO-46) */}
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} {company.name}</span>
          <div className="footer-legal">
            <a href={siteRoutes.privacy}>Політика конфіденційності</a>
            <CookieSettingsButton />
            {/* The footer scene's stop (WCAG 2.2.2, owner 09.11): hidden until FooterSignatureLife has a scene running here */}
            <button className="footer-legal-link" type="button" data-footer-motion="" hidden>
              Зупинити рух
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function Breadcrumbs({ items }: Readonly<{ items: Array<{ label: string; href: string }> }>) {
  const baseUrl = company.siteUrl;
  const data = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.label,
      item: new URL(item.href, baseUrl).toString(),
    })),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />
      <nav className="breadcrumb" aria-label="Навігаційний шлях">
        {items.map((item, index) => (
          <span key={item.href}>
            {index > 0 && <i aria-hidden="true">/</i>}
            {index === items.length - 1 ? <b>{item.label}</b> : <a href={item.href}>{item.label}</a>}
          </span>
        ))}
      </nav>
    </>
  );
}
