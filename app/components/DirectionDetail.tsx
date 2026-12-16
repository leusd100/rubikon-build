import type { CSSProperties, ReactNode } from 'react';
import type { DirectionPageConfig } from '../types/directionPage';
import { DirectionHero } from './directions/DirectionHero';
import { DirectionEntry } from './directions/DirectionEntry';
import { DirectionOverview } from './directions/DirectionOverview';
import { DirectionEditorial } from './directions/DirectionEditorial';
import { DirectionProcess } from './directions/DirectionProcess';
import { DirectionCostSection } from './directions/DirectionCostSection';
import { DirectionFaq } from './directions/DirectionFaq';
import { RelatedDirections } from './directions/RelatedDirections';
import { ProcessMotion } from './process/ProcessMotion';
import { ConversationSection } from './ConversationSection';
import { getDirection } from '../lib/directions';
import { DIRECTION_JOURNEY } from '../data/conversation';
import { classNames } from '../lib/classNames';
import './directions/direction-template.css';
import './directions/process-split.css';
import './faq.css';

// The grain page composes its own section order. The process page shares the FAQ.
export { DirectionCostSection, DirectionEditorial, DirectionFaq, DirectionProcess };
export type { DirectionFaqItem, DirectionItem, DirectionStep } from '../types/directionPage';

export function DirectionPage({
  config,
  signatureExperience,
  editorialArchitecture,
}: Readonly<{
  config: DirectionPageConfig;
  signatureExperience?: ReactNode;
  editorialArchitecture?: ReactNode;
}>) {
  const direction = getDirection(config.id);
  // /angary (owner, 03.10) and metal, concrete, roofing (OD-PX-17 A, 25.10): the related directions come after the form
  const relatedClosesPage = config.related?.placement === 'after-inquiry';
  const related = <RelatedDirections id={config.id} {...config.related} closing={relatedClosesPage} />;

  return (
    // data-field: the sheet's margin decor (components/sheet-field.css), with the direction's name as its inscription
    // (/angary shows the decor without the inscription: its first block is the configurator's full-width stage)
    <main className={classNames('inner-page direction-page', config.pageClassName)} id="main-content" data-field="" style={{ '--field-name': `"RUBIKON BUILD · ${config.hero.breadcrumbLabel}"` } as CSSProperties}>
      {/* Arms the page's [data-motion] blocks once each is in view; with reduced motion everything shows at once */}
      <ProcessMotion root=".direction-page" />
      <DirectionHero direction={direction} hero={config.hero} hasEntry={Boolean(config.entry)} />

      {signatureExperience}

      {editorialArchitecture ?? (
        <>
          {config.entry && <DirectionEntry entry={config.entry} />}
          {config.overview && <DirectionOverview direction={direction} overview={config.overview} />}
          <DirectionEditorial directionId={config.id} editorial={config.editorial} />
          <DirectionProcess {...config.process} />
          {config.cost && <DirectionCostSection {...config.cost} directionId={config.id} />}
        </>
      )}
      {config.faq && <DirectionFaq {...config.faq} />}
      {!relatedClosesPage && related}
      <ConversationSection
        kicker={config.cta.eyebrow}
        title={config.cta.title}
        lead={config.cta.lead}
        defaultDirection={direction.formLabel}
        journey={DIRECTION_JOURNEY[config.id]}
        showJourney={!config.hideJourney}
      />
      {relatedClosesPage && related}
    </main>
  );
}
