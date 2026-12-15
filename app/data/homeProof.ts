import { serhiiGenitive, serhiiName } from './people';

/**
 * One documented object on HOME. The owner confirmed that the frame, panels and roof are Serhii's
 * prior experience, before RUBIKON BUILD. It must never be presented as a RUBIKON BUILD project or
 * attributed to the current team. 04.10: the owner re-exported the same retouch at 4416 px; the site's files are made
 * from it on the contour's frame (app/data/homeProofContour.ts). HOME v2: the frame is the owner-supplied cleaned version of
 * DSCF7654 (same hangar, gable end): loose items in front were retouched out, so the page says «Фото з ретушшю
 * переднього плану». Compared with the original on 2026-09-29: façade, roof, gates, side body unchanged; the plinth
 * behind the removed boards is filled in; the whole frame was re-rendered at 1536 px. Cropped, no metadata.
 *
 * Never fill it with a concept, stock or generated image, with a frame that has no attribution, or with a
 * scope nobody has confirmed. `publicationApproved` is a literal `true` so a draft cannot type-check;
 * tests/unit/home-proof.test.ts rejects the other shortcuts (concept/stock paths, empty scope or caption).
 */
export type HomeProofCase = {
  /** Internal register id of the evidence record. Never rendered. */
  caseId: string;
  /** Set only after the E/P/L review and the owner's per-frame decision. */
  publicationApproved: true;
  provenance: 'rubikon' | 'serhii-prior';
  photo: { src: string; alt: string; width: number; height: number };
  /** One factual sentence: what the frame shows. */
  caption: string;
  /** Whose experience this is — text supplied only after the subject (before / during the FOP) is verified. */
  attribution: string;
  /** Confirmed work by the provenance subject. Other work is optional and never implied. */
  scope: { subject: readonly string[]; others?: readonly string[] };
  /** Optional anonymised place or period. */
  context?: string;
  /** Owner-approved site-wide scope. The photo and its three visible elements cover one hangar. */
  workRecord?: Readonly<{
    publicationApproved: true;
    title: string;
    responsibility: string;
    outcome: string;
  }>;
};

export function publishedWorkRecord(proof: HomeProofCase | null) {
  const record = proof?.workRecord;
  if (proof?.provenance !== 'serhii-prior' || !record?.publicationApproved) return null;
  return [record.title, record.responsibility, record.outcome].every((field) => field.trim()) ? record : null;
}

export const homeProofCase: HomeProofCase | null = {
  caseId: 'SERHII-PRIOR-HANGAR-01',
  publicationApproved: true,
  provenance: 'serhii-prior',
  photo: {
    src: '/photos/serhii-prior-hangar-retouched.jpeg',
    alt: `Збудований ангар із попереднього досвіду ${serhiiGenitive}: торцевий фасад із двома секційними воротами та довгий бічний корпус; передній план ретушовано`,
    width: 1536,
    height: 788,
  },
  caption: 'Один з ангарів для виробництва добрив',
  attribution: `${serhiiName} працював над цим об’єктом до створення RUBIKON BUILD.`,
  workRecord: {
    publicationApproved: true,
    title: 'Ангари для виробництва добрив',
    responsibility: `${serhiiName} відповідав за виготовлення й монтаж усіх металоконструкцій ангарів, заливання підлоги, обшивку стін і влаштування покрівлі.`,
    outcome: 'Замовник прийняв роботи. Співпраця на цьому ж майданчику тривала ще рік.',
  },
  scope: { subject: ['Каркас', 'Стінові панелі', 'Покрівля'] },
};
