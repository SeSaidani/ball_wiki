"use strict";
// Keeps only tournament rows whose edition has exactly one distinct recorded winner.
// Wikidata sometimes lists several "winners" for one edition (e.g. a finalist added
// by mistake); crediting any of them would be a guess, so such editions are dropped.
function acceptedRows(rows) {
  const winners = new Map();
  for (const r of rows) {
    if (!winners.has(r.edition)) winners.set(r.edition, new Set());
    winners.get(r.edition).add(r.winner);
  }
  return rows.filter((r) => winners.get(r.edition).size === 1);
}

const yearOf = (edition) => {
  const m = /(?:^|\D)((?:19|20)\d\d)(?:\D|$)/.exec(edition);
  return m ? m[1] : null;
};

module.exports = { acceptedRows, yearOf };
