"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { acceptedRows, yearOf } = require("../scripts/lib/tournaments.js");

test("editions with two recorded winners are dropped, not guessed", () => {
  const rows = [
    { edition: "UEFA Euro 2004", winner: "Greece", qid: "Q1" },
    { edition: "UEFA Euro 2004", winner: "Portugal", qid: "Q2" },
    { edition: "UEFA Euro 2016", winner: "Portugal", qid: "Q3" },
    { edition: "UEFA Euro 2016", winner: "Portugal", qid: "Q4" },
  ];
  assert.deepEqual(acceptedRows(rows).map((r) => r.qid), ["Q3", "Q4"]);
});

test("year is read from either edition label format", () => {
  assert.equal(yearOf("UEFA Euro 2016"), "2016");
  assert.equal(yearOf("1998 FIFA World Cup"), "1998");
  assert.equal(yearOf("no year"), null);
});
