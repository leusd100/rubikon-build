import { useRef, type CSSProperties, type ReactNode, useLayoutEffect } from 'react';
import { type Pt, add, at2, leftOf, line, profileOf } from './geometry';

/** The member drawn: filled with the sheet so what stands behind it (a gusset) is hidden, its edges, its lips, its breaks */
export function Profile({ shape }: Readonly<{ shape: ReturnType<typeof profileOf> }>) {
  return (
    <>
      <path className="hv2-detail-member" d={shape.fill} />
      <path className="hv2-detail-lip" d={shape.lips} />
      <path className="hv2-detail-strong" d={shape.edge} />
      <path className="hv2-detail-thin" d={shape.breaks} />
    </>
  );
}

/** Self-drilling screws as the drawings show them face-on: a dot each */
export function Screws({ at }: Readonly<{ at: readonly Pt[] }>) {
  return <>{at.map(([x, y]) => <circle key={`${at2(x)}-${at2(y)}`} className="hv2-detail-screw" cx={at2(x)} cy={at2(y)} r="1.25" />)}</>;
}
/** Bolts face-on, by the drawings' symbol: a diamond with its centre */
export function Bolts({ at }: Readonly<{ at: readonly Pt[] }>) {
  return (
    <>
      {at.map(([x, y]) => (
        <g key={`${at2(x)}-${at2(y)}`}>
          <path className="hv2-detail-bolt" d={`${line([x, y - 3.6], [x + 3.6, y], [x, y + 3.6], [x - 3.6, y])}Z`} />
          <circle className="hv2-detail-screw" cx={at2(x)} cy={at2(y)} r=".9" />
        </g>
      ))}
    </>
  );
}

/** A part of the node as it is put together: the n-th to come in, from (dx, dy) off its place. «Розібрати» draws it
 *  apart to (ex, ey) — an exploded view's spacing along the way it is fitted — with its step and name at `label` (in its
 *  own, unmoved frame: they move away with it) */
type Label = readonly [number, number, ('start' | 'middle' | 'end')?];
export function Part({ n, dx = 0, dy = 0, ex = 0, ey = 0, name, label, children }: Readonly<{ n: number; dx?: number; dy?: number; ex?: number; ey?: number; name?: string; label?: Label; children: ReactNode }>) {
  return (
    <g className="hv2-detail-part" style={{ '--n': n, '--dx': `${dx}px`, '--dy': `${dy}px`, '--ex': `${ex}px`, '--ey': `${ey}px` } as CSSProperties}>
      <g className="hv2-detail-part-shift">
        {children}
        {name && label && <PartName n={n} name={name} label={label} />}
      </g>
    </g>
  );
}

/** A part's step and name in the drawing taken apart: a copper disc with the step, the name beside it — laid out once
 *  its words are measured */
function PartName({ n, name, label: [x, y, anchor = 'start'] }: Readonly<{ n: number; name: string; label: Label }>) {
  const ref = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const own = ref.current;
    if (!own) return;
    const [disc, step, word] = [own.children[0], own.children[1], own.children[2]];
    const width = 13 + 4 + (word as SVGTextElement).getComputedTextLength();
    let start = x;
    if (anchor === 'middle') start = x - width / 2;
    else if (anchor === 'end') start = x - width;
    disc.setAttribute('cx', (start + 6.5).toFixed(1));
    disc.setAttribute('cy', (y - 3.6).toFixed(1));
    step.setAttribute('x', (start + 6.5).toFixed(1));
    word.setAttribute('x', (start + 17).toFixed(1));
  }, [x, y, anchor]);
  return (
    <g ref={ref} className="hv2-detail-part-name">
      <circle r="6.5" />
      <text className="hv2-detail-part-step" textAnchor="middle" y={y}>{n + 1}</text>
      <text className="hv2-detail-part-word" y={y}>{name}</text>
    </g>
  );
}


/** The load's way through the node, over the drawing: each way runs along the members' axes, its last point is where its
 *  arrowhead's tip stands */
function Flow({ ways }: Readonly<{ ways: readonly (readonly Pt[])[] }>) {
  return (
    <g className="hv2-detail-flow">
      {ways.map((points) => {
        const tip = points.at(-1)!;
        const before = points.at(-2)!;
        const length = Math.hypot(tip[0] - before[0], tip[1] - before[1]);
        const along: Pt = [(tip[0] - before[0]) / length, (tip[1] - before[1]) / length];
        const base = add(tip, along, -8);
        const across = leftOf(along);
        return (
          <g key={points.join()}>
            <path className="hv2-detail-flow-way" d={line(...points.slice(0, -1), base)} />
            <path className="hv2-detail-flow-head" d={`${line(tip, add(base, across, 4), add(base, across, -4))}Z`} />
          </g>
        );
      })}
    </g>
  );
}

/** A name on the drawing: its words (a second line under the first when given two), and from each part it names a thin
 *  leader that starts at a dot on that part — the last point of every leader is its landing, 4 px clear of the words */
type Callout = { text: string | readonly [string, string]; at: Pt; anchor?: 'start' | 'end' | 'middle'; leaders: readonly (readonly Pt[])[] };
/** A name with its leaders brought to the words' first line: from a dot out on the words' own side, by a short shelf;
 *  from a dot above or below them, straight to the landing */
export function callout(text: Callout['text'], at: Pt, anchor: 'start' | 'end', ...dots: readonly Pt[]): Callout {
  const [x, y] = at;
  const side = anchor === 'end' ? 1 : -1;
  const landing: Pt = [x + 4 * side, y - 4];
  const shelf: Pt = [x + 12 * side, y - 4];
  return { text, at, anchor, leaders: dots.map((from) => ((from[0] - shelf[0]) * side >= 0 ? [from, shelf, landing] : [from, landing])) };
}
function Callouts({ items }: Readonly<{ items: readonly Callout[] }>) {
  return (
    <g className="hv2-detail-callouts">
      {items.map(({ text, at: [x, y], anchor = 'start', leaders }) => (
        <g key={String(text)}>
          {leaders.map((points) => (
            <g key={points.join()}>
              <path className="hv2-detail-callout-line" d={line(...points)} />
              <circle className="hv2-detail-dot" cx={at2(points[0][0])} cy={at2(points[0][1])} r="1.6" />
            </g>
          ))}
          <text className="hv2-detail-label" x={x} y={y} textAnchor={anchor}>
            {typeof text === 'string' ? text : text.map((words, index) => <tspan key={words} x={x} dy={index ? 13 : 0}>{words}</tspan>)}
          </text>
        </g>
      ))}
    </g>
  );
}

/** The drawing's own sheet: the node's parts (one group, so the load's way can quiet them as one), the load's way over
 *  them, the names last — and how many parts come in before the names */
export function Sheet({ parts, flow, names, children }: Readonly<{ parts: number; flow: readonly (readonly Pt[])[]; names: readonly Callout[]; children: ReactNode }>) {
  return (
    <svg className="hv2-detail-drawing" viewBox="0 0 360 240" aria-hidden="true" focusable="false" style={{ '--parts': parts } as CSSProperties}>
      {/* taken apart, the whole drawing steps back a little to make room */}
      <g className="hv2-detail-zoom">
        <g className="hv2-detail-assembly">{children}</g>
        <Flow ways={flow} />
        <g className="hv2-detail-names-wrap">
          <Callouts items={names} />
        </g>
      </g>
    </svg>
  );
}

/** Concrete by the drafting convention: aggregate as small triangles and dots, scattered so the tile does not read */
const AGGREGATE = [
  [6, 6, 10], [20, 4, 75], [33, 9, 160], [12, 17, 200], [26, 16, 110], [37, 22, 40], [5, 28, 290], [18, 29, 35], [30, 31, 250], [12, 37, 140],
] as const;
const GRAINS = [[14, 9], [27, 6], [38, 14], [3, 15], [20, 12], [31, 24], [24, 23], [8, 22], [13, 25], [24, 37], [36, 36], [2, 36], [29, 1.5], [9, 32]] as const;
const triangle = ([cx, cy, turn]: readonly [number, number, number]) => {
  const corners = [0, 120, 240].map((step): Pt => {
    const angle = ((turn + step) * Math.PI) / 180;
    return [cx + 2.2 * Math.cos(angle), cy + 2.2 * Math.sin(angle)];
  });
  return `${line(...corners)}Z`;
};
export function ConcreteHatch({ id }: Readonly<{ id: string }>) {
  return (
    <pattern id={id} width="40" height="40" patternUnits="userSpaceOnUse">
      <path className="hv2-detail-hatch" d={AGGREGATE.map(triangle).join('')} />
      {GRAINS.map(([cx, cy]) => <circle key={`${cx}-${cy}`} className="hv2-detail-grain" cx={cx} cy={cy} r=".7" />)}
    </pattern>
  );
}
/** Masonry by the drafting convention: thin lines at 45° */
export function MasonryHatch({ id }: Readonly<{ id: string }>) {
  return (
    <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <path className="hv2-detail-hatch" d="M3 0V6" />
    </pattern>
  );
}
