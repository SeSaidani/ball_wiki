"use strict";
// Decides which positions a player "has played" from counts of starts per position.
// A position counts only if the player started there in at least `minGames` matches
// AND at least `minShare` of all their counted starts, so a one-off never qualifies.
// With fewer than `minTotal` counted starts there is not enough evidence: returns null
// and the caller falls back to the declared position.
const SPECIFIC = {
  Goalkeeper: "Goalkeeper",
  "Centre-Back": "Defender",
  "Right-Back": "Defender",
  "Left-Back": "Defender",
  "Defensive Midfield": "Midfielder",
  "Central Midfield": "Midfielder",
  "Attacking Midfield": "Midfielder",
  "Left Midfield": "Midfielder",
  "Right Midfield": "Midfielder",
  "Left Winger": "Forward",
  "Right Winger": "Forward",
  "Second Striker": "Forward",
  "Centre-Forward": "Forward",
};

const RULE = { minTotal: 10, minGames: 5, minShare: 0.1 };

function qualifyPositions(counts, rule = RULE) {
  const entries = Object.entries(counts).filter(([name, n]) => name in SPECIFIC && n > 0);
  const total = entries.reduce((s, [, n]) => s + n, 0);
  if (total < rule.minTotal) return null;
  entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  let qualified = entries.filter(([, n]) => n >= rule.minGames && n / total >= rule.minShare);
  if (qualified.length === 0) qualified = [entries[0]]; // evenly spread: keep the most used
  const specific = qualified.map(([name]) => name);
  const groups = [...new Set(specific.map((name) => SPECIFIC[name]))];
  return {
    positions: [...specific, ...groups],
    stats: entries.slice(0, 6).map(([name, n]) => [name, n, Math.round((n / total) * 100)]),
    total,
  };
}

module.exports = { qualifyPositions, SPECIFIC, RULE };
