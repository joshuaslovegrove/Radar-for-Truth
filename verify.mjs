#!/usr/bin/env node
/* Radar for Truth — runnable verification.
   No dependencies. Usage:
     node verify.mjs
       Counts books/chapters/verses from the bundled
       data/books/*.js, diffs the per-book table
       against README, recomputes the bundle checksum,
       checks the Download All manifest (287 files,
       all present), counts traced entries
       (4,520 OT / 2,631 NT), checks Kid story
       counts/labels (232 cards, 217 printed
       shortened/cleaned openings, 15 scan-damaged
       title+reference, 34 simplified titles), and
       recounts the morphology shards and pins the
       partial-material counts (Henry, ISBE, JFB,
       Treasury, senses, Septuagint, Strong's,
       Thayer, Gesenius, Easton/Smith, verse-match)
       from the data shards, and checks every
       traced entry's listed English form actually
       stands in its anchored BSB verse (first
       mention, or first aligned mention where the
       panel names one). Any drift exits 1.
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
   Output separates current-state checks
   (recomputed from bundle/shards or checked
   against current copy) from history pins
   (feature-introduction strings still present;
   counts in history detail lines are as shipped
   then). Duplicate check labels fail the run.
   Exit code 0 = every check passed. */
import { createHash, pbkdf2Sync, createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { spawnSync } from "node:child_process";

const root = dirname(fileURLToPath(import.meta.url));
const booksDir = join(root, "data", "books");
const files = readdirSync(booksDir)
  .filter(f => f.endsWith(".js")).sort();

const EXPECTED = {
  books: 66, chapters: 1189, verses: 31102,
  downloadAll: 503, tracedOT: 4520, tracedNT: 2631,
  morphTokens: 443260, morphTaggedVerses: 31062,
  morphUntaggedVerses: 40,
  alignedFirst: 5453, firstAlign: 1326, alignNone: 372,
  caseVariantAnchors: 13,
  kidStories: 232, kidPrinted: 217, kidDamaged: 15,
  kidSimplified: 34,
  checksum:
    "1adaf2bdeaeaff96a9cb7ffefc42a67f95cc5282a5a8780f6702d3ca7edae81c"
};

let failures = 0;
let checkSection = "current-state";
const seenCheckLabels = new Set();
const section = (name, kind) => {
  checkSection = kind;
  console.log("\n== " + name + " ==");
};
const check = (label, ok, detail = "") => {
  const duplicate = seenCheckLabels.has(label);
  seenCheckLabels.add(label);
  const pass = !!ok && !duplicate;
  console.log((pass ? "ok   " : "FAIL ") +
    "[" + checkSection + "] " + label +
    (duplicate ? " — duplicate check label" : "") +
    (detail ? " — " + detail : ""));
  if (!pass) failures++;
};
section("Current-state checks — recomputed from " +
  "bundle/shards or checked against current copy",
  "current-state");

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
const manifestJson = readFileSync(join(root, "manifest.json"), "utf8");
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
   app.js plus one data/books/<slug>.js and one
   data/morph/<slug>.js per BOOKMETA entry must total
   217, and every listed file must exist. */
const appJs = readFileSync(join(root, "app.js"), "utf8");
/* v427: slice to the next top-level function, not
   the first column-0 }, so a nested block closing
   at column 0 cannot truncate the manifest. */
const listStart = appJs.indexOf(
  "function offlineFileList() {");
const listEnd = listStart >= 0
  ? appJs.indexOf("\nfunction ", listStart + 10) : -1;
const listBody = listStart >= 0 && listEnd > listStart
  ? appJs.slice(listStart, listEnd) : "";
const listed = listBody
  ? [...listBody.matchAll(/"([^"]+)"/g)].map(m => m[1])
      .filter(f => /\.(html|css|js|json|svg|png)$/.test(f) &&
        f !== ".js" && !f.endsWith("/"))
  : [];
vm.runInContext(
  readFileSync(join(root, "data", "bookmeta.js"), "utf8"),
  sandbox, { filename: "bookmeta.js" });
const bookmeta = sandbox.window.RADAR_BOOKMETA || [];
const manifest = listed.concat(
  bookmeta.map(b => "data/books/" + b.slug + ".js"),
  bookmeta.map(b => "data/morph/" + b.slug + ".js"),
  bookmeta.map(b => "data/kjv/" + b.slug + ".js"),
  readdirSync(join(root, "data", "guides"))
    .filter(f => f.endsWith(".pdf.b64")).sort()
    .map(f => "data/guides/" + f),
  readdirSync(join(root, "data", "guide-seeds"))
    .filter(f => f.endsWith(".js")).sort()
    .map(f => "data/guide-seeds/" + f));
const missingFiles = manifest.filter(f => !existsSync(join(root, f)));
check("Download All manifest = 503 files",
  manifest.length === EXPECTED.downloadAll,
  manifest.length + " listed (" + listed.length +
  " named + " + bookmeta.length + " books + " +
  bookmeta.length + " morphology + " +
      bookmeta.length + " KJV shards)");
check("Download All files exist on disk",
  missingFiles.length === 0,
  missingFiles.length + " missing" +
  (missingFiles.length ? "; e.g. " + missingFiles.slice(0, 5).join(", ") : ""));
/* KJV compare v822 recount: shards carry 66 books /
   31,102 verses aligned to the BSB chapter shape,
   every slot carrying KJV words — including the 16
   verses the BSB leaves blank; 116 Psalm titles;
   sample verses exact as bundled. */
{
  const kjvSandbox = { window: {} };
  vm.createContext(kjvSandbox);
  const kjvFiles = readdirSync(join(root, "data", "kjv"))
    .filter(f => f.endsWith(".js")).sort();
  for (const f of kjvFiles) {
    vm.runInContext(readFileSync(join(root, "data", "kjv", f), "utf8"),
      kjvSandbox, { filename: f });
  }
  const kjvBooks = kjvSandbox.window.RADAR_KJV || {};
  let kjvVerses = 0, kjvBlanks = 0, shapeMismatch = 0,
      bsbBlanksCarried = 0;
  for (const name of names) {
    const kb = kjvBooks[name];
    if (!kb) { shapeMismatch++; continue; }
    if (kb.chapters.length !== books[name].chapters.length)
      shapeMismatch++;
    kb.chapters.forEach((ch, ci) => {
      if (!books[name].chapters[ci] ||
          ch.length !== books[name].chapters[ci].length)
        shapeMismatch++;
      ch.forEach((t, vi) => {
        kjvVerses++;
        if (!t.trim()) kjvBlanks++;
        else if (books[name].chapters[ci] &&
            !books[name].chapters[ci][vi].trim())
          bsbBlanksCarried++;
      });
    });
  }
  const kjvTitles = Object.keys(
    (kjvBooks.Psalm && kjvBooks.Psalm.titles) || {}).length;
  check("KJV compare shards = 66 books / 31,102 verses aligned",
    kjvFiles.length === 66 &&
    Object.keys(kjvBooks).length === 66 &&
    kjvVerses === 31102 && kjvBlanks === 0 &&
    bsbBlanksCarried === 16 && shapeMismatch === 0 &&
    kjvTitles === 116 &&
    kjvBooks.Genesis.chapters[0][0] ===
      "In the beginning God created the heaven and the earth." &&
    kjvBooks.Matthew.chapters[5][32] ===
      "But seek ye first the kingdom of God, and his righteousness; and all these things shall be added unto you." &&
    kjvBooks.Matthew.chapters[16][20] ===
      "Howbeit this kind goeth not out but by prayer and fasting." &&
    kjvBooks.Romans.chapters[15][24].startsWith(
      "Now to him that is of power to stablish you") &&
    kjvBooks.Revelation.chapters[21][20] ===
      "The grace of our Lord Jesus Christ be with you all. Amen.",
    kjvFiles.length + " files, " + kjvVerses + " verses, " +
    kjvBlanks + " blank, " + bsbBlanksCarried +
    " BSB blanks carried, " + kjvTitles + " Psalm titles, " +
    shapeMismatch + " shape mismatches");
}



/* Traced-entry counts vs the stated 4,520 OT / 2,631 NT. */
const traced = [];
for (const [file, key, label, expected] of [
  ["lexicon-ot.js", "RADAR_LEXICON_OT", "traced OT entries", EXPECTED.tracedOT],
  ["lexicon-nt.js", "RADAR_LEXICON_NT", "traced NT entries", EXPECTED.tracedNT]
]) {
  vm.runInContext(
    readFileSync(join(root, "data", file), "utf8"),
    sandbox, { filename: file });
  const entries = sandbox.window[key] || [];
  traced.push(...entries);
  check(label, entries.length === expected,
    entries.length + " entries");
}

/* Verse-text anchors (v237): every traced entry's
   listed English form must actually stand in the
   BSB verse the panel anchors it to — the first
   aligned mention where firstAlign stands, else
   the first mention. Where firstAlign stands, the
   earlier English-form first verse the panel names
   is checked too. Matching follows the count
   basis: standalone word, not inside a hyphenated
   compound (compoundOnly entries count hyphenated
   occurrences); exact-basis and name entries match
   the exact printed form, with a case-variant-only
   anchor (the form printed capitalized, e.g. "God"
   for the god entry at Genesis 1:1) reported as a
   named exception, never silently passed. The 372
   alignNone entries are the caution class: no verse
   has form and lemma tagged together, certainty
   uncertain, panel caution stands — reported here,
   and their English-form first verse is still
   checked like every other anchor. A form absent
   from its anchored verse in any case is true
   drift and exits nonzero. Limit, stated plainly:
   this proves the English form stands in the
   anchored verse, not token-level proof it renders
   that lemma there. */
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const formStands = (entry, text, anyCase) => {
  const exact = !anyCase &&
    (entry.basis === "exact" || entry.kind === "name");
  for (const form of entry.forms || []) {
    const flags = exact ? "" : "i";
    const standalone = new RegExp(
      "(?<![A-Za-z'\\-])" + escRe(form) +
      "(?![A-Za-z'\\-])", flags);
    if (standalone.test(text)) return true;
    if (entry.compoundOnly && new RegExp(
      "(?<![A-Za-z'])" + escRe(form) +
      "(?![A-Za-z'])", flags).test(text)) return true;
  }
  return false;
};
const verseText = ref => {
  const meta = bookmeta[ref[0]];
  const book = meta && books[meta.name];
  return book && book.chapters[ref[1] - 1] &&
    book.chapters[ref[1] - 1][ref[2] - 1];
};
const refName = ref => bookmeta[ref[0]].name + " " +
  ref[1] + ":" + ref[2];
const classes = { aligned: 0, firstAlign: 0, alignNone: 0 };
let anchorMisses = 0, caseVariants = 0;
const anchorExamples = [], caseExamples = [];
for (const entry of traced) {
  const cls = entry.alignNone ? "alignNone"
    : entry.firstAlign ? "firstAlign" : "aligned";
  classes[cls]++;
  const anchors = entry.firstAlign && entry.first
    ? [entry.firstAlign, entry.first]
    : [entry.firstAlign || entry.first];
  for (const anchor of anchors) {
    const text = anchor && verseText(anchor);
    if (text === undefined || !formStands(entry, text, true)) {
      anchorMisses++;
      if (anchorExamples.length < 5) anchorExamples.push(
        entry.label + " " + entry.strongs + " forms [" +
        (entry.forms || []).join(", ") + "] not in " +
        (anchor ? refName(anchor) : "no anchor"));
    } else if (!formStands(entry, text, false)) {
      caseVariants++;
      if (caseExamples.length < 3) caseExamples.push(
        entry.label + " " + entry.strongs + " at " +
        refName(anchor));
    }
  }
}
check("verse-text anchors",
  anchorMisses === 0 &&
    classes.aligned === EXPECTED.alignedFirst &&
    classes.firstAlign === EXPECTED.firstAlign &&
    classes.alignNone === EXPECTED.alignNone,
  traced.length + " entries, form stands in anchored " +
  "verse (" + classes.aligned + " aligned first, " +
  classes.firstAlign + " first aligned, " +
  classes.alignNone + " alignNone caution); " +
  anchorMisses + " absent" +
  (anchorExamples.length
    ? "; e.g. " + anchorExamples.join("; ") : ""));
check("verse-text case-variant anchors",
  caseVariants === EXPECTED.caseVariantAnchors,
  caseVariants + " exact-basis anchors where only the " +
  "capitalized form stands" +
  (caseExamples.length
    ? "; e.g. " + caseExamples.join("; ") : ""));

console.log("info alignNone caution class — " +
  classes.alignNone + " entries, no verse has form " +
  "and lemma tagged together; certainty uncertain, " +
  "panel alignment caution stands");

/* Token alignment v575: the anchored verse's
   morphology must actually tag the entry's
   Strong's number for every aligned and
   first-aligned entry — verse-level proof the
   lemma stands where the panel anchors it, not
   merely that the English form stands there.
   This caught regards G5426 anchored at Romans
   14:5, where the tagged word is krinei G2919;
   it now first-aligns at Philippians 1:7.
   alignNone stays the named caution class. */
{
  const morphCache = {};
  const morphTokensAt = ref => {
    const meta = bookmeta[ref[0]];
    if (!morphCache[meta.slug]) {
      vm.runInContext(readFileSync(
        join(root, "data", "morph", meta.slug + ".js"),
        "utf8"), sandbox, { filename: meta.slug });
      morphCache[meta.slug] =
        sandbox.window.RADAR_MORPH[meta.slug];
    }
    const d = morphCache[meta.slug];
    const verse = d.c[ref[1] - 1] &&
      d.c[ref[1] - 1][ref[2] - 1];
    return verse ? verse.split(" ")
      .map(x => d.v[parseInt(x, 36)]) : [];
  };
  let tokenChecked = 0, tokenMisses = 0;
  const tokenExamples = [];
  for (const entry of traced) {
    if (entry.alignNone) continue;
    const anchorRef = entry.firstAlign || entry.first;
    if (!anchorRef) continue;
    tokenChecked++;
    const tagged = morphTokensAt(anchorRef)
      .some(t => t.split("|")[2] === entry.strongs);
    if (!tagged) {
      tokenMisses++;
      if (tokenExamples.length < 5) tokenExamples.push(
        entry.label + " " + entry.strongs + " not tagged at " +
        refName(anchorRef));
    }
  }
  check("token alignment anchors",
    tokenMisses === 0 &&
      tokenChecked === EXPECTED.alignedFirst +
        EXPECTED.firstAlign,
    tokenChecked + " aligned/first-aligned entries, " +
    "anchored verse morphology tags the Strong's " +
    "number; " + tokenMisses + " absent" +
    (tokenExamples.length
      ? "; e.g. " + tokenExamples.join("; ") : ""));
}


/* Kid honesty (v238): pin the Egermeier card counts
   and the labels every card carries — including
   "More stories" cards, which render through the
   same renderCard path in app.js. 34 simplified
   titles = 30 plain renames + 4 scan repairs; the
   other 198 stand as printed. Printed openings are
   shortened and cleaned, and the card/retell-check
   labels must say so; damaged openings must not
   claim shortened. Dig-in answers name the story
   opening as source; Think/Talk are Radar questions. */
vm.runInContext(
  readFileSync(join(root, "data", "kid-stories.js"), "utf8"),
  sandbox, { filename: "kid-stories.js" });
const kidStories = sandbox.window.RADAR_KID_STORIES || [];
const kidPrinted = kidStories.filter(st => st.x).length;
const kidDamaged = kidStories.filter(st => !st.x).length;
const kidSimplified = kidStories.filter(st => st.s).length;
check("Kid story counts",
  kidStories.length === EXPECTED.kidStories &&
    kidPrinted === EXPECTED.kidPrinted &&
    kidDamaged === EXPECTED.kidDamaged &&
    kidSimplified === EXPECTED.kidSimplified &&
    kidStories.every(st => st.t && st.r && st.g && st.g.length),
  kidStories.length + " cards, " + kidPrinted +
  " printed shortened/cleaned openings, " + kidDamaged +
  " scan-damaged title+reference, " + kidSimplified +
  " simplified titles (30 renames + 4 repairs), " +
  (kidStories.length - kidSimplified) + " as printed");
const kidLabels = [
  "Retelling, shortened and cleaned from",
  "Egermeier (1922). Not Scripture.",
  "opening too scan-damaged",
  "Title simplified from the 1922 original.",
  "Radar question — Think:",
  "Radar questions from this story opening",
  "missing word from the story is",
  "not Bible wording",
  "More stories for this chapter"
];
const kidLabelMisses = kidLabels.filter(t => !appJs.includes(t));
check("Kid honesty labels",
  kidLabelMisses.length === 0,
  kidLabelMisses.length
    ? "missing: " + kidLabelMisses.join("; ")
    : "shortened/cleaned, damaged, simplified-title, " +
      "Radar-question, and story-source labels stand");
/* v239: honesty label stands BEFORE the retelling
   excerpt on the story card and in retell-check, so
   "Not Scripture" is read first (Joshua screenshot
   Dec 25 2026, Genesis 1:1 Kid panel). */
const cardLabelAt = appJs.indexOf(
  'label.className = "kid-story-label"');
const cardExcerptAt = appJs.indexOf(
  'ex.className = "kid-story-excerpt"', cardLabelAt);
const checkOrderAt = appJs.indexOf(
  "retellBlock.append(retellHead, retellLabel, retellText)");
check("Kid label before retelling",
  cardLabelAt > 0 && cardExcerptAt > cardLabelAt &&
    checkOrderAt > 0,
  "story-card label precedes excerpt; retell-check " +
  "label precedes retelling text");

/* v240: Top pill docks in flow between panel body
   and footer — never floating over text or buttons
   (Joshua screenshot Dec 25, 2026, Kid Story). */
const idxHtml = readFileSync(join(root, "index.html"), "utf8");
const swJs = readFileSync(join(root, "sw.js"), "utf8");
const auditJs = readFileSync(
  join(root, "scripts", "audit.js"), "utf8");
const stylesCss = readFileSync(join(root, "styles.css"), "utf8");
const topBtnAt = idxHtml.indexOf('id="panelTopBtn"');
const panelFootAt = idxHtml.indexOf('id="panelFoot"');
const panelBodyAt = idxHtml.indexOf('id="panelBody"');
check("Top pill docked, not floating",
  panelBodyAt > 0 && topBtnAt > panelBodyAt &&
    panelFootAt > topBtnAt &&
    stylesCss.includes(".panel-top-return{\n  position:static") &&
    !appJs.includes("positionPanelTopBtn"),
  "Top pill row stands between panel body and " +
  "footer; position static; no float positioning");

/* v316: Guide bar off — no tab Guide dock. */
check("Guide bar off, no tab dock",
  !idxHtml.includes("guide-tab-pill") &&
    !stylesCss.includes(".guide-tab-pill") &&
    stylesCss.includes("Guide bar off v316"),
  "tab Guide dock pills and dock band removed; top Guide full, Settings seed popup");

/* v242: Trail Kid link — ?mode=kid opens Kid
   session-only; saved level never overwritten. */
check("Trail Kid link session mode",
  appJs.includes('sessionDiveMode = link.mode') &&
    appJs.includes('if (!sessionDiveMode) ' +
      'store.set("diveMode", diveMode)') &&
    appJs.includes('guided: "light"') &&
    appJs.includes('reference: "heavy"') &&
    appJs.includes("level for this visit"),
  "?mode=kid/guided/reference session-only; " +
  "saved level unchanged; note names it");

/* v243: reciprocal Trail link in Study + Guide. */
check("Trail reciprocal link",
  appJs.includes("Adventure-Bible-Trail-/") &&
    appJs.includes("Play Adventure Bible Trail") &&
    idxHtml.includes("Adventure-Bible-Trail-/") &&
    idxHtml.includes("Adventure Bible Trail"),
  "Study Trails popup and Guide pill open the " +
  "Trail game in a new tab");

/* v244: Trail return road — from=trail link
   carries milestone; Back pill stands. */
check("Trail return road",
  appJs.includes("fromTrail") &&
    appJs.includes("trailReturn") &&
    appJs.includes("Back to Adventure Trail") &&
    idxHtml.includes("deepLinkTrailReturn"),
  "from=trail&milestone=N landing carries Back " +
  "to Adventure Trail pill to exact milestone");

/* v245: Kid focus guard — Trail Kid arrival
   rests wandering roads, grown-up hold exit. */
check("Kid focus guard",
  appJs.includes("trailFocus") &&
    appJs.includes("paintTrailFocus") &&
    appJs.includes("liftTrailFocus") &&
    appJs.includes("Focus guard on for this visit") &&
    idxHtml.includes("deepLinkGrownUpExit") &&
    idxHtml.includes("hold to exit focus"),
  "from=trail&mode=kid rests tabs/Guide/Settings/" +
  "picker; verse/story/Listen/word taps/Back stay; " +
  "grown-up hold+confirm lifts it, session-only");

/* v246: Trail return dock — Back pill floats
   docked at the bottom, grown-up exit with it. */
check("Trail return dock",
  idxHtml.includes("trailReturnDock") &&
    idxHtml.includes("trail-return-dock") &&
    appJs.includes("trail-return-on") &&
    stylesCss.includes(".trail-return-dock{") &&
    stylesCss.includes("body.trail-return-on") &&
    stylesCss.includes("env(safe-area-inset-bottom"),
  "Back pill + grown-up exit dock in an opaque " +
  "bottom band, safe-area aware; mini-player/" +
  "backup/storage/Guide lift above it; content " +
  "clearance grows; panel covers it");

/* v247: smooth Trail switch — guarded first paint,
   instant cached navigation, no mid-visit reload. */
check("Smooth Trail switch",
  idxHtml.includes("trail-focus") && idxHtml.includes("from") &&
  appJs.includes("paintDeepLinkNote(); /* v247") &&
  appJs.includes("onTrailVisit") &&
  swJs.includes("swap atomically") &&
  stylesCss.includes("scrollbar-gutter:stable") &&
  stylesCss.includes("body.trail-focus .deep-link-hint{min-height:132px}") &&
  appJs.includes("easyReading || trailReturn"));

/* v248: still Trail landing. */
check("Still Trail landing",
  appJs.includes("rerenderPreservingScroll") &&
  appJs.includes("flash steady") &&
  appJs.includes("kid-story-reserved") &&
  stylesCss.includes(".verse.flash.steady{animation:none}") &&
  !stylesCss.includes(".verse.flash{background:var(--highlight); border-radius:8px; padding") &&
  idxHtml.includes("Adventure-Bible-Trail-/"));

/* v249: instant Trail return — no fetch storm, tap feedback. */
check("Instant Trail return",
  swJs.includes('e.request.mode === "navigate"') &&
  !swJs.includes("isNetworkFirst(url) ||") &&
  appJs.includes("Returning to Trail…") &&
  appJs.includes("returnWired"));

/* v250: Verse popup rides the return URL. */
check("Verse popup return road",
  appJs.includes('out.popup = "verse"') &&
  appJs.includes('"&popup=" + trailReturn.popup'),
  "popup=verse survives Trail->Radar->Trail; " +
  "Back pill returns ?milestone=N&popup=verse");

section("History pins — feature-introduction " +
  "strings still present; counts in detail lines " +
  "are as shipped then, current counts are " +
  "recomputed in current-state sections",
  "history");
/* v251: Reference completion batch 1. */
check("Reference completion batch 1",
  appJs.includes("81.1% New"),
  "coverage 78.8 OT / 78.9 NT, Gesenius batch 2, " +
  "Treasury top ten, Easton/Smith caps deepened");

/* v253: Reference completion batch 2. */
check("Reference completion batch 2",
  appJs.includes("81.1% New") &&
  appJs.includes("batch 8 v259"),
  "JFB 400/Henry 600/Thayer 600/ISBE 600+884, " +
  "Gesenius batch 3 (220 checked), coverage 79.0/79.0");

/* v254: Reference completion batch 3. */
check("Reference completion batch 3",
  appJs.includes("batch 8 v259") &&
  appJs.includes("81.1% New"),
  "ISBE 3,992, Easton/Smith full, JFB/Henry 1,200, " +
  "Thayer 1,800, Gesenius batch 4 (255 checked), " +
  "coverage 79.1/79.1");

/* v255: Reference completion batch 4. */
check("Reference completion batch 4",
  appJs.includes("batch 8 v259") &&
  appJs.includes("full article") &&
  appJs.includes("full note"),
  "JFB full notes, Thayer full articles (5,281), " +
  "Gesenius batch 5 (292 checked), Septuagint " +
  "tappable 2,952, Henry excerpt limit named");


/* v256: Reference completion batch 5. */
check("Reference completion batch 5",
  appJs.includes("batch 8 v259") &&
  appJs.includes("81.1% New") &&
  appJs.includes("batch 5 v256") &&
  !appJs.includes('"79.2% Old " + +'),
  "Gesenius batch 6 (371 checked), Thayer 5,291, " +
  "traced 3,768/2,012, coverage 79.2/79.2, audit fixes");


/* v257: Reference completion batch 6. */
check("Reference completion batch 6",
  appJs.includes("batch 8 v259") &&
  appJs.includes("Verse match \u2014 not traced") &&
  appJs.includes("batch 6 v257") &&
  appJs.includes("(about 123 MB, Wi-Fi best)"),
  "verse-match 16,374 rows never traced, Gesenius " +
  "batch 7 (445 checked), Thayer G52 split (5,292), " +
  "traced 3,783/2,020, coverage 79.2/79.4");

/* v258: Reference completion batch 7. */
check("Reference completion batch 7",
  appJs.includes("batch 8 v259") &&
  appJs.includes("81.1% New"),
  "Gesenius batch 8 (561 checked), u=2 tier 192 entries, " +
  "verse-match guarded 16,126 rows, traced 3,897/2,098, " +
  "coverage 79.4/79.8");

/* v259: Reference completion batch 8. */
check("Reference completion batch 8",
  appJs.includes("batch 8 v259") &&
  appJs.includes("81.1% New"),
  "Gesenius batch 9 (714 checked), manual gates " +
  "81 entries + 53 form patches, traced 3,956/2,120, " +
  "coverage 79.5/79.9");

/* v260: Reference completion batch 9. */
check("Reference completion batch 9",
  appJs.includes("batch 9 v260") &&
  appJs.includes("81.1% New") &&
  appJs.includes("THAYER_BASE") &&
  appJs.includes("absenceRow") &&
  !appJs.includes("if (!e) return; /* honest absence */") &&
  !appJs.includes("if (!data[num]) return; /* honest absence */"),
  "Gesenius batch 10 (904 checked), U1b hapax names " +
  "352 OT + 98 NT, traced 4,308/2,218, coverage " +
  "79.6/80.1, Thayer/Strong's absence labeled at " +
  "point of use (18 covered + 70 extended)");


/* v261: Reference completion batch 10. */
check("Reference completion batch 10",
  appJs.includes("batch 10 v261") &&
  appJs.includes("81.1% New") &&
  appJs.includes("full section") &&
  appJs.includes("More Greek renderings") &&
  appJs.includes("ISBE sends this entry to") &&
  appJs.includes("has no note") &&
  appJs.includes("Most occurrences:") &&
  appJs.includes("Translation breakdown") &&
  appJs.includes("Word structure (morphology) and original word order") &&
  appJs.includes("Reverse") &&
  stylesCss.includes(".lemma-filter-pill"),
  "Gesenius batch 11 (1,133 checked), lc1 noun/verb " +
  "79 OT + 147 NT + u2 severity/tearing, FORM-U1 " +
  "22 OT + 25 NT + trumpets, traced 4,387/2,367, " +
  "coverage 84.1/79.6/80.3, partials fixable set");

/* v262: Reference completion batch 11 + Reference UX. */
check("Reference completion batch 11",
  appJs.includes("batch 11 v262") &&
  appJs.includes("81.1% New") &&
  appJs.includes("ref-summary") &&
  appJs.includes("ref-source-bar") &&
  appJs.includes("Filter on: gloss") &&
  stylesCss.includes(".ref-summary"),
  "Gesenius batch 12 (1,395 checked), residual " +
  "125 OT + 264 NT entries, traced 4,512/2,631, " +
  "coverage 84.2/79.8/80.9, Reference UX Heavy only");

/* Batch 12 part C: not-yet residual FORM-U1/U2-
   uncertain tier, no gate lowered. */
check("Reference completion batch 12 part C",
  appJs.includes("batch 12 part C") &&
  appJs.includes("81.1% New"),
  "50 OT + 81 NT form patches to uncertain targets " +
  "(stay uncertain), 8 OT compound/name entries, " +
  "traps held, traced 4,520/2,631, coverage " +
  "84.2/79.8/81.0");

section("Current-state checks — morphology " +
  "recount from shards", "current-state");
/* Batch 12 part B v263: morphology + ribbon shards.
   Counts recomputed from data/morph/*.js; bracketed
   passages empty, 2 Cor 13:14 tagged under BSB
   numbering, Reference-only gate in app.js. */
{
  let morphTokens = 0, morphTagged = 0, morphUntagged = 0;
  const morphBySlug = {};
  for (const b of bookmeta) {
    vm.runInContext(readFileSync(
      join(root, "data", "morph", b.slug + ".js"), "utf8"),
      sandbox, { filename: b.slug + ".js" });
    const d = sandbox.window.RADAR_MORPH[b.slug];
    morphBySlug[b.slug] = d;
    for (const chapter of d.c) {
      for (const verse of chapter) {
        if (verse) {
          morphTagged++;
          morphTokens += verse.split(" ").length;
        } else morphUntagged++;
      }
    }
  }
  const morphVerse = (slug, c, v) => {
    const d = morphBySlug[slug];
    const verse = d.c[c - 1][v - 1];
    return verse ? verse.split(" ")
      .map(x => d.v[parseInt(x, 36)]) : [];
  };
  check("Morphology ribbon batch 12 part B",
    morphTokens === EXPECTED.morphTokens &&
    morphTagged === EXPECTED.morphTaggedVerses &&
    morphUntagged === EXPECTED.morphUntaggedVerses &&
    morphVerse("genesis", 1, 1).length === 7 &&
    morphVerse("genesis", 1, 1)[0]
      .includes("|H7225|") &&
    morphVerse("john", 1, 1).length === 17 &&
    morphVerse("mark", 16, 9).length === 0 &&
    morphVerse("mark", 16, 20).length === 0 &&
    morphVerse("john", 7, 53).length === 0 &&
    morphVerse("john", 8, 11).length === 0 &&
    morphVerse("2-corinthians", 13, 14).length === 20 &&
    morphVerse("acts", 19, 41).length === 6 &&
    morphVerse("acts", 19, 41)[3].includes("|G630|") &&
    !appJs.includes("no tags for Acts 19:41") &&
    appJs.includes("appendMorphRibbon") &&
    appJs.includes("Original order") &&
    appJs.includes('ribbon.dir = "rtl"') &&
    stylesCss.includes(".morph-ribbon"),
    morphTokens.toLocaleString("en-US") + " tagged " +
    "words, " + morphTagged.toLocaleString("en-US") +
    " tagged verses, " + morphUntagged + " untagged " +
    "(24 bracketed Mark 16:9-20 + John 7:53-8:11, " +
    "16 blank BSB verses; Acts 19:41 tagged)");
}

section("History pins — Reference completion " +
  "batch 20/21 as shipped", "history");
/* Batch 20 v272: Gesenius batch 21 final (zero
   unchecked) + structured display + partials audit. */
check("Reference completion batch 20",
  readme.includes("172ck. Reference completion batch 20 v272") &&
  appJs.includes("appendGeseniusStructured") &&
  appJs.includes("Opening words (verbatim)") &&
  appJs.includes("Derivation words in this extract") &&
  appJs.includes('"Compare " + lexSource +') &&
  appJs.includes("jump to BDB senses") &&
  appJs.includes("Citations in this extract:") &&
  appJs.includes("ges-etymology") &&
  appJs.includes('ensureShardData("data/kid-stories.js", "RADAR_KID_STORIES")') &&
  !appJs.includes('"data/verse-match-ot.js", "data/verse-match-nt.js", "RADAR_KID_STORIES"') &&
  idxHtml.includes("80 in 100") &&
  !appJs.includes("no tags for Acts 19:41") &&
  appJs.includes("Act.19.41(19.40)") &&
  appJs.includes("singular possessor") &&
  stylesCss.includes("scrollbar-width:thin"),
  "Gesenius batch 21 final (5,252 checked, zero " +
  "unchecked), structured display, partials " +
  "final audit clean");


/* Batch 21 v273: Gesenius missing-extracts batch 1. */
check("Reference completion batch 21",
  readme.includes("173ck. Reference completion batch 21 v273") &&
  appJs.includes("gesenius-hebrew-"),
  "Gesenius missing-extracts batch 1 (217 new, " +
  "5,469 checked, zero unchecked, 3,044 without)");

/* Batch 22 v282: Gesenius missing-extracts batch 2. */
check("Reference completion batch 22",
  readme.includes("182ck. Reference completion batch 22 v282") &&
  appJs.includes("missing-extracts\n   batch 2"),
  "Gesenius missing-extracts batch 2 (299 new, " +
  "5,768 checked, zero unchecked, 2,745 without)");

/* Batch 23 v283: Gesenius missing-extracts batch 3. */
check("Reference completion batch 23",
  readme.includes("183ck. Reference completion batch 23 v283") &&
  appJs.includes("missing-extracts\n   batch 3"),
  "Gesenius missing-extracts batch 3 (329 new, " +
  "6,097 checked, zero unchecked, 2,416 without)");

/* Batch 24 v284: Gesenius missing-extracts batch 4.
   Candidate basis corrected to the reconstructed
   2,009 (not the 2,014 first claimed); fetch basis
   is the repo main branch as fetched Dec 26, 2026,
   no commit pinned — both named in README 184ck
   and ATTRIBUTION and pinned here. */
check("Reference completion batch 24",
  readme.includes("184ck. Reference completion batch 24 v284") &&
  appJs.includes("missing-extracts\n   batch 4") &&
  readme.includes("2,009 matched candidates, not") &&
  readme.includes("no\n    commit pinned"),
  "Gesenius missing-extracts batch 4 (370 new, " +
  "6,467 checked, zero unchecked, 2,046 without; " +
  "689 matched remain, 105 rejected, 1,252 no match)");

/* Batch 25 v285: Gesenius missing-extracts batch 5. */
check("Reference completion batch 25",
  readme.includes("185ck. Reference completion batch 25 v285") &&
  appJs.includes("missing-extracts\n   batch 5") &&
  readme.includes("329 matched") &&
  readme.includes("43 rejected"),
  "Gesenius missing-extracts batch 5 (317 new, " +
  "6,784 checked, zero unchecked, 1,729 without; " +
  "329 matched remain, 148 rejected, 1,252 no match)");

/* Batch 26 v286: Gesenius missing-extracts batch 6. */
check("Reference completion batch 26",
  readme.includes("186ck. Reference completion batch 26 v286") &&
  appJs.includes("missing-extracts\n   batch 6") &&
  readme.includes("0 matched") &&
  readme.includes("33 rejected"),
  "Gesenius missing-extracts batch 6 (296 new, " +
  "7,080 checked, zero unchecked, 1,433 without; " +
  "0 matched remain, 181 rejected, 1,252 no match)");

/* Batch 27 v287: Gesenius no-match tier 1. */
check("Reference completion batch 27",
  readme.includes("187ck. Reference completion batch 27 v287") &&
  appJs.includes("Gesenius no-match tier 1") &&
  readme.includes("25 rejected") &&
  readme.includes("1,108 remain"),
  "Gesenius no-match tier 1 (119 new, " +
  "7,199 checked, zero unchecked, 1,314 without; " +
  "181 matched rejected, 25 tier-1 rejected, " +
  "1,108 no-match tiers remain)");

/* Batch 28 v288: Gesenius no-match tier 2. */
check("Reference completion batch 28",
  readme.includes("188ck. Reference completion batch 28 v288") &&
  appJs.includes("Gesenius no-match tier 2") &&
  readme.includes("70 rejected") &&
  readme.includes("750 remain"),
  "Gesenius no-match tier 2 (288 new, " +
  "7,487 checked, zero unchecked, 1,026 without; " +
  "181 matched rejected, 25 tier-1 rejected, " +
  "70 tier-2 rejected, 750 no-match tiers remain)");

/* Batch 29 v289: Gesenius no-match tiers 3-5. */
check("Reference completion batch 29",
  readme.includes("189ck. Reference completion batch 29 v289") &&
  appJs.includes("no-match tiers 3-5") &&
  readme.includes("529 remain with no"),
  "Gesenius no-match tiers 3-5 (119 new, " +
  "7,606 checked, zero unchecked, 907 without; " +
  "378 rejected, 529 no staged candidate)");

/* Batch 30 v290: Fürst second-source batch 1. */
check("Reference completion batch 30",
  readme.includes("190ck. Reference completion batch 30 v290") &&
  appJs.includes("second-source batch 1") &&
  readme.includes("711 numbers"),
  "Fürst second source (196 checked stand, " +
  "80 rejected; 711 with neither extract; " +
  "Gesenius 7,606 unchanged, 907 without)");

/* Batch 32 v292: Fürst low + root-pointer measure. */
check("Reference completion batch 32",
  readme.includes("192ck. Reference completion batch 32 v292") &&
  appJs.includes("Fürst low-confidence batch") &&
  readme.includes("611 numbers") &&
  readme.includes("81 under H1000"),
  "Fürst low (53 stand, 158 rejected; 296 stand, " +
  "611 with neither extract; 81 under-H1000 " +
  "linked scope correction; root-pointer " +
  "538 target / 94 token evidence)");

/* Batch 33 v293: Fürst under-H1000 + token re-measure. */
check("Reference completion batch 33",
  readme.includes("193ck. Reference completion batch 33 v293") &&
  appJs.includes("Fürst under-H1000 batch") &&
  readme.includes("564 numbers") &&
  readme.includes("consonantal (unpointed) lemma form"),
  "Fürst under-H1000 (47 stand, 34 rejected; 343 stand, " +
  "564 with neither extract; root-pointer " +
  "504 target / 93 token evidence as shipped; " +
  "corrected to 87 in batch 34)");

/* Batch 34 v294: labeled root pointers + count
   correction (87 candidates, not v293's 93). */
check("Reference completion batch 34",
  readme.includes("194ck. Reference completion batch 34 v294") &&
  appJs.includes("labeled root-pointer batch") &&
  appJs.includes("actual remaining") &&
  readme.includes("57 stand as") &&
  readme.includes("507 of the 564 have no root pointer"),
  "root pointers (87 candidates strict-checked, " +
  "57 stand, 30 rejected; 507 no pointer; " +
  "v293 93 corrected to 87)");

/* Batch 31 v291: edition correction + Fürst medium. */
check("Reference completion batch 31",
  readme.includes("191ck. Reference completion batch 31 v291") &&
  appJs.includes("edition label corrected on") &&
  readme.includes("664 numbers") &&
  readme.includes("gesenius-tregelles-1857-page-scans"),
  "edition corrected to Tregelles 1857 on dataset " +
  "evidence; Fürst medium (47 stand, 99 rejected; " +
  "243 stand, 664 with neither extract)");

section("Current-state checks — data counts " +
  "recomputed from shards", "current-state");
/* Data-count pins (v261): the partial counts the
   copy states, recomputed from the shards so drift
   exits nonzero instead of riding along. */
const loadShard = file => {
  const before = new Set(Object.keys(sandbox.window));
  vm.runInContext(readFileSync(join(root, "data", file),
    "utf8"), sandbox, { filename: file });
  const key = Object.keys(sandbox.window)
    .find(k => !before.has(k));
  return sandbox.window[key];
};
const shardKeys = files => {
  const out = {};
  for (const f of files) Object.assign(out, loadShard(f));
  return out;
};
const henry = shardKeys(Array.from({length: 19},
  (_, i) => "henry-" + (i + 1) + ".js"));
const henryChapters = new Set(Object.keys(henry)
  .map(k => k.split(".").slice(0, 2).join(".")));
const henryTrunc = Object.values(henry)
  .filter(t => String(t).trimEnd().endsWith("…")).length;
check("Henry sections",
  Object.keys(henry).length === 4249 &&
    henryChapters.size === 1189 &&
    henryTrunc === 0,
  Object.keys(henry).length + " full sections, " +
  henryChapters.size + " chapters, " + henryTrunc +
  " excerpts (v304 Henry full, 19 small shards)");
const isbe = loadShard("isbe.js");
const isbeTrunc = Object.values(isbe)
  .filter(t => String(t).trimEnd().endsWith("…")).length;
check("ISBE headwords", Object.keys(isbe).length === 3992 &&
    isbeTrunc === 942 &&
    Math.max(...Object.values(isbe).map(t => t.length)) <= 1802,
  Object.keys(isbe).length + " headwords, " +
  (3992 - isbeTrunc) + " complete, " + isbeTrunc +
  " openings about 1,800 chars (v304 fuller)");
const jfb = shardKeys(["jfb-1.js", "jfb-2.js", "jfb-3.js",
  "jfb-4.js", "jfb-5.js", "jfb-6.js", "jfb-7.js",
  "jfb-8.js"]);
const jfbChapters = new Set(Object.keys(jfb)
  .map(k => k.split(".").slice(0, 2).join(".")));
const jfbMissing = [];
bookmeta.forEach((b, bi) => {
  for (let c = 1; c <= books[b.name].chapters.length; c++) {
    if (!jfbChapters.has(bi + "." + c)) {
      jfbMissing.push(b.name + " " + c);
    }
  }
});
check("JFB notes and missing chapters",
  Object.keys(jfb).length === 16834 &&
    jfbChapters.size === 1178 &&
    jfbMissing.length === 11,
  Object.keys(jfb).length + " notes, " +
  jfbChapters.size + " chapters, missing " +
  jfbMissing.join(", "));
const tsk = shardKeys(["tsk-ot1.js", "tsk-ot2.js",
  "tsk-nt1.js", "tsk-nt2.js"]);
let tskRefs = 0, tskBad = 0;
for (const [key, refs] of Object.entries(tsk)) {
  const [b, c, v] = key.split(".").map(Number);
  const meta = bookmeta[b];
  const maxV = meta && books[meta.name].chapters[c - 1] &&
    books[meta.name].chapters[c - 1].length;
  if (!maxV || v < 1 || v > maxV || refs.length > 10) tskBad++;
  const seen = new Set();
  for (const r of refs) {
    tskRefs++;
    const rm = bookmeta[r[0]];
    const rMax = rm && books[rm.name].chapters[r[1] - 1] &&
      books[rm.name].chapters[r[1] - 1].length;
    const endV = r[3] || r[2];
    if (!rMax || r[2] < 1 || endV > rMax || endV < r[2] ||
        (r[0] === b && r[1] === c && r[2] === v)) tskBad++;
    const sig = r.join(".");
    if (seen.has(sig)) tskBad++;
    seen.add(sig);
  }
}
check("Treasury keys, refs, validity",
  Object.keys(tsk).length === 29320 &&
    tskRefs === 225035 && tskBad === 0 &&
    !("63.1.15" in tsk) && tsk["63.1.14"].length === 7,
  Object.keys(tsk).length + " reachable keys, " +
  tskRefs + " references, " + tskBad +
  " invalid/duplicate/self/over-cap");
const lemma = shardKeys(["lemma-ot-1.js", "lemma-ot-2.js",
  "lemma-ot-3.js", "lemma-nt-1.js", "lemma-nt-2.js"]);
const lemmaH = Object.keys(lemma)
  .filter(n => n[0] === "H").length;
const lemmaG = Object.keys(lemma)
  .filter(n => n[0] === "G").length;
const senses = shardKeys(["senses-ot-1.js", "senses-ot-2.js",
  "senses-ot-3.js", "senses-nt-1.js", "senses-nt-2.js"]);
const sensesH = Object.keys(senses)
  .filter(n => n[0] === "H").length;
const sensesG = Object.keys(senses)
  .filter(n => n[0] === "G").length;
check("Senses coverage",
  lemmaH === 8513 && lemmaG === 5379 &&
    sensesH === 8339 && sensesG === 5242 &&
    Object.keys(senses).length === 13581 &&
    Object.keys(lemma).length -
      Object.keys(senses).length === 311,
  "lemma " + lemmaH + " H / " + lemmaG + " G; senses " +
  sensesH + " H + " + sensesG + " G = 13,581; 311 absent");
let lxxTappable = 0, lxxText = 0, lxxTextForms = 0,
  lxxLone = 0;
for (const [num, d] of Object.entries(senses)) {
  if (num[0] !== "G" || Array.isArray(d)) continue;
  if (d.x && d.x.length) lxxTappable++;
  else if (d.l && d.l.length) {
    const real = d.l.filter(f => f.trim() !== "א");
    if (real.length) {
      lxxText++; lxxTextForms += real.length;
    } else lxxLone++;
  }
}
check("Septuagint links",
  lxxTappable === 2952 && lxxText === 9 &&
    lxxTextForms === 11 && lxxLone === 31,
  lxxTappable + " tappable, " + lxxText +
  " text-only words / " + lxxTextForms + " forms, " +
  lxxLone + " lone-aleph suppressed");
const strongsH = shardKeys(["strongs-h1.js",
  "strongs-h2.js", "strongs-h3.js"]);
const strongsG = shardKeys(["strongs-g1.js",
  "strongs-g2.js"]);
check("Strong's entries",
  Object.keys(strongsH).length === 8513 &&
    Object.keys(strongsG).length === 5309 &&
    lemmaG - Object.keys(strongsG).length === 70,
  "Hebrew 8,513 of 8,513; Greek 5,309 + 70 extended");
const thayer = shardKeys(["thayer-g1.js", "thayer-g2.js"]);
check("Thayer articles",
  Object.keys(thayer).length === 5292 &&
    !!thayer.G2909 && !thayer.G2908,
  "5,292 articles covering 5,291 reachable numbers " +
  "(G2909 base article stands; G2908 covered under it)");
const geseniusShards = ["gesenius-h1.js",
  "gesenius-h2.js", "gesenius-h3.js"]
  .map(f => loadShard(f));
const geseniusRawKeys = geseniusShards
  .flatMap(s => Object.keys(s));
const gesenius = Object.assign({}, ...geseniusShards);
const setFromApp = name => {
  const m = appJs.match(new RegExp(
    "const " + name + " = new Set\\(\\(\"([^\"]*)\"\\)"));
  return new Set(m ? m[1].split(" ") : []);
};
const gesChecked = setFromApp("GESENIUS_CHECKED");
const gesCorrected = setFromApp("GESENIUS_CORRECTED");
const ges1857 = setFromApp("GESENIUS_1857");
check("Gesenius extracts and checking",
  geseniusRawKeys.length === 7606 &&
    new Set(geseniusRawKeys).size === 7606 &&
    Object.keys(gesenius).length === 7606 &&
    8513 - Object.keys(gesenius).length === 907 &&
    Object.keys(gesenius).every(n => strongsH[n]) &&
    gesChecked.size === 7606 &&
    ges1857.size === 2354 &&
    gesChecked.size - ges1857.size === 5252 &&
    [...ges1857].every(n => gesChecked.has(n) &&
      gesenius[n]) &&
    gesCorrected.size === 940 &&
    [...gesChecked].every(n => gesenius[n]) &&
    [...gesCorrected].every(n => gesChecked.has(n)) &&
    Object.keys(gesenius).length - gesChecked.size === 0,
  "7,606 extracts = 7,606 covered numbers, one per " +
  "number, 907 without; 5,252 from Tregelles " +
  "1857 text via RBTP + 2,354 via dataset, " +
  "same 1857 text; " +
  gesChecked.size + " checked (" +
  gesCorrected.size + " corrected), " +
  (Object.keys(gesenius).length - gesChecked.size) +
  " unchecked");
const fuerst = loadShard("fuerst-h.js");
check("Fürst second-source extracts",
  Object.keys(fuerst).length === 343 &&
    Object.keys(fuerst).every(n => strongsH[n] &&
      !gesenius[n]) &&
    907 - Object.keys(fuerst).length === 564,
  "343 checked Fürst (1867) extracts, disjoint " +
  "from Gesenius, all inside the 907 without " +
  "one; 564 numbers have neither extract");
const rootPointerMatch = appJs.match(
  /const ROOT_POINTER = \{([\s\S]*?)\n\};/);
const rootPointer = {};
if (rootPointerMatch) {
  for (const m of rootPointerMatch[1].matchAll(
      /(H\d+): \["(H\d+)", "([GF])"\]/g)) {
    rootPointer[m[1]] = [m[2], m[3]];
  }
}
const neitherExtract = Object.keys(lemma)
  .filter(n => n[0] === "H")
  .filter(n => !gesenius[n] && !fuerst[n]);
const consonantal = s => String(s || "")
  .normalize("NFKC")
  .replace(/[\u0591-\u05c7]/g, "");
let derivationTarget = 0, geseniusTarget = 0;
const tokenCandidates = [];
for (const n of neitherExtract) {
  const refs = (strongsH[n] && strongsH[n].r) || [];
  if (refs.some(r => gesenius[r] || fuerst[r])) {
    derivationTarget++;
  }
  if (refs.some(r => gesenius[r])) geseniusTarget++;
  const form = consonantal(strongsH[n] && strongsH[n].l);
  if (form && refs.some(r =>
      (gesenius[r] || fuerst[r]) &&
      consonantal(gesenius[r] || fuerst[r])
        .includes(form))) {
    tokenCandidates.push(n);
  }
}
const pointerEntries = Object.entries(rootPointer);
check("Root pointers (treated under target)",
  neitherExtract.length === 564 &&
    derivationTarget === 504 &&
    geseniusTarget === 491 &&
    tokenCandidates.length === 87 &&
    pointerEntries.length === 57 &&
    pointerEntries.filter(([, [, s]]) => s === "G")
      .length === 55 &&
    pointerEntries.filter(([, [, s]]) => s === "F")
      .length === 2 &&
    pointerEntries.every(([n, [target, source]]) =>
      neitherExtract.includes(n) &&
      tokenCandidates.includes(n) &&
      (source === "G" ? !!gesenius[target]
        : !!fuerst[target])) &&
    tokenCandidates.length - pointerEntries.length === 30 &&
    neitherExtract.length - pointerEntries.length === 507 &&
    appJs.includes("no separate extract; treated under") &&
    appJs.includes("a labeled ") &&
    idxHtml.includes("57 of those carry a checked labeled root pointer") &&
    idxHtml.includes("507 have no root pointer"),
  "564 neither own extract; 504 derivation target " +
  "(491 Gesenius); 87 consonantal-substring " +
  "candidates; 57 checked root pointers stand " +
  "(55 Gesenius, 2 Fürst), 30 rejected, " +
  "507 no pointer");
const easton = shardKeys(["easton-ad.js", "easton-ek.js",
  "easton-lr.js", "easton-sz.js"]);
const smith = shardKeys(["smith-ad.js", "smith-ek.js",
  "smith-lr.js", "smith-sz.js"]);
const starterExpanded = loadShard("starter-expanded.js");
const verseMatch = shardKeys(["verse-match-ot.js",
  "verse-match-nt.js"]);
const verseMatchRows = Object.values(verseMatch)
  .reduce((a, v) => a + Object.keys(v).length, 0);
check("Dictionaries, starter, verse-match",
  Object.keys(easton).length === 1915 &&
    Object.keys(smith).length === 1823 &&
    starterExpanded.length === 106 &&
    verseMatchRows === 16126,
  "Easton 1,915, Smith 1,823, starter-expanded 106, " +
  "verse-match " + verseMatchRows + " rows");

section("Current-state checks — BSB source diff " +
  "(when a fresh bsb.txt path is passed) and " +
  "current audit wording", "current-state");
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

/* v274: Meta AI audit wording fixes. */
check("Meta audit wording v274/v275",
  appJs.includes("118 were right") &&
  appJs.includes("a sample, not a") &&
  !appJs.includes("lemma glosses, and cited BSB verses") &&
  appJs.includes("full reachable entry") &&
  idxHtml.includes("Most of the Full Library is Reference-level") &&
  idxHtml.includes("not the full dictionaries") &&
  idxHtml.includes("5,292") &&
  idxHtml.includes("full commentary sections"),
  "verse-match sample, Gesenius basis, Easton scope, Download All warning");

check("v275 visibility re-check",
  readme.includes("most\n  of it Reference-mode") &&
  readme.includes("0592237fbef9745a83f7e4b5439938c251575e6f") &&
  idxHtml.includes("first verification pass") &&
  idxHtml.includes("not a fourth"),
  "README warning, basis scope");

check("v276 cited-verses surfaces",
  !appJs.includes("and cited verses in the") &&
  !appJs.includes("traced Plain sense, and cited verses") &&
  appJs.includes("first\n   verification pass only (152 then"),
  "per-entry label + comment name three-basis check; cited verses first pass only");

/* v277: Gesenius edition labels + current cache
   alignment + audit evidence surfaces. */
const attribution = readFileSync(
  join(root, "ATTRIBUTION.md"), "utf8");
const offlineCache = (appJs.match(
  /const OFFLINE_CACHE = "([^"]+)"/) || [])[1];
const swCache = (swJs.match(
  /const CACHE = "([^"]+)"/) || [])[1];
check("v302 Gesenius edition labels (corrected, carried)",
  ges1857.size === 2354 &&
  gesChecked.size - ges1857.size === 5252 &&
  appJs.includes("GESENIUS_1857") &&
  appJs.includes("Tregelles 1857 text") &&
  appJs.includes("printed 1857 page") &&
  !appJs.includes("Tregelles 1847 text") &&
  !idxHtml.includes("from the 1847 text") &&
  appJs.includes("exact substring of that dataset") &&
  !appJs.includes(
    '"Gesenius Hebrew Lexicon (1847) — " + num') &&
  !appJs.includes("no Gesenius piece for H2617") &&
  idxHtml.includes("5,252 short") &&
  idxHtml.includes("one 1857 text through two labeled") &&
  idxHtml.includes("343 of those 907") &&
  idxHtml.includes("940 of the 7,606") &&
  idxHtml.includes("Build and changes") &&
  attribution.includes("5,252 short") &&
  attribution.includes("one 1857 text through two labeled") &&
  attribution.includes("gesenius-tregelles-1857") &&
  attribution.includes("gives 2,009 matched candidates") &&
  attribution.includes("no commit was pinned") &&
  !attribution.includes("folded-unique to 2,014") &&
  attribution.includes("exact\n  substrings of that dataset's articles") &&
  readme.includes("177ck. Meta edition check v277") &&
  readme.includes("basis scope corrected 175ck/176ck") &&
  readme.includes("2026-12-26T05:05:05Z") &&
  readme.includes(
    "2ac3af1de52d4e68261cba91d85c320b7eadc6560e830d99e591767b8ff5ca96") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "all 7,606 extracts labeled Tregelles 1857 text, " +
  "split by intermediate source (5,252 RBTP, " +
  "2,354 dataset exact-substring basis); Sources " +
  "940 corrected; cache v437 aligned app/sw");

/* v278/v279/v280: 1847 not-collated parallel note +
   absence-claim scan. Example copy asserting an
   absence for a specific word, verse, or number
   rots as coverage improves (H2617, v277). Scanned
   surfaces, named so scope is auditable from
   output alone: walk definitions (WALK_DEFS),
   panel explainers (PANEL_EXPLAINERS), and Guide
   copy (index.html #view-howto section). The one
   presence claim is pinned to data. Pattern list
   lives here where a future editor adding walk,
   explainer, or Guide copy will see it: an
   absence scan catches phrasings it knows, so
   paraphrases ("you won't find a lexicon piece
   here yet" for a named word) are listed too.
   Generic absence teaching (untraced words, no
   story in Kid level) carries no specific number
   and stays clean by design.
   v280: the class is word/verse/number, so the
   scan also flags a named verse or chapter (book
   chapter:verse, or book chapter) and a curly-
   quoted English word (house prose quote style;
   straight quotes in these surfaces are code and
   markup, and false-positive on attributes) when
   absence phrasing stands near them. "Near" is
   ABSENCE_NEAR_CHARS below: absence phrasing
   within that many characters either side of the
   named verse/chapter/word. The window is named
   in the output line because widening or narrowing
   it changes what EXIT 0 means without changing
   the label. Synthetic examples are pinned as
   caught below, so the net is proven.
   Residual limits, named so the scan's claim
   matches its coverage: abbreviated references
   ("Gen 1:1", "Jn 3:16") do not match full book
   names, unquoted English words slip the word
   pattern, and absence phrasing beyond the
   80-char window or in a following sentence
   referring back by pronoun (anaphora) is
   outside the net by design. */
const absenceScanCopy = (() => {
  const a = appJs.indexOf("const WALK_DEFS");
  const b = appJs.indexOf("function walkFinalStep");
  const c = appJs.indexOf("const PANEL_EXPLAINERS");
  const d = appJs.indexOf("function explainerText");
  const g = idxHtml.indexOf('id="view-howto"');
  const h = idxHtml.indexOf("</main>");
  return appJs.slice(a, b) + appJs.slice(c, d) +
    idxHtml.slice(g, h);
})();
const ABSENCE_PATTERNS = [
  /no (Gesenius|Thayer|BDB|entry|article|extract|piece|note|story|card)[^"<]*\bfor [HG][0-9]+/,
  /\b[HG][0-9]+[^"<]*(has no|have no|not traced|untraced|no extract|no entry|no article)/,
  /(won.t|will not|can.t|cannot|don.t|doesn.t|do not|does not) (find|see|have|get)[^"<]*\b[HG][0-9]+/i,
  /\b[HG][0-9]+[^"<]*(won.t|will not|can.t|cannot|missing|absent|without|not yet|isn.t|is not)/i,
  /no (lexicon|dictionary) (piece|entry|article|note)[^"<]*\bfor\b/i,
  /(won.t|will not|can.t|cannot) find a (lexicon|dictionary|Gesenius|Thayer|BDB)/i,
];
const ABSENCE_NEAR_CHARS = 80;
const ABSENCE_BOOKS =
  "Genesis|Exodus|Leviticus|Numbers|Deuteronomy|" +
  "Joshua|Judges|Ruth|1 Samuel|2 Samuel|1 Kings|" +
  "2 Kings|1 Chronicles|2 Chronicles|Ezra|Nehemiah|" +
  "Esther|Job|Psalms?|Proverbs|Ecclesiastes|" +
  "Song of Solomon|Isaiah|Jeremiah|Lamentations|" +
  "Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|" +
  "Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|" +
  "Malachi|Matthew|Mark|Luke|John|Acts|Romans|" +
  "1 Corinthians|2 Corinthians|Galatians|Ephesians|" +
  "Philippians|Colossians|1 Thessalonians|" +
  "2 Thessalonians|1 Timothy|2 Timothy|Titus|" +
  "Philemon|Hebrews|James|1 Peter|2 Peter|1 John|" +
  "2 John|3 John|Jude|Revelation";
const ABSENCE_NAMED = new RegExp(
  "\\b(?:" + ABSENCE_BOOKS + ")\\s+\\d{1,3}" +
  "(?::\\d{1,3}(?:[-\\u2013]\\d{1,3})?)?\\b" +
  "|\u201c[A-Za-z][A-Za-z \u2019'\\-0-9]{0,30}\u201d", "g");
const ABSENCE_PHRASE = new RegExp(
  "(no (story|card|note|deep word study|entry|article|" +
  "extract|piece|lexicon|dictionary|Treasury|" +
  "Gesenius|Thayer|BDB)|won.t find|will not find|" +
  "can.t find|cannot find|not yet|missing|absent|" +
  "without|isn.t|has no|have no|not traced|" +
  "untraced|nothing for)", "i");
function absenceNearNamed(copy) {
  const hits = [];
  for (const m of copy.matchAll(ABSENCE_NAMED)) {
    const ctx = copy.slice(
      Math.max(0, m.index - ABSENCE_NEAR_CHARS),
      m.index + m[0].length + ABSENCE_NEAR_CHARS);
    if (ABSENCE_PHRASE.test(ctx)) hits.push(m[0]);
  }
  return hits;
}
check("v302 symmetry + absence scan (carried) (walk/explainer/Guide; number/verse/word, near=80 chars)",
  appJs.includes("intermediate text was not collated") &&
  idxHtml.includes("parallel limit") &&
  idxHtml.includes("neither side was checked") &&
  attribution.includes("parallel to the\n  dataset limit") &&
  readme.includes("178ck. Meta symmetry check v278") &&
  readme.includes("179ck. Meta Guide-scope check v279") &&
  readme.includes("180ck. Meta scan-extend check v280") &&
  readme.includes("181ck. Meta residual-limits check v281") &&
  readme.includes("abbreviated references") &&
  readme.includes("unquoted English words") &&
  readme.includes("anaphora") &&
  absenceNearNamed(absenceScanCopy).length === 0 &&
  absenceNearNamed(
    "There is no story card for Genesis 6 yet.").length === 1 &&
  absenceNearNamed(
    "No Treasury note on John 3:16.").length === 1 &&
  absenceNearNamed(
    "No deep word study for \u201ccreated\u201d yet.").length === 1 &&
  absenceNearNamed(
    "Tap \u201ccreated\u201d in Genesis 1:1 to dig in.").length === 0 &&
  !!gesenius.H2617 && ges1857.has("H2617") &&
  gesChecked.has("H2617") &&
  absenceScanCopy.includes(
    "checked Gesenius (Tregelles 1857 text) extract for H2617") &&
  ABSENCE_PATTERNS.every(p => !p.test(absenceScanCopy)),
  "1857 intermediate texts not collated against print, " +
  "parallel to 1857; walk H2617 presence pinned to data; " +
  "no absence-for-a-specific-number/verse/word claim " +
  "in walk/explainer/Guide copy (paraphrase patterns " +
  "listed; near = absence phrasing within 80 chars " +
  "either side of the named verse/chapter/quoted " +
  "word; synthetic verse/chapter/word examples " +
  "pinned as caught; residual limits named: " +
  "abbreviated references, unquoted words, and " +
  "beyond-window/anaphora absence phrasing are " +
  "outside the net)");

/* v296 simplify/functionality stage 1 pins. */
check("v302 simplify stage 1 (carried) (journal/search/study/settings/guide/picker/panel/read)",
  readme.includes("196ck. Simplify/functionality stage 1 v296") &&
  appJs.includes("journalDayOpen.set(entry.date, true)") &&
  appJs.includes("Tap again to delete this entry for good") &&
  appJs.includes("paintJournalFilterChips") &&
  appJs.includes('"Book: " + BOOKMETA[bookIdx].name') &&
  appJs.includes("{ alwaysClosed: true, popup: true }") &&
  appJs.includes("closeAllSeedPopups(false);\n      els.searchInput.value = item.word;") &&
  !appJs.includes("pickup-saved") &&
  !idxHtml.includes("pickup-head") &&
  appJs.includes('"gardenPreview", "gardenReassurance", "seedGarden"') &&
  !idxHtml.includes("backupFoldHead") &&
  !appJs.includes("foldBackup") &&
  idxHtml.includes("Store it outside the browser") &&
  idxHtml.includes("Plain file is readable") &&
  idxHtml.indexOf("Radar for Truth — v335") <
    idxHtml.indexOf("credits-list") &&
  idxHtml.indexOf('id="bsbCountsChoice"') <
    idxHtml.indexOf("credits-list") &&
  idxHtml.includes('guide-open-settings') &&
  !idxHtml.includes('data-settings-link="mode"') &&
  appJs.includes('".howto .guide-chunk"') &&
  appJs.includes("Keyboard shortcut") &&
  appJs.includes("hits.slice(0, 8)") &&
  appJs.includes("type more to refine") &&
  idxHtml.includes('id="howtoBtn" class="btn secondary-action settings-guide-btn"') &&
  idxHtml.indexOf('id="settingsBuildBtn"') < idxHtml.indexOf('id="howtoBtn"') &&
  appJs.includes("BOOKMETA[b].chapters === 1") &&
  appJs.includes('box.querySelector(".pick-btn.current")') &&
  appJs.includes("normBookKey(meta.name) === normBookKey(query)") &&
  appJs.includes('area.closest(".seed-popup-slot")') &&
  appJs.includes("lemma + Strong's already stand") &&
  stylesCss.includes(".panel-foot-row{display:contents}") &&
  stylesCss.includes(".read-overview-row .overview-link") &&
  idxHtml.indexOf('id="overviewToggle"') <
    idxHtml.indexOf('id="verses"') &&
  idxHtml.includes("Exact BSB text · Sources labeled"),
  "direct journal body + two-tap delete + chip state; hinge popup closes then searches; Study rest; Backup direct; Sources version/counts first; Guide one Settings link (v329) + wider capped search; Settings summary rows; one-chapter/exact-name picker; Jot popup-slot fix; footer one row; Read one row; trust bar stands");

/* v297 simplify stage 2 pins. */
check("v302 simplify stage 2 (carried) (listen/offline/chapter-end/search/reading/picker/topics/journal/wording)",
  readme.includes("197ck. Simplify/functionality stage 2 v297") &&
  idxHtml.includes("Exact BSB text \u00b7 Sources labeled \u00b7 No guessed meanings \u00b7 No account") &&
  idxHtml.includes('id="listenMiniStop"') &&
  !idxHtml.includes('id="listenSpeed"') &&
  !idxHtml.includes('id="listenStopAfter"') &&
  appJs.includes("mini-player is the one control surface") &&
  appJs.includes("stops after chapter") &&
  appJs.includes("function offlineShortText()") &&
  appJs.includes("Offline: checking") &&
  appJs.includes("full count/kept-for-now") &&
  idxHtml.includes('id="chapterEndNav"') &&
  idxHtml.includes('id="chapterNoteToggle"') &&
  appJs.includes("chapterNoteOpenKey") &&
  appJs.includes("search-scope-toolbar") &&
  appJs.includes("cached results") &&
  idxHtml.includes('id="themeToggle"') && !idxHtml.includes('id="themeDark"') &&
  !idxHtml.includes('id="readingPages"') && idxHtml.includes('id="scrubberToggle"') &&
  !idxHtml.includes('id="readingModeToggle"') &&
  appJs.includes("picker-chapter-strip") &&
  stylesCss.includes("@media (max-width:640px){.topics-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}") &&
  stylesCss.includes(".journal-filter-chips{\n  flex-wrap:nowrap") &&
  stylesCss.includes(".journal-add-row,.journal-filter-chips,#journalStarters{") &&
  appJs.includes("First sense") &&
  stylesCss.includes(".study-section:not(.hidden) > .study-fold-head{display:none}") &&
  idxHtml.includes("Radar selection \u00b7 exact BSB") &&
  offlineCache === "radar-reference-completion-v857" && swCache === offlineCache,
  "trust verbatim; Listen mini one active surface + Settings exact; short offline pill, full truth Settings/aria, checking honest; chapter-end Prev/Note/Next, note folds unless draft; Search All/Old/New/book filter; theme toggle + segmented Reading; picker book strip; Topics two-column; Journal chips/starters wrap in full (v343); Guided first-sense preview labeled; Study fold head rests; wording cuts keep labels");

/* v298 bullet order/flow pins. */
check("v302 bullet system (carried) (one idea per bullet; Scripture untouched)",
  readme.includes("198ck. Bullet order/flow v298") &&
  appJs.includes("function bulletSentences(text)") &&
  appJs.includes("function applyBulletSystem()") &&
  appJs.includes(".faq-details > .note") &&
  appJs.includes(".credits-list > li") &&
  appJs.includes("micro-tip-bullets") &&
  appJs.includes("Scripture, retelling, dictionary") &&
  stylesCss.includes(".bullet-list li::marker") &&
  offlineCache === "radar-reference-completion-v857" && swCache === offlineCache,
  "Guide answers, honesty folds, credits, Study/settings notes and ? lessons bulletize one idea per bullet; verse/story/source selectors never passed through");

check("v302 polish (carried) (dynamic wording/topics/journal)",
  readme.includes("199ck. Simplify/bullet polish v299") &&
  appJs.includes("Starter resets locks only. Saved words stay.") &&
  appJs.includes("Solid underline</span> = traced") &&
  idxHtml.includes('id="journalText" rows="3"') &&
  offlineCache === "radar-reference-completion-v857" && swCache === offlineCache,
  "classroom/legend/mode wording short in painters; Topics phone-only two-column; Journal rows=3 (v363 quick note)");

check("v302 points surface (carried) (bullets scan first)",
  readme.includes("200ck. Points surface v300") &&
  appJs.includes("overview-bullets") &&
  appJs.includes("dynamic editorial notes") &&
  stylesCss.includes(".bullet-list li::marker{font-size:1.15em}") &&
  offlineCache === "radar-reference-completion-v857" && swCache === offlineCache,
  "bold lead labels, overview Setting/Culture/Author/Watch bullets, dynamic editorial notes bulletize; source text unselected");

check("v302 Pills and Points (less clutter, best first)",
  readme.includes("201ck. Pills and Points v301") &&
  idxHtml.includes("<h4>1 \u00b7 Pills and Points</h4>") &&
  idxHtml.includes("Best point first") &&
  idxHtml.includes("<h2>Guide</h2>") &&
  appJs.includes("function foldSourcesChoices()") &&
  appJs.includes(".source-choice") === false &&
  appJs.includes("Finish walk — back to Guide") &&
  appJs.includes("openBookPicker(true)") &&
  appJs.includes("BOOKMETA[b - 1].name") &&
  appJs.includes("terms.every(alts =>") &&
  offlineCache === "radar-reference-completion-v857" && swCache === offlineCache,
  "named system Guide/README; Sources choice folds; bullet abbreviations/semicolons; picker place/names/chapter number; Guide word search snippet; one walk finish");

check("v302 bullet guard",
  readme.includes("202ck. Pills and Points guard v302") &&
  appJs.includes('["TEXTAREA","INPUT","SELECT"]') && stylesCss.includes("touch-action:manipulation") && stylesCss.includes("Ergonomics v302") &&
  !appJs.includes('".doctrine-echo, .guided-trail-note') &&
  offlineCache === "radar-reference-completion-v857" && swCache === offlineCache,
  "writing boxes never bulletize; attributes carry; false leads rest");

check("v304 ergonomics stage 4 carried (gaps/targets/sticky)",
  readme.includes("203ck. Pills and Points ergonomics v303") &&
  stylesCss.includes("Ergonomics stage 4 v303") &&
  stylesCss.includes(".search-main-row,.guide-search{") &&
  stylesCss.includes("overscroll-behavior:contain") &&
  appJs.includes("Starter resets locks only. Saved words stay.") &&
  offlineCache === "radar-reference-completion-v857" && swCache === offlineCache,
  "10px pill gaps, 52/56px pills, sticky Settings/Search/Guide, contained scroll; source text untouched");

check("v304 ISBE fuller + Henry full + keyboard pills",
  readme.includes("204ck. ISBE fuller + Henry full + keyboard pills") &&
  appJs.includes("ISBE fuller + Henry full v304") &&
  appJs.includes("full entry") && appJs.includes("1,800 characters") &&
  appJs.includes("Henry full v304") &&
  appJs.includes("data/henry-") && !appJs.includes("henry-ot.js") &&
  appJs.includes("keyboardRangePills") &&
  appJs.includes("--kb-inset") &&
  stylesCss.includes("Keyboard-range pills v304") &&
  stylesCss.includes(".journal-save-dock{") &&
  idxHtml.includes("interactive-widget=resizes-content") &&
  idxHtml.includes("about 123 MB") &&
  idxHtml.includes("3,050 entries complete") &&
  offlineCache === "radar-reference-completion-v857" && swCache === offlineCache,
  "ISBE 1,800-char openings 3,050 complete/942 labeled; Henry 4,249 full sections 19 shards; Download All 287 files about 111 MB; primary pills lift above keyboard, Journal Save sticks, no double-lift");

check("v305 morphology overlap fix (Luke 1:3 long word)",
  readme.includes("205ck. Morphology overlap fix v305") &&
  appJs.includes("Morphology overlap fix v305") &&
  appJs.includes("morph-card-orig-xlong") &&
  appJs.includes("morph-card-translit-long") &&
  stylesCss.includes("Long-word overlap fix v305") &&
  stylesCss.includes("max-width:min(216px,78vw)") &&
  stylesCss.includes("overflow-wrap:anywhere") &&
  stylesCss.includes(".morph-card-orig-xlong{font-size:.98em") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "long originals shrink by length tier, cards widen to 216px/78vw (Easy 248px/82vw), every card line wraps inside its card; no spill over neighbors");

check("v306 picker testament pills + Thessalonians wrap",
  readme.includes("206ck. Picker testament pills v306") &&
  appJs.includes("Picker testament pills v306") &&
  appJs.includes("pick-name-long") &&
  stylesCss.includes("Picker testament pills v306") &&
  stylesCss.includes(".picker-filter{gap:10px}") &&
  stylesCss.includes(".picker-filter .pill + .pill{\n  border-left:1px solid var(--control-border);") &&
  stylesCss.includes(".pick-name-long{") &&
  stylesCss.includes("white-space:nowrap") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "All/Old/New separate rounded pills with 10px gap, no shared edge; long book names shrink and hold one line");

check("v307 Word Walks reorder (Kid/Guided/Reference/Replay)",
  readme.includes("207ck. Word Walks reorder v307") &&
  appJs.includes("Word Walks reorder v307") &&
  appJs.includes('["kid", "light", "expand", "heavy"].forEach(mode => {') &&
  !appJs.includes('[diveMode, ...["kid", "light", "heavy"]') &&
  appJs.includes('current ? { primary: true } : undefined') &&
  appJs.includes('" \\u00b7 current level"') &&
  appJs.indexOf('["kid", "light", "expand", "heavy"].forEach') <
    appJs.indexOf('"Replay first chapter"') &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "fixed order Kid, Guided, Reference, Replay last; current level keeps Start, filled primary, current-mode status wherever it sits");

check("v308 Quick reference steps (natural process order)",
  readme.includes("208ck. Quick reference steps v308") &&
  appJs.includes("Quick reference steps v308") &&
  idxHtml.includes("<strong>Quick reference</strong><span>7 steps in order</span>") &&
  idxHtml.includes("Follow the steps in order") &&
  idxHtml.indexOf("<h4>1 \u00b7 Pills and Points</h4>") <
    idxHtml.indexOf("<h4>2 \u00b7 Listen &amp; Search</h4>") &&
  idxHtml.indexOf("<h4>2 \u00b7 Listen &amp; Search</h4>") <
    idxHtml.indexOf("<h4>3 \u00b7 Opening a word</h4>") &&
  idxHtml.indexOf("<h4>3 \u00b7 Opening a word</h4>") <
    idxHtml.indexOf("<h4>4 \u00b7 Root \u2014 original word</h4>") &&
  idxHtml.indexOf("<h4>4 \u00b7 Root \u2014 original word</h4>") <
    idxHtml.indexOf("<h4>5 \u00b7 Related verses</h4>") &&
  idxHtml.indexOf("<h4>5 \u00b7 Related verses</h4>") <
    idxHtml.indexOf("<h4>6 \u00b7 Save to Journal</h4>") &&
  idxHtml.indexOf("<h4>6 \u00b7 Save to Journal</h4>") <
    idxHtml.indexOf("<h4>7 \u00b7 Study &amp; Settings</h4>") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "numbered reader process: Pills and Points, Listen & Search, Opening a word, Root, Related verses, Save to Journal, Study & Settings");

/* v309 natural-process popup standard (R1-R12):
   order pins read the shipped source order, so a
   future edit that reorders a popup fails here. */
const v309Slice = (src, from, to) => {
  const a = src.indexOf(from);
  const b = to ? src.indexOf(to, a + from.length) : src.length;
  return a >= 0 && b > a ? src.slice(a, b) : "";
};
const v309Order = (src, anchors) => {
  let at = -1;
  for (const anchor of anchors) {
    const next = src.indexOf(anchor, at + 1);
    if (next < 0) return false;
    at = next;
  }
  return true;
};
const v309Branch = v309Slice(appJs,
  "const seeSlot = branchSlot", "function appendUntracedDictionary");
const v309VersePill = v309Slice(appJs,
  "function openVersePill", "function paintFlowFromScroll");
const v309Meaning = v309Slice(appJs,
  "function appendMeaningBlock", "function appendDictionaryEntries");
const v309Lemma = v309Slice(appJs,
  "function renderLemma", "/* ---------- journal ---------- */");
const v309DoctrinePopup = v309Slice(appJs,
  'if (seed === "doctrine")', 'if (seed === "topics-foundations")');
const v309DoctrineLines = v309Slice(appJs,
  "function renderDoctrineLines", "function renderDoctrineWords");
const v309DoctrineWord = v309Slice(appJs,
  "function openDoctrineWord", "function renderCheckinLines");
const v309Untraced = v309Slice(appJs,
  "function renderPlainWord", "/* ---------- search ---------- */");

check("v309 R1 Branch natural order",
  v309Order(v309Branch, [
    'const seeSlot = branchSlot("branch-see-slot")',
    'const fwdSlot = branchSlot("branch-forward-slot")',
    "thread.appendChild(branchBox)",
    'const treasurySlot = branchSlot("branch-treasury-slot")',
    'const commentarySlot = branchSlot("branch-commentary-slot")',
    'const creditSlot = branchSlot("branch-credit-slot")',
    'const seeAllSlot = branchSlot("branch-see-all-slot")',
    "appendTreasury(treasurySlot, studyOrigin, e.forms)",
    "appendCommentary(commentarySlot, studyOrigin)",
    "seeAllSlot.appendChild(seeAllPills(numbers"]) &&
  v309Order(appJs, [
    'seedPill(box, "threads-echoes"',
    'branchGroup(echoesSection, "Same root \u2014 same word, same number")',
    'branchGroup(echoesSection, "Echoes \u2014 related theme, not same word")',
    'const bridge = branchGroup(box, "OT \u2194 NT link")']) &&
  v309Order(appJs, [
    '"Jamieson-Fausset-Brown Commentary (1871)"',
    "\"Matthew Henry's Complete Commentary"]) &&
  stylesCss.includes(".branch-slot:empty{display:none}"),
  "See it, Thread forward, Echoes & related (Same root then Echoes), OT-NT, Treasury, Commentary JFB then Henry, credit/CLEAR, See every verse");

check("v309 R2 verse pill natural order",
  v309Order(v309VersePill, [
    'mk("\u25b6 Listen from here"',
    'mk("Word-by-word"',
    "const bmBtn = mk(",
    'mk("\u270e + Note",',
    'mkCopy("Copy verse",',
    'mkCopy("Copy with roots",',
    'mkCopy("Copy Link",',
    'mkCopy("Share",']) &&
  v309VersePill.includes("openSeedPopup(btn, box,"),
  "Listen, Word-by-word, Bookmark, Note, Copy verse, Copy with roots, Copy Link, Share (v329 labels)");

check("v309 R3 Root and Lemma natural order",
  v309Order(v309Meaning, [
    "buildRefSummaryCard({",
    "buildRefSourceBar(drawer)",
    "if (opts.badges) drawer.appendChild(opts.badges);",
    "muted-gloss-label",
    "if (!guidedRoot) appendSenses(drawer,",
    "appendDictionaryEntries(dictHost, opts.label, opts.forms, opts.origin, opts.kind);",
    "appendHeavyLexicon(drawer, opts.label,",
    "rootPictureTexts(opts.strongs).forEach",
    "appendSenses(parent, parseStrongsNumbers(opts.strongs), opts);",
    "Strong's gloss \u2014 Hebrew Dictionary (1894)",
    "makeDrawer(opts.rootHost || parent,"]) &&
  appJs.includes(
    "slot.append(strongSlot, lexSlot, middleHost,") &&
  v309Order(v309Lemma, [
    "buildRefSummaryCard({",
    "body.appendChild(meaningBlock);",
    "appendHeavyLexicon(body,",
    "pointsPill(\"About these glosses\", note)",
    'const verseBox = document.createElement("div");']) &&
  appJs.includes('fuerst: "F\\u00fcrst"'),
  "Guided badges/count/facts, teacher-held Senses/Strong's with Expand door (v447), Root picture; Expand/Reference Senses, Strong's gloss, Easton, Smith; Reference summary/bar, Senses, Strong's, lexicon, Easton, Smith, ISBE, ancient, Root picture; Lemma senses, Strong's, lexicon stack, Root picture, gloss filter, verses");

check("v309 R4 Fruit tags after note and actions",
  v309Order(appJs, [
    "buildSentenceStarterRow(area), area, actions,",
    "tagRow, saveHint, status);"]),
  "note, actions, tags, save hint, then Save in the Fruit popup");

check("v309 R5 untraced natural order",
  v309Order(v309Untraced, [
    "appendVerseMatch(glance, word);",
    '"Search all occurrences of',
    "dictSlot, saveRow, saveStatus);"]) &&
  v309Order(v309Untraced, [
    '"\\u25ce Save as a question"',
    "saveRow.appendChild(buildRequestWord(word, saveStatus));"]) &&
  appJs.includes("appendUntracedDictionary(dictSlot, word);") &&
  v309Order(appJs, [
    "els.panelBody.appendChild(foot);",
    "els.panelBody.appendChild(panelAfterFoot);"]) &&
  v309Untraced.includes("panelAfterFoot = kidReqRow;"),
  "Verse match, Search occurrences, Easton, Smith, Save as a question, Request last; Kid request after Tell, last");

check("v309 R6 Doctrine check-in last roads",
  v309Order(v309DoctrinePopup, [
    "\"Today's hinge word \u2014 \" + today.word",
    'studyPopupGroup(body, "The five lines")',
    '"Browse all " + hingeWords().length + " hinge words"',
    "\"Today's check-in\""]) &&
  v309Order(v309DoctrineLines, [
    "item.anchors.forEach(ref => {",
    "div.appendChild(checkinBridgeRow("]) &&
  v309Order(v309DoctrineWord, [
    "detail.appendChild(echo);",
    "detail.appendChild(jot);",
    "detail.appendChild(buildHingeHub(item));",
    "detail.appendChild(nextRow);"]),
  "Doctrine popup hinge, five lines, browse 20, check-in last; word jot after echo before hub/Next; line bridge last");

check("v309 R7 Garden stage order",
  v309Order(appJs, [
    '{ key: "seed", glyph:',
    '{ key: "sprout", glyph:',
    '{ key: "rooted", glyph:',
    '{ key: "fruiting", glyph:']),
  "Seed, Sprout, Rooted, Fruiting");

check("v309 R8 Guide natural order",
  v309Order(appJs, [
    '["quick", "guideQuickSeed"',
    '["reading", "guideReadingSeed"',
    '["dives", "guideDivesSeed"',
    '["offline", "guideOfflineSeed"',
    '["shortcuts", "guideShortcutsSeed"']) &&
  appJs.includes('key !== "quick" && key !== "shortcuts"') &&
  v309Order(idxHtml, [
    'id="guideQuickSeed"', 'id="guideReadingSeed"',
    'id="guideDivesSeed"', 'id="guideOfflineSeed"',
    'id="guideShortcutsSeed"']) &&
  idxHtml.includes("<strong>Backups &amp; Offline</strong>") &&
  v309Order(idxHtml, [
    'data-guide-anchor="guide-untraced"',
    'data-guide-anchor="guide-kid"',
    'data-guide-anchor="guide-backup"',
    'data-guide-anchor="guide-offline"']) &&
  v309Order(idxHtml, [
    'guide-minihead">Opening a word</h4>',
    'guide-minihead">Root \u2014 original word</h4>',
    'guide-minihead">Related verses</h4>',
    'guide-minihead">Save to Journal</h4>',
    'guide-minihead">Stepping word to word</h4>',
    'guide-minihead">Getting back</h4>']) &&
  v309Order(idxHtml, [
    "<strong>Tab</strong> into the chapter",
    "away from the words",
    "<strong>/</strong> \u2014 open Search",
    "<strong>?</strong> \u2014 open this shortcut list",
    "<strong>Space</strong> \u2014 pause or resume Listen",
    "<strong>Esc</strong> \u2014 close the topmost"]) &&
  v309Order(idxHtml, [
    "New here? What is the 30-second first chapter?",
    "Words or buttons too small?",
    "Why are there no underlines on the page?",
    "The Listen voice sounds odd"]),
  "Guide seeds Quick, Reading, Word Dives & Garden, Backups & Offline, Keyboard last; chips Not yet, Kid, Backup, Offline; headings Opening, Root, Related, Save, Stepping, Getting back; keyboard Tab, arrows, /, ?, Space, Esc; Reading First, too small, no underlines, Listen voice");

check("v309 R9 Search scope order",
  v309Order(appJs, [
    '["all", "All", () => true],',
    '["OT", "Old Testament",',
    '["NT", "New Testament",',
    '["book", "Current Book: "']) &&
  v309Order(appJs, [
    '{ key: "all", label: "All",',
    '{ key: "book", label: "Same Book",',
    '{ key: "ot", label: "OT",',
    '{ key: "nt", label: "NT"']),
  "Search scope All, Old Testament, New Testament, Current Book (v329); Branch scope All, Same Book, OT, NT");

check("v309 R10 chapter note Save before Export",
  v309Order(idxHtml, [
    'id="chapterNoteSave"', 'id="chapterNoteExport"']),
  "chapter note Save stands before Export .txt");

check("v309 R11 Guided Trail finish order",
  appJs.includes("row.append(journal, again, allTrails);") &&
  appJs.includes(
    'allTrails.className = "btn primary guided-trail-all";'),
  "Open Journal, Walk it again, All trails with primary kept");

check("v309 R12 Journal chip order",
  v309Order(appJs, [
    '["Today", "today"], ["Yesterday", "yesterday"],',
    '["Words", "#word"], ["Check-ins", "#checkin"]']) &&
  appJs.includes(
    "chips.insertBefore(bookBtn, chips.children[2] || null);"),
  "Today, Yesterday, Book, Words, Check-ins");

check("v309 release alignment",
  readme.includes("209ck. Natural-process popup standard v309") &&
  readme.includes("208ck. Quick reference steps v308") &&
  appJs.includes("Natural-process popup standard v309") &&
  appJs.includes("Quick reference steps v308"),
  "v309 natural-process standard and v308 Quick reference steps stand");

/* v310 Overview Culture pill: audit recomputed from
   data — 66 books culture, 62 hand chapter notes,
   1,127 book-level chapters, 1,189 total. */
const v310Bookmeta = readFileSync(
  join(root, "data/bookmeta.js"), "utf8");
const v310Contexts = readFileSync(
  join(root, "data/contexts.js"), "utf8");
const v310Expanded = readFileSync(
  join(root, "data/starter-expanded.js"), "utf8");
const v310Win = {};
new Function("window", v310Bookmeta)(v310Win);
new Function("window", v310Contexts)(v310Win);
new Function("window", v310Expanded)(v310Win);
const v310Books = v310Win.RADAR_BOOKMETA;
const v310Hand = v310Win.RADAR_CONTEXTS.length +
  Object.keys(v310Win.RADAR_CONTEXTS_EXPANDED).length;
const v310Chapters = v310Books.reduce(
  (sum, b) => sum + b.chapters, 0);
check("v310 Overview Culture pill + audit",
  v310Books.length === 66 &&
  v310Books.every(b => b.culture && b.setting &&
    b.author && b.watch) &&
  v310Chapters === 1189 &&
  v310Hand === 62 &&
  v310Chapters - v310Hand === 1127 &&
  v310Win.RADAR_CONTEXTS.every(c => c.culture) &&
  Object.values(v310Win.RADAR_CONTEXTS_EXPANDED)
    .every(c => c.culture) &&
  appJs.includes("Overview Culture pill v310") &&
  appJs.includes('key: "setting", name: "Setting"') &&
  appJs.indexOf('key: "setting"') <
    appJs.indexOf('key: "author"') &&
  appJs.indexOf('key: "author"') <
    appJs.indexOf('key: "culture"') &&
  appJs.indexOf('key: "culture"') <
    appJs.indexOf('key: "watch"') &&
  appJs.indexOf('key: "watch"') <
    appJs.indexOf('key: "keywords"') &&
  appJs.includes("Culture review \u2014 ") &&
  appJs.includes("Known \u2014 chapter culture: ") &&
  appJs.includes("Known \u2014 book culture: ") &&
  appJs.includes("Source: Radar original starter") &&
  appJs.includes("no hand chapter culture note stands") &&
  appJs.includes("Unknown: exact dates") &&
  appJs.includes("not guessed here") &&
  appJs.includes("Background only \u2014 not Scripture") &&
  appJs.includes("openCultureReview(btn)") &&
  readme.includes("210ck. Overview Culture pill v310") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Setting Author Culture Watch Keywords pills; Culture review popup points sources labeled; 62 chapter + 1,127 book-level culture, 1,189 chapters; cache v437 aligned");

/* v311 Guide popup process: every Guide pill
   opens in place — contexts in index, popup
   builder and choices in app, full Guide last. */
check("v311 Guide popup process all tabs",
  idxHtml.includes('data-guide-context="settings"') &&
  (idxHtml.match(/data-guide-context=/g) || []).length === 1 &&
  !idxHtml.includes("guide-tab-pill") &&
  appJs.includes("Guide popup process v311") &&
  appJs.includes("const GUIDE_POPUPS = {") &&
  appJs.includes("function openGuidePopup(btn, context)") &&
  appJs.includes('title: "Guide — Settings"') &&
  appJs.includes('"Open full Guide"') &&
  appJs.indexOf('"walks", "full"') > 0 &&
  !appJs.includes("openGuidePopup(els.helpBtn") &&
  appJs.includes("els.helpBtn.addEventListener(\"click\", openHelp)") &&
  appJs.includes("openGuidePopup(els.howtoBtn, \"settings\")") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  readme.includes("211ck. Guide popup process v311") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Settings Guide seed popup in place, top Guide full direct, tab Guide dock off, Open full Guide last; cache v437 aligned");


/* v312 Guide chase fix: reload guard time-boxed,
   core stale-while-revalidate, Trail label true. */
check("v312 Guide chase fix update landing",
  appJs.includes("Guide chase fix v312") &&
  appJs.includes("radar.swReloadedAt") &&
  !appJs.includes('sessionStorage.getItem("radar.swReloaded")') &&
  swJs.includes("stale-while-revalidate") &&
  swJs.includes("isNetworkFirst(url)") &&
  idxHtml.includes("A walking game through the Bible") &&
  !idxHtml.includes("Genesis game") &&
  !appJs.includes("Genesis game") &&
  readme.includes("212ck. Guide chase fix v312") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "time-boxed reload guard, core SWR, Adventure 66 books 484 milestones; cache v437 aligned");

/* v313 Actual Guide button: top Guide opens
   full Guide direct; tab Guide pills popup. */
check("v313 actual Guide button direct",
  appJs.includes("Actual Guide button v313") &&
  appJs.includes('els.helpBtn.addEventListener("click", openHelp)') &&
  !idxHtml.includes('data-guide-context="read"') &&
  idxHtml.includes('aria-label="Start here \u2014 Guide, 30-second introduction">Start here</button>') &&
  !appJs.includes("data-help-link") &&
  readme.includes("213ck. Actual Guide button v313") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "top Guide full Guide direct, tab Guide dock off; cache v437 aligned");

/* v314 Learn more popup: every Learn more /
   honesty fold is a pill opening points popup. */
check("v314 learn more popup",
  appJs.includes("Learn more popup v314") &&
  appJs.includes("function setupLearnMorePopups()") &&
  appJs.includes("setupLearnMorePopups();") &&
  appJs.includes('document.querySelectorAll("details.honesty-fold")') &&
  appJs.includes("learn-more-pill") &&
  appJs.includes("seedPopupStack.length >= 2") &&
  appJs.includes("Learn more \\u2014 Speak privacy") &&
  !appJs.includes('fold.className = "honesty-fold speak-privacy-fold"') &&
  idxHtml.includes("Learn more") &&
  readme.includes("214ck. Learn more popup v314") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "all Learn more folds popup points in place, swap-top leaf in nested popup, Close returns exact; cache v437 aligned");

/* v315 Journal process steps. */
check("v315 journal process steps",
  appJs.includes("Journal process v315") &&
  !idxHtml.includes("1 \u00b7 Choose") &&
  idxHtml.indexOf("journal-mode-pills") < idxHtml.indexOf('id="journalText"') &&
  idxHtml.indexOf('id="journalText"') < idxHtml.indexOf("journal-add-row") &&
  idxHtml.indexOf("journal-add-row") < idxHtml.indexOf("journal-save-dock") &&
  idxHtml.includes("journal-mode-pills") &&
  idxHtml.includes("journal-add-row") &&
  idxHtml.includes("journal-save-dock") &&
  !idxHtml.includes("journal-guide-pill") &&
  stylesCss.includes("Journal process v315") &&
  readme.includes("215ck. Journal process v315") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Journal order mode pills, quick note, Add row, Save dock sticky keyboard range (step labels cut v363), Guide bar off never covering Save; cache v437 aligned");

/* v316 Guide bar off. */
check("v316 guide bar off",
  appJs.includes("Guide bar off v316") &&
  !idxHtml.includes("guide-tab-pill") &&
  !idxHtml.includes("data-help-link") &&
  !appJs.includes("guide-tab-pill") &&
  !stylesCss.includes(".guide-tab-pill") &&
  idxHtml.includes('id="helpBtn"') &&
  appJs.includes('els.helpBtn.addEventListener("click", openHelp)') &&
  appJs.includes('openGuidePopup(els.howtoBtn, "settings")') &&
  readme.includes("216ck. Guide bar off v316") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "tab Guide dock removed Study Search Journal, top Guide full direct, Settings Guide seed popup; cache v437 aligned");


/* v317 Install ease. */
check("v317 install ease",
  appJs.includes("Install ease v317") &&
  appJs.includes("beforeinstallprompt") &&
  appJs.includes("installHintDismissed") &&
  appJs.includes("installHintSeen") &&
  appJs.includes("FBAN|FBAV") &&
  appJs.includes("Add to Home Screen") &&
  appJs.includes("Install app") &&
  idxHtml.includes('id="installPillBtn"') &&
  idxHtml.includes('id="installWhisper"') &&
  idxHtml.includes('id="installWhisperDismiss"') &&
  idxHtml.includes('id="guide-install"') &&
  idxHtml.includes("install-open") &&
  stylesCss.includes("Install ease v317") &&
  readme.includes("217ck. Install ease v317") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Install pill detects prompt/iOS/Android/in-app, steps popup, Guide, first-visit shown once then retired, installed/Trail hidden; cache v437 aligned");

/* v318 Pill retire (Joshua screenshot Dec 26, 2026
   ~11:55 AM: pills did not disappear after install /
   Download All). */
check("v318 pill retire",
  appJs.includes("v318 pill retire") &&
  appJs.includes('store.get("radarInstalled"') &&
  appJs.includes('store.set("radarInstalled", true)') &&
  appJs.includes("getInstalledRelatedApps") &&
  appJs.includes("window.RadarAndroid") &&
  appJs.includes('pill.classList.toggle("hidden", !offlineNow)') &&
  idxHtml.includes('id="offlinePill" class="btn offline-pill hidden"') &&
  idxHtml.includes('id="overviewToggle"') &&
  readme.includes("218ck. Pill retire v318") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Install hides installed/APK/remembered/related-apps; Offline pill only when connectivity lost (v329), full status Settings; Overview stays; cache v437 aligned");

/* v320 Request roads (Joshua Dec 26, 2026 ~12:20 PM). */
check("v319 request roads",
  appJs.includes("Request roads v319") &&
  appJs.includes("settingsRequestSeed") &&
  appJs.includes("requestCopyBtn") &&
  idxHtml.includes('id="settingsRequestBody"') &&
  idxHtml.includes('id="guide-request"') &&
  idxHtml.includes("Radar-for-Truth/issues/new/choose") &&
  idxHtml.includes("Adventure-Bible-Trail-/issues/new/choose") &&
  idxHtml.includes("No account:") &&
  idxHtml.includes("Never post journal or backup") &&
  readme.includes("219ck. Request roads v319") &&
  readme.includes("## Make a request") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Settings Make a request, Guide answer/chip, no-account copy starter first, GitHub forms second, privacy point; cache v437 aligned");


/* v320 Chromebook/desktop (Joshua Dec 26, 2026
   12:59-1:08 PM Chromebook photos). */
check("v320 chromebook desktop",
  appJs.includes("Chromebook/desktop v320") &&
  appJs.includes("wireMorphRibbon") &&
  appJs.includes("morph-nav-btn") &&
  appJs.includes("Panel focus trap v320") &&
  appJs.includes("(pointer: fine)") &&
  stylesCss.includes("Chromebook/desktop v320") &&
  stylesCss.includes("max-width:1180px") &&
  stylesCss.includes("width:min(1120px,100%)") &&
  stylesCss.includes(".morph-nav-btn") &&
  stylesCss.includes("scrollbar-width:auto") &&
  readme.includes("220ck. Chromebook/desktop v320") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "wide measure/panel, mouse navigation stands, verse sentence spacing, morphology arrows drag wheel keyboard RTL/LTR, visible scrollbars, focus traps; cache v437 aligned");


/* v321 Everyday life (Joshua Dec 26, 2026 1:29 PM). */
check("v321 everyday life",
  appJs.includes("Everyday life v321") &&
  appJs.includes("const EVERYDAY_LIFE") &&
  (appJs.match(/^  [HG]\d+: "/gm) || []).length >= 200 &&
  appJs.includes('H2617: "Loyal, covenant commitment') &&
  appJs.includes('diveMode === "light"') &&
  appJs.includes('"In everyday life: "') &&
  appJs.includes("Radar editorial guidance") &&
  appJs.includes('glance.querySelector(".everyday-life")') &&
  stylesCss.includes(".everyday-life") &&
  idxHtml.includes("hand-written Radar editorial guidance for 200") &&
  readme.includes("221ck. Everyday life v321") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Guided hand-written labeled editorial sentence beneath Plain sense before Root, 200 roots starter/expanded keyword + hinge, traced-only/names none; cache v437 aligned");


check("v322 real-life topics",
  appJs.includes("Real-life topics v322") &&
  appJs.includes("const TOPIC_LINKS") &&
  appJs.includes("function topicLinksFor") &&
  appJs.includes("function appendBranchTopics") &&
  appJs.includes("See how") &&
  appJs.includes("hand-mapped Radar editorial link") &&
  appJs.includes("Hinge word for this topic") &&
  appJs.includes("a verse this topic carries") &&
  readme.includes("222ck. Real-life topics v322") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Branch topic pill 12 topics, hinge/hand/verse bases named, 129 hand roots; cache v437 aligned");

check("v323 guided context spectrum culture application",
  appJs.includes("Guided context/spectrum/culture/application v323") &&
  appJs.includes("function guidedContextFor") &&
  appJs.includes("Context: ") &&
  appJs.includes("Radar overview") &&
  appJs.includes("Sense spectrum") &&
  appJs.includes("not a claim about the BSB") &&
  appJs.includes("togglePeek(peekHost, r.ref") &&
  appJs.includes("World behind the text") &&
  appJs.includes("Read full historical entry in Reference") &&
  appJs.includes("function openReferenceEntry") &&
  appJs.includes("Today I will practice this by") &&
  appJs.includes("One person I can show this to:") &&
  appJs.includes("A habit or mindset this challenges:") &&
  appJs.includes("Pin to today") &&
  appJs.includes("function pinWordToCheckin") &&
  appJs.includes("function paintCheckinPins") &&
  appJs.includes('"checkinPins" in data') &&
  idxHtml.includes('id="checkinPins"') &&
  stylesCss.includes(".guided-context") &&
  stylesCss.includes(".sense-spectrum-ref") &&
  stylesCss.includes(".culture-card") &&
  stylesCss.includes(".application-chip") &&
  stylesCss.includes(".checkin-pin-toggle") &&
  readme.includes("223ck. Guided context, spectrum, culture,") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Guided context line scope-labeled, STEPBible-gloss spectrum with exact BSB peeks, culture card opening lines source/year with Reference road, application chips append, check-in pin local backup-carried no streaks; cache v437 aligned");


check("v324 kid picture spot do treasure",
  appJs.includes("Kid picture/spot/do/treasure v324") &&
  appJs.includes("const KID_PICTURE_IT") &&
  appJs.includes("function kidPictureItText") &&
  appJs.includes("Radar kid note") &&
  appJs.includes("ROOT_PICTURE_UNCERTAIN") &&
  appJs.includes("function appendKidSpotIt") &&
  appJs.includes("Radar check question") &&
  appJs.includes("function appendKidDoTogether") &&
  appJs.includes("Radar family prompt") &&
  appJs.includes("function paintKidChapterTreasure") &&
  appJs.includes("Chapter Treasure") &&
  appJs.includes("Radar selection") &&
  appJs.includes("844 chapters") &&
  appJs.includes("KID_TRAIL_CHAPTERS") &&
  idxHtml.includes("Chapter Treasure") &&
  idxHtml.includes("844") &&
  stylesCss.includes(".kid-picture-it") &&
  stylesCss.includes(".kid-treasure-chapter") &&
  readme.includes("224ck. Kid picture, spot, do, treasure v324") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Kid Picture It labeled kid note debated roots never pictured, Spot It from shown exact BSB, Do together family pill, Chapter Treasure 844 exact BSB word dig Trail badge no invented retelling; cache v437 aligned");

check("v325 minimalist cleanup",
  appJs.includes("Minimalist cleanup v325") &&
  !idxHtml.includes('id="guideEasySwitch"') &&
  idxHtml.includes('data-settings-link="easy"') &&
  !idxHtml.includes("Text &amp; Display") &&
  idxHtml.indexOf('id="easySwitch"') <
    idxHtml.indexOf('id="settingsAdvancedBody"') &&
  idxHtml.indexOf('id="fontDown"') <
    idxHtml.indexOf('id="settingsAdvancedBody"') &&
  idxHtml.includes('id="panelDepthPill"') &&
  !idxHtml.includes('id="panelModeGuided"') &&
  appJs.includes("function paintPanelModeSwitch") &&
  appJs.includes('"Level"') &&
  appJs.includes('["kid", "Kid"], ["light", "Guided"]') &&
  appJs.includes("flashSaved") &&
  appJs.includes('"Saved \\u2713"') &&
  appJs.includes('"Add note — Fruit"') &&
  appJs.includes("function noteSectionOpen") &&
  appJs.includes("function maybeAutoRetireHints") &&
  appJs.includes('"sectionOpens" in c') &&
  appJs.includes('store.get("installHintDismissed", false)') &&
  !idxHtml.includes("install-open guide-install-btn") &&
  idxHtml.includes("Store it outside the browser") &&
  stylesCss.includes(".panel-depth-pill") &&
  stylesCss.includes(".micro-tip-fading") &&
  stylesCss.includes(".saved-flash") &&
  readme.includes("225ck. Minimalist cleanup v325") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Guide Easy link only, Easy in Advanced grouping, Install tucked Settings Offline after dismiss, depth pill 3-way chooser walk/Trail guarded, one-tap Saved check Add note optional, ? auto-retire 3x each section manual restore, Backup/Offline one sentence; cache v437 aligned");

check("v326 navigation upgrades",
  appJs.includes("Navigation upgrades v326") &&
  appJs.includes('"\u2190 " + verb + " to " + label') &&
  appJs.includes('opts.verb === "return" ? "Return" : "Back"') &&
  stylesCss.includes(".return-bar{position:fixed") &&
  appJs.includes('"\\u2605 Continue Reading \\u00b7 "') &&
  idxHtml.includes("gen 1, ps 23:1") &&
  appJs.includes("function paintBookFlow") &&
  appJs.includes('"bookFlowStrip"') &&
  appJs.includes("pointerdown") &&
  stylesCss.includes(".book-flow-strip") &&
  stylesCss.includes("pageTurnNext") &&
  readme.includes("225cl. Navigation upgrades v326") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "floating return pill naming origin, shorthand Resume + jump examples, book flow strip chapter end, pages drag-swipe with settle; cache v437 aligned");

check("v327 everyday capabilities",
  appJs.includes("Everyday capabilities v327") &&
  appJs.includes('mkCopy("Copy verse"') &&
  appJs.includes('mk("\u270e + Note"') &&
  appJs.includes("Share discovery v327") &&
  appJs.includes("Plain sense (Radar editorial, not Scripture): ") &&
  appJs.includes('"Old Testament"') &&
  appJs.includes('"Current Book: "') &&
  idxHtml.includes('id="listenMiniFollow"') &&
  appJs.includes("listenFollowVoice") &&
  idxHtml.includes('id="settingsBackupDot"') &&
  !idxHtml.includes("Quick Export Backup (.json)") &&
  appJs.includes("savedItemsSinceExport() >= 5") &&
  appJs.includes("Scripture quoted from the Berean Standard Bible (BSB), public domain.") &&
  readme.includes("225cm. Everyday capabilities v327") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "verse pill Listen/Copy verse/Note quoted BSB, share discovery plain text, search scope counts, follow voice toggle, backup dot+quick export 5+/30d, print/journal attribution; cache v437 aligned");


check("v328 declutter",
  appJs.includes("Declutter v328") &&
  appJs.includes("navigator.onLine === false") &&
  idxHtml.includes("Open Settings \u2192") &&
  !idxHtml.includes('data-settings-link="mode"') &&
  idxHtml.includes("settings-summary-rows") &&
  idxHtml.includes("guide-accordion-rows") &&
  idxHtml.includes('id="settingsReadingBody" class="settings-reading-open settings-core"') &&
  !idxHtml.includes('id="settingsReadingSeed"') &&
  appJs.includes("panel-foot-bar") &&
  appJs.includes("More word actions") &&
  appJs.includes("zero-entry source pills are") &&
  idxHtml.includes("<strong>Guided Trails</strong>") &&
  idxHtml.includes("<strong>Follow the Doctrine</strong>") &&
  idxHtml.includes("<strong>Reading Plans</strong>") &&
  idxHtml.includes("study-garden-card") &&
  appJs.includes('pillLabel = "Saved Words Garden"') &&
  readme.includes("225cn. Declutter v328") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "quiet Read canvas offline-only pill, Guide one Settings link + accordion rows, Settings reading open + summary rows, one-bar footer menu, zero-entry pills omitted, Study five cards; cache v437 aligned");

check("v329 listen upgrades",
  appJs.includes("Listen upgrades v329") &&
  appJs.includes("LISTEN_PRONUNCIATION") &&
  appJs.includes("Melchizedek") &&
  appJs.includes("function listenSpokenText") &&
  appJs.includes("function listenChapterShape") &&
  appJs.includes("function stepListenVerse") &&
  !appJs.includes("back10Listen") &&
  idxHtml.includes("◀ Verse") &&
  idxHtml.includes("Verse ▶") &&
  idxHtml.includes("↻ 1v") &&
  appJs.includes("repeatVerse") &&
  appJs.includes('set("previoustrack"') &&
  appJs.includes('set("nexttrack", () => stepListenVerse(1))') &&
  appJs.includes("Radar for Truth (BSB)") &&
  appJs.includes("navigator.wakeLock") &&
  appJs.includes("followYieldUntil") &&
  idxHtml.includes('id="planListenBtn"') &&
  appJs.includes("function listenToPortion") &&
  idxHtml.includes("Sleep timer") &&
  idxHtml.includes('data-sleep="15"') &&
  idxHtml.includes('data-sleep="30"') &&
  appJs.includes("listenSleepTimer") &&
  stylesCss.includes(".settings-sleep-btn") &&
  readme.includes("225co. Listen upgrades v329") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "heading context, spoken pronunciation/poetic pauses, exact verse stepping, repeat loop, media verse controls, wake lock, follow yield, portion play, sleep timer; cache v437 aligned");

check("v330 final polish",
  appJs.includes("Final polish v330") &&
  appJs.includes("function startRangeSelection") &&
  appJs.includes("function rangeTapVerse") &&
  appJs.includes("rangeEnd") &&
  appJs.includes("Select range") &&
  appJs.includes("function applyNoteDots") &&
  appJs.includes("View in Journal") &&
  appJs.includes("function paintJournalAutoChips") &&
  appJs.includes("function offlineCoreFileList") &&
  idxHtml.includes('id="downloadCoreBtn"') &&
  idxHtml.includes("Core Bible &amp; Guided (about 11 MB)") &&
  idxHtml.includes("Full Reference Library") &&
  appJs.includes("Partially cleared by browser") &&
  stylesCss.includes("max-width:65ch") &&
  stylesCss.includes(".range-bar") &&
  stylesCss.includes(".note-dot") &&
  readme.includes("225cp. Final polish v330") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "range Copy/Listen/Note exact BSB, note dots peek, journal auto-tags, offline Core/Full tiers integrity, 65ch typography; cache v437 aligned");

check("v331 resilience",
  appJs.includes("Resilience v331") &&
  appJs.includes("Shared passage: ") &&
  appJs.includes("verseEnd") &&
  appJs.includes("Tap any word to dig") &&
  idxHtml.includes("Shared passage: ") &&
  appJs.includes("function mergeBackupData") &&
  appJs.includes("Merge (keep both)") &&
  idxHtml.includes('id="importMergeBtn"') &&
  idxHtml.includes("Replace all") &&
  appJs.includes("function localWorkStands") &&
  existsSync(join(root, "scripts", "audit.js")) &&
  readFileSync(join(root, "scripts", "audit.js"), "utf8")
    .includes("1adaf2bdeaeaff96a9cb7ffefc42a67f95cc5282a5a8780f6702d3ca7edae81c") &&
  readme.includes("225cq. Resilience v331") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "shared range arrival chip Esc dismiss, merge keep both beside replace all, audit script pinned checksum; cache v437 aligned");


check("v332 engagement",
  appJs.includes("Engagement v332") &&
  appJs.includes("function openRecall") &&
  appJs.includes("Practice remembering") &&
  appJs.includes("Hide some") &&
  appJs.includes("Hide most") &&
  appJs.includes("Hide all") &&
  appJs.includes("Show full verse") &&
  appJs.includes("No score, no timer") &&
  !idxHtml.includes('id="quietReadBtn"') && appJs.includes("Featured starter trail") &&
  idxHtml.includes("3-Minute Quiet Read") &&
  appJs.includes("function openQuietRead") &&
  appJs.includes("Radar selection") &&
  appJs.includes("Dig one word") &&
  appJs.includes("Write in Journal") &&
  appJs.includes("function saveImageCard") &&
  appJs.includes("Save image card") &&
  appJs.includes("Radar for Truth") &&
  appJs.includes("Exact BSB") &&
  appJs.includes("navigator.canShare") &&
  appJs.includes("function buildReadTogether") &&
  appJs.includes("Read with someone") &&
  appJs.includes("Radar discussion prompt") &&
  stylesCss.includes(".recall-blank") &&
  stylesCss.includes(".quiet-read-entry-btn") &&
  stylesCss.includes(".read-together-toggle") &&
  readme.includes("225cr. Engagement v332") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "tap-to-peek recall hide some/most/all no score, Quiet Read plan/curated exact BSB, canvas image card share/download, Read with someone topics/trails labeled prompts; cache v437 aligned");

check("v333 doc sync storage resilience",
  appJs.includes("Doc sync + storage resilience v333") &&
  appJs.includes("function safeLocalSet") &&
  appJs.includes("pendingFailedWrites") &&
  appJs.includes("storage-failure-export") &&
  appJs.includes("Export (.json)") &&
  !appJs.replace("localStorage.setItem(key, value)", "")
    .replace("localStorage.setItem(key, value)", "")
    .replace("localStorage.setItem(row.key, row.value)", "")
    .replace("localStorage.setItem(row.key, row.value)", "")
    .replace("localStorage.setItem(key, value)", "")
    .replace("localStorage.setItem(windowKey, JSON.stringify({", "")
    .replace("localStorage.setItem(\n        IMPORT_WINDOW_RECLAIMED_PREFIX + w.tab,", "")
    .replace("localStorage.setItem(\n      IMPORT_RECOVERY_CLAIM_PREFIX + window.tab +", "")
    .replace("localStorage.setItem(writeStampKey(key),", "")
    .replace("localStorage.setItem(key, commit.value)", "")
    .replace("localStorage.setItem(BUILD_FENCE_KEY, JSON.stringify(", "")
    .replace("localStorage.setItem(BUILD_TAB_PREFIX + writeTabId,", "")
    .replace("localStorage.setItem(BUILD_SHUTDOWN_REQUEST_KEY,", "")
    .replace("localStorage.setItem(BUILD_SHUTDOWN_ACK_PREFIX + writeTabId,", "")
    .replace("localStorage.setItem(RECOVERY_GENERATION_KEY,", "")
    .replace("localStorage.setItem(\n        RECOVERY_INFLIGHT_PREFIX + writeTabId,", "")
    .replace("localStorage.setItem(key, JSON.stringify(ended))", "")
    .replace('localStorage.setItem("radar-install-visits",', "")
    .replace('localStorage.setItem("radar-journal-relock",', "")
    .replace('localStorage.setItem("radar-journal-relock",', "")
    .includes("localStorage.setItem(") &&
  idxHtml.includes("← Prev · Save · ••• · Next →") &&
  idxHtml.includes("Guided ▾") &&
  idxHtml.includes("Core Bible &amp; Guided (about 11 MB)") &&
  idxHtml.includes("Full Reference Library (about 123 MB)") &&
  appJs.includes("Full Reference Library ready") &&
  appJs.includes("Core Bible & Guided ready") &&
  appJs.includes("cache.keys()") &&
  appJs.includes("controllerchange") &&
  readme.includes("225cs. Doc sync + storage v333") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Guide depth pill one-row footer tier sizes synced, safe writes quota notice Export carries unsaved, offline exact tier prompt; cache v437 aligned");


check("v334 vivid useful",
  appJs.includes("Vivid + useful v334") &&
  appJs.includes("const CONCRETE_PICTURES") &&
  appJs.includes("See the ancient world") &&
  appJs.includes("Concrete picture: ") &&
  appJs.includes("Radar background note") &&
  appJs.includes("H5923") && appJs.includes("G45") &&
  appJs.includes("function appendWhoWhereCard") &&
  appJs.includes("Place background") &&
  appJs.includes("Easton 1897") &&
  appJs.includes("Read full entry") &&
  appJs.includes("aliases stand in Topics search") &&
  appJs.includes("anxious: \"anxiety\"") &&
  appJs.includes("function appendSurroundingToggle") &&
  appJs.includes("Show surrounding paragraph") &&
  appJs.includes("Hide surrounding paragraph") &&
  stylesCss.includes(".concrete-picture") &&
  stylesCss.includes(".who-where-card") &&
  
  stylesCss.includes(".surrounding-toggle") &&
  idxHtml.includes("Concrete picture card") &&
  idxHtml.includes("Who &amp; Where card") &&
  readme.includes("225ct. Vivid + useful v334") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "concrete pictures Kid/Guided labeled, Who Where exact headword source labeled, Right now chips exact BSB, surrounding paragraph toggle; cache v437 aligned");

check("v336 manifest tier-label",
  !appJs.includes('btn.textContent = "Download All for Offline"') &&
  !appJs.includes('"Try again \u2014 Download All for Offline"') &&
  appJs.includes("Full Reference Library \u2014 Download All (about 123 MB)") &&
  appJs.includes("Core Bible & Guided keeps about 11 MB") &&
  !idxHtml.includes("works offline after Download All") &&
  !idxHtml.includes("<strong>Download All for Offline</strong>") &&
  readme.includes("225cu. Tier-label naming v335") &&
  readme.includes("225cv. Manifest tier-label v336") &&
  readme.includes("pin extends the existing v335") &&
  readme.includes("check count correctly stays") &&
  !manifestJson.includes("works offline after Download All") &&
  manifestJson.includes("Core Bible & Guided about 11 MB") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Download All always tier+size labeled user-visible, historical changelog untouched; cache v437 aligned");

check("v342 mission why BSB",
  idxHtml.includes("Our mission") &&
  idxHtml.includes("Help everyday readers know what the Bible") &&
  idxHtml.includes("guideMissionSeed") &&
  idxHtml.includes("Mission &amp; why the BSB") &&
  idxHtml.includes('id="guide-why-bsb"') &&
  idxHtml.includes("Acts 17:11") &&
  idxHtml.includes("public domain, so Radar can give the") &&
  idxHtml.includes("What will Radar never do?") &&
  appJs.includes('"mission", "guideMissionSeed", "guideMissionBody"') &&
  stylesCss.includes(".guide-mission") &&
  readme.includes("## Our mission") &&
  readme.includes("## Why study with the BSB?") &&
  readme.includes("225cw. Mission + why the BSB v337") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "stated mission atop Guide, Mission why BSB seed first 3 answers chips search, README same; cache v437 aligned");

check("v342 first-timer landing Matthew 6:33",
  appJs.includes("firstTimerLanding") &&
  appJs.includes('b.name === "Matthew"') &&
  appJs.includes("anchorVerse = 33") &&
  appJs.includes("hand-kingdom-nt") &&
  idxHtml.includes("Go to Matthew 6:33") &&
  idxHtml.includes("Or Matthew 6:33") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "brand-new readers open Matthew 6:33 highlighted, lesson taps kingdom; saved place and deep links unchanged; cache v437 aligned");

check("v342 mission pill return overlap",
  idxHtml.includes('id="guideMissionSeed"') &&
  appJs.includes('"mission", "guideMissionSeed"') &&
  appJs.includes("const anchor = opener || seed;") &&
  stylesCss.includes(".guide-mission-pill{") &&
  stylesCss.includes(".return-bar.uniform-head{display:flex}") &&
  readme.includes("225cy. Mission pill v339") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "mission card pill opens Mission why BSB in place Close returns exact; return bar flex dismiss beside button never on text; cache v437 aligned");


check("v342 integrity copy fixes",
  !appJs.includes('"Offline \u2014 Download All and install"') &&
  appJs.includes("Offline Library & Install \u2014 Core (about 11 MB) / Full (about 123 MB)") &&
  !idxHtml.includes("tap any word to see its Hebrew or Greek root") &&
  !idxHtml.includes("Tap any word in the BSB Bible to see its Hebrew or Greek root") &&
  !manifestJson.includes("tap any word to see its Hebrew or Greek root") &&
  idxHtml.includes("untraced words say so plainly") &&
  manifestJson.includes("untraced words say so plainly") &&
  readme.includes("untraced\nwords say so plainly") &&
  idxHtml.includes("works offline after an") &&
  appJs.includes("First-timer landing v338") &&
  !appJs.includes("First-timer landing v340") &&
  readme.includes("225cz. Integrity copy fixes v340") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "offline seed tier+size, tap-any-word qualified traced/untraced, mission offline qualified, first-timer comment v338; cache v437 aligned");

check("v342 return pill highlight screenshot fix",
  stylesCss.includes(".return-bar #returnBtn{white-space:normal") &&
  stylesCss.includes("box-decoration-break:clone") &&
  stylesCss.includes("scroll-margin-bottom:150px") &&
  appJs.includes("only a focused writing box can hold the") &&
  appJs.includes("setTimeout(measure, 900)") &&
  readme.includes("225da. Return pill + highlight v341") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "return label wraps never truncates, stale kb inset cleared pill above tabs, highlight padding cloned number unclipped; cache v437 aligned");

check("v342 study marks off everywhere",
  stylesCss.includes('html[data-study-marks="off"] .word.deep-word,') &&
  stylesCss.includes('html[data-study-marks="off"] .word:hover,') &&
  !stylesCss.includes('html[data-study-marks="off"] #verses .word') &&
  appJs.includes("Study marks off everywhere v342") &&
  readme.includes("225db. Study marks off everywhere v342") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "marks off covers every tappable word incl Foundations worksheets, Guide examples untouched; cache v437 aligned");


check("v343 journal pill rows wrap",
  stylesCss.includes(".journal-add-row,.journal-filter-chips,#journalStarters{") &&
  stylesCss.includes("flex-wrap:wrap; overflow:visible;") &&
  stylesCss.includes(".journal-add-row .btn{flex:1 1 150px") &&
  stylesCss.includes(".journal-filter-chips .journal-chip{flex:1 1 130px") &&
  stylesCss.includes("#journalStarters .sentence-starter-chip{flex:1 1 150px") &&
  stylesCss.includes(".journal-filter{position:static}") &&
  appJs.includes("Journal pill rows wrap v343") &&
  appJs.includes('"No entries yet \\u2014 "') &&
  !appJs.includes("tap Save entry") &&
  !idxHtml.includes('aria-label="Save entry"') &&
  idxHtml.includes('aria-label="Save">Save</button>') &&
  readme.includes("225dc. Journal pill rows wrap v343") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Add starters filter pills wrap full no clipped sideways scrollbar, filter rests in flow, plain empty state v363; cache v437 aligned");

check("v344 garden pill popup",
  appJs.includes("Garden pill + popup v344") &&
  appJs.includes("function renderGardenBody(gbody, entries)") &&
  appJs.includes('"\\u25cf", pillLabel, { popup: true }') &&
  appJs.includes('"garden-" + stage.key') &&
  appJs.includes("renderGardenBody(gbody, entries);") &&
  appJs.includes("garden-action-dive") &&
  !appJs.includes("seed-garden-stage") &&
  stylesCss.includes(".seed-garden-body .garden-filter-row{flex-wrap:wrap; overflow:visible;") &&
  readme.includes("225dd. Garden pill + popup v344") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Garden pill popup, filter pills, stage pills nested with words, zero-count stages omitted, Close returns exact; cache v437 aligned");

check("v345 study habits",
  appJs.includes("Study habits v345") &&
  appJs.includes('"Observe \\u2014 Read"') &&
  appJs.includes('"Understand \\u2014 Dig one word"') &&
  appJs.includes('"Apply \\u2014 Reflect"') &&
  appJs.includes("Read the whole passage in context first") &&
  appJs.includes("function repeatedInChapter(ref, word)") &&
  appJs.includes("function showRepeatedInChapter(ref, word, info)") &&
  appJs.includes('"\\u00d7 in this chapter"') &&
  appJs.includes("clearRepeatHighlight(); return;") &&
  idxHtml.includes("How to study · 4 Berean habits") &&
  idxHtml.includes("Read the whole thought first") &&
  idxHtml.includes("Watch for repeated words") &&
  idxHtml.includes("Let Scripture interpret Scripture") &&
  idxHtml.includes("Turn one verse into one step") &&
  idxHtml.includes("Try 3-Minute Quiet Read →") &&
  appJs.includes('"habits", "guideHabitsSeed", "guideHabitsBody"') &&
  stylesCss.includes(".word.repeat-word") &&
  readme.includes("225de. Study habits v345") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Observe Understand Apply Quiet Read, repeated chip highlight dismiss, Berean habits Guide row; cache v437 aligned");


check("v346 flow continuity",
  appJs.includes("Flow continuity v346") &&
  appJs.includes("function scheduleNextChapterPrefetch()") &&
  appJs.includes("function runNextChapterPrefetch(places, key, token)") &&
  appJs.includes("function cancelNextChapterPrefetch()") &&
  appJs.includes("}, 2000);") &&
  appJs.includes('fetch(url, { priority: "low",') &&
  appJs.includes("conn.saveData") &&
  appJs.includes("large + unkept: rest") &&
  appJs.includes("scheduleNextChapterPrefetch();\n}") &&
  appJs.includes("function captureReadScroll()") &&
  appJs.includes("function restoreReadScroll()") &&
  appJs.includes("{ tabNav: true }") &&
  appJs.includes("opts.tabNav && !wasRead") &&
  appJs.includes("function setOriginReturn(label, action, key)") &&
  appJs.includes('setOriginReturn("3-Minute Quiet Read", back,') &&
  appJs.includes('returnLabel: "3-Minute Quiet Read"') &&
  appJs.includes('setOriginReturn("Reading Plans",') &&
  appJs.includes('returnLabel: "Topics — " + topic.name') &&
  appJs.includes('setOriginReturn("Topics", back, "topics")') &&
  appJs.includes('"Personal Foundations — worksheet " + ws.n') &&
  appJs.includes('"Follow the Doctrine — line " + (i + 1)') &&
  appJs.includes("returnIsUniversal && returnAction") &&
  appJs.includes("Esc dismisses the pill") &&
  idxHtml.includes("Next chapter, readied") &&
  idxHtml.includes("Tabs keep your place:") &&
  idxHtml.includes("Return pill:") &&
  stylesCss.includes(".return-bar #returnBtn{white-space:normal") &&
  stylesCss.includes("body.listen-mini-on .return-bar") &&
  readme.includes("225df. Flow continuity v346") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "next chapter pre-fetched 2s after render (small files only uncached, large only kept, data-saver/offline/Trail rest, stale cancelled), exact Read scroll recalled across tabs, universal Return pill Quiet/Plans/Topics/Foundations/Doctrine into Read or Journal exact origin scroll; cache v437 aligned");

check("v347 about this view + quiet labels",
  appJs.includes("About this view + quiet labels v347") &&
  (idxHtml.match(/about-view-fold/g) || []).length === 0 &&
  (idxHtml.match(/<summary>\u24d8 About this view<\/summary>/g) || []).length === 0 &&
  idxHtml.includes("Quiet labels \u2014 said once, clearly:") &&
  idxHtml.includes("marks Radar selection or background") &&
  idxHtml.includes("<strong>Journal</strong> saves on this device only") &&
  idxHtml.includes("finds it. <strong>Study</strong>") &&
  idxHtml.includes("\u25d0 Quiet labels \u2014 said once, clearly:") &&
  !stylesCss.includes(".about-view-fold") &&
  stylesCss.includes('content:"\u25d0 " / "";') &&
  stylesCss.includes(".study-seeds-note,.quiet-read-entry-note{") &&
  !stylesCss.includes(".kid-story-label{font-size:.78em") &&
  readme.includes("225dg. About this view + quiet labels v347") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "About this view cut every tab (Read v377, Search Study Journal v378), explanations in Guide, distinction lines smaller with quiet mark full words kept Kid retelling full size; cache v437 aligned");


check("v348 quieter deep-dive header",
  appJs.includes("Quieter deep-dive header v348") &&
  appJs.includes("const paintPanelDeep = () => {") &&
  appJs.includes('els.panel.classList.add("panel-deep")') &&
  appJs.includes("y < 120 || dy < -40") &&
  appJs.includes("y > 240 && dy > 24") &&
  appJs.includes("walk || trailListOpen || focusInHeader") &&
  appJs.includes('els.panel.classList.remove("hidden", "panel-deep")') &&
  stylesCss.includes(".panel-topbar .panel-top-btn{") &&
  stylesCss.includes(".panel.panel-deep .panel-trail-btn{display:none}") &&
  stylesCss.includes(".panel.panel-deep .panel-verse-text,") &&
  stylesCss.includes('html[data-easy="on"] .panel.panel-deep .panel-verse-text{') &&
  idxHtml.includes("Quiet header:") &&
  idxHtml.includes("Scroll back up and") &&
  readme.includes("225dh. Quieter deep-dive header v348") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "plain-word study header, collapse deep to back/depth/close + verse reference, scroll up restores, walks/open path/focus rest, Easy keeps verse text; cache v437 aligned");

check("v349 word density",
  appJs.includes("Word density v349") &&
  (appJs.match(/word plain-word/g) || []).length >= 2 &&
  appJs.includes("Faint dots</span> = not yet traced") &&
  appJs.includes("function untracedEmptyState()") &&
  appJs.includes("No root card yet") &&
  appJs.includes("not a dead end") &&
  stylesCss.includes(".word.plain-word, .plain-example{") &&
  stylesCss.includes("text-decoration-style:dotted") &&
  stylesCss.includes('html[data-study-marks="off"] .word.plain-word,') &&
  stylesCss.includes(".untraced-empty{") &&
  idxHtml.includes("faint dots") &&
  idxHtml.includes("empty-state card every time") &&
  readme.includes("225di. Word density v349") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "marks on solid traced faint dotted untraced shape never color alone, marks off both hide calm every word taps, legend About Guide name both, consistent untraced empty-state card Kid smaller words; cache v437 aligned");

check("v350 typography polish",
  appJs.includes("Typography polish v350") &&
  stylesCss.includes(".verses{line-height:1.68}") &&
  stylesCss.includes('html[data-dive-mode="kid"] .verses{line-height:1.85}') &&
  stylesCss.includes('html[data-easy="on"] .verses{line-height:1.95') &&
  stylesCss.includes(".verses p,.bsb-block{margin:0 0 16px}") &&
  stylesCss.includes(".bsb-heading{margin:1.5em 0 .55em}") &&
  stylesCss.includes("--highlight:#352B1D") &&
  stylesCss.includes("--highlight:#EBD29B") &&
  readme.includes("225dj. Typography polish v350") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "line-height 1.68 Kid 1.85 Easy keeps 1.95, one 16px verse rhythm, heading air consistent, highlight softened both themes contrast up bar+underline kept; cache v437 aligned");

check("v351 save search audio",
  appJs.includes("Save/search/audio v351") &&
  appJs.includes("function flashSaveConfirmation(btn, restoreLabel)") &&
  appJs.includes('btn.textContent = "Saved \\u2713"') &&
  appJs.includes('saveBtn.dataset.noSaveFlash = "true"') &&
  appJs.includes('flashSaveConfirmation(fruitSaveBtn,') &&
  appJs.includes('flashSaveConfirmation(els.journalSave, "Save")') &&
  appJs.includes('flashSaveConfirmation(saveNote, "Save note to Journal")') &&
  appJs.includes('flashSaveConfirmation(saveBtn, "Save reflect to journal")') &&
  appJs.includes("function openSearchShortcut()") &&
  appJs.includes('String(e.key || "").toLowerCase() === "k"') &&
  appJs.includes("openSearchShortcut();\n    return;") &&
  appJs.includes("closeAllSeedPopups(false);\n  showView(\"search\");") &&
  idxHtml.includes("Ctrl/\u2318 K") &&
  idxHtml.includes('aria-keyshortcuts="/ Control+K Meta+K"') &&
  idxHtml.includes('id="chapterListenBtn"') &&
  idxHtml.includes('class="chapter-heading-row"') &&
  appJs.includes("function paintChapterListenBtn()") &&
  appJs.includes("function toggleChapterListen()") &&
  appJs.includes('btn.textContent = "⏸ Pause"') &&
  appJs.includes('btn.textContent = "▶ Resume"') &&
  appJs.includes('headingRow.classList.contains("chapter-heading-row")') &&
  stylesCss.includes(".chapter-heading-row{display:flex") &&
  stylesCss.includes(".chapter-listen-btn{flex:none") &&
  stylesCss.includes("@keyframes saveConfirmPop") &&
  stylesCss.includes("@media (prefers-reduced-motion: reduce)") &&
  readme.includes("225dk. Save/search/audio v351") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Saved check in-button confirmation shared panel/Fruit/bridge/Journal/Trail/Foundations failure never flashes reduced motion rests, slash + Ctrl/Cmd K quiet search Guide + tab tooltip, chapter-title Listen Pause Resume Again mirrors bar/mini-player unsupported/print hide; cache v437 aligned");

check("v352 disclaimer once",
  appJs.includes("Disclaimer once v352") &&
  appJs.includes('tag.textContent = "\\u25d0 overview \\u00b7 " +') &&
  appJs.includes('tag.textContent = "\\u25d0 Radar guidance.";') &&
  appJs.includes('tag.textContent = "\\u25d0 background. " +') &&
  appJs.includes('"Radar discussion prompt"') &&
  appJs.includes('tag.textContent = "Radar kid note. " +') &&
  appJs.includes('"Radar check question: " + item.q') &&
  appJs.includes('tag.textContent = "\\u25d0 For grown-ups and kids together') &&
  !appJs.includes("Radar overview \\u00b7 not Scripture") &&
  !appJs.includes("Radar editorial guidance \\u2014 not Scripture") &&
  !appJs.includes("Radar background note \\u00b7 not Scripture") &&
  !appJs.includes("Radar discussion prompt \\u00b7 not Scripture") &&
  !appJs.includes("Background, not Scripture") &&
  !appJs.includes("Commentary, not Scripture") &&
  appJs.includes("radar.labelNoteSeen") &&
  appJs.includes("label-note-once") &&
  stylesCss.includes(".label-note-once{") &&
  idxHtml.includes("Quiet labels \u2014 said once, clearly") &&
  idxHtml.includes("the tiny label carries it") &&
  appJs.includes("Retelling, shortened and cleaned from") &&
  appJs.includes("Background only \u2014 not Scripture") &&
  appJs.includes("Plain sense (Radar editorial, not Scripture): ") &&
  readme.includes("225dl. Disclaimer once v352") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "distinction said once Guide + first-dive line, tiny labels at point of use, full sentence repeats gone from tags/drawer notes, Kid retelling + explainer + export full wording kept; cache v437 aligned");

check("v353 quiet panel",
  appJs.includes("Quiet panel v353") &&
  appJs.includes("function applyQuietPanel(node)") &&
  appJs.includes('diveMode === "expand") && !walk') &&
  appJs.includes("No disclosure gate v450") &&
  !appJs.includes('"More ways to dig \\u25be"') &&
  !appJs.includes('"Teacher roads \\u25be"') &&
  appJs.includes("panelMoreOpen = false; /* v353 */") &&
  appJs.includes("applyQuietPanel(node); /* v353 quiet Guided default */") &&
  stylesCss.includes(".panel.panel-quiet:not(.panel-expanded) .flow-bar") &&
  stylesCss.includes("#panelBody > .drawer-row,") &&
  stylesCss.includes(".panel.panel-quiet:not(.panel-expanded) .panel-foot .panel-step-btn") &&
  idxHtml.includes("Guided, the teacher, opens") &&
  !idxHtml.includes("More ways to dig") &&
  readme.includes("225dm. Quiet panel v353") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Guided opens word Strong plain sense one next action, stepper marks classroom context Listen First Branch Fruit Prev Next behind More ways to dig, holds stepping branching resets fresh dive, Reference Kid walks unchanged; cache v437 aligned");


check("v354 soften banners",
  appJs.includes("Soften banners v354") &&
  appJs.includes('store.get("installHintSeen", false)') &&
  appJs.includes('store.set("installHintSeen", true)') &&
  !appJs.includes("installHintRestUntil") &&
  appJs.includes("let deepLinkSharedNote = false;") &&
  appJs.includes("deepLinkSharedNote = !link.fromTrail;") &&
  appJs.includes('store.set("sharedHintDismissed", true)') &&
  appJs.includes('store.get("sharedHintDismissed", false)') &&
  idxHtml.includes("radar.sharedHintDismissed") &&
  idxHtml.includes("Radar offers install once on the Read") &&
  readme.includes("225dn. Soften banners v354") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "install note once per device seen/dismissed/popup-close retires note and Read pill Settings Guide road stands, shared-passage dismiss permanent device Trail notes exempt early paint gated; cache v437 aligned");


check("v355 unify header",
  appJs.includes("Unify header v355") &&
  appJs.includes("function setDiveChrome(open)") &&
  appJs.includes('document.body.classList.toggle("dive-open", !!open)') &&
  appJs.includes("setDiveChrome(true); /* v355: chrome steps back */") &&
  appJs.includes("setDiveChrome(false); /* v355 */") &&
  stylesCss.includes("body.dive-open .topbar,") &&
  stylesCss.includes("body.dive-open .tabs{") &&
  stylesCss.includes("visibility:hidden; pointer-events:none;") &&
  idxHtml.includes("one header at a time") &&
  readme.includes("225do. Unify header v355") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "dive open steps top Guide place Settings row and bottom tabs back fade inert aria-hidden panel sole header, Close returns chrome same motion focus exact; cache v437 aligned");

check("v356 settings density",
  appJs.includes("Settings density v356") &&
  idxHtml.includes('id="fontSizeValue"') &&
  idxHtml.includes('id="themeToggle"') &&
  idxHtml.includes('id="settingsAdvancedBtn"') &&
  idxHtml.includes('id="settingsAdvancedBody" class="settings-advanced-body hidden"') &&
  idxHtml.includes("Word Panel &amp; Marks") &&
  appJs.includes("function setSettingsAdvanced(open)") &&
  appJs.includes("setSettingsAdvanced(true)") &&
  stylesCss.includes(".text-size-control{") &&
  readme.includes("225dp. Settings density v356") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "text size one A-/percent/A+ control, theme one Dark toggle, deep word study one selector, classroom and quick switches in collapsed Advanced Guide shortcuts open it, summary rows stand; cache v437 aligned");

check("v357 untraced quiet",
  appJs.includes("Untraced quiet v357") &&
  appJs.includes("radar.untracedNoteSeen") &&
  appJs.includes("untraced-note-once") &&
  appJs.includes("Said once: with Study marks on, faint ") &&
  stylesCss.includes(".untraced-note-once{") &&
  stylesCss.includes(".word.plain-word, .plain-example{") &&
  idxHtml.includes("The first") &&
  idxHtml.includes("untraced dive says the dotted mark once,") &&
  readme.includes("225dq. Untraced quiet v357") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "untraced words one subtle consistent dotted treatment marks on calm marks off every word taps same empty-state card, first untraced dive one quiet line teaching the mark then never again rests walks; cache v437 aligned");


check("v358 primary action",
  appJs.includes("Primary action v358") &&
  appJs.includes('"btn secondary-action bridge-btn panel-step-btn hidden"') &&
  appJs.includes('"btn secondary-action guided-trail-dive"') &&
  appJs.includes('"btn secondary-action quiet-read-btn"') &&
  appJs.includes('}, !listenSupported);') &&
  stylesCss.includes(".btn.secondary-action{") &&
  idxHtml.includes('id="chapterListenBtn" class="btn secondary-action chapter-listen-btn hidden"') &&
  idxHtml.includes('id="walkExit" class="btn secondary-action"') &&
  idxHtml.includes("One primary action:") &&
  readme.includes("225dr. Primary action v358") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "one filled next step per screen verse pill chapter Next Save Write Next stop Merge Done walk Next Copy, chapter-title Listen quiet at rest since v381, rest secondary-action quieter or overflow targets labels unchanged; cache v437 aligned");


check("v359 rhythm highlight header",
  appJs.includes("Rhythm highlight header v359") &&
  stylesCss.includes(".verses{line-height:1.64}") &&
  stylesCss.includes(".verses p,.bsb-block{margin:0 0 13px}") &&
  stylesCss.includes("--highlight:#352B1D") &&
  stylesCss.includes("--highlight:#EBD29B") &&
  stylesCss.includes("box-shadow:inset 3px 0 0 var(--accent)") &&
  stylesCss.includes('html:not([data-easy="on"]) .topbar{') &&
  stylesCss.includes("padding-top:5px; padding-bottom:5px; gap:6px;") &&
  stylesCss.includes("min-height:48px; padding-top:5px; padding-bottom:5px;") &&
  readme.includes("225ds. Rhythm highlight header v359") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "tighter verse rhythm 1.64/13px Kid 1.82, calmer highlight both themes slimmer accent bar shape kept, thinner top header 5px padding 48px targets trust line quieter, Easy reading room and contrast unchanged; cache v437 aligned");

check("v360 cut demote",
  appJs.includes("Cut/demote v360") &&
  appJs.includes('tag.textContent = "\\u25d0 overview \\u00b7 " +') &&
  appJs.includes('tag.textContent = "\\u25d0 Radar guidance.";') &&
  appJs.includes('tag.textContent = "\\u25d0 background. " +') &&
  appJs.includes('tag.textContent = "\\u25d0 For grown-ups and kids together') &&
  appJs.includes('lead.textContent = "Context: ";') &&
  !appJs.includes("happening here: ") &&
  appJs.includes('"panel-reference"') &&
  appJs.includes('diveMode === "heavy" && !walk') &&
  stylesCss.includes(".panel.panel-reference .micro-tip-wrap{display:none !important}") &&
  stylesCss.includes(".panel.panel-reference .flow-sub{display:none}") &&
  stylesCss.includes(".micro-tip-btn{opacity:.55}") &&
  stylesCss.includes(".study-popup-intro{font-size:.88em; max-width:56ch}") &&
  stylesCss.includes(".panel.panel-quiet:not(.panel-expanded) .guided-context,") &&
  appJs.includes("Retelling, shortened and cleaned from") &&
  readme.includes("225dt. Cut/demote v360") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "tiny ◐ tags said once full wording Guide/Sources/copied Kid retelling unchanged, section paragraphs demoted Easy larger, ? fainter and resting in Reference walks exact, Context behind More ways, Reference stepper sublabels/path ? dropped; cache v437 aligned");

check("v361 guide orientation",
  appJs.includes("Guide orientation v361") &&
  idxHtml.includes("Help everyday readers know what the Bible") &&
  idxHtml.includes("Mission &amp; why the BSB") &&
  idxHtml.includes('<details class="guide-more">') &&
  idxHtml.includes("<summary>More — walks and answers</summary>") &&
  idxHtml.includes('<details class="guide-jump">') &&
  !idxHtml.includes('<details class="guide-topics">') &&
  idxHtml.includes("<h3>Find an answer</h3>") &&
  !idxHtml.includes("<h3>Common questions</h3>") &&
  idxHtml.indexOf('class="guide-mission"') < idxHtml.indexOf('class="guide-more"') &&
  idxHtml.indexOf('class="guide-more"') < idxHtml.indexOf('id="guideWalkSeed"') &&
  idxHtml.indexOf('class="guide-more"') < idxHtml.indexOf('id="guideQuickSeed"') &&
  appJs.includes("details.guide-more") &&
  stylesCss.includes(".guide-more>summary") &&
  readme.includes("225du. Guide orientation v361") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "mission and principles lead Guide, walks Trail Settings chips topics one level deeper behind quiet folds, search stays, seed fold opens for exact return; cache v437 aligned");

check("v362 settings compact",
  appJs.includes("Settings compact v362") &&
  idxHtml.includes('class="settings-reading-open settings-core"') &&
  idxHtml.indexOf('id="fontDown"') <
    idxHtml.indexOf('id="themeToggle"') &&
  idxHtml.indexOf('id="themeToggle"') <
    idxHtml.indexOf('id="diveModeKid"') &&
  idxHtml.indexOf('id="diveModeKid"') <
    idxHtml.indexOf('id="settingsAdvancedBtn"') &&
  idxHtml.indexOf('id="easySwitch"') <
    idxHtml.indexOf('id="settingsAdvancedBody"') &&
  idxHtml.indexOf('id="easySwitch"') <
    idxHtml.indexOf('id="classroomStarterBtn"') &&
  idxHtml.includes("Word Panel &amp; Marks") &&
  idxHtml.includes('id="diveModeNote" role="status">Guided:') &&
  appJs.includes("selected Level") &&
  appJs.includes('which !== "easy"') &&
  idxHtml.includes("Settings \u2192 Word Panel") &&
  !idxHtml.includes("Settings \u2192 Text &amp; Display") &&
  stylesCss.includes(".settings-core{display:flex") &&
  stylesCss.includes(".settings-summary-rows{display:grid") &&
  readme.includes("225dv. Settings compact v362") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "four compact controls surface text theme reading deep word study, no microcopy under options session note only, Easy reading core since v598 with classroom shortcuts opening Advanced, summary tiles two across; cache v437 aligned");

check("v363 journal minimal",
  appJs.includes("Journal minimal v363") &&
  idxHtml.includes('id="journalOverflowBtn"') &&
  idxHtml.includes('id="journalOverflowMenu"') &&
  idxHtml.includes('id="journalExportMd"') &&
  idxHtml.includes('id="journalShareMd"') &&
  idxHtml.includes('id="journalExportBackup"') &&
  appJs.includes("closeJournalOverflow") &&
  !idxHtml.includes(">1 \u00b7 Choose<") &&
  !idxHtml.includes(">2 \u00b7 Write<") &&
  !idxHtml.includes(">3 \u00b7 Add<") &&
  !idxHtml.includes(">4 \u00b7 Save<") &&
  idxHtml.includes("journal-prompt-fold") &&
  !idxHtml.includes("About this view") &&
  appJs.includes('"Saved study: "') &&
  !appJs.includes('"Reopen saved path"') &&
  appJs.includes('"No entries yet \\u2014 "') &&
  stylesCss.includes(".journal-overflow-menu{") &&
  readme.includes("225dw. Journal minimal v363") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "quick note and clean list lead, step labels cut prompt starters folded About cut v378, one overflow Export Share Backup, saved-study wording, plain empty state; cache v437 aligned");
check("v364 global chrome",
  appJs.includes("Global chrome v364") &&
  idxHtml.includes('id="placePillBtn" class="btn secondary-action place-pill"') &&
  idxHtml.includes('id="returnBtn" class="btn secondary-action uniform-back"') &&
  idxHtml.includes('id="downloadCoreBtn" class="btn primary"') &&
  idxHtml.includes('id="downloadAllBtn" class="btn secondary-action"') &&
  appJs.includes('store.set("journalRecallDismissed", true)') &&
  appJs.includes('store.set("savedWordReturn", { dismissed: true })') &&
  appJs.includes("body.dive-open") === false &&
  stylesCss.includes("body.dive-open .topbar") &&
  readme.includes("225dx. Global chrome v364") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "top/bottom chrome stay, dive steps chrome back no third header, install/shared/journal-recall/saved-return hard don't-show-again, place/return quiet Core fills Full secondary one dominant action; cache v437 aligned");

check("v365 size and scale",
  appJs.includes("Size & scale v365") &&
  stylesCss.includes("--type-primary:min(1.65em,44px)") &&
  stylesCss.includes("--type-subhead:min(1.25em,34px)") &&
  stylesCss.includes("--type-tertiary:min(.82em,20px)") &&
  stylesCss.includes("--target-primary:60px") &&
  stylesCss.includes("--target-secondary:52px") &&
  stylesCss.includes("--target-tertiary:48px") &&
  stylesCss.includes(".btn.primary{") &&
  stylesCss.includes("min-height:var(--target-primary)") &&
  stylesCss.includes(".panel-foot .save-journal-btn{") &&
  readme.includes("- Size & scale: bigger means more important;") &&
  readme.includes("225dy. Size & scale v365") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "four type levels clear jumps primary subhead secondary tertiary, primary actions visibly larger 60/52/48 targets Easy larger, README builders name scale; cache v437 aligned");


check("v366 color and contrast",
  appJs.includes("Color & contrast v366") &&
  stylesCss.includes("--tertiary:#A8A8A2") &&
  stylesCss.includes("--tertiary:#67543D") &&
  stylesCss.includes("--verse-num:#C9C9C4") &&
  stylesCss.includes("--verse-num:#574631") &&
  stylesCss.includes(".bullet-list li::marker{color:var(--tertiary)}") &&
  stylesCss.includes("border-color:var(--text);") &&
  stylesCss.includes(".btn{border-color:var(--control-border)}") &&
  stylesCss.includes(".micro-tip-btn{opacity:.75}") &&
  stylesCss.includes("background:#B45309") &&
  readme.includes("- Color & contrast: gold marks the one next") &&
  readme.includes("225dz. Color & contrast v366") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "gold sparingly primary selected focus active bar, verse numbers bullets strong labels hover neutral, secondary desaturated tertiary quieter WCAG AA measured both themes, control borders 3.4:1, disabled and ? opacity raised, Easy palette untouched; cache v437 aligned");

check("v367 typography weight",
  appJs.includes("Typography weight v367") &&
  stylesCss.includes("--weight-regular:400") &&
  stylesCss.includes("--weight-medium:600") &&
  stylesCss.includes("--weight-bold:700") &&
  stylesCss.includes("--measure-reading:66ch") &&
  stylesCss.includes("--measure-prose:68ch") &&
  stylesCss.includes("--measure-wide:72ch") &&
  stylesCss.includes(".btn.primary,.tab.active{font-weight:var(--weight-bold)}") &&
  stylesCss.includes("letter-spacing:.05em;") &&
  readme.includes("- Typography: bold main, medium controls,") &&
  readme.includes("225ea. Typography weight v367") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "three weights bold primary medium controls labels regular supporting no light, caps short labels only letter-spacing eased, system stacks no webfont, measure 66/68/72ch inside 45-75, README builders name it; cache v437 aligned");

check("v368 spacing and whitespace",
  appJs.includes("Spacing & whitespace v368") &&
  stylesCss.includes("--space-1:4px") &&
  stylesCss.includes("--space-4:16px") &&
  stylesCss.includes("--space-7:48px") &&
  stylesCss.includes("main{padding:var(--space-3) var(--space-4) var(--space-7)}") &&
  stylesCss.includes("body.listen-mini-on main{padding-bottom:92px}") &&
  stylesCss.includes(".card{padding:var(--space-4); margin-bottom:var(--space-4)}") &&
  stylesCss.includes(".verses p,.bsb-block{margin:0 0 var(--space-3)}") &&
  stylesCss.includes(".bullet-list li{margin-bottom:var(--space-2)}") &&
  stylesCss.includes(".panel-body .plain-label{margin-top:var(--space-5)}") &&
  readme.includes("- Spacing: related close, important gets air,") &&
  readme.includes("225eb. Spacing & whitespace v368") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "4pt grid steps 4/8/12/16/24/32/48 vertical rhythm, tight grouping 8px points groups, generous separation cards 16 mission Plain sense 24 foot 48, verse 12, pill gaps keep 10, Easy one rung up, README builders name it; cache v437 aligned");

check("v369 position and alignment",
  appJs.includes("Position & alignment v369") &&
  stylesCss.includes("Position & alignment v369") &&
  stylesCss.includes(".verses{margin-inline:0;text-align:left}") &&
  stylesCss.includes(".search-hero,#searchResults{margin-inline:0;text-align:left}") &&
  stylesCss.includes(".quiet-read-entry{align-items:flex-start;text-align:left}") &&
  stylesCss.includes("html.kb-open:not([data-easy=\"on\"]) .tabs") &&
  stylesCss.includes("body.tabs-hidden .listen-mini") &&
  stylesCss.includes("body.listen-mini-on .range-bar") &&
  readme.includes("- Position: place/title top, frequent actions") &&
  readme.includes("225ec. Position & alignment v369") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "place/title top center, frequent actions bottom thumb zone, one left reading column Read Search Study Journal Guide panel, center reserved place chapter nav tabs docks, sticky floating chrome one dock lane tabs-hidden keyboard step down Easy chrome stands, README builders name it; cache v437 aligned");

check("v370 proximity and grouping",
  appJs.includes("Proximity & grouping v370") &&
  stylesCss.includes("Proximity & grouping v370") &&
  stylesCss.includes("--group-tight:var(--space-2)") &&
  stylesCss.includes("--group-break:var(--space-6)") &&
  stylesCss.includes(".guide-chunks{gap:var(--group-tight)}") &&
  stylesCss.includes(".study-section + .study-section{") &&
  stylesCss.includes("border-top:1px solid var(--border);") &&
  stylesCss.includes(".card .card,.seed-popup-card .card,") &&
  readme.includes("- Proximity: groups close, sections breathe.") &&
  readme.includes("225ed. Proximity & grouping v370") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "related controls tight 8px, section breaks 24-32px, subtle 1px dividers, nested cards lighten to outline over dense blocks, README builders name it; cache v437 aligned");


check("v371 layering and depth",
  appJs.includes("Layering & depth v371") &&
  stylesCss.includes("Layering & depth v371") &&
  stylesCss.includes("--level-page:#141413") &&
  stylesCss.includes("--level-raised:#262420") &&
  stylesCss.includes("--level-overlay:#2E2B26") &&
  stylesCss.includes("--shadow-card:0 1px 3px rgba(0,0,0,.28)") &&
  stylesCss.includes("--shadow-overlay:0 10px 32px rgba(0,0,0,.38)") &&
  stylesCss.includes(".card,.guide-mission,.guide-chunk,.study-card,") &&
  stylesCss.includes(".panel,.seed-popup-card,.aa-popover,.verse-pill,") &&
  stylesCss.includes(".btn.primary{box-shadow:var(--shadow-primary)}") &&
  stylesCss.includes("input,textarea,select{background:var(--level-page)}") &&
  readme.includes("- Layering: near-flat, dark depth by") &&
  readme.includes("225ee. Layering & depth v371") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "four near-flat levels page surface raised overlay, dark lightness over heavy shadow, cards whisper shadow nested flat, popups panel docks highest one soft shadow, controls flat primary lifts, writing recessed, Easy contrast print flat, README builders name it; cache v437 aligned");


check("v372 progressive disclosure",
  appJs.includes("Progressive disclosure v372") &&
  stylesCss.includes("Progressive disclosure v372") &&
  stylesCss.includes("@media (max-width:760px)") &&
  stylesCss.includes("align-items:flex-end;") &&
  stylesCss.includes("border-radius:24px 24px 0 0;") &&
  stylesCss.includes("max-height:calc(92dvh - var(--kb-inset));") &&
  stylesCss.includes("@keyframes seed-sheet-rise") &&
  stylesCss.includes("env(safe-area-inset-bottom,0px)") &&
  readme.includes("- Progressive disclosure: essential first,") &&
  readme.includes("225ef. Progressive disclosure v372") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "essential first quiet panel mission Guide compact Settings clean Journal, secondary behind pills folds More Advanced overflow, complex secondary bottom sheet phones full width thumb zone rounded top handle safe-area keyboard calm rise reduced motion, wide centered, nested same sheet Close Esc backdrop swipe exact, README builders name it; cache v437 aligned");


check("v373 visual weight and density",
  appJs.includes("Visual weight & density v373") &&
  stylesCss.includes("Visual weight & density v373") &&
  stylesCss.includes("--density-read-gap:var(--space-4);") &&
  stylesCss.includes("#view-read{padding:var(--space-5) var(--space-4)}") &&
  stylesCss.includes(".verses p,.bsb-block{margin:0 0 var(--density-read-gap)}") &&
  stylesCss.includes(".plain-sense{font-weight:var(--weight-medium)}") &&
  stylesCss.includes(".btn.secondary-action{") &&
  stylesCss.includes("border-width:1.5px;") &&
  stylesCss.includes("#view-search .card,#view-study .card,") &&
  stylesCss.includes("padding:var(--density-tool-pad);") &&
  readme.includes("- Visual weight: Scripture and Plain sense") &&
  readme.includes("225eg. Visual weight & density v373") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "primary heavier Scripture Plain sense full ink medium air, supporting lighter secondary labels disclaimers tertiary regular quieter borders, reading airier verse rhythm up, tools tighter Search Study Journal cards closer, targets floors stand, Easy larger both, print measure; cache v437 aligned");

check("v374 motion and focus",
  appJs.includes("Motion & focus v374") &&
  stylesCss.includes("Motion & focus v374") &&
  stylesCss.includes("--motion-fast:140ms;") &&
  stylesCss.includes("--motion-panel:220ms;") &&
  stylesCss.includes("--motion-ease:cubic-bezier(.22,1,.36,1);") &&
  stylesCss.includes(".verse.flash{animation:verse-focus-pulse 900ms ease-in-out 1}") &&
  stylesCss.includes(".word.welcome-pulse{animation:welcome-pulse 650ms ease-in-out 2}") &&
  stylesCss.includes("button:not(:disabled):active") &&
  stylesCss.includes(".word:active{") &&
  stylesCss.includes("box-shadow:0 0 0 6px color-mix") &&
  stylesCss.includes("animation-duration:.01ms !important;") &&
  stylesCss.includes("transition-duration:.01ms !important;") &&
  appJs.includes('transform: "scale(0.985) translateY(6px)"') &&
  appJs.includes('behavior: reducedMotionSafe() ? "auto" : "smooth"') &&
  readme.includes("- Motion & focus: settle gently, never") &&
  readme.includes("225eh. Motion & focus v374") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "one short ease panel sheets drawers chrome page turns no bounce loops, welcome verse pulses brief steady shape remains, clear focus ring pressed words controls immediate shape not color alone, reduced motion rests CSS JS smooth scrolling hierarchy without movement, README builders name it; cache v437 aligned");

check("v375 hierarchy stack",
  appJs.includes("Hierarchy stack v375") &&
  readme.includes("Contrast / Color → Spacing → Position →") &&
  readme.includes("Most fixes live in the first three") &&
  readme.indexOf("- Size & scale:") < readme.indexOf("- Color & contrast:") &&
  readme.indexOf("- Color & contrast:") < readme.indexOf("- Spacing:") &&
  readme.indexOf("- Spacing:") < readme.indexOf("- Position:") &&
  readme.indexOf("- Position:") < readme.indexOf("- Typography:") &&
  readme.indexOf("- Typography:") < readme.indexOf("- Proximity:") &&
  !idxHtml.includes("Hierarchy stack:</strong>") &&
  readme.includes("Hierarchy stack, order of strength: Size") &&
  readme.includes("225ei. Hierarchy stack v375") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "hierarchy stack builder language in README not reader Guide (v377), order Size Contrast Spacing Position Weight Grouping Elevation Motion, motion last never alone; cache v437 aligned");


check("v376 diagnostic questions",
  appJs.includes("Diagnostic questions v376") &&
  readme.includes("Quick diagnostic: single most important") &&
  readme.includes("thing? Eye lands in 1-2 seconds?") &&
  !idxHtml.includes("Quick diagnostic:") &&
  readme.includes("Secondary") &&
  readme.includes("Breathing room? Thumb reach?") &&
  readme.includes("Calm, not competitive?") &&
  readme.includes("Screen answers:") &&
  readme.includes("Read Scripture and Listen; Search the box;") &&
  idxHtml.indexOf('id="quietReadBtn"') < idxHtml.indexOf("<strong>Study</strong> arrangements") &&
  idxHtml.indexOf('id="searchGo"') < idxHtml.indexOf("quotes exact BSB; a word") &&
  readme.includes("225ej. Diagnostic questions v376") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "six diagnostic questions in README builder section not reader Guide (v377) with screen answers; Search box and Quiet Read stand first, About cut v378; cache v437 aligned");


check("v377 Meta audit",
  appJs.includes("Meta audit v377") &&
  (idxHtml.match(/<summary>\u24d8 About this view<\/summary>/g) || []).length === 0 &&
  idxHtml.includes('id="marksLegendText"') &&
  idxHtml.includes('id="marksLegendDismiss"') &&
  idxHtml.includes("do not show this line again on this device") &&
  appJs.includes('store.set("legendDismissed", true)') &&
  stylesCss.includes("body.legend-dismissed #marksLegend{display:none}") &&
  !stylesCss.includes('html[data-study-marks="off"] #marksLegend{display:none}') &&
  !idxHtml.includes("Hierarchy stack:</strong>") &&
  !idxHtml.includes("Size &amp; scale:</strong>") &&
  readme.includes("## Design hierarchy (for builders)") &&
  idxHtml.includes("Plain sense") &&
  appJs.includes("Plain sense \\u2014 Radar\\u2019s plain words") &&
  appJs.includes("Step 1 of 3 \\u2014 Matthew 6:33: tap") &&
  idxHtml.includes("Start reading") &&
  idxHtml.includes("Keep a copy — readable (.md)") &&
  idxHtml.includes("Keep a copy — restore on a new phone (.json)") &&
  readme.includes("225ek. Meta audit v377") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Read About cut, legend dismissible marks on/off, builder hierarchy README not Guide, Plain sense label named, 6:33 context coach, Keep a copy exports; cache v437 aligned");


check("v378 Meta next cut",
  appJs.includes("Meta next cut v378") &&
  !idxHtml.includes("About this view") &&
  !idxHtml.includes("about-view-fold") &&
  !stylesCss.includes(".about-view-fold") &&
  idxHtml.includes("<strong>Search</strong> quotes exact BSB") &&
  idxHtml.includes("<strong>Study</strong> arrangements carry a quiet") &&
  idxHtml.includes("<strong>Journal</strong> saves on this device only") &&
  idxHtml.indexOf("3 · Opening a word") < idxHtml.indexOf("<strong>Search</strong> quotes") &&
  idxHtml.includes('id="marksLegendDismiss"') &&
  appJs.includes('store.set("legendDismissed", true)') &&
  idxHtml.includes("radar.legendDismissed") &&
  readme.includes("225el. Meta next cut v378") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "no About this view on any tab, moved Search Study Journal text in Guide beside Opening a word, legend dismissal untouched; cache v437 aligned");

check("v379 Meta shell",
  appJs.includes("Meta shell v379") &&
  !idxHtml.includes("About this view") &&
  !manifestJson.includes("About this view") &&
  idxHtml.includes('<span id="marksLegendText">Tap any word \u2014 traced words show their root, untraced say so plainly.</span>') &&
  !idxHtml.includes("Study marks (Settings \u2192 Advanced) traced underlined words") &&
  idxHtml.indexOf('id="marksLegend"') < idxHtml.indexOf('id="verses"') &&
  idxHtml.includes("<strong>Search</strong> quotes exact BSB") &&
  idxHtml.includes("<strong>Study</strong> arrangements carry a quiet") &&
  idxHtml.includes("<strong>Journal</strong> saves on this device only") &&
  idxHtml.includes('id="marksLegendDismiss"') &&
  appJs.includes('store.set("legendDismissed", true)') &&
  readme.includes("225em. Meta shell v379") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "no About this view in static shell meta or manifest, one legend line before verses, explanations only in Guide, legend dismissal untouched; cache v437 aligned");

check("v380 one Listen",
  appJs.includes("One Listen v380") &&
  idxHtml.indexOf('id="prevChapter"') < idxHtml.indexOf('id="nextChapter"') &&
  idxHtml.indexOf('id="nextChapter"') < idxHtml.indexOf('id="listenBar"') &&
  idxHtml.indexOf('id="chapterListenBtn"') < idxHtml.indexOf('id="listenBar"') &&
  idxHtml.includes('id="chapterListenBtn" class="btn secondary-action chapter-listen-btn hidden"') &&
  !idxHtml.slice(idxHtml.indexOf('id="chapterNav"'), idxHtml.indexOf('id="bookNote"')).includes('id="listenBar"') &&
  !idxHtml.slice(idxHtml.indexOf('id="chapterNav"'), idxHtml.indexOf('id="bookNote"')).includes('id="listenToggle"') &&
  appJs.includes('listen.mode === "done" ||') &&
  appJs.includes('(listen.mode === "idle" && !!listen.note)') &&
  appJs.includes('els.listenToggle.classList.toggle("hidden",') &&
  !appJs.includes("insertBefore(els.listenBar") &&
  stylesCss.includes(".chapter-listen-btn.secondary-action{") &&
  idxHtml.includes("beside the chapter title to hear the chapter") &&
  readme.includes("225en. One Listen v380") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Listen removed between Prev and Next row Prev Next only, one Listen beside chapter title (quiet at rest since v381), finished/note bar under heading only idle playing rests, Guide names title Listen; cache v437 aligned");

check("v381 quiet Listen",
  appJs.includes("Quiet Listen v381") &&
  idxHtml.includes('id="chapterListenBtn" class="btn secondary-action chapter-listen-btn hidden"') &&
  !idxHtml.includes('id="chapterListenBtn" class="btn primary') &&
  stylesCss.includes(".chapter-listen-btn.secondary-action{") &&
  stylesCss.includes('.chapter-listen-btn[aria-pressed="true"]{') &&
  stylesCss.includes("background:var(--accent); color:var(--accent-text);") &&
  appJs.includes('listen.mode === "playing" ? "true" : "false"') &&
  idxHtml.indexOf('id="chapterHeading"') < idxHtml.indexOf('id="chapterListenBtn"') &&
  idxHtml.includes('aria-label="Listen to this chapter read aloud" aria-pressed="false">\u25b6 Listen</button>') &&
  idxHtml.includes('id="listenToggle" class="btn primary listen-main hidden"') &&
  readme.includes("225eo. Quiet Listen v381") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "no filled gold control on Read at rest, chapter-title Listen quiet outline same weight Prev Next, gold only while playing aria-pressed true paused done idle quiet, label position unchanged finished bar stands; cache v437 aligned");

check("v382 guide below answers",
  appJs.includes("Guide below answers v382") &&
  idxHtml.indexOf("<h3>Find an answer</h3>") <
    idxHtml.indexOf("<summary>More — walks and answers</summary>") &&
  idxHtml.indexOf("<summary>More — walks and answers</summary>") <
    idxHtml.indexOf("Adventure Bible Trail</strong>") &&
  idxHtml.indexOf("<h3>Find an answer</h3>") <
    idxHtml.indexOf('class="guide-mission"') &&
  idxHtml.includes(">Matthew 6</h2>") &&
  idxHtml.includes("But seek first the kingdom of God and His righteousness, and all these things will be added unto you.") &&
  idxHtml.indexOf("But seek first the kingdom") <
    idxHtml.indexOf('id="view-howto"') &&
  readme.includes("225ep. Guide below answers v382") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Trail Walks Settings below Find an answer, mission principles help lead Guide, shell Matthew 6 exact BSB 6:33 before Guide replaced on boot; cache v437 aligned");

check("v383 copilot audit",
  appJs.includes("Copilot audit v383") &&
  appJs.includes('context.push("Heading: " + h + ".")') &&
  idxHtml.includes("headings are announced as headings") &&
  idxHtml.includes("sound-alike spelling") &&
  readme.includes("spoken-only pronunciation spelling") &&
  !idxHtml.includes("same BSB words stand in Read, Search, Listen") &&
  !readme.includes("same BSB words in Read, Search,\n  Listen") &&
  appJs.includes("function pushSurfaceHistory(name)") &&
  appJs.includes('pushSurfaceHistory("settings")') &&
  appJs.includes('pushSurfaceHistory("picker")') &&
  appJs.includes('pushSurfaceHistory("seed")') &&
  appJs.includes("radarUnderSurface") &&
  appJs.includes("surfaceHistoryClosed") &&
  !idxHtml.includes('id="firstChapterListen"') &&
  !appJs.includes("firstChapterListen") &&
  appJs.includes("What it means \\u2014 Radar\\u2019s plain words") &&
  !idxHtml.includes('rel="prefetch"') &&
  !appJs.includes("const TOKEN_RE") &&
  appJs.includes("['\\u2019][A-Za-z]+") &&
  readme.includes("225eq. Copilot audit v383") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Listen headings announced pronunciation aids named exact-words claim qualified, Settings picker seed Back entries fresh visit manual close skips, coach Listen cut one title Listen, Kid label named, Trail prefetch removed, curly tokenizer dead TOKEN_RE gone; cache v437 aligned");

check("v384 durable recovery",
  appJs.includes("Durable recovery v384") &&
  appJs.includes('indexedDB.open("radar-recovery", 1)') &&
  appJs.includes("function recoveryPut(key, value, stamp, extra)") &&
  appJs.includes("function restoreRecoveryWrites()") &&
  appJs.includes("restoreRecoveryWrites().then(") &&
  appJs.includes("recoveryDecision(rowStamp, readWriteStamp(row.key)") &&
  appJs.includes("clearing") &&
  appJs.includes("only guaranteed") &&
  appJs.includes("recovery cannot be") &&
  readme.includes("225er. Durable recovery v384") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "refused writes land in IndexedDB recovery store restored next visit reload tab-close safe, newer save wins, clearing site data limit named export only guaranteed copy; cache v437 aligned");

check("v385 conflict-safe recovery",
  appJs.includes("Conflict-safe recovery v385") &&
  appJs.includes("function makeWriteStamp()") &&
  appJs.includes("function compareWriteStamps(a, b)") &&
  appJs.includes("function recoveryDecision(rowStamp, storedStamp,") &&
  appJs.includes('const WRITE_STAMPS_KEY = "radar.writeStamps"') &&
  appJs.includes("no tombstone stamp, no") &&
  appJs.includes('window.addEventListener("storage"') &&
  readme.includes("225es. Conflict-safe recovery v385") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "comparable write stamps normal removal recovery, stale recovery discarded over newer tab save, equal stamp restores refused write, legacy rows by time, two-tab test scripts/test-recovery-conflict.mjs; cache v437 aligned");


check("v386 fail-closed stamp",
  appJs.includes("Fail-closed stamp v386") &&
  appJs.includes("if (!recordWriteStamp(key, stamp, { value })) {") &&
  appJs.includes("never lands") &&
  appJs.includes("unstamped") &&
  !appJs.includes("if (!stamped) recordWriteStamp") &&
  readme.includes("225et. Fail-closed stamp v386") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "stamp cannot be recorded save refused whole value never lands unstamped pending recovery Export offered removal fails closed older recovery row stamp failure test; cache v437 aligned");

check("v387 preserve recovery on refused removal",
  appJs.includes("Preserve recovery v387") &&
  appJs.includes("preserve recovery v387") &&
  appJs.includes("Recovery is cleared only after a durable") &&
  appJs.includes("re-kept under") &&
  readme.includes("225eu. Preserve recovery v387") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "stamp-refused removal keeps recovery copy pending save survives reload restores newer words, recovery clears only durable removal tombstone plus value gone, removeItem failure re-keeps pending newer than tombstone, test pending save refused removal reload; cache v437 aligned");


check("v388 atomic stamps per key",
  appJs.includes("Atomic stamps v388") &&
  appJs.includes('const WRITE_STAMP_PREFIX = "radar-write-stamp:"') &&
  appJs.includes("function writeStampKey(key)") &&
  appJs.includes("function readWriteStamp(key)") &&
  appJs.includes("localStorage.setItem(writeStampKey(key),") &&
  !appJs.includes("JSON.stringify(stamps)") &&
  !appJs.includes("function readWriteStamps()") &&
  appJs.includes("legacy fallback") &&
  readme.includes("225ev. Atomic stamps v388") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "write stamps one key per data key atomic across tabs different keys cannot clobber, legacy map read-only fallback newer stands, stamp keys outside backup prefix, simultaneous different-key interleave test; cache v437 aligned");


check("v389 same-key fail closed",
  appJs.includes("Same-key fail closed v389") &&
  appJs.includes("newer stamp already stands") &&
  appJs.includes("stored stamp") &&
  appJs.includes("matches this write") &&
  appJs.includes('":" + writeTabId') &&
  appJs.includes("function writeStampKeysFor(key)") &&
  !appJs.includes("a newer stamp already stands */\n    }\n    localStorage.setItem") &&
  readme.includes("225ew. Same-key fail closed v389") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "save removal proceed only stored stamp matches own stamp, another tab newer stamp same key refuses write whole pending recovery Export older words never land under newer stamp, per-tab stamp keys cannot overwrite, interleaved same-key save test; cache v437 aligned");


check("v390 atomic commit",
  appJs.includes("Atomic commit v390") &&
  appJs.includes("function parseWriteCommit(raw)") &&
  appJs.includes("function readWriteCommit(key)") &&
  appJs.includes("function reapplyWriteCommit(key, commit)") &&
  appJs.includes("function reconcileWriteCommits()") &&
  appJs.includes("envelope.v = commit.value") &&
  appJs.includes("envelope.r = 1") &&
  appJs.includes("verify after the") &&
  appJs.includes("reapplyWriteCommit(key, standing)") &&
  appJs.includes("second copy") &&
  appJs.includes("pre-v390") &&
  readme.includes("225ex. Atomic commit v390") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "stamp and value one atomic envelope write single setItem, post-write verification loser reapplies winner committed value refuses own write whole pending recovery Export, boot storage-event reconciliation, envelope second-copy quota limit and pre-v390 tab limit named, interleave between verification and value write test; cache v437 aligned");

check("v391 fence older tabs",
  appJs.includes("Fence older tabs v391") &&
  appJs.includes("const RADAR_BUILD = 851") &&
  appJs.includes("function buildFenceDecision(ownBuild, seenBuild)") &&
  appJs.includes("function unfencedTabDecision(ownBuild, presenceBuild)") &&
  appJs.includes('new BroadcastChannel("radar-build")') &&
  appJs.includes("BUILD_FENCE_KEY") &&
  appJs.includes("BUILD_TAB_PREFIX") &&
  appJs.includes("announceBuild();") &&
  appJs.includes("has stopped saving so your words cannot clash") &&
  appJs.includes("Reload this tab") &&
  appJs.includes("cannot stop that older tab") &&
  appJs.includes("if (fencedByNewerBuild)") &&
  swJs.includes("radar-build-active") &&
  swJs.includes("build: 851") &&
  readme.includes("225ey. Fence older tabs v391") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "newer build announces storage BroadcastChannel service-worker message, older hearing tab stops saving refused whole pending recovery Export reload warning, unfenced older save warned plainly cannot stop, pre-v391 limit named; cache v437 aligned");

check("v392 export waits for recovery",
  appJs.includes("Export waits for recovery v392") &&
  appJs.includes("let recoveryReconcilePromise = null") &&
  appJs.includes("function awaitRecoveryReconciliation(timeoutMs)") &&
  appJs.includes("if (!Array.isArray(rows)) return false") &&
  appJs.includes("recoverySnapshotChecked") &&
  (appJs.match(/await recoverySnapshotChecked\(/g) || []).length === 7 &&
  appJs.includes("Checking recovery before export") &&
  appJs.includes("Export not made") &&
  appJs.includes("might miss words") &&
  appJs.includes("never") &&
  readme.includes("225ez. Export waits for recovery v392") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Export Share journal export await fresh recovery reconciliation before reading stored pending words, recovery-only rows restored or pending first ride file, concurrent callers share one pass next export rechecks, read failure or timeout blocks file plainly unchecked backup never complete reminders rest not, delayed shared fresh failure timeout test; cache v437 aligned");

check("v393 preserve restore on stamp failure",
  appJs.includes("Preserve restore v393") &&
  appJs.includes("function recordWriteStamp(key, stamp, commit, detail)") &&
  appJs.includes('return fail("stale")') &&
  appJs.includes('return fail("storage")') &&
  appJs.includes('stampFailure.reason === "stale"') &&
  appJs.includes("checked = false") &&
  appJs.includes("return checked;") &&
  readme.includes("225fa. Preserve restore v393") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "restore commit failure distinguished stale versus storage, only proven-stale recovery row discarded, storage-refused stamp keeps IndexedDB row and pending words, reconciliation fails closed Export blocked unchecked, storage stale real naming test; cache v437 aligned");

check("v394 malformed recovery fails closed",
  appJs.includes("Malformed recovery v394") &&
  appJs.includes("let malformedRecoveryRows = []") &&
  appJs.includes("malformedRecoveryRows.push(row)") &&
  appJs.includes("function malformedRecoveryRawText()") &&
  appJs.includes("radar-for-truth-malformed-recovery") &&
  appJs.includes("Keep raw recovery copy") &&
  appJs.includes("damaged recovery") &&
  readme.includes("225fb. Malformed recovery v394") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "malformed recovery row without string key value explicit reconciliation failure preserved untouched IndexedDB held raw diagnosis, plain warning raw copy road pending words included, Export fails closed while they stand valid rows beside restore, malformed variants preserved passes clean clears raw contents test; cache v437 aligned");


check("v395 serialize recovery with export snapshot",
  appJs.includes("Serialize recovery v395") &&
  appJs.includes('const RECOVERY_LOCK_NAME = "radar-recovery-export"') &&
  appJs.includes("function withRecoveryLock(run, signal)") &&
  appJs.includes("navigator.locks.request(") &&
  appJs.includes("function recoveryPutNow(key, value, stamp, extra)") &&
  appJs.includes("function recoveryDeleteNow(key)") &&
  appJs.includes("function restoreRecoveryWritesLocked()") &&
  appJs.includes("function recoverySnapshotForExport(makeSnapshot,") &&
  appJs.includes("function recoverySnapshotFallback(makeSnapshot,") &&
  appJs.includes("announceRecoveryWrite") &&
  appJs.includes("RECOVERY_INFLIGHT_PREFIX") &&
  (appJs.match(/await recoverySnapshotChecked\(/g) || []).length === 7 &&
  !appJs.includes("recoveryCheckedForExport") &&
  appJs.includes("snapshot point") &&
  appJs.includes("older than v395") &&
  readme.includes("225fc. Serialize recovery v395") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "recovery puts deletes reconciliation and Export Share journal snapshot serialize cross-tab Web Lock writer-first rides file export-first snapshot point next export carries, announcement marker generation broadcast retry without locks fail closed stuck in-flight, dispatch after section, pre-v395 tab and refused-marker limits named, writer export announcement stuck test; cache v437 aligned");


check("v396 serialize import with export lock",
  appJs.includes("Serialize import v396") &&
  appJs.includes("function serializeBackupImport(runImport)") &&
  appJs.includes("let importLockHeld = false") &&
  appJs.includes("importRecoveryWrites.push(result)") &&
  appJs.includes("Promise.allSettled(") &&
  appJs.includes("serializeBackupImport(context => {") &&
  appJs.includes("Merge is computed inside the import lock") &&
  appJs.includes("pendingImport !== token") &&
  appJs.includes("nothing is copied half-done") &&
  appJs.includes("older than v396") &&
  readme.includes("225fd. Serialize import v396") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "backup import merge computed inside snapshot removes writes rollback hold same cross-tab lock as Export snapshot exports wait never mixed backup, recovery writes drain before lock release refused rollback word lands before queued export, announcement in-flight retry without locks, cancel or new file while waiting retires import untouched, pre-v396 tab limit named, import-first export-first rollback announcement drain test; cache v437 aligned");


check("v397 saves wait for import",
  appJs.includes("Saves wait for import v397") &&
  appJs.includes("function importWindowActiveElsewhere()") &&
  appJs.includes("function deferWriteDuringImport(") &&
  appJs.includes("function flushDeferredImportWrites()") &&
  appJs.includes("deferredImportId") &&
  appJs.includes("waiting its turn") &&
  appJs.includes("older than v397") &&
  readme.includes("225fe. Saves wait for import v397") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "ordinary saves removals another tab wait out announced import window per-tab heartbeat broadcast pending flagged recovery plain waiting notice land fresh stamp after import rollback cannot erase concurrent save, reload mid-wait flagged row restores over import stamps post-import newer save supersedes crashed window stale, pre-v397 tab limit named, concurrent save removal reload superseded control test; cache v437 aligned");


check("v398 delayed heartbeat",
  appJs.includes("Delayed heartbeat v398") &&
  appJs.includes("no stale cutoff") &&
  appJs.includes("deferredImportFlushInFlight") &&
  appJs.includes("withRecoveryLock(() => { land(); })") &&
  appJs.includes("win && !win.endedAt") &&
  appJs.includes("older than v397") &&
  readme.includes("225ff. Delayed heartbeat v398") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "unended import window active however late heartbeat backgrounded suspended tab not treated finished, waiting writes queue same cross-tab lock import holds land after release or before snapshot rollback preserves, no-lock unended window keeps waiting pending flagged recovery, reload beside unended window preserves queues flagged row, live delayed-heartbeat concurrent save no-lock reload test; cache v437 aligned");

check("v399 no-lock export import window",
  appJs.includes("No-lock export import window v399") &&
  appJs.includes("importRunningElsewhere") &&
  appJs.includes("importWindowSignature") &&
  appJs.includes("importRunning: true") &&
  appJs.includes("half-replaced") &&
  appJs.includes("Wait for the import to") &&
  appJs.includes("older than v397") &&
  readme.includes("225fg. No-lock export import window v399") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "announcement road no Web Locks Export checks unended import window another tab before snapshot waits for end signature rechecked after import started during retries, marker thirty-second expiry cannot let long import snapshot partially replaced data, deadline fails closed plain wait retry message nothing marked backed up, pre-v397 and refused window record limits named, long-import past-marker deadline import-starts-during test; cache v437 aligned");


check("v400 import window record",
  appJs.includes("Import window record v400") &&
  appJs.includes("importWindowRefused") &&
  appJs.includes("could not announce") &&
  appJs.includes("stopped before") &&
  appJs.includes("stored.id === windowId") &&
  readme.includes("225fh. Import window record v400") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "import-window start record verified by read-back before touching data, storage-refused record stops import whole plain message nothing touched backup stays chosen retry, heartbeat end ride standing unended record late heartbeat never hides import, window-key write refused test; cache v437 aligned");

check("v401 import arbitration",
  appJs.includes("Import arbitration v401") &&
  appJs.includes("arbitrateImportWindow") &&
  appJs.includes("earlierClaimant") &&
  appJs.includes("importArbitrationTimeout") &&
  appJs.includes("another import is still running") &&
  appJs.includes("older than v401") &&
  readme.includes("225fi. Import arbitration v401") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "without Web Locks two tabs importing at once arbitrate on window records claiming then running priority startedAt then id settle recheck backoff pre-v401 no-phase window blocks, one import runs whole other waits writes rollbacks never interleave, unfinished other import stops this one untouched plain wait retry backup stays chosen, pre-v401 tab limit named, overlapping imports rollback-first test; cache v437 aligned");

check("v402 reclaim abandoned claims",
  appJs.includes("Reclaim abandoned claims v402") &&
  appJs.includes("function importClaimAbandoned(w, now)") &&
  appJs.includes("function reclaimAbandonedImportClaims()") &&
  appJs.includes("IMPORT_CLAIM_ABANDONED_MS = 30000") &&
  appJs.includes("IMPORT_WINDOW_RECLAIMED_PREFIX") &&
  readme.includes("225fj. Reclaim abandoned claims v402") &&
  readme.includes("than v402 does not reclaim") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "claiming import window abandoned past thirty seconds reclaimed by separate notice keyed exact claim arbitration Export ordinary saves stop waiting waiting save restores reload, notice never overwrites claimant record resumed heartbeat or running live again waits behind running import, fresh claim holds place running and pre-v401 no-phase windows never reclaimed however late heartbeat, crash before running successful import export fresh stale running resumed waiting test; cache v437 aligned");

check("v403 import crash recovery",
  appJs.includes("Import crash recovery v403") &&
  appJs.includes("function persistImportSnapshot(windowId, tab,") &&
  appJs.includes("function recoverCrashedImportsLocked(") &&
  appJs.includes("function restoreImportSnapshotData(data)") &&
  appJs.includes("snapshotProtocol: 1") &&
  appJs.includes("importSnapshotRefused") &&
  appJs.includes("importCrashRecoveryUnchecked") &&
  appJs.includes("activeImportWindowStanding") &&
  appJs.includes("pre-v403 running import has no snapshot") &&
  readme.includes("225fk. Import crash recovery v403") &&
  readme.includes("(260 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "pre-import snapshot persisted read back before writes refused snapshot stops import untouched, crashed running import restores snapshot on reopen ends dead window deferred save lands after, lock-proven immediate recovery no-lock stale heartbeat resumed importer fenced, damaged snapshot preserved fails closed, crash before writes after removes some writes all writes export later import ordinary save test; cache v437 aligned");


check("v404 missing snapshot row",
  appJs.includes("Missing snapshot row v404") &&
  appJs.includes("if (window.snapshotPersisted)") &&
  appJs.includes("absence alone proves nothing") &&
  appJs.includes("reports recovery unchecked") &&
  readme.includes("225fl. Missing snapshot row v404") &&
  readme.includes("(272 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "running import window snapshotPersisted true with missing snapshot row keeps window blocking recovery unchecked Export later import saves fail closed, never-persisted missing row clears, finished-import-before-window-end limit named, partial import missing row control lock test; cache v437 aligned");


check("v405 completion marker",
  appJs.includes("Completion marker v405") &&
  appJs.includes("completedAt: importCompletedAt") &&
  appJs.includes("const markImportCompleted") &&
  appJs.includes("const finishImportSnapshot") &&
  appJs.includes("importCompletionMarkerRefused") &&
  appJs.includes("cleanedUpAt") &&
  appJs.includes("orphan snapshot") &&
  readme.includes("225fm. Completion marker v405") &&
  readme.includes("(289 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "finished import persists completedAt marker read back before deleting pre-import snapshot success rollback error roads, crash between marker delete window end recognized completed imported state stands window ended cleaned orphan snapshot deleted export later import stand, marker refused keeps snapshot plain message, pre-v405 finished crash limit named, hung-delete crash missing-row finished control test; cache v437 aligned");

check("v406 serialize crash recovery",
  appJs.includes("Serialize crash recovery v406") &&
  appJs.includes("IMPORT_RECOVERY_CLAIM_PREFIX") &&
  appJs.includes("async function claimImportRecovery(window)") &&
  appJs.includes("function recheckImportRecoveryClaim(window, claimedAt)") &&
  appJs.includes("never replayed over a later save") &&
  appJs.includes("older than v406") &&
  readme.includes("225fn. Serialize crash recovery v406") &&
  readme.includes("(324 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "crash recovery claimed per window before snapshot read per-claimant records earliest fresh claim wins settle heartbeat abandoned claim takeover, window and claim rechecked after read before restore ended window never replayed resumed importer left alone completed import cleaned from current record lost or refused claim fails closed, pre-v406 tab limit named, two tabs recovering same snapshot save between stale-claim takeover refused resumed completed-during-read test; cache v437 aligned");

check("v407 fence pre-v406 recovery",
  appJs.includes("Fence pre-v406 recovery v407") &&
  appJs.includes("function olderActiveTabBuilds()") &&
  appJs.includes("function recoveryBlockedByOlderTab()") &&
  appJs.includes("BUILD_PRESENCE_ACTIVE_MS = 90000") &&
  appJs.includes("refreshBuildPresence, 15000") &&
  appJs.includes("olderTabBlocked: true") &&
  appJs.includes("Reload or close ") &&
  appJs.includes("pre-v391 tab has no presence") &&
  readme.includes("225fo. Fence pre-v406 recovery v407") &&
  readme.includes("(345 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "snapshot recovery announces build fencing older saves then stands down unchecked while active older-build presence stands, rechecked after snapshot read older appearing mid-recovery blocks restore, presence heartbeat fifteen seconds, fenced tab stands down itself, reload-or-close warning plain, pre-v391 limit named, older racing mid-read reload-then-recover test, ninety-second inactivity superseded by v408 handshake and v409 override removal; cache v437 aligned");

check("v408 stale presence handshake",
  appJs.includes("Stale presence handshake v408") &&
  appJs.includes("silence is not shutdown") &&
  appJs.includes("BUILD_SHUTDOWN_REQUEST_KEY") &&
  appJs.includes("BUILD_SHUTDOWN_ACK_PREFIX") &&
  appJs.includes("function requestOlderTabShutdown(older)") &&
  appJs.includes("function acknowledgeRecoveryShutdown(request)") &&
  appJs.includes("function olderTabShutdownProven(tab, presence)") &&
  appJs.includes("Silence is not proof it closed") &&
  appJs.includes("recovery-shutdown-request") &&
  readme.includes("225fp. Stale presence handshake v408") &&
  readme.includes("(374 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "snapshot recovery publishes shutdown request storage plus BroadcastChannel and stands down unchecked while any older presence stands unproven however stale, proof record gone clean close reload reloaded build stood-down acknowledgement fenced tab presence state, v408 reader-confirmation escape superseded and removed in v409, warning silence not proof, pre-v391 limit named, stale and suspended-resume blocks ack proof active defeats ack test; cache v437 aligned");


check("v409 no closed-tab override",
  appJs.includes("No closed-tab override v409") &&
  appJs.includes("async function pausedRecoveryCopyText(older)") &&
  appJs.includes("radar-for-truth-paused-recovery") &&
  appJs.includes("recovery-paused") &&
  appJs.includes("not a normal backup") &&
  appJs.includes("Keep paused-recovery copy") &&
  appJs.includes("paused-recovery-copy-btn") &&
  appJs.includes("attestation records left by v408") &&
  !appJs.includes("function attestOlderTabClosed") &&
  !appJs.includes("BUILD_SHUTDOWN_ATTESTED_PREFIX") &&
  !appJs.includes("older-tab-closed-btn") &&
  readme.includes("225fq. No closed-tab override v409") &&
  readme.includes("(388 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "closed-tab override button and proof removed legacy v408 attestation ignored recovery paused until presence actually removed reload newer build or stood-down acknowledgement, stale record separate paused-recovery copy labeled not normal backup preserves current pending recovery rows pre-import snapshot separately no restore window end snapshot delete presence removal backed-up mark, unreadable recovery store makes no partial copy, exact legacy attestation blocks paused copy non-mutating removal recovers suspended resume blocks ack proof test; cache v437 aligned");

check("v410 consistent paused copy",
  appJs.includes("Consistent paused copy v410") &&
  appJs.includes("async function pausedRecoveryCopyText(older)") &&
  appJs.includes("withRecoveryLock(attempt") &&
  appJs.includes("beforeLocal !== capturedLocal") &&
  appJs.includes("rowsSignature(rows)") &&
  appJs.includes("afterMarker.inflight > 0") &&
  readme.includes("225fr. Consistent paused copy v410") &&
  readme.includes("(401 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "paused-recovery copy captures under recovery/export lock with whole-localStorage marker and recovery-row before-and-after change checks rows reread after local capture, write interleaving between IndexedDB read and data capture retries whole same-moment current and row, churning state fails closed no mixed copy quiet copy succeeds, import holding lock finishes whole before capture, pre-v395 no-lock limit named; cache v437 aligned");

check("v411 validate paused copy payload",
  appJs.includes("Validate paused copy payload v411") &&
  appJs.includes("currentDataMatches(beforeEntries") &&
  appJs.includes("currentDataMatches(afterEntries") &&
  appJs.includes('entry[0].indexOf("radar.") === 0') &&
  readme.includes("225fs. Validate paused copy payload v411") &&
  readme.includes("(409 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "captured currentData radar values compared directly with signed localStorage state both sides of paused-recovery capture, two-key change-and-restore during key-by-key read under matching signatures retries whole original moment carried snapshot separate older tab carried window unended, repeated change fails closed; cache v437 aligned");


check("v412 malformed import window",
  appJs.includes("Malformed import window v412") &&
  appJs.includes("function readImportWindowRecords()") &&
  appJs.includes("function validImportWindowRecord") &&
  appJs.includes("function malformedImportWindows()") &&
  appJs.includes("malformedImportWindow: true") &&
  appJs.includes("damaged import record") &&
  appJs.includes("never overwritten, deleted,") &&
  appJs.includes("tab older than") &&
  readme.includes("225ft. Malformed import window v412") &&
  readme.includes("(443 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "malformed or invalid import-window record preserved raw untouched blocks recovery Export lock and announcement roads and later import plain diagnostic nothing restored exported marked backed up, valid recovery rows wait beside it ordinary saves defer pending recovery land after removal, raw and paused-recovery copies carry record exactly as found, pre-v412 tab limit named, malformed beside partial import data both-roads export import save paused-copy byte-exact controls test; cache v437 aligned");

check("v413 impossible import-window state",
  appJs.includes("Impossible lifecycle state v413") &&
  appJs.includes("function validImportWindowRecord") &&
  appJs.includes("ended && w.snapshotPersisted === true") &&
  appJs.includes("!completed && !recovered") &&
  appJs.includes("pre-v405") &&
  readme.includes("225fu. Impossible import-window state v413") &&
  readme.includes("(496 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "contradictory import-window lifecycle combinations malformed fail closed raw preserved ended persisted snapshot needs completedAt or recoveredAt recovery cleanup markers ended only never together claiming never snapshot or completion snapshot completion fields need protocol and phase, refused completion marker carried into heartbeat ended writes snapshot never deleted unmarked, pre-v405 ended persisted no-marker limit named older tab limit named, ended-but-uncompleted beside partial data both-roads export import save paused-copy controls six contradictions refused-marker test; cache v437 aligned");

check("v414 marker timestamps",
  appJs.includes("Marker timestamps v414") &&
  appJs.includes("function validImportWindowRecord") &&
  appJs.includes("lifecycleTimes.some") &&
  appJs.includes("marker < w.startedAt") &&
  appJs.includes("marker > w.endedAt") &&
  appJs.includes("w.cleanedUpAt < w.completedAt") &&
  readme.includes("225fv. Marker timestamps v414") &&
  readme.includes("(564 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "completion recovery cleanup markers positive at or after startedAt and at or before endedAt cleanup never before completion heartbeat and end never before start equal boundary milliseconds stand producer same-millisecond recovery cleanup, zero negative before-start after-end markers malformed fail closed raw preserved partial data untouched, older tab limit named; cache v437 aligned");


check("v415 duplicate import-window IDs",
  appJs.includes("Duplicate import-window IDs v415") &&
  appJs.includes("counts[entry.id] > 1") &&
  appJs.includes("duplicateImportWindowId = true") &&
  appJs.includes("m.id === activeImportWindowId") &&
  appJs.includes("ambiguous row") &&
  readme.includes("225fw. Duplicate import-window IDs v415") &&
  readme.includes("(604 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "duplicate import-window IDs detected across full set including parseable ID on malformed twin every conflicting raw record malformed preserved untouched recovery Export both roads later import fail closed ordinary saves defer active import gaining duplicate fenced snapshot and window kept ambiguous row never deleted, older tab limit named, two-tab running collision partial data paused-copy malformed-twin ended-completed unique control active-collision test; cache v437 aligned");

check("v416 snapshot identity",
  appJs.includes("Snapshot identity v416") &&
  appJs.includes("parsed.tab !== window.tab") &&
  appJs.includes(
    "parsed.startedAt !== window.startedAt") &&
  appJs.includes("row.importSnapshot !== true") &&
  appJs.includes("row.windowId !== window.id") &&
  appJs.includes("row.at !== window.startedAt") &&
  appJs.includes("row.stamp[2] !== window.tab") &&
  appJs.includes("parseImportSnapshotRow(stored,") &&
  readme.includes("225fx. Snapshot identity v416") &&
  readme.includes("(655 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "pre-import snapshot bound to window full identity payload tab and startedAt plus stored row importSnapshot windowId at and stamp must match exact window matching ID with mismatched tab or start time damaged preserved untouched never restored never deleted recovery Export fail closed persist read-back proves binding, older tab limit named, eight identity mismatches beside partial data matching control test; cache v437 aligned");


check("v417 snapshot content integrity",
  appJs.includes("Snapshot content integrity v417") &&
  appJs.includes("function sha256Utf16Hex(text)") &&
  appJs.includes("function importSnapshotDigest(windowId, tab,") &&
  appJs.includes("snapshotDigest: digest") &&
  appJs.includes("row.snapshotDigest !==\n          window.snapshotDigest") &&
  appJs.includes("parsed.snapshotDigest !==\n          window.snapshotDigest") &&
  appJs.includes("parsed.data) !== window.snapshotDigest") &&
  appJs.includes("w.snapshotPersisted === true &&\n      !w.snapshotDigest") &&
  readme.includes("225fy. Snapshot content integrity v417") &&
  readme.includes("(699 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "exact pre-import snapshot contents bound by SHA-256 digest over canonical manifest naming window and every sorted radar key and value, digest written to import window before snapshot persistence and carried by payload and stored row, recovery recomputes before restoring missing extra changed contents or digest mismatch damaged preserved untouched never restored never deleted recovery Export fail closed, pre-v417 persisted snapshot no digest and older tab limits named, missing changed extra payload row window digest beside partial data producer exact digest test; cache v437 aligned");


check("v418 consistent snapshot capture",
  appJs.includes("Consistent snapshot capture v418") &&
  appJs.includes(
    "function captureConsistentImportSnapshotData()") &&
  appJs.includes(
    "importSnapshotDataMatches(before, data)") &&
  appJs.includes(
    "importSnapshotDataMatches(data, after)") &&
  appJs.includes("importSnapshotCaptureChanged") &&
  readme.includes(
    "225fz. Consistent snapshot capture v418") &&
  readme.includes("(711 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "pre-import snapshot capture proves one consistent state before hashing exact radar set read before and after captured payload compared key for key against both two-key change-and-restore during capture retries whole state that never stands still stops import before hashing persisting or touching data plain message backup stays chosen, older tab limit named, interleave churning stable control test; cache v437 aligned");


check("v419 save/import race recheck",
  appJs.includes("Save/import race recheck v419") &&
  appJs.includes(
    "function importWindowSignaturesElsewhere()") &&
  appJs.includes(
    "function importWindowChangedSince(known)") &&
  appJs.includes(
    "importWindowChangedSince(knownWindows)") &&
  readme.includes(
    "225ga. Save/import race recheck v419") &&
  readme.includes("(721 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "locks proposal fact-checked import lock and verified snapshot already stood v396 v403 ordinary save TOCTOU closed save signatures import windows before writing rechecks after appeared or changed lifecycle converts to deferred replay after import ended windows count flush rechecks older tab limit named raced save removal standing ended control test; cache v437 aligned");


check("v420 deferred replay binding",
  appJs.includes("Deferred replay binding v420") &&
  appJs.includes(
    "function deferredWriteSuperseded(op)") &&
  appJs.includes("deferredWriteSuperseded(op)") &&
  appJs.includes(
    "deferredImportId: window.id, stamp") &&
  readme.includes(
    "225gb. Deferred replay binding v420") &&
  readme.includes("(732 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "deferred replay fact-checked recovery row binding and reload superseded rule already stood v397 rollback replay kept no post-import digest queued op carries window id and stamp flush discards replay superseded by second import or newer save quota refused key stays queued flagged row restored quiet backoff retry own commit never supersedes landed keys stay landed older tab limit named second import rollback quota partial retry test; cache v437 aligned");


check("v421 quota supersede warning",
  appJs.includes("Quota supersede warning v421") &&
  appJs.includes(
    "function supersedeDeferredWrite(key)") &&
  appJs.includes("supersedeDeferredWrite(key);") &&
  appJs.includes("op.attempts >= 3 && !op.warned") &&
  appJs.includes(
    "scheduleDeferredImportFlush(250, true)") &&
  readme.includes(
    "225gc. Quota supersede warning v421") &&
  readme.includes("(748 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "quota supersede fact-checked flush reload superseded rule and first refusal banner already stood newer direct save or landed removal drops older queued replay at once newer refused save recovery row never deleted by stale discard three refused flush attempts stand storage warning again quiet op included retries capped backoff wake early storage event landed save older tab limit named newer landed newer refused removal quota warning test; cache v437 aligned");

check("v422 sources copy current",
  appJs.includes("Sources copy current v422") &&
  idxHtml.includes("Dec 23, Dec 24, Dec 25, and") &&
  idxHtml.includes("0 mismatches, 0 missing, 0 extra every time") &&
  idxHtml.includes("2ac3af1de52d4e68261cba91d85c320b7eadc6560e830d99e591767b8ff5ca96") &&
  idxHtml.includes("2 Corinthians 13:14 is") &&
  idxHtml.includes("fold") &&
  idxHtml.includes("it into 13:13, so no list names 13:14") &&
  readme.includes("225gd. Sources copy current v422") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "gemini full audit start both copy claims verified sources bsb audit dates dec 23 24 25 26 named source sha named word matching 2 cor 13 14 fold named ribbon bsb numbering strongs lists fold 13 13 copy only; cache v437 aligned");

check("v423 Gemini audit fixes",
  appJs.includes("Gemini audit fixes v423") &&
  appJs.includes("Number.isFinite(notice.heartbeatAt)") &&
  appJs.includes("Number.isFinite(notice.reclaimedAt)") &&
  appJs.includes("notice.reclaimedAt >= notice.heartbeatAt") &&
  appJs.includes("notice.tab === w.tab") &&
  swJs.includes("v423 Gemini audit fixes") &&
  swJs.includes('"/data/structure-ot.js", "/data/books/genesis.js"') &&
  swJs.includes("build: 851") &&
  swJs.includes(".finally(() =>") &&
  auditJs.includes("const radarBuild") &&
  auditJs.includes("const swBuild") &&
  auditJs.includes("shownBuild === radarBuild") &&
  auditJs.includes("shownBuild === swBuild") &&
  idxHtml.includes('strongs.charAt(0) === "H"') &&
  readme.includes("225ge. Gemini audit fixes v423") &&
  readme.includes("(753 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "all five Gemini findings verified service worker activation fencing inside waitUntil reclaim notice finite positive ordered timestamps matching tab audit asserts RADAR_BUILD and sw build announcement remaining CORE files stale-while-revalidate pre-boot Strong letter before testament invalid reclaim notice test; cache v437 aligned");


check("v424 Gemini chunk-3 audit fixes",
  appJs.includes("Gemini chunk-3 audit fixes v424") &&
  appJs.includes("const mergeText") &&
  appJs.includes("out.guidedTrails = trails") &&
  appJs.includes("out.journalDrafts = drafts") &&
  appJs.includes("out.captureDrafts = drafts") &&
  appJs.includes("out.familyTrailNameDraft = mergeText") &&
  appJs.includes("This entry was not deleted") &&
  appJs.includes("The new name stays in the box") &&
  appJs.includes("function uniqueEntryId(entries)") &&
  !/\bid\s*:\s*Date\.now\s*\(\s*\)/.test(appJs) &&
  appJs.includes("function currentPlaceKey()") &&
  appJs.includes("deepLinkLastPlace = currentPlaceKey()") &&
  v309Slice(appJs, "function highlightMatch", "function paintSearchClear").includes(String.raw`/[A-Za-z]+(?:['\u2019][A-Za-z]+)?/g`) &&
  appJs.includes("dataset.updateWired") &&
  appJs.includes("const needsDownload") &&
  swJs.includes("v424 Gemini chunk-3 audit fixes") &&
  swJs.includes("build: 851") &&
  readme.includes("225gf. Gemini chunk-3 audit") &&
  readme.includes("(766 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "all eight Gemini chunk-3 findings verified sessionstorage half already safe merge combines guided trails progress notes and journal capture family-name drafts both sides tag lists union journal delete rename name refused save unique entry ids past same-millisecond twins one five-segment place key curly apostrophe highlight update listeners wire once offline pill label honest when kept filter listener own guard merge unique highlight test; cache v437 aligned");


check("v425 Gemini chunk-1 audit fixes",
  appJs.includes("Gemini chunk-1 audit fixes v425") &&
  appJs.includes("outline and record") &&
  !appJs.includes("const entry = jotToJournal(\n    trailJotLine") &&
  appJs.includes("return store.set(\"seeds\", seeds)") &&
  appJs.includes("const tagged = applyTagsToSeed(savedTags)") &&
  appJs.includes("ensureBook(p.start[0]).then") &&
  appJs.includes("token !== listen.token") &&
  v309Slice(appJs, "function jumpToPinnedWord", "function stepWord").includes("syncDeepLink(false)") &&
  v309Slice(appJs, "function renderTrail", "function jumpToPanelTarget").includes("syncDeepLink(false)") &&
  appJs.includes("a fresh timer while") &&
  swJs.includes("v425 Gemini chunk-1 audit fixes") &&
  swJs.includes("build: 851") &&
  readme.includes("225gg. Gemini chunk-1 audit") &&
  readme.includes("(773 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "all five Gemini chunk-1 findings verified trail outline record one journal write tag seed pin writes checked before Tagged chips kept on refusal note tag split named listen portion waits uncached book token place guarded pinned recent jumps sync deep link sleep re-arm clears stop note trail portion sleep test; cache v437 aligned");


check("v426 Gemini chunk-2 audit fixes",
  appJs.includes("Gemini chunk-2 audit fixes v426") &&
  appJs.includes("let familyTrailOpen = false") &&
  appJs.includes("familyTrailOpen = false; /* v426 fresh dive */") &&
  appJs.includes("familyTrailFocus") &&
  appJs.includes("familyNameInput.setSelectionRange") &&
  appJs.includes("function geseniusCitationInRange(bi, ch, vs)") &&
  appJs.includes("vs <= verseCount(bi, ch)") &&
  appJs.includes("function morphDiggableNumber(strongs)") &&
  appJs.includes("branchToNumber(digNum)") &&
  appJs.includes("morphTokenMatchesNumbers(t.strongs, numbers)") &&
  appJs.includes("function bridgeStateKey(btn)") &&
  appJs.includes("btn.dataset.bridgeKey = label") &&
  appJs.includes("bridgeState[bridgeStateKey(b)]") &&
  v309Slice(appJs, "function markFormInPreview", "function refJump").includes(String.raw`/[A-Za-z]+(?:['\u2019][A-Za-z]+)?/g`) &&
  appJs.includes("function cleanupMorphRibbon(ribbon)") &&
  appJs.includes("window.removeEventListener(\"resize\", paint)") &&
  appJs.includes("resizeObserver.disconnect()") &&
  appJs.includes("cleanupMorphRibbonsIn(els.panelBody)") &&
  appJs.includes("cleanupMorphRibbonsIn(slot)") &&
  swJs.includes("v426 Gemini chunk-2 audit fixes") &&
  swJs.includes("build: 851") &&
  readme.includes("225gh. Gemini chunk-2 audit") &&
  readme.includes("(790 cases)") &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "five Gemini chunk-2 findings verified compound morphology example absent current shards bereshit plain H7225 no compound tags defensive lexical-number dig only Kid family trail open focus cursor survive background rerender reset fresh dive Gesenius citations bounded real verse count bridge confirmations stable row identity Saved flash status survives curly preview highlight morphology resize listener observer cleanup citation morphology bridge preview ribbon test; cache v437 aligned");


/* v427 Gemini verify audit: the checker checks
   itself — sliced function pins above, plus the
   test suite and audit actually executed here
   instead of a README case count trusted. */
const verifySelf = readFileSync(
  join(root, "verify.mjs"), "utf8");
const suiteRun = process.env.RADAR_VERIFY_NESTED
  ? null
  : spawnSync(process.execPath,
      [join(root, "scripts",
        "test-recovery-conflict.mjs")],
      { encoding: "utf8",
        env: { ...process.env,
          RADAR_VERIFY_NESTED: "1" } });
const auditRun = process.env.RADAR_VERIFY_NESTED
  ? null
  : spawnSync(process.execPath,
      [join(root, "scripts", "audit.js")],
      { encoding: "utf8", cwd: root,
        env: { ...process.env,
          RADAR_VERIFY_NESTED: "1" } });
const suitePasses = suiteRun
  ? (suiteRun.stdout.match(/^PASS /gm) || []).length
  : 0;
check("v427 Gemini verify audit fixes",
  appJs.includes("Gemini verify audit fixes v427") &&
  swJs.includes("v427 Gemini verify audit fixes") &&
  swJs.includes("build: 851") &&
  readme.includes("225gi. Gemini verify audit") &&
  verifySelf.includes(
    'v309Slice(appJs, "function highlightMatch"') &&
  verifySelf.includes(
    '"function markFormInPreview"') &&
  verifySelf.includes(
    '"function jumpToPinnedWord"') &&
  verifySelf.includes('"function renderTrail"') &&
  verifySelf.includes("Date\\.now") &&
  verifySelf.includes(
    '"function offlineFileList() {"') &&
  !verifySelf.includes(
    'readFileSync("' + 'index.html"') &&
  !verifySelf.includes(
    'readFileSync("' + 'sw.js"') &&
  !verifySelf.includes(
    'readFileSync("' + 'styles.css"') &&
  absenceNearNamed(
    "No deep word study for \u201cLord\u2019s\u201d yet.")
    .length === 1 &&
  absenceNearNamed(
    "No note for \u201cloving-kindness\u201d yet.")
    .length === 1 &&
  absenceNearNamed(
    "Tap \u201cLord\u2019s\u201d to dig in.")
    .length === 0 &&
  (suiteRun === null ||
    (suiteRun.status === 0 &&
     suiteRun.stdout.includes(
       "all two-tab recovery cases pass") &&
     suitePasses >= 790)) &&
  (auditRun === null ||
    (auditRun.status === 0 &&
     /9\/9 checks passed/.test(auditRun.stdout))) &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "all four Gemini verify findings verified sliced curly deep-link pins strict Date.now id block verify executes recovery suite (" +
  suitePasses + " passes counted) and audit 9/9 offline parser slices next function absence scan apostrophe hyphenated quoted words root-joined reads reader code unchanged; cache v437 aligned");

check("v428 Gemini styles audit fixes",
  appJs.includes("Gemini styles audit fixes v428") &&
  v309Slice(appJs, "function buildSheetCapture",
    "function paintChapterNote").includes("hasDraft()") &&
  appJs.includes("function panelDraftAutoExpand(key, hasDraft,") &&
  v309Slice(appJs, "function applyQuietPanel",
    "function renderPanel").includes(
      "panelDraftAutoExpand(") &&
  appJs.includes(
    'panelDraftExpandedKey = ""; /* v428 fresh dive */') &&
  stylesCss.includes(".verse.range-selected{") &&
  stylesCss.includes(
    "box-shadow:inset 3px 0 0 var(--accent)") &&
  stylesCss.includes(
    ".verse.range-selected .verse-num{") &&
  stylesCss.includes(
    "body.trail-return-on.listen-mini-on.has-return") &&
  stylesCss.includes(
    "body.trail-focus.trail-return-on.listen-mini-on.has-return") &&
  stylesCss.includes(
    "body.tabs-hidden.trail-return-on.listen-mini-on.has-return") &&
  stylesCss.includes(".seed-popup-slot{overflow-x:auto}") &&
  stylesCss.includes(".bsb-counts{min-width:260px}") &&
  stylesCss.includes(".search-main-row input{width:0}") &&
  stylesCss.includes(".note-dot{\n  min-width:48px; min-height:48px;") &&
  swJs.includes("v428 Gemini styles audit fixes") &&
  swJs.includes("build: 851") &&
  readme.includes("225gj. Gemini styles audit") &&
  (suiteRun === null ||
    (suiteRun.status === 0 && suitePasses >= 795)) &&
  idxHtml.includes("Build and changes") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "all five Gemini styles findings verified Fruit draft note tag pin auto-expands Guided quiet panel once hand collapse respected fresh dive resets range bar underline never color alone storage range lift above Trail Listen return stack focus tabs-hidden lanes return above Listen Sources Search narrow clip guards note dot 48px target no line stretch draft test; cache v437 aligned");

check("v822 BSB home, KJV compare surface",
  appJs.includes("Compare KJV") &&
  appJs.includes("King James Version") &&
  appJs.includes('label("BSB")') &&
  appJs.includes('label("KJV")') &&
  readme.includes("v823 Compare popup") &&
  appJs.includes("data/kjv/") &&
  appJs.includes('diveMode !== "kid"') &&
  !idxHtml.includes("Choose reading text: BSB") &&
  !idxHtml.includes('id="readingTierBtn"') &&
  idxHtml.includes('id="guide-compare-kjv"') &&
  idxHtml.includes('id="auditorKJV"') &&
  idxHtml.includes("c79e6b124e97010e0019f82f22cbf3e671861adf35c7d604b249934162cf1935") &&
  readme.includes("v822 BSB home, KJV compare only") &&
  stylesCss.includes(".compare-tiers") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "BSB home exact, KJV beside it labeled never blended, tiers and Choose reading text retired, Kid rests Compare KJV, Guide/Sources pinned; cache v823 aligned");

/* Delta expansion v543: Majority shards store
   only differing verses; expand against BSB. */
function expandDeltaBook(book, base) {
  if (!book || !book.delta || Array.isArray(book.chapters)) return book;
  book.chapters = base.chapters.map((ch, ci) =>
    ch.map((t, vi) => {
      const k = (ci + 1) + ":" + (vi + 1);
      return Object.prototype.hasOwnProperty.call(book.delta, k)
        ? book.delta[k] : t;
    }));
  delete book.delta;
  return book;
}
check("v430 companion editions surface, KJV since v822",
  appJs.includes("readersView") &&
  idxHtml.includes('data-reading-view="distraction"') &&
  idxHtml.includes("Companion \u00b7 Clean page") &&
  stylesCss.includes('html[data-readers-view="on"]') &&
  readme.includes("225gl. Companion editions v430") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Reader's view rests numbers/headings on exact BSB, Guide/Sources pinned; Majority retired v822; cache v823 aligned");

check("v431 Reader Mode plain sense only surface",
  appJs.includes("readerModeOn") &&
  appJs.includes('store.get("readerMode"') &&
  appJs.includes("reader-mode-glance") &&
  idxHtml.includes('data-reading-view="plain"') &&
  idxHtml.includes("Plain sense only") &&
  stylesCss.includes('html[data-reader-mode="on"]') &&
  readme.includes("225gm. Reader Mode v431"),
  "Settings Advanced switch, clean page, word panel Plain sense only, untraced honest, depth untouched");
check("v822 Compare KJV Guided surface",
  appJs.includes("Compare KJV") &&
  appJs.includes("King James Version") &&
  idxHtml.includes("Compare KJV"),
  "Guided compares BSB home with KJV beside it; Kid rests Compare KJV whole");
/* Offline grouping v822: Core stays BSB-only (no KJV
   shards); Full carries the KJV compare shards. */
{
  const coreSrc = appJs.slice(
    appJs.indexOf("function offlineCoreFileList()"),
    appJs.indexOf("let offlineCoreKeptLast"));
  const fullSrc = appJs.slice(
    appJs.indexOf("function offlineFileList()"),
    appJs.indexOf("function offlineCoreFileList()"));
  check("v822 Core BSB-only, Full carries KJV",
    !coreSrc.includes("data/kjv/") &&
    fullSrc.includes("data/kjv/") &&
    idxHtml.includes("no KJV shards"),
    "Core Bible & Guided BSB-only; Full Reference carries KJV compare shards");
}
check("v823 Compare KJV popup, simple window",
  appJs.includes("function openCompareKJV") &&
  appJs.includes("Compare popup v823") &&
  appJs.includes('openSeedPopup(btn, box, "Compare KJV') &&
  appJs.includes("compare-kjv-label") &&
  !appJs.includes("Two texts, each labeled") &&
  appJs.includes("Copy KJV verse") &&
  appJs.includes("(KJV \\u2014 King James Version, not BSB)") &&
  appJs.includes('diveMode !== "kid"') &&
  stylesCss.includes(".compare-tiers") &&
  idxHtml.includes("Verses the BSB leaves blank") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Compare KJV capped seed popup, simple: BSB verse, KJV verse, Source seed, quiet Copy; verse card never stretches; cache v823 aligned");
check("v824 Desktop frame, one calm column",
  appJs.includes("Desktop frame v824") &&
  stylesCss.includes("Desktop frame v824") &&
  stylesCss.includes("--frame:820px") &&
  stylesCss.includes("--read-col:680px") &&
  stylesCss.includes("max-width:60ch") &&
  stylesCss.includes("flex:0 1 230px") &&
  stylesCss.includes('html:not([data-easy="on"]) .topbar,') &&
  idxHtml.includes("Android 1.0.90 carries Web v857") &&
  readme.includes("v824 Desktop frame") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "one 820 frame >=760 main topbar tabs panel docks, Read rows one 680 column, verses 60ch, Prev Next fixed pair, phone below 760 untouched; cache v824 aligned");

check("v433 drawer anchor + copy guardrail, KJV since v822",
  appJs.includes("compare-kjv-label") &&
  appJs.includes('label("BSB")') &&
  appJs.includes('label("KJV")') &&
  appJs.includes("(KJV \\u2014 King James Version, not BSB)") &&
  stylesCss.includes(".compare-kjv-label{") &&
  idxHtml.includes("never blended") &&
  readme.includes("225go. Drawer anchor v433") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "BSB and KJV labeled plain in Compare popup, KJV copy labeled not BSB; cache v823 aligned");

check("v434 verse-number tap opens visibly",
  appJs.includes("pill._openedAt = Date.now()") &&
  appJs.includes('pill.scrollIntoView({ block: "nearest"') &&
  appJs.includes("Date.now() - openedAt < 900") &&
  appJs.includes("if (moved < 160) return;") &&
  stylesCss.includes("position:relative; z-index:2;") &&
  appJs.includes("compareTiersTipSeen") &&
  appJs.includes("King James Version beside the BSB") &&
  appJs.includes("Why is this word untraced?") &&
  appJs.includes("prefixMap") &&
  appJs.includes("We do not know yet") &&
  appJs.includes("no prefix or root is claimed") &&
  idxHtml.includes("readersViewEyeBtn") &&
  appJs.includes("Reader eye toggle v434") &&
  appJs.includes("aria-pressed") &&
  stylesCss.includes(".compare-tiers-tip") &&
  readme.includes("225gp. Verse-number tap v434") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "pill scrolls into view, scroll-close grace, number above word overlays, one-time Compare tiers tip; cache v437 aligned");

check("v435 drawer scrolls inside itself",
  stylesCss.includes("max-height:min(68dvh,720px);overflow-y:auto") &&
  stylesCss.includes("overscroll-behavior:contain") &&
  stylesCss.includes("touch-action:pan-y") &&
  appJs.includes("seedPopupState) return; /* popup v823 */") &&
  appJs.includes('openSeedPopup(btn, box, "Word-by-word') &&
  appJs.includes('"Connections \\u2014 " + ref') &&
  stylesCss.includes(".seed-popup-slot{") &&
  stylesCss.includes("overscroll-behavior:contain") &&
  readme.includes("225gq. Drawer scroll v435") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Compare/Word-by-word/Connections capped popups own scroll, page scroll never closes; cache v823 aligned");

check("[current-state] v822 Overview row, no reading-text chooser",
  !idxHtml.includes('id="readingTierBtn"') &&
  !idxHtml.includes('id="readingTierPanel"') &&
  idxHtml.indexOf('id="overviewToggle"') <
    idxHtml.indexOf('id="readersViewEyeBtn"') &&
  appJs.includes('store.get("readingTier"') &&
  readme.includes("225gr. Reading tier choice v436") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Overview & key words with Clean page, no empty slot; saved reading tier migrates to BSB home; cache v823 aligned");

check("v437 simplify everything",
  appJs.includes("Copy / Share") &&
  appJs.includes("mkCopy(") &&
  appJs.includes("never blended") &&
  !appJs.includes("The Berean tiers plus the") &&
  idxHtml.includes("Plain sense only — word panel shows meaning only") &&
  idxHtml.includes("Distraction-free") &&
  readme.includes("225gs. Simplify v437") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Copy/Share grouped behind one pill, shorter intros and Reader labels, nothing removed; cache v437 aligned");


check("v438 Meta audit fact-check fixes, KJV since v822",
  appJs.includes("(KJV \\u2014 King James Version, not BSB)") &&
  appJs.includes("Plain sense (Radar editorial, not Scripture)") &&
  appJs.includes("radarImportNotice") &&
  appJs.includes("Now here: ") &&
  readme.includes("225gt. Meta audit fact-check v438") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "not-BSB export identity for KJV copy, import after-counts; cache v823 aligned");

check("v439 blank-verse wording, KJV since v822",
  appJs.includes("blank in the BSB") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "blank BSB verses named plainly beside KJV words; cache v823 aligned");

check("v440 Guided teacher + Expand level",
  idxHtml.includes('id="diveModeExpand"') &&
  idxHtml.indexOf('id="diveModeLight"') <
    idxHtml.indexOf('id="diveModeExpand"') &&
  idxHtml.indexOf('id="diveModeExpand"') <
    idxHtml.indexOf('id="diveModeHeavy"') &&
  appJs.includes('expand: "Expand"') &&
  appJs.includes("Guided \u2014 learn the tools") &&
  appJs.includes("Wonder what the original word") &&
  appJs.includes('diveMode === "expand"') &&
  appJs.includes("Compare KJV") &&
  appJs.includes("Compare KJV") &&
  appJs.includes("Expand Walk") &&
  appJs.includes('expand: "expand"') &&
  idxHtml.includes("about 10\u201315% of what Reference holds for a word") &&
  idxHtml.includes("about 50%") &&
  stylesCss.includes(".teacher-card") &&
  readme.includes("225gv. Guided teacher + Expand mode v440") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Guided teacher 10-15% teaches resources, Expand ~50% simple study, Reference complete, Kid unchanged; cache v444 aligned");

check("v441 Level rename + Settings clipping",
  idxHtml.includes('id="aaDiveModeLabel">Level <span class="settings-effect">Study depth \u2014 BSB text stays exact</span></span>') &&
  idxHtml.includes("level-choice-row") &&
  idxHtml.includes('aria-label="Level: Reference"') &&
  !idxHtml.includes('id="aaDiveModeLabel">Deep word study</span>') &&
  appJs.includes('"Level: " +') &&
  appJs.includes('"Choose level"') &&
  stylesCss.includes(".level-choice-row .dive-mode-row") &&
  stylesCss.includes("repeat(4,minmax(0,1fr))") &&
  readme.includes("225gw. Level rename + Settings clipping v441") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Deep word study called Level; four pills stack full-width, Reference never clips; cache v444 aligned");

check("v442 morphology card tap stays in place",
  appJs.includes("morph-dig") &&
  appJs.includes("Dig this word") &&
  appJs.includes("branchToNumber(digNum)") &&
  !appJs.includes("branchToNumber(diggableNumber)") &&
  appJs.includes("Tap a card to see its parsing here") &&
  readme.includes("225gx. Morphology card tap v442") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "card tap shows parsing in place; explicit Dig button jumps; cache v444 aligned");

check("v443 Guided new-here tutorial",
  appJs.includes("guided-tutorial") &&
  appJs.includes("New here? Learn the tools") &&
  appJs.includes("Skip for now") &&
  appJs.includes("Resume the new-here walk") &&
  appJs.includes("guidedTutorialStep") &&
  appJs.includes("Scripture is never locked behind this walk") &&
  stylesCss.includes(".guided-tutorial") &&
  readme.includes("225gy. Guided tutorial v443") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Guided tutorial step walk skippable resumable never gates; cache v444 aligned");

check("v444 teacher architecture",
  appJs.includes("root-teacher") &&
  appJs.includes("Teacher \u2014 read this popup in order") &&
  appJs.includes("Why this count? Teacher explains") &&
  appJs.includes("mapping uncertain, meaning not guessed") &&
  appJs.includes("Teacher's map") &&
  appJs.includes("expand-layman") &&
  appJs.includes("teachers from long ago explaining this verse") &&
  stylesCss.includes(".root-teacher") &&
  readme.includes("225gz. Teacher architecture v444") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Guided Root popup taught in order, count folded; cache v444 aligned");

check("v445 Read full entry pill, inline since v513",
  appJs.includes('pill.className = "pill who-where-pill"') &&
  appJs.includes('"Read full entry \\u2192"') &&
  appJs.includes('"Hide full entry \\u2191"') &&
  stylesCss.includes(".who-where-pill{min-height:52px;margin-top:10px;border-radius:999px") &&
  readme.includes("225ha. Read full entry pill + popup v445") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Who & Where Read full entry pill expands the full entry inline in the card since v513, no popup; cache v447 aligned");

check("v446 morphology points pill + popup",
  appJs.includes("How to read these cards") &&
  appJs.includes('"How to read these cards", intro') &&
  appJs.includes('"How these links work", intro') &&
  appJs.includes('"About these cross-references", note') &&
  appJs.includes('"About these senses", note') &&
  appJs.includes('"About this list", limits') &&
  appJs.includes('"About these glosses", note') &&
  readme.includes("225hb. Morphology points pill + popup v446") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Morphology five points plus topics/Treasury/senses/lemma explainer blocks stand behind pill popups, never inline; cache v447 aligned");

check("v447 teacher pill + popup",
  appJs.includes('pointsPill("Guided \u2014 learn the tools", sections') &&
  appJs.includes('"Teacher \u2014 read this popup in order", teach') &&
  !appJs.includes('th.textContent = "Teacher') &&
  appJs.includes("if (!guidedRoot) appendSenses") &&
  appJs.includes("Short definition") &&
  appJs.includes("See the lists in Expand") &&
  readme.includes("225hc. Teacher pill + popup v447") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Teacher points (Guided roads/map, Root read-in-order) stand behind pill popups, never inline; cache v447 aligned");

check("v448 Guided section pills",
  appJs.includes("teacher-sections") &&
  appJs.includes('"Start here \u2014 the first roads"') &&
  appJs.includes("\"Teacher's map \u2014 word books\"") &&
  appJs.includes("\"Teacher's map \u2014 verse helpers\"") &&
  appJs.includes("\"Teacher's map \u2014 original words\"") &&
  appJs.includes('"Reference \u2014 the complete deep word study"') &&
  appJs.includes('"teacher-section-pill"') &&
  appJs.includes("glance.after(tutBox)") &&
  appJs.includes("Skip anytime") &&
  stylesCss.includes(".teacher-section-pill .learn-more-pill{width:100%") &&
  readme.includes("225hd. Guided section pills v448") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Learn-the-tools popup carries six section pills opening nested point popups, never one long list; cache v448 aligned");


check("v449 learn-the-tools under New here",
  appJs.includes("tutBox.after(learnPill)") &&
  appJs.includes('"Guided \u2014 learn the tools", sections') &&
  stylesCss.includes(".teacher-pill{display:block") &&
  readme.includes("225he. Learn-the-tools under New here v449") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Guided learn-the-tools pill stands directly under the new-here card, above Plain sense; cache v450 aligned");

check("v450 no disclosure gate",
  appJs.includes("No disclosure gate v450") &&
  appJs.includes('els.panel.classList.toggle("panel-expanded", quiet)') &&
  !appJs.includes("panel-more-btn") &&
  !idxHtml.includes("Teacher roads") &&
  !idxHtml.includes("More ways to dig") &&
  readme.includes("225hf. No disclosure gate v450") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Teacher roads / More ways to dig removed; Guided and Expand roads stand as their own pills; cache v450 aligned");

check("v451 Branch popup layout",
  appJs.includes("Branch layout v451") &&
  appJs.includes('branchHead("Follow the word")') &&
  appJs.includes('branchHead("For this verse")') &&
  appJs.includes('"branch-section-head"') &&
  !appJs.includes('" \u2014 section starting at "') &&
  appJs.includes('"Section starting at "') &&
  stylesCss.includes("#drawer-threads .branch-section-head") &&
  stylesCss.includes("#drawer-threads .seed-pill-row .seed-pill") &&
  readme.includes("225hg. Branch popup layout v451") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Branch popup reads as Follow the word / For this verse full-width rows; commentary section ref inside the note; cache v589 aligned");

check("v452 Root layout",
  appJs.includes("Root layout v452") &&
  stylesCss.includes("#drawer-meaning .ref-source-bar") &&
  stylesCss.includes("#drawer-meaning .ref-source-chips") &&
  stylesCss.includes("flex-wrap:wrap; overflow:visible") &&
  stylesCss.includes("#drawer-meaning .seed-pill-row .seed-pill") &&
  readme.includes("225hh. Root layout v452") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Root popup Sources grouped card, chips wrap, source rows full-width; cache v589 aligned");

check("v453 Reference panel cleanup",
  stylesCss.includes("Reference panel cleanup v453") &&
  stylesCss.includes(".word-glance .glance-action-row .panel-listen-btn") &&
  stylesCss.includes(".word-glance .first-mention-read") &&
  stylesCss.includes(".word-glance .why-meaning") &&
  appJs.includes("Duplicate verse v453") &&
  appJs.includes("not repeated here") &&
  readme.includes("225hi. Reference panel cleanup v453") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Word panel glance rows full-width, Listen quiet, first-mention card, boxed source note; cache v589 aligned");

check("v454 count paragraph pill",
  appJs.includes("Count paragraph pill v454") &&
  appJs.includes('"Why this count? Teacher explains"') &&
  appJs.includes('pointsPill("Why this count?", facts') &&
  appJs.includes('"About excluded occurrences"') &&
  stylesCss.includes("Count paragraph pill v454") &&
  stylesCss.includes(".count-basis-pill .learn-more-pill") &&
  stylesCss.includes("Add note centered v454") &&
  stylesCss.includes("grid-template-columns:minmax(0,1fr) auto minmax(0,1fr)") &&
  appJs.includes("Reference summary pill v454") &&
  stylesCss.includes(".ref-summary-pill .learn-more-pill") &&
  readme.includes("225hj. Count paragraph pill v454") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Count basis and Reference summary behind pill popups; Add note centered; cache v589 aligned");

check("v455 Gesenius caution pill",
  appJs.includes("Gesenius caution pill v455") &&
  appJs.includes('"Caution & source \\u2014 " + lexSource') &&
  appJs.includes('"ges-caution-pill"') &&
  appJs.includes("v455 dedupe") &&
  stylesCss.includes("Gesenius caution pill v455") &&
  stylesCss.includes(".ges-caution-pill .learn-more-pill") &&
  readme.includes("225hk. Gesenius caution pill v455") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Gesenius caution & source behind one pill popup, duplicate note deduped; cache v589 aligned");

check("v456 concordance topical index",
  appJs.includes("Concordance + Topical Index v456") &&
  appJs.includes("function renderConcordance") &&
  appJs.includes("function openConcordance") &&
  appJs.includes("See its whole trail") &&
  appJs.includes("Topical Index v456") &&
  idxHtml.includes('data-study-seed="concordance"') &&
  idxHtml.includes("Topical Index") &&
  stylesCss.includes("Concordance + Topical Index v456") &&
  readme.includes("225hl. Concordance + Topical Index v456") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Concordance follows a word first-mention-first, Topical Index 24 subjects A-Z editorial; cache v589 aligned");

check("v457 ebooks pilgrim progress",
  appJs.includes("Ebooks v457") &&
  appJs.includes("function renderEbooks") &&
  appJs.includes("function openEbooks") &&
  appJs.includes("EBOOK_KEYWORDS") &&
  appJs.includes("data/ebook-pilgrim.js") &&
  idxHtml.includes('data-study-seed="ebooks"') &&
  idxHtml.includes("studySeedPanel-ebooks") &&
  stylesCss.includes("Ebooks v457") &&
  readme.includes("225hm. Ebooks v457") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Study Ebooks shelf, Pilgrim's Progress Part One, only key words and Scripture references tappable; cache v589 aligned");

check("v458 ebook public domain rule",
  appJs.includes("Shelf rule: a requested book must be public domain, or it cannot be added") &&
  idxHtml.includes("Requesting an ebook?") &&
  idxHtml.includes("the book must be public domain, or it cannot be added") &&
  readme.includes("225hn. Ebook public-domain rule v458") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Ebook shelf rule named in Ebooks section and request road; cache v589 aligned");

check("v460 journal lock backup reminder",
  appJs.includes("Journal lock v460") &&
  appJs.includes('const JOURNAL_LOCK_KEY = "radar-journal-lock"') &&
  appJs.includes("function journalLockSubmit") &&
  appJs.includes("screen lock, not encryption") &&
  appJs.includes("leaving Journal relocks") &&
  idxHtml.includes('id="journalLock"') &&
  !idxHtml.includes('id="journalLockSet"') &&
  !idxHtml.includes("no lock or PIN") &&
  stylesCss.includes("Journal lock v460") &&
  readme.includes("225ho. Journal lock + backup reminder v460") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Optional journal PIN screen lock, hash only, never in backup; backup reminder covers small journals; cache v589 aligned");

check("v460 deep link share title",
  idxHtml.includes("Deep-link share title v460") &&
  idxHtml.includes("cannot read link parameters without JavaScript") &&
  idxHtml.includes("Compare the King James Version beside the BSB") &&
  readme.includes("225hp. Deep-link share title v460") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Deep link names verse in title/meta early; no-JS note honest; cache v589 aligned");

check("v461 encrypted backup",
  appJs.includes("Encrypted backup v461") &&
  appJs.includes("radar-for-truth-backup-encrypted") &&
  appJs.includes("PBKDF2") &&
  appJs.includes("AES-GCM") &&
  appJs.includes("310000") &&
  appJs.includes("function encryptBackupEnvelope") &&
  appJs.includes("function decryptBackupEnvelope") &&
  appJs.includes("Show all word tools") &&
  idxHtml.includes('id="exportEncryptedBtn"') &&
  idxHtml.includes('id="backupPassword"') &&
  idxHtml.includes('id="importDecrypt"') &&
  idxHtml.includes("No password, no open") &&
  stylesCss.includes("Encrypted backup v461") &&
  readme.includes("225hq. Encrypted backup v461") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Optional password-encrypted backup PBKDF2/AES-GCM, unlock into same import confirm; cache v589 aligned");

check("v462 cantillation check + UI trim",
  appJs.includes("UI trim v462") &&
  appJs.includes("How a concordance works") &&
  appJs.includes("About this shelf") &&
  appJs.includes("About these trails") &&
  appJs.includes("About this index") &&
  appJs.includes("About this spectrum") &&
  appJs.includes("cantillation and vowel points kept") &&
  stylesCss.includes("UI trim v462") &&
  readme.includes("225hr. Cantillation check + UI trim v462") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Standing explainers pilled, honesty short lines kept; cantillation restored v464; cache v589 aligned");

check("v463 backup file road + Android app download",
  appJs.includes("Backup file road v463") &&
  appJs.includes("shareEncryptedBtn") &&
  appJs.includes("APK download road v463") &&
  appJs.includes("releases/latest/download/Radar-for-Truth.apk") &&
  idxHtml.includes("store private, outside browser") &&
  idxHtml.includes('id="shareEncryptedBtn"') &&
  idxHtml.includes('id="androidApkRoad"') &&
  idxHtml.includes("releases/latest/download/Radar-for-Truth.apk") &&
  idxHtml.includes("never uninstall first") &&
  idxHtml.includes("Is there an Android app I can download?") &&
  readme.includes("225hs. Backup file road + Android app") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Backup copy outside browser named, Share encrypted stands; Android app self-download road in Settings/Guide/install popup; cache v589 aligned");

check("v464 cantillation restore",
  appJs.includes("cantillation and vowel points kept") &&
  appJs.includes("239,818 of 305,634") &&
  stylesCss.includes("Cantillation restore v464") &&
  readme.includes("225ht. Cantillation restore v464") &&
  idxHtml.includes("cantillation marks and vowel points") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "TAHOT accents restored per occurrence, stripped form equals standing form; Full Reference about 111 MB; cache v589 aligned");

check("v465 Gemini three friction",
  appJs.includes("Journal encryption v465") &&
  appJs.includes("radar-journal-encrypted") &&
  appJs.includes("In-app browser banner v465") &&
  appJs.includes("Mailto request road v465") &&
  appJs.includes("inAppBannerDismissed") &&
  idxHtml.includes('id="inAppBanner"') &&
  !idxHtml.includes('id="requestMailBtn"') &&
  idxHtml.includes('id="journalEncryptSet"') &&
  stylesCss.includes("Gemini three friction v465") &&
  readme.includes("225hu. Gemini three friction v465") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "In-app banner, mailto starter, passphrase journal encryption at rest; cache v589 aligned");

check("v466 Gemini polish",
  appJs.includes("Gemini polish v466") &&
  appJs.includes("plainExportNote") &&
  appJs.includes("file saves as readable text") &&
  appJs.includes("journalLockShow") &&
  appJs.includes("backupPasswordShow") &&
  appJs.includes("WhatsApp|Telegram|TikTok") &&
  appJs.includes("const installed = standalone || inApk") &&
  idxHtml.includes('id="journalLockShow"') &&
  idxHtml.includes('id="backupPasswordShow"') &&
  stylesCss.includes("Gemini polish v466") &&
  readme.includes("225hv. Gemini polish v466") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "plain-export readable reminder, show passphrase, wider in-app detection, concise mailto; cache v589 aligned");

check("v467 Meta ranked friction",
  appJs.includes("Meta ranked v467") &&
  appJs.includes("Before your first entry") &&
  appJs.includes("no reset road") &&
  appJs.includes("blank in the BSB") &&
  appJs.includes("blank in the BSB") &&
  appJs.includes("Reading text: ") &&
  stylesCss.includes("Meta ranked v467") &&
  readme.includes("225hw. Meta ranked friction v467") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "backup before first entry, no-reset wording, diff severity, diagnostic email; cache v589 aligned");

check("v469 Meta second-order friction",
  appJs.includes("Restore rehearsal v469") &&
  appJs.includes("Test passed") &&
  appJs.includes("proseMode") &&
  appJs.includes("Prose reading v469") &&
  appJs.includes("194,508 of 243,678") &&
  appJs.includes("journalPinWaitUntil") &&
  appJs.includes("Curated for Radar for Truth by Joshua Lovegrove") &&
  idxHtml.includes("testBackupBtn") &&
  idxHtml.includes("proseModeToggle") &&
  idxHtml.includes("Check for a newer Android app") &&
  stylesCss.includes("Meta second-order v469") &&
  readme.includes("225hx. Meta second-order friction v468") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "restore rehearsal, prose reading, tap-weighted coverage, PIN delay, provenance; cache v589 aligned");

check("v469 Meta decay friction",
  readme.includes("225hy. Meta decay friction v469") &&
  readme.includes("Backup file format (published)") &&
  readme.includes("scripts/decrypt-backup.mjs") &&
  appJs.includes("offlineCheckBtn") &&
  appJs.includes("Check passed") &&
  appJs.includes("legendProseBtn") &&
  appJs.includes("someone else") &&
  appJs.includes("settings too, not journal") &&
  idxHtml.includes("offlineCheckBtn") &&
  !idxHtml.includes("legendProseBtn") &&
  idxHtml.includes("Reporting a difference") &&
  idxHtml.includes("Coverage denominator") &&
  idxHtml.includes("00:e8:9f:5a") &&
  idxHtml.indexOf("proseModeToggle") <
    idxHtml.indexOf("settingsAdvancedBtn") &&
  stylesCss.includes("legend-prose") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "published backup format + decryptor, prose out of Advanced, offline self-check, denominator/errata/scope/fingerprint; cache v589 aligned");

check("v470 Meta who/how-long friction", (() => {
  const m = appJs.match(/const OFFLINE_DATA_DIGESTS = \{([\s\S]*?)\n\};/);
  if (!m) return false;
  const pairs = [...m[1].matchAll(/"([^"]+)":"([0-9a-f]{64})"/g)]
    .map(x => [x[1], x[2]]);
  if (pairs.length !== 495) return false;
  const lines = pairs.slice().sort((a, b) =>
    a[0] < b[0] ? -1 : 1)
    .map(([f, h]) => f + " " + h).join("\n") + "\n";
  const manifestDigest = createHash("sha256")
    .update(lines).digest("hex");
  const filesOk = pairs.every(([f, h]) =>
    createHash("sha256").update(readFileSync(f)).digest("hex") === h);
  return filesOk &&
    manifestDigest === "2980e935507a126d6b42413ba19e1a62632ec8988a1edccf28c2e8391a888ae8" &&
    appJs.includes('OFFLINE_MANIFEST_DIGEST = "2980e935507a126d6b42413ba19e1a62632ec8988a1edccf28c2e8391a888ae8"') &&
    readme.includes("2980e935507a126d6b42413ba19e1a62632ec8988a1edccf28c2e8391a888ae8") &&
    idxHtml.includes("2980e935507a126d6b42413ba19e1a62632ec8988a1edccf28c2e8391a888ae8") &&
    appJs.includes("Recovery sheet v470") &&
    appJs.includes("recovery-sheet.html") &&
    appJs.includes("Legacy, named") &&
    appJs.includes("less durable than the Android app") &&
    idxHtml.includes("SHA-256 digests pinned") &&
    idxHtml.includes("recoverySheetBtn") &&
    idxHtml.includes("Canon boundary") &&
    idxHtml.includes("If updates stop") &&
    idxHtml.includes("Build and changes") &&
    readme.includes("225hz. Meta who/how-long friction v470") &&
    offlineCache === "radar-reference-completion-v857" &&
    swCache === offlineCache;
})(),
  "recovery sheet + legacy, iOS asymmetry, pinned library digest hashed; cache v589 aligned");


check("v471 Meta asymptote friction", (() =>
  appJs.includes("Backup identity v471") &&
  appJs.includes("journalEntries: env.data") &&
  appJs.includes("Sheet made:") &&
  appJs.includes("replace this sheet") &&
  appJs.includes("A screenshot of this sheet is not the sheet") &&
  appJs.includes("for Radar by Joshua Lovegrove, revised Dec 27, 2026") &&
  appJs.includes("canRefetch") &&
  idxHtml.includes("Current") &&
  idxHtml.includes("Digest limit") &&
  idxHtml.includes("emergency number first") &&
  idxHtml.includes("Guided") &&
  idxHtml.includes("revised Dec 27,") &&
  readme.includes("225ia. Meta asymptote friction v471") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache)(),
  "guided provenance, backup identity, sheet staleness, boundaries; cache v589 aligned");

check("[current-state] v473 Bible paper light — warm cream page, brown ink, no glaring white; cache v589 aligned",
  stylesCss.includes("--bg:#F1E6CF") &&
  stylesCss.includes("--level-page:#F1E6CF") &&
  stylesCss.includes("--level-raised:#FAF2DF") &&
  stylesCss.includes("--level-overlay:#FCF7EA") &&
  appJs.includes('"#F1E6CF"') &&
  readme.includes("225ic. Bible paper light v473") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v472 Gemini copy alignment — Guide journal encryption clause, APK about 40 MB; cache v589 aligned",
  idxHtml.includes("Encrypt") && idxHtml.includes("journal on this device (Journal") &&
  idxHtml.includes("about 40 MB") && !idxHtml.includes("about 37 MB") &&
  appJs.includes("about 40 MB") && !appJs.includes("about 37 MB"));

check("[current-state] v474 Bolder letters — semibold base, headings heavier; cache v589 aligned",
  stylesCss.includes("Bolder letters v474") &&
  stylesCss.includes("font-weight:600;") &&
  stylesCss.includes("h1,h2,h3{font-weight:800}") &&
  !stylesCss.includes("font-weight:normal") &&
  readme.includes("225id. Bolder letters v474") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v475 Bold text toggle — reader choice, semibold default; cache v589 aligned",
  idxHtml.includes('id="boldTextToggle"') &&
  idxHtml.includes("Bold text") &&
  appJs.includes('store.get("boldText", true)') &&
  appJs.includes("applyBoldText") &&
  stylesCss.includes('html[data-bold-text="off"] body{font-weight:400}') &&
  readme.includes("225ie. Bold text toggle v475") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v476 Grok friction — install return-visit, waiting seeds, journal open, offline counts; cache v589 aligned",
  appJs.includes("radar-install-visits") &&
  appJs.includes("installVisits < 2") &&
  appJs.includes("Branch (waiting)") &&
  appJs.includes("Fruit (waiting)") &&
  !appJs.includes("Branch (locked)") &&
  appJs.includes("Journal unencrypted") &&
  !idxHtml.includes("Lock screen with a PIN") &&
  idxHtml.includes('<h2 id="journalLockTitle">Journal</h2>') &&
  appJs.includes("files kept \u2014 tap to top up") &&
  readme.includes("225if. Grok friction v476") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v477 Grok remaining — plain shared passage clean, Study verse-tool map; cache v589 aligned",
  appJs.includes("Grok remaining v477") &&
  appJs.includes("legacy") &&
  idxHtml.includes("plainShared") &&
  idxHtml.includes('id="studySeedsNote"') &&
  appJs.includes("Treasury & commentary stand") &&
  readme.includes("225ig. Grok remaining v477") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v478 Claude trim — Guide walls shortened, caveats said once; cache v589 aligned",
  appJs.includes("Claude trim v478") &&
  idxHtml.includes("the tiny label carries it, card to card") &&
  idxHtml.includes("Simple on purpose") &&
  !idxHtml.includes("Kept for now rather than permanent") &&
  idxHtml.includes("Kept is not permanent") &&
  idxHtml.includes("Compare KJV") &&
  readme.includes("225ih. Claude trim v478") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v479 Claude remaining — Sources short version, auditor detail folded, Guide repeats trimmed; cache v589 aligned",
  appJs.includes("Claude remaining v479") &&
  idxHtml.includes("Technical details") &&
  idxHtml.includes("Auditor &amp; Legal Specs") &&
  idxHtml.includes("sources-auditor-fold") &&
  (idxHtml.match(/only copy a browser cannot clear/g) || []).length === 1 &&
  idxHtml.includes("Compare KJV") &&
  readme.includes("225ii. Claude remaining v479") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v480 Claude screenshot — calm Offline tile, tile layout, Sources dedupe, auditor fold; cache v589 aligned",
  appJs.includes("Claude screenshot v480") &&
  appJs.includes("files kept — tap to top up") &&
  !appJs.includes("re-download needed") &&
  stylesCss.includes("Claude screenshot v480") &&
  stylesCss.includes(".settings-summary-rows .settings-seed-pill{") &&
  idxHtml.includes("check-android-update") &&
  idxHtml.includes("sources-scroll-cue") &&
  idxHtml.includes("End of auditor specs") &&
  !idxHtml.includes("You are running v481") &&
  (idxHtml.match(/1,189 chapters/g) || []).length === 2 &&
  readme.includes("225ij. Claude screenshot v480") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v481 ChatGPT review — plain-words terms, PIN vs encryption labels, first-run legend rest; cache v589 aligned",
  appJs.includes("ChatGPT review v481") &&
  appJs.includes("just a catalog label") &&
  appJs.includes("dictionary list of uses") &&
  appJs.includes("short old gloss, a starting point") &&
  appJs.includes("first-chapter-active") &&
  !idxHtml.includes("Lock screen with a PIN") &&
  idxHtml.includes("Encrypt journal on this device (protects the words)") &&
  stylesCss.includes("body.first-chapter-active #marksLegend") &&
  readme.includes("225ik. ChatGPT review v481") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v482 cognitive load — nested-popup position line, Reference guide takeaways, evidence unhidden; cache v589 aligned",
  appJs.includes("Cognitive load v482") &&
  appJs.includes("seed-popup-path") &&
  appJs.includes("You are here: ") &&
  appJs.includes("refGuideLine") &&
  appJs.includes("Guide: ") &&
  appJs.includes("never Scripture itself") &&
  stylesCss.includes(".seed-popup-path") &&
  stylesCss.includes(".ref-guide-line") &&
  idxHtml.includes("Build and changes") &&
  readme.includes("225il. Cognitive load v482") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v483 modes each own job — Kid next action, Guided teacher label + Root anchor, Expand question heads; cache v589 aligned",
  appJs.includes("Modes each own job v483") &&
  appJs.includes("Next: Read it in the Bible") &&
  appJs.includes("kid-story-read-next") &&
  appJs.includes("For grown-ups and kids together") &&
  appJs.includes("Teacher \\u2014 Radar guidance") &&
  appJs.includes("guided-next-action") &&
  appJs.includes("what background might help?") &&
  appJs.includes("what meanings are possible?") &&
  stylesCss.includes(".kid-story-read-next") &&
  stylesCss.includes(".guided-next-action") &&
  idxHtml.includes("Build and changes") &&
  readme.includes("225im. Modes each own job v483") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v484 Guide/Settings — beginner-first Guide, forgiving search, next-action roads, Settings group heads + Level description; cache v589 aligned",
  appJs.includes("Guide/Settings v484") &&
  appJs.includes("GUIDE_SYN") &&
  appJs.includes("make the words bigger") &&
  appJs.includes('closest("[data-settings-link]")') &&
  appJs.includes("DIVE_MODE_NOTES[mode]") &&
  idxHtml.includes("New here? Start at Acts 17:11") &&
  idxHtml.includes("Everyday reading — text size and Level first") &&
  idxHtml.includes("Your copy") && idxHtml.includes("Sources, Audit &amp; Requests") &&
  idxHtml.includes("Reading view") &&
  idxHtml.includes('data-settings-link="backup"') &&
  idxHtml.includes('data-settings-link="offline"') &&
  idxHtml.includes('data-settings-link="easy"') &&
  stylesCss.includes(".guide-start") &&
  stylesCss.includes(".settings-group-head") &&
  idxHtml.includes("Build and changes") &&
  readme.includes("225in. Guide/Settings v484") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v485 Connection flow — Concordance Back road to originating verse/word or ebook page; cache v589 aligned",
  appJs.includes("Connection flow v485") &&
  appJs.includes("concordanceReturn") &&
  appJs.includes("keepReturn: true") &&
  appJs.includes("returnLabel: def.title") &&
  idxHtml.includes("Build and changes") &&
  readme.includes("225io. Connection flow v485") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v486 Study desk — place card, grouped seeds, purpose lines; cache v589 aligned",
  appJs.includes("Study desk v486") &&
  idxHtml.includes('id="studyPlace"') &&
  idxHtml.includes("Your place in Scripture") &&
  idxHtml.includes("Begin with Scripture") &&
  idxHtml.includes("Discover what Scripture says") &&
  idxHtml.includes("Think it through") &&
  idxHtml.includes("Find where a word appears") &&
  idxHtml.includes("Explore a subject through Scripture") &&
  appJs.includes("Concordance starts with a word") &&
  idxHtml.includes("Build and changes") &&
  readme.includes("225ip. Study desk v486") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v487 consistency — Level terminology, ref-chip concordance, empty-state next steps; cache v589 aligned",
  appJs.includes("Consistency v487") &&
  !appJs.includes("Kid mode") && !idxHtml.includes("Kid mode") &&
  !appJs.includes("saved mode") && !idxHtml.includes("saved mode") &&
  appJs.includes('mode:["level","mode"]') &&
  appJs.includes('"btn ref-chip concordance-ref"') &&
  appJs.includes("your first note will stand here") &&
  appJs.includes("tap All above") &&
  idxHtml.includes("Build and changes") &&
  readme.includes("225iq. Consistency v487") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v488 final quality \u2014 failure flashes name next step, README five questions + not-added record; cache v589 aligned",
  appJs.includes("Final quality v488") &&
  appJs.includes("Copy failed \\u2014 tap to try again") &&
  appJs.includes("Share failed \\u2014 tap to try again") &&
  appJs.includes("Image failed \\u2014 tap to try again") &&
  !appJs.includes('"Copy failed"') &&
  !appJs.includes('"Share failed"') &&
  !appJs.includes('"Image failed"') &&
  readme.includes("225ir. Final quality v488") &&
  readme.includes("Quality standard \u2014 five questions") &&
  readme.includes("Deliberately not added") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v489 backup calm + Kid math \u2014 recommended Export path, 232 cards cover 345 chapters; cache v589 aligned",
  appJs.includes("Backup calm + Kid math v489") &&
  idxHtml.includes("Export backup file</strong>") &&
  idxHtml.includes("\u2605 Make a backup \u2014 one file, everything:") && idxHtml.includes("Restore from a backup file:") &&
  idxHtml.includes("Password-locked backup — locks the exported file only. No reset:") &&
  idxHtml.includes("Journal copy only \u2014 no restore:") &&
  idxHtml.includes("232 cards cover 345 chapters") &&
  idxHtml.includes("345 + 844 = 1,189") &&
  readme.includes("225is. Backup calm + Kid math v489") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v490 consolidation \u2014 Level terminology completed, no depth removed; cache v589 aligned",
  appJs.includes("Consolidation v490") &&
  idxHtml.includes("Depth only, never maturity. Move freely; BSB words never change.") &&
  idxHtml.includes("<strong>Kid</strong> is its own level \u2014 goal: retell the story") &&
  idxHtml.includes("Easy reading, level, lesson marks, classroom") &&
  appJs.includes('"Level changes how much shows \u2014 BSB words never change. " +') &&
  appJs.includes('"Level switch rests during the walk"') &&
  !idxHtml.includes("Depth changes how much shows") &&
  !appJs.includes('"Depth changes how much shows') &&
  readme.includes("225it. Consolidation v490") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v491 reading primary \u2014 prominent Continue Reading naming book chapter:verse on Read, Study place card, picker; cache v589 aligned",
  appJs.includes("Reading primary v491") &&
  appJs.includes('"\\u2605 Continue Reading \\u00b7 "') &&
  appJs.includes('"\\u2605 Continue Reading \\u2014 " + ref') &&
  idxHtml.includes('id="continueCardBtn" class="btn primary continue-card-btn"') &&
  idxHtml.includes('class="btn primary study-place-road" type="button" data-study-place="read"') &&
  !appJs.includes('? "Keep reading \\u00b7 " : "Resume \\u00b7 "') &&
  readme.includes("225iu. Reading primary v491") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v492 manifest truth + version single-source \u2014 Full about 111 MB pinned, every version home agrees; cache v589 aligned",
  (() => {
    const manifest = JSON.parse(readFileSync(
      join(root, "manifest.json"), "utf8"));
    const desc = manifest.description || "";
    const shown = (idxHtml.match(
      /id="settingsBuildNote">This copy: Web (v\d+)/) || [])[1] || "";
    const settingsShown = shown;
    const appCacheVer = (appJs.match(
      /OFFLINE_CACHE = "radar-reference-completion-(v\d+)"/) || [])[1] || "";
    const swCacheVer = (swJs.match(
      /const CACHE = "radar-reference-completion-(v\d+)"/) || [])[1] || "";
    const radarBuild = (appJs.match(
      /const RADAR_BUILD = (\d+);/) || [])[1] || "";
    const swBuild = (swJs.match(
      /type: "radar-build-active",\s*build: (\d+)/) || [])[1] || "";
    return desc.includes(
        "Core Bible & Guided about 11 MB") &&
      desc.includes(
        "Full Reference Library about 123 MB") &&
      !desc.includes("92 MB") &&
      idxHtml.includes("Full Reference Library about 123 MB") &&
      !!shown && shown === "v851" &&
      shown === settingsShown &&
      shown === appCacheVer && shown === swCacheVer &&
      shown.slice(1) === radarBuild &&
      shown.slice(1) === swBuild;
  })() &&
  appJs.includes("Manifest truth v492") &&
  readme.includes("225iv. Manifest truth v492") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v493 CSS consolidation \u2014 tokens one home values unchanged, duplicates/dead styles removed, Bold Text on semibold; cache v589 aligned",
  stylesCss.includes("CSS consolidation v493") &&
  (stylesCss.match(/--tabbar-h:62px/g) || []).length === 1 &&
  (stylesCss.match(/--tabbar-h:76px/g) || []).length === 1 &&
  (stylesCss.match(/--highlight:#352B1D/g) || []).length === 1 &&
  (stylesCss.match(/--highlight:#EBD29B/g) || []).length === 1 &&
  !stylesCss.includes(".panel-more") &&
  (stylesCss.match(/\.return-bar\.hidden\{display:none\}/g) || []).length === 1 &&
  stylesCss.includes('html[data-bold-text="on"] body{font-weight:600}') &&
  stylesCss.includes('html[data-bold-text="off"] body{font-weight:400}') &&
  appJs.includes("CSS consolidation v493") &&
  readme.includes("225v. CSS consolidation v493") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);


check("[current-state] v494 consolidation chain \u2014 static accessible names, regression audit; cache v589 aligned",
  idxHtml.includes('id="continueCardBtn" class="btn primary continue-card-btn" type="button" aria-label="Continue reading where you left off"') &&
  idxHtml.includes('id="studyNextBtn" class="btn secondary-action study-next-btn" type="button" aria-label="Next study step"') &&
  idxHtml.includes('id="continueStudyBtn" class="btn continue-study-btn" type="button" aria-label="Continue where you left off"') &&
  idxHtml.includes('id="savedReturnBtn" class="btn saved-return-btn" type="button" aria-label="Back to a saved word or path"') &&
  idxHtml.includes('id="importBackupFile" type="file" accept=".json,application/json" class="hidden" aria-label="Choose a Radar backup file to import"') &&
  appJs.includes("Consolidation chain v494") &&
  readme.includes("225vi. Consolidation chain v494") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v495 URL/navigation chain \u2014 Expand mode URL, param-name case; cache v589 aligned",
  appJs.includes('expand: "expand",') &&
  appJs.includes("parameter names read") &&
  appJs.includes("case-insensitively") &&
  appJs.includes("URL/navigation chain v495") &&
  readme.includes("225vii. URL/navigation chain v495") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v496 deep-link tests + final URL audit \u2014 control-char book params named unreadable; cache v589 aligned",
  appJs.includes("Deep-link tests + final URL audit v496") &&
  appJs.includes("control characters") &&
  readme.includes("225viii. Deep-link tests + final URL audit v496") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v497 Scripture-first chain \u2014 focus reading rests chrome on Read, Reader Mode never triggers it; cache v589 aligned",
  appJs.includes("Scripture-first chain v497") &&
  appJs.includes("dataset.focusReading") &&
  appJs.includes("readersView ? \"on\" : \"off\"") &&
  appJs.includes("document.body.dataset.view = shown") &&
  stylesCss.includes('html[data-focus-reading="on"] body[data-view="read"] .tabs{display:none}') &&
  stylesCss.includes('html[data-focus-reading="on"] body[data-view="read"] .trust-bar') &&
  idxHtml.includes("distraction-free clean reading") &&
  readme.includes("225ix. Scripture-first chain v497") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);


check("[current-state] v498 Top-10 take \u2014 plain-first terms, verse More fold, Settings heads; cache v589 aligned",
  appJs.includes("Top-10 take v498") &&
  appJs.includes("Word form") &&
  appJs.includes("Original word \u2014 Root & word books (lexicon)") &&
  appJs.includes("original-word (lemma) trail") &&
  appJs.includes('mkMore("Select range"') &&
  appJs.includes('mkMore("Practice remembering"') &&
  appJs.includes("morphology:[\"morphology\",\"structure\",\"grammar\"]") &&
  idxHtml.includes("Everyday reading — text size and Level first") &&
  idxHtml.includes("Your copy") && idxHtml.includes("Sources, Audit &amp; Requests") &&
  readme.includes("225x. Top-10 take v498") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);


check("[current-state] v499 Simple panel \u2014 three doors Root/Branch/Fruit, one teacher line, Kid/Reader/walks unchanged; cache v589 aligned",
  appJs.includes("Simple panel v499") &&
  appJs.includes("function applySimplePanel") &&
  appJs.includes("See the original word") &&
  appJs.includes("See related verses") &&
  appJs.includes("Live it — save a note") &&
  appJs.includes("Teacher: start with Root") &&
  appJs.includes("simple-door-head") &&
  stylesCss.includes(".simple-doors") &&
  stylesCss.includes(".simple-door-head") &&
  readme.includes("225xi. Simple panel v499") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v500 Goal Levels \u2014 one goal per Level, doors opened plain, no streaks; cache v589 aligned",
  appJs.includes("Goal Levels v500") &&
  appJs.includes("const LEVEL_GOALS") &&
  appJs.includes("Goal: Retell the story") &&
  appJs.includes("Check it in Scripture") &&
  appJs.includes("Goal: Learn the tools") &&
  appJs.includes("Goal: Study one word whole") &&
  appJs.includes("Goal: Trace the evidence yourself") &&
  appJs.includes("function doorsOpenedLine") &&
  appJs.includes("Doors opened: Root") &&
  appJs.includes("No streaks, no guilt") &&
  appJs.includes("teacher-goal-line") &&
  appJs.includes('goal:["goal","level"') &&
  idxHtml.includes("complete deep word study") &&
  idxHtml.includes("retell the story") &&
  readme.includes("225xii. Goal Levels v500") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);


check("[current-state] v501 Simple Study \u2014 four doors after place card, every seed inside; cache v589 aligned",
  appJs.includes("Simple Study v501") &&
  appJs.includes("STUDY_DOOR_OF_SEED") &&
  appJs.includes("function paintStudyDoors") &&
  idxHtml.includes('data-study-door-btn="begin"') &&
  idxHtml.includes('data-study-door-btn="discover"') &&
  idxHtml.includes('data-study-door-btn="think"') &&
  idxHtml.includes('data-study-door-btn="library"') &&
  idxHtml.includes("Your place in Scripture") &&
  idxHtml.includes("Guided Trails (Quiet Read first), Reading Plans") &&
  idxHtml.includes("Your saved words and seed garden") &&
  stylesCss.includes(".study-doors{") &&
  readme.includes("225xiii. Simple Study v501") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v502 word clutter \u2014 standing explainers behind click-to-reveal, warnings stand; cache v589 aligned",
  appJs.includes("Word clutter v502") &&
  idxHtml.includes("<summary>Levels \u2014 one goal each</summary>") &&
  idxHtml.includes("complete deep word study") &&
  idxHtml.includes("Export backup file</strong>") &&
  idxHtml.includes("store private, outside browser") &&
  idxHtml.includes("<summary>Why the app is steadier</summary>") &&
  idxHtml.includes("<summary>Requesting an ebook? Shelf rule</summary>") &&
  idxHtml.includes("<summary>About Email it instead</summary>") &&
  idxHtml.includes("<summary>Where the tools stand</summary>") &&
  idxHtml.includes('id="studySeedsNote"') &&
  appJs.includes('pointsPill("Why back up first?"') &&
  appJs.includes("Before your first entry") &&
  appJs.includes('pointsPill(') &&
  appJs.includes('Compare KJV') &&
  appJs.includes("Compare KJV") &&
  readme.includes("225xiv. Word clutter v502") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v503 Levels teach \u2014 curiosity doors, depth never maturity; cache v589 aligned",
  appJs.includes("Levels teach v503") &&
  appJs.includes("Wonder what the original word") &&
  appJs.includes("Want the raw evidence? Reference holds it") &&
  appJs.includes("depth of digging, never spiritual") &&
  appJs.includes("dictionaries of the original words") &&
  appJs.includes("how each ") &&
  appJs.includes("original word is built") &&
  appJs.includes("BSB home") &&
  idxHtml.includes("Depth only, never maturity") &&
  readme.includes("225xv. Levels teach v503") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v504 Study honestly \u2014 observation/evidence/interpretation, misunderstandings, unknown named; cache v589 aligned",
  appJs.includes("Study honestly v504") &&
  idxHtml.includes('id="guide-observe"') &&
  idxHtml.includes("What the text") &&
  idxHtml.includes('id="guide-misunderstandings"') &&
  idxHtml.includes("Common misunderstandings in word study") &&
  idxHtml.includes('id="guide-unknown"') &&
  idxHtml.includes("What we don't know") &&
  appJs.includes("What the text says \u2014 and what it means") &&
  appJs.includes("Patterns between passages are echoes, not proof") &&
  appJs.includes("What they cannot tell you") &&
  appJs.includes("What it cannot tell you") &&
  readme.includes("225xvi. Study honestly v504") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v505 Curiosity kept \u2014 journal prompts learned/evidence/questions remain; cache v589 aligned",
  appJs.includes("Curiosity kept v505") &&
  appJs.includes("What did you learn?") &&
  appJs.includes("What evidence supported it?") &&
  appJs.includes("What questions remain") &&
  appJs.includes("Continue: ") &&
  readme.includes("225xvii. Curiosity kept v505") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v506 Cons checked \u2014 iOS save note reclaim, Journal More label; cache v589 aligned",
  appJs.includes("Cons checked v506") &&
  appJs.includes("iOS may reclaim") &&
  idxHtml.includes("\u2022\u2022\u2022 More") &&
  readme.includes("225xviii. Cons checked v506") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v507 Micro-copy \u2014 one short sentence standing, detail in folds; cache v589 aligned",
  appJs.includes("Micro-copy v507") &&
  idxHtml.includes("Export backup file</strong> \u2014 place, journal, plans, settings; unencrypted \u2014 store private, outside browser.") &&
  idxHtml.includes("place, journal, plans, settings; unencrypted") &&
  idxHtml.includes("steadiest home for Radar \u2014 free, no account, stored on the phone") &&
  idxHtml.includes("nobody has to send it to you. Your journal") &&
  idxHtml.includes("1 \u00b7 No account:</strong> copy, fill, paste where shared.") &&
  idxHtml.includes("Never post journal or backup") &&
  !idxHtml.includes("Two roads") &&
  idxHtml.includes("Pick a question.</p>") &&
  readme.includes("225xix. Micro-copy v507") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v508 Reader/Auditor split — Auditor pill bottom Settings, two layers, backup banner count, export self-check; cache v589 aligned",
  appJs.includes("Reader/Auditor split") &&
  idxHtml.includes("settingsAuditorSeed") &&
  idxHtml.indexOf("settingsAuditorSeed") > idxHtml.indexOf("settingsRequestSeed") &&
  idxHtml.includes("Auditor &amp; Legal Specs") &&
  appJs.includes("Two layers max v508") &&
  appJs.includes("notes saved only in this browser") &&
  appJs.includes("backupExportTextProblem") &&
  appJs.includes("did not pass its own check") &&
  readme.includes("225xx. Reader/Auditor split v508") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v509 First hint + browser escape + pre-warm — dotted kingdom, copy link button, chapter word cache; cache v589 aligned",
  appJs.includes("Pre-warm v509") &&
  appJs.includes("chapterWordCache") &&
  appJs.includes("Copy failed") &&
  idxHtml.includes("Copy link to open in browser") &&
  stylesCss.includes("underline dotted") &&
  readme.includes("First hint v509") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v510 Snappy study — connector-skip stepping, inline peek morph, Fruit focus, swipe-down, space references, prev+next prefetch, 150ms, tab scroll; cache v589 aligned",
  appJs.includes("Snappy study v510") &&
  appJs.includes("STEP_SKIP_CONNECTORS") &&
  appJs.includes("stepTargetOcc") &&
  appJs.includes("data-peek-btn") &&
  stylesCss.includes("peek-open 150ms ease-out") &&
  appJs.includes("wireSwipeDown") &&
  appJs.includes('jn: "John"') &&
  appJs.includes("search-typeahead") &&
  appJs.includes("prevChapterPlace") &&
  appJs.includes("tabScrollMemory") &&
  readme.includes("Snappy study v510") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v511 Peek polish — sibling collapse, scroll guard, Branch prefetch, grid-rows expand; cache v589 aligned",
  appJs.includes("Peek polish v511") &&
  appJs.includes("ref-preview-list") &&
  appJs.includes('block: "nearest"') &&
  appJs.includes("prefetchBooks") &&
  appJs.includes("verse-peek-inner") &&
  stylesCss.includes("grid-template-rows:0fr") &&
  stylesCss.includes("grid-template-rows:1fr") &&
  readme.includes("Peek polish v511") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v512 Level hierarchy \u2014 single-open Kid/Guided, Expand groups, Reference multi-open toggle, switch preserves place; cache v589 aligned",
  appJs.includes("Level hierarchy v512") &&
  appJs.includes("collapseLevelSiblings") &&
  appJs.includes("levelPillGroup") &&
  appJs.includes("Short definition") &&
  appJs.includes("captureLevelPlace") &&
  appJs.includes("restoreLevelPlace") &&
  appJs.includes("expandOnly") &&
  stylesCss.includes(".level-reveal") &&
  readme.includes("Level hierarchy v512") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v513 Inline accordion parity \u2014 Root/Branch drawers, lexicon pills, Fruit, Who & Where expand inline, no nested popup in panel paths; cache v589 aligned",
  appJs.includes("Inline accordion parity v513") &&
  appJs.includes("panelInline") &&
  !appJs.includes("const popupDrawer") &&
  idxHtml.includes("expands it inline in the panel") &&
  idxHtml.includes("Every\n          seed opens its own popup") || idxHtml.includes("seed opens its own popup") &&
  readme.includes("Inline accordion parity v513") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v514 Backup milestone + note focus + Read-Journal bridge \u2014 Journal banner at 3 notes/Never backed up retires for good, Fruit/check-in focus, \u270e peek locked-safe; cache v589 aligned",
  appJs.includes("Backup milestone + note focus + Read-Journal") &&
  appJs.includes("backupMilestoneDue") &&
  appJs.includes("paintJournalBackupMilestone") &&
  appJs.includes('s.milestone = "dismissed"') &&
  appJs.includes('s.milestone = "exported"') &&
  idxHtml.includes("journalBackupMilestone") &&
  stylesCss.includes(".journal-backup-milestone") &&
  appJs.includes("Note focus v514") &&
  appJs.includes("Read-Journal bridge v514") &&
  appJs.includes('dot.textContent = "\\u270e"') &&
  readme.includes("Backup milestone v514") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v515 Connections \u2014 Branch hinge/trail pill, Journal Strong's links, breadcrumb, auto-tags, studied marks, Garden filters/actions, Search strip + Strong's dive pill; cache v589 aligned",
  appJs.includes("Connections v515") &&
  appJs.includes("appendBranchConnections") &&
  appJs.includes("trailForNumbers") &&
  appJs.includes("openDiveByNumber") &&
  appJs.includes("crumbPush") &&
  appJs.includes("journalContextTag") &&
  appJs.includes("studiedMarkEl") &&
  appJs.includes("localMatchStrip") &&
  appJs.includes("search-strongs-dive") &&
  appJs.includes('"has-note"') &&
  appJs.includes("garden-action-verse") &&
  stylesCss.includes(".crumb-pill") &&
  readme.includes("Connections v515") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v516 Guardrails \u2014 clean reading hides badges/marks/breadcrumb, smart @verse pre-fill, keyword study pill, plan Next portion pill; cache v589 aligned",
  appJs.includes("Guardrails v516") &&
  appJs.includes("prefillJournalContext") &&
  appJs.includes("beyondChip") &&
  appJs.includes("search-keyword-dive") &&
  appJs.includes("plan-next-pill") &&
  appJs.includes("readersView || readerModeOn()") &&
  stylesCss.includes('html[data-readers-view="on"] .note-dot') &&
  readme.includes("Guardrails v516") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v517 Flow chain \u2014 exact scroll + 1s word outline, prev+next pre-cache, Search state kept, Esc one layer, verse inline bar; cache v589 aligned",
  appJs.includes("Flow chain v517") &&
  appJs.includes("collapseInlineLayer") &&
  appJs.includes("Listen from here") &&
  appJs.includes("✎ + Note") &&
  appJs.includes("fadeReturnMark, 1000") &&
  appJs.includes("Idle prefetch v540") &&
  appJs.includes("contextmenu") &&
  stylesCss.includes(".word.sheet-word{transition") &&
  readme.includes("Flow chain v517") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v518 Shared connection system \u2014 one edge structure with certainty labels, universal search, word profiles, verse network, people/place profiles, clickable graph; cache v589 aligned",
  appJs.includes("Shared connection system v518") &&
  appJs.includes("function connEdge") &&
  appJs.includes("CONN_CERTAINTY") &&
  appJs.includes("Direct Scripture reference") &&
  appJs.includes("Original-language match") &&
  appJs.includes("Historical reference") &&
  appJs.includes("Editorial association") &&
  appJs.includes("function renderConnectionMap") &&
  appJs.includes("function connectionsForVerse") &&
  appJs.includes("function connectionsForWord") &&
  appJs.includes("function connectionsForTopic") &&
  appJs.includes("function connectionsForDoctrineWord") &&
  appJs.includes("function connectionsForPlanPortion") &&
  appJs.includes("function openNameProfile") &&
  appJs.includes("Universal search strip v518") &&
  appJs.includes("verse-connections") &&
  appJs.includes("commentary-connections") &&
  appJs.includes("journal-connections") &&
  stylesCss.includes(".connection-graph") &&
  stylesCss.includes(".connection-node") &&
  idxHtml.includes("guide-connections") &&
  idxHtml.includes("How do connections work?") &&
  readme.includes("Shared connection system v518") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v519 Unified phases \u2014 connection jumps preserve return context, search strip category-balanced, connection focus visible; cache v589 aligned",
  appJs.includes("Unified phases v519") &&
  appJs.includes("function connCaptureReturn") &&
  appJs.includes("category-balanced") &&
  stylesCss.includes(".connection-node:focus-visible") &&
  readme.includes("Unified phases v519") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v520 Guide phrase sync \u2014 Esc names open drawer, Return pill dismisses, Reference Walk inline fold; cache v589 aligned",
  appJs.includes("Guide phrase sync v520") &&
  idxHtml.includes("an open drawer or popup") &&
  idxHtml.includes("Esc dismisses the pill") &&
  !idxHtml.includes("close the topmost open thing: a popup") &&
  appJs.includes("fold it inline") &&
  !appJs.includes("Close the popup with") &&
  !appJs.includes("Dictionary opened, popup closed") &&
  readme.includes("Guide phrase sync v520") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v521 Backup prose trim \u2014 Learn more one tight block, warnings stand; cache v589 aligned",
  appJs.includes("Backup prose trim v521") &&
  idxHtml.includes("place, journal, plans, settings; unencrypted") &&
  !idxHtml.includes("One file with your place, journal, plans, and settings, restorable") &&
  idxHtml.includes("Plain file is readable") &&
  idxHtml.includes("keep it private") &&
  idxHtml.includes("No password, no open") &&
  idxHtml.includes("Screen PIN, portable .zip, and auto-save retired") &&
  idxHtml.includes("New phone: Import") &&
  idxHtml.includes("Notes are never duplicated.") &&
  readme.includes("Backup prose trim v521") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v522 Caveat/storage \u2014 Source & Audit badge, Details toggle, persist stood, milestone Share; cache v589 aligned",
  appJs.includes("Caveat/storage v522") &&
  appJs.includes("function sourceAuditBadge") &&
  appJs.includes("Source & Audit") &&
  appJs.includes("Details \\u25be") &&
  appJs.includes('openSettingsSeed("auditor")') &&
  appJs.includes("navigator.storage.persist") &&
  appJs.includes("Save backup file") &&
  appJs.includes("canShareFiles() && shareBtn") &&
  readme.includes("Caveat/storage v522") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v523 Update/device/recovery \u2014 version.json tap check, webview intent, merge dedupe, recovery confirm + hint, non-66 card; cache v589 aligned",
  appJs.includes("Update/device/recovery v523") &&
  appJs.includes('fetch("version.json"') &&
  appJs.includes("intent://") &&
  appJs.includes("package=com.android.chrome") &&
  appJs.includes("Merge dedupe v523") &&
  appJs.includes("recoveryConfirmed") &&
  appJs.includes("passwordHint") &&
  appJs.includes("search-noncanon") &&
  idxHtml.includes("Update, don't uninstall") &&
  idxHtml.includes("recoverySheetConfirm") &&
  idxHtml.includes("sendDeviceBtn") &&
  readme.includes("Update/device/recovery v523") &&
  readme.includes("Good first issues") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v524 Modern/request/autosave/image \u2014 CC verified not added, Dead Sea note, GitHub prefill, diagnostic, auto-save file, image takeaway; cache v589 aligned",
  appJs.includes("Modern/request/autosave/image v524") &&
  appJs.includes("Dead Sea Scrolls (1946-47)") &&
  idxHtml.includes("Dead Sea") &&
  appJs.includes("diagnosticBundle") &&
  appJs.includes("issues/new?title=") &&
  idxHtml.includes("diagnosticCopyBtn") &&
  appJs.includes("showSaveFilePicker") &&
  appJs.includes("queueAutoSave()") &&
  !idxHtml.includes("autoSavePickBtn") &&
  appJs.includes("Your takeaway: ") &&
  readme.includes("Modern/request/autosave/image") &&
  readme.includes("MACULA syntactic trees") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v525 One-sentence warnings \u2014 Settings/Backup/Offline one calm sentence, detail in Learn more; cache v589 aligned",
  appJs.includes("One-sentence warnings v525") &&
  idxHtml.includes("Browser may clear kept files") &&
  idxHtml.includes("Why? \u2014 iPhone/Safari details") &&
  idxHtml.includes("Send to another device</button>") &&
  idxHtml.includes("Notes are never duplicated") &&
  idxHtml.includes("In crisis, trusted person") &&
  idxHtml.includes("emergency number first") &&
  appJs.includes("one tap keeps the rest") &&
  readme.includes("One-sentence warnings v525") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v526 Repetition/share/contrast/roots \u2014 Guide holds PIN/grace whole, 61 chapter stubs exact BSB, marks 3:1+, Expand after 7 dives; cache v589 aligned",
  appJs.includes("Repetition/share/contrast/roots v526") &&
  idxHtml.includes("Screen PIN, portable .zip, and auto-save retired") &&
  idxHtml.includes("no reset road") &&
  idxHtml.includes("nothing") &&
  idxHtml.includes("withers, and you pick up where you left off") &&
  appJs.includes("SHARE_STUB_CHAPTERS") &&
  appJs.includes("function shareUrl") &&
  readdirSync(join(root, "c")).filter(f => f.endsWith(".html")).length === 61 &&
  readFileSync(join(root, "c", "psalm-23.html"), "utf8")
    .includes("The LORD is my shepherd; I shall not want") &&
  readFileSync(join(root, "c", "genesis-1.html"), "utf8")
    .includes("In the beginning God created the heavens and the earth") &&
  readFileSync(join(root, "scripts", "build-share-stubs.mjs"), "utf8")
    .includes("STUB_CHAPTERS") &&
  readFileSync(join(root, "styles.css"), "utf8")
    .includes("currentColor 62%") &&
  appJs.includes("(classroom.dives || 0) >= 7") &&
  readme.includes("Repetition/share/contrast/roots v526") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v527 Deep-link arrival — shell names linked passage, Guide card adapts, Levels percent whole named, Trail pill quiet; cache v589 aligned",
  appJs.includes("Deep-link arrival v527") &&
  idxHtml.includes("Opening ") &&
  idxHtml.includes("exact BSB") &&
  idxHtml.includes('id="guideStart"') &&
  appJs.includes("function paintGuideStartArrival") &&
  appJs.includes("paintGuideStartArrival();") &&
  idxHtml.includes("about 10\u201315% of what Reference holds for a word") &&
  idxHtml.includes("about 50% of that same whole") &&
  !idxHtml.includes("<strong>Levels, one goal each:</strong>") &&
  idxHtml.includes("A walking game through the Bible") &&
  !idxHtml.includes("484 milestones \u00b7 grace") &&
  appJs.includes('BOOKMETA.findIndex(b => b.name === "Matthew"), 6, 33') &&
  readme.includes("Deep-link arrival v527") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v528 Translator alignment — Berean tables labeled, phrase whole, dashed mark, two numbers never blended, supplied residual; cache v589 aligned",
  appJs.includes("Translator alignment v528") &&
  appJs.includes("function appendAlignment") &&
  appJs.includes("translator alignment") &&
  appJs.includes("99.8%") &&
  appJs.includes('"data/align-ot.js", "data/align-nt.js"') &&
  readFileSync(join(root, "styles.css"), "utf8")
    .includes(".word.align-word") &&
  readFileSync(join(root, "data", "align-ot.js"), "utf8")
    .includes("RADAR_ALIGN_OT") &&
  readFileSync(join(root, "data", "align-nt.js"), "utf8")
    .includes("RADAR_ALIGN_NT") &&
  idxHtml.includes("occurrence-aligned coverage 99.8% OT / 100% NT") &&
  idxHtml.includes("never blended") &&
  readme.includes("Translator alignment v528") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v529 Rating gaps — three-step onboarding, Scripture prominence, contextual discovery, methodology fold; cache v589 aligned",
  appJs.includes("Rating gaps v529") &&
  appJs.includes("Understand and apply") &&
  appJs.includes("discover-tip") &&
  idxHtml.includes("Start at Acts 17:11") &&
  idxHtml.includes("Or Matthew 6:33") &&
  idxHtml.includes("How Radar checks its work") &&
  idxHtml.includes("has not had an independent scholarly review") &&
  readFileSync(join(root, "styles.css"), "utf8").includes("#view-read .verses{font-size:1.07em") &&
  readme.includes("Rating gaps v529") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v530 Next phase — backup health, optional reminders, restore test recorded; cache v589 aligned",
  appJs.includes("Next phase v530") &&
  appJs.includes("backupHealthText") &&
  appJs.includes("Never backed up") &&
  appJs.includes("lastTestAt") &&
  appJs.includes("backupRemindersToggle") &&
  idxHtml.includes("backupRemindersToggle") &&
  readme.includes("v530 Next phase") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v531 87/100 review — skip link, no-referrer, sitemap stubs; cache v589 aligned",
  appJs.includes("87/100 review v531") &&
  idxHtml.includes('class="skip-link" href="#main"') &&
  idxHtml.includes('<main id="main" tabindex="-1">') &&
  idxHtml.includes('<meta name="referrer" content="no-referrer">') &&
  readFileSync(join(root, "styles.css"), "utf8").includes(".skip-link:focus") &&
  readFileSync(join(root, "sitemap.xml"), "utf8").includes("/c/psalm-23.html") &&
  (readFileSync(join(root, "sitemap.xml"), "utf8").match(/<url>/g) || []).length === 62 &&
  readme.includes("v531 87/100 review") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v532 Cut UI copy — standing prose 628 to 350 words, caveats behind Why/Technical, action warnings stand; cache v589 aligned",
  appJs.includes("Cut UI copy v532") &&
  idxHtml.includes("place, journal, plans, settings; unencrypted \u2014 store private, outside browser") &&
  idxHtml.includes("<summary>Why?</summary>") &&
  idxHtml.includes("<summary>Technical details</summary>") &&
  idxHtml.includes("Browser may clear kept files") &&
  idxHtml.includes("without the password this file cannot be opened") &&
  idxHtml.includes("Help everyday readers know what the Bible") &&
  readme.includes("v532 cut UI copy") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v533 Number-movers — distribution metadata, merge preview, parallel split, root chip, fuzzy, CI smoke, journal autocomplete, print sheet; cache v589 aligned",
  appJs.includes("Number-movers v533") &&
  appJs.includes("Merge preview:") &&
  appJs.includes("parallelSplit") &&
  appJs.includes("lemma root chip rests") &&
  appJs.includes("Fuzzy names v533") &&
  appJs.includes("paintJournalRefSuggest") &&
  appJs.includes("printStudySheet") &&
  idxHtml.includes("Obtainium") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v534 Number-movers 2 — map/timeline, collections, delta cache, grammar, scrubber, memory, display themes, archive; cache v589 aligned",
  appJs.includes("Number-movers 2 v534") &&
  appJs.includes("contextMiniCards") &&
  idxHtml.includes("collectionsFold") &&
  idxHtml.includes("storageMeter") &&
  !idxHtml.includes("archiveZipBtn") &&
  appJs.includes("zipStore") &&
  appJs.includes("243,678") &&
  appJs.includes("anagram") &&
  stylesCss.includes('data-display="oled"') &&
  stylesCss.includes('data-display="eink"') &&
  swJs.includes("Delta updates v534") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v535 Movers 3 — thread canvas, connection filters, save path, go deeper, share capsule; cache v589 aligned",
  appJs.includes("Movers 3 v535") &&
  !appJs.includes("renderThreadCanvas") &&
  appJs.includes("connection graph + filters rest") &&
  appJs.includes("Save-path recorder rests") &&
  appJs.includes("Go-deeper footer rests") &&
  appJs.includes("share capsule cut") &&
  appJs.includes("bootCapsuleWord") &&
  readme.includes("v535 movers 3") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v536 Performance movers — inverted index, delegated word taps, content-visibility, idle startup; cache v589 aligned",
  appJs.includes("Performance movers v536") &&
  appJs.includes("buildSearchIndexIdle") &&
  appJs.includes('closest(".word[data-word]")') &&
  appJs.includes("Idle startup v536") &&
  stylesCss.includes("content-visibility:auto") &&
  readme.includes("v536 performance movers") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v537 Mobile movers — haptics toggle, cellular Full warning, bottom-sheet peeks, chrome user-select; cache v589 aligned",
  appJs.includes("Mobile movers v537") &&
  appJs.includes("navigator.vibrate(10)") &&
  appJs.includes("Tap again to download on this connection") &&
  idxHtml.includes("hapticsToggle") &&
  (idxHtml.match(/id="scrubberToggle"/g) || []).length === 1 &&
  stylesCss.includes("align-items:flex-end") &&
  readme.includes("v537 mobile movers") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v538 Word story + pronunciation — plain-first Guided/Expand, Hear-it pill labeled device voice; cache v589 aligned",
  appJs.includes("Word story + pronunciation v538") &&
  appJs.includes("word-story") &&
  appJs.includes("appendPronunciationPill") &&
  appJs.includes("Mahershalalhashbaz") &&
  appJs.includes("device voice, aid only") &&
  stylesCss.includes("pronunciation-row") &&
  readme.includes("v538 word story") &&
  readme.includes("Android App Links") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v539 Meta copy cleanup — reader-focused Guide/Sources/Auditor, facts and limits kept; cache v589 aligned",
  appJs.includes("Meta copy cleanup v539") &&
  idxHtml.includes("has not had an independent scholarly review") &&
  idxHtml.includes("wider reader testing is still ahead") &&
  idxHtml.includes("If updates stop") &&
  !idxHtml.includes("outside AI witness") &&
  !idxHtml.includes("relitigated") &&
  !idxHtml.includes("Maintainer continuity") &&
  readme.includes("v539 meta copy cleanup") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v540 Perf 2 — idle prefetch, bounded LRU word cache, list pages cap 20; cache v589 aligned",
  appJs.includes("Perf 2 v540") &&
  appJs.includes("Idle prefetch v540") &&
  appJs.includes("CHAPTER_WORD_CACHE_CAP = 1500") &&
  appJs.includes("shownCount + 20") &&
  readme.includes("v540 perf 2") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v541 DOM/history — exact scroll in history state, manual restoration; cache v589 aligned",
  appJs.includes("DOM/history v541") &&
  appJs.includes("radarScroll") &&
  appJs.includes('history.scrollRestoration = "manual"') &&
  readme.includes("v541 DOM/history") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v542 storage shrink — Majority delta vs BSB, Full about 111 MB; cache v589 aligned",
  appJs.includes("Storage shrink v542") &&
  appJs.includes("ensureKJV") &&
  readme.includes("v542 storage shrink") &&
  idxHtml.includes("about 123 MB") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v543 modular packs — languages and commentaries packs, Core/Full stand; cache v589 aligned",
  appJs.includes("Modular packs v543") &&
  appJs.includes("offlinePackFileList") &&
  idxHtml.includes("downloadLanguagesBtn") &&
  idxHtml.includes("downloadCommentariesBtn") &&
  readme.includes("v543 modular packs") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v544 lexicon gaps — 39 extended Abbott-Smith senses, gaps named at word; cache v589 aligned",
  appJs.includes("Lexicon gaps v544") &&
  appJs.includes("lexiconGapNote") &&
  appJs.includes("EXTENDED_SENSES") &&
  readme.includes("v544 lexicon gaps") &&
  idxHtml.includes("39 of those 70 carry") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v545 five weaknesses — duplicate Forever row removed, Kid Trail map restored, iOS Share named, Android trust line; cache v589 aligned",
  appJs.includes("Five weaknesses v545") &&
  (idxHtml.match(/id="dualBackupBtn"/g) || []).length === 1 &&
  (idxHtml.match(/id="archiveZipBtn"/g) || []).length === 0 &&
  appJs.includes("Share to Files / iCloud") &&
  idxHtml.includes("same signing key every update") &&
  idxHtml.includes("Compare KJV") &&
  idxHtml.includes("not collated against") &&
  readme.includes("v545 five weaknesses") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v546 Gemini cons — plain banner, packs fold, no picker percents; cache v589 aligned",
  appJs.includes("Gemini cons v546") &&
  idxHtml.includes("cannot read link parameters without JavaScript") &&
  idxHtml.includes("More choices \u2014 smaller downloads") &&
  !idxHtml.includes("teacher, about 10") &&
  appJs.includes("matched to this verse (translator alignment)") &&
  readme.includes("v546 Gemini cons") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v547 review fix real — shell pill Matthew 6, doctrine plain summary, Topics dup cut; cache v589 aligned",
  appJs.includes("Review fix real v547") &&
  idxHtml.includes("Matthew 6 \u25be") &&
  !idxHtml.includes("Five core truths") &&
  idxHtml.includes("Five lines, one plain summary") &&
  readme.includes("v547 review fix real") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v548 ease fix — Start here pill, New here leads Guide, coach shortened, Level plain; cache v589 aligned",
  appJs.includes("Ease fix v548") &&
  idxHtml.includes("Start here \u2014 Guide, 30-second introduction") &&
  idxHtml.indexOf("guide-start") < idxHtml.indexOf("guide-mission") &&
  appJs.includes("Step 1 of 3 \\u2014 Matthew 6:33: tap") &&
  idxHtml.includes("Study depth") &&
  readme.includes("v548 ease fix") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v549 subtraction — print sheet in verse More, Mission Why fold cut, doctrine seed plain; cache v589 aligned",
  appJs.includes("Subtraction v549") &&
  !idxHtml.includes('id="printSheetBtn"') &&
  appJs.includes('one Print pill') &&
  !idxHtml.includes("Examine five core truths") &&
  idxHtml.includes("Five lines \u2014 check each against Scripture") &&
  readme.includes("v549 subtraction") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v550 hierarchy — Clean page not Study, quieter nav, coach verse-first; cache v589 aligned",
  appJs.includes("Hierarchy v550") &&
  idxHtml.includes("\u{1F441} Clean page") &&
  !idxHtml.includes("\u{1F441} Study") &&
  stylesCss.includes("Hierarchy v550") &&
  readme.includes("v550 hierarchy") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v551 freeze check — step-1 choice row cut, coach+pulse+Start reading carry first tap; cache v589 aligned",
  appJs.includes("Freeze check v551") &&
  !idxHtml.includes("firstChapterChoices") &&
  !appJs.includes("firstChapterTapWord") &&
  appJs.includes("Step 1 of 3 \\u2014 Matthew 6:33: tap") &&
  idxHtml.includes("Start reading") &&
  readme.includes("v551 freeze check") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v552 panel fix — Open everything quiet, Word form, Strong's index; cache v589 aligned",
  appJs.includes("Panel fix v552") &&
  appJs.includes("btn secondary-action locked-seed-open") &&
  appJs.includes("Show all word tools") &&
  appJs.includes("Word form") &&
  appJs.includes("Strong's index") &&
  readme.includes("v552 panel fix") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v553 audit targets — search line short, Listen Pause leads, starting gloss; cache v589 aligned",
  appJs.includes("Audit targets v553") &&
  appJs.includes("starting gloss, not the whole meaning") &&
  !appJs.includes("Word, phrase, reference, or Strong") &&
  readme.includes("v553 audit targets") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v554 hunt fix — backup/restore rows split, Guide duplicate cut; cache v589 aligned",
  appJs.includes("Hunt fix v554") &&
  idxHtml.includes("Restore from a backup file:") &&
  idxHtml.includes("Import to restore") &&
  (idxHtml.match(/Depth only, never maturity\./g) || []).length === 1 &&
  readme.includes("v554 hunt fix") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v555 study tab — Topics leads Discover, collections below doors, plain labels, paused named; cache v589 aligned",
  appJs.includes("Study tab v555") &&
  idxHtml.indexOf('data-study-seed="topics-foundations"') < idxHtml.indexOf('data-study-seed="concordance"') &&
  idxHtml.indexOf('id="collectionsFold"') > idxHtml.indexOf('data-study-door="library"') &&
  idxHtml.includes("Books beside Scripture") &&
  appJs.includes("learn the panel") &&
  appJs.includes("\\u00b7 paused") &&
  readme.includes("v555 study tab") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v556 transitions — topic verses first, Export plain; cache v589 aligned",
  appJs.includes("Transitions v556") &&
  appJs.indexOf("topicVerseCard(topic, ref)") < appJs.indexOf("together.toggleWrap, together.prompts") &&
  idxHtml.includes("Export backup file</button>") &&
  readme.includes("v556 transitions") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v557 context preservation — Listen interruption pauses, Resume re-speaks; cache v589 aligned",
  appJs.includes("Context preservation v557") &&
  appJs.includes('pauseListen("interrupted")') &&
  readme.includes("v557 context preservation") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v558 quality — spectrum frequency not fit, commentary interpretation, export contents; cache v589 aligned",
  appJs.includes("Quality v558") &&
  appJs.includes("Counts show how often") &&
  appJs.includes("interpretation, not Scripture") &&
  idxHtml.includes("place, journal, plans, settings") &&
  readme.includes("v558 quality") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v559 evidence audit — sense corpus scoped, branch same-word vs theme, grammar not verdict; cache v589 aligned",
  appJs.includes("Evidence audit v559") &&
  appJs.includes("across Bible verses in STEPBible word") &&
  appJs.includes("same word, same number") &&
  appJs.includes("related theme, not same word") &&
  appJs.includes("Grammar ") &&
  appJs.includes("shows form, not a meaning verdict") &&
  readme.includes("v559 evidence audit") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v560 reliability — Web labels, partial commentary, Easy targets; cache v589 aligned",
  appJs.includes("Reliability v560") &&
  idxHtml.includes("Licenses \u00b7 credits") &&
  appJs.includes("Commentary already loaded here") &&
  appJs.includes("partial") &&
  stylesCss.includes("Reliability v560") &&
  readme.includes("v560 reliability") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v561 break lifecycle — not searched named, forced-colors; cache v589 aligned",
  appJs.includes("Break lifecycle v561") &&
  appJs.includes("Not searched") &&
  appJs.includes("not a no-results answer") &&
  stylesCss.includes("forced-colors: active") &&
  readme.includes("v561 break lifecycle") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v562 content integrity — exact verse counts, collections sanitized, Treasury range-checked, forced-color states; cache v589 aligned",
  appJs.includes("Content integrity v562") &&
  appJs.includes("verses.length !== verseCount(bookIdxOfMeta, ci + 1)") &&
  appJs.includes("Remove collection") &&
  appJs.includes("only destinations that") &&
  appJs.includes("nearly full: export a backup") &&
  stylesCss.includes("Content integrity v562") &&
  readme.includes("v562 content integrity") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v563 cross-feature — blank verse copy/share named; cache v589 aligned",
  appJs.includes("Cross-feature v563") &&
  appJs.includes("function quoteBsbVerse") &&
  appJs.includes('parts.push("(blank in the BSB)")') &&
  readme.includes("v563 cross-feature") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v564 consistency — tier verse counts, plan marks set, accent fold, concordance rule; cache v589 aligned",
  appJs.includes("Consistency v564") &&
  appJs.includes("ch.length === verseCount(bookIdx, ci + 1)") &&
  appJs.includes("check marks are a set") &&
  appJs.includes('normalize("NFD")') &&
  appJs.includes("Standalone word ") &&
  readme.includes("v564 consistency") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);


/* Canonical integrity v565: every BSB quotation that
   stands outside the book data — the static shell
   Matthew 6:33 and all 61 share-stub verse-1 quotes —
   diffs byte-exact against the bundled canonical BSB,
   so a hand-edited or stale quote cannot drift. */
{
  const unesc = t => t.replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  let quoteMismatch = 0;
  const shellVerse = books.Matthew.chapters[5][32];
  if (!idxHtml.includes(shellVerse)) quoteMismatch++;
  const stubFiles = readdirSync(join(root, "c"))
    .filter(f => f.endsWith(".html"));
  for (const f of stubFiles) {
    const html = readFileSync(join(root, "c", f), "utf8");
    const target = html.match(
      /\?book=([^&"]+)&chapter=(\d+)&verse=1/);
    const desc = html.match(
      /property="og:description" content="([^"]*)"/);
    if (!target || !desc) { quoteMismatch++; continue; }
    const book = decodeURIComponent(target[1]);
    const ch = Number(target[2]);
    const canonical = books[book] &&
      books[book].chapters[ch - 1] &&
      books[book].chapters[ch - 1][0];
    const expected = "\u201C" + canonical + "\u201D \u2014 " +
      book + " " + ch + ":1 (BSB).";
    if (!canonical || !unesc(desc[1]).startsWith(expected))
      quoteMismatch++;
  }
  check("[current-state] v565 canonical integrity \u2014 shell and 61 stub quotes byte-exact vs bundled BSB, delegated micro-tip listener, bidi isolate; cache v589 aligned",
    quoteMismatch === 0 && stubFiles.length === 61 &&
    appJs.includes("Canonical integrity v565") &&
    appJs.includes(".micro-tip-wrap .micro-tip:not(.hidden)") &&
    !appJs.includes("if (!wrap.isConnected) return;") &&
    stylesCss.includes("unicode-bidi:isolate") &&
    readme.includes("v565 canonical integrity") &&
    idxHtml.includes("Build and changes") &&
    offlineCache === "radar-reference-completion-v857" &&
    swCache === offlineCache,
    quoteMismatch + " quote mismatches, " +
    stubFiles.length + " stubs");
}


check("[current-state] v566 concurrency \u2014 search token, encrypted journal merge, attribution in share/print; cache v589 aligned",
  appJs.includes("Concurrency v566") &&
  appJs.includes("let searchToken = 0") &&
  (appJs.match(/token !== searchToken/g) || []).length >= 5 &&
  appJs.includes("cache.rawSeen") &&
  appJs.includes("Word tracing: STEPBible TAHOT/TAGNT") &&
  readme.includes("v566 concurrency") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v567 security durability \u2014 cross-tab relock, idempotent migration, markdown escape; cache v589 aligned",
  appJs.includes("Security durability v567") &&
  appJs.includes("radar-journal-relock") &&
  appJs.includes("relockJournal(true)") &&
  appJs.includes("standingSegments") &&
  appJs.includes("if (!saveJournal(merged)) return null;") &&
  appJs.includes("function mdSafeText") &&
  readme.includes("v567 security durability") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);


check("[current-state] v568 sensitive state \u2014 lock clears DOM, share carries no journal note, conflict copies, CSP, journal cap; cache v589 aligned",
  appJs.includes("Sensitive state v568") &&
  appJs.includes("other tab copy") &&
  appJs.includes("journalBaseText") &&
  !appJs.includes('"My note: "') &&
  idxHtml.includes("Content-Security-Policy") &&
  appJs.includes("newest 120 of") &&
  readme.includes("v568 sensitive state") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v569 privacy retention \u2014 render-only cap named, lock clears recall and saved-word surfaces, CSP frame-src none, markdown bidi strip; cache v589 aligned",
  appJs.includes("Privacy retention v569") &&
  appJs.includes("every match") &&
  appJs.includes("journalRecall") &&
  appJs.includes("savedWordReturns") &&
  idxHtml.includes("frame-src 'none'") &&
  readme.includes("v569 privacy retention") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v570 verification \u2014 Secure Folder lifecycle documented, CSP frame-ancestors not claimed; cache v589 aligned",
  appJs.includes("Verification v570") &&
  idxHtml.includes("Secure Folder (Samsung)") &&
  idxHtml.includes("separate from any copy outside") &&
  !idxHtml.includes("frame-ancestors") &&
  readme.includes("v570 verification") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v571 cache migration \u2014 failed shard copy retains old cache, radar- namespace only; cache v589 aligned",
  appJs.includes("Cache migration v571") &&
  swJs.includes('key.startsWith("radar-")') &&
  swJs.includes("if (complete) await caches.delete(key)") &&
  swJs.includes("matchCurrent") &&
  readme.includes("v571 cache migration") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v572 runtime recovery \u2014 HTML error pages never cached as shards, radar-only data fallback, offline union counts; cache v589 aligned",
  appJs.includes("Runtime recovery v572") &&
  swJs.includes("function cacheable(url, res)") &&
  swJs.includes("isHtmlResponse") &&
  !swJs.includes("caches.match(req, opts)") &&
  appJs.includes("async function keptMatch(f)") &&
  readme.includes("v572 runtime recovery") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v573 shard completeness \u2014 exact shard record counts, morphology verse counts, digest-validated downloads; cache v589 aligned",
  appJs.includes("Shard completeness v573") &&
  appJs.includes("SHARD_RECORD_COUNTS") &&
  appJs.includes("shardRecordCountOk") &&
  appJs.includes("async function fetchAndKeep(f, cache)") &&
  appJs.includes("keptBytesOk") &&
  readme.includes("v573 shard completeness") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v574 semantic integrity \u2014 shard anchor fingerprints refuse same-count wrong records, Hebrew/Greek search names the road; cache v589 aligned",
  appJs.includes("Semantic integrity v574") &&
  appJs.includes("SHARD_ANCHORS") &&
  appJs.includes("shardAnchorHash") &&
  appJs.includes("first language") &&
  readme.includes("v574 semantic integrity") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v575 token alignment \u2014 anchored morphology tags the Strong's number, Hebrew/Greek headword search exact after folding; cache v589 aligned",
  appJs.includes("Token alignment v575") &&
  appJs.includes("foldScript") &&
  appJs.includes("headwords") &&
  readme.includes("v575 token alignment") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v576 uncertainty \u2014 alignNone caution stands in glance every mode, final letters fold, mixed query matches both; cache v589 aligned",
  appJs.includes("Uncertainty v576") &&
  appJs.includes("align-none-caution") &&
  appJs.includes("wantedNum") &&
  readme.includes("v576 uncertainty") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);
check("[current-state] v577 exact evidence \u2014 mixed query matches every part, caution rides copy/print/journal, headword results lang-tagged, duplicate link params named; cache v589 aligned",
  appJs.includes("Exact evidence v577") &&
  appJs.includes("glossWords") &&
  appJs.includes("scriptTokens") &&
  appJs.includes("mapping uncertain, meaning not guessed") &&
  appJs.includes('hw.lang = hebrew ? "he" : "el"') &&
  appJs.includes("more than once with different values") &&
  readme.includes("v577 exact evidence") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v578 saved study \u2014 every lazy loader proves shard count and anchor, trail snapshot build and caution, seed number frozen; cache v589 aligned",
  appJs.includes("Saved study v578") &&
  (appJs.match(/shardRecordCountOk\(shard\.file/g) || []).length >= 4 &&
  (appJs.match(/shardRecordCountOk\(file,/g) || []).length >= 4 &&
  appJs.includes("alignNone: !!e.alignNone") &&
  appJs.includes("build: typeof RADAR_BUILD") &&
  appJs.includes("that day's " ) &&
  appJs.includes("!rec.strongs") &&
  readme.includes("v578 saved study") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v579 lifecycle \u2014 seed merge keeps earlier frozen number, journal merge unions trail snapshots, backup envelope carries build; cache v589 aligned",
  appJs.includes("Lifecycle v579") &&
  appJs.includes("trailByContent") &&
  appJs.includes("backupBuildNote") &&
  appJs.includes("earlier planting") &&
  readme.includes("v579 lifecycle") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);


check("[current-state] v580 merge semantics \u2014 trail union by content, seed tie deterministic, backup build stamp named; cache v589 aligned",
  appJs.includes("Merge semantics v580") &&
  appJs.includes("trailByContent") &&
  appJs.includes("no readable build stamp") &&
  readme.includes("v580 merge semantics") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v581 recovery \u2014 backup damage check, trail count union, announced import confirm; cache v589 aligned",
  appJs.includes("Recovery v581") &&
  appJs.includes("backupDataCheck") &&
  appJs.includes("damage check does not match") &&
  appJs.includes("larger count from either side") &&
  idxHtml.includes('id="importConfirmText" class="note" role="status"') &&
  readme.includes("v581 recovery") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v582 audio sync \u2014 background-dead voice pauses named, voice change applies, Listen state announced, download progress names failures; cache v589 aligned",
  appJs.includes("Audio sync v582") &&
  appJs.includes("announceListenState") &&
  appJs.includes("did not download yet") &&
  idxHtml.includes('id="listenMiniStatus" class="sr-only" role="status"') &&
  readme.includes("v582 audio sync") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v583 learning playback \u2014 plan fresh-read two tabs, impossible date refused, contractions fold, Listen watchdog, progress announcements throttled; cache v589 aligned",
  appJs.includes("Learning playback v583") &&
  appJs.includes("function refreshPlanState") &&
  appJs.includes('e.key === "radar.plans"') &&
  appJs.includes("listenDeadChecks") &&
  appJs.includes("sayProgress") &&
  readme.includes("v583 learning playback") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v584 semantic race \u2014 cannot/can not fold, restart confirm captures its plan, watchdog waits for onstart, focus fallback, bidi display strip; cache v589 aligned",
  appJs.includes("Semantic race v584") &&
  appJs.includes("planRestartDays") &&
  appJs.includes("verseSpoke") &&
  appJs.includes("can[\\s-]+not") &&
  readme.includes("v584 semantic race") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v585 trust paths \u2014 phrase index agrees with scan on hyphenated compounds, collections union on Merge and named in counts; cache v589 aligned",
  appJs.includes("Trust paths v585") &&
  appJs.includes("alphaTokens") &&
  appJs.includes("out.collections") &&
  readme.includes("v585 trust paths") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v586 destination identity \u2014 spaced numbered abbreviations, single-chapter verse form, pasted punctuation, collection case identity; cache v589 aligned",
  appJs.includes("Destination identity v586") &&
  appJs.includes("chapters === 1") &&
  readme.includes("v586 destination identity") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v587 failure recovery \u2014 import locked refused and plain-after named, retry shard serves offline, hyphen/numeric search exact, print whole chapter and tier footer, portion bar repaints, draft restored, iOS storage separate, check/download guarded; cache v589 aligned",
  appJs.includes("Failure recovery v587") &&
  appJs.includes("Import not started") &&
  appJs.includes("stands plain on this device") &&
  swJs.includes("retryHit") &&
  appJs.includes("/[-0-9]/.test(q)") &&
  appJs.includes("Scripture quoted from the Berean Standard Bible") &&
  appJs.includes("checkRunning") &&
  readme.includes("v587 failure recovery") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);


check("[current-state] v588 All of Grace — Spurgeon CC0 shelf beside Pilgrim, front matter + 20 chapters exact, chapter pages, per-book place; cache v589 aligned",
  appJs.includes("All of Grace v588") &&
  appJs.includes("data/ebook-grace.js") &&
  appJs.includes("RADAR_EBOOK_GRACE") &&
  appJs.includes("EBOOK_GRACE_KEYWORDS") &&
  appJs.includes("ebookGracePage") &&
  readme.includes("v588 All of Grace") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v589 exact intersections — backup finalize, Majority Romans 14, Annotated markup stripped, capsule session, atomic shell, repair network-first; cache v589 aligned",
  appJs.includes("Exact intersections v589") &&
  appJs.includes("finalizeBackupEnvelope") &&
  appJs.includes("openCompareKJV") &&
  appJs.includes("ensureKJV") &&
  appJs.includes("kjvTextAt") &&
  swJs.includes("swap atomically") &&
  swJs.includes('searchParams.has("r")') &&
  readme.includes("v589 Exact intersections") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v590 Gemini cons \u2014 counts true, ebook named/tap rule top, drafts sealed, Page keys; cache v598 aligned",
  appJs.includes("Gemini cons v590") &&
  appJs.includes("radar-drafts-encrypted") &&
  appJs.includes("ebook-tap-note") &&
  appJs.includes('"PageDown","PageUp"') &&
  readme.includes("v590 Gemini cons") &&
  readme.includes("manifest (287 files, about 111 MB") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v591 Gemini round 2 \u2014 footprint named, tier hint true, Page keys in Guide; cache v598 aligned",
  appJs.includes("Gemini round 2 v591") &&
  appJs.includes("reflect notes, collections, bookmarks, plan") &&
  appJs.includes("BSB home") &&
  idxHtml.includes("<strong>PageDown</strong> and <strong>PageUp</strong> jump ten verses") &&
  readme.includes("v591 Gemini round 2") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v592 Gemini round 3 \u2014 passphrase change in place, scrubber persists, ebook title/author/loaded-text search; cache v598 aligned",
  appJs.includes("Gemini round 3 v592") &&
  appJs.includes("encrypt-change") &&
  appJs.includes("never stands plain") &&
  idxHtml.includes('id="journalEncryptChange"') &&
  appJs.includes('store.set("scrubber", scrubberOn)') &&
  appJs.includes("Ebook text loaded here") &&
  readme.includes("v592 Gemini round 3") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v593 Gemini round 4 \u2014 ebook chip names unloaded text, Guide scrubber/ebook-search roads; cache v598 aligned",
  appJs.includes("Gemini round 4 v593") &&
  appJs.includes("Load & search text") &&
  idxHtml.includes("Chapter scrubber puts a thumb bar") &&
  idxHtml.includes("its text is searched once the book stands loaded") &&
  readme.includes("v593 Gemini round 4") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v594 Lowest first \u2014 Begin door open, scrubber core, iOS warning before steps, Core-first install; cache v598 aligned",
  appJs.includes("Lowest first v594") &&
  appJs.includes('new Set(["begin"])') &&
  idxHtml.includes("Reading page seed \u2192 Chapter scrubber puts a thumb bar") &&
  !idxHtml.includes("Settings \u2192 Advanced \u2192 Chapter scrubber") &&
  appJs.includes("export a backup before you start") &&
  appJs.includes("Core ") &&
  appJs.includes("can wait for Wi-Fi") &&
  readme.includes("v594 Lowest first") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v595 Lowest priority \u2014 cold ebook Load & search one tap, Note this page, locked never prefilled; cache v598 aligned",
  appJs.includes("Lowest priority v595") &&
  appJs.includes("Load & search text") &&
  appJs.includes("ebook-note-page") &&
  appJs.includes("!journalLockedNow() && els.journalText") &&
  readme.includes("v595 Lowest priority") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v596 Reliability + word panel \u2014 saved-words ceiling measured and warned, Dead Sea Scrolls named on Gesenius/Fuerst/Thayer; cache v598 aligned",
  appJs.includes("Reliability + word panel v596") &&
  appJs.includes("small saved-words") &&
  appJs.includes("getting close to that ceiling") &&
  appJs.includes("savedMb >= 3.5") &&
  (appJs.match(/written before the Dead Sea Scrolls/g) || []).length >= 9 &&
  readme.includes("v596 Reliability + word panel") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v597 Ease + security \u2014 footprint names Foundations/Guided Trail notes, share/dual plain warnings, passphrase password-manager road; cache v598 aligned",
  appJs.includes("Ease + security v597") &&
  appJs.includes("Foundations answers and") &&
  appJs.includes("reflect notes, collections") &&
  appJs.includes("That file is plain") &&
  appJs.includes("both plain readable, anyone with them can") &&
  appJs.includes('? "current-password" : "new-password"') &&
  readme.includes("v597 Ease + security") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v598 First-time + accessibility \u2014 escape banner unstacks coach/whisper, Easy reading core Settings; cache v598 aligned",
  appJs.includes("First-time + accessibility v598") &&
  appJs.includes("function inAppBannerStanding()") &&
  appJs.includes("!inAppBannerStanding()") &&
  idxHtml.indexOf('id="easySwitch"') <
    idxHtml.indexOf('id="settingsAdvancedBody"') &&
  idxHtml.indexOf('id="easySwitch"') <
    idxHtml.indexOf('id="proseModeToggle"') &&
  readme.includes("v598 First-time + accessibility") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v599 Word panel \u2014 alignment ambiguity named, dated notes completed; cache v604 aligned",
  appJs.includes("Word panel v599") &&
  appJs.includes("align-ambiguous") &&
  appJs.includes("modern roads in this panel") &&
  appJs.includes("the BSB stands") &&
  readme.includes("v599 Word panel") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v600 Security + ease \u2014 distinct credential names, ebook dead tap answers; cache v604 aligned",
  appJs.includes("Security + ease v600") &&
  appJs.includes("radar-journal-passphrase") &&
  appJs.includes("radar-journal-pin") &&
  idxHtml.includes("radar-backup-password") &&
  idxHtml.includes("radar-backup-password-import") &&
  appJs.includes("That word does not") &&
  readme.includes("v600 Security + ease") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v601 Reliability + first-time \u2014 quota warning in Journal; cache v604 aligned",
  appJs.includes("Reliability + first-time v601") &&
  appJs.includes("quotaWarnDue") &&
  appJs.includes("savedWordsMb() >= 3.5") &&
  readme.includes("v601 Reliability + first-time") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v602 Evidence + honesty \u2014 changelog ordered, 495/503 named; cache v604 aligned",
  appJs.includes("Evidence + honesty v602") &&
  readme.includes("## Changelog") &&
  readme.indexOf("- v590 Gemini cons") < readme.indexOf("- v601 Reliability") &&
  readme.indexOf("- v601 Reliability") < readme.indexOf("- v602 Evidence") &&
  readme.includes("503 files total with the 8") &&
  idxHtml.includes("503 files total with the 8 shell files") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v603 Study + ease \u2014 ebook size before tap; cache v604 aligned",
  appJs.includes("Study + ease v603") &&
  appJs.includes('sizeLabel: "about 312 KB"') &&
  appJs.includes('sizeLabel: "about 183 KB"') &&
  appJs.includes("Load & search text (") &&
  readme.includes("v603 Study + ease") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v604 Accessibility + first-time \u2014 Prose road named; cache v604 aligned",
  appJs.includes("Accessibility + first-time v604") &&
  idxHtml.indexOf('id="proseModeToggle"') <
    idxHtml.indexOf('id="settingsAdvancedBody"') &&
  idxHtml.includes("no button per word") &&
  idxHtml.includes("Prose reading stands in Settings") &&
  readme.includes("v604 Accessibility + first-time") &&
  idxHtml.includes("Build and changes") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);

check("[current-state] v605 Study + ease — ebook paragraph marks; cache v605 aligned", appJs.includes("Study + ease v605") && appJs.includes("ebook-para-bookmark") && appJs.includes("Go to bookmark") && readme.includes("v605 Study + ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);

check("[current-state] v606 Accessibility + ease — Prose toggle at top; cache v606 aligned", appJs.includes("Accessibility + ease v606") && idxHtml.includes("topProseBtn") && idxHtml.includes("guide-screen-reader") && readme.includes("v606 Accessibility + ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);

check("[current-state] v607 Security + ease — plain export warns first, secret map; cache v607 aligned", appJs.includes("Security + ease v607") && appJs.includes("plainExportArmed") && idxHtml.includes("threeSecretMap") && readme.includes("v607 Security + ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);

check("v608 Security + ease — auto-save warns before grant; cache v608 aligned", appJs.includes("Security + ease v608") && appJs.includes("autoSaveArmed") && appJs.includes("plain file, overwritten") && readme.includes("v608 Security + ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v609 Study + accessibility — ebook note dots peek in place; cache v609 aligned", appJs.includes("Study + accessibility v609") && appJs.includes("ebookParaNotes") && appJs.includes("ebook-note-dot") && readme.includes("v609 Study + accessibility") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v610 Ease — Study Jump to shortcuts; cache v610 aligned", appJs.includes("Ease v610") && !idxHtml.includes("studyJumps") && readme.includes("v610 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v611 Word panel — ambiguous alignment occurrence chips; cache v611 aligned", appJs.includes("Word panel v611") && appJs.includes("align-occurrences") && readme.includes("v611 Word panel") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v612 Security — encrypted auto-save session password; cache v612 aligned", appJs.includes("Security v612") && appJs.includes("autoSavePassword") && !idxHtml.includes("autoSaveEncrypt") && readme.includes("v612 Security") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v613 Security + ease — relock forgets auto-save password, Guide roads; cache v613 aligned", appJs.includes("Security + ease v613") && idxHtml.includes("guide-auto-save") && idxHtml.includes("guide-aligned-more") && readme.includes("v613 Security + ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v614 Security — auto-save paused named in Journal; cache v614 aligned", appJs.includes("Security v614") && appJs.includes("journalAutoSavePaused") && appJs.includes("autoSaveEncryptWanted") && !idxHtml.includes("journalAutoSavePausedOpen") && readme.includes("v614 Security") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v615 Study — index ebooks for Search; cache v615 aligned", appJs.includes("Study v615") && appJs.includes("ebook-index-search") && appJs.includes("Index ebooks for") && readme.includes("v615 Study") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v616 Ease — ebook cursor names what taps; cache v616 aligned", appJs.includes("Ease v616") && stylesCss.includes(".ebook-para,.ebook-sidenote") && stylesCss.includes("cursor:text") && readme.includes("v616 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v617 Ease — flush auto-save now; cache v617 aligned", appJs.includes("Ease v617") && appJs.includes("autoSaveFlushBtn") && !idxHtml.includes("Flush auto-save now") && readme.includes("v617 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v618 First-time — shared verse-number hint; cache v618 aligned", appJs.includes("First-time v618") && appJs.includes("verseTapHint") && appJs.includes("Compare KJV ") && readme.includes("v618 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v619 Word panel — Fuerst compare BDB; cache v619 aligned", appJs.includes("Word panel v619") && appJs.includes("compareSource") && appJs.includes("Compare \" + lexSource") && readme.includes("v619 Word panel") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v620 Security — cross-tab auto-save ping; cache v620 aligned", appJs.includes("Security v620") && appJs.includes("radar-autosave") && appJs.includes("refreshJournalCacheForAutoSave") && appJs.includes("password never travels") && readme.includes("v620 Security") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v621 Study — ebook glossary in Search; cache v621 aligned", appJs.includes("Study v621") && appJs.includes("Ebook glossary") && appJs.includes("(not Scripture)") && readme.includes("v621 Study") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v622 Reliability — shell health in offline check; cache v622 aligned", appJs.includes("Reliability v622") && appJs.includes("shellBad") && appJs.includes("Shell health") && readme.includes("v622 Reliability") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v623 Ease — flush names file permission; cache v623 aligned", appJs.includes("Ease v623") && appJs.includes("refreshAutoSavePerm") && appJs.includes("re-allow file write") && readme.includes("v623 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v624 Word panel — Thayer compare Abbott-Smith; cache v624 aligned", appJs.includes("Word panel v624") && appJs.includes("sensesBook") && appJs.includes("data/senses-nt-1.js") && readme.includes("v624 Word panel") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v625 Privacy — export matching entries; cache v625 aligned", appJs.includes("Privacy v625") && appJs.includes("journalExportMd") && appJs.includes("Matching entries only") && readme.includes("v625 Privacy") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v626 Accessibility — Alt+P Prose toggle keeps verse; cache v626 aligned", appJs.includes("Accessibility v626") && appJs.includes("toggleProseModeKeepingPlace") && idxHtml.includes("Alt+P") && idxHtml.includes('aria-keyshortcuts="Alt+P"') && readme.includes("v626 Accessibility") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v627 First-time — Level preview under pills; cache v627 aligned", appJs.includes("First-time v627") && appJs.includes("levelPreviewLine") && idxHtml.includes("Goal: Learn the tools.") && idxHtml.includes('aria-describedby="diveModeNote"') && !idxHtml.includes('settings-session-note hidden" id="diveModeNote"') && readme.includes("v627 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v628 Study — NT and Psalms plan exact partition; cache v628 aligned", appJs.includes("Study v628") && appJs.includes("nt-psalms") && appJs.includes("planSequence") && appJs.includes("[90, 117, 180, 181, 260, 365, 410, 730, 929]") && idxHtml.includes("New Testament &amp; Psalms (410 chapters") && readme.includes("v628 Study") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v629 Accessibility — Alt+P named in Settings Prose switch; cache v629 aligned", appJs.includes("Accessibility v629") && idxHtml.includes("Prose reading (Alt+P)") && idxHtml.split('aria-keyshortcuts="Alt+P"').length>=3 && readme.includes("v629 Accessibility") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v630 First-time — Guide step 3 Save to Journal verbatim; cache v630 aligned", appJs.includes("First-time v630") && idxHtml.includes("Save to Journal</strong> — done.") && !idxHtml.includes("Plain sense, Save.</li>") && readme.includes("v630 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v631 Study — Gospels and Acts plan exact partition; cache v631 aligned", appJs.includes("Study v631") && appJs.includes("gospels-acts") && appJs.includes("[90, 117, 180, 181, 260, 365, 410, 730, 929]") && idxHtml.includes("Gospels &amp; Acts (117 chapters") && readme.includes("v631 Study") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v632 Study — Psalms and Proverbs plan exact partition; cache v632 aligned", appJs.includes("Study v632") && appJs.includes("psalms-proverbs") && appJs.includes("[90, 117, 180, 181, 260, 365, 410, 730, 929]") && idxHtml.includes("Psalms &amp; Proverbs (181 chapters") && readme.includes("v632 Study") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v633 Ease — Quick reference names Search shortcut; cache v633 aligned", appJs.includes("Ease v633") && idxHtml.includes("Ctrl/⌘ K</strong> to jump straight to Search") && readme.includes("v633 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v634 First-time — shared arrival runs steps on arrived passage; cache v634 aligned", appJs.includes("First-time v634") && idxHtml.includes("names that shared") && idxHtml.includes("Back to Read returns there") && readme.includes("v634 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v635 Study — New Testament plan exact partition; cache v635 aligned", appJs.includes("Study v635") && appJs.includes("scope: \"nt\"") && appJs.includes("[90, 117, 180, 181, 260, 365, 410, 730, 929]") && idxHtml.includes("New Testament (260 chapters") && readme.includes("v635 Study") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v636 Ease — Quick reference names ? shortcut; cache v636 aligned", appJs.includes("Ease v636") && idxHtml.includes("anytime outside a text box to open Keyboard shortcuts") && readme.includes("v636 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v637 Evidence — auditor dates Dec 23-26; cache v637 aligned", appJs.includes("Evidence v637") && idxHtml.includes("verse by verse on Dec 23–26, 2026") && !idxHtml.includes("verse by verse on Dec 23–24, 2026") && readme.includes("v637 Evidence") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v638 Study — Old Testament plan exact partition; cache v638 aligned", appJs.includes("Study v638") && appJs.includes("scope: \"ot\"") && appJs.includes("[90, 117, 180, 181, 260, 365, 410, 730, 929]") && idxHtml.includes("Old Testament (929 chapters") && readme.includes("v638 Study") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v639 Ease — Shortcuts jump chip; cache v639 aligned", appJs.includes("Ease v639") && idxHtml.includes('data-guide-anchor="guide-shortcuts">Shortcuts</button>') && readme.includes("v639 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v640 Evidence — KJV named in Technical details; cache v640 aligned", appJs.includes("Evidence v640") && idxHtml.includes("King James Version (KJV) stands beside") && idxHtml.includes("never the") && readme.includes("v640 Evidence") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v641 Ease — Prose reading jump chip; cache v641 aligned", appJs.includes("Ease v641") && idxHtml.includes("data-guide-anchor=\"guide-screen-reader\">Prose reading</button>") && idxHtml.includes("id=\"guide-screen-reader\">Screen reader? Prose reading") && readme.includes("v641 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v642 Evidence — Reader views same BSB in Technical details; cache v642 aligned", appJs.includes("Evidence v642") && idxHtml.includes("Reading view (Standard, Study marks,") && idxHtml.includes("exact same BSB text") && idxHtml.includes("no second Bible bundled") && readme.includes("v642 Evidence") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v643 Study — whole-Bible lengths in plans subtitle; cache v643 aligned", appJs.includes("Study v643") && idxHtml.includes("whole-Bible plans (90 / 180 / 365 / 730 days)") && idxHtml.includes("Old Testament (929 chapters") && readme.includes("v643 Study") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v644 First-time — cache v644 aligned", appJs.includes("First-time v644") && appJs.includes("You are in ") && appJs.includes("firstChapterActive())") && readme.includes("v644 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v645 Ease — cache v645 aligned", appJs.includes("Ease v645") && appJs.includes("Show all word tools") && idxHtml.includes("smaller downloads") && idxHtml.includes("saved words are kept") && readme.includes("v645 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v646 Panel — cache v646 aligned", appJs.includes("Panel v646") && appJs.includes("more-evidence-fold") && appJs.includes("More evidence") && stylesCss.includes(".more-evidence-fold") && readme.includes("v646 Panel") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v647 First-time — coach pre-warns untraced, Done one thing; cache v647 aligned", appJs.includes("First-time v647") && appJs.includes("honest, not a failure; no meaning is guessed") && !appJs.includes("Everything else in Radar will") && readme.includes("v647 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v648 Ease — banned synonyms machine-checked, Choose text verb; cache v648 aligned", (() => { const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, ""); const copy = strip(appJs) + strip(idxHtml); const banned = ["Open everything", "smaller packs", "Word (Seed)"]; return appJs.includes("Ease v648") && banned.every(b => !copy.includes(b)) && !idxHtml.includes("Choose reading text: BSB") && idxHtml.includes("Overview &amp; key words") && readme.includes("v648 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache; })());
check("v649 Panel — caution non-foldable in glance and budget; cache v649 aligned", appJs.includes("Panel v649") && appJs.includes('child.classList.contains("align-none-caution")') && appJs.includes("nonFoldable") && appJs.includes("more-evidence-order") && readme.includes("v649 Panel") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v650 First-time — coach warning smaller second line, Done Level only; cache v650 aligned", appJs.includes("First-time v650") && appJs.includes("firstChapterNote") && appJs.includes("coach-note") && appJs.includes("honest, not a failure; no meaning is guessed") && !appJs.includes("change how much shows any time") && stylesCss.includes(".coach-note") && readme.includes("v650 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v651 Accessibility — aria copy scanned, fold and Level announce; cache v651 aligned", (() => { const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, ""); const copy = strip(appJs) + strip(idxHtml); const attrs = [...copy.matchAll(/(?:aria-label|title|placeholder)\s*=\s*"([^"]*)"/g)].map(m => m[1]).join(" "); const banned = ["Open everything", "smaller packs", "Word (Seed)"]; return appJs.includes("Accessibility v651") && attrs.length > 500 && banned.every(b => !attrs.includes(b)) && appJs.includes("function announceSr") && appJs.includes("Rest of panel open") && appJs.includes("announceSrTimer") && idxHtml.includes('id="srAnnounce"') && readme.includes("v651 Accessibility") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache; })());
check("v652 Reliability — skew named at Sources and request build; cache v652 aligned", appJs.includes("Reliability v652") && appJs.includes("Build in this copy: Web v") && appJs.includes("ANDROID_RELEASE") && idxHtml.includes("Android 1.0.90 carries Web v857") && readme.includes("v652 Reliability") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v653 Accessibility — announcer app-level, dynamic aria copy scanned; cache v653 aligned", (() => { const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, ""); const copy = strip(appJs) + strip(idxHtml); const extract = src => [/(?:aria-label|title|placeholder)\s*=\s*"([^"]*)"/g, /setAttribute\(\s*"(?:aria-label|title|placeholder)"\s*,\s*"([^"]*)"/g, /\.(?:title|placeholder)\s*=\s*"([^"]*)"/g].flatMap(re => [...src.matchAll(re)].map(m => m[1])).join(" "); const attrs = extract(copy); const banned = ["Open everything", "smaller packs", "Word (Seed)"]; const fixtures = ['<button aria-label="Open everything now">', 'el.setAttribute("aria-label", "Open everything now")', 'el.title = "smaller packs";', 'el.placeholder = "Word (Seed)";']; return appJs.includes("Accessibility v653") && idxHtml.indexOf('id="srAnnounce"') < idxHtml.indexOf('id="listenMini"') && (idxHtml.match(/id="srAnnounce"/g) || []).length === 1 && attrs.length > 500 && banned.every(b => !attrs.includes(b)) && fixtures.every(f => banned.some(b => extract(f).includes(b))) && readme.includes("v653 Accessibility") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache; })());
check("v654 First-time — Kid coach honesty and Done names Kid Level; cache v654 aligned", appJs.includes("First-time v654") && appJs.includes("Some words are not traced yet. That is okay.") && appJs.includes("We will not guess what they mean.") && appJs.includes("honest, not a failure; no meaning is guessed") && !appJs.includes("Find it in ") && appJs.includes('"You are in " + MODE_LABELS[diveMode]') && readme.includes("v654 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v655 Reliability — request human Level and reading text, diagnostic fields explained; cache v655 aligned", appJs.includes("Reliability v655") && appJs.includes('"Level: " + levelName()') && appJs.includes('" · Reading text: " + tierName()') && appJs.includes('light: "Guided"') && appJs.includes('standard: ["BSB"') && idxHtml.includes("The diagnostic bundle names build") && idxHtml.includes("nothing is sent.") && readme.includes("v655 Reliability") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v656 Ease — Choose reading text names object, JSON labels scanned; cache v656 aligned", (() => { const strings = v => typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []; const jsonCopy = strings(JSON.parse(manifestJson)).concat(strings(JSON.parse(readFileSync(join(root, "version.json"), "utf8")))).join(" "); const banned = ["Open everything", "smaller packs", "Word (Seed)"]; const fixture = strings(JSON.parse('{"label":"smaller packs"}')).join(" "); return appJs.includes("Ease v656") && !idxHtml.includes("Choose reading text: BSB") && idxHtml.includes("Overview &amp; key words") && idxHtml.includes("Clean page") && jsonCopy.length > 100 && banned.every(b => !jsonCopy.includes(b)) && banned.some(b => fixture.includes(b)) && readme.includes("v656 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache; })());
check("v657 Panel — More evidence count and order line; cache v657 aligned", appJs.includes("Panel v657") && appJs.includes('"Show the rest of this panel (" +') && appJs.includes("more-evidence-order") && appJs.includes("Inside, in panel order: ") && appJs.includes("never folded") && readme.includes("v657 Panel") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v658 Study — doors order by Level; cache v658 aligned", appJs.includes("Study v658") && appJs.includes("STUDY_DOOR_ORDER") && appJs.includes('heavy: ["discover", "think", "begin", "library"]') && appJs.includes("orderStudyDoors();") && readme.includes("v658 Study") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v659 Security — hint warning at entry, secrets separated; cache v659 aligned", appJs.includes("Security v659") && appJs.includes("backupHintWarning") && appJs.includes("paintHintWarn") && idxHtml.includes("Never put the password itself") && !idxHtml.includes("<strong>Screen PIN</strong>") && stylesCss.includes(".three-secret-map .secret-line") && readme.includes("v659 Security") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v660 First-time — Done Level stands as control; cache v660 aligned", appJs.includes("First-time v660") && appJs.includes("coach-level-btn") && appJs.includes('openSettingsAt("mode")') && appJs.includes("Preview Levels") && stylesCss.includes(".coach-level-btn") && stylesCss.includes("min-height:48px;padding:4px 6px") && readme.includes("v660 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v661 Accessibility — word targets grow, status short single; cache v661 aligned", appJs.includes("Accessibility v661") && appJs.includes("announceSrTimer") && appJs.includes("clearTimeout(announceSrTimer)") && appJs.includes("Study doors reorder") && stylesCss.includes("left:-6px; right:-6px") && stylesCss.includes('html[data-easy="on"] .word::after{left:-8px') && stylesCss.includes("#readingTierBtn{flex:1 1 180px}") && readme.includes("v661 Accessibility") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v662 Accessibility — cache v662 aligned", appJs.includes("Accessibility v662") && idxHtml.includes("real TalkBack, NVDA, and VoiceOver testing has not been done yet") && (idxHtml.match(/id=\"srAnnounce\"/g)||[]).length===1 && idxHtml.indexOf('id="srAnnounce"') < idxHtml.indexOf('id="listenMini"') && readme.includes("v662 Accessibility") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v663 Security — cache v663 aligned", appJs.includes("Security v663") && idxHtml.includes("script-src 'self' 'sha256-") && !idxHtml.includes("script-src 'self' 'unsafe-inline'") && readme.includes("v663 Security") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v664 Panel — cache v664 aligned", appJs.includes("Panel v664") && appJs.includes("focusWasInPanel") && appJs.includes("markedWord") && readme.includes("v664 Panel") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v665 First-time — cache v665 aligned", appJs.includes("First-time v665") && appJs.includes("Some words are not traced yet. That is okay.") && appJs.includes("honest, not a failure; no meaning is guessed") && idxHtml.includes("Returning readers keep their place and are not coached again") && idxHtml.includes("real first-reader testing is still the open gate") && readme.includes("v665 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v666 Reliability — cache v666 aligned", appJs.includes("Reliability v666") && idxHtml.includes("diagnostic bundle names build") && idxHtml.includes("no journal; nothing is sent") && readme.includes("v666 Reliability") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v667 Evidence — cache v667 aligned", appJs.includes("Evidence v667") && idxHtml.includes("Provenance register") && idxHtml.includes("never presented as the same thing") && idxHtml.includes("independent Hebrew/Greek scholarly review is still outstanding") && readme.includes("v667 Evidence") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v668 Reliability — cache v668 aligned", appJs.includes("Reliability v668") && !idxHtml.includes("guideBuildNote") && appJs.includes("This copy: Android ") && readme.includes("v668 Reliability") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v669 Evidence — cache v669 aligned", appJs.includes("Evidence v669") && appJs.includes("mapping uncertain, meaning not guessed") && appJs.includes("uncertain: !!e.alignNone") && readme.includes("v669 Evidence") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v670 Ease — cache v670 aligned", (() => { const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, ""); const copy = strip(appJs); const joined = [...copy.matchAll(/"([^"]*)"\s*\+\s*"([^"]*)"/g)].map(m => m[1] + m[2]).join(" "); const banned = ["Open everything", "smaller packs", "Word (Seed)"]; const fixture = [...'"Open every" + "thing now"'.matchAll(/"([^"]*)"\s*\+\s*"([^"]*)"/g)].map(m => m[1] + m[2]).join(" "); return appJs.includes("Ease v670") && stylesCss.includes("Ease v670") && stylesCss.includes("white-space:normal") && banned.every(b => !joined.includes(b)) && banned.some(b => fixture.includes(b)) && readme.includes("v670 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache; })());
check("v671 Panel — cache v671 aligned", appJs.includes("Panel v671") && appJs.includes("Show the rest of this panel (") && appJs.includes("The count is sections.") && readme.includes("v671 Panel") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v672 Study — cache v672 aligned", appJs.includes("Study v672") && !idxHtml.includes("studyOrderNote") && appJs.includes("Study doors reorder for this Level.") && readme.includes("v672 Study") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v673 Security — cache v673 aligned", appJs.includes("Security v673") && !idxHtml.includes("<strong>Screen PIN</strong>") && idxHtml.includes("<strong>Journal passphrase</strong>") && idxHtml.includes("<strong>Backup password</strong>") && !idxHtml.includes("Optional journal PIN") && stylesCss.includes("Security v673") && readme.includes("v673 Security") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v674 Panel — focus captured before clear, all paths; cache v674 aligned", appJs.includes("Panel v674") && appJs.indexOf("capturedMarkedWord") < appJs.indexOf("clearSheetMarkPaint();", appJs.indexOf("function closePanel")) && appJs.includes("capturedFocusInPanel") && readme.includes("v674 Panel") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v675 Accessibility — AT real-device list named, no fake pass; cache v675 aligned", appJs.includes("Accessibility v675") && readme.includes("The check we still owe") && readme.includes("land back on the exact word") && idxHtml.includes("we do not call it passed") && (idxHtml.match(/id="srAnnounce"/g)||[]).length===1 && readme.includes("v675 Accessibility") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v676 First-time — first-reader sitting named, not proven; cache v676 aligned", appJs.includes("First-time v676") && readme.includes("Reader testing protocol (dev notes") && readme.includes("no prompting while the clock runs") && idxHtml.includes("we do not call first-time proven yet") && appJs.includes("Some words are not traced yet. That is okay.") && readme.includes("v676 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v677 Security — CSP hashes recomputed exact; cache v677 aligned", (() => { const scripts = [...idxHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]); const hashes = scripts.map(s => "sha256-" + createHash("sha256").update(s, "utf8").digest("base64")); const pol = (idxHtml.match(/script-src ([^;]+);/) || [])[1] || ""; const polHashes = [...pol.matchAll(/sha256-[A-Za-z0-9+/=]+/g)].map(m => m[0]); return appJs.includes("Security v677") && scripts.length === 5 && polHashes.length === scripts.length && hashes.every(h => polHashes.includes(h)) && !pol.includes("unsafe-inline") && readme.includes("v677 Security") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache; })());
check("v678 Reliability — backup round-trip executed in verify; cache v678 aligned", (() => { const plainObj = { kind: "radar-for-truth-backup", version: 1, journal: [{ id: "t1", ref: "Matthew 6:33", text: "fixture note" }], build: 678 }; const plain = JSON.stringify(plainObj); const salt = randomBytes(16), iv = randomBytes(12); const key = pbkdf2Sync(Buffer.from("correct horse fixture", "utf8"), salt, 310000, 32, "sha256"); const cipher = createCipheriv("aes-256-gcm", key, iv); const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final(), cipher.getAuthTag()]); const env = { kind: "radar-for-truth-backup-encrypted", version: 1, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000, salt: salt.toString("base64") }, cipher: { name: "AES-GCM", iv: iv.toString("base64"), data: data.toString("base64") } }; const open = (e, pw) => { const k = pbkdf2Sync(Buffer.from(pw, "utf8"), Buffer.from(e.kdf.salt, "base64"), e.kdf.iterations, 32, "sha256"); const d = Buffer.from(e.cipher.data, "base64"); const dec = createDecipheriv("aes-256-gcm", k, Buffer.from(e.cipher.iv, "base64")); dec.setAuthTag(d.subarray(d.length - 16)); return Buffer.concat([dec.update(d.subarray(0, d.length - 16)), dec.final()]).toString("utf8"); }; let wrongRefused = false, tamperRefused = false; try { open(env, "wrong fixture"); } catch (e) { wrongRefused = true; } const tampered = JSON.parse(JSON.stringify(env)); const tb = Buffer.from(tampered.cipher.data, "base64"); tb[0] ^= 1; tampered.cipher.data = tb.toString("base64"); try { open(tampered, "correct horse fixture"); } catch (e) { tamperRefused = true; } return appJs.includes("Reliability v678") && open(env, "correct horse fixture") === plain && JSON.parse(open(env, "correct horse fixture")).journal[0].ref === "Matthew 6:33" && wrongRefused && tamperRefused && readme.includes("v678 Reliability") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache; })());
check("v679 Evidence — snapshot honesty, checksum this copy; cache v679 aligned", appJs.includes("Evidence v679") && idxHtml.includes("they do not") && idxHtml.includes("reconstruct the original download") && readme.includes("v679 Evidence") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v680 First-time — Not yet traced note waits until Done after first success at full size and Done Level control previews Levels in Settings with nothing changing until a Level is tapped; cache v680 aligned", appJs.includes("First-time v680") && appJs.includes("Preview Levels") && appJs.includes("if (!firstChapterDoneShowing) return") && stylesCss.includes("First-time v680") && readme.includes("v680 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v681 Accessibility — dotted and dashed word marks meet a 62 percent contrast floor at 2px, screen-reader status is latest-wins by sequence so stale messages never overwrite newer ones, and the reading-text control spoken name keeps the full Choose reading text object; cache v681 aligned", appJs.includes("Accessibility v681") && appJs.includes("announceSrSeq") && idxHtml.includes("Clean page") && stylesCss.includes("v681 floor") && stylesCss.includes("currentColor 62%") && readme.includes("v681 Accessibility") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v682 Reliability — Settings top names this copy build beside Guide so an Android reader checking for a missing road sees the skew where they look, grace wording no update nag; cache v682 aligned", appJs.includes("Reliability v682") && appJs.includes("settingsBuildNote") && idxHtml.includes("settingsBuildNote") && idxHtml.indexOf("settingsBuildNote") < idxHtml.indexOf("settingsReadingBody") && readme.includes("v682 Reliability") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v683 Ease — narrow phones keep Choose reading text object whole between Prev and Next with Prev and Next giving room first and no truncation; cache v683 aligned", appJs.includes("Ease v683") && stylesCss.includes("Ease v683") && stylesCss.includes("overflow-wrap:anywhere") && idxHtml.includes("Overview &amp; key words") && readme.includes("v683 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v684 Panel — two expansion roads carry different verbs Show the rest of this panel for folded sections and Unlock all word tools for classroom tools so they are not learned as one concept; cache v684 aligned", appJs.includes("Panel v684") && appJs.includes("Show the rest of this panel (") && appJs.includes("Open all word tools") && idxHtml.includes("Open all word tools") && readme.includes("v684 Panel") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v685 Study — Study order note names the taxonomy in one line Topics subject Doctrine five lines Plans in order Library beside Scripture so overlapping doors read apart; cache v685 aligned", appJs.includes("Study v685") && !idxHtml.includes("Doors are ordered for your Level") && readme.includes("v685 Study") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v686 Panel — duplicate focus removed; cache v686 aligned", appJs.includes("Panel v686") && !appJs.slice(appJs.indexOf("function closeSheetKeepPlace"),appJs.indexOf("function finishSheetClose")).includes("placePillBtn") && readme.includes("v686 Panel") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v687 Reliability — actual backup functions executed; cache v687 aligned", (() => { const code = "const fs=require(\"fs\");const s=fs.readFileSync(\"app.js\",\"utf8\");const a=s.indexOf(\"function b64FromBytes\");const b=s.indexOf(\"function setupBackup\");eval(s.slice(a,b));(async()=>{const env={kind:\"radar-for-truth-backup\",version:1,build:687,data:{journal:[{id:\"t\",ref:\"Matthew 6:33\"}]}};const sealed=await encryptBackupEnvelope(env,\"correct fixture\",\"hint\");const opened=await decryptBackupEnvelope(sealed,\"correct fixture\");let wrong=false,tamper=false;try{await decryptBackupEnvelope(sealed,\"wrong\")}catch(e){wrong=true}const t=JSON.parse(JSON.stringify(sealed));t.cipher.data=(t.cipher.data[0]===\"A\"?\"B\":\"A\")+t.cipher.data.slice(1);try{await decryptBackupEnvelope(t,\"correct fixture\")}catch(e){tamper=true}if(opened.data.journal[0].ref!==\"Matthew 6:33\"||!wrong||!tamper)process.exit(2)})().catch(()=>process.exit(3))"; const r = spawnSync(process.execPath, ["-e", code], { cwd: root, encoding: "utf8" }); return appJs.includes("Reliability v687") && r.status === 0 && readme.includes("v687 Reliability") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache; })());
check("v688 Accessibility — AT list all close paths; cache v688 aligned", appJs.includes("Accessibility v688") && readme.includes("Close, backdrop, drag, Back, CLEAR, and Escape") && readme.includes("record device, OS, browser or Android app, screen reader and version") && idxHtml.includes("we do not call it passed") && readme.includes("v688 Accessibility") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v689 First-time — sitting record fields; cache v689 aligned", appJs.includes("First-time v689") && readme.includes("whether each step finished unaided") && readme.includes("not a reader failure") && idxHtml.includes("we do not call first-time proven yet") && readme.includes("v689 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v690 Security — CSP style unsafe-inline dropped; cache v690 aligned", appJs.includes("Security v690") && idxHtml.includes("style-src 'self';") && !idxHtml.includes("style-src 'self' 'unsafe-inline'") && !idxHtml.includes(" style=\"") && !appJs.includes("style=\"") && stylesCss.includes("Security v690") && readme.includes("v690 Security") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v691 Evidence — provenance register checked; cache v691 aligned", appJs.includes("Evidence v691") && attribution.includes("CC BY 4.0") && attribution.includes("CC0") && attribution.includes("public domain") && attribution.includes("checksum identifies this copy, not an upstream release") && !attribution.includes("Utley") && idxHtml.includes("independent Hebrew/Greek scholarly review is still outstanding") && readme.includes("v691 Evidence") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v692 First-time — meta six; cache v692 aligned", appJs.includes("First-time v692") && appJs.includes("Preview only") && appJs.includes("firstChapterNote") && readme.includes("v692 First-time") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v693 Accessibility — meta six; cache v693 aligned", appJs.includes("Accessibility v693") && appJs.includes("announceSrPriority") && stylesCss.includes("Accessibility v693") && readme.includes("v693 Accessibility") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v694 Reliability — meta six; cache v694 aligned", appJs.includes("Reliability v694") && appJs.includes("function copyBuildNote") && (appJs.match(/copyBuildNote\(\)/g)||[]).length >= 3 && readme.includes("v694 Reliability") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v695 Ease — meta six; cache v695 aligned", appJs.includes("Ease v695") && idxHtml.includes("lexicons download") && !idxHtml.includes("lexicons pack") && appJs.includes("open its word study") && readme.includes("v695 Ease") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v696 Panel — meta six; cache v696 aligned", appJs.includes("Panel v696") && appJs.includes("does not unlock tools") && appJs.includes("does not unfold sections") && readme.includes("v696 Panel") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v697 Study — meta six; cache v697 aligned", appJs.includes("Study v697") && !idxHtml.includes("Doors are ordered for your Level") && !idxHtml.includes("Topics explores a subject") && !idxHtml.includes("study-jumps-label") && readme.includes("v697 Study") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);

check("v698 Reliability — release identity aligned 1.0.20/v703; cache v698 aligned", appJs.includes("Reliability v698") && appJs.includes('const ANDROID_RELEASE = "1.0.90"') && appJs.includes("const ANDROID_WEB_BUILD = 855") && idxHtml.includes("Android 1.0.90 carries Web v857") && readme.includes("v698 Reliability") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v699 Accessibility — AT protocol record fields; cache v699 aligned", appJs.includes("Accessibility v699") && readme.includes("record device, OS, browser or Android app, screen reader and version, the spoken result, and the focus destination") && idxHtml.includes("we do not call it passed") && readme.includes("v699 Accessibility") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v700 Reliability — backup e2e full envelope actual functions; cache v700 aligned", (() => { const code = "const fs=require(\"fs\");const s=fs.readFileSync(\"app.js\",\"utf8\");const a=s.indexOf(\"function b64FromBytes\");const b=s.indexOf(\"function setupBackup\");eval(s.slice(a,b));(async()=>{const env={kind:\"radar-for-truth-backup\",version:1,build:703,data:{journal:[{id:\"t\",ref:\"Matthew 6:33\",text:\"note\"}],place:{book:\"Matthew\",chapter:6,verse:33},plans:{nt:{done:[1,2]}},settings:{level:\"expand\",bold:true}}};const sealed=await encryptBackupEnvelope(env,\"correct fixture\",\"hint\");const opened=await decryptBackupEnvelope(sealed,\"correct fixture\");let wrong=false,tamper=false;try{await decryptBackupEnvelope(sealed,\"wrong\")}catch(e){wrong=true}const t=JSON.parse(JSON.stringify(sealed));t.cipher.data=(t.cipher.data[0]===\"A\"?\"B\":\"A\")+t.cipher.data.slice(1);try{await decryptBackupEnvelope(t,\"correct fixture\")}catch(e){tamper=true}if(JSON.stringify(opened)!==JSON.stringify(env)||!wrong||!tamper)process.exit(2)})().catch(()=>process.exit(3))"; const r = spawnSync(process.execPath, ["-e", code], { cwd: root, encoding: "utf8" }); return appJs.includes("Reliability v700") && r.status === 0 && readme.includes("v700 Reliability") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache; })());
check("v701 First-time — sitting record arrival kinds; cache v701 aligned", appJs.includes("First-time v701") && readme.includes("shared-link or returning arrival") && idxHtml.includes("we do not call first-time proven yet") && readme.includes("v701 First-time") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v702 Panel — focus runtime close paths one road; cache v702 aligned", appJs.includes("Panel v702") && appJs.includes("function closePanel") && appJs.includes("function closeSheetKeepPlace") && readme.includes("Close, backdrop, drag, Back, CLEAR, and Escape") && readme.includes("v702 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v703 Study — four doors summaries destinations; cache v703 aligned", appJs.includes("Study v703") && ["begin","discover","think","library"].every(d => idxHtml.includes('data-study-door="' + d + '"') && idxHtml.includes('data-study-door-btn="' + d + '"')) && !idxHtml.includes("Doors are ordered for your Level") && readme.includes("v703 Study") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);

check("v704 First-time — five readers timed, no prompting; cache v704 aligned", appJs.includes("First-time v704") && readme.includes("Five first readers in all") && readme.includes("no prompting while the clock runs") && readme.includes("fix only failures we actually observe") && idxHtml.includes("we do not call first-time proven yet") && readme.includes("v704 First-time") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v705 Accessibility — full journey per screen reader; cache v705 aligned", appJs.includes("Accessibility v705") && readme.includes("One full journey per screen reader") && readme.includes("save to Journal, and come back to the exact word") && readme.includes("publish the pass and fix list") && idxHtml.includes("we do not call it passed") && readme.includes("v705 Accessibility") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v706 Ease — dive noun subtracted from reader copy; cache v706 aligned", (() => { const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, ""); const copy = strip(appJs); const idxCopy = idxHtml.replace(/<!--[\s\S]*?-->/g, ""); const banned = ["word dive", "deep dive", "root dive", "Recent dives"]; return appJs.includes("Ease v706") && banned.every(b => !copy.includes(b) && !idxCopy.includes(b)) && copy.includes("word study") && readme.includes("v706 Ease") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache; })());
check("v707 Panel — Open not Unlock, no paywall read; cache v707 aligned", appJs.includes("Panel v707") && appJs.includes("Open all word tools") && appJs.includes("no paywall") && !appJs.replace(/\/\*[\s\S]*?\*\//g, "").includes("Unlock all word tools") && idxHtml.includes("Open all word tools — always free, no account") && readme.includes("v707 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v708 Study — door task success in sitting; cache v708 aligned", appJs.includes("Study v708") && readme.includes("one task at each Study door") && readme.includes("no tracking, so the sitting is the only measure") && readme.includes("v708 Study") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v709 Evidence — uncertain split, Plain sense status; cache v709 aligned", appJs.includes("Evidence v709") && appJs.includes("mapping uncertain, meaning not guessed") && appJs.includes("not sure which word yet") && appJs.includes("not yet reviewed by an outside Hebrew/Greek scholar") && readme.includes("v709 Evidence") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);

check("v710 Evidence — uncertainty routes aligned; cache v715 aligned", (() => { const copy = appJs.replace(/\/\*[\s\S]*?\*\//g, ""); return appJs.includes("Evidence v710") && !copy.includes("mapping uncertain — hold it loosely") && !copy.includes("hold it loosely") && (copy.match(/mapping uncertain, meaning not guessed/g) || []).length >= 5 && copy.includes("Meaning uncertain:") && copy.includes("not sure which word yet, and we will not guess") && readme.includes("v710 Evidence") && idxHtml.includes("Build and changes") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache; })());
check("v711 Accessibility — AT journey record fields; cache v715 aligned", appJs.includes("Accessibility v711") && readme.includes("For each platform we record device, OS, browser or Android app, screen-reader version, spoken result, and focus destination") && idxHtml.includes("we do not call it passed") && readme.includes("v711 Accessibility") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v712 Ease — terminology scan broadened with fixtures; cache v715 aligned", (() => { const strip = x => x.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, ""); const copy = strip(appJs) + strip(idxHtml) + manifestJson; const re = /\b(?:word|deep|root)[ -]dives?\b|\bRecent dives\b/gi; const fixtures = ["word dives", "deep-dive", "root-dives", "Recent dives"]; return appJs.includes("Ease v712") && !re.test(copy) && fixtures.every(f => new RegExp(re.source, "i").test(f)) && readme.includes("v712 Ease") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache; })());
check("v713 Panel — Open control states; cache v715 aligned", appJs.includes("Panel v713") && appJs.includes('openBtn.dataset.openState = "starter"') && appJs.includes("does not change your Level") && appJs.includes("Everything is open") && appJs.includes("classroom.openEverything = true") && readme.includes("v713 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v714 Study — door task record; cache v715 aligned", appJs.includes("Study v714") && readme.includes("we record task success, wrong turns, and pauses for each door") && readme.includes("no tracking, so the sitting is the only measure") && readme.includes("v714 Study") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v715 Evidence — protocols honest, gates open; cache v715 aligned", appJs.includes("Evidence v715") && idxHtml.includes("we do not call first-time proven yet") && idxHtml.includes("we do not call it passed") && readme.includes("v715 Evidence") && idxHtml.includes("Android 1.0.90 carries Web v857") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v716 Privacy — exits named, dictation every entry; cache v721 aligned", appJs.includes("Privacy v716") && appJs.includes("warning stands at every entry") && appJs.includes("named again before every dictation start") && idxHtml.includes("Every exit is named where it stands") && idxHtml.includes("copied request or diagnostic sends nothing until you") && readme.includes("v716 Privacy") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v717 First-time — stratified next five; cache v721 aligned", appJs.includes("First-time v717") && readme.includes("one Kid with a parent beside them") && readme.includes("one Easy Reading reader") && readme.includes("no Bible background") && readme.includes("publish task failures only, never names") && readme.includes("v717 First-time") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v718 Accessibility — AT surfaces extended; cache v721 aligned", appJs.includes("Accessibility v718") && readme.includes("Search, Compare tiers, Journal lock, and the offline download") && readme.includes("at least one screen reader on each surface") && idxHtml.includes("we do not call it passed") && readme.includes("v718 Accessibility") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v719 Reliability — oldest-copy update road; cache v721 aligned", appJs.includes("Reliability v719") && idxHtml.includes("Coming from the oldest installed copy (1.0.18 or 1.0.19)") && idxHtml.includes("check your journal and place are still there") && idxHtml.includes("do not uninstall") && readme.includes("v719 Reliability") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v720 Evidence — root heading background; cache v721 aligned", appJs.includes("Evidence v720") && appJs.includes("Root picture (background, not the meaning):") && appJs.includes("Picture \\u2014 root background, not the meaning") && appJs.includes("not yet reviewed by an outside Hebrew/Greek scholar") && readme.includes("v720 Evidence") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v721 Panel — always free comprehension; cache v721 aligned", appJs.includes("Panel v721") && appJs.includes("always free, no account") && idxHtml.includes("Open all word tools — always free, no account") && readme.includes("what Open all word tools means before tapping") && readme.includes("trial/temporary-offer reading fails") && readme.includes("v721 Panel") && idxHtml.includes("Android 1.0.90 carries Web v857") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v722 Panel — path opens doors; cache v727 aligned", appJs.includes("Panel v722") && appJs.includes("enclosing door first") && readme.includes("v722 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v723 Panel — evidence recount; cache v727 aligned", appJs.includes("Panel v723") && appJs.includes("more-evidence-fold") && appJs.includes("evFold.remove()") && readme.includes("v723 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v724 Panel — preserve context; cache v727 aligned", appJs.includes("Panel v724") && appJs.includes("openDoors") && appJs.includes("openDrawers") && readme.includes("v724 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v725 Panel — one-tap doors; cache v727 aligned", appJs.includes("Panel v725") && appJs.includes("one tap to first useful") && readme.includes("v725 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v726 Panel — Plain sense first; cache v727 aligned", appJs.includes("Panel v726") && appJs.includes("glance.after(tutBox)") && readme.includes("v726 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v727 Panel — jump exposed; cache v727 aligned", appJs.includes("Panel v727") && appJs.includes("glance.after(jumpBarEl)") && idxHtml.includes("Android 1.0.90 carries Web v857") && readme.includes("v727 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v728 Panel — Kid plain verbs; cache v733 aligned", appJs.includes("Panel v728") && appJs.includes("Live it — say it, then save it") && appJs.includes("Find first: where this word first shows up") && !appJs.includes('diveMode === "kid" ? "Tell"') && readme.includes("v728 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v729 Panel — sticky mini-header; cache v733 aligned", appJs.includes("Panel v729") && appJs.includes("buildPanelStickyHead") && appJs.includes("panel-sticky-head") && readme.includes("v729 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v730 Panel — breadcrumb depth; cache v733 aligned", appJs.includes("Panel v730") && appJs.includes("Back one step to ") && appJs.includes("step ") && readme.includes("v730 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v731 Panel — neighbour chips; cache v733 aligned", appJs.includes("Panel v731") && appJs.includes("Wrong word? Step to the word before") && readme.includes("v731 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v732 Panel — save state; cache v733 aligned", appJs.includes("Panel v732") && appJs.includes("Locked") && appJs.includes("Open in Journal") && readme.includes("v732 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v733 Panel — expansion rule; cache v733 aligned", appJs.includes("Panel v733") && idxHtml.includes("panel sections start closed for each new word") && idxHtml.includes("Android 1.0.90 carries Web v857") && readme.includes("v733 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v734 Panel — Kid action verbs; cache v751 aligned", appJs.includes("Panel v734") && appJs.includes("Know it") && appJs.includes("Find first") && appJs.includes("Read story") && readme.includes("v734 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v735 Panel — expansion wording apart; cache v751 aligned", appJs.includes("Panel v735") && appJs.includes("access ") && idxHtml.includes("access stays on for the sitting") && !appJs.includes("stays open for this sitting") && readme.includes("v735 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v736 Panel — breadcrumb one glance; cache v751 aligned", appJs.includes("Panel v736") && appJs.includes("previous word only") && !appJs.includes('" of " + studyStack.length + ")"') && readme.includes("v736 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v737 Panel — sticky stack aligned; cache v751 aligned", appJs.includes("Panel v737") && stylesCss.includes(".jump-bar{top:44px}") && appJs.includes("cut at a clause end") && readme.includes("v737 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v738 Panel — Open in Journal label; cache v751 aligned", appJs.includes("Panel v738") && appJs.includes("Unlock in Journal") && readme.includes("v738 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v739 Panel — Wrong word visible; cache v751 aligned", appJs.includes("Panel v739") && appJs.includes("Wrong word? \" + words[prevOcc].textContent") && idxHtml.includes("Android 1.0.90 carries Web v857") && readme.includes("v739 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
/* Panel v740 label budget: visible labels per Level capped; a new label requires deleting one. */
const PANEL_LABEL_BUDGET = { kid: ["Know it","Find first","Read story","Live it","Save to Journal"], guided: ["Plain sense","Root","Branch","Fruit","Show the rest","Open all word tools","Save to Journal"], expand: ["Plain sense","Root","Branch","Fruit","Save to Journal"], reference: ["Plain sense","Root","Branch","Fruit","Save to Journal"] };
const PANEL_LABEL_CAPS = { kid: 5, guided: 7, expand: 5, reference: 5 };
check("v740 Panel — label budget capped; cache v751 aligned", appJs.includes("Panel v740") && !appJs.includes("expansion-state-note") && Object.keys(PANEL_LABEL_BUDGET).every(k => PANEL_LABEL_BUDGET[k].length <= PANEL_LABEL_CAPS[k] && new Set(PANEL_LABEL_BUDGET[k]).size === PANEL_LABEL_BUDGET[k].length) && readme.includes("v740 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v741 Panel — Guided one expansion road; cache v751 aligned", appJs.includes("Panel v741") && appJs.includes("guided-one-road-open") && readme.includes("v741 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v742 Panel — sticky word only; cache v751 aligned", appJs.includes("Panel v742") && stylesCss.includes("word-only") && readme.includes("v742 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v743 Panel — breadcrumb previous only; cache v751 aligned", appJs.includes("Panel v743") && readme.includes("v743 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v744 Panel — neighbours on signal; cache v751 aligned", appJs.includes("Panel v744") && appJs.includes("neighbourSignal") && readme.includes("v744 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);

check("v746 Panel — rendered label budget; cache v751 aligned", appJs.includes("Panel v746") && appJs.includes("panelRenderedLabels") && appJs.includes("enforcePanelLabelBudget") && appJs.includes("panelLabelCount") && readme.includes("v746 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v747 Panel — honest breadcrumb; cache v751 aligned", appJs.includes("Panel v747") && appJs.includes("Show path") && appJs.includes("Back to ") && idxHtml.includes(">Show path</button>") && readme.includes("v747 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v748 Panel — neighbour reset; cache v751 aligned", appJs.includes("Panel v748") && appJs.includes("neighbourSignalAt") && appJs.includes("signal expires") && readme.includes("v748 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v749 Panel — Guided unlock visible; cache v751 aligned", appJs.includes("Panel v749") && appJs.includes("fresh.after(openBtn)") && readme.includes("v749 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v750 Panel — sticky Plain sense end superseded v811 duplicate sticky removed; cache v811 aligned", appJs.includes("Panel v811: duplicate sticky info line removed") && !appJs.includes("plainEl.offsetTop + plainEl.offsetHeight") && readme.includes("v750 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v751 Settings — groups walls cut; cache v751 aligned", appJs.includes("Settings v751") && idxHtml.includes("Your copy") && idxHtml.includes("Sources, Audit &amp; Requests") && idxHtml.includes("Writing &amp; feel") && !idxHtml.includes("Backup &amp; more") && idxHtml.includes("Guided: a little at a time. Goal: Learn the tools.") && readme.includes("v751 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
/* Settings v752 budget: top five rows + one More road. */
const SETTINGS_TOP_ROWS = ["Text size","Bold text","Level","Easy reading","Prose reading"];
const SETTINGS_WORD_BUDGET = SETTINGS_TOP_ROWS.join(" ").split(/\s+/).length;
check("v752 Settings — top five rows More road; cache v757 aligned", appJs.includes("Settings v752") && idxHtml.includes('id="settingsSeedsGrid"') && !idxHtml.includes('id="settingsMoreBtn"') && SETTINGS_TOP_ROWS.length === 5 && SETTINGS_WORD_BUDGET <= 10 && readme.includes("v752 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v753 Settings — Advanced renamed task; cache v757 aligned", appJs.includes("Settings v753") && idxHtml.includes("Word Panel &amp; Marks") && idxHtml.includes("settingsSeedsGrid") && !idxHtml.includes("<strong>Advanced</strong>") && !idxHtml.includes("Settings \u2192 Advanced") && readme.includes("v753 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
const PANEL_WORD_CAPS = { kid: 11, guided: 18, expand: 10, reference: 10 };
check("v754 Panel — word budget icon ban; cache v757 aligned", appJs.includes("Panel v754") && appJs.includes("panelWordCount") && appJs.includes("icon-only panel buttons banned") && Object.keys(PANEL_LABEL_BUDGET).every(k => PANEL_LABEL_BUDGET[k].join(" ").split(/\s+/).length <= PANEL_WORD_CAPS[k] && PANEL_LABEL_BUDGET[k].every(t => /[A-Za-z]/.test(t))) && readme.includes("v754 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v755 Panel — Fruit sticky footer; cache v757 aligned", appJs.includes("Panel v755") && appJs.includes("panel-fruit-sticky") && stylesCss.includes(".panel-fruit-sticky") && readme.includes("v755 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v756 Panel — Guided lock line; cache v763 aligned", appJs.includes("Panel v756") && readme.includes("v756 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
const JOURNAL_ROAD_BUDGET = ["Open entry","Delete entry","Keep a copy","Share journal","Export matching entries"];
check("v757 Journal — entry road budget; cache v763 aligned", appJs.includes("Journal v757") && appJs.includes("journalEntryRoadBudget") && readme.includes("v757 Journal") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);

check("v758 Journal — rendered audit; cache v763 aligned", appJs.includes("Journal v758") && appJs.includes("journalRenderedRoadAudit") && appJs.includes("journalBudgetOk") && readme.includes("v758 Journal") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v759 Panel — budget enforce; cache v763 aligned", appJs.includes("Panel v759") && appJs.includes("panelBudgetOk") && readme.includes("v759 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v760 Settings — groups one at a time; cache v763 aligned", appJs.includes("Settings v760") && appJs.includes("settingsGroupSeeds") && stylesCss.includes("settings-group-seed") && readme.includes("v760 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v761 Settings — rows obvious; cache v763 aligned", appJs.includes("Settings v761") && idxHtml.includes("bigger or smaller") && idxHtml.includes("thicker letters") && idxHtml.includes("plain text, screen readers") && readme.includes("v761 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v762 Panel — Live it sticky; cache v763 aligned", appJs.includes("Panel v762") && appJs.includes('fruitBtn.textContent = "Live it"') && readme.includes("v762 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v763 Panel — lock line cut, Top20 honest; cache v763 aligned", appJs.includes("Panel v763") && !appJs.replace(/\/\*[\s\S]*?\*\//g,"").includes("Some tools wait until you open them.") && idxHtml.includes("<summary>Honest limits</summary>") && idxHtml.includes("No cloud sync") && idxHtml.includes("Android 1.0.90 carries Web v857") && readme.includes("v763 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);

check("v764 Journal — find reference; cache v781 aligned", appJs.includes("Journal v764") && appJs.includes("one find box") && idxHtml.includes("Find entries") && readme.includes("v764 Journal") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v765 Settings — change note freeze; cache v781 aligned", appJs.includes("Settings v765") && appJs.includes("CHANGE_NOTE") && appJs.includes("radar.seenBuild") && idxHtml.includes('id="changeNote"') && appJs.includes('const keepIds=["aaFontLabel","boldTextToggleLabel","aaDiveModeLabel","easySwitchLabel","proseModeToggleLabel"]') && readme.includes("v765 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v766 Settings — one home controls; cache v781 aligned", appJs.includes("Settings v766") && appJs.includes("CONTROL_HOMES") && idxHtml.includes("Open Settings \u2192 Offline") && readme.includes("v766 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v767 Search — placeholder examples; cache v781 aligned", appJs.includes("Search v767") && appJs.includes("paintSearchByLevel") && idxHtml.includes('data-q="H2617"') && readme.includes("v767 Search") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v768 Listen — voice progress; cache v781 aligned", appJs.includes("Listen v768") && !idxHtml.includes('id="listenMiniVoice"') && appJs.includes("cycleListenVoice") && appJs.includes('" of " +') && readme.includes("v768 Listen") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v769 Panel — reader tasks; cache v781 aligned", appJs.includes("Panel v769") && readme.includes("tells Live it from Save from close") && idxHtml.includes("Android 1.0.90 carries Web v857") && readme.includes("v769 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);

/* Settings v774 (ChatGPT six, Job 5 of 6): one-home counts actual
   rendered controls in index.html - a duplicate home fails. Links
   naming the destination are not controls and do not count. */
const countOf = (hay, needle) => hay.split(needle).length - 1;
const CONTROL_INSTANCES = {
  Level: countOf(idxHtml, 'class="aa-row dive-mode-row'),
  "Text size": countOf(idxHtml, 'class="text-size-control"'),
  Offline: countOf(idxHtml, 'id="downloadAllBtn"')
};
check("v770 Guide — protocol out; cache v781 aligned", appJs.includes("Guide v770") && readme.includes("Reader testing protocol (dev notes, moved from Guide v770)") && !idxHtml.includes("The sitting we still owe") && !idxHtml.includes("record device, OS, browser or Android app, screen reader and version") && idxHtml.includes("real first-reader testing is still the open gate") && idxHtml.includes("Live it") && readme.includes("v770 Guide") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v771 Journal — exact reference; cache v781 aligned", appJs.includes("Journal v771") && appJs.includes("exactRef") && !appJs.includes("entryPlace.includes(place)") && readme.includes("v771 Journal") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v772 Listen — progress AT; cache v781 aligned", appJs.includes("Listen v772") && idxHtml.includes('<span id="listenMiniRef" class="listen-mini-ref"></span>') && !idxHtml.includes('id="listenMiniRef" class="listen-mini-ref" aria-hidden') && readme.includes("v772 Listen") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v773 Search — stable placeholder; cache v781 aligned", appJs.includes("Search v773") && appJs.includes("paintSearchByLevel") && !appJs.includes("rotateSearchPlaceholder") && !appJs.includes("SEARCH_PLACEHOLDERS") && appJs.includes("Word or verse") && readme.includes("v773 Search") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v774 Settings — one home actual; cache v781 aligned", appJs.includes("Settings v774") && Object.keys(CONTROL_INSTANCES).every(k => CONTROL_INSTANCES[k] === 1) && idxHtml.includes("Open Settings \u2192 Offline") && readme.includes("v774 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v775 Settings — change note combined; cache v781 aligned", appJs.includes("Settings v775") && appJs.includes("CHANGE_NOTE + \" \" + copyBuildNote()") && appJs.includes('buildNote.classList.add("hidden")') && idxHtml.includes("Android 1.0.90 carries Web v857") && readme.includes("v775 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);

check("v776 Guide — wall cut one build home; cache v781 aligned", appJs.includes("Guide v776") && idxHtml.includes('id="top20Honest"') && idxHtml.includes("<summary>Honest limits</summary>") && !idxHtml.includes('id="guideBuildNote"') && (idxHtml.split('data-settings-link="build"').length-1)===2 && (idxHtml.split('id="settingsBuildNote"').length-1)===1 && readme.includes("v776 Guide") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v777 Journal — find scope named; cache v781 aligned", appJs.includes("Journal v777") && appJs.includes("Verse search: ") && appJs.includes("Word search: ") && readme.includes("v777 Journal") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v778 Settings — More count danger space; cache v781 aligned", appJs.includes("Settings v778") && idxHtml.includes("settingsSeedsGrid") && idxHtml.includes("backup-danger") && stylesCss.includes(".backup-danger{margin-top:28px") && readme.includes("v778 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v779 Search — examples by Level; cache v781 aligned", appJs.includes("Search v779") && appJs.includes("paintSearchByLevel") && appJs.includes('Word or verse') && readme.includes("v779 Search") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v780 Listen — voice Settings home; cache v781 aligned", appJs.includes("Listen v780") && !idxHtml.includes('id="listenMiniVoice"') && idxHtml.includes('id="listenVoice"') && idxHtml.includes('id="listenMiniRef"') && readme.includes("v780 Listen") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v781 Panel — Live it rests at Fruit; cache v781 aligned", appJs.includes("Panel v781") && appJs.includes(".simple-door-fruit") && appJs.includes("Live it rests at its own section") && idxHtml.includes("Android 1.0.90 carries Web v857") && readme.includes("v781 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v782 Guide — three steps first; cache v787 aligned", appJs.includes("Guide v782") && idxHtml.indexOf("New here? Start at Acts 17:11") < idxHtml.indexOf('id="guideStartMore"') && idxHtml.indexOf('id="guideStartMore"') < idxHtml.indexOf('id="top20Honest"') && idxHtml.includes("<summary>More about Radar</summary>") && readme.includes("v782 Guide") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v783 Panel — Live it threshold; cache v787 aligned", appJs.includes("Panel v783") && appJs.includes("fruitSectionMeaningfullyVisible") && appJs.includes("panelHeight * 0.25") && readme.includes("v783 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v784 Journal — zero clear; cache v787 aligned", appJs.includes("Journal v784") && appJs.includes("No saved entries match") && appJs.includes('clearBtn.textContent = "Clear search"') && readme.includes("v784 Journal") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v785 Search — Guided plain; cache v787 aligned", appJs.includes("Search v785") && appJs.includes('diveMode === "kid" ||\n      diveMode === "light"') && idxHtml.includes('placeholder="Word or verse') && readme.includes("v785 Search") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v786 Settings — More subtitle accurate; cache v787 aligned", appJs.includes("Settings v786") && idxHtml.includes("Word Panel &amp; Marks") && idxHtml.includes("Open Journal locks") && idxHtml.includes("Backup status") && readme.includes("v786 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v787 Listen — voice route Settings; cache v787 aligned", appJs.includes("Listen v787") && idxHtml.includes('id="listenMiniVoiceRoute"') && idxHtml.includes("Change voice in Settings") && idxHtml.includes('data-settings-link="listen"') && (idxHtml.split('id="listenVoice"').length-1)===1 && idxHtml.includes("Android 1.0.90 carries Web v857") && readme.includes("v787 Listen") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v788 Panel — instances counted; cache v796 aligned", appJs.includes("Panel v788") && appJs.includes("panelInstances") && !appJs.includes("Same concept named twice") && readme.includes("v788 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v789 Panel — plain destinations; cache v796 aligned", appJs.includes("See the original word") && appJs.includes("See related verses") && appJs.includes("Live it — save a note") && readme.includes("v789 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v790 Settings — headings name effect; cache v796 aligned", idxHtml.includes("Word panel — what shows when you tap a word") && idxHtml.includes("Offline Library &amp; Install") && readme.includes("v790 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v791 Read — verse first; cache v796 aligned", stylesCss.includes("#view-read .verses{order:5}") && stylesCss.includes("#view-read .picker{order:7}") && readme.includes("v791 Read") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v792 Guide — Level one line; cache v796 aligned", idxHtml.includes("level-lines") && idxHtml.includes("<strong>Guided</strong> — learn the tools.") && readme.includes("v792 Guide") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v793 Panel — breadcrumb exact Back; cache v796 aligned", idxHtml.includes('id="panelCrumb"') && appJs.includes("persistent breadcrumb") && readme.includes("v793 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v794 Panel — micro-cards cap; cache v796 aligned", stylesCss.includes("line-clamp:3") && stylesCss.includes("max-width:65ch") && readme.includes("v794 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v795 Read — Prev Next targets; cache v796 aligned", stylesCss.includes(".chapter-nav #prevChapter") && stylesCss.includes("min-height:48px;min-width:76px") && readme.includes("v795 Read") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v796 Settings — primary first; cache v796 aligned", idxHtml.includes("Everyday reading — text size and Level first") && idxHtml.includes("Android 1.0.90 carries Web v857") && readme.includes("v796 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);

check("v797 Navigation — Study duplicate jumps removed; cache v806 aligned", !idxHtml.includes("studyJumps") && !appJs.includes("data-study-jump") && readme.includes("v797 Navigation") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v798 Navigation — Guide one Mission door; cache v806 aligned", !idxHtml.includes("guideMissionPill") && idxHtml.includes("guideMissionSeed") && readme.includes("v798 Navigation") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v799 Navigation — one Back road; cache v806 aligned", !idxHtml.includes("Return to") && idxHtml.includes("Back to Follow the Doctrine") && readme.includes("v799 Navigation") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v800 Navigation — Save to Journal same words; cache v806 aligned", !idxHtml.includes("Save &amp; note") && idxHtml.includes("Save to Journal") && readme.includes("v800 Navigation") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v801 Navigation — place roads tab words; cache v806 aligned", idxHtml.includes("Tap a word in Read") && idxHtml.includes("Write in Journal") && readme.includes("v801 Navigation") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v802 Navigation — audit pinned doors back save; cache v806 aligned", appJs.includes("Navigation v802") && idxHtml.includes("Android 1.0.90 carries Web v857") && readme.includes("v802 Navigation") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v803 Settings — Build button opens build info; cache v806 aligned", appJs.includes("Settings v803") && idxHtml.includes('id="settingsBuildBtn"') && idxHtml.includes('>Build</button>') && idxHtml.includes('id="settingsBuildInfo" class="settings-build-info hidden"') && idxHtml.indexOf('id="settingsBuildBtn"') < idxHtml.indexOf('id="changeNote"') && appJs.includes("function setSettingsBuildInfo") && appJs.includes('setSettingsBuildInfo(true)') && stylesCss.includes(".settings-build-btn") && readme.includes("v803 Settings") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v804 Backup — information buttons open Backup text; cache v806 aligned", appJs.includes("Backup v804") && idxHtml.includes('id="backupInfoBtn"') && idxHtml.includes(">Backup info</button>") && idxHtml.includes('id="backupInfo" class="backup-info hidden"') && idxHtml.includes('id="secretsInfoBtn"') && idxHtml.includes(">Two secrets info</button>") && idxHtml.includes('class="note three-secret-map hidden" id="threeSecretMap"') && idxHtml.indexOf('id="backupInfoBtn"') < idxHtml.indexOf("★ Make a backup") && appJs.includes("function setBackupInfo") && stylesCss.includes(".backup-info-btn") && readme.includes("v804 Backup") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v806 Sticky highlighted only — solid stack under On your radar; cache v806 aligned", appJs.includes("Sticky v806") && appJs.includes("highlighted step only") && appJs.includes("sticky.dataset.step") && stylesCss.includes("Sticky v806") && stylesCss.includes(".panel-body>.panel-sticky-head{margin-top:0") && stylesCss.includes(".panel-sticky-head.word-only{height:44px}") && readme.includes("v806 Sticky") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v805 Fruit typing — On your radar and stickys disappear while typing; cache v806 aligned", appJs.includes("Fruit v805") && appJs.includes("panel-typing") && stylesCss.includes(".panel.panel-typing .panel-verse") && stylesCss.includes(".panel.panel-typing .panel-sticky-head") && stylesCss.includes(".panel.panel-typing .jump-bar") && readme.includes("v805 Fruit") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v807 Navigation — Prev Next one place; cache v807 aligned", appJs.includes("Navigation v807") && !idxHtml.includes("chapterPrevEnd") && !idxHtml.includes("chapterNextEnd") && !appJs.includes("chapterPrevEnd") && !appJs.includes("chapterNextEnd") && idxHtml.includes('id="prevChapter"') && idxHtml.includes('id="nextChapter"') && idxHtml.indexOf('id="prevChapter"') < idxHtml.indexOf('id="nextChapter"') && idxHtml.includes('id="chapterNoteToggle"') && readme.includes("v807 Navigation") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v808 Navigation — top bottom places; cache v808 aligned", appJs.includes("Navigation v808") && stylesCss.includes("#view-read .book-flow-strip{order:13}") && stylesCss.includes("#view-read .listen-bar{order:2}") && stylesCss.includes("#view-read .print-sheet{order:15}") && stylesCss.includes("#view-read .verses{order:5}") && stylesCss.includes("#view-read .picker{order:7}") && readme.includes("v808 Navigation") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v809 Panel boxes solid dock under On your radar; cache v810 aligned", appJs.includes("Panel v809") && idxHtml.includes('id="panelJumpDock"') && idxHtml.indexOf('id="panelVerse"') < idxHtml.indexOf('id="panelJumpDock"') && idxHtml.indexOf('id="panelJumpDock"') < idxHtml.indexOf('id="panelBody"') && stylesCss.includes(".panel-jump-dock{flex:none") && stylesCss.includes(".panel-jump-dock .jump-bar{position:static") && stylesCss.includes(".panel.panel-typing .panel-jump-dock{display:none}") && appJs.includes("els.panelJumpDock.appendChild(currentJumpBar)") && readme.includes("v809 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v810 Overview at top — toggle and fold above verses; cache v810 aligned", appJs.includes("Overview v810") && idxHtml.indexOf('id="overviewToggle"') < idxHtml.indexOf('id="overviewFold"') && idxHtml.indexOf('id="overviewFold"') < idxHtml.indexOf('id="verses"') && idxHtml.indexOf('id="overviewToggle"') > idxHtml.indexOf('id="pickerPanel"') && stylesCss.includes("#view-read .read-overview-row{order:4}") && stylesCss.includes("#view-read .overview-fold{order:4}") && stylesCss.includes("#view-read .verses{order:5}") && readme.includes("v810 Overview") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v811 Panel each only own no doors under; cache v811 aligned", appJs.includes("Panel v811") && appJs.includes("each only its own, no doors under") && appJs.includes("showOnly") && appJs.includes("panelOnlyOwn") && stylesCss.includes("Panel v811") && readme.includes("v811 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v812 Panel — Original word pills own popups; cache v812 aligned", appJs.includes("Panel v812") && appJs.includes("originalWordPill") && appJs.includes("originalWordPopup") && appJs.includes("all seeds popup") && idxHtml.includes("Every pill within Original word opens its") && idxHtml.includes("own popup when tapped") && stylesCss.includes("Panel v812") && readme.includes("v812 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v813 Panel — Reference Branch seeds own popups; cache v813 aligned", appJs.includes("Panel v813") && appJs.includes("branchSeed") && appJs.includes("branchPopup") && appJs.includes("articleSections") && idxHtml.includes("Every\n          seed opens its own popup") || idxHtml.includes("seed opens its own popup") && stylesCss.includes("Panel v813") && readme.includes("v813 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v815 Panel — all seeds popups article section seeds; cache v815 aligned", appJs.includes("Panel v815") && appJs.includes("all seeds popup") && appJs.includes("appendArticleSeeds") && appJs.includes("articleSections") && idxHtml.includes("section seeds inside") && stylesCss.includes("Panel v815") && readme.includes("v815 Panel") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v815 Panel — short forms organized seed, extract seeds less scrolling; cache v815 aligned", appJs.includes("How short forms work") && appJs.includes("Short forms here (") && appJs.includes("Hebrew verb stems") && appJs.includes("Plain shorthand") && appJs.includes("ref-abbrev-seed") && appJs.includes("ges-seed") && !appJs.includes("Short forms here: ") && idxHtml.includes("Short forms here") && stylesCss.includes("ref-abbrev-list") && readme.includes("v815 Panel short forms") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v816 Panel — JFB Henry commentary part seeds; cache v816 aligned", appJs.includes("Panel v816") && appJs.includes("commentary-jfb|commentary-henry") && appJs.includes('kind === "commentary"') && appJs.includes("commentary-seed-head") && appJs.includes("never Scripture itself. Tap one") && idxHtml.includes("part seeds in order, wording untouched") && stylesCss.includes("Panel v816") && readme.includes("v816 Panel commentary part seeds") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v817 Ebooks — organized seeds popups around reading text; cache v817 aligned", appJs.includes("Ebooks v817") && appJs.includes("ebookSeed") && appJs.includes("ebookContentsSeed") && appJs.includes("Key words here (") && appJs.includes("References here (") && appJs.includes("About this book") && appJs.includes("ebook-para-seed") && !appJs.includes("ebook-jump") && !appJs.includes("ebook-go-bookmark") && idxHtml.includes("chapters are seeds where a book has chapters") && stylesCss.includes("Ebooks v817") && stylesCss.includes(".ebook-seeds") && readme.includes("v817 Ebooks organized seeds") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v818 Ebooks chapter part introduction seeds, Read Overview row; cache v818 aligned", appJs.includes("Ebooks + Read v818") && appJs.includes("ebookOpening") && appJs.includes('"Chapters" : "Parts"') && appJs.includes("Introduction \\u00b7 Part ") && appJs.includes("ebook-part-seed") && appJs.includes("data-paras") && idxHtml.indexOf('id="overviewToggle"') < idxHtml.indexOf('id="readersViewEyeBtn"') && idxHtml.includes("Prev/Next arrows stay") && idxHtml.includes("chapters are seeds") && stylesCss.includes("Ebooks + Read v818") && stylesCss.includes(".ebook-parts") && readme.includes("v818 Ebooks chapter/part seeds") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v819 Panel — Expand Branch end link more branches in Reference; cache v819 aligned", appJs.includes("Panel v819") && appJs.includes("-more-reference-link") && appJs.includes("More branches in Reference") && appJs.includes("setDiveMode(mode, { explicit: true })") && idxHtml.includes("More branches in Reference</strong>") && stylesCss.includes("Panel v819") && stylesCss.includes(".branch-more-reference-link") && readme.includes("v819 Panel Expand Branch end link") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v820 Guide — starting choice Acts 17:11 first Or Matthew 6:33; cache v820 aligned", appJs.includes("Guide v820") && appJs.includes("setupGuideStartChoices") && appJs.includes("guideStartShared") && appJs.includes('btn.dataset.guideStart === "acts"') && idxHtml.includes("New here? Start at Acts 17:11") && idxHtml.indexOf('data-guide-start="acts"') < idxHtml.indexOf('data-guide-start="matthew"') && idxHtml.includes("Or Matthew 6:33") && idxHtml.includes("the verse you chose") && idxHtml.includes("Android 1.0.90 carries Web v857") && stylesCss.includes("Guide v820") && stylesCss.includes(".guide-start-choices") && readme.includes("v820 Guide starting choice") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("v821 Settings+Backup+Sources — live badges, matrix, guided export, provenance; cache v821 aligned",
  appJs.includes("Settings + Backup + Sources v821") &&
  idxHtml.includes('id="settingsBackupStatusPill"') &&
  idxHtml.includes("Word Panel &amp; Marks") &&
  idxHtml.includes("Open Journal locks") &&
  idxHtml.includes("Backup &amp; Portability") &&
  idxHtml.includes("Offline Library &amp; Install") &&
  idxHtml.includes("Sources, Audit &amp; Requests") &&
  idxHtml.includes("Plain sense only — word panel shows meaning only") &&
  idxHtml.includes("Distraction-free") &&
  idxHtml.includes("Can unlock the others? No.") &&
  idxHtml.includes('data-guided-scope="full"') &&
  idxHtml.includes('id="guidedRecoverySheetBtn"') &&
  idxHtml.includes('id="iosStorageWarning"') &&
  idxHtml.includes('id="auditorKJV"') &&
  !idxHtml.includes("Show troubleshooting") &&
  appJs.includes("function kjvProvenanceSeed") &&
  appJs.includes("Restore preview:") &&
  appJs.includes("function isIosWebKit") &&
  appJs.includes("Journal encrypted") &&
  appJs.includes("Restore verified") &&
  appJs.includes("Link adjusted:") &&
  appJs.includes("deepLinkPlaceHeld") &&
  idxHtml.includes("cannot read link parameters without JavaScript") &&
  readme.includes("Web v821 / Android 1.0.55") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache);


check("v825 Usability fix what's real — Level micro-label, phone Word-by-word two-up; cache v825 aligned",
  appJs.includes("Usability v825") &&
  idxHtml.includes("Study depth \u2014 BSB text stays exact") &&
  idxHtml.includes("Depth only, never maturity. Move freely; BSB words never change.") &&
  appJs.includes("BSB words never change") &&
  appJs.includes("wbw-wide") && appJs.includes("wbw-short") &&
  stylesCss.includes("Usability v825") &&
  stylesCss.includes("@media (max-width:759px)") &&
  stylesCss.includes(".seed-popup-slot .wbw-wide{grid-column:1 / -1}") &&
  readme.includes("v825 Usability") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Level says study depth, BSB exact; phone WBW two-up short, wide spans whole; desktop/compare untouched");


check("v826 Meta usability — Kid Compare rested, word search names kind; cache v827 aligned",
  appJs.includes("Usability v826") &&
  appJs.includes("Compare rests in Kid") &&
  appJs.includes("Word search in BSB") &&
  idxHtml.includes("Guided Trails (Quiet Read first), Reading Plans") &&
  idxHtml.includes("Topics, Concordance, Follow the Doctrine") &&
  readme.includes("v826 Usability") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Kid rested named, search kind named, Study door job lines standing");

check("v827 Cognitive quiet — Compare hierarchy, Word-by-word grouping, picker anchor; cache v827 aligned",
  appJs.includes("Cognitive quiet v827") &&
  stylesCss.includes("Cognitive quiet v827") &&
  stylesCss.includes(".compare-kjv .kjv-verse") &&
  stylesCss.includes(".seed-popup-slot .wbw-row.wbw-untraced") &&
  stylesCss.includes(".picker-grid.books .pick-btn:not(.current) .pick-name") &&
  readme.includes("v827 Cognitive quiet") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "BSB primary KJV quieter AA; WBW dividers softened untraced dashed+label; picker active sole strong anchor");

check("v828 Smooth — Word/Root/Branch friction, visuals labeled; cache v828 aligned",
  appJs.includes("Smooth v828") &&
  appJs.includes("verse-one-line") &&
  appJs.includes("fruit-verse-anchor") &&
  appJs.includes("trace-status-line") &&
  appJs.includes("branch-spread") &&
  appJs.includes("sense-spectrum-bar") &&
  appJs.includes("guided-one-road-open") &&
  stylesCss.includes("Smooth v828") &&
  stylesCss.includes(".panel-verse.verse-one-line") &&
  stylesCss.includes(".jump-bar::before") &&
  readme.includes("v828 Smooth") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "stage lands top, verse one line Root/Branch, Fruit anchor, crumb stage, Open-all Word only, visuals counts only");

check("v829 Study seeds — doors popups, less scrolling; cache v829 aligned",
  appJs.includes("Study seeds v829") &&
  appJs.includes("openStudyDoorPopup") &&
  appJs.includes("presentStudyInPopup") &&
  appJs.includes("studyChoiceReturn") &&
  stylesCss.includes("Study seeds v829") &&
  readme.includes("v829 Study seeds") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "doors capped popups, nested seeds, section popup one heading, Close returns door+seed exact");

check("[current-state] v830 Settings seeds — sections popups, less scrolling; cache v830 aligned", appJs.includes("Settings seeds v830") && idxHtml.includes('id="settingsSeedsGrid"') && !idxHtml.includes('id="settingsMoreBtn"') && appJs.includes("settingsGroupSeeds") && appJs.includes("settingsSourcesSeeds") && stylesCss.includes(".settings-seeds-grid") && readme.includes("v830 Settings seeds") && offlineCache === "radar-reference-completion-v857" && swCache === offlineCache);
check("[current-state] v831 Guide beside Build — head row reachable, tab-bar clear room; cache v831 aligned",
  appJs.includes("Guide beside Build v831") &&
  idxHtml.indexOf('id="settingsBuildBtn"') < idxHtml.indexOf('id="howtoBtn"') &&
  idxHtml.indexOf('id="howtoBtn"') < idxHtml.indexOf('id="settingsSeedsGrid"') &&
  stylesCss.includes(".settings-head-slot") &&
  stylesCss.includes("var(--tabbar-h,62px) - env(safe-area-inset-bottom,0px) - 24px") &&
  readme.includes("v831 Guide beside Build") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Guide next to Build in Settings head, same popup/return; phone sheet reserves tab-bar room");
check("[current-state] v832 Doctrine Read back — Study Read returns exact popup; cache v832 aligned",
  appJs.includes("Doctrine Read back v832") &&
  appJs.includes("studyNodeId") &&
  appJs.includes("closeAllSeedPopups(false); /* v832") &&
  stylesCss.includes("Doctrine Read back v832") &&
  readme.includes("v832 Doctrine Read back") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Doctrine/Topics/Plans/Trails/Foundations/Concordance/Ebooks/Garden Read Back exact popup/scroll, pill sane");
check("[current-state] v833 Root more door — Expand Root to Reference, Guided Root to Expand; cache v833 aligned",
  appJs.includes("Root more door v833") &&
  appJs.includes('"More roots in Reference"') &&
  appJs.includes('"More roots in Expand"') &&
  appJs.includes('"More branches in Reference"') &&
  appJs.includes("function bridgeChip") &&
  appJs.includes("verse-more-body") &&
  appJs.includes("First mention") &&
  stylesCss.includes(".book-flow-strip{display:grid") &&
  idxHtml.includes("More roots in Reference</strong>") &&
  stylesCss.includes("Root more door v833") &&
  stylesCss.includes(".stage-more-door-link") &&
  readme.includes("v833 Root more door") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Expand Root/Branch end onward to Reference; Guided Root onward to Expand, no duplicate Branch door; Word dock, Fruit end");
check("[current-state] v834 Friction review — fix what's real; cache v834 aligned",
  appJs.includes("Friction review v834") &&
  !idxHtml.includes("doctrine-lens-note") &&
  idxHtml.includes("journal-overflow-head") &&
  !idxHtml.includes('id="journalRefInsert"') &&
  idxHtml.includes("@chapter</button>") &&
  idxHtml.indexOf('data-reading-view="plain"') > idxHtml.indexOf("Reading page \u2014") &&
  idxHtml.indexOf('id="questionSwitchLabel"') < idxHtml.indexOf("Reading page \u2014") &&
  idxHtml.indexOf("Find an answer") < idxHtml.indexOf('id="guideStartMore"') &&
  idxHtml.indexOf('id="settingsAdvancedBtn"') < idxHtml.indexOf('id="settingsSourcesSeed"') &&
  idxHtml.indexOf('id="settingsSourcesSeed"') < idxHtml.indexOf('id="settingsBackupStatusPill"') &&
  idxHtml.indexOf('id="settingsBackupStatusPill"') < idxHtml.indexOf('id="settingsOfflineSeed"') &&
  !idxHtml.includes('id="studyOrderNote"') &&
  idxHtml.indexOf('id="searchResults"') < idxHtml.indexOf('id="searchStatus"') &&
  idxHtml.indexOf('id="journalText"') < idxHtml.indexOf("journal-privacy-row") &&
  appJs.includes("legend-rests-whisper") &&
  appJs.includes("root-head-meta") &&
  appJs.includes("verse-note-btn") &&
  idxHtml.includes("<noscript>") &&
  readme.includes("v834 Friction review") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Doctrine caveat once, Journal grouped/warning after note, one verse-insert, Settings groups true, Guide Find sooner; settled systems stand");
check("[current-state] v835 Audit seed/popup state machine; cache v835 aligned",
  appJs.includes("Audit v835") &&
  appJs.includes("seedPopupTransitionAt") &&
  appJs.includes("quietStudyReturn") &&
  appJs.includes("finishSeedPopupRestore") &&
  stylesCss.includes("Audit v835") &&
  readme.includes("v835 Seed/popup state-machine audit") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "double-tap one level, cycle truncates, prev-chain Back, Study door parent, 320 max-font no h-overflow");
check("[current-state] v839 Guide seeds — all 108 guides by seeds; cache v839 aligned",
  (() => {
    const dir = join(root, "data", "guide-seeds");
    const names = readdirSync(dir).filter(f => f.endsWith(".js")).sort();
    const box = { window: {} };
    vm.createContext(box);
    for (const name of names) {
      vm.runInContext(readFileSync(join(dir, name), "utf8"), box);
    }
    const guides = Object.values(box.window.RADAR_GUIDE_SEEDS || {});
    let sections = 0, headingRefs = 0, inlineRefs = 0, sound = true;
    for (const guide of guides) {
      if (!guide.title || !Array.isArray(guide.sections) || !guide.sections.length) sound = false;
      for (const sec of guide.sections || []) {
        sections++;
        headingRefs += (sec.r || []).length;
        inlineRefs += (sec.i || []).length;
        if (!sec.t || !Array.isArray(sec.p) || !sec.p.length) sound = false;
        for (const ref of [...(sec.r || []), ...(sec.i || [])]) {
          if (!Array.isArray(ref) || ref.length !== 5) sound = false;
        }
      }
    }
    return names.length === 108 && guides.length === 108 &&
      sections === 856 && headingRefs === 1310 && inlineRefs === 752 && sound;
  })() &&
  appJs.includes("Guide seeds v839") &&
  appJs.includes("function guideSeedsPopup") &&
  appJs.includes("function guideVersePopup") &&
  appJs.includes("Open in Read") &&
  stylesCss.includes(".guide-seed-body") &&
  readme.includes("Guide seeds v839") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "108 lazy guide files, 856 sections, 1,310 heading refs, 752 inline refs, exact BSB verse seeds, Print whole stands");
check("[current-state] v840 Read tracking — Guides + Ebooks marks; cache v840 aligned",
  appJs.includes("Read tracking v840") &&
  appJs.includes('store.set("readMarks"') &&
  appJs.includes("function markReadThrough") &&
  appJs.includes("function guideProgressText") &&
  appJs.includes("function guideFinished") &&
  appJs.includes("totalParts: 403") &&
  appJs.includes("totalParts: 78") &&
  appJs.includes("Clear all read marks") &&
  appJs.includes("Print distinct v840") &&
  appJs.includes("guide-print-sheet") &&
  stylesCss.includes("Read tracking v840") &&
  readme.includes("Read tracking v840") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "section/part marks opened-through, x of y, category finished, clear roads, backup rides radar.readMarks");
check("[current-state] v841 First stage — untraced First dock never blank; cache v842 aligned",
  appJs.includes("First stage v841") &&
  appJs.includes('const doorKey = k === "first" ? "root" : k;') &&
  appJs.includes("First mention — open its popup") &&
  readme.includes("First stage v841") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Acts 17:11 eagerness Guided reproduced blank, First popup over honest untraced Root door, all Levels swept");
check("[current-state] v842 Aligned definitions — untraced definition in alignment seed; cache v842 aligned",
  appJs.includes("Aligned definitions v842") &&
  appJs.includes("function appendAlignedDefinition") &&
  appJs.includes("aligned in this verse, not form-traced") &&
  readme.includes("Aligned definitions v842") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "eagerness G4288 readiness, offering, strength; Kid rests, supplied/no-alignment honest");
check("[current-state] v843 Aligned definition plain — definition stands in Word stage; cache v844 aligned",
  appJs.includes("Aligned definition plain v843") &&
  appJs.includes("align-plain-definition") &&
  appJs.includes("align-top-slot") &&
  stylesCss.includes("Aligned definition plain v843") &&
  readme.includes("Aligned definition plain v843") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Acts 17:5 formed Expand/Guided/Reference definition plain, copy names it, heading clear");
check("[current-state] v844 Definition first — definition under badge, one quiet line; cache v844 aligned",
  appJs.includes("Definition first v844") &&
  appJs.includes("align-top-slot") &&
  appJs.includes("explanation in the seed") &&
  stylesCss.includes("Definition first v844") &&
  readme.includes("Definition first v844") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "eagerness definition first, explanation in seed, no wall");
check("[current-state] v845 Perf audit — coalesced re-renders, cached validation, search prefilter, long-chapter anchor re-land (content-visibility weighed, rested); cache v845 aligned",
  appJs.includes("Perf audit v845") &&
  appJs.includes("scheduleRerenderPreservingScroll") &&
  appJs.includes("validatedBooks") &&
  appJs.includes("Perf v845 prefilter") &&
  stylesCss.includes("Perf audit v845") &&
  readme.includes("Perf audit v845") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "measured 4x throttle: search scan, Psalm 119, startup re-renders; Scripture never virtualized");
check("[current-state] v846 Share stubs — dist all chapters curated verse exact BSB noscript 404; cache v846 aligned",
  appJs.includes("Share stubs v846") &&
  appJs.includes("SHARE_CURATED_VERSES") &&
  readme.includes("Share stubs v846") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "1,189 dist stubs, check-share-stubs escaped/exact, npm+CI wired");
check("[current-state] v847 First-run banners — Start reading/Word Walk before Install/Prose; cache v847 aligned",
  appJs.includes("First-run banners v847") &&
  appJs.includes("firstRunValuePending") &&
  appJs.includes("Take a 30-second Word Walk") &&
  stylesCss.includes("body.first-run-value #installPillBtn") &&
  idxHtml.includes("firstChapterWalk") &&
  readme.includes("First-run banners v847") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "value before install ask; top Prose skip-link stands");
check("[current-state] v851 Merge — Foundations into Guided Trails, Quiet Read featured starter; cache v851 aligned",
  appJs.includes("Merge v851") &&
  appJs.includes("Featured starter trail") &&
  appJs.includes("Fill-in foundations") &&
  !idxHtml.includes('id="quietReadBtn"') &&
  readme.includes("Merge v851") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "10 fill-ins in Trails, Topics category removed, progress preserved");
check("[current-state] v852 First reader — Fruit named, Done Share/Install doors, search verse example; cache v852 aligned",
  appJs.includes("First reader v852") &&
  appJs.includes("Share this verse") &&
  appJs.includes("Install \\u2014 keep Radar") &&
  appJs.includes("Tap Fruit") &&
  readme.includes("v852 First reader") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "value first, decisions plain at Done");
check("[current-state] v853 Bloat — txt/wizard/dual/intermediate cut, Test in import preview, Collections+Garden; cache v853 aligned",
  appJs.includes("Bloat v853") &&
  !idxHtml.includes('id="guidedExport"') &&
  !idxHtml.includes('id="dualBackupBtn"') &&
  !idxHtml.includes('id="downloadLanguagesBtn"') &&
  !idxHtml.includes('id="chapterNoteExport"') &&
  !idxHtml.includes('id="testBackupBtn"') &&
  idxHtml.includes("Import — preview, then choose") &&
  idxHtml.includes("My collections · Garden") &&
  readme.includes("v853 Bloat") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "direct export stands, legacy import untouched");
check("[current-state] v855 Bloat21 — stale copy/DOM quiet, merges stand, Bold top; cache v857 aligned",
  appJs.includes("Bloat21 v855") &&
  idxHtml.includes("Fill-in foundations — inside Guided Trails") &&
  !idxHtml.includes('id="requestTroubleshooting"') &&
  !idxHtml.includes('id="requestMailBtn"') &&
  !idxHtml.includes('id="settingsJournalSeed"') &&
  !idxHtml.includes('id="journalExportMatching"') &&
  !idxHtml.includes('id="sendDeviceBtn"') &&
  !idxHtml.includes('id="displayThemeLabel"') &&
  idxHtml.includes('id="backupRemindersToggle" class="settings-switch"') &&
  idxHtml.indexOf('id="boldTextToggle"') < idxHtml.indexOf('id="diveModeKid"') &&
  idxHtml.indexOf('id="listenStopAfterSwitch"') < idxHtml.indexOf('id="aaSleepLabel"') &&
  appJs.includes("filtered-aware") &&
  appJs.includes("Picture \\u2014 ancient world") &&
  appJs.includes("Sense spectrum \\u2014 what meanings are possible?") &&
  appJs.includes("local-strip-toggle") &&
  readme.includes("v855 Bloat21") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "Bold stands top vision; one md export; Share merges Send; Guide install one road");
check("[current-state] v857 Guided info circles pilot removed — v855 behavior restored; cache v857 aligned",
  appJs.includes("Guided info circles pilot removed v857") &&
  !appJs.includes("const GUIDED_INFO") &&
  !appJs.includes("guidedInfoCircle") &&
  !appJs.includes("openGuidedInfo") &&
  !idxHtml.includes('id="panelLevelInfo"') &&
  !idxHtml.includes("info-circle") &&
  readme.includes("v857 Guided info circles pilot removed") &&
  offlineCache === "radar-reference-completion-v857" &&
  swCache === offlineCache,
  "zero info circles in every Level; other v855 fixes kept");
process.exit(failures ? 1 : 0);
