import { GAP, type Plane, type Pt, add, heading, leftOf, line, profileOf, squareCut } from './geometry';
import { Bolts, Part, Profile, Screws, Sheet, callout } from './DrawingParts';

// --- Д · A bottom-chord node: the bottom chord running through, the vertical and the two diagonals meeting it on one
// gusset, each web square-cut clear of the chord and of each other, screws in pairs along the chord and across each web,
// a bolt on each web.
const layout = {
  node: [180, 150] as Pt,
  chordHalf: 11,
  reach: 166,
  postHalf: 9,
  postEnd: 12,
  /** The diagonals: their angle above the horizontal, half their width, their length to the break */
  diagonal: 50,
  diagonalHalf: 8,
  diagonalLength: 156,
  /** The gusset: how far along each diagonal its square edge stands; how far it shows under the chord */
  gussetAlong: 62,
  under: 4,
};

export function ChordDrawing() {
  const N = layout.node;
  const chord = profileOf({ from: [N[0] - layout.reach, N[1]], to: [N[0] + layout.reach, N[1]], half: layout.chordHalf, broken: true });
  const chordTop: Plane = [[0, N[1] - layout.chordHalf - GAP], [0, -1]];
  const post = profileOf({ from: N, to: [N[0], layout.postEnd], half: layout.postHalf, lip: 2.4, cuts: [chordTop] });
  const diagonals = [-1, 1].map((side) => {
    const up = heading(side < 0 ? 180 + layout.diagonal : -layout.diagonal);
    const clearOf: Plane[] = [chordTop, [[N[0] + side * (layout.postHalf + GAP), 0], [side, 0]]];
    const cut = squareCut(N, up, layout.diagonalHalf, clearOf);
    return { up, shape: profileOf({ from: add(N, up, cut), to: add(N, up, layout.diagonalLength), half: layout.diagonalHalf, lip: 2.2 }) };
  });
  // The gusset: its foot a little under the chord, its sides up past the chord, square across each diagonal, level over the post
  const yb = N[1] + layout.chordHalf + layout.under;
  const corners = diagonals.map(({ up }) => {
    const across = leftOf(up);
    const middle = add(N, up, layout.gussetAlong);
    const outerSide = add(middle, across, up[0] < 0 ? -(layout.diagonalHalf + 12) : layout.diagonalHalf + 12);
    const innerSide = add(middle, across, up[0] < 0 ? layout.diagonalHalf + 12 : -(layout.diagonalHalf + 12));
    return { outerSide, innerSide };
  });
  const top = Math.min(corners[0].innerSide[1], corners[1].innerSide[1]);
  const [L, R] = corners;
  const gusset = `${line(
    [L.outerSide[0], yb - 6], [L.outerSide[0] + 6, yb], [R.outerSide[0] - 6, yb], [R.outerSide[0], yb - 6],
    R.outerSide, R.innerSide, [R.innerSide[0], top], [L.innerSide[0], top], L.innerSide, L.outerSide,
  )}Z`;
  const screws = [
    ...[-56, -48, -40, 40, 48, 56].flatMap((x) => [[N[0] + x, N[1] - 4.2] as Pt, [N[0] + x, N[1] + 4.2] as Pt]),
    ...[-28, -20, 20, 28].flatMap((x) => [[N[0] + x, N[1] + 4.2] as Pt]),
    ...[22, 29].flatMap((s) => [post.at(s, 3.6), post.at(s, -3.6)]),
    ...diagonals.flatMap(({ shape }) => [5, 12].flatMap((s) => [shape.at(s, 3.2), shape.at(s, -3.2)])),
  ];
  const bolts = [post.at(46, 0), ...diagonals.map(({ shape }) => shape.at(26, 0))];
  const [dl, dr] = diagonals;
  const flow: Pt[][] = [
    [add(N, dl.up, layout.diagonalLength - 10), N, [N[0] + layout.reach - 8, N[1]]],
    [add(N, dr.up, layout.diagonalLength - 10), N, [N[0] - layout.reach + 8, N[1]]],
    [[N[0], layout.postEnd + 10], [N[0], N[1] - layout.chordHalf]],
  ];
  return (
    <Sheet
      parts={6}
      flow={flow}
      names={[
        callout('Розкоси', [84, 112], 'end', dl.shape.at(70, layout.diagonalHalf - 1)),
        callout('Стійка', [204, 26], 'start', post.at(124, -layout.postHalf + 2.4)),
        callout('Фасонка', [282, 112], 'start', [R.outerSide[0] - 4, 130]),
        callout('Нижній пояс ферми', [24, 204], 'start', chord.at(46, -layout.chordHalf + 1.4)),
        callout('Саморізи й болти', [228, 204], 'start', [N[0] + 48, N[1] + 4.2], [N[0] + 28, N[1] + 4.2]),
      ]}
    >
      <Part n={1} name="Фасонка" label={[240, 100]}>
        <path className="hv2-detail-plate" d={gusset} />
      </Part>
      {/* The chord, there first, along its own line */}
      <Part n={0} dx={-30} ey={30} name="Нижній пояс" label={[300, 184, 'middle']}>
        <Profile shape={chord} />
      </Part>
      {/* The vertical, down from above; the diagonals, each down its own line */}
      <Part n={2} dy={-44} ey={-34} name="Стійка" label={[200, 92]}>
        <Profile shape={post} />
      </Part>
      {diagonals.map(({ up, shape }, index) => (
        <Part key={up.join()} n={3 + index} dx={up[0] * 34} dy={up[1] * 34} ex={up[0] * 31} ey={up[1] * 31} name="Розкіс" label={up[0] < 0 ? [64, 30, 'end'] : [296, 30]}>
          <Profile shape={shape} />
        </Part>
      ))}
      <Part n={5}>
        <Screws at={screws} />
        <Bolts at={bolts} />
      </Part>
    </Sheet>
  );
}
