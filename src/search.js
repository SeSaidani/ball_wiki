"use strict";
// Fuzzy player-name search. Plain string operations only: user input is never
// compiled into a RegExp (no ReDoS / pattern injection).

const MAX_QUERY_LENGTH = 80;
const FOLD = {
  "ø": "o",
  "ß": "ss",
  "đ": "d",
  "ł": "l",
  "æ": "ae",
  "œ": "oe",
  "þ": "th",
  "ð": "d",
  "ı": "i",
};

// Lowercase, fold letters NFKD does not decompose, strip diacritics and
// punctuation. Letters and digits of any script are kept.
function normalise(input) {
  if (typeof input !== "string") return "";
  return input
    .toLowerCase()
    .replace(/[øßđłæœþðı]/g, (ch) => FOLD[ch])
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// Optimal string alignment distance (Damerau-Levenshtein, adjacent swaps).
function osa(a, b) {
  const n = a.length;
  const m = b.length;
  if (n === 0) return m;
  if (m === 0) return n;
  const d = [];
  for (let i = 0; i <= n; i++) {
    d.push(new Array(m + 1).fill(0));
    d[i][0] = i;
  }
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[n][m];
}

// Edits tolerated for a query token of this length.
function allowedEdits(len) {
  if (len <= 3) return 0;
  if (len <= 6) return 1;
  return 2;
}

// Cost of matching one query token against one name token (Infinity = no match).
function tokenCost(q, t) {
  if (t === q) return 0;
  if (t.startsWith(q)) return 0.25;
  const allowed = allowedEdits(q.length);
  let best = Infinity;
  if (Math.abs(q.length - t.length) <= allowed) {
    const d = osa(q, t);
    if (d <= allowed) best = d;
  }
  if (allowed > 0 && t.length > q.length) {
    const d = osa(q, t.slice(0, q.length));
    if (d <= allowed) best = Math.min(best, d + 0.25);
  }
  return best;
}

function buildIndex(players) {
  return players.map((player) => {
    const raw = [player.name].concat(Array.isArray(player.aliases) ? player.aliases : []);
    const names = raw
      .map(normalise)
      .filter((s) => s.length > 0)
      .map((full) => ({ full, tokens: full.split(" ") }));
    return { player, names };
  });
}

function scoreEntry(entry, query, qTokens) {
  let best = -Infinity;
  for (const name of entry.names) {
    let total = 0;
    let ok = true;
    for (const q of qTokens) {
      let c = Infinity;
      for (const t of name.tokens) {
        const tc = tokenCost(q, t);
        if (tc < c) c = tc;
        if (c === 0) break;
      }
      if (c === Infinity) {
        ok = false;
        break;
      }
      total += c;
    }
    if (!ok) continue;
    let score = 1000 - total * 100;
    if (name.full === query) score += 40;
    else if (name.full.startsWith(query)) score += 20;
    if (score > best) best = score;
  }
  return best;
}

// Returns up to `limit` players, best match first. Ties: higher `rank`, then name.
function search(index, rawQuery, limit = 8) {
  if (typeof rawQuery !== "string") return [];
  const query = normalise(rawQuery.slice(0, MAX_QUERY_LENGTH));
  if (query.length < 2) return [];
  const qTokens = query.split(" ");
  const hits = [];
  for (const entry of index) {
    const score = scoreEntry(entry, query, qTokens);
    // Prominence (log scale) lets a famous "Cristiano Ronaldo" outrank a one-name namesake.
    if (score > -Infinity) hits.push({ player: entry.player, score: score + Math.log2(1 + (entry.player.rank || 0)) * 12 });
  }
  hits.sort(
    (a, b) =>
      b.score - a.score ||
      (b.player.rank || 0) - (a.player.rank || 0) ||
      a.player.name.localeCompare(b.player.name)
  );
  return hits.slice(0, limit).map((h) => h.player);
}

const searchApi = { normalise, osa, buildIndex, search, MAX_QUERY_LENGTH };
if (typeof module !== "undefined" && module.exports) {
  module.exports = searchApi;
} else {
  globalThis.BallWiki = Object.assign(globalThis.BallWiki || {}, searchApi);
}
