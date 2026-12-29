#!/usr/bin/env node
/* Radar for Truth — pre-release integrity audit.
   Zero dependencies. Usage: node scripts/audit.js
   Verifies, before each release:
   - all 66 bundled BSB book files exist, totaling
     1,189 chapters and 31,102 verses, matching the
     pinned SHA-256 bundle checksum (66 book files in
     filename order, each preceded by its filename and
     a newline, content followed by a newline — the
     same scope verify.mjs pins; it pins this app's
     copy, not an upstream BSB release);
   - every file named in the Service Worker precache
     and the offline download manifests (Download All
     and Core) exists in the repository — zero broken
     offline cache URLs;
   - the displayed app version (Settings, Sources &
     credits) matches the version in index.html, the
     app.js offline cache name, RADAR_BUILD, the
     sw.js cache name, and the sw.js build
     announcement, so offline updates and cross-tab
     fencing trigger cleanly.
   Prints a pass/fail summary table; exit code 1 on
   any mismatch. */
"use strict";
const { createHash } = require("node:crypto");
const { existsSync, readFileSync, readdirSync } =
  require("node:fs");
const { dirname, join } = require("node:path");
const vm = require("node:vm");

const root = join(dirname(__filename), "..");
const EXPECTED = {
  books: 66, chapters: 1189, verses: 31102,
  checksum:
    "1adaf2bdeaeaff96a9cb7ffefc42a67f95cc5282a5a8780f6702d3ca7edae81c"
};
const rows = [];
const row = (label, ok, detail) =>
  rows.push([label, !!ok, detail || ""]);

/* ---- bundled BSB books ---- */
const booksDir = join(root, "data", "books");
let files = [];
try {
  files = readdirSync(booksDir)
    .filter(f => f.endsWith(".js")).sort();
} catch (e) { /* missing dir: counts below fail plainly */ }
row("66 book files present",
  files.length === EXPECTED.books,
  files.length + " files in data/books");

const sandbox = { window: {} };
vm.createContext(sandbox);
let chapters = 0, verses = 0, loadError = "";
for (const f of files) {
  try {
    vm.runInContext(readFileSync(join(booksDir, f), "utf8"),
      sandbox, { filename: f });
  } catch (e) { loadError = f + ": " + e.message; }
}
const books = sandbox.window.RADAR_BOOKS || {};
for (const name of Object.keys(books)) {
  const chs = books[name].chapters || [];
  chapters += chs.length;
  verses += chs.reduce((a, c) => a + c.length, 0);
}
row("66 books load", Object.keys(books).length === EXPECTED.books && !loadError,
  Object.keys(books).length + " books" +
  (loadError ? "; " + loadError : ""));
row("1,189 chapters", chapters === EXPECTED.chapters,
  chapters + " chapters");
row("31,102 verses", verses === EXPECTED.verses,
  verses + " verses");

const hash = createHash("sha256");
for (const f of files) {
  hash.update(f + "\n");
  hash.update(readFileSync(join(booksDir, f)));
  hash.update("\n");
}
const checksum = hash.digest("hex");
row("bundle checksum pinned",
  checksum === EXPECTED.checksum, checksum);

/* ---- offline manifests exist on disk ---- */
const appJs = readFileSync(join(root, "app.js"), "utf8");
const swJs = readFileSync(join(root, "sw.js"), "utf8");
const idxHtml = readFileSync(join(root, "index.html"), "utf8");

vm.runInContext(
  readFileSync(join(root, "data", "bookmeta.js"), "utf8"),
  sandbox, { filename: "bookmeta.js" });
const bookmeta = sandbox.window.RADAR_BOOKMETA || [];

function listedFiles(fnName) {
  const m = appJs.match(new RegExp(
    "function " + fnName + "\\(\\) \\{([\\s\\S]*?)\\n\\}"));
  if (!m) return null;
  return [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1])
    .filter(f => /\.(html|css|js|json|svg|png)$/.test(f) &&
      f !== ".js" && !f.endsWith("/"));
}
function manifestCheck(label, named, extra) {
  if (!named) { row(label, false, "manifest not found in app.js"); return; }
  const all = named.concat(extra);
  const missing = all.filter(f => !existsSync(join(root, f)));
  row(label, missing.length === 0,
    all.length + " files, " + missing.length + " missing" +
    (missing.length ? "; e.g. " + missing.slice(0, 5).join(", ") : ""));
}
manifestCheck("Download All manifest files exist",
  listedFiles("offlineFileList"),
  bookmeta.map(b => "data/books/" + b.slug + ".js").concat(
    bookmeta.map(b => "data/morph/" + b.slug + ".js"),
    bookmeta.map(b => "data/literal/" + b.slug + ".js"),
    bookmeta.map(b => "data/annotated/" + b.slug + ".js"),
    bookmeta.map(b => "data/majority/" + b.slug + ".js")));
manifestCheck("Core offline manifest files exist",
  listedFiles("offlineCoreFileList"),
  bookmeta.map(b => "data/books/" + b.slug + ".js"));

const coreMatch = swJs.match(/const CORE = \[([\s\S]*?)\];/);
const coreFiles = coreMatch
  ? [...coreMatch[1].matchAll(/"([^"]+)"/g)].map(x => x[1])
  : null;
if (!coreFiles) {
  row("Service Worker precache files exist", false,
    "CORE list not found in sw.js");
} else {
  const missing = coreFiles.filter(f =>
    !existsSync(join(root, f)));
  row("Service Worker precache files exist",
    missing.length === 0,
    coreFiles.length + " files, " + missing.length +
    " missing" + (missing.length
      ? "; e.g. " + missing.slice(0, 5).join(", ") : ""));
}

/* ---- version alignment ---- */
const shown = (idxHtml.match(
  /Radar for Truth — Web (v\d+)/) || [])[1] || "";
const settingsShown = (idxHtml.match(
  /id="settingsSourcesStatus">Web (v\d+)/) || [])[1] || "";
const appCache = (appJs.match(
  /OFFLINE_CACHE = "radar-reference-completion-(v\d+)"/) || [])[1] || "";
const swCache = (swJs.match(
  /const CACHE = "radar-reference-completion-(v\d+)"/) || [])[1] || "";
const radarBuild = (appJs.match(
  /const RADAR_BUILD = (\d+);/) || [])[1] || "";
const swBuild = (swJs.match(
  /type: "radar-build-active",\s*build: (\d+)/) || [])[1] || "";
const shownBuild = shown.replace(/^v/, "");
row("version matches HTML / app.js / sw.js",
  !!shown && shown === settingsShown &&
  shown === appCache && shown === swCache &&
  shownBuild === radarBuild && shownBuild === swBuild,
  "Sources " + (shown || "?") + ", Settings " +
  (settingsShown || "?") + ", app cache " +
  (appCache || "?") + ", sw cache " + (swCache || "?") +
  ", RADAR_BUILD " + (radarBuild || "?") +
  ", sw build " + (swBuild || "?"));

/* ---- summary table ---- */
const width = Math.max(...rows.map(r => r[0].length));
console.log("\nRadar for Truth — pre-release audit\n");
for (const [label, ok, detail] of rows) {
  console.log((ok ? "PASS " : "FAIL ") +
    label.padEnd(width) + "  " + detail);
}
const failures = rows.filter(r => !r[1]).length;
console.log("\n" + (rows.length - failures) + "/" +
  rows.length + " checks passed" +
  (failures ? " — DO NOT RELEASE" : " — ready"));
process.exit(failures ? 1 : 0);
