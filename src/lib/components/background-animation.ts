import type { Background } from '../types/Background';

export type StarsState = { canvas: boolean; animate: boolean; speed: number };

// Ported directly from notes-assistant-electron/src/renderer/features/particles.js.
export const MAX_SPEED = 0.8;
export const ACCELERATION = 0.1;
export const PARTICLE_COUNT = 15000;
export const MAX_INITIAL_Y = 300;
export const MIN_Y = -200;
export const SPAWN_THRESHOLD = 0.3;
export const STAR_SIZE = 0.9;
export const STAR_COLOR = '#aaaaaa';
const NEAR_PLANE = 1;
const FAR_PLANE = 1000;
// PerspectiveCamera(60, aspect, 1, 1000) -> 1 / tan(30deg) = sqrt(3).
const FOV_TAN_INV = Math.sqrt(3);

// Theme R8: only Stars mounts the canvas. Its motion switch, a hidden window
// and macOS Reduce Motion all keep it still; active recording accelerates
// stars, and pausing or stopping lets them slow down and float gently.
export function starsState(
  background: Background,
  motion: boolean,
  recording: boolean,
  hidden: boolean,
  reducedMotion: boolean,
  paused = false,
): StarsState {
  const canvas = background === 'stars';
  return {
    canvas,
    animate: canvas && motion && !hidden && !reducedMotion,
    speed: recording && !paused ? MAX_SPEED : 0,
  };
}

export type StarField = {
  readonly count: number;
  readonly positions: Float32Array;
  readonly velocities: Float32Array;
  readonly accelerations: Float32Array;
  animationSpeed: number;
  step: (isAnimating: boolean, dt?: number) => void;
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number, dpr?: number, centerX?: number) => void;
};

function initializeParticle(
  positions: Float32Array,
  velocities: Float32Array,
  accelerations: Float32Array,
  index: number,
  isInitial: boolean,
  random: () => number,
) {
  const i = index / 3;
  // Keep the 1600-unit span (same density as V1) centered so wide windows never clip.
  positions[index] = random() * 1600 - 800;
  positions[index + 1] = isInitial ? random() * (MAX_INITIAL_Y - MIN_Y) + MIN_Y : MAX_INITIAL_Y;
  positions[index + 2] = random() * 1600 - 800;
  velocities[i] = 0;
  accelerations[i] = 0.02 + random() * 0.02;
}

export function createStarField(count = PARTICLE_COUNT, random = Math.random): StarField {
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count);
  const accelerations = new Float32Array(count);

  for (let i = 0; i < count * 3; i += 3) {
    initializeParticle(positions, velocities, accelerations, i, true, random);
  }

  const field: StarField = {
    count,
    positions,
    velocities,
    accelerations,
    animationSpeed: 0,
    step(isAnimating: boolean, dt = 1) {
      if (isAnimating && field.animationSpeed < MAX_SPEED) {
        field.animationSpeed = Math.min(MAX_SPEED, field.animationSpeed + ACCELERATION * dt);
      } else if (!isAnimating && field.animationSpeed > 0) {
        field.animationSpeed = Math.max(0, field.animationSpeed - ACCELERATION * dt);
      }

      const speed = field.animationSpeed;
      const spawnChance = speed > SPAWN_THRESHOLD ? (speed / MAX_SPEED) * 0.1 : 0;

      for (let i = 0; i < positions.length; i += 3) {
        const idx = i / 3;
        velocities[idx] += accelerations[idx] * speed * dt;
        positions[i + 1] -= velocities[idx] * dt;

        if (positions[i + 1] < MIN_Y) {
          if (random() < spawnChance) {
            initializeParticle(positions, velocities, accelerations, i, false, random);
          } else {
            positions[i + 1] = MAX_INITIAL_Y;
            velocities[idx] = 0;
          }
        }
      }
    },
    draw(ctx: CanvasRenderingContext2D, width: number, height: number, dpr = 1, centerX?: number) {
      ctx.clearRect(0, 0, width, height);
      if (width <= 0 || height <= 0) return;

      const cx = centerX !== undefined && Number.isFinite(centerX) ? centerX : width * 0.5;
      const halfH = height * 0.5;
      const focal = halfH * FOV_TAN_INV;
      const sizeScale = STAR_SIZE * halfH;
      const maxDiameter = 64 * dpr;
      const prevComposite = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = STAR_COLOR;
      const hasArc = typeof ctx.beginPath === 'function' && typeof ctx.arc === 'function' && typeof ctx.fill === 'function';

      for (let i = 0; i < positions.length; i += 3) {
        const y = positions[i + 1];
        if (y < NEAR_PLANE || y > FAR_PLANE) continue;
        const invY = 1 / y;
        const sx = cx + positions[i] * invY * focal;
        const sy = halfH - (positions[i + 2] - 1) * invY * focal;
        const diameter = Math.min(sizeScale * invY, maxDiameter);
        const radius = diameter * 0.5;
        if (sx + radius < 0 || sx - radius > width || sy + radius < 0 || sy - radius > height) continue;

        if (radius <= dpr || !hasArc) {
          ctx.fillRect(sx - radius, sy - radius, diameter, diameter);
        } else {
          ctx.beginPath();
          ctx.arc(sx, sy, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.globalCompositeOperation = prevComposite;
    },
  };

  return field;
}
