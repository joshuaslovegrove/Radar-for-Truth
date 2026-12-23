"use strict";
/* Radar for Truth — standalone reader (Genesis).
   Piece 1: reader. Piece 2: Deeper traced layer (roots + names).
   Static, no server. Journal + place + theme in localStorage. */

const BOOKS = [
  ["Genesis",50],["Exodus",40],["Leviticus",27],["Numbers",36],["Deuteronomy",34],
  ["Joshua",24],["Judges",21],["Ruth",4],["1 Samuel",31],["2 Samuel",24],
  ["1 Kings",22],["2 Kings",25],["1 Chronicles",29],["2 Chronicles",36],
  ["Ezra",10],["Nehemiah",13],["Esther",10],["Job",42],["Psalms",150],
  ["Proverbs",31],["Ecclesiastes",12],["Song of Solomon",8],["Isaiah",66],
  ["Jeremiah",52],["Lamentations",5],["Ezekiel",48],["Daniel",12],["Hosea",14],
  ["Joel",3],["Amos",9],["Obadiah",1],["Jonah",4],["Micah",7],["Nahum",3],
  ["Habakkuk",3],["Zephaniah",3],["Haggai",2],["Zechariah",14],["Malachi",4],
  ["Matthew",28],["Mark",16],["Luke",24],["John",21],["Acts",28],["Romans",16],
  ["1 Corinthians",16],["2 Corinthians",13],["Galatians",6],["Ephesians",6],
  ["Philippians",4],["Colossians",4],["1 Thessalonians",5],["2 Thessalonians",3],
  ["1 Timothy",6],["2 Timothy",4],["Titus",3],["Philemon",1],["Hebrews",13],
  ["James",5],["1 Peter",5],["2 Peter",3],["1 John",5],["2 John",1],["3 John",1],
  ["Jude",1],["Revelation",22]
];

const GENESIS = window.RADAR_GENESIS;
const LEXICON = window.RADAR_LEXICON || [];       /* starter layer */
const DEEPER = window.RADAR_DEEPER || [];         /* Piece 2 traced layer */
const CONTEXTS = window.RADAR_CONTEXTS || [];
const ALL_ENTRIES = LEXICON.concat(DEEPER);
const byId = {};
ALL_ENTRIES.forEach(e => { byId[e.id] = e; });

/* form -> entry. Names are case-sensitive (LORD YHWH vs Lord Adonai
   vs lowercase lord, a human master); keywords match any case. */
const formMap = {};
const exactMap = {};
ALL_ENTRIES.forEach(e => {
  e.forms.forEach(f => {
    if (e.kind === "name") exactMap[f] = e;
    else formMap[f.toLowerCase()] = e;
  });
});
function entryForToken(token) {
  if (exactMap[token]) return exactMap[token];
  const bare = token.replace(/'s$/, "").replace(/'$/, "");
  if (exactMap[bare]) return exactMap[bare];
  return formMap[bare.toLowerCase()] || null;
}

/* Word index over Genesis: counts + first mention + refs, per form. */
const wordIndex = {};   /* lower form -> {count, first:{ch,v}, refs:[...]} */
const entryIndex = {};  /* entry id -> {count, first, refs} */
function indexToken(token, ch, v) {
  const key = token.toLowerCase().replace(/'s$/, "").replace(/'$/, "");
  if (!key) return;
  if (!wordIndex[key]) wordIndex[key] = { count: 0, first: { ch, v }, refs: [] };
  const w = wordIndex[key];
  w.count++;
  if (w.refs.length < 60 && !w.refs.some(r => r.ch === ch && r.v === v)) w.refs.push({ ch, v });
  const e = entryForToken(token);
  if (e) {
    if (!entryIndex[e.id]) entryIndex[e.id] = { count: 0, first: { ch, v }, refs: [] };
    const x = entryIndex[e.id];
    x.count++;
    if (x.refs.length < 600 && !x.refs.some(r => r.ch === ch && r.v === v)) x.refs.push({ ch, v });
  }
}
GENESIS.chapters.forEach((verses, ci) => {
  verses.forEach((text, vi) => {
    (text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || []).forEach(t => indexToken(t, ci + 1, vi + 1));
  });
});

/* ---------- state ---------- */
const store = {
  get(k, fallback) {
    try { const v = localStorage.getItem("radar." + k); return v === null ? fallback : JSON.parse(v); }
    catch (e) { return fallback; }
  },
  set(k, v) { try { localStorage.setItem("radar." + k, JSON.stringify(v)); } catch (e) {} }
};
let chapter = Math.min(50, Math.max(1, store.get("place", { chapter: 1 }).chapter || 1));
let anchorVerse = store.get("place", {}).verse || 1;
let fontScale = store.get("fontScale", 1);
let theme = store.get("theme", "dark");

const $ = id => document.getElementById(id);
const els = {};
["bookSelect","chapterSelect","bookNote","contextCard","chapterHeading","verses",
 "panel","panelBackdrop","panelBody","panelTrail","journalRef","journalText",
 "journalList","journalStatus","themeToggle"].forEach(id => { els[id] = $(id); });

function applyTheme() {
  document.documentElement.dataset.theme = theme;
  els.themeToggle.textContent = theme === "dark" ? "☀ Light" : "☾ Dark";
  els.themeToggle.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
  store.set("theme", theme);
}
function applyFont() {
  fontScale = Math.min(1.6, Math.max(0.85, fontScale));
  document.documentElement.style.setProperty("--font-scale", fontScale);
  store.set("fontScale", fontScale);
}
els.themeToggle.addEventListener("click", () => { theme = theme === "dark" ? "light" : "dark"; applyTheme(); });
$("fontUp").addEventListener("click", () => { fontScale += 0.1; applyFont(); });
$("fontDown").addEventListener("click", () => { fontScale -= 0.1; applyFont(); });

/* ---------- tabs ---------- */
document.querySelectorAll(".tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t === tab));
    ["read","journal","howto"].forEach(v => {
      $("view-" + v).classList.toggle("hidden", v !== tab.dataset.view);
    });
    if (tab.dataset.view === "journal") renderJournal();
  });
});

/* ---------- picker ---------- */
BOOKS.forEach(([name, chapters], i) => {
  const opt = document.createElement("option");
  opt.value = name;
  opt.textContent = i === 0 ? name + " — live" : name + " — upcoming";
  opt.disabled = i !== 0;
  els.bookSelect.appendChild(opt);
});
els.bookSelect.value = "Genesis";
els.bookNote.textContent = "Piece 2: Genesis is live with the deeper traced layer. The other 65 books are upcoming — marked plainly, no fake text.";
for (let i = 1; i <= 50; i++) {
  const opt = document.createElement("option");
  opt.value = i; opt.textContent = "Genesis " + i;
  els.chapterSelect.appendChild(opt);
}
els.chapterSelect.addEventListener("change", () => goChapter(Number(els.chapterSelect.value), 1, true));
["prevChapter","prevChapter2"].forEach(id => $(id).addEventListener("click", () => goChapter(chapter - 1, 1, true)));
["nextChapter","nextChapter2"].forEach(id => $(id).addEventListener("click", () => goChapter(chapter + 1, 1, true)));

function savePlace() { store.set("place", { chapter, verse: anchorVerse }); }

function goChapter(ch, verse, scrollTop) {
  chapter = Math.min(50, Math.max(1, ch));
  anchorVerse = verse || 1;
  savePlace();
  renderChapter();
  if (scrollTop) window.scrollTo({ top: 0, behavior: "auto" });
}

/* ---------- reader ---------- */
function renderContext() {
  const ctx = CONTEXTS[chapter - 1];
  els.contextCard.innerHTML = "";
  if (!ctx) return;
  const label = document.createElement("span");
  label.className = "label"; label.textContent = ctx.label;
  const h = document.createElement("h2");
  h.textContent = "Genesis " + chapter + " — " + ctx.title;
  const setting = document.createElement("p");
  setting.innerHTML = "<strong>Setting:</strong> ";
  setting.appendChild(document.createTextNode(ctx.setting));
  const culture = document.createElement("p");
  culture.innerHTML = "<strong>Culture note:</strong> ";
  culture.appendChild(document.createTextNode(ctx.culture));
  const chips = document.createElement("div");
  chips.className = "chips";
  const kwLabel = document.createElement("strong");
  kwLabel.textContent = "Keywords:";
  chips.appendChild(kwLabel);
  ctx.keywords.forEach(id => {
    const e = byId[id]; if (!e) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "chip";
    b.textContent = e.label + " *";
    b.setAttribute("aria-label", "Deep dive: " + e.label);
    b.addEventListener("click", () => openStudy({ type: "entry", id }, { ch: chapter, v: anchorVerse }));
    chips.appendChild(b);
  });
  els.contextCard.append(label, h, setting, culture, chips);
}

function renderChapter() {
  els.chapterSelect.value = String(chapter);
  els.chapterHeading.textContent = "Genesis " + chapter;
  $("prevChapter").disabled = $("prevChapter2").disabled = chapter <= 1;
  $("nextChapter").disabled = $("nextChapter2").disabled = chapter >= 50;
  renderContext();
  els.verses.innerHTML = "";
  GENESIS.chapters[chapter - 1].forEach((text, vi) => {
    const v = vi + 1;
    const p = document.createElement("p");
    p.className = "verse"; p.id = "verse-" + v;
    const num = document.createElement("span");
    num.className = "verse-num"; num.textContent = v;
    num.setAttribute("aria-label", "Verse " + v);
    p.appendChild(num);
    text.split(/([A-Za-z]+(?:'[A-Za-z]+)?)/g).forEach(part => {
      if (/^[A-Za-z]/.test(part)) {
        const entry = entryForToken(part);
        const b = document.createElement("button");
        b.type = "button"; b.className = "word";
        b.textContent = part;
        if (entry) {
          const star = document.createElement("span");
          star.className = "star"; star.textContent = "*";
          star.setAttribute("aria-hidden", "true");
          b.appendChild(star);
          b.setAttribute("aria-label", part + ", key word, deep dive");
        } else {
          b.setAttribute("aria-label", part);
        }
        b.addEventListener("click", () => {
          anchorVerse = v; savePlace();
          if (entry) openStudy({ type: "entry", id: entry.id }, { ch: chapter, v });
          else openStudy({ type: "word", word: part }, { ch: chapter, v });
        });
        p.appendChild(b);
      } else if (part) {
        p.appendChild(document.createTextNode(part));
      }
    });
    els.verses.appendChild(p);
  });
  els.journalRef.textContent = "Reading: Genesis " + chapter + " (entries note the chapter).";
}

/* ---------- study tree ---------- */
let studyStack = [];
let studyOrigin = null;

function refText(r) { return "Genesis " + r.ch + ":" + r.v; }

function openStudy(node, origin) {
  studyStack = [node];
  studyOrigin = origin || { ch: chapter, v: anchorVerse };
  showPanel();
}
function branchStudy(node) {
  studyStack.push(node);
  showPanel();
}
function showPanel() {
  els.panel.classList.remove("hidden");
  els.panelBackdrop.classList.remove("hidden");
  renderPanel();
}
function closePanel(clearToOrigin) {
  els.panel.classList.add("hidden");
  els.panelBackdrop.classList.add("hidden");
  const origin = studyOrigin;
  studyStack = [];
  if (clearToOrigin && origin) {
    if (origin.ch !== chapter) { chapter = origin.ch; anchorVerse = origin.v; savePlace(); renderChapter(); }
    const el = $("verse-" + origin.v);
    if (el) {
      el.scrollIntoView({ block: "center", behavior: "auto" });
      el.classList.add("flash");
      setTimeout(() => el.classList.remove("flash"), 2600);
    }
  }
}
$("panelClear").addEventListener("click", () => closePanel(true));
els.panelBackdrop.addEventListener("click", () => closePanel(true));
$("panelBack").addEventListener("click", () => {
  if (studyStack.length > 1) { studyStack.pop(); renderPanel(); }
  else closePanel(true);
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !els.panel.classList.contains("hidden")) closePanel(true);
});

function nodeLabel(node) {
  return node.type === "entry" ? byId[node.id].label + " *" : node.word;
}

function renderPanel() {
  const node = studyStack[studyStack.length - 1];
  els.panelTrail.textContent =
    "Study tree: " + studyStack.map(nodeLabel).join("  →  ") +
    "   ·   started at " + refText(studyOrigin);
  $("panelBack").disabled = false;
  els.panelBody.innerHTML = "";
  if (node.type === "entry") renderEntry(byId[node.id]);
  else renderPlainWord(node.word);
  els.panel.scrollTop = 0;
}

function chipButton(text, aria, onClick) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "chip"; b.textContent = text;
  if (aria) b.setAttribute("aria-label", aria);
  b.addEventListener("click", onClick);
  return b;
}
function jumpToRef(r) {
  closePanel(false);
  chapter = r.ch; anchorVerse = r.v; savePlace(); renderChapter();
  const el = $("verse-" + r.v);
  if (el) {
    el.scrollIntoView({ block: "center", behavior: "auto" });
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 2600);
  }
}

function renderEntry(e) {
  const idx = entryIndex[e.id] || { count: 0, first: null, refs: [] };
  const h = document.createElement("h2");
  h.textContent = e.label + " *";
  const hebrew = document.createElement("p");
  hebrew.className = "hebrew";
  hebrew.textContent = "Hebrew: " + e.hebrew + "  ·  Strong's " + e.strongs + "  ·  " + e.kind;
  const badges = document.createElement("p");
  const cert = document.createElement("span");
  cert.className = "badge";
  cert.textContent = "Certainty: " + e.certainty;
  const layer = document.createElement("span");
  layer.className = "badge";
  layer.textContent = e.layer === "traced" ? "Traced layer" : "Starter layer";
  badges.append(cert, layer);
  const meaning = document.createElement("p");
  meaning.className = "meaning"; meaning.textContent = e.meaning;
  const facts = document.createElement("p");
  facts.textContent =
    (idx.first ? "First mention in Genesis: " + refText(idx.first) + ". " : "") +
    "Appears " + idx.count + (idx.count === 1 ? " time" : " times") + " in Genesis (all its forms).";
  els.panelBody.append(h, hebrew, badges, meaning, facts);

  if (idx.refs.length) {
    const rh = document.createElement("h3"); rh.textContent = "See it in Genesis";
    const list = document.createElement("div"); list.className = "ref-list";
    idx.refs.slice(0, 24).forEach(r => {
      list.appendChild(chipButton(refText(r), "Go to " + refText(r), () => jumpToRef(r)));
    });
    els.panelBody.append(rh, list);
  }
  if (e.layer === "traced") {
    const credit = document.createElement("p");
    credit.className = "note";
    credit.textContent = "Traced layer: English form aligned to this Hebrew root with STEPBible TAHOT data (CC BY 4.0)" +
      (typeof e.share === "number" ? " — this root stands behind \u201C" + e.label + "\u201D in about " + e.share + "% of its aligned Genesis occurrences" : "") +
      ". Meaning: Strong's Hebrew Dictionary (1894), public domain.";
    els.panelBody.appendChild(credit);
  }
  const later = idx.refs.filter(r => r.ch > studyOrigin.ch || (r.ch === studyOrigin.ch && r.v > studyOrigin.v));
  const th = document.createElement("h3");
  th.textContent = "Thread forward — where it travels next in Genesis";
  els.panelBody.appendChild(th);
  if (later.length) {
    const list = document.createElement("div"); list.className = "ref-list";
    later.slice(0, 6).forEach(r => {
      list.appendChild(chipButton(refText(r), "Go to " + refText(r), () => jumpToRef(r)));
    });
    els.panelBody.appendChild(list);
    const echo = document.createElement("p");
    echo.className = "note";
    echo.textContent = "Echoes to follow through the text — patterns to trace, not fulfillment claims.";
    els.panelBody.appendChild(echo);
  } else {
    const p = document.createElement("p");
    p.className = "note";
    p.textContent = "No later mention in Genesis after " + refText(studyOrigin) +
      ". The thread continues in later books — upcoming in a later piece.";
    els.panelBody.appendChild(p);
  }
  const related = (e.related || []).filter(id => byId[id]);
  if (related.length) {
    const rh = document.createElement("h3"); rh.textContent = "Branch the tree — related words";
    const list = document.createElement("div"); list.className = "ref-list";
    related.forEach(id => {
      list.appendChild(chipButton(byId[id].label + " *", "Deep dive: " + byId[id].label,
        () => branchStudy({ type: "entry", id })));
    });
    els.panelBody.append(rh, list);
  }
  const note = document.createElement("p");
  note.className = "note";
  note.textContent = "CLEAR returns to " + refText(studyOrigin) + ", the exact verse you started from.";
  els.panelBody.appendChild(note);
}

function renderPlainWord(word) {
  const key = word.toLowerCase().replace(/'s$/, "").replace(/'$/, "");
  const idx = wordIndex[key] || { count: 0, first: null, refs: [] };
  const h = document.createElement("h2"); h.textContent = word;
  const badges = document.createElement("p");
  const b = document.createElement("span");
  b.className = "badge"; b.textContent = "Not yet traced";
  badges.appendChild(b);
  const p = document.createElement("p");
  p.className = "meaning";
  p.textContent = "This word is not in the traced set yet, so no meaning is shown — never guessed. " +
    "The traced layer grows piece by piece.";
  const facts = document.createElement("p");
  facts.textContent =
    (idx.first ? "First mention in Genesis: " + refText(idx.first) + ". " : "") +
    "Appears " + idx.count + (idx.count === 1 ? " time" : " times") + " in Genesis.";
  els.panelBody.append(h, badges, p, facts);
  if (idx.refs.length) {
    const rh = document.createElement("h3"); rh.textContent = "See it in Genesis";
    const list = document.createElement("div"); list.className = "ref-list";
    idx.refs.slice(0, 24).forEach(r => {
      list.appendChild(chipButton(refText(r), "Go to " + refText(r), () => jumpToRef(r)));
    });
    els.panelBody.append(rh, list);
  }
}

/* ---------- journal ---------- */
function journalEntries() { return store.get("journal", []); }
function renderJournal() {
  els.journalRef.textContent = "Reading: Genesis " + chapter + " (entries note the chapter).";
  const entries = journalEntries();
  els.journalList.innerHTML = "";
  if (!entries.length) {
    const p = document.createElement("p");
    p.className = "note"; p.textContent = "No entries yet. Your first note will live here.";
    els.journalList.appendChild(p);
    return;
  }
  entries.slice().reverse().forEach(entry => {
    const div = document.createElement("div");
    div.className = "journal-entry";
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = entry.date + "  ·  " + entry.ref;
    const body = document.createElement("p");
    body.textContent = entry.text;
    const del = document.createElement("button");
    del.type = "button"; del.className = "btn"; del.textContent = "Delete entry";
    del.addEventListener("click", () => {
      store.set("journal", journalEntries().filter(x => x.id !== entry.id));
      renderJournal();
    });
    div.append(meta, body, del);
    els.journalList.appendChild(div);
  });
}
$("journalSave").addEventListener("click", () => {
  const text = els.journalText.value.trim();
  if (!text) { els.journalStatus.textContent = "Write something first — even one line."; return; }
  const entries = journalEntries();
  entries.push({
    id: Date.now(),
    date: new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }),
    ref: "Genesis " + chapter,
    text
  });
  store.set("journal", entries);
  els.journalText.value = "";
  els.journalStatus.textContent = "Saved on this device.";
  renderJournal();
});

/* ---------- start ---------- */
applyTheme();
applyFont();
renderChapter();
if (anchorVerse > 1) {
  const el = $("verse-" + anchorVerse);
  if (el) el.scrollIntoView({ block: "center", behavior: "auto" });
}
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
