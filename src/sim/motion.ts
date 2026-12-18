/**
 * Gravity and falling speed. For now gravity always points down (+y);
 * M3 turns it into a vector that tilts and shakes with the ball.
 */

/** Speed a falling cell gains each tick, in cells per tick. */
export const GRAVITY = 0.15;
/** Fastest fall, in cells per tick. Kept small so nothing ever skips through a thin layer. */
export const MAX_FALL = 5;
/** Chance per tick that a heavier cell sinks one step through a lighter fluid below it. */
export const SINK_CHANCE = 0.5;
