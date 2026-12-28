/* Chapter share stubs v526 (Joshua Dec 28 2026):
   top chapters only, exact BSB verse 1 in
   og:description, meta-refresh to the deep link.
   Verse text read from bundled data/books/*.js,
   never retyped. Run: node scripts/build-share-stubs.mjs */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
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
const slug = n => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const esc = t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cache = {};
function verse1(book, chapter) {
  if (!cache[book]) {
    const src = readFileSync(join(root, "data/books", slug(book) + ".js"), "utf8");
    const window = {};
    new Function("window", src)(window);
    cache[book] = window.RADAR_BOOKS[book];
    if (!cache[book]) throw new Error("no book data: " + book);
  }
  const text = cache[book].chapters[chapter - 1]?.[0];
  if (!text) throw new Error("no verse: " + book + " " + chapter + ":1");
  return text;
}
mkdirSync(join(root, "c"), { recursive: true });
let total = 0;
for (const entry of STUB_CHAPTERS) {
  const m = entry.match(/^(.*) (\d+)$/);
  const book = m[1], chapter = Number(m[2]);
  const ref = book + " " + chapter + ":1";
  const text = verse1(book, chapter);
  const target = "../?book=" + encodeURIComponent(book) +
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
    "<meta property=\"og:image\" content=\"https://joshuaslovegrove.github.io/Radar-for-Truth/icon-512.png\">\n" +
    "<meta name=\"twitter:card\" content=\"summary\">\n" +
    "<meta http-equiv=\"refresh\" content=\"0; url=" + target + "\">\n" +
    "<link rel=\"canonical\" href=\"https://joshuaslovegrove.github.io/Radar-for-Truth/" + target.slice(3) + "\">\n" +
    "</head>\n<body>\n<p>" + esc(ref) + " (BSB) \u2014 <a href=\"" + target + "\">open in Radar for Truth</a>.</p>\n</body>\n</html>\n";
  writeFileSync(join(root, "c", slug(book) + "-" + chapter + ".html"), html);
  total += html.length;
}
console.log("stubs", STUB_CHAPTERS.length, "bytes", total);
