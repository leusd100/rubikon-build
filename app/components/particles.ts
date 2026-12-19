export type Particle = { x: number; y: number; vx: number; vy: number; age: number; life: number };

/** Advance in place, newest first. Draw from the previous position and retire expired
 * particles or those the scene no longer needs. New arrivals wait until the next frame. */
export function updateParticles<T extends Particle>(bits: T[], dt: number, gravity: number, each: (bit: T, px: number, py: number) => boolean) {
  for (let i = bits.length - 1; i >= 0; i--) {
    const bit = bits[i], px = bit.x, py = bit.y;
    bit.age += dt;
    bit.vy += gravity * dt;
    bit.x += bit.vx * dt;
    bit.y += bit.vy * dt;
    if (bit.age >= bit.life || !each(bit, px, py)) bits.splice(i, 1);
  }
}
