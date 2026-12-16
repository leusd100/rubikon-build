import type { CSSProperties } from 'react';
import type { DirectionPageConfig } from '../../types/directionPage';
import { keepHeadingWords } from '../../lib/typography';
import { SectionHeader } from '../SiteChrome';
import { ProcessDrawing } from './ProcessDrawing';
import { Arrow } from '../Arrow';
import { classNames } from '../../lib/classNames';

export function DirectionProcess({
  eyebrow = 'Послідовність',
  title,
  text,
  steps,
  split,
  link,
  className,
}: Readonly<DirectionPageConfig['process'] & { className?: string }>) {
  const sides = split?.length === steps.length ? split : undefined;
  return (
    <section className={classNames('page-section page-section-dark', className)}>
      <div className="shell">
        <SectionHeader className="page-heading" eyebrow={eyebrow} title={title} supporting={text} inverse />
        {sides ? (
          <>
            {/* «Ви · Ми» (owner, 06.10): over the rail what you do, under it what we do (the step's own text), on the
                rail what you get after the step, drawn small; the rail is their ground. In view the drawings plot in
                one by one and a copper light runs the rail once (direction-template.css). */}
            <p className="process-key" aria-hidden="true"><span>Ви</span><span>RUBIKON</span></p>
            <ol className="process-split" data-motion>
              {steps.map(([stepNumber, stepTitle, stepText], index) => (
                <li key={stepNumber} style={{ '--i': index } as CSSProperties}>
                  <h3><b>{stepNumber}</b>{' '}{keepHeadingWords(stepTitle)}</h3>
                  <p className="ps-you"><small>Ви</small>{sides[index].you}</p>
                  <div className="ps-node">
                    <ProcessDrawing kind={sides[index].drawing} />
                    {index === 0 && <span className="ps-spark" aria-hidden="true" />}
                  </div>
                  <p className="ps-result"><span className="sr-only">Результат: </span>{sides[index].result}</p>
                  <p className="ps-we"><small>Ми</small>{stepText}</p>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <ol className="detail-steps" data-motion>
            {/* A sequence on one rail (globals.css .detail-steps); in view, the rail draws from node to node */}
            {steps.map(([stepNumber, stepTitle, stepText], index) => (
              <li key={stepNumber} style={{ '--i': index } as CSSProperties}><span>{stepNumber}</span><h3>{keepHeadingWords(stepTitle)}</h3><p>{stepText}</p></li>
            ))}
          </ol>
        )}
        {link && (
          <a className="link-arrow section-link direction-process-link" href={link.href}>
            {link.label} <Arrow to="up-right" />
          </a>
        )}
      </div>
    </section>
  );
}
