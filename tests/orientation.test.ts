import { describe, expect, it } from 'vitest';
import { deviceToScreen, screenGravity, tiltAngle } from '../src/input/orientation';

function close([x, y]: [number, number], ex: number, ey: number): void {
  expect(x).toBeCloseTo(ex);
  expect(y).toBeCloseTo(ey);
}

describe('phone orientation to screen gravity', () => {
  it('held upright in portrait, gravity points down the screen', () => {
    close(screenGravity(90, 0, 0), 0, 1);
    expect(tiltAngle(...screenGravity(90, 0, 0))).toBeCloseTo(0);
  });

  it('lying flat, almost none of gravity is in the screen plane', () => {
    const [x, y] = screenGravity(0, 0, 0);
    expect(Math.hypot(x, y)).toBeCloseTo(0);
  });

  it('tipping the right edge down sends gravity to the right', () => {
    const [x, y] = screenGravity(45, 30, 0);
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(0);
    expect(tiltAngle(x, y)).toBeGreaterThan(0);
  });

  it('upside down, gravity points up the screen', () => {
    close(screenGravity(-90, 0, 0), 0, -1);
  });

  it('turns device axes into screen axes when the phone is in landscape', () => {
    // Portrait: device right is screen right, device top is screen up.
    close(deviceToScreen(1, 0, 0), 1, 0);
    close(deviceToScreen(0, 1, 0), 0, -1);
    // Turned anticlockwise (top to the left): device top is screen left, its right edge screen up.
    close(deviceToScreen(0, 1, 90), -1, 0);
    close(deviceToScreen(1, 0, 90), 0, -1);
    // Turned clockwise: device top is screen right.
    close(deviceToScreen(0, 1, 270), 1, 0);
  });

  it('in landscape, holding the phone upright still points gravity down the screen', () => {
    // Anticlockwise landscape held upright: the device's right edge is up, so gamma ≈ -90.
    const [x, y] = screenGravity(0, -90, 90);
    close([x, y], 0, 1);
  });
});
