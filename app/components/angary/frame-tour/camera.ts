import type { StageSize, TourFocus } from '../../useDrawingTour';
import type { Box, Pt } from '../dimetric';
import { VIEW, clamp } from './sheet';

/** A step's camera: pushed in on its focus as far as `zoom`, eased back and moved over just enough to hold `box` whole —
 *  what a step names never leaves its window (03.10). The window is the picture's 720 × 440 over the zoom, kept inside
 *  the picture, as stageTransform keeps it. */
export function camera(focus: Pt, zoom: number, box: Box) {
  const [left, top, right, bottom] = [box[0] - 8, box[1] - 8, box[2] + 8, box[3] + 8];
  const z = Math.max(1, Math.min(zoom, VIEW.width / (right - left), VIEW.height / (bottom - top)));
  const [hw, hh] = [VIEW.width / 2 / z, VIEW.height / 2 / z];
  const at: Pt = [
    clamp(clamp(focus[0], right - hw, left + hw), hw, VIEW.width - hw),
    clamp(clamp(focus[1], bottom - hh, top + hh), hh, VIEW.height - hh),
  ];
  return { focus: at, zoom: z, view: [at[0] - hw, at[1] - hh, at[0] + hw, at[1] + hh] as Box };
}

/** What a step hands the stage: its camera without the window it was fitted to */
export const shot = ({ focus, zoom }: { focus: Pt; zoom: number }) => ({ focus, zoom });

/** The camera on the frame's window (10.10, QA). The drawing is fitted whole into its window (the svg's «meet»), so
 *  where the window is not the picture's 720 × 440 — a tablet's, taller or wider — the picture stands in it with bands
 *  beside it. The shared stageTransform assumes it covers the window, and there the nodes' close-ups came off centre
 *  (on 768 × 1024 «Опорний вузол» at 66 % across, the left half of the window empty). Here the picture's own scale and
 *  bands are taken in; the window, in the picture's units, is kept inside the picture where it is narrower than it,
 *  and centred on it where it is wider. Where the window is the picture's proportion this is stageTransform's own. */
export function frameStageTransform(size: StageSize | null, step: TourFocus | undefined) {
  if (!size || !step) return undefined;
  const { width, height } = size;
  const scale = Math.min(width / VIEW.width, height / VIEW.height);
  const [bandX, bandY] = [(width - VIEW.width * scale) / 2, (height - VIEW.height * scale) / 2];
  const half = [width / (2 * step.zoom * scale), height / (2 * step.zoom * scale)];
  const hold = (at: number, h: number, extent: number) => (h >= extent / 2 ? extent / 2 : clamp(at, h, extent - h));
  const fx = hold(step.focus[0], half[0], VIEW.width);
  const fy = hold(step.focus[1], half[1], VIEW.height);
  return `translate(${width / 2}px, ${height / 2}px) scale(${step.zoom}) translate(${-(bandX + fx * scale)}px, ${-(bandY + fy * scale)}px)`;
}
