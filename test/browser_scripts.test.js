"use strict";
// Loads the browser scripts the way a page does: as classic scripts sharing one
// global scope. Top-level name clashes (e.g. two `const api`) only show up here.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SCRIPTS = ["sources.js", "search.js", "criteria.js"];

test("browser scripts load together without clashing and expose their API", () => {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const name of SCRIPTS) {
    const code = fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");
    assert.doesNotThrow(() => vm.runInContext(code, ctx, { filename: name }), name);
  }
  const bw = sandbox.BallWiki;
  assert.ok(Array.isArray(bw.SOURCES) && bw.SOURCES.length > 0);
  assert.equal(typeof bw.search, "function");
  assert.equal(typeof bw.buildIndex, "function");
  assert.ok(Array.isArray(bw.CRITERIA) && bw.CRITERIA.length === 15);
  assert.equal(typeof bw.evaluate, "function");
  assert.equal(typeof bw.ageYears, "function");
});
