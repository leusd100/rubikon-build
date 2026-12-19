'use client';

import { warmFrameView } from './useFrameView';
import { Fragment, useMemo, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { CONTROL_STEPS, type ControlGroupId } from '../../lib/configurator/controlGroups';
import { deriveDomainModel } from '../../lib/configurator/domainModel';
import { Arrow } from '../Arrow';
import { ConfiguratorNextSteps } from './ConfiguratorNextSteps';
import type { ControlProps } from './controls/ControlGroup';
import { OpeningControls } from './controls/OpeningControls';
import { DimensionControls } from './controls/DimensionControls';
import { EnvelopeControls } from './controls/EnvelopeControls';
import { FoundationControls, ScopeControls } from './controls/ScopeControls';
import { NeedControls, ProjectControls, SpaceControls } from './controls/ObjectControls';
import './configurator-controls.css';

type Props = ControlProps & {
  /** The open step (CONTROL_STEPS), held by HangarConfigurator: the drawing follows it — the frame on «Каркас» */
  step: number;
  onStep: (step: number) => void;
  /** The foundation type is offered on the research screen only. On /angary the visitor does not choose it: the
   *  designer decides it from the site and the loads (owner, 03.10), so the brief stays «Визначити після розрахунку». */
  foundationChoice?: boolean;
  /** «Що далі» under the last step (10.10, owner): the Delivery Model's first steps after a request, by their titles —
   *  resolved on the server (app/angary/page.tsx), so the model does not ship to the browser */
  nextSteps?: readonly string[];
};

/** Brings the steps' tabs back into view after a step changed from below them: under the site header and under what
 *  stays over the steps — a phone's mini drawing (useMiniPreview in HangarConfigurator.tsx) or a portrait tablet's
 *  sticky sheet (09.10, audit F22). Under either the tabs are put right under it, from either side: after «Каркас» a
 *  shorter mini drawing left a 52–83 px gap above them, and a taller one covered them (09.10, audit F52). With nothing
 *  over them they are left alone when already in view. Twice, because arriving at the controls switches the drawing to
 *  its compact size a frame later, and the frame's step measures its taller mini drawing then. */
export function landOnSteps(tabs: HTMLElement) {
  const land = () => {
    const layout = tabs.closest<HTMLElement>('.hangar-configurator-embedded .hc-layout');
    const stage = layout?.querySelector<HTMLElement>('.hc-preview-surface');
    // Stuck, it is measured as it is; a phone's sheet not yet held, by the mini drawing it turns into as the tabs land
    let over = 0;
    if (stage && getComputedStyle(stage).position === 'sticky') over = stage.offsetHeight;
    else if (layout) over = Number.parseFloat(layout.style.getPropertyValue('--hc-mini-h')) || 0;
    const covered = (document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0) + over;
    const top = tabs.getBoundingClientRect().top;
    const away = over > 0 ? Math.abs(top - covered - 8) > 1 : top < covered || top > window.innerHeight * 0.5;
    if (away) window.scrollBy({ top: top - covered - 8, behavior: 'instant' });
  };
  land();
  window.requestAnimationFrame(() => window.requestAnimationFrame(land));
}

function StepTabs({
  step,
  answered,
  onSelect,
}: Readonly<{ step: number; answered: readonly boolean[]; onSelect: (index: number, focus?: boolean, land?: boolean) => void }>) {
  // Arrow keys move between the tabs (the tabs pattern): one stop in the tab order, the open step's tab
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = CONTROL_STEPS.length - 1;
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onSelect(Math.min(last, Math.max(0, next)), true);
  }
  return (
    <>
      <div className="hc-steps" role="tablist" aria-label="Кроки конфігурації">
        {CONTROL_STEPS.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`hc-step-${item.id}-tab`}
            className="hc-step-tab"
            onPointerEnter={item.id === 'frame' ? warmFrameView : undefined}
            onFocus={item.id === 'frame' ? warmFrameView : undefined}
            aria-selected={step === index}
            aria-controls={`hc-step-${item.id}`}
            tabIndex={step === index ? 0 : -1}
            // answered, not merely passed (07.10): a step skipped over looked done
            data-done={answered[index] && step !== index ? '' : undefined}
            // Under the phone's held mini drawing a tab lands the steps under it, as «Далі» does: «Каркас» has a taller
            // mini drawing, and its tabs went under it, a tap on «Обсяг» then hitting «Згорнути» (09.10, audit F52)
            onClick={(event) => onSelect(index, false, event.currentTarget.closest('[data-configuring]') !== null)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {/* The number is in the tab's name, «2 Габарити» (the two are grid items: the name parts them with a space),
                and an answered step says so (10.10, audit F130): a phone shows the number alone, so «Натисни 2» found no
                tab, and «answered» was the copper rim alone */}
            <span className="hc-step-number">{index + 1}</span>
            <span className="hc-step-title">{item.title}</span>
            {answered[index] && step !== index && <span className="hc-visually-hidden">, обрано</span>}
          </button>
        ))}
      </div>
      {/* A phone shows the tabs' numbers only: the step on show is named under them (07.10) */}
      <p className="hc-step-current" aria-hidden="true" key={step}>Крок {step + 1} з {CONTROL_STEPS.length} · {CONTROL_STEPS[step].title}</p>
    </>
  );
}

export function ConfiguratorControls({ state, onChange, step, onStep: setStep, foundationChoice = true, nextSteps }: Readonly<Props>) {
  const tabsRef = useRef<HTMLDivElement>(null);
  // The same resolved model the summary reads, so a folded header and the ridge hint never disagree with the stamp
  const domain = useMemo(() => deriveDomainModel(state), [state]);

  /** Opens a step. From the buttons under a step the visitor is below the tabs: bring them back into view. */
  function selectStep(index: number, focus = false, land = false) {
    setStep(index);
    window.requestAnimationFrame(() => {
      const tabs = tabsRef.current;
      if (!tabs) return;
      if (focus || land) tabs.querySelector<HTMLButtonElement>(`#hc-step-${CONTROL_STEPS[index].id}-tab`)?.focus({ preventScroll: true });
      if (land) landOnSteps(tabs);
    });
  }

  /** «Обсязі робіт» in a hint opens that step, its tab focused (10.10, audit F32) */
  const openScope = () => selectStep(CONTROL_STEPS.findIndex((item) => item.id === 'check'), false, true);

  const { objectProfile } = state;
  // A step is answered once the visitor set something in it themselves (types.ts ConfirmedTopic)
  const answered = CONTROL_STEPS.map((item) => {
    if (item.id === 'task') return objectProfile.purpose !== null || objectProfile.region !== 'unknown';
    if (item.id === 'size') return state.confirmed.includes('dimensions') || state.sizesUnknown;
    if (item.id === 'shell') return state.confirmed.some((topic) => topic === 'envelope' || topic === 'cladding' || topic === 'openings');
    if (item.id === 'frame') return state.internalSupports !== 'unknown' || objectProfile.lifting !== 'unknown';
    return state.confirmed.includes('scope') || objectProfile.project !== 'unknown';
  });

  const controls = { state, onChange };
  const modelControls = { ...controls, domain };
  const groups: Record<ControlGroupId, ReactNode> = {
    need: <NeedControls {...controls} />,
    space: <SpaceControls {...modelControls} />,
    project: <ProjectControls {...controls} />,
    dimensions: <DimensionControls {...modelControls} />,
    envelope: <EnvelopeControls {...modelControls} openScope={openScope} />,
    foundation: foundationChoice ? <FoundationControls {...modelControls} /> : null,
    scope: <ScopeControls {...modelControls} />,
    openings: <OpeningControls {...modelControls} openScope={openScope} />,
  };

  return (
    <div className="hc-controls" data-steps="">
      <div ref={tabsRef}>
        <StepTabs step={step} answered={answered} onSelect={selectStep} />
      </div>
      {CONTROL_STEPS.map((item, index) => {
        const previous = CONTROL_STEPS[index - 1];
        const next = CONTROL_STEPS[index + 1];
        return (
          <div
            key={item.id}
            className="hc-step-panel"
            role="tabpanel"
            id={`hc-step-${item.id}`}
            aria-labelledby={`hc-step-${item.id}-tab`}
            hidden={step !== index}
          >
            {item.groups.map((group) => <Fragment key={group}>{groups[group]}</Fragment>)}
            {/* «Каркас»: what to show of the frame — filled by the drawing's own frame view (ConfiguratorFrameView) */}
            {item.id === 'frame' && <div className="hc-frame-panel" id="hc-frame-panel" />}
            {/* after the last step, before the stamp: what happens once the brief is sent, in the route's own words —
                the whole route, with what the visitor does at each step, is the section under the configurator */}
            {!next && <ConfiguratorNextSteps steps={nextSteps} />}
            <div className="hc-step-nav">
              {previous && (
                // the arrow alone, so the next step's button keeps the row beside it; named for what it opens
                <button
                  type="button"
                  className="hc-step-back"
                  aria-label={`Назад: ${previous.title}`}
                  title={`Назад: ${previous.title}`}
                  onClick={() => selectStep(index - 1, false, true)}
                >
                  <Arrow to="left" />
                </button>
              )}
              {next ? (
                <button type="button" className="hc-step-next" onClick={() => selectStep(index + 1, false, true)}>
                  Далі: {next.title} <Arrow to="right" />
                </button>
              ) : (
                // «До підсумку», as the stamp is named for screen readers (10.10, audit F10): «До зведення» read as «to
                // the construction» on a builder's site
                <a className="hc-step-next" href="#hc-stamp">
                  До підсумку <Arrow to="down" />
                </a>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
