"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { CRITERIA, evaluate, conflictsWith, ageYears } = require("../src/criteria.js");

// Fixed "today" in UTC so tests do not drift.
const NOW = new Date(Date.UTC(2026, 11, 13));

// Fake fixtures, not real records.
const young = { dob: "2004-01-01", dod: null, status: "active" };
const old = { dob: "1950-05-05", dod: null, status: "retired" };
const dead = { dob: "1940-01-01", dod: "1980-01-01", status: "retired" };

test("age is whole years in UTC and respects the birthday", () => {
  assert.equal(ageYears({ dob: "2000-12-13" }, NOW), 26);
  assert.equal(ageYears({ dob: "2000-12-14" }, NOW), 25);
  assert.equal(ageYears({ dob: "2000-02-29" }, NOW), 26);
  assert.equal(ageYears({ dob: "1940-01-01", dod: "1980-01-01" }, NOW), 40);
});

test("age is unknown for missing, malformed or future dates", () => {
  assert.equal(ageYears({ dob: null }, NOW), null);
  assert.equal(ageYears({ dob: "2000-13-40" }, NOW), null);
  assert.equal(ageYears({ dob: "2030-01-01" }, NOW), null);
});

test("over 30 is strict and uses age at death for the deceased", () => {
  assert.equal(evaluate("over30", { dob: "1996-12-13" }, null, NOW), false); // exactly 30
  assert.equal(evaluate("over30", { dob: "1995-12-13" }, null, NOW), true);
  assert.equal(evaluate("over30", dead, null, NOW), true);
  assert.equal(evaluate("under25", young, null, NOW), true); // 22
});

test("under 25 is strict", () => {
  assert.equal(evaluate("under25", { dob: "2001-12-13" }, null, NOW), false); // exactly 25
  assert.equal(evaluate("under25", { dob: "2001-12-14" }, null, NOW), true);
});

test("active and retired follow status, unknown fails closed", () => {
  assert.equal(evaluate("retired", old, null, NOW), true);
  assert.equal(evaluate("active", old, null, NOW), false);
  assert.equal(evaluate("active", { status: null }, null, NOW), null);
});

test("multiple positions and nationalities match on any value", () => {
  const p = { positions: ["Left Winger", "Centre-Forward"], nationalities: ["France", "Algeria"] };
  assert.equal(evaluate("position", p, "Centre-Forward"), true);
  assert.equal(evaluate("position", p, "Goalkeeper"), false);
  assert.equal(evaluate("nationality", p, "Algeria"), true);
  assert.equal(evaluate("nationality", { nationalities: null }, "Algeria"), null);
  assert.equal(evaluate("position", p, ""), null);
});

test("league, city and three-leagues use senior career only", () => {
  const p = {
    career: [
      { club: "A", country: "England", league: "PL", city: "X" },
      { club: "B", country: "Spain", league: "LL", city: "Y", loan: true },
      { club: "C", country: "Italy", league: "SA", city: "Z", youth: true },
    ],
  };
  // Incomplete career: a miss is "no evidence" (null), a hit is still true.
  assert.equal(evaluate("league", p, "PL"), true);
  assert.equal(evaluate("league", p, "SA"), null);
  assert.equal(evaluate("three_leagues", p), null);
  p.careerComplete = true;
  assert.equal(evaluate("league", p, "SA"), false); // youth excluded
  assert.equal(evaluate("city", p, "Y"), true);
  assert.equal(evaluate("three_leagues", p), false); // 2 senior countries
  p.career.push({ club: "D", country: "Germany", league: "BL", city: "W" });
  assert.equal(evaluate("three_leagues", p), true);
  assert.equal(evaluate("three_leagues", { career: null }), null);
});

test("honour criteria", () => {
  const p = { honours: [{ type: "league" }, { type: "other" }], honoursComplete: true };
  assert.equal(evaluate("won_league", p), true);
  assert.equal(evaluate("major_cup", p), false);
  assert.equal(evaluate("international_tournament", p), false);
  assert.equal(evaluate("major_trophy", p), true);
  assert.equal(evaluate("major_trophy", { honours: [{ type: "other" }], honoursComplete: true }), false);
  // Incomplete honours: absence is "no evidence", never a confirmed no.
  const partial = { honours: [{ type: "league" }] };
  assert.equal(evaluate("won_league", partial), true);
  assert.equal(evaluate("major_cup", partial), null);
  assert.equal(evaluate("major_trophy", { honours: null }), null);
});

test("scored in a final and captaincy", () => {
  assert.equal(evaluate("scored_final", { scoredInFinals: [], finalsComplete: true }), false);
  assert.equal(evaluate("scored_final", { scoredInFinals: [] }), null);
  assert.equal(evaluate("scored_final", { scoredInFinals: [{}] }), true);
  assert.equal(evaluate("scored_final", {}), null);
  assert.equal(evaluate("captain", { captain: { club: false, country: true } }), true);
  assert.equal(evaluate("captain", { captain: { club: false, country: false } }), false);
  assert.equal(evaluate("captain", { captain: { club: false, country: null } }), null);
  assert.equal(evaluate("captain", { captain: null }), null);
});

test("conflicting pairs are detected and unknown ids throw", () => {
  assert.equal(conflictsWith("over30", "under25"), true);
  assert.equal(conflictsWith("retired", "active"), true);
  assert.equal(conflictsWith("over30", "retired"), false);
  assert.throws(() => evaluate("nope", {}));
});

test("canChoose: parameterised criteria may repeat, others may not", () => {
  const { canChoose } = require("../src/criteria.js");
  assert.equal(canChoose("position", ["position"]), true);
  assert.equal(canChoose("nationality", ["nationality", "nationality"]), true);
  assert.equal(canChoose("over30", ["over30"]), false);
  assert.equal(canChoose("over30", ["under25"]), false);
  assert.equal(canChoose("retired", ["active", "position"]), false);
  assert.equal(canChoose("over30", ["position", "retired"]), true);
  assert.equal(canChoose("nope", []), false);
});

test("every criterion has a unique id and a label", () => {
  const ids = CRITERIA.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(CRITERIA.every((c) => c.label && typeof c.test === "function"));
});
