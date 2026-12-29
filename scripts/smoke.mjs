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
check("display themes stand", css.includes('data-display="oled"') && css.includes('data-display="sepia"') && css.includes('data-display="eink"'));
check("grammar toggle stands", idx.includes("grammarToggle") && app.includes("grammar-badge"));
check("scrubber toggle stands", idx.includes("scrubberToggle") && app.includes("chapter-scrubber"));
check("collections fold stands", idx.includes("collectionsFold"));
check("storage meter stands", idx.includes("storageMeter"));
check("archive road stands", idx.includes("archiveZipBtn") && app.includes("zipStore"));
check("delta cache migration stands", sw.includes("Delta updates v534"));
check("practice verse stands", app.includes("Practice verse"));
check("thread canvas stands", app.includes("renderThreadCanvas") && app.includes("THREAD_STAGES"));
check("connection filters stand", app.includes("connection-filters") && app.includes("aria-pressed"));
check("save path stands", app.includes("saveStudyPath") && app.includes("crumbSavePath"));
check("go deeper stands", app.includes("Go deeper on this chapter"));
check("share capsule stands", app.includes("Share capsule v535") && app.includes("bootCapsuleWord"));
check("inverted search index stands", app.includes("buildSearchIndexIdle") && app.includes("searchIndex"));
check("delegated word taps stand", app.includes('closest(".word[data-word]")'));
check("content-visibility stands", css.includes("content-visibility:auto"));
check("idle startup stands", app.includes("Idle startup v536"));
check("haptics toggle stands", idx.includes("hapticsToggle") && app.includes("navigator.vibrate(10)"));
check("cellular Full warning stands", app.includes("Tap again to download on this connection"));
check("bottom sheet peeks stand", css.includes("Mobile movers v537") && css.includes("align-items:flex-end"));
check("chrome user-select stands", css.includes("user-select:none") && css.includes("user-select:text"));
check("no duplicate scrubber toggle", (idx.match(/id="scrubberToggle"/g) || []).length === 1);
check("word story plain-first stands", app.includes("word-story") && app.includes("plainFirst"));
check("pronunciation pill stands", app.includes("appendPronunciationPill") && app.includes("device voice, aid only"));
check("meta copy reader-focused", idx.includes("has not had an independent scholarly review") && !idx.includes("outside AI witness") && !idx.includes("relitigated"));
check("perf2 idle prefetch + LRU + cap20", app.includes("Idle prefetch v540") && app.includes("CHAPTER_WORD_CACHE_CAP = 1500") && app.includes("shownCount + 20"));
check("exact scroll history stands", app.includes("radarScroll") && app.includes('scrollRestoration = "manual"'));
check("majority delta stands", app.includes("expandDelta") && app.includes("Storage shrink v542"));
check("modular packs stand", idx.includes("downloadLanguagesBtn") && idx.includes("downloadCommentariesBtn") && app.includes("offlinePackFileList") && app.includes("Modular packs v543"));
check("lexicon gaps stand", app.includes("Lexicon gaps v544") && app.includes("lexiconGapNote") && app.includes("EXTENDED_SENSES"));
check("five weaknesses v545", app.includes("Five weaknesses v545") && (idx.match(/id="dualBackupBtn"/g) || []).length === 1 && (idx.match(/id="archiveZipBtn"/g) || []).length === 1 && app.includes("Share to Files / iCloud") && idx.includes("same signing key every update") && idx.includes("early drafts") && idx.includes("not collated against"));
check("gemini cons v546", app.includes("Gemini cons v546") && idx.includes("More choices") && idx.includes("Open this link in a browser"));
check("review fix real v547", app.includes("Review fix real v547") && idx.includes("Five lines, one plain summary") && !idx.includes("Five core truths"));
check("ease fix v548", app.includes("Ease fix v548") && idx.includes("Start here") && idx.indexOf("guide-start") < idx.indexOf("guide-mission"));
check("hierarchy v550", app.includes("Hierarchy v550") && idx.includes("Clean page") && !idx.includes("👁 Study"));
check("subtraction v549", app.includes("Subtraction v549") && !idx.includes('id="printSheetBtn"') && app.includes('mkMore("Print study sheet"'));
check("freeze check v551", app.includes("Freeze check v551") && !idx.includes("firstChapterChoices") && idx.includes("Skip — just read"));
check("panel fix v552", app.includes("Panel fix v552") && app.includes("secondary-action locked-seed-open") && app.includes("Strong's index"));
check("audit targets v553", app.includes("Audit targets v553") && app.includes("starting gloss"));
check("hunt fix v554", app.includes("Hunt fix v554") && idx.includes("Restore from a backup file:"));
check("study tab v555", app.includes("Study tab v555") && idx.indexOf('data-study-seed="topics-foundations"') < idx.indexOf('data-study-seed="concordance"') && idx.includes("Web v598"));
check("transitions v556", app.includes("Transitions v556") && idx.includes("Export backup file</button>"));
check("context preservation v557", app.includes("Context preservation v557") && app.includes('pauseListen("interrupted")'));
check("quality v558", app.includes("Quality v558") && app.includes("Counts show how often") && idx.includes("place, journal, plans, settings"));
check("evidence audit v559", app.includes("Evidence audit v559") && app.includes("across Bible verses in STEPBible word") && app.includes("related theme, not same word") && app.includes("not a meaning verdict"));
check("reliability v560", app.includes("Reliability v560") && idx.includes("Web v598") && app.includes("Commentary already loaded here") && css.includes("Reliability v560"));
check("break lifecycle v561", app.includes("Break lifecycle v561") && app.includes("Not searched") && css.includes("forced-colors: active"));
check("content integrity v562", app.includes("Content integrity v562") && app.includes("Remove collection") && css.includes("Content integrity v562"));
check("cross-feature v563", app.includes("Cross-feature v563") && app.includes("function quoteBsbVerse") && idx.includes("Web v598"));
check("consistency v564", app.includes("Consistency v564") && app.includes("ch.length === verseCount(bookIdx, ci + 1)") && idx.includes("Web v598"));
check("canonical integrity v565", app.includes("Canonical integrity v565") && app.includes(".micro-tip-wrap .micro-tip:not(.hidden)") && css.includes("unicode-bidi:isolate") && idx.includes("Web v598"));
check("concurrency v566", app.includes("Concurrency v566") && app.includes("let searchToken = 0") && app.includes("cache.rawSeen") && idx.includes("Web v598"));
check("security durability v567", app.includes("Security durability v567") && app.includes("radar-journal-relock") && app.includes("function mdSafeText") && app.includes("standingSegments") && idx.includes("Web v598"));
check("sensitive state v568", app.includes("Sensitive state v568") && app.includes("other tab copy") && !app.includes('"My note: "') && idx.includes("Content-Security-Policy") && idx.includes("Web v598"));
check("privacy retention v569", app.includes("Privacy retention v569") && app.includes("every match") && idx.includes("frame-src 'none'") && idx.includes("Web v598"));
check("verification v570", app.includes("Verification v570") && idx.includes("Secure Folder (Samsung)") && idx.includes("separate from any copy outside") && idx.includes("Web v598"));
check("cache migration v571", app.includes("Cache migration v571") && idx.includes("Web v598"));
check("runtime recovery v572", app.includes("Runtime recovery v572") && idx.includes("Web v598"));
check("shard completeness v573", app.includes("Shard completeness v573") && app.includes("SHARD_RECORD_COUNTS") && app.includes("fetchAndKeep") && idx.includes("Web v598"));
check("semantic integrity v574", app.includes("Semantic integrity v574") && app.includes("SHARD_ANCHORS") && app.includes("first language") && idx.includes("Web v598"));
check("token alignment v575", app.includes("Token alignment v575") && app.includes("foldScript") && idx.includes("Web v598"));
check("uncertainty v576", app.includes("Uncertainty v576") && app.includes("align-none-caution") && idx.includes("Web v598"));
check("exact evidence v577", app.includes("Exact evidence v577") && app.includes("glossWords") && idx.includes("Web v598"));
check("saved study v578", app.includes("Saved study v578") && app.includes("alignNone: !!e.alignNone") && idx.includes("Web v598"));
check("lifecycle v579", app.includes("Lifecycle v579") && app.includes("trailByContent") && app.includes("backupBuildNote") && idx.includes("Web v598"));
check("runtime lifecycle pins", app.includes("radar-journal-relock") && app.includes("storageFailText") && sw.includes("radar-") && app.includes("saved in Radar v") && app.includes("earlier planting"));
check("merge semantics v580", app.includes("Merge semantics v580") && app.includes("trailByContent") && app.includes("no readable build stamp") && idx.includes("Web v598"));
check("recovery v581", app.includes("Recovery v581") && app.includes("backupDataCheck") && app.includes("damage check does not match") && idx.includes("Web v598"));
check("audio sync v582", app.includes("Audio sync v582") && app.includes("announceListenState") && idx.includes('id="listenMiniStatus"') && idx.includes("Web v598"));
check("accessibility audio pins", idx.includes('id="listenStatus" class="note listen-status" role="status"') && app.includes('pauseListen("interrupted")') && css.includes("forced-colors: active") && idx.includes("Skip to Scripture"));
check("learning playback v583", app.includes("Learning playback v583") && app.includes("refreshPlanState") && app.includes("listenDeadChecks") && app.includes("sayProgress") && idx.includes("Web v598"));
check("semantic race v584", app.includes("Semantic race v584") && app.includes("planRestartDays") && app.includes("verseSpoke") && idx.includes("Web v598"));
check("trust paths v585", app.includes("Trust paths v585") && app.includes("alphaTokens") && app.includes("out.collections") && idx.includes("Web v598"));
check("destination identity v586", app.includes("Destination identity v586") && app.includes("chapters === 1") && idx.includes("Web v598"));
check("failure recovery v587", app.includes("Failure recovery v587") && app.includes("Import not started") && sw.includes("retryHit") && css.includes("page-hidden{") && idx.includes("Web v598"));
check("all of grace v588", app.includes("All of Grace v588") && app.includes("data/ebook-grace.js") && app.includes("ebook-shelf-pill") && idx.includes("Web v598"));
check("gemini cons v590", app.includes("Gemini cons v590") && app.includes("radar-drafts-encrypted") && app.includes("ebook-tap-note") && app.includes("PageDown") && idx.includes("Web v598"));
check("gemini round 2 v591", app.includes("Gemini round 2 v591") && app.includes("Word taps rest outside the BSB") && idx.includes("jump ten verses") && idx.includes("Web v598"));
check("cache migration guard pinned", sw.includes("if (complete) await caches.delete(key)") && sw.includes('!key.startsWith("radar-")'));
check("gemini round 3 v592", app.includes("Gemini round 3 v592") && app.includes("encrypt-change") && idx.includes("journalEncryptChange") && app.includes('store.set("scrubber", scrubberOn)') && app.includes("Ebook text loaded here") && idx.includes("Web v598"));
check("gemini round 4 v593", app.includes("Gemini round 4 v593") && app.includes("Load & search text") && idx.includes("Chapter scrubber puts a thumb bar") && idx.includes("Web v598"));
check("lowest first v594", app.includes("Lowest first v594") && app.includes('new Set(["begin"])') && idx.includes("Settings \u2192 Chapter scrubber") && app.includes("can wait for Wi-Fi") && idx.includes("Web v598"));
check("lowest priority v595", app.includes("Lowest priority v595") && app.includes("Load & search text") && app.includes("ebook-note-page") && idx.includes("Web v598"));
check("reliability word panel v596", app.includes("Reliability + word panel v596") && app.includes("small saved-words") && app.includes("written before the Dead Sea Scrolls") && idx.includes("Web v598"));
check("ease security v597", app.includes("Ease + security v597") && app.includes("Foundations answers and") && app.includes("both plain readable") && idx.includes("Web v598"));
check("first-time accessibility v598", app.includes("First-time + accessibility v598") && app.includes("function inAppBannerStanding()") && idx.indexOf('id="easySwitch"') < idx.indexOf('id="settingsAdvancedBody"') && idx.includes("Web v598"));
process.exit(fails ? 1 : 0);
