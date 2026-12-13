"use strict";
// Fetches, from Wikidata, notable players who were in the squad of a senior men's
// tournament edition that their own country won. Writes data/raw/wikidata/tournaments.json.
// Rule: the player's only "country for sport" (P1532) must equal the winner's country,
// so players who changed federation are excluded (unknown, not guessed).
// Usage: node scripts/fetch_tournaments.js
const fs = require("node:fs");
const path = require("node:path");

const OUT_DIR = path.join(__dirname, "..", "data", "raw", "wikidata");
const { sparql, sleep } = require("./lib/wdq.js");

// Each family is queried per era so a single query stays well under Wikidata's 60 s limit
// (a longer query is cut off mid-response, which shows up as truncated JSON).
const ERAS = ["19[0-6][0-9]", "19[7-9][0-9]", "20[0-2][0-9]"];
const FAMILIES = [
  { name: "FIFA World Cup", regex: (y) => "^" + y + " FIFA World Cup$" },
  { name: "UEFA European Championship", regex: (y) => "^(UEFA Euro " + y + "|" + y + " UEFA European Championship)$" },
  { name: "Copa America", regex: (y) => "^(" + y + " Copa Am.rica|Copa Am.rica " + y + ")$" },
  { name: "Africa Cup of Nations", regex: (y) => "^(" + y + " Africa Cup of Nations|Africa Cup of Nations " + y + ")$" },
  { name: "AFC Asian Cup", regex: (y) => "^(" + y + " AFC Asian Cup|AFC Asian Cup " + y + ")$" },
];

const query = (regex) => `SELECT ?p ?tm ?l ?wl WHERE {
  ?p wdt:P106 wd:Q937857; wikibase:sitelinks ?sl. FILTER(?sl >= 10)
  ?p wdt:P1344 ?e. ?e rdfs:label ?l. FILTER(LANG(?l) = "en")
  FILTER(REGEX(STR(?l), "${regex}"))
  ?e wdt:P1346 ?w. ?w wdt:P17 ?wc. ?wc rdfs:label ?wl. FILTER(LANG(?wl) = "en")
  ?p wdt:P1532 ?wc.
  FILTER NOT EXISTS { ?p wdt:P1532 ?o. FILTER(?o != ?wc) }
  OPTIONAL { ?p wdt:P2446 ?tm } }`;

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const rows = [];
  for (const f of FAMILIES) {
    for (let i = 0; i < ERAS.length; i++) {
      const cache = path.join(OUT_DIR, "tournament_" + f.name.replace(/\W+/g, "_") + "_" + i + ".json");
      let part;
      if (fs.existsSync(cache)) part = JSON.parse(fs.readFileSync(cache, "utf8"));
      else {
        const t0 = Date.now();
        const res = await sparql(query(f.regex(ERAS[i])));
        part = res.map((r) => ({ qid: r.p.value.split("/").pop(), tm: r.tm ? r.tm.value : null, edition: r.l.value, winner: r.wl.value, family: f.name }));
        fs.writeFileSync(cache, JSON.stringify(part));
        console.log(f.name, ERAS[i], part.length, "rows", Math.round((Date.now() - t0) / 1000) + "s");
        await sleep(2000);
      }
      rows.push(...part);
    }
  }
  fs.writeFileSync(path.join(OUT_DIR, "tournaments.json"), JSON.stringify({ fetched_utc: new Date().toISOString(), rows }));
  const by = {};
  for (const r of rows) by[r.family] = (by[r.family] || 0) + 1;
  console.log("done", by);
})().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
