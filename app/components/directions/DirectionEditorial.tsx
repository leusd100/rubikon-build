import type { DirectionPageConfig } from '../../types/directionPage';
import ResponsiveImage from '../ResponsiveImage';
import { DrawingSheet, type SheetCell } from '../DrawingSheet';
import { NodeDrawing } from './NodeDrawing';
import { DirectionNode } from './DirectionNode';
import { keepHeadingWords, keepShortWords } from '../../lib/typography';
import { classNames } from '../../lib/classNames';

const mediaFirstEditorialDirections = new Set<DirectionPageConfig['id']>([
  'zernoskhovyshcha',
  'betonni-roboty',
]);

/** The theme and, for a concept image, «Ілюстрація» — the page itself already is the direction */
function editorialCells(editorial: DirectionPageConfig['editorial']): SheetCell[] {
  const cells: SheetCell[] = [{ tone: 'main', label: 'Тема', value: editorial.eyebrow }];
  if (editorial.image.startsWith('/media/concepts/')) cells.push({ label: 'Зображення', value: 'Ілюстрація' });
  return cells;
}

export function DirectionEditorial({
  directionId,
  editorial,
  className,
}: Readonly<{
  directionId: DirectionPageConfig['id'];
  editorial: DirectionPageConfig['editorial'];
  className?: string;
}>) {
  const layout = mediaFirstEditorialDirections.has(directionId) ? 'media-first' : 'copy-first';

  // «Вузол напряму»: the same block as a three-step tour of one node, where the page gives one
  if (editorial.node) {
    return (
      <DirectionNode
        eyebrow={editorial.eyebrow}
        title={editorial.title}
        titleId={`${directionId}-node-title`}
        text={editorial.text}
        node={editorial.node}
        layout={layout}
        className={className}
      >
        {editorial.node.drawing
          ? <NodeDrawing kind={editorial.node.drawing} label={`Схема: ${editorial.node.overviewCaption}`} />
          : <ResponsiveImage src={editorial.image} alt={editorial.imageAlt} sizes="(max-width: 760px) calc(100vw - 32px), 50vw" />}
      </DirectionNode>
    );
  }

  return (
    <section className={classNames('page-section direction-editorial-section', className)}>
      <div className="shell direction-editorial-grid" data-layout={layout}>
        <div className="direction-editorial-copy">
          <p className="eyebrow"><span /> {editorial.eyebrow}</p>
          <h2>{keepHeadingWords(editorial.title)}</h2>
          <p>{keepShortWords(editorial.text)}</p>
          {editorial.points && (
            <ol className="direction-editorial-points">
              {editorial.points.map(([number, title, text]) => (
                <li key={number}><span>{number}</span><h3>{keepHeadingWords(title)}</h3><p>{text}</p></li>
              ))}
            </ol>
          )}
        </div>
        {/* The site's «Креслення» sheet: its title block names the theme and says «Ілюстрація» for the concept images
            (the label once sat on the picture) */}
        <DrawingSheet className="direction-editorial-media" cells={editorialCells(editorial)}>
          <ResponsiveImage
            src={editorial.image}
            alt={editorial.imageAlt}
            sizes="(max-width: 760px) calc(100vw - 32px), 64vw"
          />
        </DrawingSheet>
      </div>
    </section>
  );
}
