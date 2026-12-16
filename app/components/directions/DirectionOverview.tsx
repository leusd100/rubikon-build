import type { CSSProperties } from 'react';
import type { Direction } from '../../data/directions';
import type { DirectionItem, DirectionPageConfig } from '../../types/directionPage';
import { SectionHeader } from '../SiteChrome';
import { DirectionSectionDrawing, hasSectionDrawing } from './DirectionSectionDrawing';
import { keepHeadingWords, keepShortWords } from '../../lib/typography';

function DirectionItemCards({
  className,
  items,
  motion = false,
}: Readonly<{
  className: string;
  items: readonly DirectionItem[];
  /** Rises in one by one when the page's motion controller sees it (direction-template.css) */
  motion?: boolean;
}>) {
  return (
    <div className={className} data-motion={motion ? '' : undefined}>
      {items.map(([number, title, text, Icon], index) => (
        <article key={number} style={{ '--i': index } as CSSProperties}>
          <span>{number}</span>
          {Icon && <Icon className="card-icon" aria-hidden="true" />}
          <h3>{keepHeadingWords(title)}</h3>
          <p>{text}</p>
        </article>
      ))}
    </div>
  );
}

export function DirectionOverview({ direction, overview }: Readonly<{
  direction: Direction;
  overview: NonNullable<DirectionPageConfig['overview']>;
}>) {
  return (
    <section className="page-section direction-overview-section phone-hero-target" id="direction-content">
      {overview.layout === 'use-cases' ? (
        <>
          <SectionHeader
            className="shell page-heading"
            eyebrow={overview.eyebrow}
            title={overview.title}
            supporting={overview.text || ''}
          />
          <DirectionItemCards className="shell use-case-grid" items={overview.items} />
        </>
      ) : (
        <div className="shell page-two-col align-start">
          <div className="sticky-heading">
            <p className="eyebrow"><span /> {overview.eyebrow}</p>
            <h2>{keepHeadingWords(overview.title)}</h2>
            {overview.text && <p className="lead-copy">{keepShortWords(overview.text)}</p>}
            {/* The direction's drawing fragment fills the column under the heading (it replaced the ghost word) */}
            {hasSectionDrawing(direction.id) && <DirectionSectionDrawing id={direction.id} number={direction.number} />}
          </div>
          <DirectionItemCards className="feature-list" items={overview.items} motion />
        </div>
      )}
    </section>
  );
}
