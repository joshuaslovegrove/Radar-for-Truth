/* CI smoke v533: static guards that need no
   browser — Easy-reading overflow guards,
   Esc/focus roads, offline shard paths.
   Real-device layout stays a human check. */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = p => readFileSync(join(root, p), "utf8");
let fails = 0;
const check = (name, ok) => {
  console.log((ok ? "ok   " : "FAIL ") + name);
  if (!ok) fails++;
};
const css = read("styles.css"), app = read("app.js"),
  sw = read("sw.js"), idx = read("index.html");
check("no 100vw overflow risk unguarded",
  !/width:\s*100vw/.test(css) || /overflow-x:\s*hidden/.test(css));
check("Easy reading large text stands",
  /easy/.test(css) && idx.includes("Easy reading"));
check("Esc hierarchy stands", app.includes("Escape"));
check("focus-visible stands", css.includes(":focus-visible"));
check("skip link stands", idx.includes("Skip to Scripture"));
const shardRefs = [...sw.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/data\/[A-Za-z0-9_./-]+\.js/g)]
  .map(m => m[0]);
const missing = [...new Set(shardRefs)]
  .filter(p => !existsSync(join(root, p)));
check("offline shard paths exist (" +
  new Set(shardRefs).size + " refs)", missing.length === 0);
if (missing.length) console.log("missing:", missing.slice(0, 5));
check("parallel split stands", app.includes("parallelSplit"));
check("merge preview stands", app.includes("Merge preview"));
process.exit(fails ? 1 : 0);
