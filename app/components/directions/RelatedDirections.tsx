import type { DirectionPageConfig } from '../../types/directionPage';
import { keepHeadingWords } from '../../lib/typography';
import { relatedDirections } from '../../data/relatedDirections';
import { getDirection } from '../../lib/directions';
import { Arrow } from '../Arrow';
import { classNames } from '../../lib/classNames';

export function RelatedDirections({
  id,
  compact = false,
  items,
  eyebrow = 'Суміжні роботи',
  title = 'Пов’язані напрямки',
  text,
  closing,
}: Readonly<{
  id: DirectionPageConfig['id'];
  closing: boolean;
} & DirectionPageConfig['related']>) {
  const related = items ?? relatedDirections[id];

  if (!related.length) return null;

  return (
    <section className={classNames('page-section related-directions-section', compact ? 'is-compact' : undefined, closing ? 'is-closing' : undefined)}>
      <div className="shell">
        <p className="eyebrow"><span /> {eyebrow}</p>
        <h2 className="related-directions-title">{keepHeadingWords(title)}</h2>
        {text && <p className="related-directions-text">{text}</p>}
        {/* data-count drives the exactly-3-item grid variant in globals.css (.related-grid[data-count="3"])
            Other counts keep the default flex layout. */}
        <nav className="related-grid" data-count={related.length} aria-label="Пов’язані напрямки робіт">
          {related.map(({ id: relatedId, relation }) => {
            const direction = getDirection(relatedId);

            return (
              <a className="related-card" href={direction.href} key={relatedId}>
                <h3>{keepHeadingWords(direction.title)}</h3>
                <Arrow to="up-right" />
                <p>{relation}</p>
              </a>
            );
          })}
        </nav>
      </div>
    </section>
  );
}
