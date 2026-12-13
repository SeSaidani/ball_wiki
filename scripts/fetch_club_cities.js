"use strict";
// Maps Transfermarkt club ids to a city and country using Wikidata (P7223 = Transfermarkt
// team ID, P159 = headquarters, P131 = located in, P17 = country). Writes
// data/raw/wikidata/club_cities.json as { "<tm club id>": { city, country } }.
// Usage: node scripts/fetch_club_cities.js
const fs = require("node:fs");
const path = require("node:path");
const { sparql, api, sleep } = require("./lib/wdq.js");

const OUT_DIR = path.join(__dirname, "..", "data", "raw", "wikidata");
const lastPart = (u) => u.split("/").pop();

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const rows = (
    await sparql("SELECT ?tm ?h ?r ?k WHERE { ?c wdt:P7223 ?tm. OPTIONAL { ?c wdt:P159 ?h } OPTIONAL { ?c wdt:P131 ?r } OPTIONAL { ?c wdt:P17 ?k } }")
  ).map((r) => ({ tm: r.tm.value, h: r.h ? lastPart(r.h.value) : null, r: r.r ? lastPart(r.r.value) : null, k: r.k ? lastPart(r.k.value) : null }));

  const ids = [...new Set(rows.flatMap((r) => [r.h, r.r, r.k]).filter(Boolean))];
  const labels = {};
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const res = await api({ action: "wbgetentities", ids: batch.join("|"), props: "labels", languages: "en", languagefallback: "1" });
    for (const id of batch) labels[id] = res.entities && res.entities[id] && res.entities[id].labels && res.entities[id].labels.en ? res.entities[id].labels.en.value : null;
    await sleep(500);
  }
  const out = {};
  for (const r of rows) {
    const city = (r.h && labels[r.h]) || (r.r && labels[r.r]) || null; // headquarters first, then admin location
    const country = (r.k && labels[r.k]) || null;
    if (!city && !country) continue;
    out[r.tm] = { city, country };
  }
  fs.writeFileSync(path.join(OUT_DIR, "club_cities.json"), JSON.stringify(out));
  console.log("clubs mapped:", Object.keys(out).length, "of", new Set(rows.map((r) => r.tm)).size, "| labels:", ids.length);
})().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
