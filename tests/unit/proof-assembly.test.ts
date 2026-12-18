import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILD_STEPS, scheduleAssembly } from '../../app/components/home-v2/proof-contour/assembly';
import { TOUR } from '../../app/components/home-v2/proof-contour/useTour';

describe('assembly during the first tour step', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function sheet() {
    const stage = { dataset: {} } as HTMLElement;
    const start = vi.fn();
    const finish = vi.fn();
    const play = (scrolling = false) => scheduleAssembly(stage, scrolling, start, finish);
    return { stage, start, finish, play };
  }

  it('waits for scrolling and completes all five steps before snow starts', () => {
    const { start, finish, play } = sheet();
    play(true);
    vi.advanceTimersByTime(449);
    expect(start).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(start).toHaveBeenCalledOnce();
    expect(BUILD_STEPS).toHaveLength(5);
    vi.advanceTimersByTime(4199);
    expect(finish).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(finish).toHaveBeenCalledOnce();
    expect(TOUR[0].hold).toBeGreaterThan(4650);
  });

  it('restarts without the first run ending the second early', () => {
    const { start, finish, play } = sheet();
    const cancel = play();
    vi.advanceTimersByTime(1000);
    cancel();
    play();
    vi.advanceTimersByTime(3200);
    expect(start).toHaveBeenCalledTimes(2);
    expect(finish).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(finish).toHaveBeenCalledOnce();
  });

  it('clears the previous highlight when replaying', () => {
    const { stage, play } = sheet();
    const cancel = play();
    vi.advanceTimersByTime(4300);
    expect(stage.dataset.nodesHint).toBe('');
    cancel();
    play();
    expect(stage.dataset.nodesHint).toBeUndefined();
    vi.runAllTimers();
    expect(stage.dataset.nodesHint).toBeUndefined();
  });

  it.each([0, 500, 4200, 4500])('leaves no pending work on unmount at %i ms', (elapsed) => {
    const { stage, play } = sheet();
    const cancel = play();
    if (elapsed) vi.advanceTimersByTime(elapsed);
    cancel();
    expect(vi.getTimerCount()).toBe(0);
    expect(stage.dataset.nodesHint).toBeUndefined();
  });
});
