"use strict";
// Static description of every data source. Shown in the app's Sources panel
// and mirrored in README.md. "In this build" status comes from data/players.js
// (meta.sources_used), never from this file.

const SOURCES = [
  {
    id: "transfermarkt",
    name: "Transfermarkt datasets (dcaribou)",
    supplies:
      "Modern-era players only (born 1970s onward): one position and one citizenship per player, birth date, international caps, transfers, goal events, 65 competitions.",
    licence:
      "CC0 1.0 for the dataset. The underlying facts are compiled from Transfermarkt.",
    coverage:
      "Frozen snapshot: games to 2026-07-06, appearances to 2026-06-28. Updates are paused.",
    url: "https://github.com/dcaribou/transfermarkt-datasets",
  },
  {
    id: "wikidata",
    name: "Wikidata",
    supplies:
      "All-time players: identity, birth and death dates, positions, citizenships, career clubs with dates, honours.",
    licence: "CC0 1.0",
    coverage:
      "Completeness varies by player and era. Missing values are shown as unknown, never guessed.",
    url: "https://www.wikidata.org",
  },
  {
    id: "wikipedia",
    name: "Wikipedia",
    supplies:
      "Career history, honours, captaincy and final scorers where Wikidata is incomplete.",
    licence: "CC BY-SA 4.0. Attribution and a link to the article are required.",
    coverage: "Read per player at build time; article link kept with the data.",
    url: "https://en.wikipedia.org",
  },
];

if (typeof module !== "undefined" && module.exports) {
  module.exports = { SOURCES };
} else {
  globalThis.BallWiki = Object.assign(globalThis.BallWiki || {}, { SOURCES });
}
