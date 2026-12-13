"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { canonCountry } = require("../scripts/lib/countries.js");

test("variant spellings map to one name", () => {
  assert.equal(canonCountry("Korea, South"), "South Korea");
  assert.equal(canonCountry("South Korea"), "South Korea");
  assert.equal(canonCountry("Cote d'Ivoire"), "Ivory Coast");
  assert.equal(canonCountry("Czechia"), "Czech Republic");
  assert.equal(canonCountry("Türkiye"), "Turkey");
  assert.equal(canonCountry("St. Kitts & Nevis"), "Saint Kitts and Nevis");
});

test("unknown names and non-strings pass through unchanged", () => {
  assert.equal(canonCountry("Brazil"), "Brazil");
  assert.equal(canonCountry("  Spain "), "Spain");
  assert.equal(canonCountry(null), null);
});

test("England and Ireland are never merged into the United Kingdom", () => {
  assert.equal(canonCountry("England"), "England");
  assert.equal(canonCountry("Northern Ireland"), "Northern Ireland");
  assert.equal(canonCountry("Ireland"), "Ireland");
});

test("historical and long-form names collapse", () => {
  assert.equal(canonCountry("Kingdom of the Netherlands"), "Netherlands");
  assert.equal(canonCountry("Czechoslovak Socialist Republic"), "Czechoslovakia");
});
