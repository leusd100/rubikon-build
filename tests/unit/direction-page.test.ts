import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DirectionCostSection, DirectionPage } from '../../app/components/DirectionDetail';
import { grainPage } from '../../app/data/grainPage';
import { getDirection, getDirectionPage } from '../../app/lib/directions';
import { faqAnswerText } from '../../app/lib/deliveryModelPresentation';
import { absoluteUrl, siteUrl } from '../../app/lib/seo';

const pages = [
  ['metal', getDirectionPage('metalokonstruktsii'), '#direction-content', 'after'],
  ['concrete', getDirectionPage('betonni-roboty'), '#direction-content', 'after'],
  ['roofing', getDirectionPage('pokrivelni-roboty'), '#direction-entry-title', 'after'],
  ['hangars', getDirectionPage('angary'), '#configurator', 'after'],
  ['grain complex', grainPage.complexDirection, '#kompleks', 'before'],
  ['planner preview', grainPage.direction, null, 'before'],
] as const;

describe('direction page composition', () => {
  it.each(pages)('%s keeps its phone target, related links and service metadata', (_, config, target, placement) => {
    const direction = getDirection(config.id);
    const html = renderToStaticMarkup(createElement(DirectionPage, { config }));
    expect(html).toContain('<link rel="expect" href="#direction-hero-copy-end" blocking="render"/>');
    expect(html).toContain('id="direction-hero-copy-end"');
    if (target) expect(html).toContain(`class="phone-hero-scroll" href="${target}"`);
    else expect(html).not.toContain('phone-hero-scroll');

    const related = html.indexOf('related-directions-section');
    const inquiry = html.indexOf('id="inquiry"');
    expect(related).toBeGreaterThan(0);
    expect(inquiry).toBeGreaterThan(0);
    expect(related < inquiry).toBe(placement === 'before');

    const schemas = Array.from(html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g), ([, json]) => JSON.parse(json));
    const faq = schemas.filter((schema) => schema['@type'] === 'FAQPage');
    expect(faq).toHaveLength(1);
    expect(faq[0].mainEntity).toEqual(config.faq?.items.map(([name, answer]) => ({
      '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text: faqAnswerText(answer) },
    })));
    expect(schemas.filter((schema) => schema['@type'] === 'Service')).toEqual([
      expect.objectContaining({
        name: direction.serviceTitle,
        description: config.hero.intro,
        url: absoluteUrl(direction.href),
        image: absoluteUrl(direction.heroImage.fallbackSrc),
        provider: { '@id': `${siteUrl}/#organization` },
      }),
    ]);
  });
});

describe('direction cost section', () => {
  const base = { directionId: 'betonni-roboty', title: 'Кошторис', text: 'Опис' } as const;

  it('shows the estimate link and matching glyphs for the compact list', () => {
    const compact = renderToStaticMarkup(createElement(DirectionCostSection, {
      ...base, factors: ['A', 'B', 'C', 'D'],
    }));
    expect(compact).toContain('cost-list-compact has-glyphs');
    expect(compact).toContain('--cost-count:4');
    expect(compact).toContain('href="/yak-pratsyuiemo#koshtorys"');
  });

  it('keeps numbered descriptions and omits unrelated glyphs for the full list', () => {
    const full = renderToStaticMarkup(createElement(DirectionCostSection, {
      ...base, items: [['01', 'Розміри', 'Площа підлоги']],
    }));
    expect(full).toContain('<span>01</span><h3>Розміри</h3><p>Площа підлоги</p>');
    expect(full).not.toMatch(/cost-list-compact|has-glyphs|--cost-count|cost-more/);
  });
});
