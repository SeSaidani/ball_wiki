"use strict";
// Builds dist/ (the static app plus data/players.js) and publishes it to the
// gh-pages branch, which GitHub Pages serves. The gh-pages branch is rewritten as a
// single commit each time, so the large data file never piles up in history.
// Usage: node scripts/publish_pages.js [--no-push]
// Only ever force-pushes refs/heads/gh-pages. Arguments go through argv, not a shell.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const noPush = process.argv.includes("--no-push");
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

const dataFile = path.join(ROOT, "data", "players.js");
if (!fs.existsSync(dataFile)) throw new Error("data/players.js is missing: run scripts/build_data.js first");
const html = fs.readFileSync(path.join(ROOT, "src", "index.html"), "utf8");
if (!html.includes('src="../data/players.js"')) throw new Error("index.html no longer references ../data/players.js");

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, "data"), { recursive: true });
for (const f of fs.readdirSync(path.join(ROOT, "src"))) {
  if (f === "index.html") continue;
  fs.copyFileSync(path.join(ROOT, "src", f), path.join(DIST, f));
}
// In dist the data sits next to the page, not one folder up.
fs.writeFileSync(path.join(DIST, "index.html"), html.replace('src="../data/players.js"', 'src="data/players.js"'));
fs.copyFileSync(dataFile, path.join(DIST, "data", "players.js"));
fs.writeFileSync(path.join(DIST, ".nojekyll"), "");
const size = (fs.statSync(path.join(DIST, "data", "players.js")).size / 1e6).toFixed(1);
console.log("built", DIST, "(data file " + size + " MB)");

if (noPush) process.exit(0);

const remote = git(ROOT, "remote", "get-url", "origin");
const email = git(ROOT, "config", "user.email");
const name = git(ROOT, "config", "user.name");
git(DIST, "init", "-q", "-b", "gh-pages");
git(DIST, "config", "user.email", email);
git(DIST, "config", "user.name", name);
git(DIST, "add", "-A");
git(DIST, "commit", "-q", "-m", "Publish site " + new Date().toISOString().slice(0, 10));
git(DIST, "push", "--force", remote, "HEAD:refs/heads/gh-pages");
console.log("pushed gh-pages to", remote);
