#!/usr/bin/env node
/* Build step v432 (Joshua Dec 27 2026 12:24 PM):
   pre-compute word-level diff indices between the
   BSB and Tier 2 Literal / Majority, embedding
   them in the existing per-book shards as a
   compact `diff` field so visual diffs read
   precomputed indices at runtime instead of
   running LCS per verse. Encoding: diff is an
   array per chapter; each chapter is a string of
   verse entries separated by ";", each entry
   "i,j,k|missing" (differing tier word indices,
   then BSB words absent in the tier). Empty
   entry = word-for-word the same. Supplied
   [words] always count as differing. Tier text
   itself is never altered. Re-run after any
   tier shard regeneration:
     node scripts/build-tier-diffs.mjs
   Verify recounts indices against the runtime
   algorithm over every verse. */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appJs = readFileSync(join(root, "app.js"), "utf8");
const parserSandbox = {};
vm.createContext(parserSandbox);
vm.runInContext(appJs.slice(
  appJs.indexOf("function tierDiffNorm"),
  appJs.indexOf("function renderTierDiff")) +
  ";this.tierDiffParts = tierDiffParts;", parserSandbox);
const tierDiffParts = parserSandbox.tierDiffParts;

function loadDir(dir, key) {
  const sb = { window: {} };
  vm.createContext(sb);
  for (const f of readdirSync(join(root, "data", dir))
      .filter(f => f.endsWith(".js")).sort()) {
    vm.runInContext(readFileSync(
      join(root, "data", dir, f), "utf8"), sb,
      { filename: f });
  }
  return sb.window[key];
}
const metaSb = { window: {} };
vm.createContext(metaSb);
vm.runInContext(readFileSync(
  join(root, "data", "bookmeta.js"), "utf8"), metaSb);
const bookmeta = metaSb.window.RADAR_BOOKMETA;
const bsb = loadDir("books", "RADAR_BOOKS");

for (const [dir, key] of [
  ["literal", "RADAR_LITERAL"],
  ["majority", "RADAR_MAJORITY"]
]) {
  const tier = loadDir(dir, key);
  let totalDiff = 0, totalMissing = 0;
  for (const meta of bookmeta) {
    const book = tier[meta.name];
    const diff = book.chapters.map((ch, ci) =>
      ch.map((text, vi) => {
        const result = tierDiffParts(
          bsb[meta.name].chapters[ci][vi], text);
        const indices = [];
        let wordIdx = -1;
        for (const part of result.parts) {
          if (/\S/.test(part.text)) {
            wordIdx++;
            if (part.diff) indices.push(wordIdx);
          }
        }
        totalDiff += indices.length;
        totalMissing += result.missingCount;
        if (!indices.length && !result.missingCount) {
          return "";
        }
        return indices.join(",") + "|" +
          result.missingCount;
      }).join(";"));
    const file = join(root, "data", dir, meta.slug + ".js");
    let src = readFileSync(file, "utf8");
    const marker = 'window.' + key + '["' + meta.name + '"]=';
    const at = src.indexOf(marker);
    if (at < 0) throw new Error("marker missing: " + file);
    const head = src.slice(0, at);
    const obj = { book: meta.name, chapters: book.chapters,
      ...(book.placed ? { placed: book.placed } : {}),
      diff };
    src = head + marker + JSON.stringify(obj) + ";\n";
    writeFileSync(file, src);
  }
  console.log(dir + ": " + totalDiff +
    " differing words, " + totalMissing +
    " BSB words absent, indices embedded");
}
