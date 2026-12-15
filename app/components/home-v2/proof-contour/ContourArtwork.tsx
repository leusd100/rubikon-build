import { memo, type CSSProperties } from 'react';
import type { HomeProofCase } from '../../../data/homeProof';
import { homeProofContour, type ContourLine } from '../../../data/homeProofContour';
import { homeProofDetailSpots, homeProofFrame } from '../../../data/homeProofFrame';
import type { DetailId } from '../ProofDetails';
import { dataFlag } from './layers';

const { photo: contourPhoto, variants, lines, label } = homeProofContour;
// Up to 2304w: a retina laptop took 3072w (378 KB) where 2304w (236 KB) looks the same (audit 08.10, F22)
const SRC_SET = variants.filter(({ width }) => width <= 2304).map(({ src, width }) => `${src} ${width}w`).join(', ');
// The frame's width: the shell less the sheet's margins (34 px on a phone, 46 px above), at most 1440 − 46
// (a phone's frame is the screen's width since 09.10 — the sheet edge to edge — and its canvas 1.22 × that)
const SIZES = '(max-width: 760px) calc(100vw * 1.22), (max-width: 1556px) calc(92.5vw - 46px), 1394px';

/** A line's points in a path's words; the «M» before them, and a «Z» after, are the caller's */
const pathPoints = (points: ContourLine['points']) => points.map(([x, y]) => `${x} ${y}`).join('L');
const pathOf = ({ points }: ContourLine) => `M${pathPoints(points)}`;

// The quiet tracing (owner review, 04.10 — «тиха калька»): right of the seam the photo stays only inside the building —
// its drawn silhouette, widened a little for the gutters and the fascia — and the sky and the gravel become the sheet's
// flat paper with its grid, the building free of the grid. One mask, a data URI of the silhouette, used both ways
const SILHOUETTE = homeProofFrame.silhouette.map((outline) => `M${pathPoints(outline)}Z`).join('');
const BUILDING_MASK = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${contourPhoto.width} ${contourPhoto.height}' preserveAspectRatio='none'>`
  + `<path d='${SILHOUETTE}' fill='#000' stroke='#000' stroke-width='14' stroke-linejoin='round'/></svg>`,
)}")`;
// …and the ground under it, as a drawing marks it: a line a little under the cladding's bottom, along the long wall and
// the gable to the frame's edges, short strokes hatched under it
const GROUND_DROP = 10;
const GROUND: readonly (readonly [number, number])[] = (() => {
  const [far, corner] = [homeProofFrame.silhouette[1][3], homeProofFrame.silhouette[0][5]];
  const near = homeProofFrame.silhouette[0][4];
  const at = (a: readonly [number, number], b: readonly [number, number], x: number) => a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  return [[0, at(far, corner, 0) + GROUND_DROP], [corner[0], corner[1] + GROUND_DROP], [contourPhoto.width, at(corner, near, contourPhoto.width) + GROUND_DROP]];
})();
const GROUND_LINE = `M${pathPoints(GROUND.map(([x, y]) => [x, Math.round(y * 10) / 10] as const))}`;
const GROUND_HATCH = (() => {
  let path = '';
  for (let index = 0; index < GROUND.length - 1; index += 1) {
    const [[x0, y0], [x1, y1]] = [GROUND[index], GROUND[index + 1]];
    for (let x = Math.ceil(x0 / 18) * 18; x < x1; x += 18) {
      const y = y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
      path += `M${x} ${Math.round(y * 10) / 10}l-8 9`;
    }
  }
  return path;
})();

// Memoised, as are ProofFrame's layers: a mouse leading the seam re-renders the stage on every frame, and none of these
// changes with it (review, 04.10)
const Lines = memo(function Lines({ casing, snapped }: Readonly<{ casing?: boolean; snapped?: string }>) {
  return (
    <g className={casing ? 'hv2-contour-casing' : 'hv2-contour-ink'}>
      {lines.map((line) => (
        <path
          key={line.id}
          d={pathOf(line)}
          data-line={line.id}
          data-kind={line.kind}
          data-snapped={dataFlag(snapped === line.id)}
        >
          {!casing && <title>{line.title}</title>}
        </path>
      ))}
    </g>
  );
});

type PhotoProps = Readonly<{ photo: HomeProofCase['photo'] }>;

export function ContourPhoto({ photo, detail }: PhotoProps & { detail: DetailId | null }) {
  const spot = detail && homeProofDetailSpots.find((entry) => entry.id === detail);
  return (
    <div className="hv2-contour-canvas">
      {/* The open node's ring on the photo too, «На фото»: the seam stands past it */}
      {spot && (
        <svg className="hv2-detail-onphoto" viewBox={`0 0 ${contourPhoto.width} ${contourPhoto.height}`} aria-hidden="true">
          <circle className="hv2-detail-onphoto-casing" cx={spot.ring[0]} cy={spot.ring[1]} r={spot.radius} />
          <circle cx={spot.ring[0]} cy={spot.ring[1]} r={spot.radius} />
        </svg>
      )}
      <picture>
        <source type="image/webp" srcSet={SRC_SET} sizes={SIZES} />
        <img src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} loading="lazy" decoding="async" draggable={false} />
      </picture>
    </div>
  );
}

export function ContourTrace({ photo }: PhotoProps) {
  return (
    <div className="hv2-contour-trace" aria-hidden="true" style={{ '--hv2-building': BUILDING_MASK } as CSSProperties}>
      <svg className="hv2-contour-ground" viewBox={`0 0 ${contourPhoto.width} ${contourPhoto.height}`}>
        <path d={GROUND_LINE} />
        <path className="hv2-contour-ground-hatch" d={GROUND_HATCH} />
      </svg>
      <picture>
        <source type="image/webp" srcSet={SRC_SET} sizes={SIZES} />
        <img src={photo.src} alt="" width={photo.width} height={photo.height} loading="lazy" decoding="async" draggable={false} />
      </picture>
    </div>
  );
}

export function ContourLines({ snapped }: Readonly<{ snapped?: string }>) {
  return (
    <svg
      className="hv2-contour-lines"
      viewBox={`0 0 ${contourPhoto.width} ${contourPhoto.height}`}
      role="img"
      aria-label={label}
    >
      {/* A thin dark casing under each copper line keeps it legible where it crosses the photo's light cladding */}
      <Lines casing snapped={snapped} />
      <Lines snapped={snapped} />
    </svg>
  );
}

export function HeldLine({ id }: Readonly<{ id: string }>) {
  const path = pathOf(lines.find((line) => line.id === id)!);
  return (
    <div className="hv2-contour-canvas" data-over="">
      <svg className="hv2-contour-held" viewBox={`0 0 ${contourPhoto.width} ${contourPhoto.height}`} aria-hidden="true">
        <path className="hv2-contour-held-casing" d={path} />
        <path d={path} />
      </svg>
    </div>
  );
}
