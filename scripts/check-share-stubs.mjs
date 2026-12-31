/* Check share stubs v846: every dist stub exists,
   exact BSB preview, escaped attributes, title /
   canonical / OG / Twitter, noscript road, ?verse
   redirect; 404 carries no passage preview. */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadBooks, previewVerse, esc, SITE } from "./build-share-stubs.mjs";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let fails = 0;
const bad = m => { fails++; console.log("FAIL", m); };
const books = loadBooks();
let count = 0;
for (const book of books) {
  for (let c = 1; c <= book.chapters; c++) {
    const f = join(root, "dist", book.slug, String(c), "index.html");
    if (!existsSync(f)) { bad("missing " + f); continue; }
    const html = readFileSync(f, "utf8");
    const { verse, text } = previewVerse(book, c);
    const ref = book.name + " " + c + ":" + verse;
    if (!html.includes("<title>" + esc(ref) + " \u2014 Radar for Truth</title>"))
      bad("title " + ref);
    if (!html.includes('property="og:description" content="\u201C' + esc(text)))
      bad("og exact BSB " + ref);
    if (!html.includes('name="twitter:description" content="\u201C' + esc(text)))
      bad("twitter exact BSB " + ref);
    if (!html.includes('rel="canonical" href="' + SITE + "?book="))
      bad("canonical " + ref);
    if (!html.includes("<noscript>")) bad("noscript " + ref);
    if (!html.includes("q.get('verse')")) bad("verse redirect " + ref);
    /* Escaped: no raw < > inside attribute values. */
    for (const m of html.matchAll(/content="([^"]*)"/g)) {
      if (/[<>]/.test(m[1])) bad("unescaped attr " + ref);
    }
    if (text.includes("&") && html.includes(text))
      bad("unescaped ampersand " + ref);
    count++;
  }
}
if (count !== 1189) bad("count " + count);
const nf = join(root, "dist", "404.html");
if (!existsSync(nf)) bad("missing dist/404.html");
else {
  const html = readFileSync(nf, "utf8");
  if (/og:description|twitter:description/.test(html))
    bad("404 carries passage preview");
}
console.log(fails ? "share stubs FAIL " + fails
  : "share stubs ok " + count + " + 404");
process.exit(fails ? 1 : 0);
