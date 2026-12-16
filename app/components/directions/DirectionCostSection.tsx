import type { CSSProperties } from 'react';
import type { DirectionPageConfig } from '../../types/directionPage';
import { keepHeadingWords } from '../../lib/typography';
import { SectionHeader } from '../SiteChrome';
import { COST_GLYPHS, CostGlyph } from './CostGlyph';
import { Arrow } from '../Arrow';
import { classNames } from '../../lib/classNames';

export function DirectionCostSection({
  title,
  text,
  items,
  factors,
  directionId,
}: Readonly<NonNullable<DirectionPageConfig['cost']> & { directionId: DirectionPageConfig['id'] }>) {
  // a direction's glyphs belong to its own list of factors: another list (the grain page's flag-off rollback) draws none
  const count = (factors ?? items).length;
  const glyphs = COST_GLYPHS[directionId]?.length === count ? COST_GLYPHS[directionId] : undefined;
  const compact = Boolean(factors);
  return (
    <section className={classNames('page-section cost-section', compact && 'cost-section-compact')}>
      <div className="shell">
        <SectionHeader className="page-heading" eyebrow="Формування кошторису" title={title} supporting={text} />
        <div
          className={classNames('cost-list', compact && 'cost-list-compact', glyphs && 'has-glyphs')}
          data-motion
          style={compact ? { '--cost-count': count } as CSSProperties : undefined}
        >
          {factors ? factors.map((factor, index) => (
            <article key={factor} style={{ '--i': index } as CSSProperties}>
              {glyphs?.[index] && <CostGlyph kind={glyphs[index]} />}
              <h3>{keepHeadingWords(factor)}</h3>
            </article>
          )) : items.map(([number, itemTitle, itemText], index) => (
            <article key={number} style={{ '--i': index } as CSSProperties}>
              <span>{number}</span>
              {glyphs?.[index] && <CostGlyph kind={glyphs[index]} />}
              <h3>{keepHeadingWords(itemTitle)}</h3>
              <p>{itemText}</p>
            </article>
          ))}
        </div>
        {compact && (
          <a className="link-arrow cost-more" href="/yak-pratsyuiemo#koshtorys">
            Як формуємо кошторис і графік <Arrow to="right" />
          </a>
        )}
      </div>
    </section>
  );
}
