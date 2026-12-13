"use strict";
// Fetches notable footballers (>= 10 Wikipedia language editions) born before 1982
// from Wikidata and assembles data/raw/wikidata/players.json.
// Design: SPARQL queries return IDs only (fast); English labels come from the
// entity API in batches of 50. Everything is cached on disk, so reruns resume.
// Usage: node scripts/fetch_wikidata.js [--assemble-only]
// Wikidata content is CC0. Responses are untrusted data, only ever parsed as JSON.
const fs = require("node:fs");
const path = require("node:path");

const OUT_DIR = path.join(__dirname, "..", "data", "raw", "wikidata");
const { sparql, api, sleep } = require("./lib/wdq.js");
const MIN_SITELINKS = 10;
const BATCH = 400;
const CONCURRENCY = 3;
const MAX_BORN = 1982; // exclusive

const lastPart = (u) => u.split("/").pop();
const NOT_NATIONAL = "FILTER NOT EXISTS { ?c wdt:P31 wd:Q6979593 }";
const values = (ids) => "VALUES ?p { " + ids.map((q) => "wd:" + q).join(" ") + " }";
const POOL_QUERY = `SELECT ?p ?dob ?sl WHERE { ?p wdt:P106 wd:Q937857; wikibase:sitelinks ?sl; wdt:P569 ?dob.
  FILTER(?sl >= ${MIN_SITELINKS} && YEAR(?dob) < ${MAX_BORN}) }`;
// Per-batch queries restricted to a VALUES list of player ids (fast).
const QUERIES = {
  meta: (ids) => `SELECT ?p ?dod ?tm WHERE { ${values(ids)} OPTIONAL { ?p wdt:P570 ?dod } OPTIONAL { ?p wdt:P2446 ?tm } }`,
  pos: (ids) => `SELECT ?p ?x WHERE { ${values(ids)} ?p wdt:P413 ?x }`,
  nat: (ids) => `SELECT ?p ?x WHERE { ${values(ids)} ?p wdt:P27 ?x }`,
  sport: (ids) => `SELECT ?p ?x WHERE { ${values(ids)} ?p wdt:P1532 ?x }`,
  clubs: (ids) => `SELECT ?p ?c ?start WHERE { ${values(ids)} ?p p:P54 ?st. ?st ps:P54 ?c. ${NOT_NATIONAL} OPTIONAL { ?st pq:P580 ?start } }`,
  clubattr: (ids) => `SELECT DISTINCT ?c ?k ?h WHERE { ${values(ids)} ?p wdt:P54 ?c. ${NOT_NATIONAL} OPTIONAL { ?c wdt:P17 ?k } OPTIONAL { ?c wdt:P159 ?h } }`,
};

function simplify(rows) {
  return rows.map((r) => {
    const o = {};
    for (const [k, v] of Object.entries(r)) o[k] = v.type === "uri" ? lastPart(v.value) : v.value;
    return o;
  });
}

const failures = [];
async function runPool(tasks, n) {
  let i = 0;
  const worker = async () => {
    while (i < tasks.length) {
      const t = tasks[i++];
      try {
        await t();
      } catch (e) {
        failures.push(e.message); // skipped; a rerun resumes from the cache
      }
      await sleep(1000);
    }
  };
  await Promise.all(Array.from({ length: n }, worker));
}

async function fetchQueries() {
  const poolFile = path.join(OUT_DIR, "q_pool_0_0.json");
  if (!fs.existsSync(poolFile)) {
    const t0 = Date.now();
    const rows = simplify(await sparql(POOL_QUERY));
    fs.writeFileSync(poolFile, JSON.stringify(rows));
    console.log("pool", rows.length, "rows", Math.round((Date.now() - t0) / 1000) + "s");
  }
  const ids = [...new Set(JSON.parse(fs.readFileSync(poolFile, "utf8")).map((r) => r.p))].sort();
  const tasks = [];
  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = ids.slice(i, i + BATCH);
    for (const kind of Object.keys(QUERIES)) {
      const file = path.join(OUT_DIR, `q_${kind}_${i}_${i + BATCH}.json`);
      if (fs.existsSync(file)) continue;
      tasks.push(async () => {
        const t0 = Date.now();
        const rows = simplify(await sparql(QUERIES[kind](batch)));
        fs.writeFileSync(file + ".tmp", JSON.stringify(rows));
        fs.renameSync(file + ".tmp", file);
        console.log(kind, i, rows.length, "rows", Math.round((Date.now() - t0) / 1000) + "s");
      });
    }
  }
  console.log("batch queries to run:", tasks.length);
  await runPool(tasks, CONCURRENCY);
}

function readQueries() {
  const out = {};
  for (const f of fs.readdirSync(OUT_DIR)) {
    const m = /^q_([a-z]+)_\d+_\d+\.json$/.exec(f);
    if (!m) continue;
    (out[m[1]] = out[m[1]] || []).push(...JSON.parse(fs.readFileSync(path.join(OUT_DIR, f), "utf8")));
  }
  return out;
}

async function fetchLabels(q) {
  const file = path.join(OUT_DIR, "labels.json");
  const labels = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  const need = new Set();
  const add = (x) => x && /^Q\d+$/.test(x) && !(x in labels) && need.add(x);
  for (const r of q.pool || []) add(r.p);
  for (const kind of ["pos", "nat", "sport"]) for (const r of q[kind] || []) add(r.x);
  for (const r of q.clubs || []) add(r.c);
  for (const r of q.clubattr || []) { add(r.k); add(r.h); }
  const ids = [...need];
  const batches = [];
  for (let i = 0; i < ids.length; i += 50) batches.push(ids.slice(i, i + 50));
  console.log("labels to fetch:", ids.length, "in", batches.length, "calls");
  let done = 0;
  const tasks = batches.map((batch) => async () => {
    const res = await api({ action: "wbgetentities", ids: batch.join("|"), props: "labels", languages: "en", languagefallback: "1" });
    for (const id of batch) {
      const e = res.entities && res.entities[id];
      labels[id] = e && e.labels && e.labels.en ? e.labels.en.value : null;
    }
    if (++done % 40 === 0) {
      fs.writeFileSync(file, JSON.stringify(labels));
      console.log("labels", done, "/", batches.length);
    }
  });
  await runPool(tasks, CONCURRENCY);
  fs.writeFileSync(file, JSON.stringify(labels));
  return labels;
}

// Wikidata position label -> our vocabulary (specific role first, then group).
const POS = {
  "association football goalkeeper": ["Goalkeeper"], goalkeeper: ["Goalkeeper"],
  defender: ["Defender"], "centre-back": ["Centre-Back", "Defender"], "central defender": ["Centre-Back", "Defender"],
  sweeper: ["Defender"], "full-back": ["Defender"], "wing-back": ["Defender"],
  "right-back": ["Right-Back", "Defender"], "left-back": ["Left-Back", "Defender"],
  midfielder: ["Midfielder"], "defensive midfielder": ["Defensive Midfield", "Midfielder"],
  "central midfielder": ["Central Midfield", "Midfielder"], "attacking midfielder": ["Attacking Midfield", "Midfielder"],
  "left midfielder": ["Left Midfield", "Midfielder"], "right midfielder": ["Right Midfield", "Midfielder"],
  playmaker: ["Attacking Midfield", "Midfielder"],
  forward: ["Forward"], striker: ["Centre-Forward", "Forward"], "centre-forward": ["Centre-Forward", "Forward"],
  winger: ["Forward"], "left winger": ["Left Winger", "Forward"], "right winger": ["Right Winger", "Forward"],
  "second striker": ["Second Striker", "Forward"],
};
const YOUTH = /\b(U\s?\d{2}|youth|juniors?|primavera|reserves?|II|B)\b/;
const UK_NATIONS = ["England", "Scotland", "Wales", "Northern Ireland"];
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s) && !Number.isNaN(Date.parse(s.slice(0, 10)));

function assemble(q, labels) {
  const L = (id) => labels[id] || null;
  const players = new Map();
  for (const r of q.pool || []) {
    const dob = r.dob.slice(0, 10);
    if (!isDate(dob) || +dob.slice(0, 4) < 1830 || +dob.slice(0, 4) > 1990) continue;
    if (!players.has(r.p)) players.set(r.p, { qid: r.p, name: L(r.p), dob, dod: null, tm: null, sitelinks: 0, pos: new Set(), nat: new Set(), sport: new Set(), clubs: [] });
    const p = players.get(r.p);
    if (dob < p.dob) p.dob = dob;
    p.sitelinks = Math.max(p.sitelinks, Number(r.sl) || 0);
  }
  for (const r of q.meta || []) {
    const p = players.get(r.p);
    if (!p) continue;
    if (r.dod && isDate(r.dod) && (!p.dod || r.dod.slice(0, 10) > p.dod)) p.dod = r.dod.slice(0, 10);
    if (r.tm) p.tm = r.tm;
  }
  for (const r of q.pos || []) { const p = players.get(r.p); if (p) for (const m of POS[(L(r.x) || "").toLowerCase()] || []) p.pos.add(m); }
  for (const r of q.nat || []) { const p = players.get(r.p); if (p && L(r.x)) p.nat.add(L(r.x)); }
  for (const r of q.sport || []) { const p = players.get(r.p); if (p && L(r.x)) p.sport.add(L(r.x)); }
  const attr = new Map();
  for (const r of q.clubattr || []) {
    const a = attr.get(r.c) || { country: null, city: null };
    if (r.k && L(r.k)) a.country = L(r.k);
    if (r.h && L(r.h)) a.city = L(r.h);
    attr.set(r.c, a);
  }
  for (const r of q.clubs || []) { const p = players.get(r.p); if (p && L(r.c)) p.clubs.push({ c: r.c, name: L(r.c), start: r.start && isDate(r.start) ? r.start.slice(0, 10) : "" }); }
  const out = [];
  for (const p of players.values()) {
    if (!p.name || /^Q\d+$/.test(p.name)) continue; // no usable English label
    const sport = [...p.sport];
    const nat = new Set(sport);
    for (const n of p.nat) {
      if (n === "United Kingdom" && sport.some((s) => UK_NATIONS.includes(s))) continue;
      nat.add(n);
    }
    p.clubs.sort((x, y) => x.start.localeCompare(y.start));
    const career = [];
    for (const c of p.clubs) {
      if (career.length && career[career.length - 1].club === c.name) continue;
      const a = attr.get(c.c) || {};
      const e = { club: c.name };
      if (a.country) e.country = a.country;
      if (a.city) e.city = a.city;
      if (YOUTH.test(c.name)) e.youth = true;
      career.push(e);
    }
    out.push({ qid: p.qid, name: p.name, dob: p.dob, dod: p.dod, tm: p.tm, sitelinks: p.sitelinks, positions: [...p.pos], nationalities: [...nat], career });
  }
  fs.writeFileSync(path.join(OUT_DIR, "players.json"), JSON.stringify({ fetched_utc: new Date().toISOString(), players: out }));
  const n = (f) => out.filter(f).length;
  console.log("assembled", out.length, "players;", n((x) => x.tm), "with a Transfermarkt id;", n((x) => x.positions.length), "with positions;",
    n((x) => x.nationalities.length), "with nationality;", n((x) => x.career.length), "with clubs;", n((x) => x.career.some((c) => c.city)), "with a club city");
}

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (!process.argv.includes("--assemble-only")) await fetchQueries();
  if (failures.length) {
    console.error(failures.length + " query batches failed; rerun to resume:", failures.slice(0, 3));
    process.exit(2);
  }
  const q = readQueries();
  const labels = process.argv.includes("--assemble-only") ? JSON.parse(fs.readFileSync(path.join(OUT_DIR, "labels.json"), "utf8")) : await fetchLabels(q);
  assemble(q, labels);
})().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
