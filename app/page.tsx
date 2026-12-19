import type { CSSProperties } from 'react';
import { DirectionImageCards } from './components/DirectionCards';
import { DirectionsSheetIndex, DirectionsSheets } from './components/home-v2/DirectionsSheets';
import { SectionHeader } from './components/SiteChrome';
import { ConversationSection } from './components/ConversationSection';
import { EngineeringSignature } from './components/home-v2/EngineeringSignature';
import { HomeV2Hero } from './components/home-v2/HomeV2Hero';
import { ProcessMotion } from './components/process/ProcessMotion';
import { undecidedDirection } from './data/directionLinks';
import { homeProofCase } from './data/homeProof';
import { company } from './data/company';
// HOME v2 «Engineering Signature» (owner-approved 2026-09-29, from design/home-v2-engineering-signature). Every rule
// is scoped to main[data-home="v2"]; the previous HOME blocks (HomeSections, TeamSection) are no longer rendered here.
// The closing conversation block is the site-wide ConversationSection.
import './home-v2.css';

// HOME v2 reads in four zones: образ → напрямки → інженерне пояснення + реальний доказ → розмова.
// Illustrations explain, the one real photo proves; the two are labelled differently and never compete.
export default function Home() {
  return (
    <main id="main-content" data-home="v2" data-field="" style={{ '--field-name': '"RUBIKON BUILD · Промислове будівництво"' } as CSSProperties}>
      {/* HOME's one motion controller: it reveals each [data-motion] block once, as it comes into view (today the
          drawing sheet of the engineering block). New blocks key their before-states to main[data-motion-ready]
          instead of mounting a controller of their own. */}
      <ProcessMotion root='main[data-home="v2"]' />
      <HomeV2Hero />

      {/* The direction images are concept illustrations of the service directions, not project evidence — each card
          keeps its «Ілюстрація» tag and the intro says so in words. On a phone (≤ 760 px; owner 21.10, B «Один аркуш +
          індекс») the five directions are one scheme sheet over an index of their names instead of the image cards, so
          the intro's sentence about the images is not shown there (.hv2-image-note; its words stay in the page). */}
      <section className="directions section hv2-directions" id="directions">
        <div className="shell">
          <SectionHeader
            eyebrow="Напрямки робіт"
            title="П’ять напрямів для бізнесу й агросектору"
            supporting={<>Оберіть напрям, найближчий до вашої задачі.<span className="hv2-image-note"> Зображення на картках — ілюстрації, а не фото виконаних об’єктів.</span></>}
            inverse
            aside={<DirectionsSheets />}
          />
          <DirectionsSheetIndex />
          <DirectionImageCards />
          {/* Where we work, said once after the directions (owner, 02.10: it sat oddly in the hero) */}
          <p className="bond-line hv2-geo-bond"><span>{company.geographyShort}</span></p>
        </div>
      </section>

      <EngineeringSignature proof={homeProofCase} />

      <ConversationSection title="Розкажіть коротко про завдання" defaultDirection={undecidedDirection} />
    </main>
  );
}
