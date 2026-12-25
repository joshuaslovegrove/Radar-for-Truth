#!/usr/bin/env node
/* Radar for Truth — runnable verification.
   No dependencies. Usage:
     node verify.mjs
       Counts books/chapters/verses from the bundled
       data/books/*.js and recomputes the bundle
       checksum published in README / Sources.
     node verify.mjs path/to/bsb.txt
       Also diffs every bundled verse against a fresh
       bereanbible.com/bsb.txt download, verse by
       verse. Expected line shape: "Genesis 1:1<TAB>text"
       or "Genesis 1:1 text". Whitespace is normalized;
       words, punctuation, and capitalization are not.
   Exit code 0 = every check passed. */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = dirname(fileURLToPath(import.meta.url));
const booksDir = join(root, "data", "books");
const files = readdirSync(booksDir)
  .filter(f => f.endsWith(".js")).sort();

const EXPECTED = {
  books: 66, chapters: 1189, verses: 31102,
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

/* Optional verse-by-verse diff against fresh bsb.txt. */
const bsbPath = process.argv[2];
if (bsbPath) {
  const norm = s => String(s).replace(/\s+/g, " ").trim();
  const fresh = new Map();
  const lineRe =
    /^(.+?)\s+(\d+):(\d+)[\t ]+(.*)$/;
  for (const line of readFileSync(bsbPath, "utf8")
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
  for (const name of names) {
    books[name].chapters.forEach((ch, ci) => {
      ch.forEach((text, vi) => {
        const ref = name + " " + (ci + 1) + ":" + (vi + 1);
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
  check("verse diff vs bsb.txt",
    mismatches === 0 && missing === 0,
    mismatches + " mismatches, " + missing + " missing" +
    (examples.length ? "; e.g. " + examples.join("; ") : ""));
} else {
  console.log("note: pass a fresh bsb.txt path to also " +
    "diff every verse (download: bereanbible.com/bsb.txt)");
}

process.exit(failures ? 1 : 0);
