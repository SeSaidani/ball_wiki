"use strict";
// Minimal RFC-4180 CSV reader for gzip'd Transfermarkt tables. Data is untrusted:
// it is only parsed into strings, never executed or interpolated into code.
const fs = require("node:fs");
const zlib = require("node:zlib");
const path = require("node:path");

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cur);
      cur = "";
    } else if (c === "\n") {
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
    } else if (c !== "\r") cur += c;
  }
  if (cur || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

// Loads dir/<name>.csv.gz keeping only `cols`. Throws if a wanted column is absent.
function loadTable(dir, name, cols) {
  const file = path.join(dir, name + ".csv.gz");
  if (!fs.existsSync(file)) throw new Error("missing input table: " + file);
  const [header, ...rows] = parseCsv(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8"));
  const idx = {};
  for (const c of cols) {
    const i = header.indexOf(c);
    if (i < 0) throw new Error(name + ": expected column not found: " + c);
    idx[c] = i;
  }
  const out = [];
  for (const r of rows) {
    if (r.length < header.length) continue; // truncated trailing line
    const o = {};
    for (const c of cols) o[c] = r[idx[c]];
    out.push(o);
  }
  return out;
}

module.exports = { parseCsv, loadTable };
