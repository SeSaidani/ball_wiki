"use strict";
// Wikidata access via curl (Node's fetch truncated large SPARQL responses).
// All arguments are passed as an argv array, never through a shell.
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const run = promisify(execFile);

const UA = "ball-wiki-research/0.1 (personal football trivia helper)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Wikidata occasionally emits raw control characters inside strings, which is
// invalid JSON. They carry no meaning for us, so replace them with a space.
const clean = (text) => text.replace(/[\u0000-\u001f]/g, " ");

async function curlJson(url, params, accept, maxTime, post = false) {
  let lastErr;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const args = ["-s", "-f", ...(post ? [] : ["-G"]), url, "-H", "User-Agent: " + UA, "-H", "Accept: " + accept, "--max-time", String(maxTime)];
      for (const [k, v] of Object.entries(params)) args.push("--data-urlencode", k + "=" + v);
      const { stdout } = await run("curl", args, { maxBuffer: 300 * 1024 * 1024 });
      return JSON.parse(clean(stdout));
    } catch (e) {
      lastErr = e;
      await sleep(6000 * attempt);
    }
  }
  throw new Error("giving up after 6 attempts: " + (lastErr && lastErr.message ? lastErr.message.split("\n")[0] : "unknown"));
}

const sparql = async (query) =>
  (await curlJson("https://query.wikidata.org/sparql", { query, format: "json" }, "application/sparql-results+json", 170, true)).results.bindings;

const api = (params) => curlJson("https://www.wikidata.org/w/api.php", { ...params, format: "json" }, "application/json", 60);

module.exports = { sparql, api, sleep, clean };
