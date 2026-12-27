"use strict";
// One pure function per criterion. Every evaluator returns:
//   true  = player satisfies it
//   false = player does not
//   null  = unknown (data missing). Unknown is never treated as a match.
//
// Player fields (null = unknown, [] = known to be none):
//   dob, dod            ISO "YYYY-MM-DD" (UTC dates)
//   status              "active" | "retired" | null
//   positions           string[] | null
//   nationalities       string[] | null   (any one matching counts)
//   career              [{club, country, league, city, from, to, loan, youth}] | null
//   honours             [{type, name, year}] | null
//        type: "league" | "major_cup" | "international_tournament" | "other"
//   scoredInFinals      [{competition, year}] | null
//   captain             {club: bool|null, country: bool|null} | null

function parseIso(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === "string" ? s : "");
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return { y, mo, d };
}

function utcToday(now) {
  const n = now instanceof Date ? now : new Date();
  return { y: n.getUTCFullYear(), mo: n.getUTCMonth() + 1, d: n.getUTCDate() };
}

// Whole years between dob and the end date (death date, else today, UTC).
function ageYears(player, now) {
  const born = parseIso(player.dob);
  if (!born) return null;
  const end = player.dod ? parseIso(player.dod) : utcToday(now);
  if (!end) return null;
  let age = end.y - born.y;
  if (end.mo < born.mo || (end.mo === born.mo && end.d < born.d)) age -= 1;
  return age >= 0 ? age : null;
}

// Evidence rule: finding a record gives true. Finding none gives false only when
// the record set is flagged complete; otherwise it is unknown ("no evidence").
const found = (hit, complete) => (hit ? true : complete === true ? false : null);

const hasHonour = (types) => (p) =>
  !Array.isArray(p.honours)
    ? null
    : found(p.honours.some((h) => types.includes(h.type)), p.honoursComplete);

const seniorCareer = (p) => (Array.isArray(p.career) ? p.career.filter((c) => !c.youth) : null);

const CRITERIA = [
  {
    id: "position",
    label: "Position",
    param: "position",
    test: (p, v) => (!v || !p.positions ? null : p.positions.includes(v)),
  },
  {
    id: "nationality",
    label: "Nationality",
    param: "nationality",
    test: (p, v) => (!v || !p.nationalities ? null : p.nationalities.includes(v)),
  },
  {
    id: "league",
    label: "Played in league",
    param: "league",
    test: (p, v) => {
      const c = seniorCareer(p);
      return !v || !c ? null : found(c.some((x) => x.league === v), p.careerComplete);
    },
  },
  {
    id: "city",
    label: "Played in city",
    param: "city",
    test: (p, v) => {
      const c = seniorCareer(p);
      return !v || !c ? null : found(c.some((x) => x.city === v), p.careerComplete);
    },
  },
  {
    id: "over30",
    label: "Over 30",
    param: null,
    test: (p, v, now) => {
      const a = ageYears(p, now);
      return a === null ? null : a > 30;
    },
  },
  {
    id: "under25",
    label: "Under 25",
    param: null,
    test: (p, v, now) => {
      const a = ageYears(p, now);
      return a === null ? null : a < 25;
    },
  },
  {
    id: "retired",
    label: "Retired",
    param: null,
    test: (p) => (p.status === "active" || p.status === "retired" ? p.status === "retired" : null),
  },
  {
    id: "active",
    label: "Active",
    param: null,
    test: (p) => (p.status === "active" || p.status === "retired" ? p.status === "active" : null),
  },
  {
    // Distinct countries' league systems at any tier; loans count, youth/reserve do not.
    id: "three_leagues",
    label: "Played in 3 leagues (3 countries)",
    param: null,
    test: (p) => {
      const c = seniorCareer(p);
      if (!c) return null;
      return found(new Set(c.map((x) => x.country).filter(Boolean)).size >= 3, p.careerComplete);
    },
  },
  {
    id: "major_trophy",
    label: "Won a major trophy",
    param: null,
    test: (p) => hasHonour(["league", "major_cup", "international_tournament"])(p),
  },
  {
    id: "scored_final",
    label: "Scored in a major final",
    param: null,
    test: (p) => (Array.isArray(p.scoredInFinals) ? found(p.scoredInFinals.length > 0, p.finalsComplete) : null),
  },
  {
    id: "won_league",
    label: "Won a league",
    param: null,
    test: (p) => hasHonour(["league"])(p),
  },
  {
    id: "international_tournament",
    label: "Won an international tournament",
    param: null,
    test: (p) => hasHonour(["international_tournament"])(p),
  },
  {
    id: "major_cup",
    label: "Won a major cup",
    param: null,
    test: (p) => hasHonour(["major_cup"])(p),
  },
  {
    id: "captain",
    label: "Captained club or country",
    param: null,
    test: (p) => {
      if (!p.captain) return null;
      const { club, country } = p.captain;
      if (club === true || country === true) return true;
      if (club === false && country === false) return false;
      return null;
    },
  },
];

// Pairs that can never both be true; the UI blocks selecting both.
const CONFLICTS = [
  ["over30", "under25"],
  ["active", "retired"],
];

function evaluate(id, player, param, now) {
  const c = CRITERIA.find((x) => x.id === id);
  if (!c) throw new Error("unknown criterion: " + String(id));
  return c.test(player, param, now);
}

function conflictsWith(id, otherId) {
  return CONFLICTS.some(([a, b]) => (a === id && b === otherId) || (a === otherId && b === id));
}

// May criterion `id` be chosen in a row when `others` (ids) are chosen in the
// other rows? Parameterised criteria (position, nationality, ...) may repeat
// with different values; a parameterless one repeated adds nothing.
function canChoose(id, others) {
  const c = CRITERIA.find((x) => x.id === id);
  if (!c) return false;
  return !others.some((o) => (o === id && !c.param) || conflictsWith(id, o));
}

const criteriaApi = { CRITERIA, CONFLICTS, evaluate, conflictsWith, canChoose, ageYears, parseIso };
if (typeof module !== "undefined" && module.exports) {
  module.exports = criteriaApi;
} else {
  globalThis.BallWiki = Object.assign(globalThis.BallWiki || {}, criteriaApi);
}
