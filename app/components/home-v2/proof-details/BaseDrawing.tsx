import { type Pt, breakLine, line, rect } from './geometry';
import { ConcreteHatch, Part, Sheet, callout } from './DrawingParts';

// --- В · A column's base: the column in elevation (its two flanges and the web between), the base plate on a thin bed
// of grout, ribs welded between the plate and the column's flanges, the anchor bolts with their nuts and washers on the
// plate and their shanks hooked in the concrete below, the pad footing with its neck in section — its type the
// designer's, so drawn as a convention — and the ground's level.
const layout = {
  axis: 140,
  /** Half the column's width over the flanges; the flanges' thickness */
  half: 18,
  flange: 3.5,
  top: 18,
  plate: [92, 188, 112, 118] as const,
  grout: 123,
  anchors: [100, 180] as const,
  /** The ribs: how far out from the flange, how high, the chamfer at their top */
  rib: [15, 28, 6] as const,
  neck: [84, 196, 180] as const,
  pad: [56, 224, 214] as const,
  ground: 136,
};

export function BaseDrawing() {
  const [p0, p1, pTop, pBottom] = layout.plate;
  const [n0, n1, nBottom] = layout.neck;
  const [f0, f1, fBottom] = layout.pad;
  const [l, r] = [layout.axis - layout.half, layout.axis + layout.half];
  const footing = `${line([n0, layout.grout], [n1, layout.grout], [n1, nBottom], [f1, nBottom], [f1, fBottom], [f0, fBottom], [f0, nBottom], [n0, nBottom])}Z`;
  // The anchors below the plate: hidden in the concrete, hooked outwards at their ends
  const shanks = layout.anchors.map((x, index) => {
    const hook = index === 0 ? -1 : 1;
    return `M${x} ${pBottom}V190Q${x} 196 ${x + 6 * hook} 196H${x + 10 * hook}`;
  }).join('');
  const nuts = layout.anchors.map((x) => rect(x - 6, pTop - 2, x + 6, pTop) + rect(x - 4, pTop - 8, x + 4, pTop - 2) + `M${x} ${pTop - 12}V${pTop - 8}`).join('');
  // The ribs, welded square to the plate against each flange: a plate seen on its face, its top cut back
  const [out, high, chamfer] = layout.rib;
  const ribs = [-1, 1].map((side) => {
    const face = side < 0 ? l : r;
    return `${line([face, pTop], [face, pTop - high], [face + side * (out - chamfer), pTop - high], [face + side * out, pTop - high + chamfer], [face + side * out, pTop])}Z`;
  }).join('');
  const ticks = [
    ...Array.from({ length: 8 }, (_, index) => 22 + index * 8),
    ...Array.from({ length: 17 }, (_, index) => 214 + index * 8),
  ].map((x) => line([x, layout.ground], [x - 5, layout.ground + 5])).join('');
  const flow: Pt[][] = [
    [[layout.axis, layout.top + 10], [layout.axis, nBottom], [layout.axis, fBottom + 14]],
    [[layout.axis, nBottom - 10], [f0 + 26, fBottom - 2], [f0 + 20, fBottom + 12]],
    [[layout.axis, nBottom - 10], [f1 - 26, fBottom - 2], [f1 - 20, fBottom + 12]],
  ];
  return (
    <Sheet
      parts={6}
      flow={flow}
      names={[
        callout('Колона', [96, 40], 'end', [l + 1.75, 56]),
        callout('Ребра жорсткості', [212, 64], 'start', [r + 8, pTop - 16]),
        callout('Анкерні болти', [76, 92], 'end', [layout.anchors[0], pTop - 12]),
        callout('Опорна плита', [208, 100], 'start', [p1 - 3, pTop + 3]),
        callout('Фундамент — умовно', [236, 212], 'start', [f1 - 3, 204]),
      ]}
    >
      <defs>
        <ConcreteHatch id="hv2-detail-base-concrete" />
        <pattern id="hv2-detail-base-grout" width="6" height="5" patternUnits="userSpaceOnUse">
          <circle className="hv2-detail-grain" cx="1.5" cy="1.5" r=".55" />
          <circle className="hv2-detail-grain" cx="4.5" cy="3.5" r=".55" />
        </pattern>
        <mask id="hv2-detail-base-clear" maskUnits="userSpaceOnUse" x="0" y="0" width="360" height="240">
          <rect width="360" height="240" fill="#fff" />
          <path d={shanks} fill="none" stroke="#000" strokeWidth="5" />
        </mask>
      </defs>
      {/* The ground's level, ticked on the soil's side, broken by the footing's neck: there before anything */}
      <path className="hv2-detail-thin" d={line([16, layout.ground], [n0, layout.ground]) + line([n1, layout.ground], [344, layout.ground])} />
      <path className="hv2-detail-hatch" d={ticks} />
      {/* The pad footing and its neck, in section, by convention, the anchors' shanks cast in it — up from below */}
      <Part n={0} dy={36} ey={18} name="Фундамент — умовно" label={[232, 188]}>
        <path d={footing} fill="url(#hv2-detail-base-concrete)" mask="url(#hv2-detail-base-clear)" />
        <path className="hv2-detail-thin" d={footing} />
        <path className="hv2-detail-key hv2-detail-hidden" d={shanks} />
      </Part>
      {/* The grout under the plate */}
      <Part n={1} dy={-14} name="Підливка" label={[200, 124.5]}>
        <path d={`${line([p0 - 4, layout.grout], [p0, pBottom], [p1, pBottom], [p1 + 4, layout.grout])}Z`} fill="url(#hv2-detail-base-grout)" />
        <path className="hv2-detail-thin" d={line([p0 - 4, layout.grout], [p0, pBottom]) + line([p1, pBottom], [p1 + 4, layout.grout])} />
      </Part>
      {/* The plate down onto the anchors */}
      <Part n={2} dy={-34} ey={-10} name="Опорна плита" label={[196, 109]}>
        <path className="hv2-detail-plate" d={rect(p0, pTop, p1, pBottom)} />
      </Part>
      {/* The column, let down onto the plate: its flanges' faces, broken off above */}
      <Part n={3} dy={-96} ey={-84} name="Колона" label={[172, 82]}>
        <path className="hv2-detail-member" d={rect(l, layout.top, r, pTop)} />
        <path className="hv2-detail-strong" d={line([l, layout.top], [l, pTop]) + line([r, layout.top], [r, pTop])} />
        <path className="hv2-detail-thin" d={line([l + layout.flange, layout.top], [l + layout.flange, pTop]) + line([r - layout.flange, layout.top], [r - layout.flange, pTop])} />
        <path className="hv2-detail-thin" d={breakLine([layout.axis, layout.top], [0, 1], layout.half + 6)} />
      </Part>
      {/* The ribs, in from both sides */}
      <Part n={4} dy={-20} ey={-46} name="Ребра жорсткості" label={[181, 102]}>
        <path className="hv2-detail-plate" d={ribs} />
      </Part>
      {/* The nuts and washers, down onto the anchors last */}
      <Part n={5} dy={-30} ey={-30} name="Гайки й шайби" label={[194, 110]}>
        <path className="hv2-detail-key" d={nuts} />
      </Part>
    </Sheet>
  );
}
