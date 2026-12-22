import { describe, expect, it } from 'vitest';
import { createWheelResponse } from '../../app/components/wheelResponse';

const sample = (timeStamp: number, deltaY = 8, deltaMode = 0) => ({ timeStamp, deltaY, deltaMode });

describe('wheel response', () => {
  it('follows fine pixel input through reversals and resets after a pause', () => {
    const response = createWheelResponse();
    expect(response(sample(0))).toBe(0.18);
    expect(response(sample(16, 0.5))).toBe(0.26);
    expect(response(sample(66, -40))).toBe(0.26);
    expect(response(sample(117))).toBe(0.18);
  });

  it.each([[120, 0], [-41, 0], [3, 1], [1, 2]])('keeps the default for %i units in mode %i', (delta, mode) => {
    const response = createWheelResponse();
    response(sample(0));
    expect(response(sample(10, delta, mode))).toBe(0.18);
    expect(response(sample(20))).toBe(0.18);
  });
});
