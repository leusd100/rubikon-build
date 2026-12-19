import { describe, expect, it } from 'vitest';
import { updateParticles } from '../../app/components/particles';

function particle(id: string) {
  return { id, x: 3, y: 4, vx: -2, vy: 1, age: 0, life: 2 };
}

describe('scene particles', () => {
  it('applies gravity before displacement and draws from the previous position', () => {
    const spark = particle('spark');
    updateParticles([spark], 0.5, 6, (current, x, y) => {
      expect(current).toBe(spark);
      expect([x, y]).toEqual([3, 4]);
      return true;
    });
    expect(spark).toMatchObject({ age: 0.5, x: 2, y: 6, vy: 4 });
  });

  it('skips expired particles and removes adjacent rejected ones without skipping survivors', () => {
    const particles = [particle('first'), particle('a'), particle('b'), particle('last'), { ...particle('expired'), age: 1 }];
    const drawn: string[] = [];
    updateParticles(particles, 1, 0, ({ id }) => {
      drawn.push(id);
      return id === 'first' || id === 'last';
    });
    expect(drawn).toEqual(['last', 'b', 'a', 'first']);
    expect(particles.map(({ id }) => id)).toEqual(['first', 'last']);
  });

  it('leaves particles emitted during a draw untouched until the next frame', () => {
    const particles = [particle('drop')];
    updateParticles(particles, 0.1, 0, () => {
      particles.push(particle('splash'));
      return false;
    });
    expect(particles).toEqual([particle('splash')]);
  });
});
