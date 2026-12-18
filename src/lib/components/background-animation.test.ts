import { describe, expect, it } from 'vitest';
import { ACCELERATION, createStarField, MAX_INITIAL_Y, MAX_SPEED, MIN_Y, starsState } from './background-animation';
import type { Background } from '../types/Background';

// AS8
describe('Stars motion', () => {
  it('animates only when Stars motion is allowed, accelerates while recording, and slows when paused', () => {
    for (const motion of [true, false]) for (const recording of [true, false]) for (const hidden of [true, false]) for (const reduced of [true, false]) for (const paused of [true, false]) {
      const state = starsState('stars', motion, recording, hidden, reduced, paused);
      expect(state.canvas).toBe(true);
      expect(state.animate).toBe(motion && !hidden && !reduced);
      expect(state.speed).toBe(recording && !paused ? MAX_SPEED : 0);
    }
    expect(starsState('stars', true, true, false, false, false).speed).toBeGreaterThan(starsState('stars', true, false, false, false, false).speed);
    expect(starsState('stars', true, true, false, false, true).speed).toBe(0);
  });

  it('never keeps a star canvas for other pictures', () => {
    const others: Background[] = ['none', 'dawn', 'seaGlass', 'linen', { owned: 'abc123' }];
    for (const background of others) {
      expect(starsState(background, true, true, false, false)).toMatchObject({ canvas: false, animate: false });
    }
  });
});

describe('V1 3D starfield physics', () => {
  it('accelerates toward the camera while recording, then decelerates to gentle drift when paused', () => {
    let seed = 0.25;
    const rng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    const field = createStarField(200, rng);

    // Idle before recording: zero speed and zero movement.
    const initialY = field.positions[1];
    field.step(false);
    expect(field.animationSpeed).toBe(0);
    expect(field.positions[1]).toBe(initialY);

    // Recording: ramps animationSpeed up to MAX_SPEED and stars accelerate toward -Y.
    for (let i = 0; i < 12; i++) field.step(true);
    expect(field.animationSpeed).toBeCloseTo(MAX_SPEED, 5);
    const movingStars = Array.from(field.velocities).filter((v) => v > 0).length;
    expect(movingStars).toBe(field.count);

    // Pause: animationSpeed ramps down by ACCELERATION per frame to 0.
    field.step(false);
    expect(field.animationSpeed).toBeCloseTo(MAX_SPEED - ACCELERATION, 5);
    for (let i = 0; i < 10; i++) field.step(false);
    expect(field.animationSpeed).toBe(0);

    // After pausing, stars coast without further acceleration and reset to MAX_INITIAL_Y with v=0 past MIN_Y.
    const snapshotV = Float32Array.from(field.velocities);
    field.step(false);
    for (let i = 0; i < field.count; i++) {
      expect(field.velocities[i]).toBeLessThanOrEqual(snapshotV[i]);
    }
    // Fast stars eventually exit MIN_Y and stop at MAX_INITIAL_Y with velocity 0.
    field.positions[1] = MIN_Y - 1;
    field.velocities[0] = 2;
    field.step(false);
    expect(field.positions[1]).toBe(MAX_INITIAL_Y);
    expect(field.velocities[0]).toBe(0);
  });

  it('centers horizontal projection on centerX when provided and defaults to canvas midpoint', () => {
    const field = createStarField(1, () => 0.5);
    field.positions[0] = 0;
    field.positions[1] = 100;
    field.positions[2] = 1;

    const drawnX: number[] = [];
    const ctx = {
      clearRect: () => {},
      fillRect: (x: number, _y: number, w: number) => { drawnX.push(x + w / 2); },
      beginPath: () => {},
      arc: (x: number) => { drawnX.push(x); },
      fill: () => {},
      fillStyle: '',
      globalCompositeOperation: 'source-over',
    } as unknown as CanvasRenderingContext2D;

    field.draw(ctx, 1000, 600, 1);
    expect(drawnX.at(-1)).toBeCloseTo(500, 5);

    field.draw(ctx, 1000, 600, 1, 615);
    expect(drawnX.at(-1)).toBeCloseTo(615, 5);
  });
});
