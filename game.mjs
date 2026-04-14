import {
  BALL_RADIUS,
  BALL_START,
  FORMATION,
  GOALS,
  PLAYER_RADIUS,
  WALLS,
  WORLD,
} from "./stationMap.mjs";
import {
  overlapCircleRect,
  pointInRect,
  resolveCircleRect,
  segmentIntersectsRect,
} from "./collision.mjs";

const TICK_DT = 1 / 60;
const PLAYER_ACCEL = 0.18;
const PLAYER_ACCEL_SPRINT = 0.256;
const PLAYER_DAMPING = 0.96;
const BALL_DAMPING = 0.99;
const SCORE_PAUSE = 2.2;

/** Closest player within this distance is “on the ball” for tactics and passes. */
const ON_BALL_RADIUS = 46;
const BALL_WALL_BOUNCE = 0.5;
const BALL_PLAYER_BOUNCE = 0.5;
const PLAYER_BOUNCE = 0.5;
const KICK_IMPULSE = 5;

/** Rebuild pathing targets every N sim frames per stagger slot (spread across bots). */
const BOT_TACTICAL_PERIOD = 3;

// ── Learning constants ──────────────────────────────────────────────

const MOD_NUDGE = 0.03;
const MOD_MIN = 0.7;
const MOD_MAX = 1.3;
const HEAT_COLS = 14;
const HEAT_ROWS = 7;
const HEAT_CELL_W = WORLD.w / HEAT_COLS;
const HEAT_CELL_H = WORLD.h / HEAT_ROWS;
const HEAT_DECAY = 0.997;
const INTENT_LOG_SIZE = 6;
const MOMENTUM_DECAY = 0.998;
const MOMENTUM_BOOST = 0.12;
const MOMENTUM_MIN = 0.85;
const MOMENTUM_MAX = 1.2;
const ZONE_BIAS_NUDGE = 0.06;
const ZONE_BIAS_MIN = 0.5;
const ZONE_BIAS_MAX = 1.5;
const AFFINITY_NUDGE = 0.04;
const AFFINITY_MAX = 0.6;
const PAIR_AFFINITY_NUDGE = 0.08;
const PAIR_AFFINITY_MIN = 0.5;
const PAIR_AFFINITY_MAX = 1.5;
const TRANSITION_CAUTION_NUDGE = 0.04;
const TRANSITION_CAUTION_MIN = 0.7;
const TRANSITION_CAUTION_MAX = 1.3;

// ── Experience-based learning ────────────────────────────────────────

const EXP_ALPHA = 0.3;
const EXP_MIN_SAMPLES = 3;
const EXP_WEIGHT = 40;
const EXP_EXPLORE_INITIAL = 15;
const EXP_EXPLORE_HALF_LIFE = 900;
const EXP_LEARN_LOG_SIZE = 20;

const PITCH_X_MIN = 60;
const PITCH_X_MAX = 1340;
const PITCH_Y_MIN = 20;
const PITCH_Y_MAX = 700;
const PITCH_W = PITCH_X_MAX - PITCH_X_MIN;
const PITCH_H = PITCH_Y_MAX - PITCH_Y_MIN;
const SIT_COLS = 7;
const SIT_ROWS = 5;
const WALL_PROXIMITY_THRESHOLD = 65;
const POS_SAMPLE_INTERVAL = 30;
const CLEAN_SHEET_INTERVAL = 300;
const PENDING_ACTION_WINDOW = 180;

// ── Manager strategies ──────────────────────────────────────────────

const STRATEGIES = {
  balanced: {
    supportLead: 140,
    supportSpread: 120,
    supportWide: 190,
    anchorDepth: 0.7,
    pressureDistance: 60,
    pressureLateral: 25,
    coverBallWeight: 0.5,
    coverGoalWeight: 0.3,
    sweepIdleBlend: 0.18,
    transitionAttackLead: 90,
    transitionAttackSpread: 80,
    transitionDefendBlend: 0.55,
    shotRange: 220,
    passThreshold: 80,
    carrierRedirectBlock: 0.7,
    urgencySupport: 0.85,
    urgencySupportIdle: 0.5,
    urgencyAnchor: 0.3,
    urgencyAnchorAlert: 0.75,
    urgencyCover: 0.65,
    urgencyCoverAlert: 0.9,
    urgencyTransitionAttack: 0.65,
    urgencyTransitionDefend: 0.75,
    urgencySweepIdle: 0.3,
  },
  aggressive: {
    supportLead: 180,
    supportSpread: 150,
    supportWide: 220,
    anchorDepth: 0.5,
    pressureDistance: 35,
    pressureLateral: 15,
    coverBallWeight: 0.55,
    coverGoalWeight: 0.2,
    sweepIdleBlend: 0.28,
    transitionAttackLead: 130,
    transitionAttackSpread: 100,
    transitionDefendBlend: 0.4,
    shotRange: 300,
    passThreshold: 120,
    carrierRedirectBlock: 0.85,
    urgencySupport: 0.95,
    urgencySupportIdle: 0.7,
    urgencyAnchor: 0.5,
    urgencyAnchorAlert: 0.85,
    urgencyCover: 0.75,
    urgencyCoverAlert: 1.0,
    urgencyTransitionAttack: 0.85,
    urgencyTransitionDefend: 0.6,
    urgencySweepIdle: 0.4,
  },
  defensive: {
    supportLead: 100,
    supportSpread: 90,
    supportWide: 140,
    anchorDepth: 0.85,
    pressureDistance: 90,
    pressureLateral: 35,
    coverBallWeight: 0.45,
    coverGoalWeight: 0.4,
    sweepIdleBlend: 0.1,
    transitionAttackLead: 60,
    transitionAttackSpread: 55,
    transitionDefendBlend: 0.7,
    shotRange: 160,
    passThreshold: 50,
    carrierRedirectBlock: 0.6,
    urgencySupport: 0.75,
    urgencySupportIdle: 0.4,
    urgencyAnchor: 0.4,
    urgencyAnchorAlert: 0.85,
    urgencyCover: 0.7,
    urgencyCoverAlert: 0.95,
    urgencyTransitionAttack: 0.5,
    urgencyTransitionDefend: 0.9,
    urgencySweepIdle: 0.35,
  },
  counter_attack: {
    supportLead: 200,
    supportSpread: 160,
    supportWide: 240,
    anchorDepth: 0.8,
    pressureDistance: 50,
    pressureLateral: 20,
    coverBallWeight: 0.48,
    coverGoalWeight: 0.35,
    sweepIdleBlend: 0.12,
    transitionAttackLead: 160,
    transitionAttackSpread: 110,
    transitionDefendBlend: 0.65,
    shotRange: 260,
    passThreshold: 60,
    carrierRedirectBlock: 0.65,
    urgencySupport: 0.95,
    urgencySupportIdle: 0.55,
    urgencyAnchor: 0.35,
    urgencyAnchorAlert: 0.8,
    urgencyCover: 0.7,
    urgencyCoverAlert: 0.9,
    urgencyTransitionAttack: 0.9,
    urgencyTransitionDefend: 0.85,
    urgencySweepIdle: 0.3,
  },
  possession: {
    supportLead: 110,
    supportSpread: 130,
    supportWide: 170,
    anchorDepth: 0.6,
    pressureDistance: 70,
    pressureLateral: 30,
    coverBallWeight: 0.5,
    coverGoalWeight: 0.3,
    sweepIdleBlend: 0.2,
    transitionAttackLead: 75,
    transitionAttackSpread: 90,
    transitionDefendBlend: 0.5,
    shotRange: 180,
    passThreshold: 40,
    carrierRedirectBlock: 0.55,
    urgencySupport: 0.8,
    urgencySupportIdle: 0.45,
    urgencyAnchor: 0.35,
    urgencyAnchorAlert: 0.7,
    urgencyCover: 0.6,
    urgencyCoverAlert: 0.85,
    urgencyTransitionAttack: 0.6,
    urgencyTransitionDefend: 0.7,
    urgencySweepIdle: 0.3,
  },
};

const STRATEGY_NAMES = Object.keys(STRATEGIES);

function getTeamStrategy(managers, team) {
  return STRATEGIES[managers[team].strategy];
}

function nudgeMod(player, key, delta) {
  player.mods[key] = clamp(player.mods[key] + delta, MOD_MIN, MOD_MAX);
}

function createStats() {
  return {
    goalsLeft: 0, goalsCenter: 0, goalsRight: 0,
    concededLeft: 0, concededCenter: 0, concededRight: 0,
    possessionFrames: 0, totalFrames: 0,
  };
}

function createHeatMap() {
  return { counts: new Float32Array(HEAT_COLS * HEAT_ROWS), frame: 0 };
}

function heatMapRecord(hm, x, y, currentFrame) {
  if (currentFrame > hm.frame) {
    const elapsed = currentFrame - hm.frame;
    const decay = HEAT_DECAY ** elapsed;
    for (let i = 0; i < hm.counts.length; i++) hm.counts[i] *= decay;
    hm.frame = currentFrame;
  }
  const col = clamp(Math.floor(x / HEAT_CELL_W), 0, HEAT_COLS - 1);
  const row = clamp(Math.floor(y / HEAT_CELL_H), 0, HEAT_ROWS - 1);
  hm.counts[row * HEAT_COLS + col] += 1;
}

function heatMapRead(hm, col, row, currentFrame) {
  const elapsed = currentFrame - hm.frame;
  const decay = elapsed > 0 ? HEAT_DECAY ** elapsed : 1;
  return hm.counts[row * HEAT_COLS + col] * decay;
}

function goalZone(y) {
  if (y < 330) return "left";
  if (y > 390) return "right";
  return "center";
}

function createMods() {
  return {
    shotRange: 1, passThreshold: 1, pressureDistance: 1, sweepIdleBlend: 1, carrierCaution: 1, coverTightness: 1, anchorDepth: 1,
    momentum: 1,
    shotBias: { left: 1, center: 1, right: 1 },
    roleAffinity: {},
  };
}

function createPairAffinity(playerCount) {
  const m = {};
  for (let i = 0; i < playerCount; i++) {
    for (let j = 0; j < playerCount; j++) {
      if (i !== j) { m[i + "," + j] = 1; }
    }
  }
  return m;
}

function dirBucket(dx, dy) {
  return ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;
}

const DIR_ARROWS = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"];

function wallProximity(bx, by) {
  if (by - PITCH_Y_MIN < WALL_PROXIMITY_THRESHOLD) return 1;
  if (PITCH_Y_MAX - by < WALL_PROXIMITY_THRESHOLD) return 2;
  if (bx - PITCH_X_MIN < WALL_PROXIMITY_THRESHOLD) return 3;
  if (PITCH_X_MAX - bx < WALL_PROXIMITY_THRESHOLD) return 4;
  return 0;
}

function situationKey(player, ball, players) {
  const col = clamp(Math.floor((ball.x - PITCH_X_MIN) / PITCH_W * SIT_COLS), 0, SIT_COLS - 1);
  const row = clamp(Math.floor((ball.y - PITCH_Y_MIN) / PITCH_H * SIT_ROWS), 0, SIT_ROWS - 1);
  const wp = wallProximity(ball.x, ball.y);

  const eg = enemyGoalCenter(player.team);
  const goalDir = norm(eg.x - ball.x, eg.y - ball.y);

  let nearEnemyDist = 2;
  let nearEnemyAngle = 0;
  let mateAhead = 0;
  for (const p of players) {
    if (p.id === player.id) continue;
    if (p.team !== player.team) {
      const d = len(p.x - ball.x, p.y - ball.y);
      if (d < nearEnemyDist * 100 || nearEnemyDist === 2) {
        const bucket = d < 100 ? 0 : d < 250 ? 1 : 2;
        if (bucket < nearEnemyDist) {
          nearEnemyDist = bucket;
          const ex = p.x - ball.x;
          const ey = p.y - ball.y;
          const dot = ex * goalDir.x + ey * goalDir.y;
          const cross = ex * goalDir.y - ey * goalDir.x;
          nearEnemyAngle = dot > 0 ? (cross > 0 ? 0 : 1) : (cross > 0 ? 2 : 3);
        }
      }
    } else {
      const ahead = (p.x - ball.x) * goalDir.x + (p.y - ball.y) * goalDir.y;
      if (ahead > 60) mateAhead = 1;
    }
  }

  return col + "," + row + "," + wp + "," + nearEnemyAngle + "," + nearEnemyDist + "," + mateAhead;
}

function updateExperience(player, sitKey, action, reward, prefix) {
  const key = (prefix || "k") + ":" + sitKey + "," + action;
  if (!player.experience[key]) player.experience[key] = { n: 0, value: 0 };
  const e = player.experience[key];
  e.n += 1;
  e.value += EXP_ALPHA * (reward - e.value);
  if (player.learnLog.length >= EXP_LEARN_LOG_SIZE) player.learnLog.shift();
  player.learnLog.push({ frame: player._lastFrame || 0, sitKey, dir: action, reward, value: e.value, n: e.n });
}

function lookupExperience(player, sitKey, action, prefix) {
  const e = player.experience[(prefix || "k") + ":" + sitKey + "," + action];
  if (!e || e.n < EXP_MIN_SAMPLES) return 0;
  return e.value;
}

function recordPositional(player, prefix, sitKey, action, frame) {
  player.pendingActions[prefix] = { sitKey, action, frame };
}

function creditPendingActions(player, reward, frame, maxAge) {
  for (const prefix in player.pendingActions) {
    const pa = player.pendingActions[prefix];
    if (frame - pa.frame <= maxAge) {
      updateExperience(player, pa.sitKey, pa.action, reward, prefix);
    }
  }
}

function expBias(player, prefix, numBuckets, values) {
  if (!player._sitKey) return -1;
  let expSum = 0, weightSum = 0;
  for (let b = 0; b < numBuckets; b++) {
    const v = lookupExperience(player, player._sitKey, b, prefix);
    if (v > 0) { expSum += values[b] * v; weightSum += v; }
  }
  return weightSum > 0 ? expSum / weightSum : -1;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function len(ax, ay) {
  return Math.hypot(ax, ay);
}

function norm(ax, ay) {
  const l = len(ax, ay);
  if (l < 1e-6) return { x: 0, y: 0 };
  return { x: ax / l, y: ay / l };
}

function resolveDiscWalls(disc, radius, bounce, walls) {
  for (let iter = 0; iter < 3; iter++) {
    let any = false;
    for (const w of walls) {
      if (!overlapCircleRect(disc.x, disc.y, radius, w)) continue;
      any = true;
      const prevX = disc.x;
      const prevY = disc.y;
      const res = resolveCircleRect(disc.x, disc.y, radius, w);
      disc.x = res.x;
      disc.y = res.y;
      const dx = res.x - prevX;
      const dy = res.y - prevY;
      const d = len(dx, dy);
      if (d < 1e-6) continue;
      const nx = dx / d;
      const ny = dy / d;
      const vn = disc.vx * nx + disc.vy * ny;
      if (vn < 0) {
        disc.vx -= (1 + bounce) * vn * nx;
        disc.vy -= (1 + bounce) * vn * ny;
      }
    }
    if (!any) break;
  }
}

function randomInRect(rect) {
  return {
    x: rect.x + Math.random() * rect.w,
    y: rect.y + Math.random() * rect.h,
  };
}

export function findSpawnPosition(rect, walls, radius, tries = 14) {
  for (let i = 0; i < tries; i += 1) {
    const p = randomInRect(rect);
    let blocked = false;
    for (const w of walls) {
      if (overlapCircleRect(p.x, p.y, radius, w)) {
        blocked = true;
        break;
      }
    }
    if (!blocked) return p;
  }
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

function enemyGoalCenter(team) {
  const goal = GOALS.find((g) => g.scoresForTeam === team);
  return {
    x: goal.rect.x + goal.rect.w / 2,
    y: goal.rect.y + goal.rect.h / 2,
  };
}

function ownGoalCenter(team) {
  const goal = GOALS.find((g) => g.scoresForTeam !== team);
  return {
    x: goal.rect.x + goal.rect.w / 2,
    y: goal.rect.y + goal.rect.h / 2,
  };
}

function rotate(vx, vy, radians) {
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  return { x: vx * c - vy * s, y: vx * s + vy * c };
}

function pickMoveDir(px, py, tx, ty, walls, radius) {
  const base = norm(tx - px, ty - py);
  const angles = [0, 0.42, -0.42, 0.85, -0.85, 1.28, -1.28, 1.75, -1.75];
  let best = base;
  let bestScore = -1e9;
  const probe = 32;
  for (const a of angles) {
    const c = rotate(base.x, base.y, a);
    const nx = px + c.x * probe;
    const ny = py + c.y * probe;
    let blocked = false;
    for (const w of walls) {
      if (overlapCircleRect(nx, ny, radius, w)) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    const score = c.x * base.x + c.y * base.y;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  if (bestScore < 0.38) {
    for (let k = 0; k < 20; k += 1) {
      const ang = (k / 20) * Math.PI * 2;
      const c = { x: Math.cos(ang), y: Math.sin(ang) };
      const nx = px + c.x * probe;
      const ny = py + c.y * probe;
      let blocked = false;
      for (const w of walls) {
        if (overlapCircleRect(nx, ny, radius, w)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      const score = c.x * base.x + c.y * base.y;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
  }
  return best;
}

function lineOfSightClear(ax, ay, bx, by, walls) {
  for (const w of walls) {
    if (segmentIntersectsRect(ax, ay, bx, by, w)) return false;
  }
  return true;
}

function ballNearEdge(bx, by) {
  return bx < 105 || bx > WORLD.w - 105 || by < 65 || by > WORLD.h - 65;
}

function predictBallPosition(ball, ticks) {
  let x = ball.x, y = ball.y;
  let vx = ball.vx, vy = ball.vy;
  for (let i = 0; i < ticks; i++) {
    x += vx;
    y += vy;
    vx *= BALL_DAMPING;
    vy *= BALL_DAMPING;
  }
  return { x, y };
}

function blendSeparation(player, players, vx, vy, weight, referee) {
  let sx = 0;
  let sy = 0;
  for (const o of players) {
    if (o.id === player.id) continue;
    const dx = player.x - o.x;
    const dy = player.y - o.y;
    const d = len(dx, dy);
    if (d < 62 && d > 0.01) {
      const push = (62 - d) / 62;
      const ally = o.team === player.team ? 0.9 : 1.25;
      sx += (dx / d) * push * ally;
      sy += (dy / d) * push * ally;
    }
  }
  if (referee) {
    const dx = player.x - referee.x;
    const dy = player.y - referee.y;
    const d = len(dx, dy);
    if (d < 62 && d > 0.01) {
      const push = (62 - d) / 62;
      sx += (dx / d) * push * 1.1;
      sy += (dy / d) * push * 1.1;
    }
  }
  return norm(vx + sx * weight, vy + sy * weight);
}

function resolvePlayerCollisions(players, walls) {
  for (const p of players) {
    resolveDiscWalls(p, PLAYER_RADIUS, 0, walls);
  }
  const touchR = PLAYER_RADIUS * 2;
  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = len(dx, dy);
      if (d < 1e-5 || d >= touchR) continue;
      const nx = dx / d;
      const ny = dy / d;
      const overlap = (touchR - d) * 0.5;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
      const relVn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (relVn <= 0) continue;
      const imp = (1 + PLAYER_BOUNCE) * relVn * 0.5;
      a.vx -= imp * nx;
      a.vy -= imp * ny;
      b.vx += imp * nx;
      b.vy += imp * ny;
    }
  }
  for (const p of players) {
    resolveDiscWalls(p, PLAYER_RADIUS, 0, walls);
  }
}

function resolveRefereeCollisions(ref, players, ball, walls) {
  resolveDiscWalls(ref, PLAYER_RADIUS, 0, walls);

  const touchR = PLAYER_RADIUS * 2;
  for (const p of players) {
    const dx = p.x - ref.x;
    const dy = p.y - ref.y;
    const d = len(dx, dy);
    if (d < 1e-5 || d >= touchR) continue;
    const nx = dx / d;
    const ny = dy / d;
    const overlap = (touchR - d) * 0.5;
    ref.x -= nx * overlap;
    ref.y -= ny * overlap;
    p.x += nx * overlap;
    p.y += ny * overlap;
    const relVn = (ref.vx - p.vx) * nx + (ref.vy - p.vy) * ny;
    if (relVn <= 0) continue;
    const imp = (1 + PLAYER_BOUNCE) * relVn * 0.5;
    ref.vx -= imp * nx;
    ref.vy -= imp * ny;
    p.vx += imp * nx;
    p.vy += imp * ny;
  }

  const ballTouchR = PLAYER_RADIUS + BALL_RADIUS;
  const bdx = ball.x - ref.x;
  const bdy = ball.y - ref.y;
  const bd = len(bdx, bdy);
  if (bd > 1e-5 && bd < ballTouchR) {
    const nx = bdx / bd;
    const ny = bdy / bd;
    ball.x = ref.x + nx * ballTouchR;
    ball.y = ref.y + ny * ballTouchR;
    resolveDiscWalls(ball, BALL_RADIUS, 0, walls);

    let stuck = false;
    for (const w of walls) {
      if (overlapCircleRect(ball.x, ball.y, BALL_RADIUS, w)) {
        stuck = true;
        break;
      }
    }
    if (stuck) {
      resolveDiscWalls(ref, ballTouchR, 0, walls);
      ball.x = ref.x + nx * ballTouchR;
      ball.y = ref.y + ny * ballTouchR;
      resolveDiscWalls(ball, BALL_RADIUS, 0, walls);
    }

    const fdx = ball.x - ref.x;
    const fdy = ball.y - ref.y;
    const fd = len(fdx, fdy);
    const fnx = fd > 1e-5 ? fdx / fd : nx;
    const fny = fd > 1e-5 ? fdy / fd : ny;
    const relVn = (ball.vx - ref.vx) * fnx + (ball.vy - ref.vy) * fny;
    if (relVn < 0) {
      const impulse = -(1 + BALL_PLAYER_BOUNCE) * relVn;
      ball.vx += impulse * fnx;
      ball.vy += impulse * fny;
    }
  }

  resolveDiscWalls(ref, PLAYER_RADIUS, 0, walls);
}

/**
 * Closest player within `maxDist` of the ball, or null.
 * @param {Array<{ id: number; team: number; x: number; y: number }>} players
 */
export function closestPlayerToBallWithin(players, bx, by, maxDist) {
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    const d = len(p.x - bx, p.y - by);
    if (d > maxDist) continue;
    if (best === null || d < bestD - 0.35 || (Math.abs(d - bestD) <= 0.35 && p.id < best.id)) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/**
 * True if this player is the nearest teammate to the ball within strike range.
 */
export function playerHasBallPriority(player, players, ball) {
  if (player.stun > 0) return false;
  const d = len(player.x - ball.x, player.y - ball.y);
  if (d > ON_BALL_RADIUS) return false;
  let bestMateD = Infinity;
  for (const m of players) {
    if (m.team !== player.team) continue;
    const dm = len(m.x - ball.x, m.y - ball.y);
    if (dm < bestMateD) bestMateD = dm;
  }
  return d <= bestMateD + 1.5;
}

/**
 * One frame of “what this bot can see” about teammates, opponents, and the ball.
 * @param {{ id: number; team: number; x: number; y: number }} player
 * @param {Array<{ id: number; team: number; x: number; y: number }>} players
 * @param {{ x: number; y: number; vx: number; vy: number }} ball
 */
/**
 * Dynamic role assignment based on current game state.
 * Each team of 3 gets exactly one of three complementary roles.
 */
function affinityBonus(player, role) {
  return player.mods.roleAffinity[role] || 0;
}

function assignRole(player, players, ball, carrier) {
  const team = player.team;
  const mates = players.filter((p) => p.team === team);
  const eg = enemyGoalCenter(team);
  const og = ownGoalCenter(team);
  const ballSpeed = len(ball.vx, ball.vy);
  const contested = !carrier || ballSpeed > 1.47;

  if (contested) {
    const toGoal = norm(eg.x - ball.x, eg.y - ball.y);
    const byBall = mates.slice().sort((a, b) => {
      const da = len(a.x - ball.x, a.y - ball.y);
      const db = len(b.x - ball.x, b.y - ball.y);
      const na = da > 0.1 ? norm(ball.x - a.x, ball.y - a.y) : toGoal;
      const nb = db > 0.1 ? norm(ball.x - b.x, ball.y - b.y) : toGoal;
      const alignA = Math.max(na.x * toGoal.x + na.y * toGoal.y, 0);
      const alignB = Math.max(nb.x * toGoal.x + nb.y * toGoal.y, 0);
      const effA = da * (1 - alignA * 0.25) * (1 - affinityBonus(a, "chase") * 0.25);
      const effB = db * (1 - alignB * 0.25) * (1 - affinityBonus(b, "chase") * 0.25);
      return Math.abs(effA - effB) < 35 ? a.id - b.id : effA - effB;
    });
    const rank = byBall.findIndex((p) => p.id === player.id);
    if (rank === 0) return "chase";
    return rank === 1 ? "setup_attack" : "setup_defend";
  }

  if (carrier.team === team) {
    if (carrier.id === player.id) return "carrier";
    const goalDir = norm(eg.x - carrier.x, eg.y - carrier.y);
    const nonCarrier = mates.filter((p) => p.id !== carrier.id);
    nonCarrier.sort((a, b) => {
      const af = (a.x - carrier.x) * goalDir.x + (a.y - carrier.y) * goalDir.y + affinityBonus(a, "support") * 40;
      const bf = (b.x - carrier.x) * goalDir.x + (b.y - carrier.y) * goalDir.y + affinityBonus(b, "support") * 40;
      return bf - af;
    });
    return nonCarrier[0].id === player.id ? "support" : "anchor";
  }

  const ix = carrier.x + (og.x - carrier.x) * 0.3;
  const iy = carrier.y + (og.y - carrier.y) * 0.3;
  const byIntercept = mates.slice().sort((a, b) => {
    const da = len(a.x - ix, a.y - iy) * (1 - affinityBonus(a, "pressure") * 0.25);
    const db = len(b.x - ix, b.y - iy) * (1 - affinityBonus(b, "pressure") * 0.25);
    return Math.abs(da - db) < 1.5 ? a.id - b.id : da - db;
  });
  const dRank = byIntercept.findIndex((p) => p.id === player.id);
  if (dRank === 0) return "pressure";
  if (dRank === 1) return "cover";
  return "sweeper";
}

export function buildBotPerception(player, players, ball) {
  const teammates = players.filter((p) => p.team === player.team && p.id !== player.id);
  const enemies = players.filter((p) => p.team !== player.team);
  const carrier = closestPlayerToBallWithin(players, ball.x, ball.y, ON_BALL_RADIUS);
  const eg = enemyGoalCenter(player.team);
  const og = ownGoalCenter(player.team);

  const contestX = ball.x;
  const contestY = ball.y;
  const role = assignRole(player, players, ball, carrier);

  return {
    teammates,
    enemies,
    carrier,
    ball,
    enemyGoal: eg,
    ownGoal: og,
    contestX,
    contestY,
    role,
  };
}

/**
 * Cheap phase key: when this flips, cached bot targets must be recomputed.
 * Intentionally omits continuous ball position / speed — those change every frame while the ball
 * rolls and would invalidate tactics constantly (visible bot jitter).
 */
function botTacticalPhaseSig(ball, players) {
  const near = closestPlayerToBallWithin(players, ball.x, ball.y, ON_BALL_RADIUS);
  let sig = near ? near.id & 0x1f : 31;
  if (near) sig |= (near.team & 1) << 5;
  const spd = len(ball.vx, ball.vy);
  sig |= (spd > 1.58 ? 1 : 0) << 6;
  sig |= (spd > 3.67 ? 1 : 0) << 7;
  return sig;
}

function shouldRefreshBotTactical(player, ball, players, tacticalFrame) {
  if (!player.botCachedMove) return true;
  const sig = botTacticalPhaseSig(ball, players);

  if (sig !== player.botTacticalSig) {
    if (player.botReacting === undefined) {
      const distToBall = len(player.x - ball.x, player.y - ball.y);
      player.botReacting = Math.ceil(1 + Math.min(distToBall / 150, 4) + Math.random() * 3);
    }
    if (player.botReacting > 0) {
      player.botReacting--;
      return false;
    }
    player.botReacting = undefined;
    return true;
  }

  player.botReacting = undefined;
  return (tacticalFrame + player.id) % BOT_TACTICAL_PERIOD === 0;
}

// ── Role-based movement targets ─────────────────────────────────────

function carrierLaneTarget(player, perception, players, walls, strat) {
  const { enemyGoal, enemies, ball, teammates } = perception;
  const gx = enemyGoal.x;

  let gy = enemyGoal.y;
  const slot = findBestGoalSlot(ball.x, ball.y, enemies, gx, walls, player.mods.shotBias);
  if (slot) gy = slot.y;

  if (ballNearEdge(ball.x, ball.y)) {
    return { tx: ball.x, ty: ball.y, urgency: 1.0 };
  }

  const toGoal = norm(gx - ball.x, gy - ball.y);
  const dx = ball.x - player.x;
  const dy = ball.y - player.y;
  const distToBall = len(dx, dy);
  let alignment = 0;
  if (distToBall > 0.1) {
    const ptb = norm(dx, dy);
    alignment = ptb.x * toGoal.x + ptb.y * toGoal.y;
  }

  // Behind the ball and lined up — push through toward goal, steering around enemies
  if (distToBall < 60 && alignment > 0.4) {
    const perpDir = { x: -toGoal.y, y: toGoal.x };
    let blockWeight = 0;
    let blockLateral = 0;
    for (const e of enemies) {
      const ahead = (e.x - ball.x) * toGoal.x + (e.y - ball.y) * toGoal.y;
      if (ahead < 20 || ahead > 280) continue;
      const lateral = (e.x - ball.x) * perpDir.x + (e.y - ball.y) * perpDir.y;
      if (Math.abs(lateral) < 100) {
        const w = (100 - Math.abs(lateral)) / 100;
        blockWeight += w;
        blockLateral += lateral * w;
      }
    }
    let ty = gy;
    if (blockWeight > 0.3) {
      let steerSign = blockLateral > 0 ? -1 : 1;
      const steerAmount = Math.min(blockWeight * 80, 140);
      if (player._sitKey) {
        const dLeft = dirBucket(gx - ball.x, (gy - steerAmount) - ball.y);
        const dRight = dirBucket(gx - ball.x, (gy + steerAmount) - ball.y);
        const lv = lookupExperience(player, player._sitKey, dLeft, "d");
        const rv = lookupExperience(player, player._sitKey, dRight, "d");
        if (lv > rv + 0.1) steerSign = -1;
        else if (rv > lv + 0.1) steerSign = 1;
      }
      ty = clamp(gy + steerSign * steerAmount, 160, 560);
    }

    const effRedirect = strat.carrierRedirectBlock / player.mods.carrierCaution;
    if (blockWeight > effRedirect) {
      let bestMate = null;
      let bestGain = 0;
      const ballGoalDist = len(gx - ball.x, gy - ball.y);
      for (const mate of teammates) {
        if (!lineOfSightClear(ball.x, ball.y, mate.x, mate.y, walls)) continue;
        const gain = ballGoalDist - len(gx - mate.x, gy - mate.y);
        if (gain > bestGain) {
          bestGain = gain;
          bestMate = mate;
        }
      }
      if (bestMate) {
        return { tx: bestMate.x, ty: bestMate.y, urgency: 1.0 };
      }
    }

    return { tx: gx, ty, urgency: 1.0 };
  }

  return {
    tx: ball.x - toGoal.x * 28,
    ty: ball.y - toGoal.y * 28,
    urgency: 1.0,
  };
}

function supportRunTarget(player, perception, players, walls, strat, hm, frame) {
  const { carrier, enemyGoal, enemies, teammates, ball } = perception;
  if (ballNearEdge(ball.x, ball.y)) {
    const toGoal = norm(enemyGoal.x - ball.x, enemyGoal.y - ball.y);
    const perp = { x: -toGoal.y, y: toGoal.x };
    const side = player.y > ball.y ? 1 : -1;
    return {
      tx: ball.x + perp.x * side * 40,
      ty: ball.y + perp.y * side * 40,
      urgency: strat.urgencySupport,
    };
  }
  const gx = enemyGoal.x;
  const gy = enemyGoal.y;
  const fg = norm(gx - carrier.x, gy - carrier.y);
  const perp = { x: -fg.y, y: fg.x };
  const lead = strat.supportLead;
  const spread = strat.supportSpread;
  const wide = strat.supportWide;
  const candidates = [
    { x: carrier.x + fg.x * lead + perp.x * spread, y: carrier.y + fg.y * lead + perp.y * spread },
    { x: carrier.x + fg.x * lead, y: carrier.y + fg.y * lead },
    { x: carrier.x + fg.x * lead - perp.x * spread, y: carrier.y + fg.y * lead - perp.y * spread },
    { x: carrier.x + fg.x * 80 + perp.x * wide, y: carrier.y + fg.y * 80 + perp.y * wide },
    { x: carrier.x + fg.x * 80 - perp.x * wide, y: carrier.y + fg.y * 80 - perp.y * wide },
  ];
  let best = candidates[1];
  let bestScore = -Infinity;
  let bestIdx = 1;
  const carrierGoalDist = len(gx - carrier.x, gy - carrier.y);
  for (let ci = 0; ci < candidates.length; ci++) {
    const c = candidates[ci];
    const cx = clamp(c.x, 60, WORLD.w - 60);
    const cy = clamp(c.y, 60, WORLD.h - 60);
    const forwardGain = carrierGoalDist - len(gx - cx, gy - cy);
    let minEnemyDist = Infinity;
    for (const e of enemies) {
      const d = len(e.x - cx, e.y - cy);
      if (d < minEnemyDist) minEnemyDist = d;
    }
    const laneClear = lineOfSightClear(carrier.x, carrier.y, cx, cy, walls) ? 1 : 0;
    let minMateDist = Infinity;
    for (const m of teammates) {
      if (m.id === carrier.id) continue;
      const d = len(m.x - cx, m.y - cy);
      if (d < minMateDist) minMateDist = d;
    }
    const shotSlot = findBestGoalSlot(cx, cy, enemies, gx, walls);
    const shotBonus = shotSlot ? Math.min(shotSlot.openness, 180) * 0.7 : 0;
    const heatPenalty = hm ? heatAtPosition(hm, cx, cy, frame) * 12 : 0;
    let score =
      forwardGain * 1.2 +
      Math.min(minEnemyDist, 200) * 0.6 +
      laneClear * 120 +
      Math.min(minMateDist, 200) * 0.4 +
      shotBonus -
      len(player.x - cx, player.y - cy) * 0.12 -
      heatPenalty;
    if (player._sitKey) score += lookupExperience(player, player._sitKey, ci, "p") * EXP_WEIGHT;
    if (score > bestScore) {
      bestScore = score;
      best = { x: cx, y: cy };
      bestIdx = ci;
    }
  }
  if (player._sitKey) recordPositional(player, "p", player._sitKey, bestIdx, frame);
  const runDist = len(player.x - best.x, player.y - best.y);
  return { tx: best.x, ty: best.y, urgency: runDist > 100 ? strat.urgencySupport : strat.urgencySupportIdle };
}

function anchorSafetyTarget(player, perception, strat) {
  const { carrier, ownGoal, enemies } = perception;
  const og = ownGoal;
  let ad = clamp(strat.anchorDepth * player.mods.anchorDepth, 0.3, 0.95);
  const depthBucket = ad < 0.45 ? 0 : ad < 0.7 ? 1 : 2;
  player._anchorBucket = depthBucket;
  const preferred = expBias(player, "an", 3, [0.35, 0.55, 0.85]);
  if (preferred >= 0) ad = clamp(ad + (preferred - ad) * 0.3, 0.3, 0.95);
  const mx = carrier.x * (1 - ad) + og.x * ad;
  const my = carrier.y * (1 - ad) + og.y * ad;
  let nearestToGoal = null;
  let nearestDist = Infinity;
  for (const e of enemies) {
    const d = len(e.x - og.x, e.y - og.y);
    if (d < nearestDist) {
      nearestDist = d;
      nearestToGoal = e;
    }
  }
  let tx = mx;
  let ty = my;
  if (nearestToGoal) {
    tx = mx * 0.65 + nearestToGoal.x * 0.35;
    ty = my * 0.65 + nearestToGoal.y * 0.35;
  }
  return { tx, ty, urgency: nearestDist < 200 ? strat.urgencyAnchorAlert : strat.urgencyAnchor };
}

function pressureCarrierTarget(player, perception, strat) {
  const { ownGoal, ball } = perception;
  const distToBall = len(player.x - ball.x, player.y - ball.y);

  // Close enough to contest — go straight at the ball to dispossess
  if (distToBall < 80) {
    const og = ownGoal;
    const toOwnGoal = norm(og.x - ball.x, og.y - ball.y);
    return {
      tx: ball.x + toOwnGoal.x * 5,
      ty: ball.y + toOwnGoal.y * 5,
      urgency: 1.0,
    };
  }

  const predTicks = clamp(Math.floor(distToBall / 6), 0, 20);
  const pred = predictBallPosition(ball, predTicks);

  const toGoal = norm(ownGoal.x - pred.x, ownGoal.y - pred.y);
  const perp = { x: -toGoal.y, y: toGoal.x };
  let side = player.y > pred.y ? -1 : 1;
  const sideBucket = side < 0 ? 0 : 1;
  player._pressBucket = sideBucket;
  if (player._sitKey) {
    const v0 = lookupExperience(player, player._sitKey, 0, "x");
    const v1 = lookupExperience(player, player._sitKey, 1, "x");
    if (v0 > v1 + 0.1) side = -1;
    else if (v1 > v0 + 0.1) side = 1;
  }
  const effPressure = strat.pressureDistance * player.mods.pressureDistance;
  return {
    tx: pred.x + toGoal.x * effPressure + perp.x * side * strat.pressureLateral,
    ty: pred.y + toGoal.y * effPressure + perp.y * side * strat.pressureLateral,
    urgency: 1.0,
  };
}

function markReceiverTarget(player, perception, players, walls, strat, hm, frame) {
  const { carrier, ownGoal, enemies, ball } = perception;
  const og = ownGoal;
  const teammates = players.filter((p) => p.team === player.team);
  const receivers = enemies.filter((e) => e.id !== carrier.id);
  let target = null;
  let bestThreat = -Infinity;
  for (const e of receivers) {
    const goalDist = len(e.x - og.x, e.y - og.y);
    const hasLane = lineOfSightClear(carrier.x, carrier.y, e.x, e.y, walls);
    const canShoot = findBestGoalSlot(e.x, e.y, teammates, og.x, walls);
    const shootThreat = canShoot && canShoot.openness > 80 ? 150 : 0;
    const heatBonus = hm ? heatAtPosition(hm, e.x, e.y, frame) * 10 : 0;
    const threat = -goalDist + (hasLane ? 200 : 0) + shootThreat + heatBonus;
    if (threat > bestThreat) {
      bestThreat = threat;
      target = e;
    }
  }
  let tightness = player.mods.coverTightness;
  if (target) {
    const distToTarget = len(player.x - target.x, player.y - target.y);
    player._coverDistBucket = distToTarget < 60 ? 0 : distToTarget < 120 ? 1 : 2;
    const preferred = expBias(player, "cv", 3, [0.7, 1.0, 1.3]);
    if (preferred >= 0) tightness = clamp(tightness + (preferred - tightness) * 0.3, 0.5, 1.5);
  }
  const cw = strat.coverBallWeight / tightness;
  const gw = strat.coverGoalWeight / tightness;
  const tw = 1 - cw - gw;
  if (target) {
    // Position between the target and the ball to cut the passing lane
    const laneX = target.x * tw + ball.x * cw + og.x * gw;
    const laneY = target.y * tw + ball.y * cw + og.y * gw;
    return {
      tx: laneX,
      ty: laneY,
      urgency: bestThreat > 0 ? strat.urgencyCoverAlert : strat.urgencyCover,
    };
  }
  return {
    tx: carrier.x * 0.4 + og.x * 0.6,
    ty: carrier.y * 0.4 + og.y * 0.6,
    urgency: strat.urgencyCover,
  };
}

function goalSweepTarget(player, perception, strat) {
  const { ball, ownGoal } = perception;
  const og = ownGoal;
  const ballSpeed = len(ball.vx, ball.vy);
  if (ballSpeed > 0.3) {
    const ballDir = norm(ball.vx, ball.vy);
    const toOwnGoal = norm(og.x - ball.x, og.y - ball.y);
    if (ballDir.x * toOwnGoal.x + ballDir.y * toOwnGoal.y > 0.25) {
      const predTicks = clamp(Math.floor(len(og.x - ball.x, og.y - ball.y) / (ballSpeed * 2)), 5, 60);
      const pred = predictBallPosition(ball, predTicks);
      return {
        tx: og.x * 0.82 + pred.x * 0.18,
        ty: clamp(pred.y, 270, 450),
        urgency: 1.0,
      };
    }
  }
  const t = strat.sweepIdleBlend * player.mods.sweepIdleBlend;
  let ty = clamp(og.y * (1 - t) + ball.y * t, 270, 450);
  const yZone = clamp(Math.floor((ty - 270) / 45), 0, 3);
  player._sweeperZone = yZone;
  const preferred = expBias(player, "sw", 4, [292, 337, 382, 427]);
  if (preferred >= 0) ty = clamp(ty + (preferred - ty) * 0.3, 270, 450);
  return {
    tx: og.x * (1 - t) + ball.x * t,
    ty,
    urgency: strat.urgencySweepIdle,
  };
}

function looseBallChaseTarget(player, perception, players, walls) {
  const { ball, enemyGoal, enemies } = perception;
  const distToBall = len(player.x - ball.x, player.y - ball.y);
  const predTicks = clamp(Math.floor(distToBall / 5), 0, 30);
  const pred = predictBallPosition(ball, predTicks);

  if (ballNearEdge(ball.x, ball.y)) {
    return { tx: pred.x, ty: pred.y, urgency: 1.0 };
  }

  const gx = enemyGoal.x;
  const slot = findBestGoalSlot(pred.x, pred.y, enemies, gx, walls);
  const toGoalX = slot ? slot.x : enemyGoal.x;
  const toGoalY = slot ? slot.y : enemyGoal.y;
  const toGoal = norm(toGoalX - pred.x, toGoalY - pred.y);
  const dx = pred.x - player.x;
  const dy = pred.y - player.y;
  const dist = len(dx, dy);
  let alignment = 0;
  if (dist > 0.1) {
    const ptb = norm(dx, dy);
    alignment = ptb.x * toGoal.x + ptb.y * toGoal.y;
  }

  // Check if any enemy is closer to the ball than us
  let nearestEnemyToBall = Infinity;
  for (const e of enemies) {
    const d = len(e.x - ball.x, e.y - ball.y);
    if (d < nearestEnemyToBall) nearestEnemyToBall = d;
  }
  const uncontested = nearestEnemyToBall > distToBall + 30;

  // Close and reasonably lined up — sprint through the ball toward goal
  if (dist < 60 && alignment > 0.3) {
    return { tx: pred.x + toGoal.x * 100, ty: pred.y + toGoal.y * 100, urgency: 1.0 };
  }

  // Uncontested — don't bother circling, just run through the ball
  if (uncontested && dist < 80) {
    return { tx: pred.x + toGoal.x * 80, ty: pred.y + toGoal.y * 80, urgency: 1.0 };
  }

  // Contested and far — circle behind the ball to approach from the right angle
  let offsetX = -toGoal.x;
  let offsetY = -toGoal.y;
  const approachDir = dirBucket(pred.x - player.x, pred.y - player.y);
  player._looseBucket = approachDir;
  if (player._sitKey) {
    let bestDir = approachDir, bestVal = lookupExperience(player, player._sitKey, approachDir, "lb");
    for (let d = 0; d < 8; d++) {
      const v = lookupExperience(player, player._sitKey, d, "lb");
      if (v > bestVal) { bestVal = v; bestDir = d; }
    }
    if (bestVal > 0 && bestDir !== approachDir) {
      const ang = bestDir * (Math.PI / 4);
      offsetX = -Math.cos(ang);
      offsetY = -Math.sin(ang);
    }
  }
  const offset = Math.min(dist * 0.3, 24);
  return {
    tx: pred.x + offsetX * offset,
    ty: pred.y + offsetY * offset,
    urgency: 1.0,
  };
}

function transitionAttackTarget(player, perception, players, walls, strat, tc) {
  const { ball, enemyGoal, enemies } = perception;
  if (ballNearEdge(ball.x, ball.y)) {
    const toGoal = norm(enemyGoal.x - ball.x, enemyGoal.y - ball.y);
    const perp = { x: -toGoal.y, y: toGoal.x };
    const side = player.y > ball.y ? 1 : -1;
    return {
      tx: ball.x + perp.x * side * 50,
      ty: ball.y + perp.y * side * 50,
      urgency: strat.urgencyTransitionAttack,
    };
  }
  const fg = norm(enemyGoal.x - ball.x, enemyGoal.y - ball.y);
  const perp = { x: -fg.y, y: fg.x };
  const side = player.id % 2 === 0 ? 1 : -1;
  const lead = strat.transitionAttackLead / (tc || 1);
  const spread = strat.transitionAttackSpread / (tc || 1);

  const candidates = [
    { x: ball.x + fg.x * lead + perp.x * side * spread, y: ball.y + fg.y * lead + perp.y * side * spread },
    { x: ball.x + fg.x * lead - perp.x * side * spread, y: ball.y + fg.y * lead - perp.y * side * spread },
    { x: ball.x + fg.x * lead * 1.3, y: ball.y + fg.y * lead * 1.3 },
  ];

  let best = candidates[0];
  let bestScore = -Infinity;
  let bestIdx = 0;
  const gx = enemyGoal.x;
  for (let ci = 0; ci < candidates.length; ci++) {
    const c = candidates[ci];
    const cx = clamp(c.x, 60, WORLD.w - 60);
    const cy = clamp(c.y, 60, WORLD.h - 60);
    let minEnemyDist = Infinity;
    for (const e of enemies) {
      const d = len(e.x - cx, e.y - cy);
      if (d < minEnemyDist) minEnemyDist = d;
    }
    const passLane = lineOfSightClear(ball.x, ball.y, cx, cy, walls) ? 100 : 0;
    const shotSlot = findBestGoalSlot(cx, cy, enemies, gx, walls);
    const shotBonus = shotSlot ? Math.min(shotSlot.openness, 180) * 0.6 : 0;
    const forwardGain = len(gx - ball.x, gx - ball.y) - len(gx - cx, gx - cy);
    let score = forwardGain * 0.8 + Math.min(minEnemyDist, 150) * 0.5 + passLane + shotBonus;
    if (player._sitKey) score += lookupExperience(player, player._sitKey, ci, "ta") * EXP_WEIGHT;
    if (score > bestScore) {
      bestScore = score;
      best = { x: cx, y: cy };
      bestIdx = ci;
    }
  }
  if (player._sitKey) recordPositional(player, "ta", player._sitKey, bestIdx, player._lastFrame);

  return {
    tx: best.x,
    ty: best.y,
    urgency: strat.urgencyTransitionAttack,
  };
}

function transitionDefendTarget(player, perception, strat, tc) {
  const { ball, ownGoal } = perception;
  let d = clamp(strat.transitionDefendBlend * (tc || 1), 0.15, 0.9);
  const tdBucket = d < 0.4 ? 0 : d < 0.65 ? 1 : 2;
  player._transDefBucket = tdBucket;
  const preferred = expBias(player, "td", 3, [0.25, 0.5, 0.8]);
  if (preferred >= 0) d = clamp(d + (preferred - d) * 0.3, 0.15, 0.9);
  if (ballNearEdge(ball.x, ball.y)) {
    const edgeD = Math.max(d - 0.15, 0.2);
    return {
      tx: ball.x * (1 - edgeD) + ownGoal.x * edgeD,
      ty: ball.y * (1 - edgeD) + ownGoal.y * edgeD,
      urgency: strat.urgencyTransitionDefend,
    };
  }
  return {
    tx: ball.x * (1 - d) + ownGoal.x * d,
    ty: ball.y * (1 - d) + ownGoal.y * d,
    urgency: strat.urgencyTransitionDefend,
  };
}

// ── Main movement dispatcher ────────────────────────────────────────

function approachBallToward(player, ball, targetX, targetY) {
  const toward = norm(targetX - ball.x, targetY - ball.y);
  const dx = ball.x - player.x;
  const dy = ball.y - player.y;
  const d = len(dx, dy);
  let aligned = 0;
  if (d > 0.1) {
    const ptb = norm(dx, dy);
    aligned = ptb.x * toward.x + ptb.y * toward.y;
  }
  let tx, ty;
  if (d < 55 && aligned > 0.35) {
    // Sprint well past the ball so the bot hits it at full speed
    tx = ball.x + toward.x * 100;
    ty = ball.y + toward.y * 100;
  } else {
    tx = ball.x - toward.x * 35;
    ty = ball.y - toward.y * 35;
  }
  return {
    tx: clamp(tx, 50, WORLD.w - 50),
    ty: clamp(ty, 25, WORLD.h - 25),
    urgency: 1.0,
  };
}

/**
 * Find the best open slot across the goal mouth (y 265–455).
 * Returns { x, y, openness } where openness is the minimum defender distance
 * at the best slot, or null if no slot has line-of-sight.
 */
function findBestGoalSlot(bx, by, enemies, goalX, walls, shotBias) {
  let bestSlot = null;
  let bestOpen = -Infinity;
  for (let sy = 270; sy <= 450; sy += 15) {
    if (!lineOfSightClear(bx, by, goalX, sy, walls)) continue;
    let minED = Infinity;
    for (const e of enemies) {
      const d = len(e.x - goalX, e.y - sy);
      if (d < minED) minED = d;
    }
    let openness = minED;
    if (shotBias) {
      const zone = goalZone(sy);
      openness *= shotBias[zone];
    }
    if (openness > bestOpen) {
      bestOpen = openness;
      bestSlot = { x: goalX, y: sy, openness: minED };
    }
  }
  return bestSlot;
}

/**
 * Score how good a teammate is as a pass target — considers their distance
 * to goal, whether they have a clear shot, and how open they are.
 */
function scorePassTarget(mate, bx, by, goalDist, eg, enemies, walls, passerId, pairAff) {
  if (!lineOfSightClear(bx, by, mate.x, mate.y, walls)) return -Infinity;
  const mateGoalDist = len(eg.x - mate.x, eg.y - mate.y);
  const gain = goalDist - mateGoalDist;

  let minEnemyDist = Infinity;
  for (const e of enemies) {
    const d = len(e.x - mate.x, e.y - mate.y);
    if (d < minEnemyDist) minEnemyDist = d;
  }

  const mateCanShoot = findBestGoalSlot(mate.x, mate.y, enemies, eg.x, walls);
  const shootBonus = mateCanShoot ? Math.min(mateCanShoot.openness, 200) * 0.6 : 0;

  const affinity = pairAff ? (pairAff[passerId + "," + mate.id] || 1) : 1;

  return (gain + Math.min(minEnemyDist, 150) * 0.5 + shootBonus) * affinity;
}

function checkShotPassReflex(player, players, ball, walls, strat, pairAff, simTacticalFrame) {
  const eg = enemyGoalCenter(player.team);
  const distToBall = len(player.x - ball.x, player.y - ball.y);
  if (distToBall >= 60) return null;

  const goalDist = len(eg.x - ball.x, eg.y - ball.y);
  const enemies = players.filter((p) => p.team !== player.team);

  const bestSlot = findBestGoalSlot(ball.x, ball.y, enemies, eg.x, walls, player.mods.shotBias);

  const effShotRange = strat.shotRange * player.mods.shotRange;
  const effPassThreshold = strat.passThreshold * player.mods.passThreshold;

  const sitKey = situationKey(player, ball, players);
  const exploreFactor = EXP_EXPLORE_INITIAL * Math.pow(0.5, simTacticalFrame / EXP_EXPLORE_HALF_LIFE);

  let shotScore = -Infinity;
  if (bestSlot) {
    const proximityBonus = Math.max(0, effShotRange - goalDist) * 0.5;
    shotScore = Math.min(bestSlot.openness, 200) + proximityBonus;
    const shotDir = dirBucket(bestSlot.x - ball.x, bestSlot.y - ball.y);
    shotScore += lookupExperience(player, sitKey, shotDir) * EXP_WEIGHT;
    shotScore += (Math.random() - 0.3) * exploreFactor;
  }

  const teammates = players.filter((p) => p.team === player.team && p.id !== player.id);
  let bestMate = null;
  let passScore = -Infinity;
  for (const mate of teammates) {
    let score = scorePassTarget(mate, ball.x, ball.y, goalDist, eg, enemies, walls, player.id, pairAff);
    if (score > -Infinity) {
      const passDir = dirBucket(mate.x - ball.x, mate.y - ball.y);
      score += lookupExperience(player, sitKey, passDir) * EXP_WEIGHT;
      score += (Math.random() - 0.3) * exploreFactor;
    }
    if (score > passScore) {
      passScore = score;
      bestMate = mate;
    }
  }
  const mateHasShot = bestMate && findBestGoalSlot(bestMate.x, bestMate.y, enemies, eg.x, walls);
  const passThresh = mateHasShot ? effPassThreshold * 0.5 : effPassThreshold;
  const passViable = bestMate && passScore > passThresh && passScore > 0;

  if (shotScore > -Infinity && (!passViable || shotScore >= passScore)) {
    const move = approachBallToward(player, ball, bestSlot.x, bestSlot.y);
    player.botIntent = { type: "shoot", tx: bestSlot.x, ty: bestSlot.y, openness: bestSlot.openness };
    return move;
  }

  if (passViable) {
    const move = approachBallToward(player, ball, bestMate.x, bestMate.y);
    player.botIntent = { type: "pass", tx: bestMate.x, ty: bestMate.y };
    return move;
  }

  return null;
}

function heatAtPosition(hm, x, y, frame) {
  const col = clamp(Math.floor(x / HEAT_CELL_W), 0, HEAT_COLS - 1);
  const row = clamp(Math.floor(y / HEAT_CELL_H), 0, HEAT_ROWS - 1);
  return heatMapRead(hm, col, row, frame);
}

function decideBotMoveTarget(player, perception, players, walls, strat, managers, frame) {
  const hm = managers[1 - player.team].heatMap;
  const tc = managers[player.team].transitionCaution;
  player._sitKey = situationKey(player, perception.ball, players);
  let result;
  switch (perception.role) {
    case "carrier":
      result = carrierLaneTarget(player, perception, players, walls, strat);
      break;
    case "support":
      result = supportRunTarget(player, perception, players, walls, strat, hm, frame);
      break;
    case "anchor":
      result = anchorSafetyTarget(player, perception, strat);
      break;
    case "pressure":
      result = pressureCarrierTarget(player, perception, strat);
      break;
    case "cover":
      result = markReceiverTarget(player, perception, players, walls, strat, hm, frame);
      break;
    case "sweeper":
      result = goalSweepTarget(player, perception, strat);
      break;
    case "chase":
      result = looseBallChaseTarget(player, perception, players, walls);
      break;
    case "setup_attack":
      result = transitionAttackTarget(player, perception, players, walls, strat, tc);
      break;
    case "setup_defend":
      result = transitionDefendTarget(player, perception, strat, tc);
      break;
    default:
      result = { tx: perception.enemyGoal.x, ty: perception.enemyGoal.y, urgency: 0.3 };
  }
  let { tx, ty } = result;
  const { urgency } = result;
  tx = clamp(tx, 50, WORLD.w - 50);
  ty = clamp(ty, 25, WORLD.h - 25);
  return { tx, ty, urgency };
}

function updateBotIntent(player, players, ball, walls, tacticalFrame, managers, pairAff, referee) {
  const strat = getTeamStrategy(managers, player.team);
  if (shouldRefreshBotTactical(player, ball, players, tacticalFrame)) {
    player.botTacticalSig = botTacticalPhaseSig(ball, players);
    const perception = buildBotPerception(player, players, ball);
    const move = decideBotMoveTarget(player, perception, players, walls, strat, managers, tacticalFrame);
    player.botCachedMove = move;
    player.role = perception.role;
  }

  const reflex = checkShotPassReflex(player, players, ball, walls, strat, pairAff, tacticalFrame);
  const move = reflex || player.botCachedMove;
  if (!reflex) player.botIntent = null;
  let dir = pickMoveDir(player.x, player.y, move.tx, move.ty, walls, PLAYER_RADIUS);
  const sepWeight = playerHasBallPriority(player, players, ball) ? 2 : 3.5;
  dir = blendSeparation(player, players, dir.x, dir.y, sepWeight, referee);

  const effUrgency = clamp(move.urgency * player.mods.momentum, 0, 1);
  const baseAccel = PLAYER_ACCEL + (PLAYER_ACCEL_SPRINT - PLAYER_ACCEL) * effUrgency;
  const dist = len(move.tx - player.x, move.ty - player.y);
  const arrival = (effUrgency < 0.9 && dist < 30) ? dist / 30 : 1;
  const stunMul = player.stun > 0 ? 0.35 : 1;
  player.vx += dir.x * baseAccel * arrival * stunMul;
  player.vy += dir.y * baseAccel * arrival * stunMul;
}

function pickStrategy(scoreDiff, ballX, ownGoalX, stats) {
  const ballInOwnHalf = Math.abs(ballX - ownGoalX) < WORLD.w * 0.35;

  // Possession-aware: if dominating possession (>65%), lean toward possession/aggressive
  const posPct = stats.totalFrames > 120 ? stats.possessionFrames / stats.totalFrames : 0.5;
  // Conceding heavily? tighten up regardless of score
  const totalConceded = stats.concededLeft + stats.concededCenter + stats.concededRight;

  if (scoreDiff >= 2) return "defensive";
  if (scoreDiff <= -2) return totalConceded > 3 ? "defensive" : "aggressive";
  if (scoreDiff === 1) return ballInOwnHalf ? "defensive" : "possession";
  if (scoreDiff === -1) return ballInOwnHalf ? "counter_attack" : "aggressive";
  if (posPct > 0.65) return "possession";
  if (posPct < 0.35) return "counter_attack";
  return "balanced";
}

// ── Manager zone ────────────────────────────────────────────────────

const MGR_TECH_AREA = [
  { xMin: 340, xMax: 560, yMin: 706, yMax: 750 },
  { xMin: 840, xMax: 1060, yMin: 706, yMax: 750 },
];
const MGR_RETARGET_MIN = 60;
const MGR_RETARGET_MAX = 180;
const MGR_ACCEL = 0.12;
const MGR_DAMPING = 0.92;

// ── Referee ─────────────────────────────────────────────────────────

const REF_ACCEL = 0.18;
const REF_DAMPING = 0.96;

function pushReaction(mgr, type, intensity, reason) {
  if (mgr.reaction && mgr.reaction.timer > 0 && mgr.reaction.intensity >= intensity) return;
  mgr.reaction = { type, intensity, timer: Math.floor(40 + intensity * 50), reason: reason || "" };
  mgr.retargetTimer = 0;
}

function inThird(team, ballX, which) {
  const eg = enemyGoalCenter(team);
  const og = ownGoalCenter(team);
  const fieldLen = Math.abs(eg.x - og.x);
  const ref = which === "attack" ? eg.x : og.x;
  return Math.abs(ballX - ref) < fieldLen * 0.35;
}

function computeActiveZone(mgr, scores, ball) {
  const tech = MGR_TECH_AREA[mgr.team];
  const techW = tech.xMax - tech.xMin;
  const diff = scores[mgr.team] - scores[1 - mgr.team];
  const ogx = ownGoalCenter(mgr.team).x;
  const egx = enemyGoalCenter(mgr.team).x;
  const ballPct = clamp((ball.x - ogx) / (egx - ogx), 0, 1);

  // How much of the technical area to use (0.35 = calm, 1.0 = full)
  let usage = 0.55;
  if (diff <= -2) usage = 1.0;
  else if (diff === -1) usage = 0.75;
  else if (diff >= 2) usage = 0.35;

  const halfUsed = (techW * usage) / 2;

  // Bias the center within the tech area based on ball position
  // Ball in own half → shift toward own-goal end; ball in opponent half → shift toward midfield end
  const midfield = mgr.team === 0 ? 1 : 0;
  const ownGoalEnd = mgr.team === 0 ? 0 : 1;
  const bias = ballPct * midfield + (1 - ballPct) * ownGoalEnd;
  const center = tech.xMin + techW * clamp(0.3 + bias * 0.4, 0.25, 0.75);

  const xMin = clamp(center - halfUsed, tech.xMin, tech.xMax);
  const xMax = clamp(center + halfUsed, tech.xMin, tech.xMax);

  return { xMin, xMax, yMin: tech.yMin, yMax: tech.yMax };
}

function managerPaceSpeed(mgr, scores, celebrating) {
  if (celebrating) {
    return mgr.team === celebrating.team ? 2.0 : 2.5;
  }
  const diff = scores[mgr.team] - scores[1 - mgr.team];
  let base;
  if (diff <= -2) base = 1.6;
  else if (diff === -1) base = 1.2;
  else if (diff >= 2) base = 0.5;
  else base = 0.85;
  if (mgr.reaction && mgr.reaction.timer > 0) {
    const mult = mgr.reaction.type === "negative"
      ? 1 + mgr.reaction.intensity * 0.6
      : 1 + mgr.reaction.intensity * 0.4;
    base = Math.min(base * mult, 2.5);
  }
  return base;
}

function updateManagerMovement(mgr, scores, ball, celebrating) {
  const tech = MGR_TECH_AREA[mgr.team];
  const zone = computeActiveZone(mgr, scores, ball);
  mgr.zone = zone;

  if (mgr.reaction && mgr.reaction.timer > 0) {
    mgr.reaction.timer -= 1;
  }

  const reacting = mgr.reaction && mgr.reaction.timer > 0;

  mgr.retargetTimer -= 1;
  if (mgr.retargetTimer <= 0 || mgr.tx < zone.xMin || mgr.tx > zone.xMax || mgr.ty < zone.yMin || mgr.ty > zone.yMax) {
    mgr.tx = zone.xMin + Math.random() * (zone.xMax - zone.xMin);
    if (celebrating && mgr.team === celebrating.team) {
      mgr.ty = zone.yMin;
    } else if (reacting && mgr.reaction.type === "negative") {
      mgr.ty = zone.yMin + Math.random() * (zone.yMax - zone.yMin) * 0.3;
    } else {
      mgr.ty = zone.yMin + Math.random() * (zone.yMax - zone.yMin);
    }
    if (celebrating) {
      mgr.retargetTimer = Math.floor(15 + Math.random() * 25);
    } else if (reacting) {
      mgr.retargetTimer = Math.floor(25 + Math.random() * 35);
    } else {
      const speed = managerPaceSpeed(mgr, scores);
      const interval = MGR_RETARGET_MIN + Math.random() * (MGR_RETARGET_MAX - MGR_RETARGET_MIN);
      mgr.retargetTimer = Math.floor(interval / speed);
    }
  }

  const dx = mgr.tx - mgr.x;
  const dy = mgr.ty - mgr.y;
  const d = len(dx, dy);
  if (d > 2) {
    const speed = managerPaceSpeed(mgr, scores, celebrating);
    const n = norm(dx, dy);
    const arrival = d < 15 ? d / 15 : 1;
    mgr.vx += n.x * MGR_ACCEL * speed * arrival;
    mgr.vy += n.y * MGR_ACCEL * speed * arrival;
  }
  mgr.vx *= MGR_DAMPING;
  mgr.vy *= MGR_DAMPING;
  mgr.x += mgr.vx;
  mgr.y += mgr.vy;
  mgr.x = clamp(mgr.x, tech.xMin, tech.xMax);
  mgr.y = clamp(mgr.y, tech.yMin, tech.yMax);
}

function updateRefereeMovement(ref, ball) {
  // Shadow the ball on x, stay on whichever side the ref is already on
  let tx = ball.x;
  const above = ref.y < ball.y;
  let ty = ball.y + (above ? -150 : 150);

  tx = clamp(tx, 100, WORLD.w - 100);
  ty = clamp(ty, 50, 670);

  const dbx = tx - ball.x;
  const dby = ty - ball.y;
  const d2b = len(dbx, dby);
  if (d2b < 140 && d2b > 0.1) {
    const p = norm(dbx, dby);
    tx = ball.x + p.x * 140;
    ty = ball.y + p.y * 140;
    tx = clamp(tx, 100, WORLD.w - 100);
    ty = clamp(ty, 50, 670);
  }

  const dx = tx - ref.x;
  const dy = ty - ref.y;
  const d = len(dx, dy);

  if (d > 5) {
    const n = norm(dx, dy);
    const urgency = d > 200 ? 0.75 : 0.55;
    const arrival = d < 30 ? d / 30 : 1;
    ref.vx += n.x * REF_ACCEL * urgency * arrival;
    ref.vy += n.y * REF_ACCEL * urgency * arrival;
  }

  const rbx = ref.x - ball.x;
  const rby = ref.y - ball.y;
  const rbDist = len(rbx, rby);
  if (rbDist < 110 && rbDist > 0.1) {
    const away = norm(rbx, rby);
    const strength = (110 - rbDist) / 110 * 0.25;
    ref.vx += away.x * strength;
    ref.vy += away.y * strength;
  }

  ref.vx *= REF_DAMPING;
  ref.vy *= REF_DAMPING;
  ref.x += ref.vx;
  ref.y += ref.vy;

  ref.x = clamp(ref.x, 80, WORLD.w - 80);
  ref.y = clamp(ref.y, 40, 680);
}

function updateManagerStrategies(managers, scores, ball) {
  for (const mgr of managers) {
    const diff = scores[mgr.team] - scores[1 - mgr.team];
    const ogx = ownGoalCenter(mgr.team).x;
    mgr.strategy = pickStrategy(diff, ball.x, ogx, mgr.stats);
  }
}

export function createGame(canvas) {
  const ctx = canvas.getContext("2d");
  const players = [];
  const ball = {
    x: BALL_START.x,
    y: BALL_START.y,
    vx: 0,
    vy: 0,
    lastTouched: -1,
    intentLog: [],
  };

  const scores = [0, 0];
  const managers = [
    { team: 0, strategy: "balanced", x: 420, y: 726, vx: 0, vy: 0, tx: 420, ty: 726, retargetTimer: 0, zone: null, stats: createStats(), heatMap: createHeatMap(), transitionCaution: 1, reaction: null },
    { team: 1, strategy: "balanced", x: 980, y: 726, vx: 0, vy: 0, tx: 980, ty: 726, retargetTimer: 0, zone: null, stats: createStats(), heatMap: createHeatMap(), transitionCaution: 1, reaction: null },
  ];
  const referee = {
    x: BALL_START.x, y: BALL_START.y - 150,
    vx: 0, vy: 0,
  };

  let simTacticalFrame = 0;
  let pauseTimer = 0;
  let celebrating = null;
  let contestTimer = 0;
  let stuckTimer = 0;
  let outOfBoundsTimer = 0;
  let prevPossessorId = -1;
  let prevPossessorTeam = -1;

  function resetKickoff() {
    ball.x = BALL_START.x;
    ball.y = BALL_START.y;
    ball.vx = 0;
    ball.vy = 0;
    ball.lastTouched = -1;
    ball.intentLog.length = 0;
    contestTimer = 0;
    stuckTimer = 0;
    outOfBoundsTimer = 0;
    prevPossessorId = -1;
    prevPossessorTeam = -1;

    for (const p of players) {
      p.botTacticalSig = -1;
      p.botCachedMove = null;
      p.botReacting = undefined;
      const slot = FORMATION[p.id % 3];
      p.x = p.team === 0 ? slot.x : WORLD.w - slot.x;
      p.y = slot.y;
      p.vx = 0;
      p.vy = 0;
      p.stun = 0;
    }

    referee.x = BALL_START.x;
    referee.y = BALL_START.y - 150;
    referee.vx = 0;
    referee.vy = 0;
  }

  for (let team = 0; team < 2; team += 1) {
    for (let i = 0; i < 3; i += 1) {
      const id = players.length;
      const slot = FORMATION[i];
      players.push({
        id,
        team,
        x: team === 0 ? slot.x : WORLD.w - slot.x,
        y: slot.y,
        vx: 0,
        vy: 0,
        stun: 0,
        botTacticalSig: -1,
        botCachedMove: null,
        mods: createMods(),
        experience: {},
        learnLog: [],
        pendingActions: {},
        _lastFrame: 0,
        _sitKey: null,
      });
    }
  }
  const pairAffinity = createPairAffinity(players.length);
  const playerStats = players.map(() => ({ goals: 0, assists: 0, shots: 0, passes: 0, tackles: 0, possessionFrames: 0 }));

  function mvpScore(s) {
    return s.goals * 10 + s.assists * 6 + s.shots * 1 + s.passes * 0.5 + s.tackles * 3 + (s.possessionFrames / 60) * 0.1;
  }

  function currentMVP() {
    let best = -1;
    let bestS = -1;
    for (let i = 0; i < players.length; i++) {
      const s = mvpScore(playerStats[i]);
      if (s > bestS) { bestS = s; best = i; }
    }
    return bestS > 0 ? best : -1;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  let debugMode = false;
  let debugHoveredId = -1;
  let debugHoveredManager = -1;
  let pipMode = false;

  function onKeyDown(e) {
    if (e.key === "d" || e.key === "D") debugMode = !debugMode;
    if (e.key === "r" || e.key === "R") resetKickoff();
  }
  window.addEventListener("keydown", onKeyDown);

  function resolveBallPlayerCollisions() {
    const touchR = PLAYER_RADIUS + BALL_RADIUS;
    for (const p of players) {
      const dx = ball.x - p.x;
      const dy = ball.y - p.y;
      const d = len(dx, dy);
      if (d < 1e-5 || d >= touchR) continue;
      const nx = dx / d;
      const ny = dy / d;

      ball.x = p.x + nx * touchR;
      ball.y = p.y + ny * touchR;

      resolveDiscWalls(ball, BALL_RADIUS, 0, WALLS);

      // If the ball is still inside a wall, the player is sandwiching it.
      // Resolve the player outward so the ball has room.
      let stuck = false;
      for (const w of WALLS) {
        if (overlapCircleRect(ball.x, ball.y, BALL_RADIUS, w)) {
          stuck = true;
          break;
        }
      }
      if (stuck) {
        resolveDiscWalls(p, touchR, 0, WALLS);
        ball.x = p.x + nx * touchR;
        ball.y = p.y + ny * touchR;
        resolveDiscWalls(ball, BALL_RADIUS, 0, WALLS);
      }

      const fdx = ball.x - p.x;
      const fdy = ball.y - p.y;
      const fd = len(fdx, fdy);
      const fnx = fd > 1e-5 ? fdx / fd : nx;
      const fny = fd > 1e-5 ? fdy / fd : ny;

      const relVn = (ball.vx - p.vx) * fnx + (ball.vy - p.vy) * fny;
      if (relVn < 0) {
        const impulse = -(1 + BALL_PLAYER_BOUNCE) * relVn;
        ball.vx += impulse * fnx;
        ball.vy += impulse * fny;
      }

      ball.lastTouched = p.id;

      if (p.botIntent) {
        const spd = len(p.vx, p.vy);
        if (spd > 0.5) {
          const kd = norm(p.botIntent.tx - ball.x, p.botIntent.ty - ball.y);
          const facing = (p.vx * kd.x + p.vy * kd.y) / spd;
          if (facing > 0.3) {
            ball.vx += kd.x * KICK_IMPULSE;
            ball.vy += kd.y * KICK_IMPULSE;
            if (ball.intentLog.length >= INTENT_LOG_SIZE) ball.intentLog.shift();
            const sitKey = situationKey(p, ball, players);
            const dir = dirBucket(kd.x, kd.y);
            const entry = { id: p.id, team: p.team, type: p.botIntent.type, frame: simTacticalFrame, sitKey, dir };
            if (p.botIntent.type === "shoot") entry.openness = p.botIntent.openness || 0;
            ball.intentLog.push(entry);
            playerStats[p.id][p.botIntent.type === "shoot" ? "shots" : "passes"] += 1;
            if (p.botIntent.type === "shoot" && (p.botIntent.openness || 0) > 100) {
              pushReaction(managers[p.team], "positive", 0.6, "open shot");
              pushReaction(managers[1 - p.team], "negative", 0.5, "open shot against");
            }
          }
        }
      }
    }
    resolveDiscWalls(ball, BALL_RADIUS, BALL_WALL_BOUNCE, WALLS);
  }

  function tryScore() {
    for (const g of GOALS) {
      if (!pointInRect(ball.x, ball.y, g.rect)) continue;
      const scoringTeam = g.scoresForTeam;
      const concedingTeam = 1 - scoringTeam;
      const zone = goalZone(ball.y);

      // Record goal zone stats
      managers[scoringTeam].stats["goals" + zone[0].toUpperCase() + zone.slice(1)] += 1;
      managers[concedingTeam].stats["conceded" + zone[0].toUpperCase() + zone.slice(1)] += 1;

      // Own goal check: last toucher is on the conceding team
      const ownGoal = ball.lastTouched >= 0 && players[ball.lastTouched].team === concedingTeam;

      if (ownGoal) {
        const ogPlayer = players[ball.lastTouched];
        const ogMod = { sweeper: "sweepIdleBlend", pressure: "pressureDistance", cover: "coverTightness" }[ogPlayer.role];
        if (ogMod) nudgeMod(ogPlayer, ogMod, MOD_NUDGE * 2);
      } else {
        let shooterId = -1;
        let passerId = -1;
        for (let i = ball.intentLog.length - 1; i >= 0; i--) {
          const entry = ball.intentLog[i];
          if (entry.team !== scoringTeam) continue;
          if (entry.type === "shoot" && shooterId < 0) {
            nudgeMod(players[entry.id], "shotRange", MOD_NUDGE);
            shooterId = entry.id;
            players[entry.id].mods.shotBias[zone] = clamp(players[entry.id].mods.shotBias[zone] + ZONE_BIAS_NUDGE, ZONE_BIAS_MIN, ZONE_BIAS_MAX);
          } else if (entry.type === "pass" && passerId < 0) {
            nudgeMod(players[entry.id], "passThreshold", -MOD_NUDGE);
            passerId = entry.id;
            playerStats[entry.id].assists += 1;
          }
          if (shooterId >= 0 && passerId >= 0) break;
        }
        if (shooterId >= 0 && passerId >= 0) {
          pairAffinity[passerId + "," + shooterId] = clamp((pairAffinity[passerId + "," + shooterId] || 1) + PAIR_AFFINITY_NUDGE, PAIR_AFFINITY_MIN, PAIR_AFFINITY_MAX);
        }
      }

      const goalReason = ownGoal ? "own goal" : "goal";
      pushReaction(managers[scoringTeam], "positive", 1.0, goalReason + " scored");
      pushReaction(managers[concedingTeam], "negative", 1.0, goalReason + " conceded");

      // Momentum: scoring team gets a boost, conceding team deflates
      for (const p of players) {
        if (p.team === scoringTeam) {
          p.mods.momentum = clamp(p.mods.momentum + MOMENTUM_BOOST, MOMENTUM_MIN, MOMENTUM_MAX);
        } else {
          p.mods.momentum = clamp(p.mods.momentum - MOMENTUM_BOOST * 0.5, MOMENTUM_MIN, MOMENTUM_MAX);
        }
      }

      // Role affinity: reward each bot's current role on goals
      for (const p of players) {
        if (p.role) {
          const delta = p.team === scoringTeam ? AFFINITY_NUDGE : -AFFINITY_NUDGE * 0.5;
          p.mods.roleAffinity[p.role] = clamp((p.mods.roleAffinity[p.role] || 0) + delta, -AFFINITY_MAX, AFFINITY_MAX);
        }
      }

      // Transition caution: if conceding team was in attack phase, increase caution
      const attackRoles = new Set(["carrier", "support", "setup_attack"]);
      const transitionRoles = new Set(["setup_attack", "chase"]);
      let concedingInAttack = 0;
      let scoringInTransition = 0;
      for (const p of players) {
        if (p.team === concedingTeam && attackRoles.has(p.role)) concedingInAttack++;
        if (p.team === scoringTeam && transitionRoles.has(p.role)) scoringInTransition++;
      }
      if (concedingInAttack >= 2) {
        managers[concedingTeam].transitionCaution = clamp(managers[concedingTeam].transitionCaution + TRANSITION_CAUTION_NUDGE, TRANSITION_CAUTION_MIN, TRANSITION_CAUTION_MAX);
      } else {
        managers[concedingTeam].transitionCaution = clamp(managers[concedingTeam].transitionCaution - TRANSITION_CAUTION_NUDGE * 0.3, TRANSITION_CAUTION_MIN, TRANSITION_CAUTION_MAX);
      }
      // Fast transition scored — reward the scoring team's willingness to push forward
      if (scoringInTransition >= 1) {
        managers[scoringTeam].transitionCaution = clamp(managers[scoringTeam].transitionCaution - TRANSITION_CAUTION_NUDGE, TRANSITION_CAUTION_MIN, TRANSITION_CAUTION_MAX);
      }

      // Punish conceding team's defenders, reward scoring team's carrier
      for (const p of players) {
        if (p.team === concedingTeam) {
          if (p.role === "sweeper") nudgeMod(p, "sweepIdleBlend", MOD_NUDGE);
          if (p.role === "pressure") nudgeMod(p, "pressureDistance", -MOD_NUDGE);
          if (p.role === "cover") nudgeMod(p, "coverTightness", MOD_NUDGE);
          if (p.role === "anchor") nudgeMod(p, "anchorDepth", MOD_NUDGE);
        }
        if (p.team === scoringTeam) {
          if (p.role === "carrier") nudgeMod(p, "carrierCaution", -MOD_NUDGE);
          if (p.role === "anchor") nudgeMod(p, "anchorDepth", -MOD_NUDGE * 0.5);
        }
      }

      // Shot zone bias: penalize the zone where the sweeper just got beaten
      for (const p of players) {
        if (p.team === concedingTeam && p.role === "sweeper") {
          p.mods.shotBias[zone] = clamp(p.mods.shotBias[zone] - ZONE_BIAS_NUDGE, ZONE_BIAS_MIN, ZONE_BIAS_MAX);
        }
      }

      // Experience: credit scoring team's kickers, punish conceding team's
      {
        let discount = 1.0;
        for (let i = ball.intentLog.length - 1; i >= 0; i--) {
          const entry = ball.intentLog[i];
          if (entry.team === scoringTeam && entry.sitKey) {
            if (simTacticalFrame - entry.frame > 180) break;
            updateExperience(players[entry.id], entry.sitKey, entry.dir, +1.0 * discount);
            discount *= 0.5;
          }
        }
        let cDiscount = 0.5;
        for (let i = ball.intentLog.length - 1; i >= 0; i--) {
          const entry = ball.intentLog[i];
          if (entry.team === concedingTeam && entry.sitKey) {
            if (simTacticalFrame - entry.frame > 180) break;
            updateExperience(players[entry.id], entry.sitKey, entry.dir, -0.5 * cDiscount);
            cDiscount *= 0.5;
          }
        }
        for (const p of players) {
          const reward = p.team === scoringTeam ? 1.0 : -1.0;
          creditPendingActions(p, reward, simTacticalFrame, PENDING_ACTION_WINDOW);
        }
      }

      scores[scoringTeam] += 1;
      pauseTimer = SCORE_PAUSE;
      ball.intentLog.length = 0;

      for (const mgr of managers) {
        mgr.retargetTimer = 0;
      }

      const scorerId = ball.lastTouched;
      if (scorerId >= 0 && players[scorerId].team === scoringTeam) {
        playerStats[scorerId].goals += 1;
      }
      const ownGoalScored = scorerId >= 0 && players[scorerId].team !== scoringTeam;
      if (ownGoalScored || scorerId < 0) {
        celebrating = { team: scoringTeam, x: WORLD.w / 2, y: WORLD.h / 2 };
      } else {
        celebrating = { team: scoringTeam, x: players[scorerId].x, y: players[scorerId].y, scorerId };
      }
      ball.vx = 0;
      ball.vy = 0;
      return;
    }
  }

  function integrate() {
    if (pauseTimer > 0) {
      pauseTimer = Math.max(0, pauseTimer - TICK_DT);
      if (celebrating) {
        for (const p of players) {
          if (p.team === celebrating.team) {
            const dx = celebrating.x - p.x;
            const dy = celebrating.y - p.y;
            const dist = len(dx, dy);
            if (dist > 28) {
              const dir = norm(dx, dy);
              p.vx += dir.x * PLAYER_ACCEL;
              p.vy += dir.y * PLAYER_ACCEL;
            }
          }
          p.x += p.vx;
          p.y += p.vy;
          p.vx *= PLAYER_DAMPING;
          p.vy *= PLAYER_DAMPING;
        }
        resolvePlayerCollisions(players, WALLS);
      }
      updateManagerStrategies(managers, scores, ball);
      for (const mgr of managers) {
        updateManagerMovement(mgr, scores, ball, celebrating);
      }
      if (pauseTimer <= 0 && celebrating) {
        celebrating = null;
        resetKickoff();
      }
      return;
    }

    simTacticalFrame += 1;

    for (const p of players) {
      p.stun = Math.max(0, p.stun - TICK_DT);
      p.mods.momentum = 1 + (p.mods.momentum - 1) * MOMENTUM_DECAY;
    }

    for (const mgr of managers) {
      updateManagerMovement(mgr, scores, ball, null);
    }

    updateManagerStrategies(managers, scores, ball);
    updateRefereeMovement(referee, ball);

    for (const p of players) {
      p._lastFrame = simTacticalFrame;
      updateBotIntent(p, players, ball, WALLS, simTacticalFrame, managers, pairAffinity, referee);
    }

    if (simTacticalFrame % POS_SAMPLE_INTERVAL === 0) {
      for (const p of players) {
        const sitKey = situationKey(p, ball, players);
        switch (p.role) {
          case "carrier":
            if (len(p.x - ball.x, p.y - ball.y) < ON_BALL_RADIUS && len(p.vx, p.vy) > 0.3) {
              recordPositional(p, "d", sitKey, dirBucket(p.vx, p.vy), simTacticalFrame);
            }
            break;
          case "sweeper":
            if (p._sweeperZone !== undefined)
              recordPositional(p, "sw", sitKey, p._sweeperZone, simTacticalFrame);
            break;
          case "cover":
            if (p._coverDistBucket !== undefined)
              recordPositional(p, "cv", sitKey, p._coverDistBucket, simTacticalFrame);
            break;
          case "anchor":
            if (p._anchorBucket !== undefined)
              recordPositional(p, "an", sitKey, p._anchorBucket, simTacticalFrame);
            break;
          case "setup_defend":
            if (p._transDefBucket !== undefined)
              recordPositional(p, "td", sitKey, p._transDefBucket, simTacticalFrame);
            break;
          case "pressure":
            if (p._pressBucket !== undefined && len(p.x - ball.x, p.y - ball.y) < 80)
              recordPositional(p, "x", sitKey, p._pressBucket, simTacticalFrame);
            break;
          case "chase":
            if (len(p.x - ball.x, p.y - ball.y) < ON_BALL_RADIUS)
              recordPositional(p, "lb", sitKey, dirBucket(ball.x - p.x, ball.y - p.y), simTacticalFrame);
            break;
        }
      }
    }

    for (const p of players) {
      p.x += p.vx;
      p.y += p.vy;
    }

    for (const p of players) {
      p.vx *= PLAYER_DAMPING;
      p.vy *= PLAYER_DAMPING;
    }
    ball.vx *= BALL_DAMPING;
    ball.vy *= BALL_DAMPING;

    {
      const speed = len(ball.vx, ball.vy);
      const steps = Math.max(1, Math.ceil(speed / BALL_RADIUS));
      for (let s = 0; s < steps; s++) {
        ball.x += ball.vx / steps;
        ball.y += ball.vy / steps;
        resolveDiscWalls(ball, BALL_RADIUS, BALL_WALL_BOUNCE, WALLS);
      }
    }

    resolvePlayerCollisions(players, WALLS);
    resolveBallPlayerCollisions();
    resolveRefereeCollisions(referee, players, ball, WALLS);
    resolveBallPlayerCollisions();

    {
      let blue = 0, red = 0;
      for (const p of players) {
        if (len(p.x - ball.x, p.y - ball.y) < ON_BALL_RADIUS + 10) {
          if (p.team === 0) blue++; else red++;
        }
      }
      if (blue > 0 && red > 0 && len(ball.vx, ball.vy) < 0.92) {
        contestTimer += TICK_DT;
        if (contestTimer > 0.7) {
          const angle = Math.PI * 0.5 + (Math.random() - 0.5) * 1.2;
          const sign = Math.random() < 0.5 ? 1 : -1;
          ball.vx += Math.cos(angle) * sign * 3.67;
          ball.vy += Math.sin(angle) * sign * 3.67;
          contestTimer = 0;
        }
      } else {
        contestTimer = 0;
      }
    }

    ball.x = clamp(ball.x, BALL_RADIUS, WORLD.w - BALL_RADIUS);
    ball.y = clamp(ball.y, BALL_RADIUS, WORLD.h - BALL_RADIUS);

    tryScore();

    {
      if (!celebrating) {
        const onPitch = ball.x >= 60 && ball.x <= 1340 && ball.y >= 20 && ball.y <= 700;
        const inGoalZone = !onPitch && ball.y >= 250 && ball.y <= 470 &&
          (ball.x < 60 || ball.x > 1340);
        if (!onPitch && !inGoalZone) {
          ball.vx = 0;
          ball.vy = 0;
          outOfBoundsTimer += TICK_DT;
          if (outOfBoundsTimer > 2.0) resetKickoff();
        } else {
          outOfBoundsTimer = 0;
        }
      }

      let anyoneNear = false;
      for (const p of players) {
        if (len(p.x - ball.x, p.y - ball.y) < ON_BALL_RADIUS + 30) {
          anyoneNear = true;
          break;
        }
      }
      if (len(ball.vx, ball.vy) < 0.1 && !anyoneNear) {
        stuckTimer += TICK_DT;
        if (stuckTimer > 3.5) resetKickoff();
      } else {
        stuckTimer = 0;
      }
    }

    // ── Learning: possession, heat map, pass outcome, role feedback ──
    {
      let closest = -1, closestDist = ON_BALL_RADIUS;
      for (const p of players) {
        const d = len(p.x - ball.x, p.y - ball.y);
        if (d < closestDist) { closestDist = d; closest = p.id; }
      }
      if (closest >= 0) {
        const team = players[closest].team;
        managers[team].stats.possessionFrames += 1;
        playerStats[closest].possessionFrames += 1;

        // Check pass outcomes: did a teammate receive after a pass kick?
        for (let i = ball.intentLog.length - 1; i >= 0; i--) {
          const entry = ball.intentLog[i];
          if (entry.type !== "pass") continue;
          if (simTacticalFrame - entry.frame > 90) break;
          if (entry.id === closest) continue;
          if (team === entry.team) {
            nudgeMod(players[entry.id], "passThreshold", -MOD_NUDGE * 0.5);
            const key = entry.id + "," + closest;
            pairAffinity[key] = clamp((pairAffinity[key] || 1) + PAIR_AFFINITY_NUDGE * 0.5, PAIR_AFFINITY_MIN, PAIR_AFFINITY_MAX);
            if (entry.sitKey) updateExperience(players[entry.id], entry.sitKey, entry.dir, +0.3);
          } else {
            nudgeMod(players[entry.id], "passThreshold", MOD_NUDGE);
            const key = entry.id + "," + closest;
            pairAffinity[key] = clamp((pairAffinity[key] || 1) - PAIR_AFFINITY_NUDGE * 0.5, PAIR_AFFINITY_MIN, PAIR_AFFINITY_MAX);
            pushReaction(managers[entry.team], "negative", 0.5, "pass intercepted");
            pushReaction(managers[team], "positive", 0.4, "interception");
            if (entry.sitKey) updateExperience(players[entry.id], entry.sitKey, entry.dir, -0.3);
          }
          ball.intentLog.splice(i, 1);
          break;
        }

        // Possession changed teams — role-specific feedback
        if (prevPossessorId >= 0 && prevPossessorTeam !== team) {
          const loser = players[prevPossessorId];
          const winner = players[closest];
          playerStats[closest].tackles += 1;

          if (inThird(team, ball.x, "defend")) {
            pushReaction(managers[team], "positive", 0.5, "tackle in def third");
            pushReaction(managers[prevPossessorTeam], "negative", 0.6, "lost ball in att third");
          } else if (inThird(prevPossessorTeam, ball.x, "defend")) {
            pushReaction(managers[team], "positive", 0.6, "tackle in att third");
            pushReaction(managers[prevPossessorTeam], "negative", 0.4, "lost ball in def third");
          }

          for (const p of players) {
            if (p.team === team) creditPendingActions(p, +0.3, simTacticalFrame, PENDING_ACTION_WINDOW);
            else creditPendingActions(p, -0.3, simTacticalFrame, PENDING_ACTION_WINDOW);
          }

          // Carrier lost the ball → more cautious (pass sooner next time)
          if (loser.role === "carrier") {
            nudgeMod(loser, "carrierCaution", MOD_NUDGE);
          }

          // Pressure bot won the ball → reward (loosen slightly, it's working)
          if (winner.role === "pressure") {
            nudgeMod(winner, "pressureDistance", MOD_NUDGE);
          }

          // Cover bot's mark received the ball → cover was beaten
          for (const p of players) {
            if (p.team !== team && p.role === "cover") {
              nudgeMod(p, "coverTightness", MOD_NUDGE);
            }
          }

          // Missed clear chance: recent shot with high openness didn't score
          for (let i = ball.intentLog.length - 1; i >= 0; i--) {
            const entry = ball.intentLog[i];
            if (entry.type !== "shoot" || entry.team !== prevPossessorTeam) continue;
            if (simTacticalFrame - entry.frame > 90) break;
            if (entry.openness >= 120) {
              nudgeMod(players[entry.id], "shotRange", -MOD_NUDGE);
              pushReaction(managers[prevPossessorTeam], "negative", 0.7, "missed chance");
              pushReaction(managers[team], "positive", 0.4, "missed chance dodged");
              ball.intentLog.splice(i, 1);
            }
            break;
          }

          // Sweeper intercepted ball heading toward own goal → reward
          if (winner.role === "sweeper") {
            const og = ownGoalCenter(winner.team);
            const toGoal = norm(og.x - ball.x, og.y - ball.y);
            const ballDir = len(ball.vx, ball.vy) > 0.3 ? norm(ball.vx, ball.vy) : toGoal;
            if (ballDir.x * toGoal.x + ballDir.y * toGoal.y > 0.15) {
              nudgeMod(winner, "sweepIdleBlend", -MOD_NUDGE);
              pushReaction(managers[winner.team], "positive", 0.6, "sweeper intercept");
              pushReaction(managers[1 - winner.team], "negative", 0.5, "attack blocked");
            }
          }
        }

        // Carrier kept possession → small reward (less cautious)
        if (closest === prevPossessorId && players[closest].role === "carrier") {
          nudgeMod(players[closest], "carrierCaution", -MOD_NUDGE * 0.1);
        }

        prevPossessorId = closest;
        prevPossessorTeam = team;
      }
      for (const mgr of managers) {
        mgr.stats.totalFrames += 1;
        for (const p of players) {
          if (p.team !== mgr.team) {
            heatMapRecord(mgr.heatMap, p.x, p.y, simTacticalFrame);
          }
        }
      }

      // Momentum drift from sustained territorial pressure
      if (simTacticalFrame % 60 === 0) {
        const mid = WORLD.w / 2;
        for (const mgr of managers) {
          const og = ownGoalCenter(mgr.team);
          const inOpponentHalf = Math.abs(ball.x - og.x) > Math.abs(ball.x - mid) + 50;
          const drift = inOpponentHalf ? MOMENTUM_BOOST * 0.05 : -MOMENTUM_BOOST * 0.03;
          for (const p of players) {
            if (p.team === mgr.team) {
              p.mods.momentum = clamp(p.mods.momentum + drift, MOMENTUM_MIN, MOMENTUM_MAX);
            }
          }
        }
      }

      if (simTacticalFrame % CLEAN_SHEET_INTERVAL === 0 && simTacticalFrame > 0) {
        for (const p of players) {
          const defRole = p.role === "sweeper" || p.role === "cover" || p.role === "anchor";
          if (defRole) creditPendingActions(p, +0.3, simTacticalFrame, CLEAN_SHEET_INTERVAL);
        }
      }
    }

  }

  function drawField() {
    ctx.fillStyle = "#1a1a2e";
    ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);

    const scale = Math.min(canvas.clientWidth / WORLD.w, canvas.clientHeight / WORLD.h);
    const ox = (canvas.clientWidth - WORLD.w * scale) / 2;
    const oy = (canvas.clientHeight - WORLD.h * scale) / 2;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    ctx.fillStyle = "#2d6a3f";
    ctx.fillRect(60, 20, 1280, 680);

    ctx.fillStyle = "rgba(255,255,255,0.025)";
    for (let i = 0; i < 8; i += 1) {
      ctx.fillRect(60 + i * 320, 20, 160, 680);
    }

    ctx.fillStyle = "rgba(66,135,245,0.12)";
    ctx.fillRect(10, 260, 50, 200);
    ctx.fillStyle = "rgba(235,87,87,0.12)";
    ctx.fillRect(1340, 260, 50, 200);

    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 0.5;
    for (let y = 260; y <= 460; y += 10) {
      ctx.beginPath();
      ctx.moveTo(60, y);
      ctx.quadraticCurveTo(30, y + 3, 10, y);
      ctx.stroke();
    }
    for (let x = 10; x <= 60; x += 10) {
      ctx.beginPath(); ctx.moveTo(x, 260); ctx.lineTo(x, 460); ctx.stroke();
    }
    for (let y = 260; y <= 460; y += 10) {
      ctx.beginPath();
      ctx.moveTo(1340, y);
      ctx.quadraticCurveTo(1370, y + 3, 1390, y);
      ctx.stroke();
    }
    for (let x = 1340; x <= 1390; x += 10) {
      ctx.beginPath(); ctx.moveTo(x, 260); ctx.lineTo(x, 460); ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(60, 260); ctx.lineTo(60, 460); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1340, 260); ctx.lineTo(1340, 460); ctx.stroke();

    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 2;

    ctx.strokeRect(60, 20, 1280, 680);

    ctx.beginPath();
    ctx.moveTo(700, 20);
    ctx.lineTo(700, 700);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(700, 360, 75, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.arc(700, 360, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeRect(60, 160, 160, 400);
    ctx.strokeRect(1180, 160, 160, 400);

    ctx.strokeRect(60, 250, 60, 220);
    ctx.strokeRect(1280, 250, 60, 220);

    ctx.beginPath();
    ctx.arc(170, 360, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(1230, 360, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(170, 360, 70, -0.775, 0.775);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(1230, 360, 70, Math.PI - 0.775, Math.PI + 0.775);
    ctx.stroke();

    ctx.beginPath(); ctx.arc(60, 20, 16, 0, Math.PI * 0.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(1340, 20, 16, Math.PI * 0.5, Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(1340, 700, 16, Math.PI, Math.PI * 1.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(60, 700, 16, Math.PI * 1.5, Math.PI * 2); ctx.stroke();

    ctx.fillStyle = "#e0e0e0";
    ctx.beginPath(); ctx.arc(60, 260, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(60, 460, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(1340, 260, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(1340, 460, 5, 0, Math.PI * 2); ctx.fill();

    // Technical areas (permanent markings)
    for (const tech of MGR_TECH_AREA) {
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 1;
      ctx.strokeRect(tech.xMin, tech.yMin, tech.xMax - tech.xMin, tech.yMax - tech.yMin);
    }

    ctx.fillStyle = "#f2c14e";
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    for (const p of players) {
      ctx.fillStyle = p.team === 0 ? "#4b8dff" : "#ff6b6b";
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.3)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = "700 9px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(p.id, p.x, p.y + 3.5);
    }

    if (debugMode && celebrating && celebrating.scorerId >= 0) {
      const p = players[celebrating.scorerId];
      const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 150);
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER_RADIUS + 6, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,220,60,${pulse.toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.fillStyle = "#222";
    ctx.beginPath();
    ctx.arc(referee.x, referee.y, PLAYER_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#4de64d";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = "#4de64d";
    ctx.font = "700 9px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("R", referee.x, referee.y + 3.5);

    for (const mgr of managers) {
      ctx.fillStyle = mgr.team === 0 ? "#2a5fbf" : "#bf3a3a";
      ctx.beginPath();
      ctx.arc(mgr.x, mgr.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (debugMode && debugHoveredManager === mgr.team) {
        ctx.beginPath();
        ctx.arc(mgr.x, mgr.y, 15, 0, Math.PI * 2);
        ctx.strokeStyle = mgr.team === 0 ? "rgba(150,200,255,0.9)" : "rgba(255,180,180,0.9)";
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(mgr.x, mgr.y, 19, 0, Math.PI * 2);
        ctx.strokeStyle = mgr.team === 0 ? "rgba(150,200,255,0.3)" : "rgba(255,180,180,0.3)";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      if (debugMode && mgr.reaction && mgr.reaction.timer > 0 && mgr.reaction.reason) {
        ctx.font = "600 8px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = mgr.reaction.type === "positive" ? "rgba(140,230,140,0.9)" : "rgba(240,140,140,0.9)";
        ctx.fillText(mgr.reaction.reason, mgr.x, mgr.y - 16);
      }
    }

    if (debugMode) {
      // Active sub-zone within technical area
      for (const mgr of managers) {
        if (!mgr.zone) continue;
        const z = mgr.zone;
        const color = mgr.team === 0 ? "75,141,255" : "255,100,100";
        ctx.fillStyle = `rgba(${color},0.1)`;
        ctx.fillRect(z.xMin, z.yMin, z.xMax - z.xMin, z.yMax - z.yMin);
        ctx.strokeStyle = `rgba(${color},0.4)`;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(z.xMin, z.yMin, z.xMax - z.xMin, z.yMax - z.yMin);
        ctx.setLineDash([]);
      }

      // Heat map overlay (world space)
      for (const mgr of managers) {
        const hm = mgr.heatMap;
        let peak = 1;
        for (let i = 0; i < hm.counts.length; i++) {
          const v = heatMapRead(hm, i % HEAT_COLS, Math.floor(i / HEAT_COLS), simTacticalFrame);
          if (v > peak) peak = v;
        }
        const color = mgr.team === 0 ? "255,100,100" : "75,141,255";
        for (let r = 0; r < HEAT_ROWS; r++) {
          for (let c = 0; c < HEAT_COLS; c++) {
            const v = heatMapRead(hm, c, r, simTacticalFrame);
            const a = (v / peak) * 0.2;
            if (a < 0.01) continue;
            ctx.fillStyle = `rgba(${color},${a.toFixed(3)})`;
            ctx.fillRect(c * HEAT_CELL_W, r * HEAT_CELL_H, HEAT_CELL_W, HEAT_CELL_H);
          }
        }
      }

      // Passing network lines
      for (let i = 0; i < players.length; i++) {
        for (let j = i + 1; j < players.length; j++) {
          if (players[i].team !== players[j].team) continue;
          const v = pairAffinity[i + "," + j] || 1;
          const v2 = pairAffinity[j + "," + i] || 1;
          const avg = (v + v2) / 2;
          const diff = avg - 1;
          if (Math.abs(diff) < 0.03) continue;
          ctx.beginPath();
          ctx.moveTo(players[i].x, players[i].y);
          ctx.lineTo(players[j].x, players[j].y);
          const a = Math.min(Math.abs(diff) * 2, 0.35);
          const color = players[i].team === 0 ? "150,200,255" : "255,180,180";
          ctx.strokeStyle = `rgba(${color},${a.toFixed(2)})`;
          ctx.lineWidth = 0.8 + Math.abs(diff) * 3;
          ctx.setLineDash([3, 5]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Experience direction indicators (radial spokes per bot)
      for (const p of players) {
        const sitKey = situationKey(p, ball, players);
        const cx = p.x;
        const cy = p.y;
        const spoke = PLAYER_RADIUS + 10;
        for (let d = 0; d < 8; d++) {
          const v = lookupExperience(p, sitKey, d, "k");
          if (Math.abs(v) < 0.01) continue;
          const ang = d * (Math.PI / 4);
          const ex = cx + Math.cos(ang) * spoke;
          const ey = cy + Math.sin(ang) * spoke;
          const lineLen = Math.min(Math.abs(v), 1) * 12;
          const tx = cx + Math.cos(ang) * (spoke + lineLen);
          const ty = cy + Math.sin(ang) * (spoke + lineLen);
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(tx, ty);
          const alpha = Math.min(Math.abs(v) * 0.8, 0.7);
          ctx.strokeStyle = v > 0
            ? `rgba(100,220,100,${alpha.toFixed(2)})`
            : `rgba(220,100,100,${alpha.toFixed(2)})`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }

      // Intent lines + highlight ring (world space)
      for (const p of players) {
        if (p.botIntent) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.botIntent.tx, p.botIntent.ty);
          ctx.strokeStyle = p.botIntent.type === "shoot"
            ? "rgba(255,220,60,0.45)"
            : "rgba(120,220,255,0.45)";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([6, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        if (p.id === debugHoveredId) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, PLAYER_RADIUS + 5, 0, Math.PI * 2);
          ctx.strokeStyle = p.team === 0 ? "rgba(150,200,255,0.9)" : "rgba(255,180,180,0.9)";
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(p.x, p.y, PLAYER_RADIUS + 9, 0, Math.PI * 2);
          ctx.strokeStyle = p.team === 0 ? "rgba(150,200,255,0.3)" : "rgba(255,180,180,0.3)";
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      }

    }

    if (pipMode) {
      const scoreY = WORLD.h - 30;
      const scoreX = WORLD.w / 2;
      ctx.textAlign = "center";
      ctx.font = "700 26px system-ui, sans-serif";
      ctx.fillStyle = "#4b8dff";
      ctx.fillText(scores[0], scoreX - 22, scoreY);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.font = "400 18px system-ui, sans-serif";
      ctx.fillText(":", scoreX, scoreY - 1);
      ctx.font = "700 26px system-ui, sans-serif";
      ctx.fillStyle = "#ff6b6b";
      ctx.fillText(scores[1], scoreX + 22, scoreY);
      ctx.textAlign = "left";
    }

    if (debugMode) {
      const mvpId = currentMVP();
      if (mvpId >= 0) {
        const p = players[mvpId];
        ctx.font = "700 14px system-ui, sans-serif";
        ctx.fillStyle = "#ffd700";
        ctx.textAlign = "center";
        ctx.fillText("\u2605", p.x, p.y - PLAYER_RADIUS - 6);
        ctx.textAlign = "left";
      }
    }

    ctx.restore();
  }

  let last = performance.now();
  let accumulator = 0;
  let raf = 0;

  function frame(now) {
    accumulator += clamp((now - last) / 1000, 0, 0.1);
    last = now;
    while (accumulator >= TICK_DT) {
      integrate();
      accumulator -= TICK_DT;
    }
    drawField();
    raf = requestAnimationFrame(frame);
  }

  raf = requestAnimationFrame(frame);

  return {
    get debugMode() { return debugMode; },
    get players() { return players; },
    get managers() { return managers; },
    get pairAffinity() { return pairAffinity; },
    get playerStats() { return playerStats; },
    get scores() { return scores; },
    get pauseTimer() { return pauseTimer; },
    get celebrating() { return celebrating; },
    get mvpId() { return currentMVP(); },
    get simFrame() { return simTacticalFrame; },
    DIR_ARROWS,
    set hoveredId(id) { debugHoveredId = id; },
    set hoveredManager(team) { debugHoveredManager = team; },
    set pipMode(v) { pipMode = v; },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", onKeyDown);
    },
  };
}
