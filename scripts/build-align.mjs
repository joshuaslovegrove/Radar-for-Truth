/* Build translator-alignment shards v528 (Joshua Dec 28 2026):
   Berean bsb_tables.tsv (public domain, SHA-256
   aa2a9a0f004d015738cd1839c7c56c3be2549e0d4f4537090c2017268c223c60)
   occurrence alignment for untraced words only. Phrase shown whole,
   labeled translator alignment — never a form-level trace claim.
   Usage: node scripts/build-align.mjs [path-to-bsb_tables.tsv] */
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tablesPath = process.argv[2] ||
  path.join(root, "..", ".radar-tiers", "bsb_tables.tsv");

const window = {};
const load = rel => vm.runInNewContext(
  fs.readFileSync(path.join(root, rel), "utf8"), { window });
load("data/bookmeta.js");
load("data/lexicon.js");
load("data/starter-expanded.js");
load("data/lexicon-ot.js");
load("data/lexicon-nt.js");
const BOOKMETA = window.RADAR_BOOKMETA;
BOOKMETA.forEach(b => load("data/books/" + b.slug + ".js"));

const STOP = new Set(("the and of to in he she it was were is are be been being a an for with that this these those i you we they his her their my your our him them me us who whom which what when where there here then than so as at by on from into out up down over under after before between through against about upon among within without toward towards unto not no nor but or if because while until since though yet also very much many more most other another same such only own again further once all any both each few some can will would shall should may might must do does did done have has had having s am could why its o").split(" "));
const base = t => t.toLowerCase().replace(/['’]s$/, "").replace(/['’]$/, "");
const bareForm = t => t.replace(/['’]s$/, "").replace(/['’]$/, "");
function buildMaps(entries) {
  const exact = {}, form = {};
  entries.forEach(e => e.forms.forEach(f => {
    if (e.kind === "name") { if (!exact[f]) exact[f] = e; }
    else if (!form[f.toLowerCase()]) form[f.toLowerCase()] = e;
  }));
  return { exact, form };
}
const starterMaps = buildMaps(window.RADAR_LEXICON || []);
const expanded = window.RADAR_STARTER_EXPANDED || [];
const expandedMaps = {
  OT: buildMaps(expanded.filter(e => e.scope === "OT")),
  NT: buildMaps(expanded.filter(e => e.scope === "NT"))
};
const lexiconMaps = {
  OT: buildMaps(window.RADAR_LEXICON_OT || []),
  NT: buildMaps(window.RADAR_LEXICON_NT || [])
};
function resolveIn(maps, tok) {
  if (!maps) return null;
  return maps.exact[tok] || maps.exact[bareForm(tok)] ||
    maps.form[base(tok)] || null;
}
function entryFor(tok, bookIdx) {
  const meta = BOOKMETA[bookIdx];
  if (meta.name === "Genesis")
    return resolveIn(starterMaps, tok) ||
      resolveIn(expandedMaps.OT, tok) ||
      resolveIn(lexiconMaps.OT, tok);
  return resolveIn(expandedMaps[meta.testament], tok) ||
    resolveIn(lexiconMaps[meta.testament], tok);
}
const tokensOf = text =>
  [...String(text).matchAll(/[A-Za-z]+(?:['’][A-Za-z]+)?/g)]
    .map(m => m[0]);

/* Parse tables into verse -> phrase rows in BSB order. */
const lines = fs.readFileSync(tablesPath, "utf8").split("\n");
const head = lines[0].split("\t");
const col = name => head.indexOf(name);
const cVerse = col("VerseId"), cBsb = col(" BSB version "),
  cHeb = col("Str Heb"), cGrk = col("Str Grk"),
  cTrans = col("Translit"),
  cOrig = col("WLC / Nestle Base TR RP WH NE NA SBL");
const tableVerses = new Map();
let curRef = null;
for (let i = 1; i < lines.length; i++) {
  if (!lines[i]) continue;
  const f = lines[i].split("\t");
  if (f[cVerse] && f[cVerse].trim()) curRef = f[cVerse].trim();
  if (!curRef) continue;
  const phrase = (f[cBsb] || "").trim();
  if (!phrase || phrase === "-") continue;
  const toks = tokensOf(phrase).filter(t => t !== "vvv");
  if (!toks.length) continue;
  const num = (f[cHeb] || "").trim()
    ? "H" + (f[cHeb] || "").trim()
    : (f[cGrk] || "").trim() ? "G" + (f[cGrk] || "").trim() : "";
  if (!tableVerses.has(curRef)) tableVerses.set(curRef, []);
  tableVerses.get(curRef).push({
    toks, num,
    translit: (f[cTrans] || "").trim(),
    orig: (f[cOrig] || "").trim()
  });
}

const stats = {};
const shards = { OT: {}, NT: {} };
const mismatches = [];
BOOKMETA.forEach((meta, bookIdx) => {
  const test = meta.testament;
  stats[test] = stats[test] || {
    denom: 0, traced: 0, aligned: 0, supplied: 0, residual: 0,
    phrases: 0, verses: 0
  };
  const st = stats[test];
  const chapters = window.RADAR_BOOKS[meta.name].chapters;
  chapters.forEach((verses, ci) => {
    verses.forEach((text, vi) => {
      const ref = meta.name + " " + (ci + 1) + ":" + (vi + 1);
      const toks = tokensOf(text);
      const rows = tableVerses.get(ref) || [];
      /* Sequential token match; a verse whose table stream does
         not match the bundled BSB exactly gets no alignment. */
      let pos = 0, ok = true;
      const spans = [];
      for (const row of rows) {
        for (const t of row.toks) {
          if (pos >= toks.length ||
              toks[pos].toLowerCase() !== t.toLowerCase()) {
            ok = false; break;
          }
          pos++;
        }
        if (!ok) break;
        spans.push({ start: pos - row.toks.length,
          end: pos - 1, ...row });
      }
      if (ok && pos !== toks.length) ok = false;
      if (!ok && toks.length) mismatches.push(ref);
      const spanAt = occ => ok
        ? spans.find(s => occ >= s.start && occ <= s.end)
        : null;
      const keep = [];
      toks.forEach((tok, occ) => {
        const traced = !!entryFor(tok, bookIdx);
        const content = !STOP.has(base(tok));
        const span = spanAt(occ);
        if (content) {
          st.denom++;
          if (traced) st.traced++;
          else if (span && span.num) st.aligned++;
          else if (span) st.supplied++;
          else st.residual++;
        }
        if (!traced && content && span &&
            !keep.some(s => s.start === span.start)) {
          keep.push(span);
        }
      });
      if (keep.length) {
        st.verses++;
        st.phrases += keep.length;
        shards[test][bookIdx + "." + (ci + 1) + "." + (vi + 1)] =
          keep.map(s => [s.start, s.end, s.num, s.translit]);
      }
    });
  });
});

for (const test of ["OT", "NT"]) {
  const file = "data/align-" + test.toLowerCase() + ".js";
  const body = "/* Radar for Truth — translator alignment shard (" +
    test + "), v528.\n" +
    "   Berean translators' own alignment tables (bsb_tables.tsv,\n" +
    "   public domain, SHA-256 aa2a9a0f...c60, pulled Dec 28 2026):\n" +
    "   untraced occurrences only, phrase shown whole. This is\n" +
    "   occurrence alignment in this verse — NEVER a form-level\n" +
    "   trace; form-traced coverage stands separate. Empty number =\n" +
    "   supplied English, no separate original word. Format:\n" +
    "   \"book.chapter.verse\": [[startOcc,endOcc,number,\n" +
    "   transliteration], ...] — phrase rebuilt from verse text. */\n" +
    "window.RADAR_ALIGN_" + test + "=" +
    JSON.stringify(shards[test]) + ";\n";
  fs.writeFileSync(path.join(root, file), body);
  const st = stats[test];
  const pct = n => (100 * n / st.denom).toFixed(1) + "%";
  console.log(test, file, body.length, "bytes",
    "verses", st.verses, "phrases", st.phrases);
  console.log("  denom", st.denom, "form-traced", st.traced,
    pct(st.traced), "aligned", st.aligned,
    "combined", pct(st.traced + st.aligned),
    "supplied", st.supplied, "residual", st.residual);
}
console.log("mismatch verses", mismatches.length,
  mismatches.join(", "));
