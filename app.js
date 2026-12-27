"use strict";
// UI wiring. Every value from the data file is untrusted: it is only ever put
// on the page through textContent / createTextNode, never innerHTML.
(function () {
  const BW = globalThis.BallWiki || {};
  const DATA = globalThis.BALL_WIKI_DATA;
  const $ = (id) => document.getElementById(id);

  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (k === "text") node.textContent = v;
        else if (k === "class") node.className = v;
        else node.setAttribute(k, v);
      }
    }
    for (const kid of kids) node.append(kid);
    return node;
  }

  const sourceName = (id) => {
    const s = (BW.SOURCES || []).find((x) => x.id === id);
    return s ? s.name : null;
  };

  // ---------- (i) sources popover ----------
  function setupInfo() {
    const btn = $("info");
    const panel = $("sources-panel");
    const used = new Set((DATA && DATA.meta && DATA.meta.sources_used) || []);
    $("sources-note").textContent =
      DATA && DATA.meta
        ? "Built " + DATA.meta.generated_utc + " UTC. Each value on a player card names its source."
        : "No data file loaded yet. Run: node scripts/build_data.js";
    for (const s of BW.SOURCES || []) {
      const li = el("li");
      li.append(el("strong", { text: s.name + (used.has(s.id) ? "" : " (not in this build)") }));
      li.append(el("br"), document.createTextNode(s.supplies));
      li.append(el("br"), el("span", { class: "small", text: "Licence: " + s.licence }));
      li.append(el("br"), el("a", { href: s.url, rel: "noopener noreferrer", target: "_blank", text: s.url }));
      $("sources-list").append(li);
    }
    const close = () => {
      panel.hidden = true;
      btn.setAttribute("aria-expanded", "false");
    };
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = panel.hidden;
      panel.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", (e) => {
      if (!panel.hidden && !panel.contains(e.target)) close();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
    });
  }
  setupInfo();

  if (!DATA || !Array.isArray(DATA.players) || DATA.players.length === 0) {
    const c = $("coverage");
    c.textContent = "No player data loaded yet. Run node scripts/build_data.js, then reload.";
    c.hidden = false;
    $("q").disabled = true;
    return;
  }

  // ---------- Coverage banner (states exactly what the data holds) ----------
  (function coverage() {
    const years = DATA.players.map((p) => (p.dob ? Number(p.dob.slice(0, 4)) : null)).filter(Boolean);
    const min = Math.min(...years);
    const c = $("coverage");
    c.replaceChildren(
      el("strong", { text: DATA.players.length.toLocaleString("en-GB") + " players" }),
      document.createTextNode(", born " + min + " to " + Math.max(...years) + ".")
    );
    if (min > 1960) {
      c.append(document.createTextNode(" Legends born before " + min + " are not in this build yet."));
    }
    c.hidden = false;
  })();

  // ---------- Data-derived option lists ----------
  const uniqSorted = (arr) => Array.from(new Set(arr.filter(Boolean))).sort((a, b) => a.localeCompare(b));
  const careerOf = (p) => (Array.isArray(p.career) ? p.career.filter((c) => !c.youth) : []);
  const OPTIONS = {
    position: uniqSorted(DATA.players.flatMap((p) => p.positions || [])),
    nationality: uniqSorted(DATA.players.flatMap((p) => p.nationalities || [])),
    league: uniqSorted(DATA.players.flatMap((p) => careerOf(p).map((c) => c.league))),
    city: uniqSorted(DATA.players.flatMap((p) => careerOf(p).map((c) => c.city))),
  };
  // A criterion is offered only if at least one player can answer it.
  const AVAILABLE = {};
  for (const c of BW.CRITERIA) {
    AVAILABLE[c.id] = c.param
      ? OPTIONS[c.param].length > 0
      : DATA.players.some((p) => BW.evaluate(c.id, p, null) !== null);
  }

  const index = BW.buildIndex(DATA.players);
  let current = null;

  // ---------- Search ----------
  const POS_ABBR = {
    Goalkeeper: "GK", "Centre-Back": "CB", "Right-Back": "RB", "Left-Back": "LB", "Defensive Midfield": "DM",
    "Central Midfield": "CM", "Attacking Midfield": "AM", "Left Midfield": "LM", "Right Midfield": "RM",
    "Left Winger": "LW", "Right Winger": "RW", "Second Striker": "SS", "Centre-Forward": "ST",
    Defender: "DF", Midfielder: "MF", Forward: "FW",
  };
  const POS_GROUPS = new Set(["Defender", "Midfielder", "Forward"]);
  const isSpecific = (name) => Boolean(POS_ABBR[name]) && !POS_GROUPS.has(name);
  const abbr = (p) => (p.positions && POS_ABBR[p.positions[0]]) || "⚽";

  function renderResults(players) {
    const ul = $("results");
    ul.replaceChildren();
    if (players.length === 0) {
      if ($("q").value.trim().length >= 2) ul.append(el("li", { class: "hint", text: "No match. Try fewer letters." }));
      return;
    }
    for (const p of players) {
      const bits = [p.dob ? "b. " + p.dob.slice(0, 4) : null, (p.nationalities || [])[0]].filter(Boolean);
      const btn = el("button", { type: "button" }, el("span", { text: p.name }), el("span", { class: "meta", text: bits.join(" · ") }));
      btn.addEventListener("click", () => selectPlayer(p));
      ul.append(el("li", null, btn));
    }
  }

  let timer = null;
  $("q").addEventListener("input", (e) => {
    clearTimeout(timer);
    const value = e.target.value;
    timer = setTimeout(() => renderResults(BW.search(index, value)), 120);
  });
  $("q").addEventListener("keydown", (e) => {
    const first = $("results").querySelector("button");
    if (e.key === "ArrowDown" && first) {
      e.preventDefault();
      first.focus();
    } else if (e.key === "Enter" && first) {
      first.click();
    }
  });
  $("results").addEventListener("keydown", (e) => {
    const btns = Array.from($("results").querySelectorAll("button"));
    const i = btns.indexOf(document.activeElement);
    if (e.key === "ArrowDown" && i < btns.length - 1) {
      e.preventDefault();
      btns[i + 1].focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      (i > 0 ? btns[i - 1] : $("q")).focus();
    }
  });

  // ---------- Player card ----------
  function field(dl, label, value, srcKey, player) {
    const dt = el("dt", { text: label });
    const dd = el("dd");
    if (value === null || value === undefined || value === "") {
      dd.append(el("span", { class: "unknown", text: "Not in our data" }));
    } else {
      dd.append(document.createTextNode(value));
      const fs = DATA.meta && DATA.meta.field_sources && DATA.meta.field_sources[String(player.id).slice(0, 2)];
      const src = fs && srcKey && sourceName(fs[srcKey]);
      if (src) dd.append(el("span", { class: "src", text: "[" + src + "]" }));
    }
    dl.append(dt, dd);
  }

  const MAX_LIST = 14;
  const clip = (items) => (items.length > MAX_LIST ? items.slice(0, MAX_LIST).join(", ") + " … +" + (items.length - MAX_LIST) : items.join(", "));

  function selectPlayer(p) {
    current = p;
    $("results").replaceChildren();
    $("q").value = p.name;
    const card = $("card");
    const age = BW.ageYears(p);
    card.replaceChildren(
      el(
        "div",
        { class: "pc-head" },
        el("div", { class: "badge-pos", text: abbr(p) }),
        el(
          "div",
          null,
          el("h2", { text: p.name }),
          el("div", { class: "sub", text: [p.status, age === null ? null : age + (p.dod ? " at death" : " years old")].filter(Boolean).join(" · ") })
        )
      )
    );
    const dl = el("dl");
    field(dl, "Born (UTC date)", p.dob ? p.dob + (p.dod ? "  died " + p.dod : "") : null, "dob", p);
    const posLabel = (n) => (isSpecific(n) ? POS_ABBR[n] : n);
    field(
      dl,
      p.positionBasis === "played" ? "Plays as" : "Position (declared)",
      p.positions && p.positions.map(posLabel).join(", "),
      "positions",
      p
    );
    if (p.positionStats) {
      field(
        dl,
        "Started as",
        p.positionStats.rows.map((r) => posLabel(r[0]) + " " + r[1] + " (" + r[2] + "%)").join(", ") + "  of " + p.positionStats.total + " starts",
        "positions",
        p
      );
    }
    field(dl, "Nationalities", p.nationalities && p.nationalities.join(", "), "nationalities", p);
    field(
      dl,
      "Clubs",
      Array.isArray(p.career) ? clip(p.career.map((c) => c.club + (c.loan ? " (loan)" : "") + (c.youth ? " (youth)" : ""))) : null,
      "career",
      p
    );
    field(
      dl,
      "Honours found",
      Array.isArray(p.honours) ? clip(p.honours.map((h) => h.name + (h.year ? " " + h.year : "") + (h.src ? " [Wikidata]" : ""))) : null,
      // Items from Wikidata carry their own tag, so skip the field-level source label then.
      Array.isArray(p.honours) && p.honours.some((h) => h.src) ? null : "honours",
      p
    );
    field(
      dl,
      "Scored in a final",
      Array.isArray(p.scoredInFinals) && p.scoredInFinals.length ? clip(p.scoredInFinals.map((f) => f.competition + " " + f.year)) : null,
      "scoredInFinals",
      p
    );
    card.append(dl);
    card.hidden = false;
    $("checks").hidden = false;
    evaluateRows();
  }

  // ---------- Three criteria rows ----------
  const rows = [];
  function buildRows() {
    const host = $("rows");
    for (let n = 0; n < 3; n++) {
      const sel = el("select", { "aria-label": "Criterion " + (n + 1) });
      sel.append(el("option", { value: "", text: "Choose a criterion" }));
      for (const c of BW.CRITERIA) {
        const opt = el("option", { value: c.id, text: c.label + (AVAILABLE[c.id] ? "" : " (no data in this build)") });
        if (!AVAILABLE[c.id]) opt.disabled = true;
        opt.dataset.unavailable = AVAILABLE[c.id] ? "" : "1";
        sel.append(opt);
      }
      const param = el("select", { "aria-label": "Value for criterion " + (n + 1), hidden: "" });
      const verdict = el("span", { class: "verdict", role: "status" });
      rows.push({ sel, param, verdict });
      sel.addEventListener("change", () => {
        refreshParam(rows[n]);
        refreshDisabled();
        evaluateRows();
      });
      param.addEventListener("change", () => {
        refreshDisabled();
        evaluateRows();
      });
      host.append(el("div", { class: "row" }, sel, param, verdict));
    }
  }

  function refreshParam(row) {
    const c = BW.CRITERIA.find((x) => x.id === row.sel.value);
    row.param.replaceChildren();
    if (c && c.param) {
      row.param.append(el("option", { value: "", text: "Choose " + c.param }));
      for (const v of OPTIONS[c.param] || []) {
        row.param.append(el("option", { value: v, text: c.param === "position" && isSpecific(v) ? POS_ABBR[v] + " \u00B7 " + v : v }));
      }
      row.param.hidden = false;
    } else {
      row.param.hidden = true;
    }
  }

  // A criterion already chosen elsewhere, or one that can never co-occur with
  // another chosen criterion, is disabled in the other rows.
  function refreshDisabled() {
    const chosen = rows.map((r) => r.sel.value);
    rows.forEach((row, i) => {
      for (const opt of row.sel.options) {
        if (!opt.value) continue;
        const others = chosen.filter((v, j) => j !== i && v);
        opt.disabled = !BW.canChoose(opt.value, others) || opt.dataset.unavailable === "1";
      }
      // Same criterion in another row: that row's value cannot be picked again.
      const taken = new Set(
        rows.filter((r, j) => j !== i && r.sel.value && r.sel.value === row.sel.value && r.param.value).map((r) => r.param.value)
      );
      for (const opt of row.param.options) {
        if (opt.value) opt.disabled = taken.has(opt.value);
      }
    });
  }

  function evaluateRows() {
    for (const row of rows) {
      row.verdict.className = "verdict";
      row.verdict.textContent = "";
      if (!current || !row.sel.value) continue;
      const result = BW.evaluate(row.sel.value, current, row.param.value || null);
      if (result === true) {
        row.verdict.classList.add("yes");
        row.verdict.textContent = "Matches";
      } else if (result === false) {
        row.verdict.classList.add("no");
        row.verdict.textContent = "Does not match";
      } else {
        row.verdict.classList.add("unk");
        row.verdict.textContent = "No evidence in our data";
      }
    }
  }

  buildRows();
})();
