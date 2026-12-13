"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalise, osa, buildIndex, search, MAX_QUERY_LENGTH } = require("../src/search.js");

// Fake fixtures, not real records.
const players = [
  { id: "1", name: "Kylian Mbappé", aliases: ["Mbappe Lottin"], rank: 100 },
  { id: "2", name: "Trent Alexander-Arnold", rank: 50 },
  { id: "3", name: "Mikael Ødegård", rank: 10 },
  { id: "4", name: "Jon Smith", rank: 1 },
  { id: "5", name: "Jon Smyth", rank: 2 },
  { id: "6", name: "Zlatan Ibrahimović", rank: 80 },
];
const index = buildIndex(players);
const ids = (q) => search(index, q).map((p) => p.id);

test("normalise strips accents, case, punctuation and folds special letters", () => {
  assert.equal(normalise("Mbappé"), "mbappe");
  assert.equal(normalise("Alexander-Arnold"), "alexander arnold");
  assert.equal(normalise("Ødegård"), "odegard");
  assert.equal(normalise("  Straße "), "strasse");
  assert.equal(normalise(null), "");
});

test("osa counts a swap as one edit", () => {
  assert.equal(osa("mbapep", "mbappe"), 1);
  assert.equal(osa("abcd", "abdc"), 1);
  assert.equal(osa("", "abc"), 3);
});

test("misspellings still find the player", () => {
  assert.equal(ids("mbape")[0], "1");
  assert.equal(ids("mabppe")[0], "1");
  assert.equal(ids("ibrahimovic")[0], "6");
  assert.equal(ids("ibrahmovic")[0], "6");
});

test("matches on any word and on aliases", () => {
  assert.equal(ids("arnold")[0], "2");
  assert.equal(ids("lottin")[0], "1");
});

test("prefix typing works", () => {
  assert.equal(ids("zlat")[0], "6");
  assert.equal(ids("trent al")[0], "2");
});

test("exact beats fuzzy, and ties break on rank", () => {
  assert.deepEqual(ids("jon smith"), ["4", "5"]);
  assert.equal(ids("jon smyth")[0], "5");
});

test("a prominent full name outranks a one-name namesake", () => {
  const idx = buildIndex([
    { id: "a", name: "Ronaldo", rank: 20 },
    { id: "b", name: "Cristiano Ronaldo", rank: 1200 },
  ]);
  assert.equal(search(idx, "ronaldo")[0].id, "b");
  assert.equal(search(idx, "ronaldo")[1].id, "a");
});

test("very short or empty queries return nothing", () => {
  assert.deepEqual(ids(""), []);
  assert.deepEqual(ids("a"), []);
  assert.deepEqual(search(index, 42), []);
});

test("unrelated queries return nothing", () => {
  assert.deepEqual(ids("qwertyuiop"), []);
});

test("user input is never interpreted as a regular expression", () => {
  // Would throw or match everything if compiled as a pattern.
  assert.doesNotThrow(() => search(index, "(((["));
  assert.deepEqual(ids(".*"), []);
  assert.deepEqual(ids("(a+)+$"), []);
});

test("regex metacharacters that survive normalisation never reach RegExp", () => {
  const Real = globalThis.RegExp;
  let constructed = 0;
  // Regex literals do not go through this constructor; only `new RegExp(...)` does.
  globalThis.RegExp = new Proxy(Real, {
    construct(target, args, newTarget) {
      constructed += 1;
      return Reflect.construct(target, args, newTarget);
    },
  });
  try {
    assert.doesNotThrow(() => search(index, "smith("));
    assert.doesNotThrow(() => search(index, "jon[ smith"));
    assert.doesNotThrow(() => search(index, "(a+)+$ smith"));
  } finally {
    globalThis.RegExp = Real;
  }
  assert.equal(constructed, 0);
});

test("query is truncated to the maximum length", () => {
  // Without the cap, the trailing junk token would have no match and hide the player.
  const q = "zlatan" + " ".repeat(MAX_QUERY_LENGTH) + "xyzxyzxyz";
  assert.equal(ids(q)[0], "6");
});

test("very long input returns quickly", () => {
  const start = Date.now();
  search(index, "a".repeat(MAX_QUERY_LENGTH * 1000));
  assert.ok(Date.now() - start < 1000);
});
