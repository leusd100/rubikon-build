import type { CSSProperties, ReactNode } from 'react';
import type { DirectionPageConfig } from '../../types/directionPage';
import { SectionHeader } from '../SiteChrome';
import { PrefillInquiryLink } from './PrefillInquiryLink';
import { keepHeadingWords } from '../../lib/typography';
import { Arrow } from '../Arrow';

// Roofing and grain storage share the same situations and inquiry flow. Only grain cards add drawings.
export function DirectionEntry({ entry, grainDrawing }: Readonly<{
  entry: NonNullable<DirectionPageConfig['entry']>;
  grainDrawing?: (index: number) => ReactNode;
}>) {
  return (
    <section className={grainDrawing ? 'page-section direction-entry gs' : 'page-section direction-entry'} aria-labelledby="direction-entry-title">
      <div className="shell">
        <SectionHeader className="page-heading" eyebrow={entry.eyebrow} title={entry.title} supporting={entry.text} titleId="direction-entry-title" />
        <ol className={grainDrawing ? 'direction-entry-list gs-list' : 'direction-entry-list'} data-motion>
          {entry.items.map((item, index) => (
            <li key={item.situation} className={grainDrawing ? 'gs-card' : undefined} style={{ '--i': index } as CSSProperties}>
              <div className="direction-entry-copy">
                {grainDrawing?.(index)}
                <h3>{keepHeadingWords(item.situation)}</h3>
                <p>{item.text}</p>
              </div>
              <p className="direction-entry-start"><b>Почнемо з</b> {item.start}</p>
              <PrefillInquiryLink className="link-arrow direction-entry-link" text={`${item.situation}. `}>
                Обговорити <Arrow to="down" />
              </PrefillInquiryLink>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
