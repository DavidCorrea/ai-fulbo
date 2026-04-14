import test from "node:test";
import assert from "node:assert/strict";
import { closestPlayerToBallWithin, playerHasBallPriority } from "../game.mjs";

test("closestPlayerToBallWithin returns null when everyone is far", () => {
  const players = [
    { id: 0, team: 0, x: 0, y: 0 },
    { id: 1, team: 1, x: 200, y: 0 },
  ];
  assert.equal(closestPlayerToBallWithin(players, 400, 300, 40), null);
});

test("closestPlayerToBallWithin picks the nearest player inside radius", () => {
  const a = { id: 0, team: 0, x: 410, y: 300 };
  const b = { id: 1, team: 0, x: 405, y: 300 };
  const players = [a, b, { id: 2, team: 1, x: 900, y: 300 }];
  assert.equal(closestPlayerToBallWithin(players, 400, 300, 50), b);
});

test("closestPlayerToBallWithin breaks distance ties by lower player id", () => {
  const a = { id: 5, team: 0, x: 400, y: 300 };
  const b = { id: 2, team: 0, x: 400, y: 300 };
  const players = [a, b];
  assert.equal(closestPlayerToBallWithin(players, 400, 300, 50), b);
});

test("playerHasBallPriority is true only for the closest teammate in strike range", () => {
  const ball = { x: 400, y: 300 };
  const closer = { id: 0, team: 0, x: 408, y: 300, stun: 0 };
  const farther = { id: 1, team: 0, x: 430, y: 300, stun: 0 };
  const players = [closer, farther, { id: 2, team: 1, x: 900, y: 300, stun: 0 }];
  assert.equal(playerHasBallPriority(farther, players, ball), false);
  assert.equal(playerHasBallPriority(closer, players, ball), true);
});

test("playerHasBallPriority is false while stunned", () => {
  const ball = { x: 400, y: 300 };
  const p = { id: 0, team: 0, x: 405, y: 300, stun: 0.2 };
  const players = [p];
  assert.equal(playerHasBallPriority(p, players, ball), false);
});
