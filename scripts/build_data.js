"use strict";
// Builds data/players.js from the Transfermarkt datasets snapshot (and, when
// present, data/raw/wikidata/players.json produced by fetch_wikidata.js).
// Usage: node --max-old-space-size=6000 scripts/build_data.js [--raw data/raw] [--out data/players.js]
// Idempotent: same inputs give the same output; written atomically.
const fs = require("node:fs");
const path = require("node:path");
const { loadTable } = require("./lib/csv.js");
const { acceptedRows, yearOf } = require("./lib/tournaments.js");
const { canonCountry } = require("./lib/countries.js");
const { qualifyPositions, RULE: POSITION_RULE } = require("./lib/positions.js");

const args = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = args.indexOf("--" + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const ROOT = path.join(__dirname, "..");
const RAW = path.resolve(ROOT, arg("raw", "data/raw"));
const OUT = path.resolve(ROOT, arg("out", "data/players.js"));

const warn = [];
const stats = {};
const bump = (k, n = 1) => (stats[k] = (stats[k] || 0) + n);

// ---------- Competition and club lookups ----------
const titleCase = (s) => s.replace(/-/g, " ").replace(/\b\p{L}/gu, (m) => m.toUpperCase());
const comps = new Map();
for (const c of loadTable(RAW, "competitions", ["competition_id", "name", "type", "country_name"])) {
  comps.set(c.competition_id, {
    id: c.competition_id,
    type: c.type,
    country: c.country_name || null,
    label: c.country_name ? titleCase(c.name) + " (" + c.country_name + ")" : titleCase(c.name),
  });
}
const clubs = new Map();
for (const c of loadTable(RAW, "clubs", ["club_id", "name", "domestic_competition_id"])) {
  const comp = comps.get(c.domestic_competition_id);
  clubs.set(c.club_id, {
    name: c.name,
    country: comp ? comp.country : null,
    league: comp && comp.type === "domestic_league" ? comp.label : null,
  });
}

// ---------- Players ----------
const SNAPSHOT_LAST_SEASON = 2025; // dataset holds 2025/26; "season" = start year
const GROUP = { Defender: "Defender", Midfield: "Midfielder", Attack: "Forward", Goalkeeper: "Goalkeeper" };
const players = new Map();
for (const p of loadTable(RAW, "players", [
  "player_id", "name", "first_name", "last_name", "last_season", "date_of_birth", "country_of_citizenship",
  "sub_position", "position", "current_club_id", "current_club_name", "international_caps",
  "highest_market_value_in_eur",
])) {
  let dob = (p.date_of_birth || "").slice(0, 10);
  if (dob && !(/^\d{4}-\d{2}-\d{2}$/.test(dob) && +dob.slice(0, 4) >= 1955 && +dob.slice(0, 4) <= 2015)) {
    bump("dob_out_of_range");
    dob = "";
  }
  const positions = [];
  if (p.sub_position && p.sub_position !== "Missing") positions.push(p.sub_position);
  if (GROUP[p.position] && !positions.includes(GROUP[p.position])) positions.push(GROUP[p.position]);
  const ls = Number(p.last_season);
  // Active: seen in 2025/26. Retired: not seen since 2023/24 or earlier. 2024/25 is ambiguous.
  const status = !Number.isFinite(ls) ? null : ls >= SNAPSHOT_LAST_SEASON ? "active" : ls <= 2023 ? "retired" : null;
  players.set(p.player_id, {
    id: "tm:" + p.player_id,
    name: (p.name || (p.first_name + " " + p.last_name)).trim(),
    dob: dob || null,
    dod: null,
    status,
    positions: positions.length ? positions : null,
    positionBasis: positions.length ? "declared" : null,
    nationalities: p.country_of_citizenship ? [p.country_of_citizenship.trim()] : null,
    career: null,
    careerComplete: false,
    honours: null,
    honoursComplete: false,
    scoredInFinals: null,
    finalsComplete: false,
    captain: null,
    rank: Math.min(5000, Math.round((Number(p.highest_market_value_in_eur) || 0) / 100000)),
    _club: p.current_club_id,
    _clubName: p.current_club_name,
  });
}
bump("players", players.size);

// ---------- Career from transfers ----------
const PSEUDO = /^(retired|without club|career break|unknown|own youth)$/i;
const YOUTH = /\b(U\s?\d{2}|youth|juniors?|primavera|reserves?|II|B)\b/;
const seasonKey = (s) => {
  const m = /^(\d{2})\/(\d{2})$/.exec(s || "");
  if (!m) return 0;
  const yy = Number(m[1]);
  return (yy <= 50 ? 2000 : 1900) + yy;
};
// Optional: Transfermarkt club id -> city/country from Wikidata (scripts/fetch_club_cities.js).
const cityFile = path.join(RAW, "wikidata", "club_cities.json");
const CLUB_PLACE = fs.existsSync(cityFile) ? JSON.parse(fs.readFileSync(cityFile, "utf8")) : {};
const clubEntry = (id, fallbackName) => {
  const c = clubs.get(id);
  const name = c ? c.name : fallbackName;
  if (!name || PSEUDO.test(name)) return null;
  const place = CLUB_PLACE[id] || {};
  const e = { club: name };
  const country = (c && c.country) || place.country;
  if (country) e.country = country;
  if (place.city) e.city = place.city;
  if (c && c.league) e.league = c.league;
  if (YOUTH.test(name)) e.youth = true;
  return e;
};
const byPlayer = new Map();
for (const t of loadTable(RAW, "transfers", [
  "player_id", "transfer_date", "transfer_season", "from_club_id", "to_club_id", "from_club_name", "to_club_name",
])) {
  if (!players.has(t.player_id)) continue;
  if (!byPlayer.has(t.player_id)) byPlayer.set(t.player_id, []);
  byPlayer.get(t.player_id).push(t);
}
for (const [pid, ts] of byPlayer) {
  ts.sort((a, b) => seasonKey(a.transfer_season) - seasonKey(b.transfer_season) || a.transfer_date.localeCompare(b.transfer_date));
  const seq = [];
  const push = (e, id) => {
    if (e && (seq.length === 0 || seq[seq.length - 1].id !== id)) seq.push({ id, e });
  };
  push(clubEntry(ts[0].from_club_id, ts[0].from_club_name), ts[0].from_club_id);
  for (const t of ts) push(clubEntry(t.to_club_id, t.to_club_name), t.to_club_id);
  const p = players.get(pid);
  if (p.status !== "retired" && p._club) push(clubEntry(p._club, p._clubName), p._club);
  if (seq.length) p.career = seq.map((s) => s.e);
}
bump("players_with_career", [...players.values()].filter((p) => p.career).length);

// ---------- Honours and final scorers, derived from match data ----------
const games = new Map();
for (const g of loadTable(RAW, "games", [
  "game_id", "competition_id", "season", "round", "date", "home_club_id", "away_club_id",
  "home_club_goals", "away_club_goals", "home_club_position", "away_club_position",
])) games.set(g.game_id, g);

// Leagues with a plain final table (no playoff decides the title); verified spot check below.
const TITLE_LEAGUES = new Set(["GB1", "ES1", "IT1", "L1", "FR1", "NL1", "PO1", "TR1", "BRA1", "RU1", "UKR1", "PL1", "NO1", "SE1", "SA1", "SC1", "DK1"]);
const CUP_FINALS = new Set([...comps.values()].filter((c) => c.type === "domestic_cup").map((c) => c.id).concat(["CL", "EL", "UCOL"]));
const INTL = new Set(["FIWC", "EURO", "COPA", "AFCN", "AFAC"]);
const seasonLabel = (s) => s + "/" + String(Number(s) + 1).slice(2);

// key "comp|season|clubId" -> honour
const honourKeys = new Map();
const champions = {};
{
  const last = new Map(); // comp|season|club -> {date, pos}
  for (const g of games.values()) {
    if (!TITLE_LEAGUES.has(g.competition_id)) continue;
    for (const [club, pos] of [[g.home_club_id, g.home_club_position], [g.away_club_id, g.away_club_position]]) {
      const k = g.competition_id + "|" + g.season + "|" + club;
      const cur = last.get(k);
      if (!cur || g.date > cur.date) last.set(k, { date: g.date, pos: Number(pos) });
    }
  }
  const best = new Map(); // comp|season -> {club, date}
  for (const [k, v] of last) {
    if (v.pos !== 1) continue;
    const [comp, season, club] = k.split("|");
    const ck = comp + "|" + season;
    const cur = best.get(ck);
    if (!cur || v.date > cur.date) best.set(ck, { club, date: v.date });
    else if (v.date === cur.date) cur.tie = true;
  }
  for (const [ck, b] of best) {
    const [comp, season] = ck.split("|");
    if (b.tie) { bump("title_ties_skipped"); continue; }
    honourKeys.set(comp + "|" + season + "|" + b.club, {
      type: "league", name: comps.get(comp).label + " champion", year: seasonLabel(season),
    });
    (champions[comp] = champions[comp] || {})[season] = clubs.has(b.club) ? clubs.get(b.club).name : b.club;
  }
}
const finalsGameIds = new Set();
const finalComp = new Map(); // game_id -> competition id
for (const g of games.values()) {
  if (g.round.trim().toLowerCase() !== "final") continue;
  const comp = g.competition_id;
  const hg = Number(g.home_club_goals);
  const ag = Number(g.away_club_goals);
  if (INTL.has(comp) || ["CL", "EL"].includes(comp)) {
    finalsGameIds.add(g.game_id);
    finalComp.set(g.game_id, comp);
  }
  if (!(INTL.has(comp) || CUP_FINALS.has(comp))) continue;
  if (!Number.isFinite(hg) || !Number.isFinite(ag) || hg === ag) { bump("finals_undecided_skipped"); continue; }
  const winner = hg > ag ? g.home_club_id : g.away_club_id;
  honourKeys.set(comp + "|" + g.season + "|" + winner, {
    type: INTL.has(comp) ? "international_tournament" : "major_cup",
    name: comps.get(comp).label + " winner",
    year: INTL.has(comp) ? g.date.slice(0, 4) : seasonLabel(g.season),
  });
}
bump("honour_keys", honourKeys.size);

const earned = new Map(); // pid -> Map(dedupeKey -> honour)
for (const a of loadTable(RAW, "appearances", ["player_id", "game_id", "player_club_id", "competition_id"])) {
  const g = games.get(a.game_id);
  if (!g || !players.has(a.player_id)) continue;
  const h = honourKeys.get(a.competition_id + "|" + g.season + "|" + a.player_club_id);
  if (!h) continue;
  const key = a.competition_id + "|" + g.season;
  if (!earned.has(a.player_id)) earned.set(a.player_id, new Map());
  earned.get(a.player_id).set(key, h);
}
// Matchday squads (starters and bench) give tournament winners and team captains.
const captains = new Map(); // pid -> {club, country}
const starts = new Map(); // pid -> {position: starts}
for (const l of loadTable(RAW, "game_lineups", ["game_id", "player_id", "club_id", "team_captain", "type", "position"])) {
  const g = games.get(l.game_id);
  if (!g || !players.has(l.player_id)) continue;
  if (l.type === "starting_lineup" && l.position) {
    if (!starts.has(l.player_id)) starts.set(l.player_id, {});
    const c = starts.get(l.player_id);
    c[l.position] = (c[l.position] || 0) + 1;
  }
  const comp = comps.get(g.competition_id);
  if (INTL.has(g.competition_id)) {
    const h = honourKeys.get(g.competition_id + "|" + g.season + "|" + l.club_id);
    if (h) {
      if (!earned.has(l.player_id)) earned.set(l.player_id, new Map());
      earned.get(l.player_id).set(g.competition_id + "|" + g.season, h);
    }
  }
  if (l.team_captain === "1") {
    if (!captains.has(l.player_id)) captains.set(l.player_id, { club: null, country: null });
    const c = captains.get(l.player_id);
    if (comp && comp.type === "national_team_competition") c.country = true;
    else c.club = true;
  }
}
for (const [pid, c] of captains) players.get(pid).captain = c;
// Positions actually played: starts per position, with a minimum-starts and minimum-share rule.
for (const [pid, counts] of starts) {
  const q = qualifyPositions(counts);
  if (!q) continue;
  const p = players.get(pid);
  p.positions = q.positions;
  p.positionBasis = "played";
  p.positionStats = { total: q.total, rows: q.stats };
}
bump("players_with_played_positions", [...players.values()].filter((p) => p.positionBasis === "played").length);
bump("players_who_captained", captains.size);
for (const [pid, m] of earned) players.get(pid).honours = [...m.values()].sort((x, y) => String(x.year).localeCompare(String(y.year)));
bump("players_with_honours", earned.size);

const scorers = new Map();
for (const e of loadTable(RAW, "game_events", ["game_id", "type", "player_id", "description"])) {
  if (e.type !== "Goals" || !finalsGameIds.has(e.game_id) || !players.has(e.player_id)) continue;
  if (/own[- ]?goal/i.test(e.description || "")) continue;
  const g = games.get(e.game_id);
  const comp = finalComp.get(e.game_id);
  if (!scorers.has(e.player_id)) scorers.set(e.player_id, new Map());
  scorers.get(e.player_id).set(e.game_id, { competition: comps.get(comp).label, year: g.date.slice(0, 4) });
}
for (const [pid, m] of scorers) {
  const p = players.get(pid);
  p.scoredInFinals = [...m.values()];
}
bump("players_with_final_goals", scorers.size);

// ---------- Optional Wikidata layer (all-time players) ----------
let wikidataUsed = false;
// Wikidata "member of sports team" also lists national and youth national sides and
// football associations; those are not clubs, so they are removed from career lists.
const NOT_A_CLUB = /\bnational\b.*\b(team|squad)\b|\bnational\b.*football|\bunder[- ]?\d+\b.*team|football association\b/i;
const wdFile = path.join(RAW, "wikidata", "players.json");
if (fs.existsSync(wdFile)) {
  const wd = JSON.parse(fs.readFileSync(wdFile, "utf8"));
  const tmIds = new Set([...players.values()].map((p) => p.id));
  let added = 0;
  for (const w of wd.players) {
    if (w.tm && tmIds.has("tm:" + w.tm)) continue; // already covered by Transfermarkt
    players.set("wd:" + w.qid, {
      id: "wd:" + w.qid, name: w.name, dob: w.dob || null, dod: w.dod || null,
      status: w.dod ? "retired" : w.dob && Number(w.dob.slice(0, 4)) < 1982 ? "retired" : null,
      positions: w.positions && w.positions.length ? w.positions : null,
      positionBasis: w.positions && w.positions.length ? "declared" : null,
      nationalities: w.nationalities && w.nationalities.length ? w.nationalities : null,
      career: (() => {
        const clubsOnly = (w.career || []).filter((c) => !NOT_A_CLUB.test(c.club));
        return clubsOnly.length ? clubsOnly : null;
      })(),
      careerComplete: false,
      honours: null, honoursComplete: false, scoredInFinals: null, finalsComplete: false, captain: null,
      rank: Math.min(5000, w.sitelinks || 0),
    });
    added++;
  }
  wikidataUsed = true;
  bump("wikidata_players_added", added);
}

// ---------- Tournament winners from Wikidata squad records (all eras) ----------
const tFile = path.join(RAW, "wikidata", "tournaments.json");
if (fs.existsSync(tFile)) {
  const rows = acceptedRows(JSON.parse(fs.readFileSync(tFile, "utf8")).rows);
  let credited = 0;
  for (const r of rows) {
    const p = (r.tm && players.get(r.tm)) || players.get("wd:" + r.qid);
    if (!p) continue;
    const year = yearOf(r.edition);
    const name = r.family + " winner";
    if (!p.honours) p.honours = [];
    if (p.honours.some((h) => h.type === "international_tournament" && h.name === name && h.year === year)) continue;
    p.honours.push({ type: "international_tournament", name, year, src: "wikidata" });
    p.honours.sort((x, y) => String(x.year).localeCompare(String(y.year)));
    credited++;
  }
  wikidataUsed = true;
  bump("tournament_honours_added", credited);
}

// ---------- Validate, summarise, write ----------
const list = [...players.values()].map((p) => {
  const { _club, _clubName, ...rest } = p;
  if (rest.nationalities) rest.nationalities = [...new Set(rest.nationalities.map(canonCountry))];
  if (rest.career) for (const c of rest.career) if (c.country) c.country = canonCountry(c.country);
  return rest;
});
if (list.length < 1000) throw new Error("too few players built: " + list.length);
const byDecade = {};
for (const p of list) {
  const d = p.dob ? p.dob.slice(0, 3) + "0s" : "unknown";
  byDecade[d] = (byDecade[d] || 0) + 1;
}
const meta = {
  generated_utc: new Date().toISOString().slice(0, 19).replace("T", " "),
  pool: "all-time",
  sources_used: ["transfermarkt"].concat(wikidataUsed ? ["wikidata"] : []),
  transfermarkt_snapshot_through: "2026-07-06",
  counts_by_birth_decade: byDecade,
  field_sources: {
    tm: { dob: "transfermarkt", status: "transfermarkt", positions: "transfermarkt", nationalities: "transfermarkt", career: "transfermarkt", honours: "transfermarkt", scoredInFinals: "transfermarkt", captain: "transfermarkt" },
    wd: { dob: "wikidata", status: "wikidata", positions: "wikidata", nationalities: "wikidata", career: "wikidata", honours: "wikidata" },
  },
  positions_rule: "A position counts when the player started there in at least " + POSITION_RULE.minGames + " matches and at least " + Math.round(POSITION_RULE.minShare * 100) + "% of their counted starts, with at least " + POSITION_RULE.minTotal + " counted starts (match data 2012 onward). Otherwise the declared position is used.",
  honours_note: "Honours cover league titles (selected leagues), domestic cups, Champions/Europa League won while appearing in the match data (2012 onward) and major tournaments won as a squad member (from lineup data). Captaincy comes from lineup captain flags in the same games. Absence means no evidence, not a confirmed no.",
  status_note: "Active = seen in 2025/26. Retired = not seen since 2023/24. 2024/25 is left unknown.",
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const tmp = OUT + ".tmp";
fs.writeFileSync(tmp, "globalThis.BALL_WIKI_DATA=" + JSON.stringify({ meta, players: list }) + ";\n");
fs.renameSync(tmp, OUT);

console.log("wrote", OUT, (fs.statSync(OUT).size / 1e6).toFixed(1) + " MB,", list.length, "players");
console.log("stats", stats);
console.log("birth decades", byDecade);
for (const c of ["GB1", "ES1", "IT1", "L1", "FR1"]) {
  const m = champions[c] || {};
  console.log("champions", c, Object.keys(m).sort().map((s) => s + ":" + m[s]).join(" | "));
}
