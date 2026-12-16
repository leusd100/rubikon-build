import type { CSSProperties } from 'react';
import type { DirectionPageConfig } from '../../types/directionPage';
import { keepHeadingWords } from '../../lib/typography';
import { company, companyContactLinks } from '../../data/company';
import { faqAnswerText } from '../../lib/deliveryModelPresentation';
import { Arrow } from '../Arrow';

export function DirectionFaq({
  title,
  items: sourceItems,
  collapsible = false,
}: Readonly<NonNullable<DirectionPageConfig['faq']>>) {
  // Model-owned answers become text here, on the server, before the list and its FAQPage data use them.
  const items = sourceItems.map(([question, answer]) => [question, faqAnswerText(answer)] as const);
  const faqData = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(([question, answer]) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  };

  return (
    <section className="page-section faq-section">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqData) }} />
      <div className="shell faq-grid">
        <div className="faq-heading">
          <p className="eyebrow"><span /> Питання</p>
          <h2>{keepHeadingWords(title)}</h2>
          {/* The column under the title was empty: the next step for a question the list does not answer */}
          {collapsible && <FaqAsk place="side" />}
        </div>
        <div className="faq-list" data-motion={collapsible ? '' : undefined}>
          {items.map(([question, answer], index) => collapsible ? (
            <details key={question} style={{ '--i': index } as CSSProperties}>
              <summary>
                <span className="faq-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <h3>{keepHeadingWords(question)}</h3>
                <span className="faq-toggle" aria-hidden="true" />
              </summary>
              <p>{answer}</p>
            </details>
          ) : (
            <article key={question}><h3>{keepHeadingWords(question)}</h3><p>{answer}</p></article>
          ))}
        </div>
        {collapsible && <FaqAsk place="end" />}
      </div>
    </section>
  );
}

/** «Не знайшли свого питання?»: under the title beside the list (768 px and wider), after the list on a phone (PDO-14 A,
    owner 22.10) — a question the list does not answer only makes sense once the list is read. Two copies, one shown per
    width (faq.css): the hidden one is display: none, out of the tab order and the accessibility tree, so a phone tabs
    through the questions before the call; moving one copy with `order` would have left it first in the tab order, and
    the grid could not keep the title column sticky (/angary, the grain store) with the block in a row of its own. */
function FaqAsk({ place }: Readonly<{ place: 'side' | 'end' }>) {
  return (
    <div className={`faq-ask faq-ask-${place}`}>
      <p>Не знайшли свого питання? Зателефонуйте або залиште запит — розберемо вашу задачу.</p>
      <div>
        <a className="faq-ask-call" href={companyContactLinks.phone}>{company.phone.display}</a>
        <a className="link-arrow faq-ask-write" href="#inquiry" data-open-inquiry="">Залишити запит <Arrow to="down" /></a>
      </div>
    </div>
  );
}
