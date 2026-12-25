#!/usr/bin/env node
/* Radar for Truth — runnable verification.
   No dependencies. Usage:
     node verify.mjs
       Counts books/chapters/verses from the bundled
       data/books/*.js, diffs the per-book table
       against README, recomputes the bundle checksum,
       checks the Download All manifest (126 files,
       all present), and counts traced entries
       (3,618 OT / 1,979 NT). Any drift exits 1.
     node verify.mjs path/to/bsb.txt
       Also diffs every bundled verse against a fresh
       bereanbible.com/bsb.txt download, verse by
       verse, printing that source file's SHA-256 and
       file date so a future BSB revision is
       distinguishable from this bundle drifting.
       Expected line shape: "Genesis 1:1<TAB>text"
       or "Genesis 1:1 text". Whitespace is normalized;
       words, punctuation, and capitalization are not.
   Needs Node 18 or newer (developed on Node 24);
   no dependencies.
   Exit code 0 = every check passed. */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = dirname(fileURLToPath(import.meta.url));
const booksDir = join(root, "data", "books");
const files = readdirSync(booksDir)
  .filter(f => f.endsWith(".js")).sort();

const EXPECTED = {
  books: 66, chapters: 1189, verses: 31102,
  downloadAll: 126, tracedOT: 3618, tracedNT: 1979,
  checksum:
    "1adaf2bdeaeaff96a9cb7ffefc42a67f95cc5282a5a8780f6702d3ca7edae81c"
};

let failures = 0;
const check = (label, ok, detail = "") => {
  console.log((ok ? "ok   " : "FAIL ") + label +
    (detail ? " — " + detail : ""));
  if (!ok) failures++;
};

/* Counts, from the bundle itself. */
const sandbox = { window: {} };
vm.createContext(sandbox);
for (const f of files) {
  vm.runInContext(readFileSync(join(booksDir, f), "utf8"),
    sandbox, { filename: f });
}
const books = sandbox.window.RADAR_BOOKS || {};
const names = Object.keys(books);
let chapters = 0, verses = 0;
for (const name of names) {
  chapters += books[name].chapters.length;
  for (const ch of books[name].chapters) verses += ch.length;
}
check("66 book files", files.length === EXPECTED.books,
  files.length + " files");
check("66 books", names.length === EXPECTED.books,
  names.length + " books");
check("1,189 chapters", chapters === EXPECTED.chapters,
  chapters + " chapters");
check("31,102 verses", verses === EXPECTED.verses,
  verses + " verses");

/* Bundle checksum: SHA-256 over the 66 book files in
   filename order, each preceded by its filename and a
   newline, content followed by a newline. It pins
   this app's copy, not an upstream BSB release
   (no upstream release number was recorded). */
const hash = createHash("sha256");
for (const f of files) {
  hash.update(f + "\n");
  hash.update(readFileSync(join(booksDir, f)));
  hash.update("\n");
}
const checksum = hash.digest("hex");
check("bundle checksum", checksum === EXPECTED.checksum,
  checksum);


/* Per-book table vs README: parse the published
   "Genesis 50/1,533 · ..." completeness list and
   diff every book against the bundle. */
const readme = readFileSync(join(root, "README.md"), "utf8");
const tableStart = readme.indexOf("Genesis 50/1,533");
const tableEnd = readme.indexOf("Total 66 books", tableStart);
const tableText = tableStart >= 0 && tableEnd > tableStart
  ? readme.slice(tableStart, tableEnd) : "";
const published = new Map();
for (const m of tableText.matchAll(
    /([1-3]? ?[A-Za-z]+(?: of [A-Za-z]+)?) (\d+)\/([\d,]+)/g)) {
  published.set(m[1].trim(),
    [Number(m[2]), Number(m[3].replace(/,/g, ""))]);
}
let tableMismatch = 0;
const tableExamples = [];
for (const name of names) {
  const ch = books[name].chapters.length;
  const vs = books[name].chapters.reduce((a, c) => a + c.length, 0);
  const pub = published.get(name) ||
    (name === "Psalm" ? published.get("Psalms") : undefined);
  if (!pub || pub[0] !== ch || pub[1] !== vs) {
    tableMismatch++;
    if (tableExamples.length < 5) tableExamples.push(
      name + " bundle " + ch + "/" + vs +
      " vs README " + (pub ? pub.join("/") : "missing"));
  }
}
for (const pubName of published.keys()) {
  const bundleName = pubName === "Psalms" ? "Psalm" : pubName;
  if (!books[bundleName]) {
    tableMismatch++;
    if (tableExamples.length < 5) tableExamples.push(
      pubName + " in README, missing in bundle");
  }
}
check("per-book table matches README",
  published.size === EXPECTED.books && tableMismatch === 0,
  published.size + " published rows, " + tableMismatch +
  " mismatches" + (tableExamples.length
    ? "; e.g. " + tableExamples.join("; ") : ""));

/* Download All manifest: the offlineFileList() array in
   app.js plus one data/books/<slug>.js per BOOKMETA entry
   must total 126, and every listed file must exist. */
const appJs = readFileSync(join(root, "app.js"), "utf8");
const listMatch = appJs.match(
  /function offlineFileList\(\) \{([\s\S]*?)\n\}/);
const listed = listMatch
  ? [...listMatch[1].matchAll(/"([^"]+)"/g)].map(m => m[1])
      .filter(f => /\.(html|css|js|json|svg|png)$/.test(f) &&
        f !== ".js" && !f.endsWith("/"))
  : [];
vm.runInContext(
  readFileSync(join(root, "data", "bookmeta.js"), "utf8"),
  sandbox, { filename: "bookmeta.js" });
const bookmeta = sandbox.window.RADAR_BOOKMETA || [];
const manifest = listed.concat(
  bookmeta.map(b => "data/books/" + b.slug + ".js"));
const missingFiles = manifest.filter(f => !existsSync(join(root, f)));
check("Download All manifest = 126 files",
  manifest.length === EXPECTED.downloadAll,
  manifest.length + " listed (" + listed.length +
  " named + " + bookmeta.length + " books)");
check("Download All files exist on disk",
  missingFiles.length === 0,
  missingFiles.length + " missing" +
  (missingFiles.length ? "; e.g. " + missingFiles.slice(0, 5).join(", ") : ""));

/* Traced-entry counts vs the stated 3,618 OT / 1,979 NT. */
for (const [file, key, label, expected] of [
  ["lexicon-ot.js", "RADAR_LEXICON_OT", "traced OT entries", EXPECTED.tracedOT],
  ["lexicon-nt.js", "RADAR_LEXICON_NT", "traced NT entries", EXPECTED.tracedNT]
]) {
  vm.runInContext(
    readFileSync(join(root, "data", file), "utf8"),
    sandbox, { filename: file });
  const count = (sandbox.window[key] || []).length;
  check(label, count === expected, count + " entries");
}

/* Optional verse-by-verse diff against fresh bsb.txt. */
const bsbPath = process.argv[2];
if (bsbPath) {
  const norm = s => String(s).replace(/\s+/g, " ").trim();
  const sourceBytes = readFileSync(bsbPath);
  const sourceChecksum = createHash("sha256")
    .update(sourceBytes).digest("hex");
  const sourceDate = statSync(bsbPath).mtime.toISOString();
  console.log("info bsb.txt source — " + bsbPath);
  console.log("info bsb.txt SHA-256 — " + sourceChecksum);
  console.log("info bsb.txt file date — " + sourceDate +
    " (download time if just fetched)");
  const fresh = new Map();
  const lineRe =
    /^(.+?)\s+(\d+):(\d+)[\t ]+(.*)$/;
  for (const line of sourceBytes.toString("utf8")
      .split(/\r?\n/)) {
    const m = line.match(lineRe);
    if (m) fresh.set(m[1] + " " + m[2] + ":" + m[3],
      norm(m[4]));
  }
  check("bsb.txt parsed", fresh.size > 30000,
    fresh.size + " verses parsed — if this is low, " +
    "the file shape differs from \"Book C:V text\"");
  let mismatches = 0, missing = 0;
  const examples = [];
  const bundleRefs = new Set();
  for (const name of names) {
    books[name].chapters.forEach((ch, ci) => {
      ch.forEach((text, vi) => {
        const ref = name + " " + (ci + 1) + ":" + (vi + 1);
        bundleRefs.add(ref);
        const other = fresh.get(ref);
        if (other === undefined) {
          missing++;
          if (examples.length < 5) {
            examples.push(ref + " missing in bsb.txt");
          }
        } else if (other !== norm(text)) {
          /* 16 verses stand blank in the bundle where
             the source is blank; a blank-vs-text pair
             is reported, never silently passed. */
          mismatches++;
          if (examples.length < 5) {
            examples.push(ref + " differs");
          }
        }
      });
    });
  }
  const extra = [...fresh.keys()]
    .filter(ref => !bundleRefs.has(ref));
  check("verse diff vs bsb.txt",
    mismatches === 0 && missing === 0 && extra.length === 0,
    mismatches + " mismatches, " + missing + " missing, " +
    extra.length + " extra" +
    (examples.length ? "; e.g. " + examples.join("; ") : "") +
    (extra.length ? "; extra e.g. " +
      extra.slice(0, 5).join("; ") : ""));
} else {
  console.log("note: pass a fresh bsb.txt path to also " +
    "diff every verse (download: bereanbible.com/bsb.txt)");
}

process.exit(failures ? 1 : 0);
