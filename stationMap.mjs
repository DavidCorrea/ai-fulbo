/**
 * Soccer field layout — open pitch with goals on left and right.
 *
 * Containment: continuous 10px outer shell at world edges (nothing escapes).
 * Pitch extents: x ∈ [60, 1340], y ∈ [20, 700] (1280 × 680).
 * Goals: 200px-tall openings in 20px-thick sidelines, 30px-deep pockets
 * backed by the outer shell.
 */

/** @typedef {{ x: number; y: number; w: number; h: number }} Rect */

export const WORLD = { w: 1400, h: 756 };

export const PLAYER_RADIUS = 14;
export const BALL_RADIUS = 9;

/** @type {Rect[]} */
export const WALLS = [
  // Outer shell — continuous rectangle, prevents anything from leaving the world
  { x: 0, y: 0, w: 1400, h: 10 },
  { x: 0, y: 746, w: 1400, h: 10 },
  { x: 0, y: 0, w: 10, h: 756 },
  { x: 1390, y: 0, w: 10, h: 756 },

  // Top / bottom touchlines (thicken the pitch boundary to 20px total with the shell)
  { x: 60, y: 10, w: 1280, h: 10 },
  { x: 60, y: 700, w: 1280, h: 10 },

  // Left sideline (gap y 260–460 for goal)
  { x: 40, y: 10, w: 20, h: 250 },
  { x: 40, y: 460, w: 20, h: 250 },

  // Right sideline (gap y 260–460 for goal)
  { x: 1340, y: 10, w: 20, h: 250 },
  { x: 1340, y: 460, w: 20, h: 250 },

  // Left goal crossbars (connect sideline to outer shell)
  { x: 10, y: 250, w: 30, h: 10 },
  { x: 10, y: 460, w: 30, h: 10 },

  // Right goal crossbars
  { x: 1360, y: 250, w: 30, h: 10 },
  { x: 1360, y: 460, w: 30, h: 10 },
];

/** Which team scores when the ball enters this goal. */
export const GOALS = [
  { scoresForTeam: 1, rect: { x: 10, y: 260, w: 30, h: 200 } },
  { scoresForTeam: 0, rect: { x: 1360, y: 260, w: 30, h: 200 } },
];

export const BLUE_SPAWN = { x: 100, y: 80, w: 500, h: 560 };
export const RED_SPAWN = { x: 800, y: 80, w: 500, h: 560 };

export const FORMATION = [
  { x: 250, y: 360 },
  { x: 450, y: 240 },
  { x: 450, y: 480 },
];

export const BALL_START = { x: 700, y: 360 };
