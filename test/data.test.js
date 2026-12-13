"use strict";
// Validates the generated data file at the boundary. Skipped if it has not been built.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const file = path.join(__dirname, "..", "data", "players.js");
const built = fs.existsSync(file);

test("generated player data is well formed", { skip: !built && "data/players.js not built" }, () => {
  const ctx = vm.createContext({});
  ctx.globalThis = ctx;
  vm.runInContext(fs.readFileSync(file, "utf8"), ctx);
  const { meta, players } = ctx.BALL_WIKI_DATA;
  assert.ok(players.length > 1000);
  assert.ok(Array.isArray(meta.sources_used) && meta.sources_used.length > 0);
  const ids = new Set();
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  for (const p of players) {
    assert.ok(typeof p.id === "string" && !ids.has(p.id), "unique id " + p.id);
    ids.add(p.id);
    assert.ok(typeof p.name === "string" && p.name.length > 0, "name " + p.id);
    if (p.dob !== null) assert.match(p.dob, iso, "dob " + p.id);
    if (p.dod) assert.match(p.dod, iso, "dod " + p.id);
    assert.ok([null, "active", "retired"].includes(p.status), "status " + p.id);
    for (const f of ["positions", "nationalities", "career", "honours", "scoredInFinals"]) {
      assert.ok(p[f] === null || Array.isArray(p[f]), f + " " + p.id);
    }
    for (const h of p.honours || []) {
      assert.ok(["league", "major_cup", "international_tournament", "other"].includes(h.type), "honour type " + p.id);
    }
  }
  const prefixes = new Set(players.map((p) => p.id.slice(0, 2)));
  for (const k of prefixes) assert.ok(meta.field_sources[k], "field_sources for " + k);
});
