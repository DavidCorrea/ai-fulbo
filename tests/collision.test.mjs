import test from "node:test";
import assert from "node:assert/strict";
import {
  closestPointOnRect,
  distSqPointToSegment,
  overlapCircleRect,
  pointInRect,
  resolveCircleRect,
  resolveCircleRects,
  segmentIntersectsRect,
} from "../collision.mjs";

test("pointInRect is inclusive on edges", () => {
  const r = { x: 10, y: 20, w: 30, h: 40 };
  assert.equal(pointInRect(10, 20, r), true);
  assert.equal(pointInRect(40, 60, r), true);
  assert.equal(pointInRect(9, 20, r), false);
  assert.equal(pointInRect(41, 60, r), false);
});

test("closestPointOnRect clamps to edges and corners", () => {
  const rect = { x: 0, y: 0, w: 10, h: 10 };
  assert.deepEqual(closestPointOnRect(-5, 5, rect), { x: 0, y: 5 });
  assert.deepEqual(closestPointOnRect(5, 20, rect), { x: 5, y: 10 });
  assert.deepEqual(closestPointOnRect(20, 20, rect), { x: 10, y: 10 });
});

test("overlapCircleRect detects penetration depth cases", () => {
  const rect = { x: 100, y: 100, w: 50, h: 50 };
  assert.equal(overlapCircleRect(120, 120, 10, rect), true);
  assert.equal(overlapCircleRect(1000, 1000, 10, rect), false);
});

test("resolveCircleRect pushes circle out of AABB", () => {
  const rect = { x: 100, y: 100, w: 50, h: 50 };
  const out = resolveCircleRect(120, 120, 25, rect);
  assert.equal(overlapCircleRect(out.x, out.y, 25, rect), false);
});

test("resolveCircleRects matches a single rectangle", () => {
  const rect = { x: 10, y: 10, w: 20, h: 20 };
  const cx = 20;
  const cy = 40;
  const rad = 10;
  assert.deepEqual(resolveCircleRect(cx, cy, rad, rect), resolveCircleRects(cx, cy, rad, [rect]));
});

test("distSqPointToSegment finds closest point on segment", () => {
  const d = distSqPointToSegment(5, 5, 0, 0, 10, 0);
  assert.equal(d, 25);
});

test("segmentIntersectsRect detects crossings", () => {
  const box = { x: 2, y: 2, w: 4, h: 4 };
  assert.equal(segmentIntersectsRect(0, 4, 10, 4, box), true);
  assert.equal(segmentIntersectsRect(0, 0, 1, 1, box), false);
});
