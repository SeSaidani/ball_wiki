"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { qualifyPositions, RULE } = require("../scripts/lib/positions.js");

test("a position started only once never qualifies", () => {
  const r = qualifyPositions({ "Centre-Forward": 40, "Left Winger": 1 });
  assert.deepEqual(r.positions, ["Centre-Forward", "Forward"]);
});

test("needs both the minimum number of starts and the minimum share", () => {
  // 5 starts is only 3.9% of 126 -> no; 13 starts is 10.3% -> yes
  const r = qualifyPositions({ "Centre-Back": 108, "Right-Back": 5, "Left-Back": 13 });
  assert.ok(!r.positions.includes("Right-Back"));
  assert.ok(r.positions.includes("Left-Back"));
  assert.ok(r.positions.includes("Defender"));
});

test("a genuine two-position player gets both, plus the groups", () => {
  const r = qualifyPositions({ "Left Winger": 60, "Centre-Forward": 35, "Right Winger": 2 });
  assert.deepEqual(r.positions, ["Left Winger", "Centre-Forward", "Forward"]);
  assert.equal(r.total, 97);
  assert.deepEqual(r.stats[0], ["Left Winger", 60, 62]);
});

test("a midfielder who also covered at centre-back gets both groups", () => {
  const r = qualifyPositions({ "Central Midfield": 50, "Centre-Back": 20 });
  assert.deepEqual(r.positions.sort(), ["Central Midfield", "Centre-Back", "Defender", "Midfielder"].sort());
});

test("too few starts gives no verdict so the caller falls back to the declared position", () => {
  assert.equal(qualifyPositions({ "Centre-Forward": RULE.minTotal - 1 }), null);
});

test("evenly spread starts still keep the most used position", () => {
  const counts = {};
  for (const p of ["Centre-Back", "Right-Back", "Left-Back", "Central Midfield", "Defensive Midfield", "Attacking Midfield", "Left Midfield", "Right Midfield", "Left Winger", "Right Winger", "Centre-Forward"]) counts[p] = 4;
  counts["Centre-Back"] = 5;
  const r = qualifyPositions(counts);
  assert.ok(r.positions.includes("Centre-Back"));
});

test("unknown or coarse labels are ignored", () => {
  const r = qualifyPositions({ Attack: 30, "Centre-Forward": 20 });
  assert.equal(r.total, 20);
  assert.ok(!r.positions.includes("Attack"));
});

test("a high share is not enough when the start count is below the minimum", () => {
  // Left-Back is 4 of 12 (33%) but only 4 starts.
  const r = qualifyPositions({ "Centre-Back": 8, "Left-Back": 4 });
  assert.ok(!r.positions.includes("Left-Back"));
});
