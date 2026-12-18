import { useEffect, useRef, useState } from 'react';

/** `run` once the visitor's press or key now under way has ended (its pointerup, click or keyup), or a moment after.
 *  Returns its cancel (the sheet unmounted meanwhile) */
function afterInput(run: () => void) {
  const kinds = ['pointerup', 'pointercancel', 'click', 'keyup'] as const;
  let done = false;
  let soon: number | undefined;
  const cancel = () => {
    done = true;
    for (const kind of kinds) window.removeEventListener(kind, later, true);
    window.clearTimeout(timer);
    window.clearTimeout(soon);
  };
  const once = () => {
    if (done) return;
    cancel();
    run();
  };
  const later = () => { soon = window.setTimeout(once, 0); };
  for (const kind of kinds) window.addEventListener(kind, later, true);
  const timer = window.setTimeout(once, 900);
  return cancel;
}

export function useArrivalHint() {
  // node Г's hint (NODE_HINT): due once the arrival rests, over at the visitor's first own move in the sheet — and over for
  // good then (a phone's strip under the frame keeps its room until that move, so its line comes in without moving the page)
  const [nodeHint, setNodeHint] = useState(false);
  const [hintOver, setHintOver] = useState(false);
  const closingStrip = useRef(false);
  const stripWait = useRef<(() => void) | null>(null);
  useEffect(() => () => stripWait.current?.(), []);
  const toggleHint = (on: boolean) => {
    setNodeHint(on);
    if (on || closingStrip.current) return;
    closingStrip.current = true;
    // …once the press or the key that ended it is over: closed on its pointerdown, the strip moved the title block 44 px
    // under a finger still on a pill, and the tap's click landed on another one (07.11)
    stripWait.current = afterInput(() => setHintOver(true));
  };
  const endHint = () => toggleHint(false);
  return { nodeHint, hintOver, toggleHint, endHint };
}
