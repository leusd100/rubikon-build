import type { CSSProperties } from 'react';
import { BUILD_STEPS } from './assembly';
import { dataFlag } from './layers';
import { TOUR } from './useTour';

export function AssemblyStamp({ buildRun }: Readonly<{ buildRun: number }>) {
  return (
    <span className="hv2-contour-corner" aria-hidden="true">
      <span className="hv2-contour-stamp">
        <small>
          Схема
          {/* a phone keeps the first word only */}
          <span className="hv2-contour-stamp-more"> · без розмірів</span>
        </small>
        <span className="hv2-contour-stamp-text">каркас такого типу, як на цьому об’єкті</span>
      </span>
      {/* «Як це будується»: the step on now */}
      {buildRun > 0 && (
        <span className="hv2-contour-build-steps" key={buildRun}>
          {BUILD_STEPS.map((word, index) => (
            <span key={word} style={{ '--i': index } as CSSProperties}><i>{index + 1}</i>{word}</span>
          ))}
        </span>
      )}
    </span>
  );
}

export function TourProgress({ tourStep }: Readonly<{ tourStep: number | null }>) {
  const step = tourStep === null ? null : TOUR[tourStep];
  return (
    <output className="hv2-contour-tour" data-on={dataFlag(tourStep !== null)}>
      {step && tourStep !== null && (
        <>
          <i>{tourStep + 1}/{TOUR.length}</i>
          {step.name}
          <span className="hv2-contour-tour-bar" key={tourStep} style={{ '--hold': `${step.hold}ms` } as CSSProperties} aria-hidden="true" />
        </>
      )}
    </output>
  );
}
