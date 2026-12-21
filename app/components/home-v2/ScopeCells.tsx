'use client';

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { SCOPE_PART_OF, type ScopePart } from '../../data/homeProofFrame';
import { Arrow } from '../Arrow';

/** The scope's cells light their part on the proof's scheme above (owner, 05.10: «плитки оживляють схему»): pointed at
 *  or focused, for as long; pressed, until pressed again. ProofContour listens — the two are siblings, so a window
 *  event, not a context */
export type ScopeFocus = { part: ScopePart | null; sticky: boolean };
export const SCOPE_FOCUS_EVENT = 'hv2:scope-focus';
const announce = (focus: ScopeFocus) => window.dispatchEvent(new CustomEvent<ScopeFocus>(SCOPE_FOCUS_EVENT, { detail: focus }));

/** A cell's picture instead of its outline: a frame of the real photo or, for the part no photo shows, of the scheme.
 *  `kind` says which, on the picture itself: an illustration explains, a photo proves */
export type ScopeFrame = { src: string; srcSet: string; kind: 'Фото' | 'Схема' };

// At phone widths the image occupies 38% of the row inside two 16px gutters.
// Covering the 108px height with a 4:3 photo needs at least 144px of source width.
const FRAME_SIZES = '(max-width: 760px) max(144px, 38vw - 12px), 33vw';

export function ScopeCells({ items, frames }: Readonly<{ items: readonly string[]; frames: Readonly<Record<string, ScopeFrame>> }>) {
  const listRef = useRef<HTMLUListElement>(null);
  // The cell pressed, which keeps its part lit
  const [held, setHeld] = useState<ScopePart | null>(null);
  const heldRef = useRef<ScopePart | null>(null);
  const show = (part: ScopePart) => { if (!heldRef.current) announce({ part, sticky: false }); };
  const hide = () => { if (!heldRef.current) announce({ part: null, sticky: false }); };
  const press = (part: ScopePart) => {
    const next = heldRef.current === part ? null : part;
    heldRef.current = next;
    setHeld(next);
    announce({ part: next, sticky: true });
  };
  // Another cell pressed or the scheme let go elsewhere: the pressed state follows what the scheme shows
  useEffect(() => {
    const onFocus = (event: Event) => {
      const { part, sticky } = (event as CustomEvent<ScopeFocus>).detail;
      if (sticky && part !== heldRef.current) {
        heldRef.current = part;
        setHeld(part);
      }
    };
    window.addEventListener(SCOPE_FOCUS_EVENT, onFocus);
    return () => window.removeEventListener(SCOPE_FOCUS_EVENT, onFocus);
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    list.dataset.draw = 'armed';
    // Any entry, not the first: one call can hold several (DrawingSheet), and the first of them may be a stale «out of view»
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      list.dataset.draw = 'on';
      observer.disconnect();
    }, { threshold: 0.6 });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  return (
    <ul className="hv2-scope-chips" aria-label="Роботи на цьому об’єкті" ref={listRef} data-frames="">
      {items.map((item, index) => {
        const part = SCOPE_PART_OF[item];
        const frame = frames[item];
        const glyph = frame && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- as ResponsiveImage: next/image resizing is a no-op in this build */}
            <img className="hv2-scope-frame" src={frame.src} srcSet={frame.srcSet} sizes={FRAME_SIZES} alt="" width={880} height={660} loading="lazy" decoding="async" />
            <span className="hv2-scope-kind" data-kind={frame.kind}>{frame.kind}</span>
          </>
        );
        const hint = held === part ? 'Показано на кресленні' : 'Показати на кресленні';
        return (
          <li key={item} data-scope={part} style={{ '--i': index } as CSSProperties}>
            {part ? (
              <button
                type="button"
                className="hv2-scope-cell"
                aria-pressed={held === part}
                onPointerEnter={(event: PointerEvent) => { if (event.pointerType === 'mouse') show(part); }}
                onPointerLeave={(event: PointerEvent) => { if (event.pointerType === 'mouse') hide(); }}
                onFocus={() => show(part)}
                onBlur={hide}
                onClick={() => press(part)}
              >
                {glyph}
                {frame && <i className="hv2-scope-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</i>}
                <span className="hv2-scope-name">{item}</span>
                <span className="hv2-scope-hint" aria-hidden="true"><Arrow to="up" /> {hint}</span>
                <span className="sr-only"> — показати на схемі вище</span>
              </button>
            ) : (
              <>
                {glyph}
                <span className="hv2-scope-name">{item}</span>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
