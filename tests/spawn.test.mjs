import test from "node:test";
import assert from "node:assert/strict";
import { overlapCircleRect } from "../collision.mjs";
import { findSpawnPosition } from "../game.mjs";

test("findSpawnPosition returns a point inside the spawn rectangle", () => {
  const rect = { x: 100, y: 200, w: 50, h: 50 };
  for (let i = 0; i < 30; i += 1) {
    const p = findSpawnPosition(rect, [], 5);
    assert.ok(p.x >= rect.x && p.x <= rect.x + rect.w);
    assert.ok(p.y >= rect.y && p.y <= rect.y + rect.h);
  }
});

test("findSpawnPosition avoids overlapping a wall", () => {
  const rect = { x: 0, y: 0, w: 200, h: 200 };
  const walls = [{ x: 130, y: 130, w: 40, h: 40 }];
  for (let i = 0; i < 40; i += 1) {
    const p = findSpawnPosition(rect, walls, 10);
    for (const w of walls) {
      assert.equal(overlapCircleRect(p.x, p.y, 10, w), false);
    }
  }
});
