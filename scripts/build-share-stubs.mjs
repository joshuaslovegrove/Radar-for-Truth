/* Share stubs v846 (Joshua Dec 31 2026): static
   Pages stubs for every chapter, dist/<book>/
   <chapter>/index.html (1,189), plus the standing
   curated c/*.html top chapters. Verse text read
   from bundled data/books/*.js, never retyped.
   Curated verse config only: CURATED_VERSES names
   the preview verse for chosen chapters; every
   other chapter previews verse 1 (first non-blank
   BSB verse where verse 1 stands blank, named by
   its own ref). Title, canonical, Open Graph and
   Twitter carry exact BSB; noscript stands with
   the verse and a plain link; script redirect
   preserves a ?verse= arrival. dist/404.html is
   generic, no passage preview.
   Run: node scripts/build-share-stubs.mjs
   Check: node scripts/check-share-stubs.mjs */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const SITE = "https://joshuaslovegrove.github.io/Radar-for-Truth/";
export const STUB_CHAPTERS = (
  "Genesis 1|Genesis 2|Genesis 3|Exodus 20|" +
  "Joshua 1|Ruth 1|1 Samuel 17|Job 38|" +
  "Psalm 1|Psalm 19|Psalm 23|Psalm 27|" +
  "Psalm 46|Psalm 51|Psalm 91|Psalm 103|" +
  "Psalm 119|Psalm 121|Psalm 139|" +
  "Proverbs 3|Proverbs 16|Ecclesiastes 3|" +
  "Isaiah 40|Isaiah 53|Jeremiah 29|" +
  "Daniel 3|Micah 6|Habakkuk 3|Malachi 3|" +
  "Matthew 5|Matthew 6|Matthew 7|Matthew 11|" +
  "Matthew 28|Mark 10|Luke 2|Luke 15|" +
  "John 1|John 3|John 10|John 14|John 15|" +
  "John 17|Acts 1|Acts 2|Romans 5|Romans 8|" +
  "Romans 12|1 Corinthians 13|1 Corinthians 15|" +
  "Galatians 5|Ephesians 2|Ephesians 6|" +
  "Philippians 4|Colossians 3|Hebrews 11|" +
  "James 1|1 Peter 5|1 John 4|Revelation 21|" +
  "Revelation 22").split("|");
/* Curated preview verses only; absence = verse 1. */
export const CURATED_VERSES = {
  "Genesis 1": 1, "Exodus 20": 3, "Joshua 1": 9,
  "Psalm 19": 14, "Psalm 23": 1, "Psalm 46": 10,
  "Psalm 51": 10, "Psalm 91": 1, "Psalm 119": 105,
  "Psalm 121": 1, "Psalm 139": 14, "Proverbs 3": 5,
  "Isaiah 40": 31, "Isaiah 53": 5, "Jeremiah 29": 11,
  "Micah 6": 8, "Matthew 5": 3, "Matthew 6": 33,
  "Matthew 11": 28, "Luke 15": 7, "John 1": 1,
  "John 3": 16, "John 10": 10, "John 14": 6,
  "Acts 1": 8, "Acts 2": 38, "Romans 5": 8,
  "Romans 8": 28, "Romans 12": 2,
  "1 Corinthians 13": 13, "Galatians 5": 22,
  "Ephesians 2": 8, "Philippians 4": 13,
  "Hebrews 11": 1, "James 1": 5, "1 John 4": 8,
  "Revelation 21": 4, "Revelation 22": 13
};
export const slug = n => n.toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const esc = t => String(t).replace(/&/g, "&amp;")
  .replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");
export function loadBooks() {
  const metaSrc = readFileSync(join(root, "data/bookmeta.js"), "utf8");
  const mw = {};
  new Function("window", metaSrc)(mw);
  const books = mw.RADAR_BOOKMETA;
  if (!books || books.length !== 66) throw new Error("bookmeta");
  return books.map(m => {
    const src = readFileSync(
      join(root, "data/books", m.slug + ".js"), "utf8");
    const window = { RADAR_BOOKS: {} };
    new Function("window", src)(window);
    const data = window.RADAR_BOOKS[m.name];
    if (!data || data.chapters.length !== m.chapters)
      throw new Error("book data: " + m.name);
    return { ...m, data };
  });
}
export function previewVerse(book, chapter) {
  const verses = book.data.chapters[chapter - 1];
  let v = CURATED_VERSES[book.name + " " + chapter] || 1;
  if (!verses[v - 1]) {
    const first = verses.findIndex(t => t);
    if (first < 0) throw new Error("blank chapter " + book.name + chapter);
    v = first + 1;
  }
  return { verse: v, text: verses[v - 1] };
}
function stubHtml(book, chapter, up) {
  const { verse, text } = previewVerse(book, chapter);
  const ref = book.name + " " + chapter + ":" + verse;
  const target = up + "?book=" + encodeURIComponent(book.name) +
    "&chapter=" + chapter + "&verse=" + verse;
  const desc = esc("\u201C" + text + "\u201D \u2014 " + ref +
    " (BSB). Tap any word in Radar for Truth \u2014 traced words show their Hebrew or Greek root, untraced say so plainly. Free, no account, no ads.");
  return "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n" +
    "<meta charset=\"utf-8\">\n" +
    "<title>" + esc(ref) + " \u2014 Radar for Truth</title>\n" +
    "<meta name=\"description\" content=\"" + desc + "\">\n" +
    "<meta property=\"og:site_name\" content=\"Radar for Truth\">\n" +
    "<meta property=\"og:title\" content=\"" + esc(ref) + " \u2014 Radar for Truth\">\n" +
    "<meta property=\"og:description\" content=\"" + desc + "\">\n" +
    "<meta property=\"og:type\" content=\"website\">\n" +
    "<meta property=\"og:url\" content=\"" + SITE + "dist/" +
      book.slug + "/" + chapter + "/\">\n" +
    "<meta property=\"og:image\" content=\"" + SITE + "icon-512.png\">\n" +
    "<meta name=\"twitter:card\" content=\"summary\">\n" +
    "<meta name=\"twitter:title\" content=\"" + esc(ref) + " \u2014 Radar for Truth\">\n" +
    "<meta name=\"twitter:description\" content=\"" + desc + "\">\n" +
    "<link rel=\"canonical\" href=\"" + SITE + target.slice(up.length) + "\">\n" +
    "<script>(function(){var q=new URLSearchParams(location.search);" +
    "var v=q.get('verse');" +
    "var t=" + JSON.stringify(target) + ";" +
    "if(v&&/^\\d+(-\\d+)?$/.test(v))t=t.replace(/verse=\\d+/, 'verse='+v);" +
    "location.replace(t);})();</script>\n" +
    "</head>\n<body>\n" +
    "<p>\u201C" + esc(text) + "\u201D \u2014 " + esc(ref) + " (BSB)</p>\n" +
    "<noscript><p><a href=\"" + esc(target) +
    "\">Open " + esc(ref) + " in Radar for Truth</a>.</p></noscript>\n" +
    "<p><a href=\"" + esc(target) +
    "\">open in Radar for Truth</a>.</p>\n" +
    "</body>\n</html>\n";
}
const isMain = process.argv[1] &&
  fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const books = loadBooks();
  const byName = Object.fromEntries(books.map(b => [b.name, b]));
  let total = 0, count = 0;
  for (const book of books) {
    for (let c = 1; c <= book.chapters; c++) {
      const dir = join(root, "dist", book.slug, String(c));
      mkdirSync(dir, { recursive: true });
      const html = stubHtml(book, c, "../../../");
      writeFileSync(join(dir, "index.html"), html);
      total += html.length; count++;
    }
  }
  if (count !== 1189) throw new Error("chapters " + count);
  writeFileSync(join(root, "dist", "404.html"),
    "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n" +
    "<meta charset=\"utf-8\">\n" +
    "<title>Radar for Truth</title>\n" +
    "<meta name=\"description\" content=\"Free BSB Bible study \u2014 tap any word. No account, no ads.\">\n" +
    "<meta property=\"og:site_name\" content=\"Radar for Truth\">\n" +
    "<meta property=\"og:title\" content=\"Radar for Truth\">\n" +
    "<meta property=\"og:type\" content=\"website\">\n" +
    "<link rel=\"canonical\" href=\"" + SITE + "\">\n" +
    "</head>\n<body>\n<p>That page is not here. " +
    "<a href=\"../\">Open Radar for Truth</a>.</p>\n" +
    "</body>\n</html>\n");
  /* Standing curated c/*.html road, verse 1 exact. */
  mkdirSync(join(root, "c"), { recursive: true });
  for (const entry of STUB_CHAPTERS) {
    const m = entry.match(/^(.*) (\d+)$/);
    const book = byName[m[1]], chapter = Number(m[2]);
    const text = book.data.chapters[chapter - 1][0];
    if (!text) throw new Error("no verse: " + entry + ":1");
    const ref = m[1] + " " + chapter + ":1";
    const target = "../?book=" + encodeURIComponent(m[1]) +
      "&chapter=" + chapter + "&verse=1";
    const desc = esc("\u201C" + text + "\u201D \u2014 " + ref +
      " (BSB). Tap any word in Radar for Truth \u2014 traced words show their Hebrew or Greek root, untraced say so plainly. Free, no account, no ads.");
    const html = "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n" +
      "<meta charset=\"utf-8\">\n" +
      "<title>" + esc(ref) + " \u2014 Radar for Truth</title>\n" +
      "<meta name=\"description\" content=\"" + desc + "\">\n" +
      "<meta property=\"og:site_name\" content=\"Radar for Truth\">\n" +
      "<meta property=\"og:title\" content=\"" + esc(ref) + " \u2014 Radar for Truth\">\n" +
      "<meta property=\"og:description\" content=\"" + desc + "\">\n" +
      "<meta property=\"og:type\" content=\"website\">\n" +
      "<meta property=\"og:image\" content=\"" + SITE + "icon-512.png\">\n" +
      "<meta name=\"twitter:card\" content=\"summary\">\n" +
      "<meta http-equiv=\"refresh\" content=\"0; url=" + target + "\">\n" +
      "<link rel=\"canonical\" href=\"" + SITE + target.slice(3) + "\">\n" +
      "</head>\n<body>\n<p>" + esc(ref) + " (BSB) \u2014 <a href=\"" +
      target + "\">open in Radar for Truth</a>.</p>\n</body>\n</html>\n";
    writeFileSync(join(root, "c", slug(m[1]) + "-" + chapter + ".html"), html);
  }
  console.log("dist stubs", count, "bytes", total,
    "curated c stubs", STUB_CHAPTERS.length);
}
