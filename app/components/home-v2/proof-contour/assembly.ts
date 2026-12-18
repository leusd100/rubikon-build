/** «Як це будується» (owner, 05.10): the scheme assembled in the order it is built, a step every BUILD_STEP ms
 *  (home-v2.css, data-building), its step named in the corner; the names come back once the last step lands */
const BUILD_STEP = 700;
export const BUILD_STEPS = ['Фундаменти', 'Стіни з газобетону', 'Колони', 'Ферми лягають на опори', 'Прогони й в’язі'] as const;
const BUILD_MS = BUILD_STEP * (BUILD_STEPS.length + 1);
/** How long a smooth scroll to the frame takes before the assembly starts */
const SCROLL_FIRST = 450;
/** The letters А, Б, В ring a few times once the sweep or the assembly has put them up, so the nodes behind them are
 *  found (owner, 05.10: found by chance) */
const NODES_HINT_MS = 2800;

/** Only one phase is pending. Replaying or unmounting cancels it, including the final node hint. */
export function scheduleAssembly(stage: HTMLElement | null, scrolling: boolean, start: () => void, finish: () => void) {
  let hinting = false;
  const clearHint = () => {
    if (stage && hinting) delete stage.dataset.nodesHint;
    hinting = false;
  };
  const showHint = () => {
    if (!stage) return;
    stage.dataset.nodesHint = '';
    hinting = true;
    timer = window.setTimeout(clearHint, NODES_HINT_MS);
  };
  const complete = () => {
    finish();
    timer = window.setTimeout(showHint, 0);
  };
  let timer = window.setTimeout(() => {
    start();
    timer = window.setTimeout(complete, BUILD_MS);
  }, scrolling ? SCROLL_FIRST : 0);

  return () => {
    window.clearTimeout(timer);
    clearHint();
  };
}
