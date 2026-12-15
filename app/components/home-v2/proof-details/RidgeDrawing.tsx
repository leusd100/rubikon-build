import { GAP, type Plane, type Pt, SLOPE, add, breakLine, heading, leftOf, line, profileOf } from './geometry';
import { Bolts, Part, Profile, Screws, Sheet, callout } from './DrawingParts';

// --- Г · The ridge: the two top chords meeting over the ridge post at the slope, each cut on the ridge's axis, the
// post's head cut under both, one gusset across the joint, screws in pairs along each chord and a column of bolts down
// the post; a short piece of the roof over it — a Z-profile purlin either side of the ridge, the profiled sheet on them
// and the ridge flashing over the apex.
const layout = {
  apex: [180, 82] as Pt,
  chordHalf: 11,
  reach: 158,
  postHalf: 9,
  postEnd: 228,
  /** The gusset: half its width, its bottom edge, its corners' chamfer */
  gusset: [56, 168, 9] as const,
  /** The purlins: how far along each chord from the apex; the section's height, flange and lip */
  purlinAt: 76,
  purlin: [30, 11, 4] as const,
  /** The roof sheet's depth over the purlins */
  sheet: 5,
};

export function RidgeDrawing() {
  const [right, left] = [heading(SLOPE), heading(180 - SLOPE)];
  const P = layout.apex;
  const half = layout.chordHalf;
  const axisCut = (side: number): Plane => [[P[0] + (side * GAP) / 3, 0], [side, 0]];
  const [chordL, chordR] = [left, right].map((d, index) => profileOf({ from: P, to: add(P, d, layout.reach), half, broken: false, cuts: [axisCut(index ? 1 : -1)] }));
  const unders: Plane[] = [left, right].map((d) => {
    const up = d === left ? leftOf([-d[0], -d[1]]) : leftOf(d);
    return [add(P, up, -(half + GAP)), [-up[0], -up[1]]];
  });
  const post = profileOf({ from: P, to: [P[0], layout.postEnd], half: layout.postHalf, lip: 2.4, cuts: unders });
  // The gusset: its top edges inside the chords, its sides square down, its foot chamfered
  const [gw, gy, gc] = layout.gusset;
  const inChord = (x: number): Pt => [x, P[1] - (half - 3) / Math.cos((SLOPE * Math.PI) / 180) + Math.abs(x - P[0]) * Math.tan((SLOPE * Math.PI) / 180)];
  const gusset = `${line(inChord(P[0] - gw), inChord(P[0]), inChord(P[0] + gw), [P[0] + gw, gy - gc], [P[0] + gw - gc, gy], [P[0] - gw + gc, gy], [P[0] - gw, gy - gc])}Z`;
  // The roof: a purlin on each chord over its node, square to it (x down the slope, y up from the chord's top face) — its
  // bottom flange to the ridge, as on Б; the profiled sheet on both, seen along its ribs (its depth a band); the ridge
  // flashing bent over the apex
  const [height, flange, lipLength] = layout.purlin;
  const cos = Math.cos((SLOPE * Math.PI) / 180);
  const roof = [left, right].map((d) => {
    const up = d === left ? leftOf([-d[0], -d[1]]) : leftOf(d);
    const seat = add(add(P, d, layout.purlinAt), up, half);
    const local = ([x, y]: Pt): Pt => add(add(seat, d, x), up, y);
    const zed = line(...([[-flange, lipLength + 1.2], [-flange, 1.2], [0, 1.2], [0, height], [flange, height], [flange, height - lipLength]] as const).map(local));
    const run = layout.purlinAt + flange + 30;
    const face = (k: number) => line(add(add(P, d, run), up, half + height + 2 + k), [P[0], P[1] - (half + height + 2 + k) / cos]);
    return { zed, local, sheet: face(0) + face(layout.sheet), ends: breakLine(add(add(P, d, run), up, half + height + 2 + layout.sheet / 2), d, layout.sheet / 2 + 4) };
  });
  const crest = P[1] - (half + height + 2 + layout.sheet) / cos;
  const flashing = line(
    add([P[0] - 30, crest + 30 * Math.tan((SLOPE * Math.PI) / 180)], [0, -1.6]),
    [P[0], crest - 1.6 - 3],
    add([P[0] + 30, crest + 30 * Math.tan((SLOPE * Math.PI) / 180)], [0, -1.6]),
  );
  // Fasteners: pairs across each chord on the gusset, a column of bolts on the post, pairs across the post's foot
  const screws = [
    ...[chordL, chordR].flatMap((chord) => [16, 24, 40, 48].flatMap((s) => [chord.at(s, 4.2), chord.at(s, -4.2)])),
    ...[58, 66].flatMap((y) => [[P[0] - 3.6, P[1] + y] as Pt, [P[0] + 3.6, P[1] + y] as Pt]),
  ];
  const bolts = [[P[0], P[1] + 26] as Pt, [P[0], P[1] + 42] as Pt];
  const flow: Pt[][] = [
    [add(P, left, layout.reach - 12), P, [P[0], layout.postEnd - 8]],
    [add(P, right, layout.reach - 12), P, [P[0], layout.postEnd - 8]],
  ];
  return (
    <Sheet
      parts={6}
      flow={flow}
      names={[
        callout('Верхні пояси ферми', [126, 130], 'end', chordL.at(110, -half + 1.4)),
        callout('Прогони й покрівля', [236, 22], 'start', roof[1].local([0, height * 0.6])),
        callout('Стійка', [192, 212], 'start', [P[0] + layout.postHalf - 2.4, 206]),
        callout('Фасонка', [248, 150], 'start', [P[0] + gw - 6, 150]),
        callout('Болти й саморізи', [124, 192], 'end', [P[0] - 3.6, P[1] + 66], [P[0] - 3.6, P[1] + 42]),
      ]}
    >
      <Part n={1} name="Фасонка" label={[240, 166]}>
        <path className="hv2-detail-plate" d={gusset} />
      </Part>
      {/* The post, up from below */}
      <Part n={0} dy={40} ey={34} name="Стійка" label={[200, 222]}>
        <Profile shape={post} />
      </Part>
      {/* The chords, each down its own slope to the apex */}
      <Part n={2} dx={-30} dy={6} ex={-28} ey={6} name="Лівий пояс" label={[40, 142, 'middle']}>
        <Profile shape={chordL} />
      </Part>
      <Part n={3} dx={30} dy={6} ex={28} ey={6} name="Правий пояс" label={[320, 142, 'middle']}>
        <Profile shape={chordR} />
      </Part>
      {/* The purlins and the roof sheet over them, from above */}
      <Part n={4} dy={-30} ey={-34} name="Прогони й покрівля" label={[180, 22, 'middle']}>
        {roof.map(({ zed, sheet, ends }) => (
          <g key={zed}>
            <path className="hv2-detail-cut hv2-detail-strong" d={zed} />
            <path className="hv2-detail-thin" d={sheet + ends} />
          </g>
        ))}
        <path className="hv2-detail-thin" d={flashing} />
      </Part>
      <Part n={5}>
        <Screws at={screws} />
        <Bolts at={bolts} />
      </Part>
    </Sheet>
  );
}
