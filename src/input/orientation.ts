/*
 * Pure maths for phone motion: from device axes (x towards the right edge, y towards
 * the top, as DeviceMotionEvent and DeviceOrientationEvent report them) to the
 * screen as the player sees it (x right, y down), whichever way the phone is turned.
 */

/**
 * Turns a device-axis vector into screen axes. `screenAngle` is
 * screen.orientation.angle in degrees: 90 when the phone is turned anticlockwise
 * (its top to the left), 270 when turned clockwise.
 */
export function deviceToScreen(dx: number, dy: number, screenAngle: number): [number, number] {
  const a = (screenAngle * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  // Rotate into the screen's y-up frame, then flip y to point down.
  const x = dx * c - dy * s;
  const yUp = dx * s + dy * c;
  return [x, -yUp];
}

/**
 * The direction gravity pulls across the screen, from DeviceOrientationEvent's beta
 * (front-back tilt) and gamma (left-right tilt), both in degrees. Returns the screen
 * vector (x right, y down); its length is how much of gravity lies in the screen's
 * plane (1 held upright, 0 lying flat).
 */
export function screenGravity(beta: number, gamma: number, screenAngle: number): [number, number] {
  const b = (beta * Math.PI) / 180;
  const g = (gamma * Math.PI) / 180;
  // Gravity in device axes is (cos β sin γ, −sin β, −cos β cos γ); keep the in-screen part.
  return deviceToScreen(Math.cos(b) * Math.sin(g), -Math.sin(b), screenAngle);
}

/** Tilt angle for Ball.tilt (radians from straight down, positive to the right). */
export function tiltAngle(sx: number, sy: number): number {
  return Math.atan2(sx, sy);
}
