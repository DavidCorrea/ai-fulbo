import test from "node:test";
import assert from "node:assert/strict";
import { buildBotPerception } from "../game.mjs";

function stubMods() {
  return { roleAffinity: {}, shotBias: { left: 1, center: 1, right: 1 } };
}

test("buildBotPerception splits teammates and enemies", () => {
  const ball = { x: 400, y: 300, vx: 0, vy: 0 };
  const players = [
    { id: 0, team: 0, x: 100, y: 300, mods: stubMods() },
    { id: 1, team: 0, x: 140, y: 300, mods: stubMods() },
    { id: 2, team: 0, x: 180, y: 300, mods: stubMods() },
    { id: 3, team: 1, x: 900, y: 300, mods: stubMods() },
    { id: 4, team: 1, x: 940, y: 300, mods: stubMods() },
    { id: 5, team: 1, x: 980, y: 300, mods: stubMods() },
  ];
  const me = players[1];
  const p = buildBotPerception(me, players, ball);
  assert.equal(p.teammates.length, 2);
  assert.equal(p.enemies.length, 3);
  assert.equal(p.carrier, null);
});

test("buildBotPerception resolves on-ball player from proximity", () => {
  const players = [
    { id: 0, team: 0, x: 200, y: 200 },
    { id: 1, team: 1, x: 500, y: 200 },
  ];
  const ball = { x: 220, y: 200, vx: 0, vy: 0 };
  const p = buildBotPerception(players[1], players, ball);
  assert.equal(p.carrier, players[0]);
});

test("buildBotPerception assigns chase role on loose ball", () => {
  const ball = { x: 400, y: 300, vx: 0, vy: 0 };
  const players = [
    { id: 0, team: 0, x: 400, y: 252, mods: stubMods() },
    { id: 1, team: 0, x: 200, y: 300, mods: stubMods() },
    { id: 2, team: 0, x: 180, y: 300, mods: stubMods() },
    { id: 3, team: 1, x: 900, y: 300, mods: stubMods() },
    { id: 4, team: 1, x: 940, y: 300, mods: stubMods() },
    { id: 5, team: 1, x: 980, y: 300, mods: stubMods() },
  ];
  const close = buildBotPerception(players[0], players, ball);
  const far = buildBotPerception(players[1], players, ball);
  assert.equal(close.role, "chase");
  assert.notEqual(far.role, "chase");
});

test("buildBotPerception assigns carrier role when on the ball", () => {
  const players = [
    { id: 0, team: 0, x: 400, y: 300 },
    { id: 1, team: 0, x: 200, y: 300 },
    { id: 2, team: 0, x: 180, y: 300 },
    { id: 3, team: 1, x: 900, y: 300 },
    { id: 4, team: 1, x: 940, y: 300 },
    { id: 5, team: 1, x: 980, y: 300 },
  ];
  const ball = { x: 400, y: 300, vx: 0, vy: 0 };
  const p = buildBotPerception(players[0], players, ball);
  assert.equal(p.role, "carrier");
});
