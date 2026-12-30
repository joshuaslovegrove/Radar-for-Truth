# Attribution

- **Scripture text:** Berean Standard Bible (BSB), dedicated to the
  public domain. Source text: https://bereanbible.com/bsb.txt
  All 66 books are bundled programmatically from that source,
  never retyped. No upstream BSB release number or original
  pull date was recorded when bundled, so none is claimed;
  fresh bsb.txt copies downloaded for audits Dec 23, 24,
  25, and 26, 2026 diffed against the bundle at 0 mismatches,
  0 missing, 0 extra. Those later comparisons prove the
  bundle matches the source as downloaded on those dates;
  they do not reconstruct the original pull, and no
  original snapshot date is claimed. The pinned bundle
  checksum identifies this copy, not an upstream release.
  Words, punctuation, and capitalization
  are never altered. Bundle checksum and per-book
  chapter/verse counts (66 books, 1,189 chapters, 31,102
  verses) are pinned in README "Text" and in the app under
  Settings -> Sources & credits.
- **King James Version (KJV) — Compare KJV (v822):**
  public domain in the United States. Source pulled
  Dec 30, 2026: eBible.org eng-kjv USFM
  (eng-kjv_usfm.zip, SHA-256
  c79e6b124e97010e0019f82f22cbf3e671861adf35c7d604b249934162cf1935).
  Bundled programmatically into per-book shards
  (data/kjv/), markup and footnotes stripped, never
  retyped; supplied-word italics are not carried as
  marks. Counted against the BSB bundle: 66 books,
  1,189 chapters, 31,102 verses aligned
  verse-for-verse to the BSB numbering, every slot
  carrying KJV words — including the 16 verses the
  BSB leaves blank, named plainly in Compare KJV.
  Romans doxology stands at Romans 16:25–27 in both
  texts; 116 Psalm titles stand labeled above verse
  1, never counted as a verse. Shown only in Compare
  KJV (Kid rests it), exact as bundled, never
  blended into BSB words and never the reading text;
  copied text names the KJV. The Literal, Annotated,
  and Majority tiers bundled in earlier builds are
  retired as of v822; their source checksums stand in
  this file's history and the README changelog.
  Word-by-word stands as original-language work plus
  the STEPBible Original order ribbon below.
- **BSB structure (v45):** paragraph groupings, poetic line
  breaks, lists, and section headings from the official
  public-domain BSB USFM (https://bereanbible.com/bsb_usfm.zip),
  verified verse by verse against the bundled text. Only
  block types and offsets into the bundled verse are stored,
  so rendering never alters a word, punctuation mark, or
  capital. Section headings are BSB editorial headings,
  not Scripture text.
- **Word meanings and roots:** Strong's Hebrew Dictionary (1894)
  and Strong's Greek Dictionary (1890), public domain. The starter
  layer is hand-traced: 127 entries for Genesis plus 106 expanded
  hand-written entries on anchor chapters and load-bearing words
  across the Bible (v19), with certainty labels
  (text / standard / uncertain) and machine-checked counts.
  Words outside the traced sets are
  labeled "not yet traced" — never guessed.
- **Traced-layer alignment (Pieces 2–3, Deeper):** STEPBible TAHOT
  (Translators Amalgamated Hebrew OT) and TAGNT (Translators
  Amalgamated Greek NT), created by Tyndale House / STEPBible.org,
  licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
  English forms are traced to their dominant Hebrew or Greek root
  by aggregating TAHOT/TAGNT glosses; each entry carries its gloss
  share. That match is alignment, not a one-to-one dictionary
  match: one original word may span several English words, and
  some implied words stand untranslated, so English phrasing is
  not rigid Hebrew or Greek grammar. Meanings and transliterations shown with those roots are
  Strong's (1894/1890), public domain — STEPBible's own definitions
  are not copied.
- **Strong's-number lemma index (v17):** derived from the same
  STEPBible TAHOT/TAGNT alignment (CC BY 4.0): every verse
  tagged with each Strong's number, with STEPBible's English
  gloss there, cleaned of supplied-word brackets and grammar
  markers. Hebrew rows follow the text translators use
  (Leningrad/Qere/restored); Greek rows follow the
  Nestle-Aland reading. Psalm-title occurrences sit in
  verse 1, where the BSB prints the title; 3 John 1:15 and
  Revelation 12:18 sit inside BSB 3 John 1:14 and
  Revelation 12:17; 2 Corinthians 13:14 sits inside BSB
  2 Corinthians 13:13 in this list's numbering (the
  morphology ribbon tags it under BSB numbering).
  Verse text is the bundled BSB, resolved
  at runtime.
- **Morphology + reverse-interlinear ribbon (v263,
  Reference mode only):** STEPBible TAHOT (Translators
  Amalgamated Hebrew OT) and TAGNT (Translators
  Amalgamated Greek NT), created by Tyndale House /
  STEPBible.org, licensed CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/),
  obtained from github.com/STEPBible/STEPBible-Data
  and reformatted into per-book shards
  (data/morph/<slug>.js): original word in verse
  order, transliteration, STEPBible's English gloss,
  Strong's number, and morphology code, decoded in
  plain English in the app. Changes made: NT rows
  selected to the Nestle-Aland reading (so
  Mark 16:9-20 and John 7:53-8:11 stand untagged);
  Hebrew cantillation marks and vowel points
  kept (accents restored v464 per occurrence
  from TAHOT; 239,818 of 305,634 OT words carry
  a mark); prefix/suffix slashes removed; Psalm titles
  folded into verse 1; 3 John 1:15, Revelation 12:18,
  and 2 Corinthians 13:13-14 remapped to BSB verse
  numbering; Acts 19:41 carried from the source's
  parenthetical reference Act.19.41(19.40) (BSB
  numbering 19:41, Nestle-Aland 19:40);
  14 empty placeholder rows dropped.
  443,260 tagged words in 31,062 of 31,102 BSB
  verses; the other 40 are the bracketed
  Mark 16:9-20 and John 7:53-8:11 (24) and
  16 verses where the BSB prints no text. Morphology code meanings follow STEPBible
  TEHMC/TEGMC expansions (CC BY 4.0).
- **Plain sense summaries:** original plain-English wording
  written for this app, generated from the Strong's gloss and
  the English renderings (six high-traffic words hand-written
  and spot-checked). The exact Strong's gloss stays underneath,
  labeled with its dictionary and year.
- **Lexicon senses (v18):** distinct senses shortened from
  Brown-Driver-Briggs (BDB, 1906, Old Testament) and Abbott-Smith
  (1922, New Testament), both public domain. BDB structured
  data: Open Scriptures Hebrew Bible Project
  (github.com/openscriptures/HebrewLexicon), XML structure
  and index licensed CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/); the BDB
  text itself is public domain. Abbott-Smith structured
  data: Translatable Exegetical Tools
  (github.com/translatable-exegetical-tools/Abbott-Smith),
  public domain including the marked-up TEI version.
  Senses are extracted from the lexicons' own sense
  branches and shortened — never invented; uncertain
  extraction is omitted. Abbott-Smith's Septuagint links
  name the Hebrew words each Greek word renders; chips tap
  to that Hebrew lemma where the Strong's number is given
  in the source. Coverage after the v80 reachable-depth prune: senses stand
  for 13,581 of 13,892 lemma numbers (311 numbers have no
  senses entry and show honest absence);
  Septuagint links tap through on 2,952 Greek words, with
  9 more carrying text-only links (11 forms; 31 words
  whose only text form was a lone aleph — an extraction
  truncation, not a rendering — are suppressed v261, so
  2,961 linked words show of 2,992 in the source data;
  multi-number TEI links restored v255).
- **Root pictures:** curated by Strong's number from standard
  lexicography; shown only where the concrete root meaning is
  well-established, framed as background. Debated etymologies
  are omitted or marked uncertain — ancient origin is never
  forced onto later usage (the root fallacy).
- **Chapter overview cards:** original starter summaries written for
  this app, labeled "Overview" in the reader. Author lines are held
  honestly where the text does not name its author.
- **Doctrine, Topics, Foundations, Reading Plans, Guided
  Trails:** original editorial selections written for Radar
  for Truth. The five Doctrine lines are Joshua's own framing
  and the twenty hinge words a chosen selection; hinge-word
  definitions, Topic questions, why-lines and context lines,
  Personal Foundations worksheets, Reading Plan divisions,
  and Guided Trail stops and questions are original wording
  and arrangement written for this app. Which verses are chosen
  — and left out — is human curation, even where a topic is
  answered with Scripture. Scripture quoted in them is exact
  BSB, resolved from the bundled text; the selection around it
  is editorial and is labeled as such in the app.

- **Dictionaries (v69):** Easton's Bible Dictionary, M.G. Easton,
  *Illustrated Bible Dictionary* 3rd edition (Thomas Nelson, 1897),
  public domain; digitized text via CCEL / CrossWire SWORD module
  Easton. Smith's Bible Dictionary, edited by William Smith
  (1863; digitized text is the 1884 one-volume edition), public
  domain; CrossWire SWORD module Smith. Full entries for
  headwords reachable from a deep dive (Easton 1,915,
  Smith 1,823; completed v254), labeled in the app with
  source and year. Dated scholarship — background,
  not Scripture.
- **Cross-references (v69):** Treasury of Scripture Knowledge
  (first published c. 1830, Samuel Bagster), public domain, via
  the OpenBible.info cross-reference set, licensed CC BY 4.0
  (https://www.openbible.info/labs/cross-references/). Top ten
  references per verse shown (deepened v251 from top six;
  225,035 references across 29,320 verses; the one
  unreachable key, 3 John 1:15, merged into 3 John 1:14
  v261); verse text resolved from the
  bundled BSB at runtime.

- **Strong's full entries (v251):** Strong's Hebrew
  Dictionary (1894) and Greek Dictionary (1890), public
  domain, full entries keyed by number in Reference mode.
  Hebrew digital edition: Open Scriptures Hebrew Bible
  Project, HebrewStrong.xml, CC BY 4.0 — 8,513 of 8,513
  reachable numbers. Greek XML edition by Ulrik Petersen
  v1.4 (2007), public domain — 5,309 of 5,379 reachable
  numbers; 70 STEPBible extended numbers (G6000s and kin)
  have no Strong's entry; the Reference panel says so where the pill would stand.
- **Reference lexicons (v70; source labels v277;
  edition corrected v291):**
  Gesenius' Hebrew Lexicon, Wilhelm Gesenius, English
  translation by Samuel Prideaux Tregelles, public
  domain — one 1857 text through two labeled
  intermediate sources. Edition evidence: the
  Real Bible Translation Project dataset README and
  manifest name its Gesenius-Tregelles text 1857 and
  its page scans gesenius-tregelles-1857; the 1857
  impression's preface is dated Plymouth, Feb. 24,
  1857. The earlier 1847 label rested on the
  translation's first publication (1846/47) and is
  corrected here. 5,252 short extracts are via the
  Real Bible Translation Project (realbible.tech),
  CC BY 4.0 (that intermediate text was not
  collated against print here — parallel to the
  dataset limit below; neither side was checked
  against a printed page in this app);
  2,354 extracts are via the
  gesenius-hebrew-dictionary dataset named below.
  Each Root pill names the 1857 text; each caution
  names its intermediate source.
  Every standing extract checked against BDB (1906) senses,
  Strong's definition, and lemma glosses across checking
  batches 1-21 (the cited-verses-in-exact-BSB check
  belonged to the first verification pass only, 152
  extracts at that time, not a fourth basis over all),
  labeled checked in the app (960 corrected across
  checking batches, 940 standing in the corrected-label
  set: homograph leads trimmed or Hebrew reference
  numbering aligned to the BSB; 489 wrong-core/borderline
  extracts pulled across checking batches); zero unchecked
  among standing extracts. Missing-extracts batch 1
  (v273): the gesenius-hebrew-dictionary dataset in the
  MIT-licensed yesudas/bible-dictionary-app repository
  (Tregelles 1857 printing, public domain; 8,642
  headword articles, not collated against print here)
  matched headword-exact or folded-unique to the
  3,261 then-missing lemmas (first counted as 2,014
  candidates; reconstruction for batches 2-4 gives
  2,009 — corrected in the batch 4 note below, and
  remaining counts use 2,009); top 240 by occurrence
  checked against BDB senses, Strong's definition, and
  lemma glosses — 217 stand (extracts are exact
  substrings of that dataset's articles, homograph
  articles trimmed to the matching sense; not
  verified against a printed 1857 page), 23 rejected
  (fragment entries,
  wrong homograph, cross-reference only).
  Missing-extracts batch 2 (v282): next 320 matched
  candidates by occurrence (occ 17 to 6) checked the
  same way — 299 stand, 21 rejected (fragment,
  cross-reference only, wrong homograph).
  Missing-extracts batch 3 (v283): next 360 matched
  candidates by occurrence (occ 6 to 2) checked the
  same way — 329 stand, 31 rejected (fragment,
  cross-reference only, wrong homograph).
  Missing-extracts batch 4 (v284): next 400 matched
  candidates by occurrence (occ 2 to 1, H448 to
  H840) checked the same way — 370 stand, 30
  rejected (fragment, cross-reference only, wrong
  homograph). Candidate-count correction: the
  reconstruction used for batches 2-4 (currently
  missing plus the standing 1857 set, headword exact
  or folded-unique) gives 2,009 matched candidates,
  five fewer than the 2,014 first claimed in batch 1;
  the 2,009 basis is used from here. Extracts are
  exact substrings of dataset articles as fetched
  Dec 26, 2026 from the repository's main branch —
  no commit was pinned, so the substring claim is
  against the articles as fetched that day.
  Missing-extracts batch 5 (v285): next 360 matched
  candidates by occurrence (all occ 1, H856 to
  H4914) checked the same way — 317 stand, 43
  rejected (fragment, cross-reference only, wrong
  homograph).
  Missing-extracts batch 6 (v286): final 329 matched
  candidates by occurrence (all occ 1, H4922 to
  H8654) checked the same way — 296 stand, 33
  rejected (fragment, cross-reference only, wrong
  homograph). No-match route measured Dec 26, 2026:
  tier 1 encoding/variant/final-letter candidates
  144, tier 2 vowel-insensitive unique 358, tiers
  3-5 higher-risk 221, remaining 529 with no staged
  headword candidate — candidates for checking, not
  guaranteed extracts. No-match tier 1 (v287): 144
  encoding/variant candidates (3,032 occurrences)
  checked the same way — 119 stand, 25 rejected
  (H1419 H433 H130 H8018 H359 H3204 H469 H6410 H204 H2367 H7958 H8447 H3659 H5646 H5752 H6825 H1192 H5817 H6176 H7631 H8195 H8240 H2661 H3501 H5814 —
  cross-reference only, wrong homograph, fragment;
  cross-references not followed). No-match tier 2
  (v288): 358 vowel-insensitive candidates (4,403
  occurrences; 51 heads already claimed by a
  standing extract — 19 stand only where the
  article explicitly treats this form/sense, 32
  rejected) checked the same way — 288 stand, 70
  rejected (H369 H1934 H895 H370 H1250 H3767 H1251 H2914 H4763 H3122 H1933 H3136 H8550 H3099 H350 H1595 H1596 H4484 H4844 H6497 H7590 H7948 H513 H2910 H4810 H5004 H5108 H5622 H6724 H7780 H8335 H8474 H220 H1076 H1702 H1720 H1894 H2157 H2281 H2511 H2514 H2516 H2835 H2922 H3055 H3112 H3139 H3222 H3829 H4215 H4251 H4262 H4329 H4360 H4564 H4761 H4797 H4827 H4995 H5196 H7005 H7063 H7407 H7547 H7634 H7796 H7942 H8012 H8363 H8619 —
  cross-reference only, wrong homograph, fragment,
  root-vs-derivative; cross-references not
  followed). No-match tiers 3-5 (v289): 221
  higher-risk candidates (990 occurrences) checked
  the same way under strictest scrutiny — 119 stand,
  102 rejected (cross-reference only, wrong
  homograph/lexeme, fragment, root-vs-derivative;
  cross-references not followed). 7,606 extracts
  stand in all, every one checked; Hebrew numbers
  without one (907 of 8,513) show no Gesenius
  pill — of those, 378 were rejected (181 matched
  batches 1-6, 25 tier 1, 70 tier 2, 102 tiers 3-5)
  and 529 remain with no staged headword candidate
  (3,468 occurrences; 442 have a derivation target
  with a standing extract — a labeled root-pointer
  or a second source is the measured route, not
  looser matching); the extracts are a subset,
  never claimed complete. Fürst second source
  (v290, Joshua chose the hunt first): Julius
  Fürst, *A Hebrew & Chaldee Lexicon to the Old
  Testament*, translated by Samuel Davidson
  (1867, public domain), short extracts via the
  Real Bible Translation Project data (CC BY 4.0,
  credit "Real Bible Translation Project,
  realbible.tech"; rows second-AI-pass valid
  against page scans, not collated against print
  here). 276 high-confidence Strong's-linked
  candidates among the 907 numbers without a
  Gesenius extract checked against BDB senses,
  Strong's definition, and lemma glosses; 196
  stand checked, 80 rejected (wrong homograph,
  fragment, cross-reference only,
  root-vs-derivative, proper-name mismatch).
  Medium-confidence batch (v291): 146 candidates
  checked strict the same way; 47 stand, 99
  rejected (mostly compound proper names whose
  link lands on a generic component — house, son,
  Baal, eye — rather than the compound itself;
  wrong homograph, fragment, cross-reference
  only, root-vs-derivative). Low-confidence
  batch (v292): 211 candidates checked strict
  the same way; 53 stand, 158 rejected (mostly
  compound proper names and patronymics linked
  only to a generic component or base name;
  wrong homograph, fragment, cross-reference
  only, root-vs-derivative). Scope correction
  (v292): 81 under-H1000 numbers do carry Fürst
  links (17 high, 46 medium, 18 low best
  confidence) — the candidate lists ran H1000
  and up. Under-H1000 batch (v293): those 81
  checked strict the same way; 47 stand, 34
  rejected (mostly compound proper names linked
  only to a generic component or base name;
  wrong homograph, fragment, cross-reference
  only, root-vs-derivative). 343 Fürst extracts
  stand in all. Shown in Reference only where no
  Gesenius extract stands, labeled Fürst (1867),
  never as Gesenius; 564 numbers have neither
  extract (371 rejected across the high, medium,
  low, and under-H1000 batches; 193 truly with
  no Fürst link). Root-pointer batch (v294):
  count corrected — v293's "93 token evidence"
  subtracted one from the earlier 94, but seven
  of that set gained Fürst extracts in the
  under-H1000 batch, so the actual candidate set
  is 87. Basis reproduced from the shards: 504
  of the 564 have a Strong's derivation target
  carrying a standing Gesenius or Fürst extract
  (491 Gesenius), and 87 have the source
  consonantal form (NFKC-normalized, vowel marks
  stripped) standing as a substring inside that
  target extract. All 87 checked strict against
  BDB senses, Strong's definition, and lemma
  glosses; 57 stand as labeled root pointers
  (55 Gesenius targets, 2 Fürst targets), 30
  rejected (H313 H837 H838 H905 H1282 H1324 H1483 H1654 H1655 H1656 H1691 H1956 H2567 H2661 H2704 H2712 H2780 H2922 H3297 H3464 H3649 H4320 H4615 H7254 H7271 H7547 H7590 H8027 H8335 H8528).
  A pointer names no separate extract for the
  source number and opens the target article
  under its own number and source. Remainder:
  507 of the 564 have no root pointer — 30
  rejected candidates, 417 with a
  derivation-target extract but no
  consonantal-substring evidence, and 60 with
  no derivation target carrying a standing
  extract.
  Thayer's Greek-English Lexicon, Joseph
  Henry Thayer (1889), public domain; Every Promise edition,
  CC0. Full articles, no cap (v255), keyed by Strong's number:
  5,292 articles stand, covering 5,291 reachable numbers
  (one article is G2909, the base article for G2908,
  itself not a lemma number; 5,291 + 18 covered under
  base + 70 extended = 5,379 reachable); 13 entries
  restored v255 from a
  print transcription, 9 more restored v256 verified
  against print plus G2909 under its true key; 18 classic
  numbers have no separate Thayer article (the form is
  treated inside a base article, named in the app, and the
  pill opens that article); the 70 STEPBible extended
  numbers have no Thayer article at all, and the panel
  says so where the pill would stand (v260). Of those
  70, 39 carry Abbott-Smith (1922, public domain)
  senses added v544 by exact headword match in the
  TEI edition named above, checked against STEPBible
  glosses; 31 have neither. Hebrew side: 564 numbers
  have neither Gesenius nor Fürst extract (57 root
  pointers, 507 neither); the panel names the gap at
  the word (v544), BDB senses and Strong's standing.
- **Commentary (v70):** Jamieson-Fausset-Brown, *Commentary
  Critical and Explanatory on the Whole Bible* (1871), public
  domain; Matthew Henry, *Complete Commentary* (1706–1721),
  public domain. Digitized via CrossWire SWORD modules from
  CCEL texts. JFB shown as labeled full commentary notes (16,834,
  cap removed v255; its 11 chapters without a note show
  a labeled absence row, v261); Henry shown as labeled
  full commentary sections (4,249 sections, v304 —
  Joshua accepted the size; 19 small shards lazy-loaded
  in Reference only), never Scripture. Henry's Concise Commentary was not used: the
  abridgement's public-domain status could not be verified.
- **ISBE (v70):** *International Standard Bible Encyclopedia*,
  original edition edited by James Orr (1915), public domain,
  via CrossWire SWORD module ISBE v2.2. Subset of
  headwords only (3,992 dive/lemma-reachable headwords;
  openings about 1,800 chars from v304 — 3,050 entries
  stand complete, 942 labeled openings; reserve added
  v254; 10 empty source entries excluded), labeled
  dated scholarship; bare "See X"
  cross-references are followed in the app when X
  stands in this copy and named as absent when it
  does not (v261). The 1979–1995 revised
  edition is copyrighted and was not used.
- **Ancient context (v70):** Josephus in William Whiston's
  translation (1737) and Philo in Charles Duke Yonge's
  translation (1854–55), both public domain. Context lines are
  plain summaries written for this app; disputed wording is
  labeled.

- **Kid stories (v71):** Elsie E. Egermeier, *Bible-Story Book*
  (Gospel Trumpet Company, Anderson, Indiana, 1922). US public
  domain (published before 1931); digitized scan via Internet
  Archive (biblestorybook00eger). Titles, references, and
  shortened openings (217 of 232; 15 openings were too
  scan-damaged and stand as title + reference, with the card
  saying so), cleaned from the scan. Cards with an opening
  are labeled in the app "Retelling, shortened and cleaned
  from Egermeier (1922). Not Scripture"; damaged-opening
  cards do not claim shortened. Think and Dig-in questions
  are Radar questions, and Dig-in answers name the story
  opening as their source. A story card matches
  345 of 1,189 chapters (about three in ten). Fine tune v73
  (Joshua, Dec 24 2026: "Rename titles. Keep them plain"):
  30 dated/frank 1922 titles renamed editorially in plain,
  kind, kid-clear words; each renamed card is labeled
  "Title simplified from the 1922 original" so the new
  title is never claimed as Egermeier's. Story text,
  references, and chapter matching are untouched. Data
  repairs v77 repaired 4 scan-damaged titles in plain words
  under the same simplified-title label — 34 simplified
  titles in all (30 + 4), and the other 198 titles stand
  as printed. Later revised editions
  (1955 onward) are not public domain and were not used; the
  Egermeier trademark is not claimed. Foster's *Story of the
  Bible* (1911) and Doré's engravings (1866) were researched
  and deferred — see README v71 entry.

- **Privacy (v148, hosting v152):** Hosted on GitHub
  Pages with zero app-level analytics or cookies; no
  account, ads, or tracking. Journal, place, plans,
  and seeds live in browser storage on the device;
  Radar sends none of them anywhere. GitHub, like any
  host, logs basic connection metadata when the site
  loads — IP address, time, files requested. The
  attribution links in this file and the README open
  third-party sites, leaving Radar's local-first
  sandbox; inside the app, source names are plain
  text with no external links. Speak dictation uses the browser's speech
  recognition, which may send voice to the browser
  maker's service to make text; Radar stores no audio.
  The .json backup is plain readable — anyone with
  the file can read or import it — and Radar has no
  lock or PIN on a shared device.

- **License (v232):** Joshua Lovegrove's own code and
  original editorial material are MIT-licensed (see
  LICENSE, chosen Dec 25, 2026). Everything above
  keeps its own terms — public domain stays public
  domain, CC BY 4.0 stays CC BY 4.0 — and is not
  relicensed by the MIT file.

- **Verse-match layer (v257, guarded v258):** derived from STEPBible TAHOT/TAGNT alignment (Tyndale House / STEPBible.org, CC BY 4.0) by guarded unique gloss-match — 16,126 rows, labeled verse match only, never a verified trace.

## Ebooks shelf

Public-domain books beside Scripture, never Scripture itself.
Shelf rule: a requested book must be public domain, or it
cannot be added.

- The Pilgrim's Progress, Part One — John Bunyan (1678).
  Project Gutenberg eBook #131, public domain in the USA,
  transcription by SeeWei Toh and Alan R. Light.
- All of Grace — Charles Spurgeon (1886), modern-English
  edition by Common Weal Press, dedicated to the public
  domain under the Creative Commons CC0 1.0 Universal
  Public Domain Dedication. Source:
  https://commonwealpress.org/files/all-of-grace/all-of-grace-modern-reader.html
  Scripture in that edition is quoted from the Berean
  Standard Bible, kept closer to the author's own Bible
  where his argument rests on its wording (front matter
  in the book names this). Source file SHA-256
  c7e9cd670b9b1cd801394e9d9d260164550021d4800208e2ed6b7e24c318a9cb.
