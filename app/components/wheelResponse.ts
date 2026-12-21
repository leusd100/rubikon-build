// A precision wheel can send the same pixel stream as a trackpad. Respond to the
// gesture, keeping isolated notches, line/page scrolls and anchor glides unchanged.
export const DEFAULT_LERP = 0.18;
const CONTINUOUS_LERP = 0.26;
const SMALL_STEP_PX = 40;
const MAX_GAP_MS = 50;

type WheelSample = Pick<WheelEvent, 'deltaMode' | 'deltaY' | 'timeStamp'>;

export function createWheelResponse() {
  let lastSmallStep = -Infinity;
  return ({ deltaMode, deltaY, timeStamp }: WheelSample) => {
    const small = deltaMode === 0 && Math.abs(deltaY) <= SMALL_STEP_PX;
    const gap = timeStamp - lastSmallStep;
    lastSmallStep = small ? timeStamp : -Infinity;
    return small && gap >= 0 && gap <= MAX_GAP_MS ? CONTINUOUS_LERP : DEFAULT_LERP;
  };
}
