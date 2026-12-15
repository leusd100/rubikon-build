import { useState, type ReactNode } from 'react';
import { CONTROL_GROUP_TITLES, type ControlGroupId } from '../../../lib/configurator/controlGroups';
import { NBSP } from '../../../lib/configurator/deriveSummary';
import type { HangarDomainModel } from '../../../lib/configurator/domainModel';
import type { ConfiguratorState } from '../../../lib/configurator/types';
import { keepHeadingWords } from '../../../lib/typography';

export type ControlProps = Readonly<{
  state: ConfiguratorState;
  onChange: (next: ConfiguratorState) => void;
}>;

export type ModelControlProps = ControlProps & Readonly<{ domain: HangarDomainModel }>;
export type ScopeLinkedProps = ModelControlProps & Readonly<{ openScope: () => void }>;

// The ids the groups have always had: page sections and tests point at them
const GROUP_HEADING_IDS: Record<ControlGroupId, string> = {
  need: 'hc-object-heading',
  space: 'hc-space-heading',
  project: 'hc-project-heading',
  dimensions: 'hc-dimensions-heading',
  envelope: 'hc-envelope-heading',
  cladding: 'hc-cladding-heading',
  foundation: 'hc-foundation-heading',
  scope: 'hc-scope-heading',
  openings: 'hc-gates-heading',
};

export function ControlGroup({ id, children }: Readonly<{ id: ControlGroupId; children: ReactNode }>) {
  const headingId = GROUP_HEADING_IDS[id];
  // Not a named region (10.10, audit F133): each group was a landmark of its own, and a screen reader heard «Задача»
  // as the tab, the region and the heading in a row. The heading still opens the group.
  return (
    <section className="hc-control-group" data-group={id}>
      <h3 id={headingId}>{keepHeadingWords(CONTROL_GROUP_TITLES[id])}</h3>
      <div className="hc-group-panel" id={`hc-${id}-panel`}>
        {children}
      </div>
    </section>
  );
}

/** «Обсязі робіт» in a step's hint is the way there (10.10, audit F32): the hints sent the visitor to a section with no
 *  link to it. Without JS every step is open and the anchor jumps to it; with JS it opens the step, as a tab does. */
export function ScopeLink({ onOpen }: Readonly<{ onOpen: () => void }>) {
  return (
    <a
      className="hc-note-link"
      href="#hc-step-check"
      onClick={(event) => {
        event.preventDefault();
        onOpen();
      }}
    >
      «Обсязі робіт»
    </a>
  );
}

/** In a narrow tile «Ще не знаю» breaks as «Ще / не знаю», not «Ще не / знаю» (10.10, audit F103: at 375 px) */
export const NOT_YET = `Ще не${NBSP}знаю`;

/** A tile's words on two lines: the answer, and what it brings under it — «Утеплений» / «сендвіч-панелі». One name for a
 *  screen reader, «Утеплений — сендвіч-панелі», the dash said only to it (10.10, round 5) */
export type TileWords = { word: string; detail?: string; apart?: boolean };

export function TileLabel({ word, detail, apart = false }: Readonly<TileWords>) {
  // «Ще не знаю» has nothing under it and is not yet an answer: its words stay as quiet as the chips' (audit F110)
  if (!detail) return <span>{word}</span>;
  return (
    <span>
      <strong className="hc-tile-word">{word}</strong>
      <small className="hc-tile-detail" data-apart={apart ? '' : undefined}><i className="hc-visually-hidden"> — </i>{detail}</small>
    </span>
  );
}

// Reveal a restored or newly edited value once. Manual toggles persist, and resetting a value keeps focus inside.
export function ControlDetails({ reveal, className, children }: Readonly<{
  reveal: boolean;
  className: string;
  children: ReactNode;
}>) {
  const [open, setOpen] = useState(reveal);
  const [wasRevealed, setWasRevealed] = useState(reveal);
  if (reveal !== wasRevealed) {
    setWasRevealed(reveal);
    if (reveal) setOpen(true);
  }

  return (
    <details className={className} open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      {children}
    </details>
  );
}
