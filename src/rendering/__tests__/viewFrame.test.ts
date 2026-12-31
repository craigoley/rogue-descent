import { expect, it } from 'vitest';
import { aimHomeTop } from '../../input/aimHome';
import { CAMERA, SIM_DT, TOUCH, TUNING } from '../../utils/constants';
import { deadZoneFollow } from '../../utils/math';
import { fightLean, followDeadZone, viewBox } from '../viewFrame';

const width = 390;
const height = 844;

it('ROGUEDESCENT-T28 a running hero stays near the middle of an upright phone', () => {
  const { left, right } = viewBox(width, height);
  const deadZone = followDeadZone(width, height);
  const easing = 1 - Math.exp(-TUNING.camLerp * SIM_DT);
  const focus = { x: 0, y: 0 };
  const step = TUNING.maxSpeed * SIM_DT * Math.SQRT1_2;
  const pixelsPerTile = width / (right - left);
  let farthestPx = 0;

  for (let frame = 1; frame <= 120; frame++) {
    const heroX = frame * step;
    const heroY = -heroX;
    deadZoneFollow(focus.x, focus.y, heroX, heroY, deadZone, easing, focus);
    const offset = ((heroX - focus.x) - (heroY - focus.y)) * Math.SQRT1_2;
    farthestPx = Math.max(farthestPx, Math.abs(offset) * pixelsPerTile);
  }

  expect(farthestPx).toBeLessThanOrEqual(60);
  expect(right).toBeCloseTo(CAMERA.minHalfWidth);
});

it('ROGUEDESCENT-T28 the view leans toward an enemy at the side', () => {
  const { left, right } = viewBox(width, height);
  const heroX = 10;
  const heroY = 15;
  const sideDistance = 5;

  for (const side of [-1, 1]) {
    const offset = sideDistance * side * Math.SQRT1_2;
    const enemy = { active: true, x: heroX + offset, y: heroY - offset };
    const lean = fightLean(heroX, heroY, [enemy]);
    const enemyInView = sideDistance * side - lean;

    expect(lean).toBeCloseTo(side * CAMERA.fightLean);
    expect(enemyInView).toBeGreaterThan(left);
    expect(enemyInView).toBeLessThan(right);
  }
});

it('ROGUEDESCENT-T28 enemies on both sides keep the view on the hero', () => {
  const heroX = 10;
  const heroY = 15;
  const inactive = { active: false, x: heroX + 20, y: heroY };
  const left = { active: true, x: heroX, y: heroY + 3 };
  const right = { active: true, x: heroX + 3, y: heroY };
  const nearRight = { active: true, x: heroX + 1, y: heroY };

  expect(fightLean(heroX, heroY, [left, right, nearRight, inactive])).toBe(0);
  expect(fightLean(heroX, heroY, [inactive])).toBe(0);
  expect(fightLean(heroX, heroY, [nearRight])).toBeCloseTo(Math.SQRT1_2 / 2);
});

it('ROGUEDESCENT-T28 the hero stands higher on an upright phone', () => {
  const { top, bottom } = viewBox(width, height);
  const heroY = height * top / (top - bottom);
  const oldHeroY = height * (1 + CAMERA.frameBiasY) / 2;
  const ringTop = aimHomeTop(height) - TOUCH.range;

  expect(heroY).toBeGreaterThan(height / 2);
  expect(heroY).toBeLessThan(oldHeroY);
  expect(ringTop - heroY).toBeGreaterThan(0);
  expect(ringTop - heroY).toBeGreaterThan(ringTop - oldHeroY);
});

it('ROGUEDESCENT-T28 a wide screen is framed and followed as before', () => {
  for (const [w, h] of [[960, 600], [height, width], [600, 600]]) {
    const aspect = w / h;
    const halfHeight = Math.max(CAMERA.viewSize, CAMERA.minHalfWidth / aspect);
    const bias = CAMERA.frameBiasY * halfHeight;

    expect(viewBox(w, h)).toEqual({
      left: -halfHeight * aspect,
      right: halfHeight * aspect,
      top: halfHeight + bias,
      bottom: -halfHeight + bias,
    });
    expect(followDeadZone(w, h)).toBe(TUNING.deadZone);
  }
});
