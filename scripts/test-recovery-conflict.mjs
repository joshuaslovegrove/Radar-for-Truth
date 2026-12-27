/* Two-tab recovery conflict test (v385, Copilot
   audit, Joshua Dec 26 2026 10:07 PM; v386
   fail-closed stamp case, 10:12 PM; v387
   preserve-recovery removal case, 10:16 PM;
   v388 atomic per-key stamp case, 10:20 PM;
   v389 same-key fail-closed case, 10:24 PM;
   v390 atomic commit case, 10:27 PM;
   v391 fence older tabs case, 10:33 PM;
   v392 export-waits-for-recovery case,
   10:36 PM; v393 preserve-restore case,
   10:39 PM; v394 malformed-recovery case,
   10:42 PM; v395 serialize-recovery case,
   10:47 PM; v396 serialize-import case,
   10:53 PM; v397 saves-wait-for-import case,
   10:57 PM; v398 delayed-heartbeat case,
   11:03 PM; v399 no-lock export import
   window case, 11:09 PM; v400 import
   window record case, 11:12 PM; v401 import
   arbitration case, 11:16 PM; v402 reclaim
   abandoned claims case, 11:20 PM; v403
   import crash recovery case, 11:26 PM; v404
   missing snapshot row case, 11:41 PM; v405
   completion marker case, 11:47 PM; v406
   serialize crash recovery case, 11:54 PM;
   v407 fence pre-v406 recovery case,
   Dec 27 12:01 AM; v408 stale presence
   handshake case, 12:07 AM; v409
   no-closed-tab-override case, 12:15 AM;
   v410 consistent paused copy case,
   12:21 AM; v411 validate paused copy
   payload case, 12:27 AM; v412 malformed
   import window case, 12:33 AM; v413
   impossible import-window state case,
   12:40 AM; v414 marker timestamps case,
   12:44 AM; v415 duplicate import-window
   IDs case, 12:50 AM; v416 snapshot
   identity case, 12:54 AM; v417 snapshot
   content integrity case, 12:58 AM; v418
   consistent snapshot capture case,
   Dec 27 1:10 AM; v419 save/import race
   recheck case, Dec 27 1:39 AM; v420
   deferred replay binding case,
   Dec 27 1:44 AM; v421 quota supersede
   warning case, Dec 27 1:49 AM; v423
   Gemini audit invalid reclaim notice
   case, Dec 27 2:04 AM; v424 Gemini
   chunk-3 merge/unique-id/highlight
   cases, Dec 27 2:14 AM; v425 Gemini
   chunk-1 trail/listen/sleep cases,
   Dec 27 2:21 AM; v426 Gemini
   chunk-2 citation/morphology/bridge/
   preview/ribbon-cleanup cases,
   Dec 27 2:22 AM; v428 Gemini styles
   Fruit-draft auto-expand cases,
   Dec 27 2:40 AM).
   Extracts compareWriteStamps and recoveryDecision
   from app.js itself, then simulates two tabs
   sharing one localStorage, one write-stamp map,
   and one IndexedDB recovery store. Run:
     node scripts/test-recovery-conflict.mjs
   Exits 1 on any failure. */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appJs = readFileSync(join(here, "..", "app.js"), "utf8");

function extract(name) {
  let start = appJs.indexOf("function " + name + "(");
  if (start >= 6 &&
      appJs.slice(start - 6, start) === "async ") {
    start -= 6;
  }
  if (start < 0) throw new Error("missing " + name);
  let depth = 0;
  for (let i = appJs.indexOf("{", start); i < appJs.length; i++) {
    if (appJs[i] === "{") depth++;
    else if (appJs[i] === "}" && --depth === 0) {
      return appJs.slice(start, i + 1);
    }
  }
  throw new Error("unbalanced " + name);
}
const { compareWriteStamps, recoveryDecision,
  buildFenceDecision, unfencedTabDecision } = new Function(
  extract("compareWriteStamps") + "\n" +
  extract("recoveryDecision") + "\n" +
  extract("buildFenceDecision") + "\n" +
  extract("unfencedTabDecision") +
  "\nreturn { compareWriteStamps, recoveryDecision," +
  " buildFenceDecision, unfencedTabDecision };")();

let failures = 0;
function expect(label, got, want) {
  const ok = got === want;
  if (!ok) failures++;
  console.log((ok ? "PASS" : "FAIL") + " " + label +
    (ok ? "" : " — got " + JSON.stringify(got) +
      ", want " + JSON.stringify(want)));
}

/* Independent digest oracle for seeded v417
   snapshots: SHA-256 over the canonical
   manifest encoded as UTF-16BE code units. */
function snapshotDigestFor(id, tab, startedAt,
    data) {
  const entries = Object.keys(data).sort()
    .map(k => [k, data[k]]);
  const manifest =
    "radar-for-truth-import-snapshot-content-v1\n" +
    JSON.stringify([id, tab, startedAt, entries]);
  const bytes = Buffer.from(manifest, "utf16le");
  bytes.swap16();
  return "sha256:" + createHash("sha256")
    .update(bytes).digest("hex");
}

/* Shared device state. */
function freshDevice() {
  return { ls: {}, stamps: {}, recovery: {} };
}
/* One tab: stamps are [time, sequence, tab]. */
function tab(device, id, clock) {
  let seq = 0;
  const stamp = () => [clock.now, ++seq, id];
  return {
    /* Normal save: stamp recorded before value. */
    save(key, value) {
      const s = stamp();
      device.stamps[key] = s;
      device.ls[key] = value;
      delete device.recovery[key];
      return s;
    },
    /* Refused save: stamp may land, value does not;
       recovery copy carries the same stamp. */
    refusedSave(key, value, stampLands = true) {
      const s = stamp();
      if (stampLands) device.stamps[key] = s;
      device.recovery[key] = { key, value, stamp: s, at: s[0] };
      return s;
    },
    remove(key) {
      device.stamps[key] = stamp(); /* tombstone */
      delete device.ls[key];
      delete device.recovery[key];
    },
    /* Reopen Radar: restore pass over recovery rows. */
    reopen() {
      for (const row of Object.values(device.recovery)) {
        const rowStamp = Array.isArray(row.stamp)
          ? row.stamp : [row.at || 0, 0, ""];
        const decision = recoveryDecision(rowStamp,
          device.stamps[row.key],
          device.ls[row.key] ?? null, row.value);
        if (decision === "restore") {
          device.ls[row.key] = row.value;
          device.stamps[row.key] = rowStamp;
        }
        delete device.recovery[row.key];
      }
    },
  };
}

const KEY = "radar.journal";

/* 1. The Copilot case: tab A refused, tab B saves
      newer, reopening must not restore stale A. */
{
  const d = freshDevice(); const clock = { now: 1000 };
  const a = tab(d, "tabA", clock), b = tab(d, "tabB", clock);
  d.ls[KEY] = "old";
  a.refusedSave(KEY, "A words");
  clock.now = 2000;
  b.save(KEY, "B newer words");
  /* B's save could not delete A's recovery copy
     in the real app when B never knew of it;
     put it back to prove the stamp decides. */
  d.recovery[KEY] = { key: KEY, value: "A words",
    stamp: [1000, 1, "tabA"], at: 1000 };
  a.reopen();
  expect("stale recovery discarded over newer tab save",
    d.ls[KEY], "B newer words");
  expect("stale recovery copy cleared",
    KEY in d.recovery, false);
}

/* 2. Refused write alone: stamp landed, value did
      not — equal stamp restores it. */
{
  const d = freshDevice(); const clock = { now: 1000 };
  const a = tab(d, "tabA", clock);
  d.ls[KEY] = "old";
  a.refusedSave(KEY, "A words");
  a.reopen();
  expect("refused write restored on reopen",
    d.ls[KEY], "A words");
}

/* 3. Refused write, stamp also refused: stored
      stamp is older, recovery still restores. */
{
  const d = freshDevice(); const clock = { now: 1000 };
  const a = tab(d, "tabA", clock);
  d.ls[KEY] = "old"; d.stamps[KEY] = [500, 1, "tabA"];
  a.refusedSave(KEY, "A words", false);
  a.reopen();
  expect("refused write restored when stamp refused too",
    d.ls[KEY], "A words");
}

/* 4. Removal in another tab wins over stale
      recovery (tombstone stamp). */
{
  const d = freshDevice(); const clock = { now: 1000 };
  const a = tab(d, "tabA", clock), b = tab(d, "tabB", clock);
  d.ls[KEY] = "old";
  a.refusedSave(KEY, "A words");
  clock.now = 2000;
  b.remove(KEY);
  d.recovery[KEY] = { key: KEY, value: "A words",
    stamp: [1000, 1, "tabA"], at: 1000 };
  a.reopen();
  expect("removal tombstone beats stale recovery",
    KEY in d.ls, false);
}

/* 5. Legacy v384 row (time only) vs newer save,
      and legacy row alone. */
{
  const d = freshDevice(); const clock = { now: 2000 };
  const b = tab(d, "tabB", clock);
  d.ls[KEY] = "old";
  b.save(KEY, "B newer words");
  d.recovery[KEY] = { key: KEY, value: "legacy",
    at: 1000 };
  b.reopen();
  expect("legacy row discarded over newer save",
    d.ls[KEY], "B newer words");

  const d2 = freshDevice();
  d2.ls[KEY] = "old";
  d2.recovery[KEY] = { key: KEY, value: "legacy",
    at: 1000 };
  tab(d2, "tabA", { now: 2000 }).reopen();
  expect("legacy row alone restores", d2.ls[KEY], "legacy");
}

/* 6. Newer refused save in tab B replaces A's
      recovery copy; reopening restores B's. */
{
  const d = freshDevice(); const clock = { now: 1000 };
  const a = tab(d, "tabA", clock), b = tab(d, "tabB", clock);
  d.ls[KEY] = "old";
  a.refusedSave(KEY, "A words");
  clock.now = 2000;
  b.refusedSave(KEY, "B words");
  a.reopen();
  expect("newer refused save wins recovery store",
    d.ls[KEY], "B words");
}

/* 7. Same-millisecond stamps compare
      deterministically and antisymmetrically. */
{
  const s1 = [1000, 1, "tabA"], s2 = [1000, 1, "tabB"];
  expect("same-ms tiebreak is antisymmetric",
    compareWriteStamps(s1, s2) ===
      -compareWriteStamps(s2, s1), true);
  expect("missing stamp is oldest",
    compareWriteStamps(null, s1), -1);
  expect("equal stamps compare equal",
    compareWriteStamps(s1, [1000, 1, "tabA"]), 0);
}


/* 8. Fail closed v386 (Copilot): an older
      recovery row stands, then a newer save's
      stamp write fails while the value
      write itself would succeed. The save must
      be refused whole — value never lands
      unstamped, newer words stay pending and
      replace the older recovery row, Export
      notice shows — and reopening restores the
      newer words, never the older row. This
      case runs the real safeLocalSet,
      recordWriteStamp, and recoveryDecision
      extracted from app.js. */
{
  const sandbox = new Function(
    "localStorage", "recoveryStore", "notices",
    "const pendingFailedWrites = {};\n" +
    "const pendingWriteStamps = {};\n" +
    "const savedThisVisit = new Set();\n" +
    "const recoveryKeysKnown = new Set();\n" +
    "const WRITE_STAMPS_KEY = \"radar.writeStamps\";\n" +
    "const WRITE_STAMP_PREFIX = \"radar-write-stamp:\";\n" +
    "const BUILD_FENCE_KEY = \"radar-build-fence\";\n" +
    "const BUILD_TAB_PREFIX = \"radar-build-tab:\";\n" +
    "const BUILD_SHUTDOWN_REQUEST_KEY =" +
    " \"radar-recovery-shutdown-request\";\n" +
    "const BUILD_SHUTDOWN_ACK_PREFIX =" +
    " \"radar-build-shutdown-ack:\";\n" +
    "const RECOVERY_GENERATION_KEY =" +
    " \"radar-recovery-generation\";\n" +
    "const RECOVERY_INFLIGHT_PREFIX =" +
    " \"radar-recovery-inflight:\";\n" +
    "let fencedByNewerBuild = 0;\n" +
    "let importLockHeld = false;\n" +
    "const IMPORT_WINDOW_PREFIX =" +
    " \"radar-import-window:\";\n" +
    "const IMPORT_WINDOW_RECLAIMED_PREFIX =" +
    " \"radar-import-window-reclaimed:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_PREFIX =" +
    " \"radar-import-recovery-claim:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_ABANDONED_MS =" +
    " 30000;\n" +
    "const IMPORT_CLAIM_ABANDONED_MS = 30000;\n" +
    "const IMPORT_SNAPSHOT_PREFIX =" +
    " \"__radar_import_snapshot__:\";\n" +
    "const IMPORT_RUNNING_ABANDONED_MS = 30000;\n" +
    "const RADAR_BUILD = 404;\n" +
    "let activeImportWindowId = null;\n" +
    "let importCrashRecoveredThisVisit = false;\n" +
    "let exportSnapshotBusy = false;\n" +
    "let deferredImportWrites = [];\n" +
    "let deferredImportTimer = null;\n" +
    "let deferredImportFlushInFlight = false;\n" +
    "function recoveryLockSupported() { return false; }\n" +
    "function withRecoveryLock(run) {" +
    " return Promise.resolve().then(run); }\n" +
    "function showBuildFenceWarning() {}\n" +
    "const writeTabId = \"tabB\";\n" +
    "let writeSeq = 0;\n" +
    "function recoveryPut(key, value, stamp) {\n" +
    "  recoveryKeysKnown.add(key);\n" +
    "  recoveryStore[key] = { key, value, stamp,\n" +
    "    at: stamp[0] };\n" +
    "  return Promise.resolve(true);\n" +
    "}\n" +
    "function recoveryDelete(key) {\n" +
    "  delete recoveryStore[key];\n" +
    "  return Promise.resolve(true);\n" +
    "}\n" +
    "function showStorageFailure() { notices.count++; }\n" +
    extract("olderActiveTabBuilds") + "\n" +
    extract("recoveryBlockedByOlderTab") + "\n" +
    extract("makeWriteStamp") + "\n" +
    extract("compareWriteStamps") + "\n" +
    extract("recoveryDecision") + "\n" +
    extract("writeStampKey") + "\n" +
    extract("parseWriteStamp") + "\n" +
    extract("parseWriteCommit") + "\n" +
    extract("writeStampKeysFor") + "\n" +
    extract("readWriteStamp") + "\n" +
    extract("readWriteCommit") + "\n" +
    extract("reapplyWriteCommit") + "\n" +
    extract("recordWriteStamp") + "\n" +
    extract("validImportWindowRecord") + "\n" +
    extract("readImportWindowRecords") + "\n" +
    extract("readImportWindows") + "\n" +
    extract("malformedImportWindows") + "\n" +
    extract("showMalformedImportWindowWarning") + "\n" +
    extract("importClaimAbandoned") + "\n" +
    extract("readImportWindowReclaim") + "\n" +
    extract("importWindowReclaimedAt") + "\n" +
    extract("reclaimAbandonedImportClaims") + "\n" +
    extract("importWindowActiveElsewhere") +
    "\n" + extract("importWindowSignaturesElsewhere") +
    "\n" + extract("importWindowChangedSince") + "\n" +
    extract("activeImportWindowStanding") + "\n" +
    extract("showImportWaitNotice") + "\n" +
    extract("hideImportWaitNotice") + "\n" +
    extract("scheduleDeferredImportFlush") + "\n" +
    extract("deferredWriteSuperseded") + "\n" +
    extract("flushDeferredImportWrites") + "\n" +
    extract("deferWriteDuringImport") + "\n" +
    extract("supersedeDeferredWrite") + "\n" +
    extract("safeLocalSet") + "\n" +
    extract("safeLocalSetNow") + "\n" +
    "return { safeLocalSet, pendingFailedWrites,\n" +
    "  pendingWriteStamps, recoveryDecision,\n" +
    "  readWriteStamp };");

  const lsData = {};
  lsData[KEY] = "old words";
  lsData["radar.writeStamps"] = JSON.stringify(
    { [KEY]: [500, 1, "tabA"] });
  const recoveryStore = {};
  /* Older recovery row from an earlier refusal. */
  recoveryStore[KEY] = { key: KEY, value: "older row",
    stamp: [1000, 1, "tabA"], at: 1000 };
  const notices = { count: 0 };
  /* Stamp-map write fails; value write would pass. */
  const localStorageStub = {
    getItem: k => (k in lsData ? lsData[k] : null),
    setItem: (k, v) => {
      if (k.indexOf("radar-write-stamp:") === 0) {
        throw new Error("quota at stamp key");
      }
      lsData[k] = String(v);
    },
    removeItem: k => { delete lsData[k]; },
  };
  const realNow = Date.now;
  Date.now = () => 2000;
  let env;
  try {
    env = sandbox(localStorageStub, recoveryStore, notices);
    var saved = env.safeLocalSet(KEY, "B newer words");
  } finally { Date.now = realNow; }
  expect("stamp failure refuses the save", saved, false);
  expect("unstamped value never lands",
    lsData[KEY], "old words");
  expect("newer words stay pending for Export",
    env.pendingFailedWrites[KEY], "B newer words");
  expect("recovery row replaced by newer words",
    recoveryStore[KEY].value, "B newer words");
  expect("storage notice offered", notices.count > 0, true);
  /* Reopen: the newer recovery row restores over
     the old value; the older row is gone. */
  const row = recoveryStore[KEY];
  const decision = env.recoveryDecision(row.stamp,
    env.readWriteStamp(KEY), lsData[KEY], row.value);
  expect("reopen restores newer, not older row",
    decision, "restore");
  if (decision === "restore") lsData[KEY] = row.value;
  expect("newer words in place after reopen",
    lsData[KEY], "B newer words");

  /* Control: stamp records fine, save lands. */
  const okData = {};
  const okStub = {
    getItem: k => (k in okData ? okData[k] : null),
    setItem: (k, v) => { okData[k] = String(v); },
    removeItem: k => { delete okData[k]; },
  };
  const okEnv = sandbox(okStub, {}, { count: 0 });
  expect("stamped save still lands",
    okEnv.safeLocalSet(KEY, "fine"), true);
  expect("stamped value in place", okData[KEY], "fine");
}


/* 9. Preserve recovery v387 (Copilot): a
      pending refused save stands, then a
      removal whose tombstone stamp write is
      refused. The removal must fail whole and
      keep the recovery copy — it holds the
      only version of the newer words — so a
      reload restores them. Runs the real
      safeLocalSet and safeLocalRemove
      extracted from app.js. */
{
  const sandbox = new Function(
    "localStorage", "recoveryStore", "notices",
    "const pendingFailedWrites = {};\n" +
    "const pendingWriteStamps = {};\n" +
    "const savedThisVisit = new Set();\n" +
    "const recoveryKeysKnown = new Set();\n" +
    "const WRITE_STAMPS_KEY = \"radar.writeStamps\";\n" +
    "const WRITE_STAMP_PREFIX = \"radar-write-stamp:\";\n" +
    "const BUILD_FENCE_KEY = \"radar-build-fence\";\n" +
    "const BUILD_TAB_PREFIX = \"radar-build-tab:\";\n" +
    "const BUILD_SHUTDOWN_REQUEST_KEY =" +
    " \"radar-recovery-shutdown-request\";\n" +
    "const BUILD_SHUTDOWN_ACK_PREFIX =" +
    " \"radar-build-shutdown-ack:\";\n" +
    "const RECOVERY_GENERATION_KEY =" +
    " \"radar-recovery-generation\";\n" +
    "const RECOVERY_INFLIGHT_PREFIX =" +
    " \"radar-recovery-inflight:\";\n" +
    "let fencedByNewerBuild = 0;\n" +
    "let importLockHeld = false;\n" +
    "const IMPORT_WINDOW_PREFIX =" +
    " \"radar-import-window:\";\n" +
    "const IMPORT_WINDOW_RECLAIMED_PREFIX =" +
    " \"radar-import-window-reclaimed:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_PREFIX =" +
    " \"radar-import-recovery-claim:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_ABANDONED_MS =" +
    " 30000;\n" +
    "const IMPORT_CLAIM_ABANDONED_MS = 30000;\n" +
    "let deferredImportWrites = [];\n" +
    "let deferredImportTimer = null;\n" +
    "let deferredImportFlushInFlight = false;\n" +
    "function recoveryLockSupported() { return false; }\n" +
    "function withRecoveryLock(run) {" +
    " return Promise.resolve().then(run); }\n" +
    "function showBuildFenceWarning() {}\n" +
    "const writeTabId = \"tabA\";\n" +
    "let writeSeq = 0;\n" +
    "function recoveryPut(key, value, stamp) {\n" +
    "  recoveryKeysKnown.add(key);\n" +
    "  recoveryStore[key] = { key, value, stamp,\n" +
    "    at: stamp[0] };\n" +
    "  return Promise.resolve(true);\n" +
    "}\n" +
    "function recoveryDelete(key) {\n" +
    "  if (!recoveryKeysKnown.has(key))\n" +
    "    return Promise.resolve(false);\n" +
    "  recoveryKeysKnown.delete(key);\n" +
    "  delete recoveryStore[key];\n" +
    "  return Promise.resolve(true);\n" +
    "}\n" +
    "function showStorageFailure() { notices.count++; }\n" +
    extract("makeWriteStamp") + "\n" +
    extract("compareWriteStamps") + "\n" +
    extract("recoveryDecision") + "\n" +
    extract("writeStampKey") + "\n" +
    extract("parseWriteStamp") + "\n" +
    extract("parseWriteCommit") + "\n" +
    extract("writeStampKeysFor") + "\n" +
    extract("readWriteStamp") + "\n" +
    extract("readWriteCommit") + "\n" +
    extract("reapplyWriteCommit") + "\n" +
    extract("recordWriteStamp") + "\n" +
    extract("validImportWindowRecord") + "\n" +
    extract("readImportWindowRecords") + "\n" +
    extract("readImportWindows") + "\n" +
    extract("malformedImportWindows") + "\n" +
    extract("showMalformedImportWindowWarning") + "\n" +
    extract("importClaimAbandoned") + "\n" +
    extract("readImportWindowReclaim") + "\n" +
    extract("importWindowReclaimedAt") + "\n" +
    extract("reclaimAbandonedImportClaims") + "\n" +
    extract("importWindowActiveElsewhere") +
    "\n" + extract("importWindowSignaturesElsewhere") +
    "\n" + extract("importWindowChangedSince") + "\n" +
    extract("showImportWaitNotice") + "\n" +
    extract("hideImportWaitNotice") + "\n" +
    extract("scheduleDeferredImportFlush") + "\n" +
    extract("deferredWriteSuperseded") + "\n" +
    extract("flushDeferredImportWrites") + "\n" +
    extract("deferWriteDuringImport") + "\n" +
    extract("supersedeDeferredWrite") + "\n" +
    extract("safeLocalSet") + "\n" +
    extract("safeLocalSetNow") + "\n" +
    extract("safeLocalRemove") + "\n" +
    extract("safeLocalRemoveNow") + "\n" +
    "return { safeLocalSet, safeLocalRemove,\n" +
    "  pendingFailedWrites, pendingWriteStamps,\n" +
    "  recoveryDecision, readWriteStamp };");

  const lsData = {};
  lsData[KEY] = "old words";
  lsData["radar.writeStamps"] = JSON.stringify(
    { [KEY]: [500, 1, "tabA"] });
  const recoveryStore = {};
  const flags = { failValue: true, failStamps: false,
    failRemove: false };
  const stub = {
    getItem: k => (k in lsData ? lsData[k] : null),
    setItem: (k, v) => {
      if (k.indexOf("radar-write-stamp:") === 0 &&
          flags.failStamps)
        throw new Error("quota at stamp key");
      if (k === KEY && flags.failValue)
        throw new Error("quota at value");
      lsData[k] = String(v);
    },
    removeItem: k => {
      if (flags.failRemove)
        throw new Error("remove refused");
      delete lsData[k];
    },
  };
  const realNow = Date.now;
  let env, removed;
  try {
    Date.now = () => 2000;
    env = sandbox(stub, recoveryStore, { count: 0 });
    /* Pending save: stamp lands, value refused. */
    env.safeLocalSet(KEY, "newer words");
    /* Removal attempt: tombstone stamp refused. */
    flags.failStamps = true;
    Date.now = () => 3000;
    removed = env.safeLocalRemove(KEY);
  } finally { Date.now = realNow; }
  expect("stamp-refused removal returns refused",
    removed, false);
  expect("stored value still stands",
    lsData[KEY], "old words");
  expect("pending newer words kept",
    env.pendingFailedWrites[KEY], "newer words");
  expect("recovery copy preserved, not deleted",
    recoveryStore[KEY] && recoveryStore[KEY].value,
    "newer words");
  /* Reload: recovery row restores newer words. */
  const row = recoveryStore[KEY];
  const decision = env.recoveryDecision(row.stamp,
    env.readWriteStamp(KEY), lsData[KEY], row.value);
  expect("reload restores newer words after refused removal",
    decision, "restore");
  if (decision === "restore") lsData[KEY] = row.value;
  expect("newer words in place after reload",
    lsData[KEY], "newer words");

  /* Control: durable removal clears recovery. */
  flags.failStamps = false; flags.failValue = false;
  expect("durable removal succeeds",
    env.safeLocalRemove(KEY), true);
  expect("durable removal clears stored value",
    KEY in lsData, false);
  expect("durable removal clears recovery copy",
    KEY in recoveryStore, false);
  expect("durable removal clears pending",
    KEY in env.pendingFailedWrites, false);

  /* removeItem fails after tombstone lands:
     pending words re-kept newer than tombstone. */
  lsData[KEY] = "old words";
  flags.failValue = true;
  env.safeLocalSet(KEY, "kept words");
  flags.failRemove = true;
  expect("removeItem failure returns refused",
    env.safeLocalRemove(KEY), false);
  expect("recovery kept when removeItem fails",
    recoveryStore[KEY] && recoveryStore[KEY].value,
    "kept words");
  const row2 = recoveryStore[KEY];
  expect("reload restores words kept past tombstone",
    env.recoveryDecision(row2.stamp,
      env.readWriteStamp(KEY), lsData[KEY],
      row2.value), "restore");
}


/* 10. Atomic stamps v388 (Copilot): two tabs
      record stamps for different keys at the
      same time. With the old shared map, both
      read the same old map and the second write
      clobbered the first key's stamp. Per-key
      stamp keys cannot clobber each other: tab
      B's whole record is interleaved inside tab
      A's, between A's read and A's write, and
      both stamps must stand. Runs the real
      recordWriteStamp/readWriteStamp extracted
      from app.js, once per tab. */
{
  const data = {};
  let tabB = null, interleaved = false;
  const KEY2 = "radar.seeds";
  const stampA = [2000, 1, "tabA"];
  const stampB = [2000, 1, "tabB"];
  const stub = {
    getItem: k => (k in data ? data[k] : null),
    get length() { return Object.keys(data).length; },
    key: i => Object.keys(data)[i] ?? null,
    setItem: (k, v) => {
      if (!interleaved && tabB &&
          k === "radar-write-stamp:" +
            encodeURIComponent(KEY) + ":tabA") {
        interleaved = true;
        /* Tab B records its stamp for a different
           key while tab A is mid-record. */
        tabB.recordWriteStamp(KEY2, stampB);
      }
      data[k] = String(v);
    },
    removeItem: k => { delete data[k]; },
  };
  const makeTab = id => new Function("localStorage",
    "const WRITE_STAMPS_KEY = \"radar.writeStamps\";\n" +
    "const WRITE_STAMP_PREFIX = \"radar-write-stamp:\";\n" +
    "const BUILD_FENCE_KEY = \"radar-build-fence\";\n" +
    "const BUILD_TAB_PREFIX = \"radar-build-tab:\";\n" +
    "const BUILD_SHUTDOWN_REQUEST_KEY =" +
    " \"radar-recovery-shutdown-request\";\n" +
    "const BUILD_SHUTDOWN_ACK_PREFIX =" +
    " \"radar-build-shutdown-ack:\";\n" +
    "const RECOVERY_GENERATION_KEY =" +
    " \"radar-recovery-generation\";\n" +
    "const RECOVERY_INFLIGHT_PREFIX =" +
    " \"radar-recovery-inflight:\";\n" +
    "let fencedByNewerBuild = 0;\n" +
    "let importLockHeld = false;\n" +
    "const IMPORT_WINDOW_PREFIX =" +
    " \"radar-import-window:\";\n" +
    "const IMPORT_WINDOW_RECLAIMED_PREFIX =" +
    " \"radar-import-window-reclaimed:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_PREFIX =" +
    " \"radar-import-recovery-claim:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_ABANDONED_MS =" +
    " 30000;\n" +
    "const IMPORT_CLAIM_ABANDONED_MS = 30000;\n" +
    "let deferredImportWrites = [];\n" +
    "let deferredImportTimer = null;\n" +
    "let deferredImportFlushInFlight = false;\n" +
    "function recoveryLockSupported() { return false; }\n" +
    "function withRecoveryLock(run) {" +
    " return Promise.resolve().then(run); }\n" +
    "function showBuildFenceWarning() {}\n" +
    "const writeTabId = \"" + id + "\";\n" +
    extract("compareWriteStamps") + "\n" +
    extract("writeStampKey") + "\n" +
    extract("parseWriteStamp") + "\n" +
    extract("parseWriteCommit") + "\n" +
    extract("writeStampKeysFor") + "\n" +
    extract("readWriteStamp") + "\n" +
    extract("readWriteCommit") + "\n" +
    extract("reapplyWriteCommit") + "\n" +
    extract("recordWriteStamp") + "\n" +
    "return { recordWriteStamp, readWriteStamp };")(stub);
  const tabA = makeTab("tabA");
  tabB = makeTab("tabB");
  expect("tab A stamp records",
    tabA.recordWriteStamp(KEY, stampA), true);
  expect("interleave actually happened", interleaved, true);
  expect("tab A stamp stands after interleave",
    JSON.stringify(tabA.readWriteStamp(KEY)),
    JSON.stringify(stampA));
  expect("tab B stamp stands after interleave",
    JSON.stringify(tabB.readWriteStamp(KEY2)),
    JSON.stringify(stampB));
  expect("no shared stamp map written",
    "radar.writeStamps" in data, false);

  /* Same key: a delayed older stamp never
     overwrites a newer one already standing. */
  const newer = [3000, 1, "tabB"];
  tabB.recordWriteStamp(KEY, newer);
  expect("older stamp record refused under newer",
    tabA.recordWriteStamp(KEY, stampA), false);
  expect("older stamp does not overwrite newer",
    JSON.stringify(tabA.readWriteStamp(KEY)),
    JSON.stringify(newer));

  /* Legacy map fallback: an old-build tab's map
     entry stands until a per-key stamp passes
     it, and a newer legacy entry still wins. */
  data["radar.writeStamps"] = JSON.stringify(
    { [KEY2]: [4000, 1, "oldTab"] });
  expect("newer legacy stamp still stands",
    JSON.stringify(tabA.readWriteStamp(KEY2)),
    JSON.stringify([4000, 1, "oldTab"]));
  tabA.recordWriteStamp(KEY2, [5000, 1, "tabA"]);
  expect("per-key stamp passes legacy",
    JSON.stringify(tabA.readWriteStamp(KEY2)),
    JSON.stringify([5000, 1, "tabA"]));
}


/* 11. Same-key fail closed v389 (Copilot):
      tab A begins a save; tab B's newer save
      for the same key lands interleaved inside
      A's stamp record. A's stored stamp no
      longer matches A's write, so A must be
      refused whole — B's newer words stand,
      A's older words stay pending for Export
      and in recovery, and reopening discards
      A's stale recovery row. A same-key
      removal interleaved the same way is
      refused too. Runs the real safeLocalSet
      and safeLocalRemove extracted from
      app.js, once per tab. */
{
  const lsData = {};
  lsData[KEY] = "old words";
  const recoveryStore = {};
  const notices = { count: 0 };
  let tabB = null, interleaved = false;
  const stub = {
    getItem: k => (k in lsData ? lsData[k] : null),
    get length() { return Object.keys(lsData).length; },
    key: i => Object.keys(lsData)[i] ?? null,
    setItem: (k, v) => {
      if (!interleaved && tabB &&
          k === "radar-write-stamp:" +
            encodeURIComponent(KEY) + ":tabA") {
        interleaved = true;
        /* Tab B saves newer words for the same
           key while tab A is mid-record. */
        const realNow = Date.now;
        Date.now = () => 3000;
        try { tabB.safeLocalSet(KEY, "B newer words"); }
        finally { Date.now = realNow; }
      }
      lsData[k] = String(v);
    },
    removeItem: k => { delete lsData[k]; },
  };
  const makeTab = id => new Function(
    "localStorage", "recoveryStore", "notices",
    "const pendingFailedWrites = {};\n" +
    "const pendingWriteStamps = {};\n" +
    "const savedThisVisit = new Set();\n" +
    "const recoveryKeysKnown = new Set();\n" +
    "const WRITE_STAMPS_KEY = \"radar.writeStamps\";\n" +
    "const WRITE_STAMP_PREFIX = \"radar-write-stamp:\";\n" +
    "const BUILD_FENCE_KEY = \"radar-build-fence\";\n" +
    "const BUILD_TAB_PREFIX = \"radar-build-tab:\";\n" +
    "const BUILD_SHUTDOWN_REQUEST_KEY =" +
    " \"radar-recovery-shutdown-request\";\n" +
    "const BUILD_SHUTDOWN_ACK_PREFIX =" +
    " \"radar-build-shutdown-ack:\";\n" +
    "const RECOVERY_GENERATION_KEY =" +
    " \"radar-recovery-generation\";\n" +
    "const RECOVERY_INFLIGHT_PREFIX =" +
    " \"radar-recovery-inflight:\";\n" +
    "let fencedByNewerBuild = 0;\n" +
    "let importLockHeld = false;\n" +
    "const IMPORT_WINDOW_PREFIX =" +
    " \"radar-import-window:\";\n" +
    "const IMPORT_WINDOW_RECLAIMED_PREFIX =" +
    " \"radar-import-window-reclaimed:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_PREFIX =" +
    " \"radar-import-recovery-claim:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_ABANDONED_MS =" +
    " 30000;\n" +
    "const IMPORT_CLAIM_ABANDONED_MS = 30000;\n" +
    "let deferredImportWrites = [];\n" +
    "let deferredImportTimer = null;\n" +
    "let deferredImportFlushInFlight = false;\n" +
    "function recoveryLockSupported() { return false; }\n" +
    "function withRecoveryLock(run) {" +
    " return Promise.resolve().then(run); }\n" +
    "function showBuildFenceWarning() {}\n" +
    "const writeTabId = \"" + id + "\";\n" +
    "let writeSeq = 0;\n" +
    "function recoveryPut(key, value, stamp) {\n" +
    "  recoveryKeysKnown.add(key);\n" +
    "  recoveryStore[key] = { key, value, stamp,\n" +
    "    at: stamp[0] };\n" +
    "  return Promise.resolve(true);\n" +
    "}\n" +
    "function recoveryDelete(key) {\n" +
    "  if (!recoveryKeysKnown.has(key))\n" +
    "    return Promise.resolve(false);\n" +
    "  recoveryKeysKnown.delete(key);\n" +
    "  delete recoveryStore[key];\n" +
    "  return Promise.resolve(true);\n" +
    "}\n" +
    "function showStorageFailure() { notices.count++; }\n" +
    extract("makeWriteStamp") + "\n" +
    extract("compareWriteStamps") + "\n" +
    extract("recoveryDecision") + "\n" +
    extract("writeStampKey") + "\n" +
    extract("parseWriteStamp") + "\n" +
    extract("parseWriteCommit") + "\n" +
    extract("writeStampKeysFor") + "\n" +
    extract("readWriteStamp") + "\n" +
    extract("readWriteCommit") + "\n" +
    extract("reapplyWriteCommit") + "\n" +
    extract("recordWriteStamp") + "\n" +
    extract("validImportWindowRecord") + "\n" +
    extract("readImportWindowRecords") + "\n" +
    extract("readImportWindows") + "\n" +
    extract("malformedImportWindows") + "\n" +
    extract("showMalformedImportWindowWarning") + "\n" +
    extract("importClaimAbandoned") + "\n" +
    extract("readImportWindowReclaim") + "\n" +
    extract("importWindowReclaimedAt") + "\n" +
    extract("reclaimAbandonedImportClaims") + "\n" +
    extract("importWindowActiveElsewhere") +
    "\n" + extract("importWindowSignaturesElsewhere") +
    "\n" + extract("importWindowChangedSince") + "\n" +
    extract("showImportWaitNotice") + "\n" +
    extract("hideImportWaitNotice") + "\n" +
    extract("scheduleDeferredImportFlush") + "\n" +
    extract("deferredWriteSuperseded") + "\n" +
    extract("flushDeferredImportWrites") + "\n" +
    extract("deferWriteDuringImport") + "\n" +
    extract("supersedeDeferredWrite") + "\n" +
    extract("safeLocalSet") + "\n" +
    extract("safeLocalSetNow") + "\n" +
    extract("safeLocalRemove") + "\n" +
    extract("safeLocalRemoveNow") + "\n" +
    "return { safeLocalSet, safeLocalRemove,\n" +
    "  pendingFailedWrites, pendingWriteStamps,\n" +
    "  recoveryDecision, readWriteStamp };")(
    stub, recoveryStore, notices);
  const tabA = makeTab("tabA");
  tabB = makeTab("tabB");
  const realNow = Date.now;
  let saved;
  try {
    Date.now = () => 2000;
    saved = tabA.safeLocalSet(KEY, "A older words");
  } finally { Date.now = realNow; }
  expect("interleave actually happened", interleaved, true);
  expect("same-key save refused under newer stamp",
    saved, false);
  expect("newer tab words stand, older never land",
    lsData[KEY], "B newer words");
  expect("older words stay pending for Export",
    tabA.pendingFailedWrites[KEY], "A older words");
  expect("older words kept in recovery",
    recoveryStore[KEY] && recoveryStore[KEY].value,
    "A older words");
  expect("storage notice offered", notices.count > 0, true);
  /* Reopen: A's stale recovery row is discarded
     over B's newer stamp, never restored. */
  const row = recoveryStore[KEY];
  expect("reopen discards stale same-key recovery",
    tabA.recoveryDecision(row.stamp,
      tabA.readWriteStamp(KEY), lsData[KEY], row.value),
    "discard");

  /* Removal under B's newer stamp: refused
     whole, B's words stand. */
  interleaved = false;
  let removed;
  try {
    Date.now = () => 2500;
    removed = tabA.safeLocalRemove(KEY);
  } finally { Date.now = realNow; }
  expect("same-key removal refused under newer stamp",
    removed, false);
  expect("newer words survive refused removal",
    lsData[KEY], "B newer words");

  /* Control: no newer stamp, save lands. */
  let okSaved;
  try {
    Date.now = () => 4000;
    okSaved = tabA.safeLocalSet(KEY, "A fresh words");
  } finally { Date.now = realNow; }
  expect("fresh same-key save still lands", okSaved, true);
  expect("fresh words in place", lsData[KEY], "A fresh words");
}


/* 12. Atomic commit v390 (Copilot): the
      interleave precisely between verification
      and value write. Tab A verifies its stamp,
      then tab B's newer save lands whole before
      A's value write applies. A's older value
      momentarily overwrites B's; post-write
      verification must catch the newer commit,
      reapply B's committed value, and refuse A
      whole. Removal variants both ways. Runs
      the real safeLocalSet/safeLocalRemove
      extracted from app.js, once per tab. */
{
  const makeEnv = (lsData, recoveryStore, notices, hook) => {
    const stub = {
      getItem: k => (k in lsData ? lsData[k] : null),
      get length() { return Object.keys(lsData).length; },
      key: i => Object.keys(lsData)[i] ?? null,
      setItem: (k, v) => {
        if (hook) hook("set", k, v);
        lsData[k] = String(v);
      },
      removeItem: k => {
        if (hook) hook("remove", k, null);
        delete lsData[k];
      },
    };
    const makeTab = id => new Function(
      "localStorage", "recoveryStore", "notices",
      "const pendingFailedWrites = {};\n" +
      "const pendingWriteStamps = {};\n" +
      "const savedThisVisit = new Set();\n" +
      "const recoveryKeysKnown = new Set();\n" +
      "const WRITE_STAMPS_KEY = \"radar.writeStamps\";\n" +
      "const WRITE_STAMP_PREFIX = \"radar-write-stamp:\";\n" +
    "const BUILD_FENCE_KEY = \"radar-build-fence\";\n" +
    "const BUILD_TAB_PREFIX = \"radar-build-tab:\";\n" +
    "const BUILD_SHUTDOWN_REQUEST_KEY =" +
    " \"radar-recovery-shutdown-request\";\n" +
    "const BUILD_SHUTDOWN_ACK_PREFIX =" +
    " \"radar-build-shutdown-ack:\";\n" +
    "const RECOVERY_GENERATION_KEY =" +
    " \"radar-recovery-generation\";\n" +
    "const RECOVERY_INFLIGHT_PREFIX =" +
    " \"radar-recovery-inflight:\";\n" +
    "let fencedByNewerBuild = 0;\n" +
    "let importLockHeld = false;\n" +
    "const IMPORT_WINDOW_PREFIX =" +
    " \"radar-import-window:\";\n" +
    "const IMPORT_WINDOW_RECLAIMED_PREFIX =" +
    " \"radar-import-window-reclaimed:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_PREFIX =" +
    " \"radar-import-recovery-claim:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_ABANDONED_MS =" +
    " 30000;\n" +
    "const IMPORT_CLAIM_ABANDONED_MS = 30000;\n" +
    "let deferredImportWrites = [];\n" +
    "let deferredImportTimer = null;\n" +
    "let deferredImportFlushInFlight = false;\n" +
    "function recoveryLockSupported() { return false; }\n" +
    "function withRecoveryLock(run) {" +
    " return Promise.resolve().then(run); }\n" +
    "function showBuildFenceWarning() {}\n" +
      "const writeTabId = \"" + id + "\";\n" +
      "let writeSeq = 0;\n" +
      "function recoveryPut(key, value, stamp) {\n" +
      "  recoveryKeysKnown.add(key);\n" +
      "  recoveryStore[key] = { key, value, stamp,\n" +
      "    at: stamp[0] };\n" +
      "  return Promise.resolve(true);\n" +
      "}\n" +
      "function recoveryDelete(key) {\n" +
      "  if (!recoveryKeysKnown.has(key))\n" +
      "    return Promise.resolve(false);\n" +
      "  recoveryKeysKnown.delete(key);\n" +
      "  delete recoveryStore[key];\n" +
      "  return Promise.resolve(true);\n" +
      "}\n" +
      "function showStorageFailure() { notices.count++; }\n" +
      extract("makeWriteStamp") + "\n" +
      extract("compareWriteStamps") + "\n" +
      extract("recoveryDecision") + "\n" +
      extract("writeStampKey") + "\n" +
      extract("parseWriteStamp") + "\n" +
      extract("parseWriteCommit") + "\n" +
      extract("writeStampKeysFor") + "\n" +
      extract("readWriteStamp") + "\n" +
      extract("readWriteCommit") + "\n" +
      extract("reapplyWriteCommit") + "\n" +
      extract("recordWriteStamp") + "\n" +
      extract("validImportWindowRecord") + "\n" +
      extract("readImportWindowRecords") + "\n" +
      extract("readImportWindows") + "\n" +
      extract("malformedImportWindows") + "\n" +
      extract("showMalformedImportWindowWarning") + "\n" +
    extract("importClaimAbandoned") + "\n" +
    extract("readImportWindowReclaim") + "\n" +
    extract("importWindowReclaimedAt") + "\n" +
    extract("reclaimAbandonedImportClaims") + "\n" +
    extract("importWindowActiveElsewhere") +
    "\n" + extract("importWindowSignaturesElsewhere") +
    "\n" + extract("importWindowChangedSince") + "\n" +
    extract("showImportWaitNotice") + "\n" +
    extract("hideImportWaitNotice") + "\n" +
    extract("scheduleDeferredImportFlush") + "\n" +
    extract("deferredWriteSuperseded") + "\n" +
    extract("flushDeferredImportWrites") + "\n" +
    extract("deferWriteDuringImport") + "\n" +
    extract("supersedeDeferredWrite") + "\n" +
    extract("safeLocalSet") + "\n" +
    extract("safeLocalSetNow") + "\n" +
      extract("safeLocalRemove") + "\n" +
    extract("safeLocalRemoveNow") + "\n" +
      "return { safeLocalSet, safeLocalRemove,\n" +
      "  pendingFailedWrites, pendingWriteStamps,\n" +
      "  recoveryDecision, readWriteStamp,\n" +
      "  readWriteCommit };")(
      stub, recoveryStore, notices);
    return makeTab;
  };
  const realNow = Date.now;

  /* A save vs B newer save, B landing between
     A's verification and A's value write. */
  {
    const lsData = { [KEY]: "old words" };
    const recoveryStore = {};
    const notices = { count: 0 };
    let tabB = null, interleaved = false;
    const makeTab = makeEnv(lsData, recoveryStore,
      notices, (op, k) => {
        if (!interleaved && tabB && op === "set" &&
            k === KEY) {
          interleaved = true;
          Date.now = () => 3000;
          try { tabB.safeLocalSet(KEY, "B newer words"); }
          finally { Date.now = () => 2000; }
        }
      });
    const tabA = makeTab("tabA");
    tabB = makeTab("tabB");
    let saved;
    try {
      Date.now = () => 2000;
      saved = tabA.safeLocalSet(KEY, "A older words");
    } finally { Date.now = realNow; }
    expect("check-to-write interleave happened",
      interleaved, true);
    expect("loser save refused after value write",
      saved, false);
    expect("winner value reapplied over loser",
      lsData[KEY], "B newer words");
    expect("loser words pending for Export",
      tabA.pendingFailedWrites[KEY], "A older words");
    expect("loser words kept in recovery",
      recoveryStore[KEY] && recoveryStore[KEY].value,
      "A older words");
    const row = recoveryStore[KEY];
    expect("reopen discards loser recovery row",
      tabA.recoveryDecision(row.stamp,
        tabA.readWriteStamp(KEY), lsData[KEY],
        row.value), "discard");
    /* Envelope carries stamp and value together. */
    const commit = tabA.readWriteCommit(KEY);
    expect("standing commit envelope holds winner value",
      commit && commit.value, "B newer words");
  }

  /* A save vs B newer removal in the same gap:
     the removal stands, A's value never stays. */
  {
    const lsData = { [KEY]: "old words" };
    const recoveryStore = {};
    let tabB = null, interleaved = false;
    const makeTab = makeEnv(lsData, recoveryStore,
      { count: 0 }, (op, k) => {
        if (!interleaved && tabB && op === "set" &&
            k === KEY) {
          interleaved = true;
          Date.now = () => 3000;
          try { tabB.safeLocalRemove(KEY); }
          finally { Date.now = () => 2000; }
        }
      });
    const tabA = makeTab("tabA");
    tabB = makeTab("tabB");
    let saved;
    try {
      Date.now = () => 2000;
      saved = tabA.safeLocalSet(KEY, "A older words");
    } finally { Date.now = realNow; }
    expect("save refused under newer removal commit",
      saved, false);
    expect("newer removal reapplied, key absent",
      KEY in lsData, false);
  }

  /* A removal vs B newer save in the gap
     between A's verification and removeItem:
     B's words stand. */
  {
    const lsData = { [KEY]: "old words" };
    const recoveryStore = {};
    let tabB = null, interleaved = false;
    const makeTab = makeEnv(lsData, recoveryStore,
      { count: 0 }, (op, k) => {
        if (!interleaved && tabB && op === "remove" &&
            k === KEY) {
          interleaved = true;
          Date.now = () => 3000;
          try { tabB.safeLocalSet(KEY, "B newer words"); }
          finally { Date.now = () => 2000; }
        }
      });
    const tabA = makeTab("tabA");
    tabB = makeTab("tabB");
    let removed;
    try {
      Date.now = () => 2000;
      removed = tabA.safeLocalRemove(KEY);
    } finally { Date.now = realNow; }
    expect("removal refused under newer save commit",
      removed, false);
    expect("winner value reapplied over removal",
      lsData[KEY], "B newer words");
  }

  /* Control: no interleave, commit lands whole
     and the envelope matches the data key. */
  {
    const lsData = {};
    const makeTab = makeEnv(lsData, {}, { count: 0 },
      null);
    const tabA = makeTab("tabA");
    expect("atomic commit save lands",
      tabA.safeLocalSet(KEY, "fine words"), true);
    expect("committed value in data key",
      lsData[KEY], "fine words");
    expect("envelope value matches data key",
      tabA.readWriteCommit(KEY).value, "fine words");
  }
}

/* Fence older tabs v391: a newer build's
   announcement fences an older hearing tab;
   equal or older announcements rest. A save
   from a tab with no presence, or an older
   build, is unfenced and warned about; a tab
   at or above this build is not. */
expect("newer build fences older tab",
  buildFenceDecision(391, 392), "fence");
expect("equal build does not fence",
  buildFenceDecision(391, 391), "ignore");
expect("older announcement does not fence",
  buildFenceDecision(392, 391), "ignore");
expect("no presence save is unfenced",
  unfencedTabDecision(391, 0), "warn");
expect("older presence save is unfenced",
  unfencedTabDecision(391, 390), "warn");
expect("equal presence save stands",
  unfencedTabDecision(391, 391), "ignore");
expect("newer presence save stands",
  unfencedTabDecision(391, 392), "ignore");

/* Export waits v392: reconciliation is async,
   so an immediate export must wait for the
   recovery-only row to land before reading
   stored words. Runs the real
   restoreRecoveryWrites and
   awaitRecoveryReconciliation extracted from
   app.js with a delayed IndexedDB read. */
{
  const makeRecoveryEnv = (rowsOrFn, lsData,
      options = {}) => {
    const calls = { tx: 0, deleted: [] };
    const env = new Function(
      "recoveryTx", "localStorage", "calls",
      "recordBehavior", "pendingSeed", "navigator",
      "const pendingFailedWrites =" +
      " Object.assign({}, pendingSeed);\n" +
      "const pendingWriteStamps = {};\n" +
      "const recoveryKeysKnown = new Set();\n" +
      "let recoveryDurable = null;\n" +
      "let malformedRecoveryRows = [];\n" +
      "let recoveryReconcilePromise = null;\n" +
      "const RECOVERY_LOCK_NAME =" +
      " \"radar-recovery-export\";\n" +
      "const RECOVERY_GENERATION_KEY =" +
      " \"radar-recovery-generation\";\n" +
      "const RECOVERY_INFLIGHT_PREFIX =" +
      " \"radar-recovery-inflight:\";\n" +
      "let recoveryLockTail = Promise.resolve();\n" +
      "let recoveryInflightCount = 0;\n" +
      "let recoveryBroadcastSeq = 0;\n" +
      "let recoveryChannel = null;\n" +
      "const writeTabId = \"tabTest\";\n" +
      "let writeSeq = 0;\n" +
      "const IMPORT_WINDOW_PREFIX =" +
      " \"radar-import-window:\";\n" +
      "const IMPORT_WINDOW_RECLAIMED_PREFIX =" +
      " \"radar-import-window-reclaimed:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_PREFIX =" +
    " \"radar-import-recovery-claim:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_ABANDONED_MS =" +
    " 30000;\n" +
      "const IMPORT_CLAIM_ABANDONED_MS = 30000;\n" +
      "const IMPORT_SNAPSHOT_PREFIX =" +
      " \"__radar_import_snapshot__:\";\n" +
      "let deferredImportWrites = [];\n" +
      "let deferredImportTimer = null;\n" +
      "let deferredImportFlushInFlight = false;\n" +
      "function scheduleDeferredImportFlush() {}\n" +
      "function showImportWaitNotice() {}\n" +
      "function reconcileWriteCommits() { return 0; }\n" +
      "function recoveryDeleteNow(key) {" +
      " calls.deleted.push(key);" +
      " return Promise.resolve(true); }\n" +
      "function readWriteStamp() { return null; }\n" +
      "function recordWriteStamp(key, stamp," +
      " commit, detail) {" +
      " return recordBehavior(key, stamp," +
      " commit, detail); }\n" +
      extract("compareWriteStamps") + "\n" +
      extract("recoveryDecision") + "\n" +
      extract("malformedRecoveryRawText") + "\n" +
      extract("recoveryLockSupported") + "\n" +
      extract("withRecoveryLock") + "\n" +
      extract("announceRecoveryWrite") + "\n" +
      extract("beginRecoveryWrite") + "\n" +
      extract("endRecoveryWrite") + "\n" +
      extract("recoveryWriteMarker") + "\n" +
      extract("makeWriteStamp") + "\n" +
      extract("validImportWindowRecord") + "\n" +
      extract("readImportWindowRecords") + "\n" +
      extract("readImportWindows") + "\n" +
      extract("malformedImportWindows") + "\n" +
      extract("showMalformedImportWindowWarning") + "\n" +
      extract("importClaimAbandoned") + "\n" +
      extract("readImportWindowReclaim") + "\n" +
      extract("importWindowReclaimedAt") + "\n" +
      extract("reclaimAbandonedImportClaims") + "\n" +
      extract("restoreRecoveryWritesLocked") + "\n" +
      extract("restoreRecoveryWrites") + "\n" +
      extract("awaitRecoveryReconciliation") + "\n" +
      extract("recoverySnapshotFallback") + "\n" +
      extract("recoverySnapshotForExport") + "\n" +
      "return { restoreRecoveryWrites," +
      " awaitRecoveryReconciliation," +
      " recoverySnapshotForExport," +
      " malformedRecoveryRawText," +
      " malformed: () => malformedRecoveryRows," +
      " pendingFailedWrites," +
      " pendingWriteStamps };")(
      (mode, run) => {
        calls.tx++;
        const rows = typeof rowsOrFn === "function"
          ? rowsOrFn(calls.tx) : rowsOrFn;
        return rows;
      },
      { getItem: k => (k in lsData ? lsData[k] : null),
        setItem: (k, v) => { lsData[k] = String(v); },
        removeItem: k => { delete lsData[k]; },
        get length() { return Object.keys(lsData).length; },
        key: i => Object.keys(lsData)[i] ?? null },
      calls,
      options.record || (() => true),
      options.pending || {},
      options.navigator || {});
    return { env, calls };
  };
  const delayed = (rows, ms) =>
    new Promise(resolve =>
      setTimeout(() => resolve(rows), ms));

  /* Delayed row: export snapshot taken only
     after the await carries the recovered
     words; before it, they are absent. */
  {
    const lsData = { [KEY]: "old words" };
    const { env, calls } = makeRecoveryEnv(
      () => delayed([{ key: KEY,
        value: "recovered words",
        stamp: [1000, 1, "tabA"], at: 1000 }], 25),
      lsData);
    let exported = null;
    const exporting = (async () => {
      const checked =
        await env.awaitRecoveryReconciliation(1000);
      exported = checked ? lsData[KEY] : "blocked";
    })();
    expect("export waits, row not yet read",
      exported, null);
    expect("recovery-only words absent pre-check",
      lsData[KEY], "old words");
    /* Concurrent caller shares the same pass. */
    const second = env.restoreRecoveryWrites();
    await exporting;
    expect("concurrent callers share one pass",
      calls.tx, 1);
    expect("shared pass resolves checked",
      await second, true);
    expect("export carries recovered words",
      exported, "recovered words");
    /* Next export rechecks fresh. */
    await env.awaitRecoveryReconciliation(1000);
    expect("next export rechecks recovery fresh",
      calls.tx, 2);
  }

  /* Read failure: unchecked, export blocked. */
  {
    const { env } = makeRecoveryEnv(
      () => Promise.resolve(false), {});
    expect("recovery read failure is unchecked",
      await env.awaitRecoveryReconciliation(1000),
      false);
  }

  /* Timeout: hung check resolves unchecked,
     never complete. */
  {
    const { env } = makeRecoveryEnv(
      () => new Promise(() => {}), {});
    expect("hung recovery check times out unchecked",
      await env.awaitRecoveryReconciliation(15),
      false);
  }

  /* Preserve restore v393: committing a restore
   can fail because the row went stale, or
   because storage refused the stamp. Only the
   stale row may be discarded. A storage
   failure keeps the IndexedDB row and pending
   words and fails reconciliation closed, so
   Export cannot proceed without them. */
{
  const row = { key: KEY, value: "recovered words",
    stamp: [1000, 1, "tabA"], at: 1000 };

  /* Storage refused the stamp: row preserved,
     words pending, reconciliation unchecked. */
  {
    const lsData = { [KEY]: "old words" };
    const { env, calls } = makeRecoveryEnv(
      () => Promise.resolve([row]), lsData, {
        pending: { [KEY]: "recovered words" },
        record: (key, stamp, commit, detail) => {
          detail.reason = "storage";
          return false;
        },
      });
    expect("storage-refused restore is unchecked",
      await env.awaitRecoveryReconciliation(1000),
      false);
    expect("storage-refused row not deleted",
      calls.deleted.length, 0);
    expect("storage-refused words stay pending",
      env.pendingFailedWrites[KEY],
      "recovered words");
    expect("storage-refused pending stamp kept",
      JSON.stringify(env.pendingWriteStamps[KEY]),
      JSON.stringify(row.stamp));
    expect("storage-refused restore overwrites nothing",
      lsData[KEY], "old words");
  }

  /* Proven stale: row and matching pending copy
     discard, reconciliation checked. */
  {
    const lsData = { [KEY]: "newer words" };
    const { env, calls } = makeRecoveryEnv(
      () => Promise.resolve([row]), lsData, {
        pending: { [KEY]: "recovered words" },
        record: (key, stamp, commit, detail) => {
          detail.reason = "stale";
          return false;
        },
      });
    expect("stale restore stays checked",
      await env.awaitRecoveryReconciliation(1000),
      true);
    expect("stale row deleted",
      JSON.stringify(calls.deleted),
      JSON.stringify([KEY]));
    expect("stale pending copy cleared",
      KEY in env.pendingFailedWrites, false);
    expect("stale restore overwrites nothing",
      lsData[KEY], "newer words");
  }

  /* Real recordWriteStamp classification: a
     refused stamp write is "storage"; a newer
     standing stamp is "stale". */
  {
    const makeRecordEnv = (data, setItem) =>
      new Function("localStorage",
        "const WRITE_STAMPS_KEY =" +
        " \"radar.writeStamps\";\n" +
        "const WRITE_STAMP_PREFIX =" +
        " \"radar-write-stamp:\";\n" +
        "const writeTabId = \"tabA\";\n" +
        extract("compareWriteStamps") + "\n" +
        extract("writeStampKey") + "\n" +
        extract("parseWriteStamp") + "\n" +
        extract("parseWriteCommit") + "\n" +
        extract("writeStampKeysFor") + "\n" +
        extract("readWriteStamp") + "\n" +
        extract("readWriteCommit") + "\n" +
        extract("recordWriteStamp") + "\n" +
        "return { recordWriteStamp };")({
          getItem: k => (k in data ? data[k] : null),
          get length() {
            return Object.keys(data).length;
          },
          key: i => Object.keys(data)[i] ?? null,
          setItem,
          removeItem: k => { delete data[k]; },
        });

    const refusedDetail = {};
    const refused = makeRecordEnv({}, () => {
      throw new Error("quota");
    });
    expect("refused stamp write returns false",
      refused.recordWriteStamp(KEY,
        [1000, 1, "tabA"],
        { value: "recovered words" },
        refusedDetail), false);
    expect("refused stamp write named storage",
      refusedDetail.reason, "storage");

    const stampKey = "radar-write-stamp:" +
      encodeURIComponent(KEY) + ":tabB";
    const data = { [stampKey]: JSON.stringify(
      { s: [2000, 1, "tabB"], v: "newer words" }) };
    const staleDetail = {};
    const stale = makeRecordEnv(data,
      (k, v) => { data[k] = String(v); });
    expect("newer standing stamp returns false",
      stale.recordWriteStamp(KEY,
        [1000, 1, "tabA"],
        { value: "recovered words" },
        staleDetail), false);
    expect("newer standing stamp named stale",
      staleDetail.reason, "stale");
  }
}

  /* Malformed recovery v394: a row without a
     string key and value must never be silently
     skipped while reconciliation reports
     checked. It is preserved untouched, held
     raw for diagnosis, and Export fails closed;
     valid rows beside it still restore. */
  {
    const lsData = {};
    const rows = [
      { key: 123, value: "x" },
      { key: KEY },
      { key: KEY, value: 42 },
      "junk",
      null,
      { key: "", value: "x" },
      { key: "radar.place", value: "valid words",
        stamp: [1000, 1, "tabA"], at: 1000 },
    ];
    const { env, calls } = makeRecoveryEnv(
      () => Promise.resolve(rows), lsData, {
        pending: { [KEY]: "pending words" },
      });
    expect("malformed rows fail reconciliation closed",
      await env.awaitRecoveryReconciliation(1000),
      false);
    expect("valid row beside malformed still restores",
      lsData["radar.place"], "valid words");
    expect("only the valid row is deleted",
      JSON.stringify(calls.deleted),
      JSON.stringify(["radar.place"]));
    expect("malformed rows preserved raw",
      env.malformed().length, 6);
    const raw = JSON.parse(env.malformedRecoveryRawText());
    expect("raw copy names its kind",
      raw.kind, "radar-for-truth-malformed-recovery");
    expect("raw copy carries every malformed row",
      raw.malformedRecoveryRows.length, 6);
    expect("raw copy carries pending words too",
      raw.pendingFailedWrites[KEY], "pending words");
  }

  /* Malformed only: preserved across passes,
     unchecked every time, nothing deleted. */
  {
    const lsData = { [KEY]: "old words" };
    const { env, calls } = makeRecoveryEnv(
      () => Promise.resolve([{ key: KEY, value: 42 }]),
      lsData);
    expect("malformed-only pass is unchecked",
      await env.awaitRecoveryReconciliation(1000),
      false);
    expect("malformed row still unchecked next pass",
      await env.awaitRecoveryReconciliation(1000),
      false);
    expect("malformed row never deleted",
      calls.deleted.length, 0);
    expect("malformed row still held raw",
      env.malformed().length, 1);
    expect("malformed pass overwrites nothing",
      lsData[KEY], "old words");
  }

  /* Once the damaged data is gone, a fresh pass
     checks clean and the raw list clears. */
  {
    let rows = [{ key: KEY, value: 42 }];
    const { env } = makeRecoveryEnv(
      () => Promise.resolve(rows), {});
    expect("damaged data present is unchecked",
      await env.awaitRecoveryReconciliation(1000),
      false);
    rows = [];
    expect("damaged data gone checks clean",
      await env.awaitRecoveryReconciliation(1000),
      true);
    expect("malformed list clears on clean pass",
      env.malformed().length, 0);
  }
}


/* Serialize recovery v395: another tab's refused
   save starts after Export's recovery read but
   before its snapshot. Recovery writes and the
   snapshot section must serialize, so a write
   that started first rides the file; a write
   that starts after the snapshot point lands
   after it and rides the next export. Without
   Web Locks the announcement road retries. Runs
   the real recoveryPut, restore, and snapshot
   functions extracted from app.js in two tab
   environments sharing one store and lock. */
{
  const makeLockManager = () => {
    let tail = Promise.resolve();
    return {
      request(name, opts, cb) {
        const result = tail.then(cb, cb);
        tail = result.then(() => {}, () => {});
        return result;
      },
    };
  };
  const makeTabEnv = (tabId, shared, navigatorStub,
      putDelay) => new Function(
    "recoveryTx", "localStorage", "navigator",
    "notices",
    "const pendingFailedWrites = {};\n" +
    "const pendingWriteStamps = {};\n" +
    "const recoveryKeysKnown = new Set();\n" +
    "let recoveryDurable = null;\n" +
    "let malformedRecoveryRows = [];\n" +
    "let recoveryReconcilePromise = null;\n" +
    "const RECOVERY_LOCK_NAME =" +
    " \"radar-recovery-export\";\n" +
    "const RECOVERY_GENERATION_KEY =" +
    " \"radar-recovery-generation\";\n" +
    "const RECOVERY_INFLIGHT_PREFIX =" +
    " \"radar-recovery-inflight:\";\n" +
    "let recoveryLockTail = Promise.resolve();\n" +
    "let recoveryInflightCount = 0;\n" +
    "let importLockHeld = false;\n" +
    "let importRecoveryWrites = null;\n" +
    "let recoveryBroadcastSeq = 0;\n" +
    "let recoveryChannel = null;\n" +
    "const writeTabId = " + JSON.stringify(tabId) +
    ";\n" +
    "let writeSeq = 0;\n" +
    "const savedThisVisit = new Set();\n" +
    "let fencedByNewerBuild = 0;\n" +
    "function showBuildFenceWarning() {}\n" +
    "const WRITE_STAMPS_KEY = \"radar.writeStamps\";\n" +
    "const WRITE_STAMP_PREFIX = \"radar-write-stamp:\";\n" +
    "const BUILD_FENCE_KEY = \"radar-build-fence\";\n" +
    "const BUILD_TAB_PREFIX = \"radar-build-tab:\";\n" +
    "const BUILD_SHUTDOWN_REQUEST_KEY =" +
    " \"radar-recovery-shutdown-request\";\n" +
    "const BUILD_SHUTDOWN_ACK_PREFIX =" +
    " \"radar-build-shutdown-ack:\";\n" +
    "const IMPORT_WINDOW_PREFIX =" +
    " \"radar-import-window:\";\n" +
    "const IMPORT_WINDOW_RECLAIMED_PREFIX =" +
    " \"radar-import-window-reclaimed:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_PREFIX =" +
    " \"radar-import-recovery-claim:\";\n" +
    "const IMPORT_RECOVERY_CLAIM_ABANDONED_MS =" +
    " 30000;\n" +
    "const IMPORT_CLAIM_ABANDONED_MS = 30000;\n" +
    "const IMPORT_SNAPSHOT_PREFIX =" +
    " \"__radar_import_snapshot__:\";\n" +
    "const IMPORT_RUNNING_ABANDONED_MS = 30000;\n" +
    "const RADAR_BUILD = 412;\n" +
    "const BUILD_PRESENCE_ACTIVE_MS = 90000;\n" +
    "let recoveryStoodDownForBuild = 0;\n" +
    "let buildChannel = null;\n" +
    "function announceBuild() {}\n" +
    "function showOlderTabRecoveryWarning() {}\n" +
    "let activeImportWindowId = null;\n" +
    "let importCrashRecoveredThisVisit = false;\n" +
    "let exportSnapshotBusy = false;\n" +
    "let deferredImportWrites = [];\n" +
    "let deferredImportTimer = null;\n" +
    "let deferredImportFlushInFlight = false;\n" +
    "let storageFailureDismissed = false;\n" +
    "function showStorageFailure() {" +
    " if (!storageFailureDismissed) {" +
    " notices.storageNotices =" +
    " (notices.storageNotices || 0) + 1; } }\n" +
    "function recoveryLockSupported() { return false; }\n" +
    "function withRecoveryLock(run) {" +
    " return Promise.resolve().then(run); }\n" +
    "function reconcileWriteCommits() { return 0; }\n" +
    extract("buildFenceDecision") + "\n" +
    extract("fenceThisTab") + "\n" +
    extract("refreshBuildPresence") + "\n" +
    extract("readBuildShutdownRecord") + "\n" +
    extract("olderTabShutdownProven") + "\n" +
    extract("olderActiveTabBuilds") + "\n" +
    extract("requestOlderTabShutdown") + "\n" +
    extract("acknowledgeRecoveryShutdown") + "\n" +
    extract("pausedRecoveryCopyText") + "\n" +
    extract("recoveryBlockedByOlderTab") + "\n" +
    extract("makeWriteStamp") + "\n" +
    extract("compareWriteStamps") + "\n" +
    extract("recoveryDecision") + "\n" +
    extract("writeStampKey") + "\n" +
    extract("parseWriteStamp") + "\n" +
    extract("parseWriteCommit") + "\n" +
    extract("writeStampKeysFor") + "\n" +
    extract("readWriteStamp") + "\n" +
    extract("readWriteCommit") + "\n" +
    extract("reapplyWriteCommit") + "\n" +
    extract("recordWriteStamp") + "\n" +
    extract("recoveryLockSupported") + "\n" +
    extract("withRecoveryLock") + "\n" +
    extract("announceRecoveryWrite") + "\n" +
    extract("beginRecoveryWrite") + "\n" +
    extract("endRecoveryWrite") + "\n" +
    extract("recoveryWriteMarker") + "\n" +
    extract("validImportWindowRecord") + "\n" +
    extract("readImportWindowRecords") + "\n" +
    extract("readImportWindows") + "\n" +
    extract("malformedImportWindows") + "\n" +
    extract("showMalformedImportWindowWarning") + "\n" +
    extract("importClaimAbandoned") + "\n" +
    extract("readImportWindowReclaim") + "\n" +
    extract("importWindowReclaimedAt") + "\n" +
    extract("reclaimAbandonedImportClaims") + "\n" +
    extract("importWindowActiveElsewhere") +
    "\n" + extract("importWindowSignaturesElsewhere") +
    "\n" + extract("importWindowChangedSince") + "\n" +
    extract("activeImportWindowStanding") + "\n" +
    extract("showImportWaitNotice") + "\n" +
    extract("hideImportWaitNotice") + "\n" +
    extract("scheduleDeferredImportFlush") + "\n" +
    extract("deferredWriteSuperseded") + "\n" +
    extract("flushDeferredImportWrites") + "\n" +
    extract("deferWriteDuringImport") + "\n" +
    extract("supersedeDeferredWrite") + "\n" +
    extract("recoveryPutNow") + "\n" +
    extract("recoveryPut") + "\n" +
    extract("recoveryDeleteNow") + "\n" +
    extract("recoveryDelete") + "\n" +
    extract("importSnapshotKey") + "\n" +
    extract("captureImportSnapshotData") + "\n" +
    extract("importSnapshotDataMatches") + "\n" +
    extract("captureConsistentImportSnapshotData") + "\n" +
    extract("sha256Utf16Hex") + "\n" +
    extract("importSnapshotDigest") + "\n" +
    extract("persistImportSnapshot") + "\n" +
    extract("deleteImportSnapshot") + "\n" +
    extract("parseImportSnapshotRow") + "\n" +
    extract("restoreImportSnapshotValue") + "\n" +
    extract("restoreImportSnapshotData") + "\n" +
    extract("endRecoveredImportWindow") + "\n" +
    extract("importCrashRecoveryEligible") + "\n" +
    extract("readImportWindowRecord") + "\n" +
    extract("readImportRecoveryClaims") + "\n" +
    extract("writeImportRecoveryClaim") + "\n" +
    extract("refreshImportRecoveryClaim") + "\n" +
    extract("clearImportRecoveryClaim") + "\n" +
    extract("importRecoveryClaimWinner") + "\n" +
    extract("claimImportRecovery") + "\n" +
    extract("recheckImportRecoveryClaim") + "\n" +
    extract("recoverCrashedImportsLocked") + "\n" +
    extract("recoverCrashedImports") + "\n" +
    extract("safeLocalSet") + "\n" +
    extract("safeLocalSetNow") + "\n" +
    extract("safeLocalRemove") + "\n" +
    extract("safeLocalRemoveNow") + "\n" +
    extract("restoreRecoveryWritesLocked") + "\n" +
    extract("restoreRecoveryWrites") + "\n" +
    extract("awaitRecoveryReconciliation") + "\n" +
    extract("recoverySnapshotFallback") + "\n" +
    extract("recoverySnapshotForExport") + "\n" +
    extract("serializeBackupImport") + "\n" +
    "return { recoveryPut, recoveryDelete," +
    " recoverySnapshotForExport," +
    " serializeBackupImport, safeLocalSet," +
    " safeLocalRemove, awaitRecoveryReconciliation," +
    " importClaimAbandoned, importWindowReclaimedAt," +
    " reclaimAbandonedImportClaims," +
    " recoverCrashedImports, olderActiveTabBuilds," +
    " pausedRecoveryCopyText," +
    " acknowledgeRecoveryShutdown," +
    " requestOlderTabShutdown," +
    " pendingFailedWrites," +
    " setStorageFailureDismissed: v =>" +
    " { storageFailureDismissed = v; } };")(
    (mode, run) => {
      let apply = null;
      let hang = false;
      const store = {
        put: row => {
          if (shared.refuseImportSnapshot &&
              row.importSnapshot) {
            throw new Error("snapshot refused");
          }
          apply = () => { shared.rows[row.key] = row; };
          return row;
        },
        delete: key => {
          if (shared.hangImportSnapshotDelete &&
              key.indexOf(
                "__radar_import_snapshot__:") === 0) {
            /* Crash between completion marker and
               snapshot delete: the delete never
               lands and the importing tab never
               ends its window. */
            hang = true;
            return true;
          }
          apply = () => { delete shared.rows[key]; };
          return true;
        },
        get: key => shared.rows[key],
        getAll: () => Object.values(shared.rows),
      };
      let result;
      try { result = run(store); }
      catch (e) { return Promise.resolve(false); }
      const delay = hang ? 60000
        : mode === "readwrite"
        ? putDelay
        : ((shared.getDelayByTab &&
            shared.getDelayByTab[tabId]) ||
          shared.getDelay || 0);
      return new Promise(resolve =>
        setTimeout(() => {
          if (apply) apply();
          resolve(result);
        }, delay));
    },
    { getItem: k => {
        if (shared.onGetItem) shared.onGetItem(k);
        return k in shared.ls ? shared.ls[k] : null;
      },
      setItem: (k, v) => {
        if (shared.refuseImportWindow &&
            k.indexOf("radar-import-window:") === 0) {
          throw new Error("storage refused");
        }
        if (shared.refuseCompletedWindowOnce &&
            k.indexOf("radar-import-window:") === 0) {
          let parsed = null;
          try { parsed = JSON.parse(v); } catch (e) {}
          if (parsed &&
              typeof parsed.completedAt === "number" &&
              !parsed.endedAt) {
            shared.refuseCompletedWindowOnce = false;
            throw new Error("storage refused");
          }
        }
        if (shared.refuseValueKeys &&
            shared.refuseValueKeys.has(k)) {
          throw new Error("quota at value");
        }
        if (shared.refuseRecoveryClaim &&
            k.indexOf(
              "radar-import-recovery-claim:") === 0) {
          throw new Error("storage refused");
        }
        shared.ls[k] = String(v);
      },
      removeItem: k => { delete shared.ls[k]; },
      get length() { return Object.keys(shared.ls).length; },
      key: i => Object.keys(shared.ls)[i] ?? null },
    navigatorStub, shared);
  const freshShared = () => ({
    ls: { [KEY]: "old words" }, rows: {}, getDelay: 0,
  });

  /* Writer first: tab B's refused save starts
     (put in flight 30ms), then tab A exports.
     The snapshot must wait and carry B's words. */
  {
    const shared = freshShared();
    const locks = makeLockManager();
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 30);
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const putting = tabB.recoveryPut(KEY,
      "B refused words", [1000, 1, "tabB"]);
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect("writer-first export checked",
      snap.checked, true);
    expect("writer-first snapshot carries refused words",
      snap.snapshot, "B refused words");
    expect("writer-first put landed durable",
      await putting, true);
  }

  /* Export first: tab A holds the section while
     its recovery read is delayed; tab B's write
     starts after the snapshot point, lands after
     the file, and rides the next export. */
  {
    const shared = freshShared();
    shared.getDelay = 25;
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 5);
    const exporting = tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    const putting = tabB.recoveryPut(KEY,
      "B after words", [2000, 1, "tabB"]);
    const snap = await exporting;
    expect("export-first snapshot is the snapshot point",
      snap.snapshot, "old words");
    await putting;
    shared.getDelay = 0;
    const next = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect("next export carries the later write",
      next.snapshot, "B after words");
  }

  /* Announcement road (no Web Locks): writer
     announces in-flight, put lands 30ms later;
     Export detects it, retries, and carries the
     refused words instead of missing them. */
  {
    const shared = freshShared();
    const tabB = makeTabEnv("tabB", shared, {}, 30);
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const putting = tabB.recoveryPut(KEY,
      "B announced words", [3000, 1, "tabB"]);
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect("announcement-road export checked",
      snap.checked, true);
    expect("announcement-road retry carries words",
      snap.snapshot, "B announced words");
    await putting;
  }

  /* Announcement road fail-closed: a fresh
     in-flight marker that never finishes blocks
     the snapshot instead of passing incomplete. */
  {
    const shared = freshShared();
    shared.ls["radar-recovery-inflight:tabB"] =
      String(Date.now());
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 220);
    expect("stuck in-flight write fails export closed",
      snap.checked, false);
    expect("stuck in-flight snapshot discarded",
      snap.snapshot, null);
  }
  /* Serialize import v396: backup import holds
     the same lock as the Export snapshot, so no
     tab exports a mixed backup partway through
     an import or its rollback. */
  const sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms));
  const bothKeys = shared => () =>
    shared.ls[KEY] + "|" + shared.ls["radar.seeds"];

  /* Import first: tab B imports in steps with a
     pause between writes; tab A exports during
     it and must wait for the complete state. */
  {
    const shared = freshShared();
    shared.ls["radar.seeds"] = "old seeds";
    const locks = makeLockManager();
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 0);
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const importing = tabB.serializeBackupImport(
      async () => {
        shared.ls[KEY] = "imported journal";
        await new Promise(r => setTimeout(r, 30));
        shared.ls["radar.seeds"] = "imported seeds";
      });
    const snap = await tabA.recoverySnapshotForExport(
      bothKeys(shared), 2000);
    expect("import-first export checked",
      snap.checked, true);
    expect("import-first snapshot complete, never mixed",
      snap.snapshot, "imported journal|imported seeds");
    await importing;
  }

  /* Export first: tab A holds the snapshot
     section while its recovery read is delayed;
     tab B's import waits, so the file is the
     pre-import state whole, and the next export
     carries the imported state whole. */
  {
    const shared = freshShared();
    shared.getDelay = 25;
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 0);
    const exporting = tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    const importing = tabB.serializeBackupImport(
      async () => {
        shared.ls[KEY] = "imported words";
      });
    const snap = await exporting;
    expect("export-first snapshot pre-import whole",
      snap.snapshot, "old words");
    await importing;
    shared.getDelay = 0;
    const next = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect("next export imported whole",
      next.snapshot, "imported words");
  }

  /* Rollback: the import writes partway, fails,
     and rolls back inside the same lock hold;
     an export during it waits and snapshots the
     rolled-back state, never the half-import. */
  {
    const shared = freshShared();
    const locks = makeLockManager();
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 0);
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const importing = tabB.serializeBackupImport(
      async () => {
        shared.ls[KEY] = "half imported";
        await new Promise(r => setTimeout(r, 30));
        shared.ls[KEY] = "old words";
      });
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect("rollback export checked", snap.checked, true);
    expect("rollback snapshot never half-imported",
      snap.snapshot, "old words");
    await importing;
  }

  /* Announcement road (no Web Locks): the import
     announces in-flight, Export detects it,
     retries, and snapshots the complete state. */
  {
    const shared = freshShared();
    shared.ls["radar.seeds"] = "old seeds";
    const tabB = makeTabEnv("tabB", shared, {}, 0);
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const importing = tabB.serializeBackupImport(
      async () => {
        shared.ls[KEY] = "imported journal";
        await new Promise(r => setTimeout(r, 30));
        shared.ls["radar.seeds"] = "imported seeds";
      });
    const snap = await tabA.recoverySnapshotForExport(
      bothKeys(shared), 2000);
    expect("announcement import export checked",
      snap.checked, true);
    expect("announcement import snapshot complete",
      snap.snapshot, "imported journal|imported seeds");
    await importing;
  }

  /* Recovery drain: a refused rollback word's
     recovery put starts inside the import and
     lands 30ms later; an export queued during
     the import must still carry it, because the
     import drains its recovery writes before
     releasing the lock. */
  {
    const shared = freshShared();
    const locks = makeLockManager();
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 30);
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const importing = tabB.serializeBackupImport(
      async () => {
        tabB.recoveryPut(KEY, "rollback refused words",
          [4000, 1, "tabB"]);
      });
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect("drain export checked", snap.checked, true);
    expect("queued export carries drained recovery word",
      snap.snapshot, "rollback refused words");
    await importing;
  }

  /* Saves wait for import v397: an ordinary save
     in another tab during a failing import must
     wait, not land inside it, and rollback must
     not erase it. Runs the real safeLocalSet,
     safeLocalRemove, and serializeBackupImport
     in two tab environments. */
  const failingImport = tab => tab.serializeBackupImport(
    async () => {
      const snapshot = shared0.ls[KEY];
      tab.safeLocalSet(KEY, "half imported", true);
      await sleep(40);
      tab.safeLocalSet(KEY, snapshot, true);
    });
  let shared0 = null;

  /* Concurrent save during failing import. */
  {
    const shared = freshShared();
    shared0 = shared;
    const locks = makeLockManager();
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 0);
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const importing = failingImport(tabB);
    await sleep(15);
    expect("save during import waits, not landed",
      tabA.safeLocalSet(KEY, "A concurrent words"),
      false);
    expect("waiting save not inside the import",
      shared.ls[KEY], "half imported");
    await importing;
    expect("rollback restored pre-import words first",
      shared.ls[KEY], "old words");
    await sleep(450);
    expect("waiting save lands after import, preserved",
      shared.ls[KEY], "A concurrent words");
    expect("waiting save pending cleared after landing",
      KEY in tabA.pendingFailedWrites, false);
  }

  /* Concurrent removal during failing import. */
  {
    const shared = freshShared();
    shared0 = shared;
    shared.ls["radar.seeds"] = "old seeds";
    const locks = makeLockManager();
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 0);
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const importing = tabB.serializeBackupImport(
      async () => {
        tabB.safeLocalSet("radar.seeds",
          "imported seeds", true);
        await sleep(40);
        tabB.safeLocalSet("radar.seeds",
          "old seeds", true);
      });
    await sleep(15);
    expect("removal during import waits",
      tabA.safeLocalRemove("radar.seeds"), false);
    expect("waiting removal not inside the import",
      shared.ls["radar.seeds"], "imported seeds");
    await importing;
    await sleep(450);
    expect("waiting removal lands after rollback",
      "radar.seeds" in shared.ls, false);
  }

  /* Reload mid-wait: the waiting tab closes
     during the import; its flagged recovery row
     restores on the next visit, over the
     rollback stamps inside the import window. */
  {
    const shared = freshShared();
    shared0 = shared;
    const locks = makeLockManager();
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 0);
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const importing = failingImport(tabB);
    await sleep(15);
    tabA.safeLocalSet(KEY, "A waiting words");
    await importing;
    await new Promise(r => setTimeout(r, 30));
    const reopened = makeTabEnv("tabA2", shared,
      { locks }, 0);
    expect("reload reconciliation checked",
      await reopened.awaitRecoveryReconciliation(2000),
      true);
    expect("flagged row restores over rollback",
      shared.ls[KEY], "A waiting words");
  }

  /* Superseded after the import: a genuinely
     newer save after the window ends wins over
     the flagged waiting row. */
  {
    const shared = freshShared();
    shared0 = shared;
    const locks = makeLockManager();
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 0);
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const tabC = makeTabEnv("tabC", shared,
      { locks }, 0);
    const importing = failingImport(tabB);
    await sleep(15);
    tabA.safeLocalSet(KEY, "A waiting words");
    await importing;
    await new Promise(r => setTimeout(r, 30));
    expect("newer save after import lands",
      tabC.safeLocalSet(KEY, "C newer words"), true);
    const reopened = makeTabEnv("tabA2", shared,
      { locks }, 0);
    await reopened.awaitRecoveryReconciliation(2000);
    expect("newer post-import save not overwritten",
      shared.ls[KEY], "C newer words");
  }

  /* Delayed heartbeat v398: a live import
     whose heartbeat is delayed past the old
     fifteen-second cutoff (backgrounded or
     suspended tab) is not finished. A
     concurrent save must still wait, queue on
     the lock the import holds, and survive
     rollback. */
  const backdateImportHeartbeat = (shared, tab) => {
    const k = "radar-import-window:" + tab;
    const w = JSON.parse(shared.ls[k]);
    w.startedAt = Date.now() - 25000;
    w.heartbeatAt = Date.now() - 20000;
    shared.ls[k] = JSON.stringify(w);
  };
  const slowFailingImport = tab =>
    tab.serializeBackupImport(async () => {
      const snapshot = shared0.ls[KEY];
      tab.safeLocalSet(KEY, "half imported", true);
      await sleep(700);
      tab.safeLocalSet(KEY, snapshot, true);
    });
  {
    const shared = freshShared();
    shared0 = shared;
    const locks = makeLockManager();
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 0);
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const importing = slowFailingImport(tabB);
    await sleep(15);
    expect("save waits during live import",
      tabA.safeLocalSet(KEY, "A concurrent words"),
      false);
    backdateImportHeartbeat(shared, "tabB");
    await sleep(450);
    expect("late heartbeat does not release save",
      shared.ls[KEY], "half imported");
    await importing;
    await sleep(150);
    expect("waiting save lands after delayed import",
      shared.ls[KEY], "A concurrent words");
    expect("delayed-import pending cleared",
      KEY in tabA.pendingFailedWrites, false);
  }

  /* Delayed heartbeat without Web Locks: an
     unended window keeps the save waiting
     however late the heartbeat, until the
     import stamps its end. */
  {
    const shared = freshShared();
    shared0 = shared;
    const tabB = makeTabEnv("tabB", shared, {}, 0);
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const importing = slowFailingImport(tabB);
    await sleep(15);
    expect("no-lock save waits during import",
      tabA.safeLocalSet(KEY, "A concurrent words"),
      false);
    backdateImportHeartbeat(shared, "tabB");
    await sleep(450);
    expect("no-lock late heartbeat still waits",
      shared.ls[KEY], "half imported");
    await importing;
    await sleep(450);
    expect("no-lock waiting save lands after end",
      shared.ls[KEY], "A concurrent words");
  }

  /* Reload beside an unended, late-heartbeat
     window: the flagged row is not restored
     inside the window or discarded; it queues
     and lands once the lock decides. */
  {
    const shared = freshShared();
    const locks = makeLockManager();
    const old = Date.now() - 20000;
    shared.ls["radar-import-window:tabB"] =
      JSON.stringify({ id: "tabB:1:late",
        tab: "tabB", startedAt: old,
        heartbeatAt: old, endedAt: null });
    shared.rows[KEY] = { key: KEY,
      value: "A waiting words",
      stamp: [old + 1000, 1, "tabA"],
      at: old + 1000,
      deferredImportId: "tabB:1:late" };
    const reopened = makeTabEnv("tabA2", shared,
      { locks }, 0);
    expect("unended-window reconciliation checked",
      await reopened.awaitRecoveryReconciliation(2000),
      true);
    expect("flagged row not restored inside window",
      shared.ls[KEY], "old words");
    expect("flagged row preserved beside window",
      KEY in shared.rows, true);
    await sleep(450);
    expect("flagged row lands after lock decides",
      shared.ls[KEY], "A waiting words");
  }

  /* No-lock export import window v399: the
     in-flight marker goes stale after thirty
     seconds, but the import window stays
     unended. Export on the announcement road
     must wait for the window to end instead of
     snapshotting partially replaced data. */
  {
    const shared = freshShared();
    shared.ls["radar.seeds"] = "old seeds";
    const tabB = makeTabEnv("tabB", shared, {}, 0);
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const importing = tabB.serializeBackupImport(
      async () => {
        shared.ls[KEY] = "imported journal";
        await sleep(150);
        shared.ls["radar.seeds"] = "imported seeds";
      });
    await sleep(15);
    /* Import now looks thirty-one seconds old:
       marker stale, heartbeat late, window
       still unended, data half-replaced. */
    const old = Date.now() - 31000;
    shared.ls["radar-recovery-inflight:tabB"] =
      String(old);
    const wk = "radar-import-window:tabB";
    const win = JSON.parse(shared.ls[wk]);
    win.startedAt = old;
    win.heartbeatAt = old;
    /* Snapshot identity v416: a genuinely old
       crashed import carries the old start in
       its snapshot identity too; backdating
       the window alone would now rightly read
       as another import's snapshot. */
    for (const row of Object.values(shared.rows)) {
      if (row && row.importSnapshot &&
          row.windowId === win.id) {
        const v = JSON.parse(row.value);
        v.startedAt = old;
        /* Snapshot content integrity v417: the
           digest binds startedAt too, so a
           genuinely old import carries the old
           digest in window, payload, and row. */
        const digest = snapshotDigestFor(win.id,
          win.tab, old, v.data);
        win.snapshotDigest = digest;
        v.snapshotDigest = digest;
        row.snapshotDigest = digest;
        row.value = JSON.stringify(v);
        row.at = old;
        row.stamp = [old, 0, win.tab];
      }
    }
    /* A long-running import stands in the
       running phase (v401/v402): only an
       abandoned claiming record is reclaimed,
       never a running one. */
    win.phase = "running";
    shared.ls[wk] = JSON.stringify(win);
    const snap = await tabA.recoverySnapshotForExport(
      bothKeys(shared), 2000);
    expect("long no-lock import export checked",
      snap.checked, true);
    /* Serialize crash recovery v406: claiming
       recovery settles, then rechecks the
       standing window. This importer is alive
       and refreshes its heartbeat and completes
       during that window, so recovery stands
       down and Export waits for the imported
       state whole instead of recovering a live
       import to pre-import or snapshotting it
       half-replaced. A truly crashed stale
       running import still recovers pre-import
       in the v403 cases below. */
    expect("stale running live import completes whole",
      snap.snapshot,
      "imported journal|imported seeds");
    await importing.catch(() => {});
  }

  /* Import that does not end by the deadline:
     Export fails closed naming the import,
     even with marker and heartbeat past thirty
     seconds; once the window ends, Export
     stands again. */
  {
    const shared = freshShared();
    const old = Date.now() - 31000;
    shared.ls[KEY] = "half imported";
    shared.ls["radar-recovery-inflight:tabB"] =
      String(old);
    shared.ls["radar-import-window:tabB"] =
      JSON.stringify({ id: "tabB:1:long",
        tab: "tabB", startedAt: old,
        heartbeatAt: old, endedAt: null });
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 220);
    expect("unended import past deadline unchecked",
      snap.checked, false);
    expect("unended import snapshot discarded",
      snap.snapshot, null);
    expect("unended import named for wait message",
      snap.importRunning, true);
    const wk = "radar-import-window:tabB";
    const win = JSON.parse(shared.ls[wk]);
    win.endedAt = Date.now();
    shared.ls[wk] = JSON.stringify(win);
    shared.ls[KEY] = "imported words";
    const next = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect("export after import ends checked",
      next.checked, true);
    expect("export after import ends carries state",
      next.snapshot, "imported words");
  }

  /* Import starts during the snapshot itself:
     the window signature changes, so the
     half-done snapshot retries, waits on the
     unended window, and fails closed at the
     deadline instead of passing. */
  {
    const shared = freshShared();
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    let started = false;
    const snap = await tabA.recoverySnapshotForExport(
      () => {
        if (!started) {
          started = true;
          shared.ls[KEY] = "half imported";
          shared.ls["radar-import-window:tabB"] =
            JSON.stringify({ id: "tabB:2:mid",
              tab: "tabB", startedAt: Date.now(),
              heartbeatAt: Date.now(),
              endedAt: null });
        }
        return shared.ls[KEY];
      }, 300);
    expect("import starting mid-snapshot unchecked",
      snap.checked, false);
    expect("mid-snapshot import named for wait",
      snap.importRunning, true);
  }


  /* Import window record v400: storage refuses
     the window-key write, so other tabs could
     never see the import. It must stop before
     touching data, name the refusal, and leave
     no window standing; once storage accepts
     the record, the same import runs. */
  {
    const shared = freshShared();
    shared.refuseImportWindow = true;
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    let ran = false;
    let refused = null;
    await tabA.serializeBackupImport(async () => {
      ran = true;
      shared.ls[KEY] = "imported words";
    }).catch(err => { refused = err; });
    expect("refused window record stops import named",
      !!(refused && refused.importWindowRefused), true);
    expect("refused window import never runs", ran, false);
    expect("refused window data untouched",
      shared.ls[KEY], "old words");
    expect("refused window leaves no record standing",
      "radar-import-window:tabA" in shared.ls, false);
    shared.refuseImportWindow = false;
    await tabA.serializeBackupImport(async () => {
      shared.ls[KEY] = "imported words";
    });
    expect("import runs once window record stores",
      shared.ls[KEY], "imported words");
  }

  /* Import arbitration v401: without Web Locks
     the recovery lock is only a same-tab queue,
     so two tabs importing at once must arbitrate
     on their window records — one runs whole,
     the other waits its turn, writes and
     rollbacks never interleave. */
  {
    const shared = freshShared();
    shared.ls["radar.seeds"] = "old seeds";
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const tabB = makeTabEnv("tabB", shared, {}, 0);
    const events = [];
    const importAs = (tab, name) =>
      tab.serializeBackupImport(async () => {
        events.push(name + " start");
        shared.ls[KEY] = name + " journal";
        await sleep(40);
        shared.ls["radar.seeds"] = name + " seeds";
        events.push(name + " end");
      });
    const importingA = importAs(tabA, "A");
    const importingB = importAs(tabB, "B");
    await Promise.all([importingA, importingB]);
    expect("overlapping imports never interleave",
      events.join(","), "A start,A end,B start,B end");
    expect("second import lands whole after first",
      bothKeys(shared)(), "B journal|B seeds");
    expect("both import windows ended",
      [shared.ls["radar-import-window:tabA"],
        shared.ls["radar-import-window:tabB"]]
        .every(raw => !!JSON.parse(raw).endedAt),
      true);
  }

  /* Arbitration with a failing first import:
     its rollback completes before the waiting
     import starts, so the rollback cannot erase
     the second import's writes. */
  {
    const shared = freshShared();
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const tabB = makeTabEnv("tabB", shared, {}, 0);
    const events = [];
    const importingA = tabA.serializeBackupImport(
      async () => {
        events.push("A start");
        shared.ls[KEY] = "A half imported";
        await sleep(40);
        shared.ls[KEY] = "old words";
        events.push("A rolled back");
      });
    const importingB = tabB.serializeBackupImport(
      async () => {
        events.push("B start");
        shared.ls[KEY] = "B imported words";
        events.push("B end");
      });
    await Promise.all([importingA, importingB]);
    expect("rollback finishes before waiting import",
      events.join(","),
      "A start,A rolled back,B start,B end");
    expect("waiting import survives first rollback",
      shared.ls[KEY], "B imported words");
  }

  /* Reclaim abandoned claims v402: a tab that
     crashed after publishing its claiming
     window but before marking itself running
     must not block later imports or Export
     forever. A stale claiming record is
     reclaimed by notice; a fresh claim still
     holds its place; a running or no-phase
     window is never reclaimed, however late
     its heartbeat. */
  const seedClaim = (shared, tab, ageMs, phase) => {
    const at = Date.now() - ageMs;
    shared.ls["radar-import-window:" + tab] =
      JSON.stringify({ id: tab + ":1:claim",
        tab, startedAt: at, heartbeatAt: at,
        phase, endedAt: null });
  };

  /* Crash before the running phase, then a
     successful import and export. */
  {
    const shared = freshShared();
    shared.ls["radar.seeds"] = "old seeds";
    seedClaim(shared, "tabC", 31000, "claiming");
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const tabB = makeTabEnv("tabB", shared, {}, 0);
    await tabA.serializeBackupImport(async () => {
      shared.ls[KEY] = "imported journal";
      shared.ls["radar.seeds"] = "imported seeds";
    });
    expect("import after abandoned claim lands whole",
      bothKeys(shared)(), "imported journal|imported seeds");
    const snap = await tabB.recoverySnapshotForExport(
      bothKeys(shared), 2000);
    expect("export after abandoned claim checked",
      snap.checked, true);
    expect("export after abandoned claim carries state",
      snap.snapshot, "imported journal|imported seeds");
    expect("reclaim notice stands for crashed claim",
      "radar-import-window-reclaimed:tabC" in shared.ls,
      true);
    const crashed = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    expect("claimant record itself never overwritten",
      crashed.phase + ":" + crashed.endedAt,
      "claiming:null");
  }

  /* Export alone beside a stale claim does not
     wait out its deadline. */
  {
    const shared = freshShared();
    seedClaim(shared, "tabC", 31000, "claiming");
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 220);
    expect("export beside stale claim checked",
      snap.checked, true);
    expect("export beside stale claim carries state",
      snap.snapshot, "old words");
  }

  /* A fresh earlier claim still holds its
     place until it ends. */
  {
    const shared = freshShared();
    seedClaim(shared, "tabC", 1000, "claiming");
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    let ran = false;
    const importing = tabA.serializeBackupImport(
      async () => {
        ran = true;
        shared.ls[KEY] = "imported words";
      });
    await sleep(150);
    expect("fresh claim blocks later import", ran, false);
    const wk = "radar-import-window:tabC";
    const win = JSON.parse(shared.ls[wk]);
    win.endedAt = Date.now();
    shared.ls[wk] = JSON.stringify(win);
    await importing;
    expect("import runs once fresh claim ends", ran, true);
    expect("import after fresh claim lands",
      shared.ls[KEY], "imported words");
  }

  /* A stale running window, and a no-phase
     window, are never reclaimed. */
  {
    const shared = freshShared();
    seedClaim(shared, "tabC", 31000, "running");
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 220);
    expect("stale running window still blocks export",
      snap.checked, false);
    expect("stale running window named for wait",
      snap.importRunning, true);
    const running = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    expect("running window never abandoned",
      tabA.importClaimAbandoned(running), false);
    expect("no-phase window never abandoned",
      tabA.importClaimAbandoned(
        { ...running, phase: undefined }), false);
  }

  /* A resumed claimant is live again: refreshing
     its heartbeat past the notice, or marking
     itself running, ends the reclaim. */
  {
    const shared = freshShared();
    seedClaim(shared, "tabC", 31000, "claiming");
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    expect("abandoned claim reclaimed once",
      tabA.reclaimAbandonedImportClaims(), 1);
    const wk = "radar-import-window:tabC";
    let win = JSON.parse(shared.ls[wk]);
    expect("reclaimed claim reads reclaimed",
      tabA.importWindowReclaimedAt(win) !== null, true);
    win.heartbeatAt = Date.now();
    shared.ls[wk] = JSON.stringify(win);
    expect("resumed claimant heartbeat live again",
      tabA.importWindowReclaimedAt(win), null);
    win = { ...win, phase: "running",
      heartbeatAt: Date.now() - 31000 };
    shared.ls[wk] = JSON.stringify(win);
    expect("resumed claimant running live again",
      tabA.importWindowReclaimedAt(win), null);
  }

  /* Gemini audit v423: a corrupted reclaim
     notice must not reclaim a fresh claim.
     Zero, negative, non-finite, out-of-order,
     and wrong-tab notices are ignored. */
  {
    const shared = freshShared();
    seedClaim(shared, "tabC", 1000, "claiming");
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const win = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    const beat = win.heartbeatAt;
    const notices = [
      ["zero reclaimedAt", { id: win.id, tab: "tabC",
        heartbeatAt: beat, reclaimedAt: 0 }],
      ["negative reclaimedAt", { id: win.id,
        tab: "tabC", heartbeatAt: beat,
        reclaimedAt: -1 }],
      ["reclaimed before heartbeat", { id: win.id,
        tab: "tabC", heartbeatAt: beat,
        reclaimedAt: beat - 1 }],
      ["wrong-tab notice", { id: win.id,
        tab: "tabOther", heartbeatAt: beat,
        reclaimedAt: beat + 1 }],
    ];
    for (const [label, notice] of notices) {
      shared.ls["radar-import-window-reclaimed:tabC"] =
        JSON.stringify(notice);
      expect(label + " does not reclaim fresh claim",
        tabA.importWindowReclaimedAt(win), null);
    }
    shared.ls["radar-import-window-reclaimed:tabC"] =
      '{"id":"' + win.id + '","tab":"tabC",' +
      '"heartbeatAt":1e999,"reclaimedAt":' +
      (beat + 1) + "}";
    expect("non-finite heartbeat does not reclaim",
      tabA.importWindowReclaimedAt(win), null);
  }

  /* A save that waited beside a claim that was
     then abandoned restores on reload instead
     of queueing inside a dead window. */
  {
    const shared = freshShared();
    seedClaim(shared, "tabC", 31000, "claiming");
    const at = Date.now() - 30000;
    shared.rows[KEY] = { key: KEY,
      value: "A waiting words",
      stamp: [at, 1, "tabA"], at,
      deferredImportId: "tabC:1:claim" };
    const reopened = makeTabEnv("tabA2", shared, {}, 0);
    expect("abandoned-claim reconciliation checked",
      await reopened.awaitRecoveryReconciliation(2000),
      true);
    expect("waiting save restores past abandoned claim",
      shared.ls[KEY], "A waiting words");
  }

  /* Import crash recovery v403: an import that
     dies after entering running persists its
     pre-import snapshot before writes, so
     reopening restores a consistent state and
     ends the dead window instead of waiting
     indefinitely on partial data. Crash at
     several points: before writes, after
     removes, after some writes plus an
     imported-only key, and after all writes
     before completion. */
  const crashAt = async stage => {
    const shared = freshShared();
    shared.ls["radar.seeds"] = "old seeds";
    shared.ls["radar.extra"] = "old extra";
    const tabB = makeTabEnv("tabB", shared, {}, 0);
    const importing = tabB.serializeBackupImport(
      async () => {
        if (stage === "before-writes") {
          await new Promise(() => {});
        }
        tabB.safeLocalRemove(KEY);
        tabB.safeLocalRemove("radar.seeds");
        if (stage === "after-removes") {
          await new Promise(() => {});
        }
        tabB.safeLocalSet(KEY, "imported journal", true);
        tabB.safeLocalSet("radar.newkey",
          "imported only", true);
        if (stage === "after-some-writes") {
          await new Promise(() => {});
        }
        tabB.safeLocalSet("radar.seeds",
          "imported seeds", true);
        tabB.safeLocalRemove("radar.extra");
        await new Promise(() => {});
      });
    importing.catch(() => {});
    await sleep(180);
    const wk = "radar-import-window:tabB";
    const win = JSON.parse(shared.ls[wk]);
    expect("crash " + stage + " window running protocol",
      win.phase + ":" + win.snapshotProtocol,
      "running:1");
    expect("crash " + stage + " snapshot persisted",
      Object.keys(shared.rows).some(k =>
        k.indexOf("__radar_import_snapshot__:") === 0),
      true);
    const old = Date.now() - 31000;
    win.startedAt = old;
    win.heartbeatAt = old;
    /* Snapshot identity v416: a genuinely old
       crashed import carries the old start in
       its snapshot identity too; backdating
       the window alone would now rightly read
       as another import's snapshot. */
    for (const row of Object.values(shared.rows)) {
      if (row && row.importSnapshot &&
          row.windowId === win.id) {
        const v = JSON.parse(row.value);
        v.startedAt = old;
        /* Snapshot content integrity v417: the
           digest binds startedAt too, so a
           genuinely old import carries the old
           digest in window, payload, and row. */
        const digest = snapshotDigestFor(win.id,
          win.tab, old, v.data);
        win.snapshotDigest = digest;
        v.snapshotDigest = digest;
        row.snapshotDigest = digest;
        row.value = JSON.stringify(v);
        row.at = old;
        row.stamp = [old, 0, win.tab];
      }
    }
    shared.ls[wk] = JSON.stringify(win);
    const reopened = makeTabEnv("tabA2", shared, {}, 0);
    expect("crash " + stage + " reopen checked",
      await reopened.awaitRecoveryReconciliation(2000),
      true);
    expect("crash " + stage + " pre-import restored",
      bothKeys(shared)(), "old words|old seeds");
    expect("crash " + stage + " extra key restored",
      shared.ls["radar.extra"], "old extra");
    expect("crash " + stage + " imported-only removed",
      "radar.newkey" in shared.ls, false);
    const ended = JSON.parse(shared.ls[wk]);
    expect("crash " + stage + " window ended recovered",
      !!(ended.endedAt && ended.recoveredAt), true);
    expect("crash " + stage + " snapshot row cleared",
      Object.keys(shared.rows).some(k =>
        k.indexOf("__radar_import_snapshot__:") === 0),
      false);
    const snap = await reopened.recoverySnapshotForExport(
      bothKeys(shared), 2000);
    expect("crash " + stage + " export after recovery",
      snap.snapshot, "old words|old seeds");
    expect("crash " + stage + " resumed importer fenced",
      tabB.safeLocalSet(KEY, "zombie imported", true),
      false);
    expect("crash " + stage + " fenced write not landed",
      shared.ls[KEY], "old words");
  };
  await crashAt("before-writes");
  await crashAt("after-removes");
  await crashAt("after-some-writes");
  await crashAt("after-all-writes");

  const seedCrashedImport = (shared, ageMs) => {
    const at = Date.now() - ageMs;
    const id = "tabC:1:crash";
    const data = { [KEY]: "old words",
      "radar.seeds": "old seeds" };
    const digest = snapshotDigestFor(id, "tabC",
      at, data);
    shared.ls["radar-import-window:tabC"] =
      JSON.stringify({ id, tab: "tabC",
        startedAt: at, heartbeatAt: at,
        phase: "running", snapshotProtocol: 1,
        snapshotPersisted: true,
        snapshotDigest: digest, endedAt: null });
    shared.rows["__radar_import_snapshot__:" + id] = {
      key: "__radar_import_snapshot__:" + id,
      value: JSON.stringify({
        kind: "radar-for-truth-import-snapshot",
        version: 2, windowId: id, tab: "tabC",
        startedAt: at, snapshotDigest: digest,
        data }),
      stamp: [at, 0, "tabC"], at,
      importSnapshot: true, windowId: id,
      snapshotDigest: digest };
    shared.ls[KEY] = "half imported";
    shared.ls["radar.seeds"] = "half seeds";
    return id;
  };

  /* With Web Locks, holding the recovery lock
     proves the running import is gone, so a
     fresh heartbeat does not delay recovery. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 1000);
    const locks = makeLockManager();
    const reopened = makeTabEnv("tabA2", shared,
      { locks }, 0);
    expect("lock-proven crash recovery checked",
      await reopened.awaitRecoveryReconciliation(2000),
      true);
    expect("lock-proven crash restored immediately",
      bothKeys(shared)(), "old words|old seeds");
  }

  /* Without locks, a fresh running heartbeat is
     a live import: no recovery, no guessing. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 1000);
    const reopened = makeTabEnv("tabA2", shared, {}, 0);
    expect("fresh running reconciliation checked",
      await reopened.awaitRecoveryReconciliation(2000),
      true);
    expect("fresh running import not recovered",
      bothKeys(shared)(), "half imported|half seeds");
    const win = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    expect("fresh running window still unended",
      win.endedAt, null);
  }

  /* Snapshot cannot be persisted: import stops
     before touching data, backup retry road
     stands, and the same import runs once the
     snapshot can be kept. */
  {
    const shared = freshShared();
    shared.refuseImportSnapshot = true;
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    let ran = false;
    let refused = null;
    await tabA.serializeBackupImport(async () => {
      ran = true;
      shared.ls[KEY] = "imported words";
    }).catch(err => { refused = err; });
    expect("refused snapshot stops import named",
      !!(refused && refused.importSnapshotRefused),
      true);
    expect("refused snapshot import never runs",
      ran, false);
    expect("refused snapshot data untouched",
      shared.ls[KEY], "old words");
    shared.refuseImportSnapshot = false;
    await tabA.serializeBackupImport(async () => {
      shared.ls[KEY] = "imported words";
    });
    expect("import runs once snapshot stores",
      shared.ls[KEY], "imported words");
    expect("snapshot cleared after finished import",
      Object.keys(shared.rows).some(k =>
        k.indexOf("__radar_import_snapshot__:") === 0),
      false);
  }

  /* Damaged snapshot: preserved, window keeps
     blocking, reconciliation and Export fail
     closed instead of guessing a restore. */
  {
    const shared = freshShared();
    const id = seedCrashedImport(shared, 31000);
    shared.rows["__radar_import_snapshot__:" + id]
      .value = "not json";
    const reopened = makeTabEnv("tabA2", shared, {}, 0);
    expect("damaged snapshot reconciliation unchecked",
      await reopened.awaitRecoveryReconciliation(2000),
      false);
    expect("damaged snapshot data not guessed",
      bothKeys(shared)(), "half imported|half seeds");
    expect("damaged snapshot row preserved",
      "__radar_import_snapshot__:" + id in shared.rows,
      true);
    const snap = await reopened.recoverySnapshotForExport(
      bothKeys(shared), 300);
    expect("damaged snapshot export fails closed",
      snap.checked, false);
    expect("damaged snapshot export named import",
      snap.importRunning, true);
  }

  /* Missing snapshot row v404: the window
     says its snapshot was persisted before
     importing, but the row is gone and the
     data stands half-replaced. Absence must
     not be read as consistent: the window
     keeps blocking, reconciliation reports
     unchecked, and Export and a later import
     fail closed. */
  {
    const shared = freshShared();
    const id = seedCrashedImport(shared, 31000);
    delete shared.rows[
      "__radar_import_snapshot__:" + id];
    const reopened = makeTabEnv("tabA2", shared, {}, 0);
    expect("missing snapshot reconciliation unchecked",
      await reopened.awaitRecoveryReconciliation(2000),
      false);
    expect("missing snapshot partial data untouched",
      bothKeys(shared)(), "half imported|half seeds");
    const win = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    expect("missing snapshot window keeps blocking",
      win.endedAt, null);
    const snap = await reopened.recoverySnapshotForExport(
      bothKeys(shared), 300);
    expect("missing snapshot export fails closed",
      snap.checked, false);
    expect("missing snapshot export named import",
      snap.importRunning, true);
    let ran = false;
    let refused = null;
    await reopened.serializeBackupImport(async () => {
      ran = true;
    }).catch(err => { refused = err; });
    expect("missing snapshot later import unchecked",
      !!(refused &&
        refused.importCrashRecoveryUnchecked), true);
    expect("missing snapshot later import never runs",
      ran, false);
  }

  /* Control: a window that never claimed a
     persisted snapshot proves no import write
     had happened, so a missing row still
     clears the dead window and Export stands. */
  {
    const shared = freshShared();
    const id = seedCrashedImport(shared, 31000);
    delete shared.rows[
      "__radar_import_snapshot__:" + id];
    const win = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    win.snapshotPersisted = false;
    shared.ls["radar-import-window:tabC"] =
      JSON.stringify(win);
    shared.ls[KEY] = "old words";
    shared.ls["radar.seeds"] = "old seeds";
    const reopened = makeTabEnv("tabA2", shared, {}, 0);
    expect("never-persisted snapshot checked",
      await reopened.awaitRecoveryReconciliation(2000),
      true);
    const ended = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    expect("never-persisted window ended recovered",
      !!(ended.endedAt && ended.recoveredAt), true);
    const snap = await reopened.recoverySnapshotForExport(
      bothKeys(shared), 2000);
    expect("never-persisted export stands",
      snap.snapshot, "old words|old seeds");
  }

  /* With Web Locks the same missing row fails
     closed immediately; a fresh heartbeat does
     not turn absence into proof. */
  {
    const shared = freshShared();
    const id = seedCrashedImport(shared, 1000);
    delete shared.rows[
      "__radar_import_snapshot__:" + id];
    const locks = makeLockManager();
    const reopened = makeTabEnv("tabA2", shared,
      { locks }, 0);
    expect("lock missing snapshot unchecked",
      await reopened.awaitRecoveryReconciliation(2000),
      false);
    const win = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    expect("lock missing snapshot window blocking",
      win.endedAt, null);
  }

  /* A save that waited out the crashed import
     lands after the snapshot restore, never
     erased by it. */
  {
    const shared = freshShared();
    const id = seedCrashedImport(shared, 31000);
    const at = Date.now() - 30000;
    shared.rows[KEY] = { key: KEY,
      value: "A waiting words",
      stamp: [at, 1, "tabA"], at,
      deferredImportId: id };
    const reopened = makeTabEnv("tabA2", shared, {}, 0);
    expect("crash plus waiting save checked",
      await reopened.awaitRecoveryReconciliation(2000),
      true);
    expect("waiting save lands after snapshot restore",
      shared.ls[KEY], "A waiting words");
    expect("snapshot seeds restored beside waiting save",
      shared.ls["radar.seeds"], "old seeds");
  }

  /* A later import recovers the crashed one
     first, then snapshots the consistent state
     and lands whole. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    await tabA.serializeBackupImport(async () => {
      shared.ls[KEY] = "second imported journal";
      shared.ls["radar.seeds"] = "second seeds";
    });
    expect("later import lands after crash recovery",
      bothKeys(shared)(),
      "second imported journal|second seeds");
    const crashed = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    expect("crashed window ended by later import",
      !!(crashed.endedAt && crashed.recoveredAt), true);
  }

  /* An ordinary save after the crash triggers
     recovery first, then lands on the restored
     state. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    expect("save beside crashed import waits first",
      tabA.safeLocalSet(KEY, "A concurrent words"),
      false);
    await sleep(600);
    expect("save lands after crash recovery",
      shared.ls[KEY], "A concurrent words");
    expect("seeds restored before save lands",
      shared.ls["radar.seeds"], "old seeds");
  }


  /* Completion marker v405: a real import
     crashes after persisting completedAt but
     before its snapshot delete lands or its
     window ends. The marker must already
     stand while the delete is hung, proving
     marker-before-delete order. Reopening
     recognizes the completed import however
     fresh its heartbeat is, leaves the
     imported state standing, ends the window,
     cleans the orphan snapshot, and Export
     stands. */
  {
    const shared = freshShared();
    shared.ls["radar.seeds"] = "old seeds";
    shared.hangImportSnapshotDelete = true;
    const tabB = makeTabEnv("tabB", shared, {}, 0);
    const importing = tabB.serializeBackupImport(
      async () => {
        shared.ls[KEY] = "imported words";
        shared.ls["radar.seeds"] = "imported seeds";
      });
    importing.catch(() => {});
    await sleep(300);
    const wk = "radar-import-window:tabB";
    const win = JSON.parse(shared.ls[wk]);
    expect("completed crash marker stands before delete",
      typeof win.completedAt, "number");
    expect("completed crash window still unended",
      win.endedAt, null);
    expect("completed crash snapshot orphan stands",
      Object.keys(shared.rows).some(k =>
        k.indexOf("__radar_import_snapshot__:") === 0),
      true);
    expect("completed crash imported data stands",
      bothKeys(shared)(),
      "imported words|imported seeds");
    shared.hangImportSnapshotDelete = false;
    const reopened = makeTabEnv("tabA2", shared, {}, 0);
    expect("completed crash reopen checked",
      await reopened.awaitRecoveryReconciliation(2000),
      true);
    expect("completed crash imported state not restored over",
      bothKeys(shared)(),
      "imported words|imported seeds");
    const ended = JSON.parse(shared.ls[wk]);
    expect("completed crash window ended cleaned",
      !!(ended.endedAt && ended.cleanedUpAt &&
        !ended.recoveredAt), true);
    expect("completed crash orphan snapshot cleaned",
      Object.keys(shared.rows).some(k =>
        k.indexOf("__radar_import_snapshot__:") === 0),
      false);
    const snap = await reopened.recoverySnapshotForExport(
      bothKeys(shared), 2000);
    expect("completed crash export stands",
      snap.snapshot, "imported words|imported seeds");
  }

  /* Crash after the snapshot delete but before
     the window ended: completedAt with a
     missing row clears instead of failing
     closed under v404, and a later import
     runs whole. */
  {
    const shared = freshShared();
    const id = seedCrashedImport(shared, 31000);
    delete shared.rows[
      "__radar_import_snapshot__:" + id];
    const win = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    win.completedAt = Date.now() - 31000;
    shared.ls["radar-import-window:tabC"] =
      JSON.stringify(win);
    shared.ls[KEY] = "imported words";
    shared.ls["radar.seeds"] = "imported seeds";
    const reopened = makeTabEnv("tabA2", shared, {}, 0);
    expect("completed missing row checked",
      await reopened.awaitRecoveryReconciliation(2000),
      true);
    expect("completed missing row imported stands",
      bothKeys(shared)(),
      "imported words|imported seeds");
    const ended = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    expect("completed missing row window ended",
      !!(ended.endedAt && ended.cleanedUpAt), true);
    let ran = false;
    await reopened.serializeBackupImport(async () => {
      ran = true;
      shared.ls[KEY] = "second imported journal";
    });
    expect("completed missing row later import runs",
      ran, true);
    expect("completed missing row later import lands",
      shared.ls[KEY], "second imported journal");
  }

  /* Control: a finished import's window record
     carries completedAt and no snapshot row
     remains after the normal road. */
  {
    const shared = freshShared();
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    await tabA.serializeBackupImport(async () => {
      shared.ls[KEY] = "imported words";
    });
    const win = JSON.parse(
      shared.ls["radar-import-window:tabA"]);
    expect("finished import marker stands",
      typeof win.completedAt, "number");
    expect("finished import window ended",
      typeof win.endedAt, "number");
    expect("finished import snapshot deleted",
      Object.keys(shared.rows).some(k =>
        k.indexOf("__radar_import_snapshot__:") === 0),
      false);
  }


  /* Serialize crash recovery v406: two tabs
     without Web Locks recover the same crashed
     window. Tab A claims recovery and its
     snapshot read is delayed; tab B must wait
     on the claim, then see the window ended
     instead of restoring the snapshot a
     second time. A save after recovery
     stands. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    shared.getDelayByTab = { tabA: 350 };
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const tabB = makeTabEnv("tabB", shared, {}, 0);
    const recoveringA = tabA.recoverCrashedImports();
    await sleep(150);
    expect("recovery claim stands during read",
      Object.keys(shared.ls).some(k =>
        k.indexOf(
          "radar-import-recovery-claim:") === 0),
      true);
    const recoveringB = tabB.recoverCrashedImports();
    const resultA = await recoveringA;
    const resultB = await recoveringB;
    expect("first recovery checked",
      resultA.checked, true);
    expect("first recovery restored once",
      resultA.recovered, 1);
    expect("second recovery checked",
      resultB.checked, true);
    expect("second recovery does not replay",
      resultB.recovered, 0);
    expect("serialized recovery restored state",
      bothKeys(shared)(), "old words|old seeds");
    expect("recovery claims cleared",
      Object.keys(shared.ls).some(k =>
        k.indexOf(
          "radar-import-recovery-claim:") === 0),
      false);
    expect("save after serialized recovery lands",
      tabB.safeLocalSet(KEY, "after recovery words"),
      true);
    expect("save after serialized recovery stands",
      shared.ls[KEY], "after recovery words");
  }

  /* The Copilot replay case: tab A claims
     recovery, then is suspended past its
     claim heartbeat while its snapshot read
     is still out. Tab B takes the abandoned
     claim over, recovers, and ends the
     window; a save lands; tab A resumes and
     its recheck must stop it replaying the
     snapshot over that save. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    shared.getDelayByTab = { tabA: 450 };
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const tabB = makeTabEnv("tabB", shared, {}, 0);
    const recoveringA = tabA.recoverCrashedImports();
    await sleep(150);
    const claimKey =
      "radar-import-recovery-claim:tabC:tabA";
    const claim = JSON.parse(shared.ls[claimKey]);
    claim.heartbeatAt = Date.now() - 31000;
    shared.ls[claimKey] = JSON.stringify(claim);
    const resultB = await tabB.recoverCrashedImports();
    expect("takeover recovery checked",
      resultB.checked, true);
    expect("takeover recovery restored",
      resultB.recovered, 1);
    expect("takeover recovery state stands",
      bothKeys(shared)(), "old words|old seeds");
    expect("save between recoveries lands",
      tabB.safeLocalSet(KEY, "between words"), true);
    const resultA = await recoveringA;
    expect("suspended recovery checked",
      resultA.checked, true);
    expect("suspended recovery does not replay",
      resultA.recovered, 0);
    expect("save between recoveries not overwritten",
      shared.ls[KEY], "between words");
    expect("seeds stay restored after replay check",
      shared.ls["radar.seeds"], "old seeds");
    const ended = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    expect("replay window ended recovered",
      !!(ended.endedAt && ended.recoveredAt), true);
    expect("replay snapshot row cleared",
      Object.keys(shared.rows).some(k =>
        k.indexOf("__radar_import_snapshot__:") === 0),
      false);
  }

  /* A claim record storage refuses stops
     recovery whole: restoring unclaimed is
     exactly the two-tab replay risk. Once
     the claim can stand, recovery runs. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    shared.refuseRecoveryClaim = true;
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const refused = await tabA.recoverCrashedImports();
    expect("refused recovery claim unchecked",
      refused.checked, false);
    expect("refused recovery claim restores nothing",
      refused.recovered, 0);
    expect("refused claim data untouched",
      bothKeys(shared)(), "half imported|half seeds");
    const win = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    expect("refused claim window still unended",
      win.endedAt, null);
    shared.refuseRecoveryClaim = false;
    const retried = await tabA.recoverCrashedImports();
    expect("recovery runs once claim stands",
      retried.checked, true);
    expect("recovery after refused claim restored",
      bothKeys(shared)(), "old words|old seeds");
  }

  /* The importer resumes during the snapshot
     read, heartbeat fresh again: recheck
     leaves the live import alone instead of
     restoring over it. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    shared.getDelayByTab = { tabA: 350 };
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const recovering = tabA.recoverCrashedImports();
    await sleep(150);
    const wk = "radar-import-window:tabC";
    const win = JSON.parse(shared.ls[wk]);
    win.heartbeatAt = Date.now();
    shared.ls[wk] = JSON.stringify(win);
    const result = await recovering;
    expect("resumed importer recovery checked",
      result.checked, true);
    expect("resumed importer not recovered over",
      result.recovered, 0);
    expect("resumed importer data stands",
      bothKeys(shared)(), "half imported|half seeds");
    expect("resumed importer window unended",
      JSON.parse(shared.ls[wk]).endedAt, null);
  }

  /* The import completes during the snapshot
     read: recheck judges the current record,
     so completion cleanup runs and the
     imported state is never restored over. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    shared.getDelayByTab = { tabA: 350 };
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const recovering = tabA.recoverCrashedImports();
    await sleep(150);
    const wk = "radar-import-window:tabC";
    const win = JSON.parse(shared.ls[wk]);
    win.completedAt = Date.now();
    win.heartbeatAt = Date.now();
    shared.ls[wk] = JSON.stringify(win);
    shared.ls[KEY] = "imported words";
    shared.ls["radar.seeds"] = "imported seeds";
    const result = await recovering;
    expect("completed during read checked",
      result.checked, true);
    expect("completed during read cleaned not restored",
      result.cleared, 1);
    expect("completed during read recovered none",
      result.recovered, 0);
    expect("completed during read imported stands",
      bothKeys(shared)(),
      "imported words|imported seeds");
    const ended = JSON.parse(shared.ls[wk]);
    expect("completed during read window cleaned",
      !!(ended.endedAt && ended.cleanedUpAt), true);
    expect("completed during read orphan cleared",
      Object.keys(shared.rows).some(k =>
        k.indexOf("__radar_import_snapshot__:") === 0),
      false);
  }

  /* Fence pre-v406 recovery v407: an active
     tab running an older build takes no
     recovery claim, so it could restore the
     snapshot unclaimed beside this pass and
     replay it over a later save. Recovery
     must stand down unchecked until that tab
     reloads or closes, then run whole. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    shared.ls["radar-build-tab:tabOld"] =
      JSON.stringify({ build: 405,
        at: Date.now() });
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    expect("older active tab detected",
      tabA.olderActiveTabBuilds().length, 1);
    const blocked = await tabA.recoverCrashedImports();
    expect("older tab recovery unchecked",
      blocked.checked, false);
    expect("older tab block named",
      blocked.olderTabBlocked, true);
    expect("older tab recovery restores nothing",
      blocked.recovered, 0);
    expect("older tab blocked data untouched",
      bothKeys(shared)(), "half imported|half seeds");
    expect("older tab blocked window unended",
      JSON.parse(shared.ls[
        "radar-import-window:tabC"]).endedAt, null);
    expect("older tab blocked snapshot stands",
      Object.keys(shared.rows).some(k =>
        k.indexOf(
          "__radar_import_snapshot__:") === 0),
      true);
    /* The older tab reloads onto this build:
       its presence record now names v412 and
       recovery proceeds. */
    shared.ls["radar-build-tab:tabOld"] =
      JSON.stringify({ build: 412,
        at: Date.now() });
    const retried = await tabA.recoverCrashedImports();
    expect("recovery after older reload checked",
      retried.checked, true);
    expect("recovery after older reload restored",
      retried.recovered, 1);
    expect("recovery after older reload state",
      bothKeys(shared)(), "old words|old seeds");
  }

  /* An older tab becoming active during the
     snapshot read stands this pass down at
     the recheck, before any restore; once it
     closes, recovery runs and a save after it
     is never replayed over. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    shared.getDelayByTab = { tabA: 350 };
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const recovering = tabA.recoverCrashedImports();
    await sleep(150);
    shared.ls["radar-build-tab:tabOld"] =
      JSON.stringify({ build: 406,
        at: Date.now() });
    const blocked = await recovering;
    expect("older tab mid-read unchecked",
      blocked.checked, false);
    expect("older tab mid-read restores nothing",
      blocked.recovered, 0);
    expect("older tab mid-read data untouched",
      bothKeys(shared)(), "half imported|half seeds");
    expect("older tab mid-read window unended",
      JSON.parse(shared.ls[
        "radar-import-window:tabC"]).endedAt, null);
    delete shared.ls["radar-build-tab:tabOld"];
    shared.getDelayByTab = {};
    const retried = await tabA.recoverCrashedImports();
    expect("recovery after older closes checked",
      retried.checked, true);
    expect("recovery after older closes state",
      bothKeys(shared)(), "old words|old seeds");
    expect("save after fenced recovery lands",
      tabA.safeLocalSet(KEY, "after recovery words"),
      true);
    expect("save after fenced recovery stands",
      shared.ls[KEY], "after recovery words");
  }

  /* No closed-tab override v409: silence
     past ninety seconds is not shutdown, and
     neither is a v408 attestation record for
     the exact stale presence. Recovery stays
     paused. The separate paused-recovery
     copy preserves current data, pending
     words, recovery rows, and the pre-import
     snapshot without mutating or unpausing
     anything. Only actual presence removal
     lets recovery run. A same-build tab
     never blocks. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    shared.ls["radar-build-tab:tabOld"] =
      JSON.stringify({ build: 405,
        at: Date.now() - 91000 });
    shared.ls["radar-build-tab:tabSame"] =
      JSON.stringify({ build: 412,
        at: Date.now() });
    const staleAt = JSON.parse(
      shared.ls["radar-build-tab:tabOld"]).at;
    shared.ls[
      "radar-build-shutdown-attested:tabOld"] =
      JSON.stringify({ build: 405,
        tab: "tabOld", presenceAt: staleAt,
        attestedAt: Date.now(), by: "tabA" });
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    tabA.pendingFailedWrites[KEY] =
      "pending paused words";
    const unproven = tabA.olderActiveTabBuilds();
    expect("stale older presence unproven",
      unproven.length, 1);
    expect("stale older presence marked stale",
      unproven[0].stale, true);
    const blocked = await tabA.recoverCrashedImports();
    expect("stale older presence unchecked",
      blocked.checked, false);
    expect("stale older block named",
      blocked.olderTabBlocked, true);
    expect("stale older restores nothing",
      blocked.recovered, 0);
    expect("stale older data untouched",
      bothKeys(shared)(), "half imported|half seeds");
    expect("stale older window unended",
      JSON.parse(shared.ls[
        "radar-import-window:tabC"]).endedAt, null);
    expect("stale older snapshot stands",
      Object.keys(shared.rows).some(k =>
        k.indexOf(
          "__radar_import_snapshot__:") === 0),
      true);
    expect("shutdown request published",
      !!JSON.parse(shared.ls[
        "radar-recovery-shutdown-request"]).nonce,
      true);
    expect("closed-tab override removed",
      typeof tabA.attestOlderTabClosed,
      "undefined");
    const pausedText =
      await tabA.pausedRecoveryCopyText(unproven);
    const paused = JSON.parse(pausedText);
    expect("paused copy kind labeled",
      paused.kind,
      "radar-for-truth-paused-recovery");
    expect("paused copy state labeled",
      paused.state, "recovery-paused");
    expect("paused copy not normal backup",
      paused.note.includes(
        "not a normal backup"), true);
    expect("paused copy older tab carried",
      paused.olderTabs.length, 1);
    expect("paused copy current data carried",
      paused.currentData[KEY], "half imported");
    expect("paused copy pending words carried",
      paused.pendingFailedWrites[KEY],
      "pending paused words");
    expect("paused copy snapshot readable",
      paused.snapshots[0].snapshotReadable, true);
    expect("paused copy pre-import separate",
      paused.snapshots[0].preImportData[KEY],
      "old words");
    expect("paused copy recovery rows carried",
      paused.recoveryRows.some(r =>
        r.key.indexOf(
          "__radar_import_snapshot__:") === 0),
      true);
    expect("paused copy does not restore",
      bothKeys(shared)(), "half imported|half seeds");
    expect("paused copy does not end window",
      JSON.parse(shared.ls[
        "radar-import-window:tabC"]).endedAt, null);
    expect("paused copy does not remove presence",
      tabA.olderActiveTabBuilds().length, 1);
    const stillBlocked =
      await tabA.recoverCrashedImports();
    expect("legacy attestation still unchecked",
      stillBlocked.checked, false);
    expect("legacy attestation restores nothing",
      stillBlocked.recovered, 0);
    delete shared.ls["radar-build-tab:tabOld"];
    const result = await tabA.recoverCrashedImports();
    expect("removal after paused copy checked",
      result.checked, true);
    expect("removal after paused copy recovered",
      result.recovered, 1);
    expect("removal after paused copy restored",
      bothKeys(shared)(), "old words|old seeds");
  }

  /* Suspended older tab resuming after the
     ninety-second cutoff (Copilot's case):
     its snapshot read was in flight while it
     went silent. Recovery must not proceed
     on stale presence or a legacy v408
     attestation for the exact stale record.
     Resuming and refreshing presence also
     keeps the block; only reload, actual
     close, or stood-down acknowledgement
     lets recovery run — after which a save
     stands with no replay over it. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    shared.ls["radar-build-tab:tabOld"] =
      JSON.stringify({ build: 405,
        at: Date.now() - 91000 });
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const stale = tabA.olderActiveTabBuilds();
    expect("suspended older tab unproven",
      stale.length, 1);
    shared.ls[
      "radar-build-shutdown-attested:tabOld"] =
      JSON.stringify({ build: 405,
        tab: "tabOld", presenceAt: stale[0].at,
        attestedAt: Date.now(), by: "tabA" });
    expect("legacy attestation does not prove",
      tabA.olderActiveTabBuilds().length, 1);
    /* The suspended tab resumes before any
       recovery ran and refreshes presence. */
    shared.ls["radar-build-tab:tabOld"] =
      JSON.stringify({ build: 405,
        at: Date.now() });
    expect("resumed older tab blocks again",
      tabA.olderActiveTabBuilds().length, 1);
    const blocked = await tabA.recoverCrashedImports();
    expect("resumed older recovery unchecked",
      blocked.checked, false);
    expect("resumed older restores nothing",
      blocked.recovered, 0);
    expect("resumed older data untouched",
      bothKeys(shared)(), "half imported|half seeds");
    expect("fresh record has no override",
      typeof tabA.attestOlderTabClosed,
      "undefined");
    /* It finally closes: presence record gone
       is shutdown proof, recovery runs, and a
       save after it stands. */
    delete shared.ls["radar-build-tab:tabOld"];
    const result = await tabA.recoverCrashedImports();
    expect("recovery after suspended closes checked",
      result.checked, true);
    expect("recovery after suspended closes state",
      bothKeys(shared)(), "old words|old seeds");
    expect("save after handshake recovery lands",
      tabA.safeLocalSet(KEY, "after handshake words"),
      true);
    expect("save after handshake recovery stands",
      shared.ls[KEY], "after handshake words");
  }

  /* Stood-down acknowledgement proof: a tab
     that heard a newer build's shutdown
     request fences itself, acknowledges, and
     carries stood-down in its presence; that
     proof clears the gate. An acknowledgement
     standing beside a presence record that
     still says active proves nothing. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    const tabOld = makeTabEnv("tabOld", shared, {}, 0);
    expect("older tab acknowledges shutdown",
      tabOld.acknowledgeRecoveryShutdown(
        { build: 413, tab: "tabNew",
          nonce: "tabNew:413:1" }), true);
    const ack = JSON.parse(shared.ls[
      "radar-build-shutdown-ack:tabOld"]);
    expect("acknowledgement stood down",
      ack.state, "stood-down");
    expect("acknowledgement names newer build",
      ack.stoodDownForBuild, 413);
    const presence = JSON.parse(shared.ls[
      "radar-build-tab:tabOld"]);
    expect("presence carries stood-down",
      presence.state, "stood-down");
    /* Judge it as the requesting newer tab
       would: an older build with that ack and
       presence is proven, however stale. */
    shared.ls["radar-build-tab:tabOld"] =
      JSON.stringify({ build: 405,
        at: Date.now() - 91000,
        state: "stood-down",
        stoodDownForBuild: 412 });
    shared.ls["radar-build-shutdown-ack:tabOld"] =
      JSON.stringify({ build: 405, tab: "tabOld",
        state: "stood-down",
        stoodDownForBuild: 412,
        nonce: "tabA:412:1", at: Date.now() });
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    expect("acknowledged older tab proven",
      tabA.olderActiveTabBuilds().length, 0);
    const result = await tabA.recoverCrashedImports();
    expect("recovery past acknowledged tab checked",
      result.checked, true);
    expect("recovery past acknowledged tab state",
      bothKeys(shared)(), "old words|old seeds");
    /* Same ack, presence back to active: the
       tab is acting again, proof is gone. */
    shared.ls["radar-build-tab:tabOld"] =
      JSON.stringify({ build: 405,
        at: Date.now(), state: "active" });
    expect("active presence defeats old ack",
      tabA.olderActiveTabBuilds().length, 1);
  }


  /* Consistent paused copy v410 (Copilot's
     case): a write interleaving between the
     IndexedDB read and the localStorage
     capture must not mix moments. The first
     attempt reads recovery rows, then a save
     plus its recovery row land before the
     local capture; the copy retries whole
     and carries the new current data with
     the new recovery row, pre-import
     snapshot still separate. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    shared.ls["radar-build-tab:tabOld"] =
      JSON.stringify({ build: 405,
        at: Date.now() - 91000 });
    shared.getDelayByTab = { tabA: 60 };
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const copying = tabA.pausedRecoveryCopyText(
      tabA.olderActiveTabBuilds());
    await sleep(20);
    shared.ls[KEY] = "interleaved words";
    shared.rows[KEY] = { key: KEY,
      value: "interleaved recovery",
      stamp: [Date.now(), 1, "tabB"],
      at: Date.now() };
    const paused = JSON.parse(await copying);
    expect("interleaved paused copy kind",
      paused.kind,
      "radar-for-truth-paused-recovery");
    expect("interleaved copy current is new moment",
      paused.currentData[KEY], "interleaved words");
    expect("interleaved copy row is same moment",
      paused.recoveryRows.find(r =>
        r.key === KEY).value,
      "interleaved recovery");
    expect("interleaved copy snapshot separate",
      paused.snapshots[0].preImportData[KEY],
      "old words");
    expect("interleaved copy older tab carried",
      paused.olderTabs.length, 1);
    expect("interleaved copy mutates nothing",
      shared.ls[KEY], "interleaved words");
    expect("interleaved copy window unended",
      JSON.parse(shared.ls[
        "radar-import-window:tabC"]).endedAt, null);
  }

  /* Consistent paused copy v410: state that
     keeps changing through every attempt
     fails closed with no copy, rather than
     a mixed file; once quiet, the copy
     succeeds whole. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    shared.ls["radar-build-tab:tabOld"] =
      JSON.stringify({ build: 405,
        at: Date.now() - 91000 });
    shared.getDelayByTab = { tabA: 30 };
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    let tick = 0;
    const churn = setInterval(() => {
      shared.ls[KEY] = "churn " + (++tick);
    }, 10);
    const refused = await tabA.pausedRecoveryCopyText(
      tabA.olderActiveTabBuilds());
    clearInterval(churn);
    expect("churning paused copy fails closed",
      refused, null);
    shared.getDelayByTab = {};
    const paused = JSON.parse(
      await tabA.pausedRecoveryCopyText(
        tabA.olderActiveTabBuilds()));
    expect("quiet paused copy succeeds",
      paused.kind,
      "radar-for-truth-paused-recovery");
    expect("quiet paused copy current stands",
      paused.currentData[KEY], shared.ls[KEY]);
  }

  /* Consistent paused copy v410, lock road:
     an import holding the recovery lock
     finishes whole before the copy captures,
     so the copy never carries half-imported
     data beside pre-import recovery rows. */
  {
    const shared = freshShared();
    shared.ls["radar.seeds"] = "old seeds";
    const locks = makeLockManager();
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 0);
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    let importDone = false;
    const importing = tabB.serializeBackupImport(
      async () => {
        shared.ls[KEY] = "imported words";
        await sleep(80);
        shared.ls["radar.seeds"] = "imported seeds";
      }).then(() => { importDone = true; });
    for (let i = 0; i < 100 &&
        shared.ls[KEY] !== "imported words"; i++) {
      await sleep(5);
    }
    expect("lock-road import underway",
      shared.ls[KEY], "imported words");
    const paused = JSON.parse(
      await tabA.pausedRecoveryCopyText([]));
    await importing;
    expect("lock-road copy after import whole",
      importDone, true);
    expect("lock-road copy current whole",
      paused.currentData[KEY] + "|" +
        paused.currentData["radar.seeds"],
      "imported words|imported seeds");
  }


  /* Validate paused copy payload v411
     (Copilot's case): a two-key
     change-and-restore during the
     key-by-key currentData capture leaves
     matching before-and-after signatures
     around a mixed payload. The captured
     radar.* values must be compared with
     the signed state itself; mismatch
     retries whole. First attempt: capture
     reads journal as transient, then both
     keys are restored before seeds is read,
     so the payload would be transient
     journal beside original seeds under
     equal signatures. The copy must retry
     and carry the original moment whole. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    shared.ls["radar-build-tab:tabOld"] =
      JSON.stringify({ build: 405,
        at: Date.now() - 91000 });
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    let journalReads = 0;
    let seedsReads = 0;
    let interleaved = false;
    shared.onGetItem = k => {
      if (k === KEY) {
        journalReads++;
        if (journalReads === 2) {
          /* Capture pass, journal read: another
             tab changes both keys. The hook runs
             before the value is returned, so
             capture takes the transient journal. */
          shared.ls[KEY] = "transient words";
          shared.ls["radar.seeds"] =
            "transient seeds";
          interleaved = true;
        }
      } else if (k === "radar.seeds") {
        seedsReads++;
        if (seedsReads === 2) {
          /* Capture pass, seeds read: originals
             restored first, so capture takes the
             original seeds and every surrounding
             signature matches the original. */
          shared.ls[KEY] = "half imported";
          shared.ls["radar.seeds"] = "half seeds";
        }
      }
    };
    const paused = JSON.parse(
      await tabA.pausedRecoveryCopyText(
        tabA.olderActiveTabBuilds()));
    shared.onGetItem = null;
    expect("change-restore interleave ran",
      interleaved, true);
    expect("payload-validated copy kind",
      paused.kind,
      "radar-for-truth-paused-recovery");
    expect("payload-validated copy not mixed",
      paused.currentData[KEY] + "|" +
        paused.currentData["radar.seeds"],
      "half imported|half seeds");
    expect("payload-validated snapshot separate",
      paused.snapshots[0].preImportData[KEY],
      "old words");
    expect("payload-validated older tab carried",
      paused.olderTabs.length, 1);
    expect("payload mismatch retried capture",
      journalReads >= 8 && seedsReads >= 8, true);
    expect("payload-validated storage stands",
      bothKeys(shared)(),
      "half imported|half seeds");
    expect("payload-validated window unended",
      JSON.parse(shared.ls[
        "radar-import-window:tabC"]).endedAt, null);
  }

  /* Malformed import window v412 (Copilot's
     case): a window record that cannot be
     parsed, beside partially replaced import
     data and its pre-import snapshot. Recovery
     stands down unchecked, Export fails closed
     on both snapshot roads, a later import
     never starts, ordinary saves defer, and
     the raw record is preserved byte-for-byte
     through all of it, raw copy road included
     via the paused-recovery copy. */
  {
    const shared = freshShared();
    const snapId = seedCrashedImport(shared, 31000);
    const rawDamaged =
      '{"id":"' + snapId + '","tab":"tabC",' +
      '"startedAt":';
    shared.ls["radar-import-window:tabC"] =
      rawDamaged;
    shared.rows[KEY] = { key: KEY,
      value: "refused words",
      stamp: [Date.now(), 1, "tabB"],
      at: Date.now() };
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    expect("malformed window recovery unchecked",
      await tabA.awaitRecoveryReconciliation(2000),
      false);
    expect("malformed window data untouched",
      bothKeys(shared)(),
      "half imported|half seeds");
    expect("malformed window raw preserved",
      shared.ls["radar-import-window:tabC"],
      rawDamaged);
    expect("malformed window snapshot row kept",
      "__radar_import_snapshot__:" + snapId in
        shared.rows, true);
    expect("malformed window ordinary row kept",
      shared.rows[KEY].value, "refused words");
    const snapLock =
      await tabA.recoverySnapshotForExport(
        bothKeys(shared), 2000);
    expect("malformed window lock export unchecked",
      snapLock.checked, false);
    expect("malformed window lock snapshot discarded",
      snapLock.snapshot, null);
    expect("malformed window lock export named",
      snapLock.malformedImportWindow, true);
    const tabNoLock = makeTabEnv("tabD", shared,
      {}, 0);
    const snapAnnounce =
      await tabNoLock.recoverySnapshotForExport(
        bothKeys(shared), 2000);
    expect("malformed window announce export unchecked",
      snapAnnounce.checked, false);
    expect("malformed window announce export named",
      snapAnnounce.malformedImportWindow, true);
    let importRan = false;
    let importRefused = null;
    await tabA.serializeBackupImport(async () => {
      importRan = true;
      shared.ls[KEY] = "later imported words";
    }).catch(err => { importRefused = err; });
    expect("malformed window later import refused named",
      !!(importRefused &&
        importRefused.malformedImportWindow), true);
    expect("malformed window later import never ran",
      importRan, false);
    expect("malformed window raw kept past import",
      shared.ls["radar-import-window:tabC"],
      rawDamaged);
    expect("malformed window save defers",
      tabA.safeLocalSet(KEY, "new words"), false);
    expect("malformed window save not landed",
      shared.ls[KEY], "half imported");
    expect("malformed window save pending kept",
      tabA.pendingFailedWrites[KEY], "new words");
    await sleep(320);
    expect("malformed window save still waiting",
      shared.ls[KEY], "half imported");
    const paused = JSON.parse(
      await tabA.pausedRecoveryCopyText([]));
    expect("paused copy carries malformed window",
      paused.malformedImportWindows.length, 1);
    expect("paused copy malformed raw exact",
      paused.malformedImportWindows[0].raw,
      rawDamaged);
    expect("paused copy current partial stands",
      paused.currentData[KEY], "half imported");
    expect("paused copy snapshot row preserved",
      paused.recoveryRows.some(r =>
        r.key ===
          "__radar_import_snapshot__:" + snapId),
      true);
    expect("paused copy leaves raw untouched",
      shared.ls["radar-import-window:tabC"],
      rawDamaged);
    /* The record dealt with: the waiting save
       lands, and Export checks whole again. */
    delete shared.ls["radar-import-window:tabC"];
    await sleep(700);
    expect("waiting save lands once record gone",
      shared.ls[KEY], "new words");
    const snapAfter =
      await tabA.recoverySnapshotForExport(
        bothKeys(shared), 2000);
    expect("export checked once record gone",
      snapAfter.checked, true);
    expect("export snapshot once record gone",
      snapAfter.snapshot,
      "new words|half seeds");
  }

  /* Malformed import window v412 controls:
     no damaged record, recovery and Export
     stand; a record removed before the pass
     lets the ordinary row restore; a record
     that parses but does not validate (tab
     mismatch) blocks the same way. */
  {
    const shared = freshShared();
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const snap =
      await tabA.recoverySnapshotForExport(
        () => shared.ls[KEY], 2000);
    expect("no malformed record export checked",
      snap.checked, true);
    expect("no malformed record snapshot stands",
      snap.snapshot, "old words");
  }
  {
    const shared = freshShared();
    shared.ls[KEY] = "half imported";
    shared.ls["radar-import-window:tabC"] =
      "not json at all";
    shared.rows[KEY] = { key: KEY,
      value: "refused words",
      stamp: [Date.now(), 1, "tabB"],
      at: Date.now() };
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    expect("damaged record blocks ordinary restore",
      await tabA.awaitRecoveryReconciliation(2000),
      false);
    expect("ordinary row waits beside damaged record",
      shared.ls[KEY], "half imported");
    delete shared.ls["radar-import-window:tabC"];
    expect("recovery checked once record removed",
      await tabA.awaitRecoveryReconciliation(2000),
      true);
    expect("ordinary row restores once record removed",
      shared.ls[KEY], "refused words");
  }
  {
    const shared = freshShared();
    shared.ls[KEY] = "half imported";
    shared.ls["radar-import-window:tabC"] =
      JSON.stringify({ id: "tabX:1:x",
        tab: "tabX", startedAt: Date.now(),
        phase: "running", endedAt: null });
    const tabA = makeTabEnv("tabA", shared, {}, 0);
    const snap =
      await tabA.recoverySnapshotForExport(
        () => shared.ls[KEY], 2000);
    expect("invalid window record export unchecked",
      snap.checked, false);
    expect("invalid window record export named",
      snap.malformedImportWindow, true);
    expect("invalid window record raw preserved",
      JSON.parse(shared.ls[
        "radar-import-window:tabC"]).tab, "tabX");
  }


  /* Impossible lifecycle state v413 (Copilot's
     case): an endedAt window with
     snapshotPersisted true and no completion
     or recovery marker, beside partially
     replaced data and its snapshot. Field
     types all validate, but the combination
     cannot prove the import finished, so it
     is malformed: recovery unchecked, Export
     fails closed both roads, a later import
     never starts, saves defer, and the raw
     record is preserved byte-for-byte, paused
     copy included. */
  {
    const shared = freshShared();
    const snapId = seedCrashedImport(shared, 31000);
    const win = JSON.parse(
      shared.ls["radar-import-window:tabC"]);
    win.endedAt = Date.now();
    const rawContradictory = JSON.stringify(win);
    shared.ls["radar-import-window:tabC"] =
      rawContradictory;
    shared.rows[KEY] = { key: KEY,
      value: "refused words",
      stamp: [Date.now(), 1, "tabB"],
      at: Date.now() };
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    expect("ended uncompleted recovery unchecked",
      await tabA.awaitRecoveryReconciliation(2000),
      false);
    expect("ended uncompleted data untouched",
      bothKeys(shared)(),
      "half imported|half seeds");
    expect("ended uncompleted raw preserved",
      shared.ls["radar-import-window:tabC"],
      rawContradictory);
    expect("ended uncompleted snapshot row kept",
      "__radar_import_snapshot__:" + snapId in
        shared.rows, true);
    expect("ended uncompleted ordinary row kept",
      shared.rows[KEY].value, "refused words");
    const snapLock =
      await tabA.recoverySnapshotForExport(
        bothKeys(shared), 2000);
    expect("ended uncompleted lock export unchecked",
      snapLock.checked, false);
    expect("ended uncompleted lock snapshot discarded",
      snapLock.snapshot, null);
    expect("ended uncompleted lock export named",
      snapLock.malformedImportWindow, true);
    const tabNoLock = makeTabEnv("tabD", shared,
      {}, 0);
    const snapAnnounce =
      await tabNoLock.recoverySnapshotForExport(
        bothKeys(shared), 2000);
    expect("ended uncompleted announce export unchecked",
      snapAnnounce.checked, false);
    expect("ended uncompleted announce export named",
      snapAnnounce.malformedImportWindow, true);
    let importRan = false;
    let importRefused = null;
    await tabA.serializeBackupImport(async () => {
      importRan = true;
      shared.ls[KEY] = "later imported words";
    }).catch(err => { importRefused = err; });
    expect("ended uncompleted later import refused named",
      !!(importRefused &&
        importRefused.malformedImportWindow), true);
    expect("ended uncompleted later import never ran",
      importRan, false);
    expect("ended uncompleted raw kept past import",
      shared.ls["radar-import-window:tabC"],
      rawContradictory);
    expect("ended uncompleted save defers",
      tabA.safeLocalSet(KEY, "new words"), false);
    expect("ended uncompleted save not landed",
      shared.ls[KEY], "half imported");
    expect("ended uncompleted save pending kept",
      tabA.pendingFailedWrites[KEY], "new words");
    await sleep(320);
    expect("ended uncompleted save still waiting",
      shared.ls[KEY], "half imported");
    const paused = JSON.parse(
      await tabA.pausedRecoveryCopyText([]));
    expect("paused copy carries contradictory window",
      paused.malformedImportWindows.length, 1);
    expect("paused copy contradictory raw exact",
      paused.malformedImportWindows[0].raw,
      rawContradictory);
    expect("paused copy contradictory snapshot kept",
      paused.recoveryRows.some(r =>
        r.key ===
          "__radar_import_snapshot__:" + snapId),
      true);
    expect("paused copy leaves contradictory untouched",
      shared.ls["radar-import-window:tabC"],
      rawContradictory);
    delete shared.ls["radar-import-window:tabC"];
    await sleep(700);
    expect("waiting save lands once contradictory gone",
      shared.ls[KEY], "new words");
    const snapAfter =
      await tabA.recoverySnapshotForExport(
        bothKeys(shared), 2000);
    expect("export checked once contradictory gone",
      snapAfter.checked, true);
  }

  /* Impossible lifecycle state v413 controls:
     ended windows the lifecycle actually
     produces stand — completed with a
     persisted snapshot, recovered with a
     persisted snapshot, and ended before any
     snapshot persisted. */
  for (const [label, extra] of [
    ["completed", { completedAt: Date.now(),
      snapshotPersisted: true,
      snapshotDigest: "sha256:" + "0".repeat(64) }],
    ["recovered", { recoveredAt: Date.now(),
      recoveredBy: "tabA",
      snapshotPersisted: true,
      snapshotDigest: "sha256:" + "0".repeat(64) }],
    ["pre-snapshot", { snapshotPersisted: false }],
  ]) {
    const shared = freshShared();
    const at = Date.now() - 1000;
    shared.ls["radar-import-window:tabC"] =
      JSON.stringify(Object.assign({
        id: "tabC:1:" + label, tab: "tabC",
        startedAt: at, heartbeatAt: at,
        phase: "running", snapshotProtocol: 1,
        snapshotPersisted: false,
        completedAt: null, endedAt: Date.now() },
        extra));
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect("ended " + label + " control export checked",
      snap.checked, true);
    expect("ended " + label + " control snapshot stands",
      snap.snapshot, "old words");
  }

  /* Impossible lifecycle state v413: the other
     contradictory combinations fail closed the
     same way, raw record preserved. */
  for (const [label, mutate] of [
    ["claiming persisted", w => {
      w.phase = "claiming";
      w.snapshotPersisted = true; }],
    ["claiming completed", w => {
      w.phase = "claiming";
      w.completedAt = Date.now(); }],
    ["recovered unended", w => {
      w.snapshotPersisted = true;
      w.recoveredAt = Date.now();
      w.recoveredBy = "tabA"; }],
    ["cleaned uncompleted", w => {
      w.snapshotPersisted = true;
      w.endedAt = Date.now();
      w.cleanedUpAt = Date.now();
      w.cleanedUpBy = "tabA"; }],
    ["completed and recovered", w => {
      w.snapshotPersisted = true;
      w.completedAt = Date.now();
      w.recoveredAt = Date.now();
      w.recoveredBy = "tabA";
      w.endedAt = Date.now(); }],
    ["persisted no protocol", w => {
      delete w.snapshotProtocol;
      w.snapshotPersisted = true; }],
  ]) {
    const shared = freshShared();
    const at = Date.now() - 1000;
    const win = { id: "tabC:1:bad", tab: "tabC",
      startedAt: at, heartbeatAt: at,
      phase: "running", snapshotProtocol: 1,
      snapshotPersisted: false,
      completedAt: null, endedAt: null };
    mutate(win);
    const raw = JSON.stringify(win);
    shared.ls["radar-import-window:tabC"] = raw;
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect(label + " export unchecked",
      snap.checked, false);
    expect(label + " export named malformed",
      snap.malformedImportWindow, true);
    expect(label + " raw preserved",
      shared.ls["radar-import-window:tabC"], raw);
  }

  /* Impossible lifecycle state v413 producer
     road: a completion marker write refused
     once must not manufacture the impossible
     state. The ended write carries
     completedAt, the snapshot stays kept
     unmarked-delete, imported state stands,
     and Export checks whole. */
  {
    const shared = freshShared();
    shared.refuseCompletedWindowOnce = true;
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const result = await tabA.serializeBackupImport(
      async () => {
        shared.ls[KEY] = "imported words";
      });
    expect("refused marker named in result",
      result.importCompletionMarkerRefused, true);
    const win = JSON.parse(
      shared.ls["radar-import-window:tabA"]);
    expect("refused marker ended window carries marker",
      !!(win.endedAt &&
        typeof win.completedAt === "number" &&
        win.snapshotPersisted === true), true);
    expect("refused marker snapshot kept",
      Object.keys(shared.rows).some(k =>
        k.indexOf("__radar_import_snapshot__:") === 0),
      true);
    expect("refused marker imported state stands",
      shared.ls[KEY], "imported words");
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect("refused marker export checked",
      snap.checked, true);
    expect("refused marker export snapshot stands",
      snap.snapshot, "imported words");
  }


  /* Marker timestamps v414 (Copilot's case):
     finite is not plausible. Zero, negative,
     before-start, and after-end completion,
     recovery, and cleanup markers are
     malformed and fail closed raw-preserved,
     so completedAt 0 cannot read as proof an
     import finished beside partial data. */
  for (const [label, mutate] of [
    ["completed zero", w => { w.completedAt = 0; }],
    ["completed negative", w => {
      w.completedAt = -1; }],
    ["completed before start", w => {
      w.completedAt = w.startedAt - 1; }],
    ["completed after end", w => {
      w.completedAt = w.endedAt + 1; }],
    ["recovered zero", w => {
      w.completedAt = null;
      w.recoveredAt = 0;
      w.recoveredBy = "tabA"; }],
    ["recovered negative", w => {
      w.completedAt = null;
      w.recoveredAt = -1;
      w.recoveredBy = "tabA"; }],
    ["recovered before start", w => {
      w.completedAt = null;
      w.recoveredAt = w.startedAt - 1;
      w.recoveredBy = "tabA"; }],
    ["recovered after end", w => {
      w.completedAt = null;
      w.recoveredAt = w.endedAt + 1;
      w.recoveredBy = "tabA"; }],
    ["cleaned zero", w => {
      w.cleanedUpAt = 0;
      w.cleanedUpBy = "tabA"; }],
    ["cleaned negative", w => {
      w.cleanedUpAt = -1;
      w.cleanedUpBy = "tabA"; }],
    ["cleaned before completion", w => {
      w.cleanedUpAt = w.completedAt - 1;
      w.cleanedUpBy = "tabA"; }],
    ["cleaned after end", w => {
      w.cleanedUpAt = w.endedAt + 1;
      w.cleanedUpBy = "tabA"; }],
    ["ended before start", w => {
      w.endedAt = w.startedAt - 1;
      w.completedAt = w.startedAt; }],
    ["heartbeat before start", w => {
      w.heartbeatAt = w.startedAt - 1; }],
    ["started zero", w => {
      w.startedAt = 0;
      w.heartbeatAt = 0; }],
  ]) {
    const shared = freshShared();
    shared.ls[KEY] = "half imported";
    const at = Date.now() - 10000;
    const win = { id: "tabC:1:times", tab: "tabC",
      startedAt: at, heartbeatAt: at + 5000,
      phase: "running", snapshotProtocol: 1,
      snapshotPersisted: true,
      completedAt: at + 5000,
      endedAt: at + 9000 };
    mutate(win);
    const raw = JSON.stringify(win);
    shared.ls["radar-import-window:tabC"] = raw;
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect(label + " export unchecked",
      snap.checked, false);
    expect(label + " export named malformed",
      snap.malformedImportWindow, true);
    expect(label + " raw preserved",
      shared.ls["radar-import-window:tabC"], raw);
    expect(label + " partial data untouched",
      shared.ls[KEY], "half imported");
  }

  /* Marker timestamps v414 controls: the
     producer writes recoveredAt and
     cleanedUpAt in the same millisecond as
     endedAt, and completion can share the
     start or end millisecond. Equal boundary
     times stand. */
  for (const [label, extra] of [
    ["completed at start", at => ({
      completedAt: at, endedAt: at })],
    ["completed at end", at => ({
      completedAt: at + 9000,
      endedAt: at + 9000 })],
    ["recovered at end", at => ({
      completedAt: null,
      recoveredAt: at + 9000,
      recoveredBy: "tabA",
      endedAt: at + 9000 })],
    ["cleaned at completion and end", at => ({
      completedAt: at + 9000,
      cleanedUpAt: at + 9000,
      cleanedUpBy: "tabA",
      endedAt: at + 9000 })],
  ]) {
    const shared = freshShared();
    const at = Date.now() - 10000;
    shared.ls["radar-import-window:tabC"] =
      JSON.stringify(Object.assign({
        id: "tabC:1:boundary", tab: "tabC",
        startedAt: at, heartbeatAt: at,
        phase: "running", snapshotProtocol: 1,
        snapshotPersisted: true,
        snapshotDigest: "sha256:" + "0".repeat(64),
        completedAt: at + 5000,
        endedAt: at + 9000 }, extra(at)));
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect(label + " control export checked",
      snap.checked, true);
    expect(label + " control snapshot stands",
      snap.snapshot, "old words");
  }


  /* Duplicate import-window IDs v415
     (Copilot's case): two otherwise-valid
     running windows in different tabs carry
     the same ID, and recovery finds the
     pre-import snapshot by ID alone. Neither
     may claim that row. Both raw records are
     malformed and preserved, recovery stands
     down unchecked over partial data, Export
     fails closed on both roads, a later
     import never starts, and an ordinary save
     defers. */
  {
    const shared = freshShared();
    const snapId = seedCrashedImport(shared, 31000);
    const rawC =
      shared.ls["radar-import-window:tabC"];
    const at = Date.now() - 31000;
    const rawD = JSON.stringify({ id: snapId,
      tab: "tabD", startedAt: at,
      heartbeatAt: at, phase: "running",
      snapshotProtocol: 1,
      snapshotPersisted: true, endedAt: null });
    shared.ls["radar-import-window:tabD"] = rawD;
    shared.rows[KEY] = { key: KEY,
      value: "refused words",
      stamp: [Date.now(), 1, "tabB"],
      at: Date.now() };
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    expect("duplicate window IDs recovery unchecked",
      await tabA.awaitRecoveryReconciliation(2000),
      false);
    expect("duplicate window IDs data untouched",
      bothKeys(shared)(),
      "half imported|half seeds");
    expect("duplicate window ID first raw preserved",
      shared.ls["radar-import-window:tabC"], rawC);
    expect("duplicate window ID second raw preserved",
      shared.ls["radar-import-window:tabD"], rawD);
    expect("duplicate window IDs snapshot row kept",
      "__radar_import_snapshot__:" + snapId in
        shared.rows, true);
    expect("duplicate window IDs ordinary row kept",
      shared.rows[KEY].value, "refused words");
    const snapLock =
      await tabA.recoverySnapshotForExport(
        bothKeys(shared), 2000);
    expect("duplicate window IDs lock export unchecked",
      snapLock.checked, false);
    expect("duplicate window IDs lock export named",
      snapLock.malformedImportWindow, true);
    const tabNoLock = makeTabEnv("tabE", shared,
      {}, 0);
    const snapAnnounce =
      await tabNoLock.recoverySnapshotForExport(
        bothKeys(shared), 2000);
    expect("duplicate window IDs announce export unchecked",
      snapAnnounce.checked, false);
    expect("duplicate window IDs announce export named",
      snapAnnounce.malformedImportWindow, true);
    let importRan = false;
    let importRefused = null;
    await tabA.serializeBackupImport(async () => {
      importRan = true;
      shared.ls[KEY] = "later imported words";
    }).catch(err => { importRefused = err; });
    expect("duplicate window IDs later import refused",
      !!(importRefused &&
        importRefused.malformedImportWindow), true);
    expect("duplicate window IDs later import never ran",
      importRan, false);
    expect("duplicate window IDs save defers",
      tabA.safeLocalSet(KEY, "new words"), false);
    expect("duplicate window IDs save not landed",
      shared.ls[KEY], "half imported");
    expect("duplicate window IDs save pending kept",
      tabA.pendingFailedWrites[KEY], "new words");
    const paused = JSON.parse(
      await tabA.pausedRecoveryCopyText([]));
    expect("paused copy carries both duplicate windows",
      paused.malformedImportWindows.length, 2);
    expect("paused copy duplicate raws exact",
      paused.malformedImportWindows
        .map(m => m.raw).sort().join("\n"),
      [rawC, rawD].sort().join("\n"));
    expect("paused copy duplicates named duplicate",
      paused.malformedImportWindows.every(m =>
        m.duplicateImportWindowId === true &&
        m.id === snapId), true);
    expect("paused copy duplicate snapshot row preserved",
      paused.recoveryRows.some(r =>
        r.key ===
          "__radar_import_snapshot__:" + snapId),
      true);
    expect("paused copy duplicates leave raws untouched",
      shared.ls["radar-import-window:tabC"] +
        "|" + shared.ls["radar-import-window:tabD"],
      rawC + "|" + rawD);
  }

  /* Duplicate import-window IDs v415: the
     full set decides. A duplicate ID on a
     record malformed for another reason still
     poisons the otherwise-valid record, and
     two ended completed records sharing an ID
     are malformed too — no lifecycle state
     makes the shared snapshot row safe. */
  for (const [label, second] of [
    ["duplicate with malformed twin", at => ({
      id: "shared:1:id", tab: "tabD",
      startedAt: at, heartbeatAt: at,
      phase: "running", snapshotProtocol: 1,
      snapshotPersisted: true,
      completedAt: 0, endedAt: at + 1000 })],
    ["duplicate ended completed", at => ({
      id: "shared:1:id", tab: "tabD",
      startedAt: at, heartbeatAt: at + 500,
      phase: "running", snapshotProtocol: 1,
      snapshotPersisted: true,
      completedAt: at + 500,
      endedAt: at + 1000 })],
  ]) {
    const shared = freshShared();
    shared.ls[KEY] = "half imported";
    const at = Date.now() - 10000;
    const first = label === "duplicate ended completed"
      ? { id: "shared:1:id", tab: "tabC",
          startedAt: at, heartbeatAt: at + 500,
          phase: "running", snapshotProtocol: 1,
          snapshotPersisted: true,
          completedAt: at + 500,
          endedAt: at + 1000 }
      : { id: "shared:1:id", tab: "tabC",
          startedAt: at, heartbeatAt: at,
          phase: "running", snapshotProtocol: 1,
          snapshotPersisted: true,
          endedAt: null };
    const rawC = JSON.stringify(first);
    const rawD = JSON.stringify(second(at));
    shared.ls["radar-import-window:tabC"] = rawC;
    shared.ls["radar-import-window:tabD"] = rawD;
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect(label + " export unchecked",
      snap.checked, false);
    expect(label + " export named malformed",
      snap.malformedImportWindow, true);
    expect(label + " raws preserved",
      shared.ls["radar-import-window:tabC"] +
        "|" + shared.ls["radar-import-window:tabD"],
      rawC + "|" + rawD);
    expect(label + " partial data untouched",
      shared.ls[KEY], "half imported");
  }

  /* Duplicate import-window IDs v415 control:
     the same crashed import with a unique ID
     still recovers whole and Export stands. */
  {
    const shared = freshShared();
    seedCrashedImport(shared, 31000);
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    expect("unique window ID recovery checked",
      await tabA.awaitRecoveryReconciliation(2000),
      true);
    expect("unique window ID snapshot restored",
      bothKeys(shared)(), "old words|old seeds");
    const snap = await tabA.recoverySnapshotForExport(
      bothKeys(shared), 2000);
    expect("unique window ID export checked",
      snap.checked, true);
    expect("unique window ID export snapshot stands",
      snap.snapshot, "old words|old seeds");
  }

  /* Duplicate import-window IDs v415 active
     road: a duplicate claiming this import's
     ID appears while it runs. Further import
     writes fence, the ambiguous snapshot row
     is not deleted, and neither raw record is
     overwritten to end the window. */
  {
    const shared = freshShared();
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    let writeDuringCollision = null;
    let rawA = null;
    let rawD = null;
    const result = await tabA.serializeBackupImport(
      async context => {
        const at = Date.now() - 1000;
        rawA =
          shared.ls["radar-import-window:tabA"];
        rawD = JSON.stringify({
          id: context.windowId, tab: "tabD",
          startedAt: at, heartbeatAt: at,
          phase: "running", snapshotProtocol: 1,
          snapshotPersisted: true,
          endedAt: null });
        shared.ls["radar-import-window:tabD"] =
          rawD;
        writeDuringCollision =
          tabA.safeLocalSet(KEY,
            "collision imported words", true);
      });
    expect("active duplicate fences import write",
      writeDuringCollision, false);
    expect("active duplicate write not landed",
      shared.ls[KEY], "old words");
    expect("active duplicate marker refused named",
      result.importCompletionMarkerRefused, true);
    expect("active duplicate snapshot row kept",
      Object.keys(shared.rows).some(k =>
        k.indexOf("__radar_import_snapshot__:") === 0),
      true);
    expect("active duplicate own raw preserved",
      shared.ls["radar-import-window:tabA"], rawA);
    expect("active duplicate other raw preserved",
      shared.ls["radar-import-window:tabD"], rawD);
    const snap = await tabA.recoverySnapshotForExport(
      () => shared.ls[KEY], 2000);
    expect("active duplicate export unchecked",
      snap.checked, false);
    expect("active duplicate export named malformed",
      snap.malformedImportWindow, true);
  }

  /* Snapshot identity v416: a snapshot row
     whose ID matches but whose tab, start
     time, or stored-row identity metadata
     does not name this exact window is some
     other import's snapshot. Recovery fails
     closed, partial data stands untouched,
     and the row is neither restored nor
     deleted. */
  {
    const mismatches = [
      ["payload tab", (row, at, id) => {
        const v = JSON.parse(row.value);
        v.tab = "tabOther";
        row.value = JSON.stringify(v); }],
      ["payload startedAt", (row, at, id) => {
        const v = JSON.parse(row.value);
        v.startedAt = at - 1;
        row.value = JSON.stringify(v); }],
      ["row windowId", (row, at, id) => {
        row.windowId = id + ":other"; }],
      ["row importSnapshot", (row, at, id) => {
        delete row.importSnapshot; }],
      ["row at", (row, at, id) => {
        row.at = at - 1; }],
      ["row stamp tab", (row, at, id) => {
        row.stamp = [at, 0, "tabOther"]; }],
      ["row stamp time", (row, at, id) => {
        row.stamp = [at - 1, 0, "tabC"]; }],
      ["row stamp counter", (row, at, id) => {
        row.stamp = [at, 1, "tabC"]; }]
    ];
    for (const [name, mutate] of mismatches) {
      const shared = freshShared();
      const at = Date.now() - 60000;
      const id = "tabC:1:identity";
      const data = { [KEY]: "old words",
        "radar.seeds": "old seeds" };
      const digest = snapshotDigestFor(id, "tabC",
        at, data);
      const rawWindow = JSON.stringify({
        id, tab: "tabC", startedAt: at,
        heartbeatAt: at, phase: "running",
        snapshotProtocol: 1,
        snapshotPersisted: true,
        snapshotDigest: digest, endedAt: null });
      shared.ls["radar-import-window:tabC"] =
        rawWindow;
      const row = {
        key: "__radar_import_snapshot__:" + id,
        value: JSON.stringify({
          kind:
            "radar-for-truth-import-snapshot",
          version: 2, windowId: id,
          tab: "tabC", startedAt: at,
          snapshotDigest: digest, data }),
        stamp: [at, 0, "tabC"], at,
        importSnapshot: true, windowId: id,
        snapshotDigest: digest };
      mutate(row, at, id);
      shared.rows[row.key] = row;
      const rawRow = JSON.stringify(row);
      shared.ls[KEY] = "half imported";
      shared.ls["radar.seeds"] = "half seeds";
      const locks = makeLockManager();
      const tabA = makeTabEnv("tabA", shared,
        { locks }, 0);
      expect("snapshot identity " + name +
        " recovery unchecked",
        await tabA.awaitRecoveryReconciliation(
          2000), false);
      expect("snapshot identity " + name +
        " partial data not restored over",
        bothKeys(shared)(),
        "half imported|half seeds");
      expect("snapshot identity " + name +
        " row preserved undeleted",
        JSON.stringify(shared.rows[row.key]),
        rawRow);
      expect("snapshot identity " + name +
        " window still blocking",
        shared.ls["radar-import-window:tabC"],
        rawWindow);
      const snap =
        await tabA.recoverySnapshotForExport(
          bothKeys(shared), 2000);
      expect("snapshot identity " + name +
        " export unchecked", snap.checked,
        false);
      expect("snapshot identity " + name +
        " row still preserved after export",
        JSON.stringify(shared.rows[row.key]),
        rawRow);
    }
    /* Control: full identity matching restores
       and clears exactly as before. */
    const shared = freshShared();
    const at = Date.now() - 60000;
    const id = "tabC:1:identity-ok";
    const digest = snapshotDigestFor(id, "tabC",
      at, { [KEY]: "old words",
        "radar.seeds": "old seeds" });
    shared.ls["radar-import-window:tabC"] =
      JSON.stringify({ id, tab: "tabC",
        startedAt: at, heartbeatAt: at,
        phase: "running", snapshotProtocol: 1,
        snapshotPersisted: true,
        snapshotDigest: digest,
        endedAt: null });
    shared.rows["__radar_import_snapshot__:" +
      id] = {
      key: "__radar_import_snapshot__:" + id,
      value: JSON.stringify({
        kind: "radar-for-truth-import-snapshot",
        version: 2, windowId: id, tab: "tabC",
        startedAt: at, snapshotDigest: digest,
        data: { [KEY]: "old words",
          "radar.seeds": "old seeds" } }),
      stamp: [at, 0, "tabC"], at,
      importSnapshot: true, windowId: id,
      snapshotDigest: digest };
    shared.ls[KEY] = "half imported";
    shared.ls["radar.seeds"] = "half seeds";
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    expect("snapshot identity matching checked",
      await tabA.awaitRecoveryReconciliation(
        2000), true);
    expect("snapshot identity matching restored",
      bothKeys(shared)(), "old words|old seeds");
    expect("snapshot identity matching row cleared",
      "__radar_import_snapshot__:" + id in
        shared.rows, false);
  }


  /* Snapshot content integrity v417: identity
     and shape are not content proof. A missing
     key, changed value, extra key, or digest
     carried differently by window, payload,
     and row fails closed beside partial data:
     recovery unchecked, current data stands,
     snapshot and window preserved undeleted,
     Export unchecked. */
  {
    const alterations = [
      ["missing key", (row, win) => {
        const v = JSON.parse(row.value);
        delete v.data["radar.seeds"];
        row.value = JSON.stringify(v); }],
      ["changed value", (row, win) => {
        const v = JSON.parse(row.value);
        v.data[KEY] = "altered old words";
        row.value = JSON.stringify(v); }],
      ["extra key", (row, win) => {
        const v = JSON.parse(row.value);
        v.data["radar.extra"] = "extra words";
        row.value = JSON.stringify(v); }],
      ["payload digest", (row, win) => {
        const v = JSON.parse(row.value);
        v.snapshotDigest =
          "sha256:" + "0".repeat(64);
        row.value = JSON.stringify(v); }],
      ["row digest", (row, win) => {
        row.snapshotDigest =
          "sha256:" + "0".repeat(64); }],
      ["window digest", (row, win) => {
        win.snapshotDigest =
          "sha256:" + "0".repeat(64); }],
      ["window digest missing", (row, win) => {
        delete win.snapshotDigest; }]
    ];
    for (const [name, mutate] of alterations) {
      const shared = freshShared();
      const id = seedCrashedImport(shared, 31000);
      const row = shared.rows[
        "__radar_import_snapshot__:" + id];
      const win = JSON.parse(
        shared.ls["radar-import-window:tabC"]);
      mutate(row, win);
      shared.ls["radar-import-window:tabC"] =
        JSON.stringify(win);
      const rawRow = JSON.stringify(row);
      const rawWindow =
        shared.ls["radar-import-window:tabC"];
      const locks = makeLockManager();
      const tabA = makeTabEnv("tabA", shared,
        { locks }, 0);
      expect("snapshot content " + name +
        " recovery unchecked",
        await tabA.awaitRecoveryReconciliation(
          2000), false);
      expect("snapshot content " + name +
        " partial data preserved",
        bothKeys(shared)(),
        "half imported|half seeds");
      expect("snapshot content " + name +
        " row preserved undeleted",
        JSON.stringify(shared.rows[row.key]),
        rawRow);
      expect("snapshot content " + name +
        " window still blocking",
        shared.ls["radar-import-window:tabC"],
        rawWindow);
      const snap =
        await tabA.recoverySnapshotForExport(
          bothKeys(shared), 2000);
      expect("snapshot content " + name +
        " export unchecked", snap.checked,
        false);
      expect("snapshot content " + name +
        " row preserved after export",
        JSON.stringify(shared.rows[row.key]),
        rawRow);
    }
    /* Producer control: a real import binds the
       digest to its ended window, and the exact
       snapshot restores in the crash cases
       above. */
    const shared = freshShared();
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    await tabA.serializeBackupImport(async () => {
      shared.ls[KEY] = "imported words";
    });
    const win = JSON.parse(
      shared.ls["radar-import-window:tabA"]);
    expect("snapshot content producer digest bound",
      /^sha256:[0-9a-f]{64}$/.test(
        win.snapshotDigest || ""), true);
    expect("snapshot content producer digest exact",
      win.snapshotDigest,
      snapshotDigestFor(win.id, win.tab,
        win.startedAt,
        { [KEY]: "old words" }));
  }


  /* Consistent snapshot capture v418
     (Copilot's case): the digest binds
     whatever capture saw, so capture must
     prove one consistent state before
     hashing. A two-key change-and-restore
     during the capture pass leaves a mixed
     payload under matching surrounding
     sets; the payload comparison must catch
     it and retry whole, so the persisted
     snapshot and its digest carry the
     original moment. A state that never
     stands still stops the import before
     hashing or touching data. */
  {
    const shared = freshShared();
    shared.ls["radar.seeds"] = "old seeds";
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    let journalReads = 0;
    let seedsReads = 0;
    let interleaved = false;
    const capturePhase = () => {
      try {
        const win = JSON.parse(shared.ls[
          "radar-import-window:tabA"] || "null");
        return win && win.phase === "running" &&
          !win.snapshotDigest && !win.endedAt;
      } catch (e) { return false; }
    };
    shared.onGetItem = k => {
      if (!capturePhase()) return;
      if (k === KEY) {
        journalReads++;
        if (journalReads === 2) {
          /* Capture pass (the middle of the
             before/capture/after reads):
             another tab changes both keys, so
             capture takes the transient
             journal. */
          shared.ls[KEY] = "transient words";
          shared.ls["radar.seeds"] =
            "transient seeds";
          interleaved = true;
        }
      } else if (k === "radar.seeds") {
        seedsReads++;
        if (seedsReads === 2) {
          /* Originals restored before capture
             reads seeds, so the payload would
             be transient journal beside
             original seeds under matching
             before-and-after sets. */
          shared.ls[KEY] = "old words";
          shared.ls["radar.seeds"] = "old seeds";
        }
      }
    };
    let snapshotRow = null;
    await tabA.serializeBackupImport(async () => {
      const rows = Object.values(shared.rows)
        .filter(r => r && r.importSnapshot);
      snapshotRow = rows[0] || null;
      shared.ls[KEY] = "imported words";
      shared.ls["radar.seeds"] =
        "imported seeds";
    });
    shared.onGetItem = null;
    expect("capture interleave ran",
      interleaved, true);
    expect("capture retried after interleave",
      journalReads >= 5 && seedsReads >= 5,
      true);
    const payload = snapshotRow
      ? JSON.parse(snapshotRow.value) : {};
    expect("capture snapshot not mixed",
      (payload.data || {})[KEY] + "|" +
        (payload.data || {})["radar.seeds"],
      "old words|old seeds");
    const win = JSON.parse(
      shared.ls["radar-import-window:tabA"]);
    expect("capture digest binds original moment",
      win.snapshotDigest,
      snapshotDigestFor(win.id, win.tab,
        win.startedAt,
        { [KEY]: "old words",
          "radar.seeds": "old seeds" }));
    expect("capture import landed whole",
      bothKeys(shared)(),
      "imported words|imported seeds");
  }
  {
    /* Churning state: every journal read
       changes the value, so no attempt can
       prove one consistent state. The import
       stops named, before hashing,
       persisting, or running. */
    const shared = freshShared();
    shared.ls["radar.seeds"] = "old seeds";
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    let churn = 0;
    shared.onGetItem = k => {
      if (k === KEY) {
        churn++;
        shared.ls[KEY] = "churn " + churn;
      }
    };
    let importRan = false;
    let refused = null;
    await tabA.serializeBackupImport(async () => {
      importRan = true;
    }).catch(err => { refused = err; });
    shared.onGetItem = null;
    expect("churning capture import refused named",
      !!(refused &&
        refused.importSnapshotCaptureChanged),
      true);
    expect("churning capture import never ran",
      importRan, false);
    expect("churning capture no snapshot row",
      Object.values(shared.rows)
        .some(r => r && r.importSnapshot),
      false);
    expect("churning capture seeds untouched",
      shared.ls["radar.seeds"], "old seeds");
    expect("churning capture window ended",
      typeof JSON.parse(shared.ls[
        "radar-import-window:tabA"]).endedAt,
      "number");
  }
  {
    /* Stable capture control: no interleave,
       snapshot carries the exact pre-import
       state and the import lands whole. */
    const shared = freshShared();
    shared.ls["radar.seeds"] = "old seeds";
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    let snapshotRow = null;
    await tabA.serializeBackupImport(async () => {
      snapshotRow = Object.values(shared.rows)
        .filter(r => r && r.importSnapshot)[0] ||
        null;
      shared.ls[KEY] = "imported words";
    });
    const payload = snapshotRow
      ? JSON.parse(snapshotRow.value) : {};
    expect("stable capture snapshot exact",
      (payload.data || {})[KEY] + "|" +
        (payload.data || {})["radar.seeds"],
      "old words|old seeds");
    expect("stable capture import landed",
      shared.ls[KEY], "imported words");
  }


  /* Save/import race recheck v419: a save
     suspended between its import-window check
     and its write, while an import starts and
     ends in another tab, must not report landed
     and then be overwritten by that import. The
     window record appears during the save's
     stamp read, after the check judged no
     import standing. */
  const seedWindowDuringSave = (shared, ended) => {
    let seeded = false;
    shared.onGetItem = k => {
      if (!seeded &&
          k.indexOf("radar-write-stamp:") === 0) {
        seeded = true;
        const now = Date.now();
        shared.ls["radar-import-window:tabB"] =
          JSON.stringify({
            id: "tabB:" + now + ":race",
            tab: "tabB", startedAt: now,
            heartbeatAt: now, phase: "running",
            snapshotProtocol: 1,
            snapshotPersisted: false,
            snapshotDigest: null,
            completedAt: ended ? now : null,
            build: 419,
            endedAt: ended ? now : null });
      }
    };
  };
  {
    /* Import started and ended during the save:
       save converts to deferred, the import's
       overwrite stands briefly, then the save
       replays whole after it. */
    const shared = freshShared();
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    seedWindowDuringSave(shared, true);
    const saved = tabA.safeLocalSet(KEY,
      "B concurrent words");
    shared.onGetItem = null;
    expect("raced save does not report landed",
      saved, false);
    expect("raced save pending words kept",
      tabA.pendingFailedWrites[KEY],
      "B concurrent words");
    shared.ls[KEY] = "imported words";
    await sleep(400);
    expect("raced save replays after import",
      shared.ls[KEY], "B concurrent words");
  }
  {
    /* Import still running at the recheck: the
       save waits, then lands once the window
       ends. */
    const shared = freshShared();
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    /* The importing tab holds the lock while it
       runs, so crash recovery queues behind it
       instead of clearing its window. */
    let releaseImport = null;
    const importHeld = locks.request(
      "radar-recovery-export",
      { mode: "exclusive" },
      () => new Promise(resolve => {
        releaseImport = resolve;
      }));
    await sleep(10);
    seedWindowDuringSave(shared, false);
    const saved = tabA.safeLocalSet(KEY,
      "waiting words");
    shared.onGetItem = null;
    expect("raced save waits for running import",
      saved, false);
    shared.ls[KEY] = "imported words";
    await sleep(400);
    expect("raced save still waiting while running",
      shared.ls[KEY], "imported words");
    const win = JSON.parse(shared.ls[
      "radar-import-window:tabB"]);
    win.completedAt = Date.now();
    win.endedAt = Date.now();
    shared.ls["radar-import-window:tabB"] =
      JSON.stringify(win);
    releaseImport();
    await importHeld;
    await sleep(600);
    expect("raced save lands after window ends",
      shared.ls[KEY], "waiting words");
  }
  {
    /* Removal race: same suspension, import
       restores the key, removal replays after. */
    const shared = freshShared();
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    seedWindowDuringSave(shared, true);
    const removed = tabA.safeLocalRemove(KEY);
    shared.onGetItem = null;
    expect("raced removal does not report landed",
      removed, false);
    shared.ls[KEY] = "imported words";
    await sleep(400);
    expect("raced removal replays after import",
      KEY in shared.ls, false);
  }
  {
    /* Control: an ended window already standing
       before the save was already judged, so
       the save lands immediately. */
    const shared = freshShared();
    const now = Date.now();
    shared.ls["radar-import-window:tabB"] =
      JSON.stringify({
        id: "tabB:" + now + ":done", tab: "tabB",
        startedAt: now, heartbeatAt: now,
        phase: "running", snapshotProtocol: 1,
        snapshotPersisted: false,
        snapshotDigest: null, completedAt: now,
        build: 419, endedAt: now });
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    expect("save beside ended window lands now",
      tabA.safeLocalSet(KEY, "plain words"), true);
    expect("save beside ended window value stands",
      shared.ls[KEY], "plain words");
  }


  /* Deferred replay binding v420: the queued
     op carries its window id and stamp, flush
     applies reload's superseded rule, and a
     quota-refused key stays queued and flagged
     instead of dropping. */
  const seedRunningWindow = (shared, tab, id) => {
    const now = Date.now();
    shared.ls["radar-import-window:" + tab] =
      JSON.stringify({
        id, tab, startedAt: now,
        heartbeatAt: now, phase: "running",
        snapshotProtocol: 1,
        snapshotPersisted: false,
        snapshotDigest: null, completedAt: null,
        build: 420, endedAt: null });
    return now;
  };
  const endWindow = (shared, tab, completed) => {
    const win = JSON.parse(shared.ls[
      "radar-import-window:" + tab]);
    win.completedAt = completed ? Date.now() : null;
    win.endedAt = Date.now();
    shared.ls["radar-import-window:" + tab] =
      JSON.stringify(win);
  };
  {
    /* Second import supersedes: save waits out
       import one, import two starts and ends
       between flush polls and replaces the
       window record. The stale replay must not
       overwrite import two, as on reload. */
    const shared = freshShared();
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 0);
    seedRunningWindow(shared, "tabB", "tabB:imp1");
    expect("deferred save waits out import one",
      tabA.safeLocalSet(KEY, "waiting words"),
      false);
    tabB.safeLocalSet(KEY, "imported one");
    endWindow(shared, "tabB", true);
    await sleep(5);
    seedRunningWindow(shared, "tabB", "tabB:imp2");
    tabB.safeLocalSet(KEY, "imported two");
    endWindow(shared, "tabB", true);
    await sleep(500);
    expect("stale replay does not overwrite import two",
      shared.ls[KEY], "imported two");
    expect("superseded replay pending cleared",
      KEY in tabA.pendingFailedWrites, false);
    expect("superseded replay recovery cleared",
      KEY in shared.rows, false);
  }
  {
    /* Rollback control: the waiting save is
       newer than the pre-import state rollback
       restores, so it still lands after it —
       discarding on rollback would lose words. */
    const shared = freshShared();
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    const tabB = makeTabEnv("tabB", shared,
      { locks }, 0);
    seedRunningWindow(shared, "tabB", "tabB:imp1");
    tabA.safeLocalSet(KEY, "waiting words");
    tabB.safeLocalSet(KEY, "pre-import restored");
    endWindow(shared, "tabB", false);
    await sleep(500);
    expect("deferred save lands after rollback",
      shared.ls[KEY], "waiting words");
  }
  {
    /* Quota partial flush: journal lands, seeds
       is refused. The refused key stays pending
       with its flagged recovery row bound to
       the import it waited out, then retries
       and lands once space stands. */
    const shared = freshShared();
    shared.ls["radar.seeds"] = "imported seeds";
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    seedRunningWindow(shared, "tabB", "tabB:imp1");
    tabA.safeLocalSet(KEY, "waiting words");
    tabA.safeLocalSet("radar.seeds", "waiting seeds");
    endWindow(shared, "tabB", true);
    shared.refuseValueKeys = new Set(["radar.seeds"]);
    await sleep(600);
    expect("partial flush landed key stands",
      shared.ls[KEY], "waiting words");
    expect("partial flush refused key not landed",
      shared.ls["radar.seeds"], "imported seeds");
    expect("partial flush refused key pending kept",
      tabA.pendingFailedWrites["radar.seeds"],
      "waiting seeds");
    expect("partial flush recovery row stays flagged",
      shared.rows["radar.seeds"] &&
        shared.rows["radar.seeds"].deferredImportId,
      "tabB:imp1");
    shared.refuseValueKeys = null;
    await sleep(1200);
    expect("refused key retries and lands",
      shared.ls["radar.seeds"], "waiting seeds");
    expect("retried key recovery cleared",
      "radar.seeds" in shared.rows, false);
  }


  /* Quota supersede warning v421: a newer
     direct save or landed removal drops the
     older queued replay at once, a newer
     refused save's recovery row is never
     deleted by the stale op, and repeated
     quota refusals stand the warning again
     even for a quiet op. */
  {
    /* Newer landed save after a quota-refused
       flush: retry must not overwrite it. */
    const shared = freshShared();
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    seedRunningWindow(shared, "tabB", "tabB:imp1");
    tabA.safeLocalSet(KEY, "waiting words");
    shared.ls[KEY] = "imported words";
    endWindow(shared, "tabB", true);
    shared.refuseValueKeys = new Set([KEY]);
    await sleep(600);
    expect("quota flush refused key pending",
      tabA.pendingFailedWrites[KEY],
      "waiting words");
    shared.refuseValueKeys = null;
    expect("newer direct save lands",
      tabA.safeLocalSet(KEY, "newer words"), true);
    await sleep(1500);
    expect("stale retry does not overwrite newer save",
      shared.ls[KEY], "newer words");
    expect("newer save pending cleared",
      KEY in tabA.pendingFailedWrites, false);
    expect("newer save recovery cleared",
      KEY in shared.rows, false);
  }
  {
    /* Newer refused save: its pending words
       and recovery row stand; the stale op
       neither overwrites nor deletes them. */
    const shared = freshShared();
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    seedRunningWindow(shared, "tabB", "tabB:imp1");
    tabA.safeLocalSet(KEY, "waiting words");
    shared.ls[KEY] = "imported words";
    endWindow(shared, "tabB", true);
    shared.refuseValueKeys = new Set([KEY]);
    await sleep(600);
    expect("newer save also refused by quota",
      tabA.safeLocalSet(KEY, "newer words"), false);
    await sleep(1500);
    expect("newer refused words stay pending",
      tabA.pendingFailedWrites[KEY],
      "newer words");
    expect("newer recovery row not deleted",
      shared.rows[KEY] && shared.rows[KEY].value,
      "newer words");
    expect("imported value still stands",
      shared.ls[KEY], "imported words");
  }
  {
    /* Landed removal supersedes the queued
       replay the same way. */
    const shared = freshShared();
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    seedRunningWindow(shared, "tabB", "tabB:imp1");
    tabA.safeLocalSet(KEY, "waiting words");
    shared.ls[KEY] = "imported words";
    endWindow(shared, "tabB", true);
    shared.refuseValueKeys = new Set([KEY]);
    await sleep(600);
    shared.refuseValueKeys = null;
    expect("newer removal lands",
      tabA.safeLocalRemove(KEY), true);
    await sleep(1500);
    expect("stale retry does not resurrect removed key",
      KEY in shared.ls, false);
    expect("removal recovery cleared",
      KEY in shared.rows, false);
  }
  {
    /* Quiet op refused again and again: after
       three flush attempts the storage warning
       stands again even though an earlier one
       was dismissed, words pending and flagged
       meanwhile, then landing once space does. */
    const shared = freshShared();
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    seedRunningWindow(shared, "tabB", "tabB:imp1");
    tabA.safeLocalSet(KEY, "quiet waiting words",
      true);
    shared.ls[KEY] = "imported words";
    endWindow(shared, "tabB", true);
    shared.refuseValueKeys = new Set([KEY]);
    await sleep(600);
    tabA.setStorageFailureDismissed(true);
    shared.storageNotices = 0;
    await sleep(2600);
    expect("repeated quota refusal warns reader",
      (shared.storageNotices || 0) >= 1, true);
    expect("warned words still pending",
      tabA.pendingFailedWrites[KEY],
      "quiet waiting words");
    expect("warned recovery row stays flagged",
      shared.rows[KEY] &&
        shared.rows[KEY].deferredImportId,
      "tabB:imp1");
    shared.refuseValueKeys = null;
    await sleep(2500);
    expect("warned key lands once space stands",
      shared.ls[KEY], "quiet waiting words");
  }

  /* Control: no import running, save lands now. */
  {
    const shared = freshShared();
    const locks = makeLockManager();
    const tabA = makeTabEnv("tabA", shared,
      { locks }, 0);
    expect("ordinary save lands immediately",
      tabA.safeLocalSet(KEY, "plain words"), true);
    expect("ordinary save value stands",
      shared.ls[KEY], "plain words");
  }
}


/* v424 Gemini chunk-3 cases: Merge keeps
   Guided Trails and drafts from both sides,
   same-millisecond entry ids step apart, and
   curly-apostrophe words highlight. */
{
  const { mergeBackupData, uniqueEntryId,
    highlightMatch } = new Function(
    "const base = t => t.toLowerCase()" +
    ".replace(/['\\u2019]s$/, '')" +
    ".replace(/['\\u2019]$/, '');\n" +
    extract("mergeBackupData") + "\n" +
    extract("uniqueEntryId") + "\n" +
    extract("highlightMatch") +
    "\nreturn { mergeBackupData, uniqueEntryId," +
    " highlightMatch };")();
  const merged = mergeBackupData(
    { guidedTrails: { covenant: { stop: 1,
        visited: [0, 1], finished: false,
        notes: { 0: "local note" } } },
      journalDrafts: { note: "", checkin: "local check" },
      captureDrafts: { "John 3:16": "local words",
        "John 3:16:tags": "[\"Question\"]" },
      familyTrailNameDraft: "" },
    { guidedTrails: { covenant: { stop: 3,
        visited: [2, 3], finished: true,
        notes: { 0: "incoming note", 2: "kept" } },
        mercy: { stop: 0, visited: [0],
          finished: false, notes: {} } },
      journalDrafts: { note: "incoming draft",
        checkin: "incoming check" },
      captureDrafts: { "John 3:16": "incoming words",
        "John 3:16:tags": "[\"Doctrine\"]",
        "Psalm 23:1": "only incoming" },
      familyTrailNameDraft: "Our trail" });
  const cov = merged.guidedTrails.covenant;
  expect("merge guided stop furthest", cov.stop, 3);
  expect("merge guided visited union",
    cov.visited.join(","), "0,1,2,3");
  expect("merge guided finished either side",
    cov.finished, true);
  expect("merge guided notes both kept",
    cov.notes[0], "local note\n\nincoming note");
  expect("merge guided incoming-only trail kept",
    !!merged.guidedTrails.mercy, true);
  expect("merge journal draft incoming survives empty local",
    merged.journalDrafts.note, "incoming draft");
  expect("merge journal checkin both kept",
    merged.journalDrafts.checkin,
    "local check\n\nincoming check");
  expect("merge capture draft both kept",
    merged.captureDrafts["John 3:16"],
    "local words\n\nincoming words");
  expect("merge capture tags union",
    merged.captureDrafts["John 3:16:tags"],
    "[\"Question\",\"Doctrine\"]");
  expect("merge capture incoming-only kept",
    merged.captureDrafts["Psalm 23:1"],
    "only incoming");
  expect("merge family name draft kept",
    merged.familyTrailNameDraft, "Our trail");
  const now = Date.now();
  expect("unique id steps past same-ms twin",
    uniqueEntryId([{ id: now }, { id: now + 1 }]) > now + 1,
    true);
  const marks = [];
  globalThis.document = {
    createTextNode: t => ({ text: t }),
    createElement: () => ({ set textContent(v) {
      marks.push(v); } })
  };
  const parent = { appendChild() {} };
  highlightMatch(parent,
    "the Lord\u2019s mercy endures", "Lord's");
  expect("curly apostrophe word highlights",
    marks[0], "Lord\u2019s");
  delete globalThis.document;
}


/* v425 Gemini chunk-1 cases: trail outline
   and record save once, Listen to portion
   waits for its book, and re-arming the
   sleep timer clears the old stop note. */
{
  let journalSaves = 0;
  let storedJournal = [{ id: 7, text: "before" }];
  const saveTrailToJournal = new Function(
    "journalEntries", "studyStack",
    "trailStepRecord", "uniqueEntryId",
    "todayLabel", "studyOrigin", "diveMode",
    "ensureTodayEntry", "trailJotLine",
    "saveJournal", "foldSet",
    extract("saveTrailToJournal") +
    "\nreturn saveTrailToJournal;")(
    () => JSON.parse(JSON.stringify(storedJournal)),
    [{}, {}],
    (node, i) => ({ label: i ? "kingdom" : "seek" }),
    () => 99, () => "Dec 27, 2026",
    [39, 6, 33], "light",
    entries => entries[0],
    () => "- Study trail outline",
    entries => {
      journalSaves++;
      storedJournal = JSON.parse(
        JSON.stringify(entries));
      return true;
    },
    () => {});
  const trail = saveTrailToJournal("");
  expect("trail saves journal once", journalSaves, 1);
  expect("trail outline and record together",
    storedJournal[0].text.includes("outline") &&
      storedJournal[0].trails[0].id === trail.id,
    true);

  let portionStarted = 0;
  const listen = { token: 0, mode: "idle",
    note: "", portion: null,
    announceChapter: false };
  const listenToPortion = new Function(
    "listenSupported", "planPortion",
    "openPortion", "listen", "BOOKMETA",
    "paintListen", "ensureBook", "startListen",
    "let bookIdx = 1, chapter = 2;\n" +
    extract("listenToPortion") +
    "\nreturn listenToPortion;")(
    true,
    () => ({ start: [1, 2], from: 10, to: 12 }),
    () => {}, listen,
    [{ name: "Genesis" }, { name: "Exodus" }],
    () => {},
    () => new Promise(resolve =>
      setTimeout(resolve, 10)),
    () => { portionStarted++; });
  listenToPortion(365, 4);
  expect("portion listen waits for book",
    portionStarted, 0);
  await new Promise(r => setTimeout(r, 30));
  expect("portion listen starts once loaded",
    portionStarted, 1);
  expect("portion standing after load",
    listen.portion && listen.portion.day, 4);

  const sleepListen = { mode: "idle",
    note: "Sleep timer stopped Listen." };
  let sleepPainted = 0;
  const setListenSleepTimer = new Function(
    "store", "listen", "armListenSleep",
    "paintListenSleep", "paintListen",
    "let listenSleepTimer = 0;\n" +
    extract("setListenSleepTimer") +
    "\nreturn setListenSleepTimer;")(
    { set: () => true }, sleepListen,
    () => {}, () => {},
    () => { sleepPainted++; });
  setListenSleepTimer(15);
  expect("sleep re-arm clears old stop note",
    sleepListen.note, "");
  expect("sleep re-arm paints cleared note",
    sleepPainted, 1);
}


/* v426 Gemini chunk-2 cases: Gesenius
   citations bounded by real verse counts,
   compound morphology tags dig by lexical
   number (defensive; current shards carry
   none), bridge confirmations keyed by
   stable row identity, curly preview
   highlights, and morphology ribbon
   resize cleanup. */
{
  const { geseniusCitationInRange,
    morphDiggableNumber,
    morphTokenMatchesNumbers,
    bridgeStateKey, markFormInPreview } =
    new Function(
      "BOOKMETA", "verseCount", "base",
      extract("parseStrongsNumbers") + "\n" +
      extract("geseniusCitationInRange") + "\n" +
      extract("morphDiggableNumber") + "\n" +
      extract("morphTokenMatchesNumbers") + "\n" +
      extract("bridgeStateKey") + "\n" +
      extract("markFormInPreview") +
      "\nreturn { geseniusCitationInRange," +
      " morphDiggableNumber," +
      " morphTokenMatchesNumbers," +
      " bridgeStateKey, markFormInPreview };")(
      [{ name: "Genesis", chapters: 50 },
       { name: "Exodus", chapters: 40 }],
      (bi, ch) => bi === 1 && ch === 1 ? 22 : 0,
      t => t.toLowerCase()
        .replace(/['\u2019]s$/, "")
        .replace(/['\u2019]$/, ""));
  expect("gesenius citation at chapter end stands",
    geseniusCitationInRange(1, 1, 22), true);
  expect("gesenius citation past chapter end refused",
    geseniusCitationInRange(1, 1, 25), false);
  expect("gesenius citation past book refused",
    geseniusCitationInRange(1, 41, 1), false);
  expect("compound morph tag digs lexical number",
    morphDiggableNumber("H9003/H7225"), "H7225");
  expect("prefix-only morph tag shows parsing",
    morphDiggableNumber("H9003"), "");
  expect("plain morph tag digs itself",
    morphDiggableNumber("H7225"), "H7225");
  expect("compound morph token matches root",
    morphTokenMatchesNumbers("H9003/H7225",
      ["H7225"]), true);
  expect("prefix morph token never matches prefix",
    morphTokenMatchesNumbers("H9003",
      ["H9003"]), false);
  const flashed = {
    dataset: { bridgeKey: "Save to Journal",
      saveRestoreLabel: "Save to Journal" },
    textContent: "Saved \u2713",
    getAttribute: () => "Save this word"
  };
  const fresh = {
    dataset: { bridgeKey: "Save to Journal" },
    textContent: "Save to Journal",
    getAttribute: () => "Save this word"
  };
  const other = {
    dataset: { bridgeKey: "Save to Journal" },
    textContent: "Save to Journal",
    getAttribute: () => "Save another word"
  };
  expect("bridge key survives Saved flash",
    bridgeStateKey(flashed), bridgeStateKey(fresh));
  expect("bridge key separates same-label rows",
    bridgeStateKey(fresh) === bridgeStateKey(other),
    false);
  const marks = [];
  globalThis.document = {
    createTextNode: t => ({ text: t }),
    createElement: () => ({ set textContent(v) {
      marks.push(v); } })
  };
  markFormInPreview({ appendChild() {} },
    "the Lord\u2019s mercy endures", ["Lord's"]);
  expect("curly apostrophe preview highlights",
    marks[0], "Lord\u2019s");
  delete globalThis.document;

  let resizeAdded = 0, resizeRemoved = 0;
  let resizeHandler = null;
  let observed = 0, disconnected = 0;
  class FakeResizeObserver {
    observe() { observed++; }
    disconnect() { disconnected++; }
  }
  const fakeWindow = {
    addEventListener(type, fn) {
      if (type === "resize") {
        resizeAdded++; resizeHandler = fn;
      }
    },
    removeEventListener(type, fn) {
      if (type === "resize" && fn === resizeHandler)
        resizeRemoved++;
    }
  };
  const { wireMorphRibbon, cleanupMorphRibbon,
    cleanupMorphRibbonsIn } = new Function(
    "window", "ResizeObserver",
    "requestAnimationFrame", "reducedMotion",
    "const morphRibbonCleanups = new WeakMap();\n" +
    extract("cleanupMorphRibbon") + "\n" +
    extract("cleanupMorphRibbonsIn") + "\n" +
    extract("wireMorphRibbon") +
    "\nreturn { wireMorphRibbon," +
    " cleanupMorphRibbon," +
    " cleanupMorphRibbonsIn };")(
    fakeWindow, FakeResizeObserver,
    fn => fn(), () => false);
  const fakeEl = () => ({
    children: [{}, {}],
    scrollWidth: 500, clientWidth: 200,
    scrollLeft: 0, isConnected: true,
    disabled: false, textContent: "",
    listeners: {},
    classList: { add() {}, remove() {} },
    setAttribute() {},
    addEventListener(type, fn) {
      this.listeners[type] = fn;
    },
    scrollBy() {}, focus() {},
    scrollIntoView() {}
  });
  const ribbon = fakeEl();
  wireMorphRibbon(ribbon, fakeEl(), fakeEl(),
    fakeEl(), false);
  expect("morph ribbon adds one resize listener",
    resizeAdded, 1);
  expect("morph ribbon observes resize",
    observed, 1);
  ribbon.isConnected = false;
  resizeHandler();
  expect("discarded morph ribbon removes resize listener",
    resizeRemoved, 1);
  expect("discarded morph ribbon disconnects observer",
    disconnected, 1);
  cleanupMorphRibbon(ribbon);
  expect("morph ribbon cleanup is idempotent",
    resizeRemoved, 1);
  const ribbon2 = fakeEl();
  wireMorphRibbon(ribbon2, fakeEl(), fakeEl(),
    fakeEl(), false);
  cleanupMorphRibbonsIn({
    querySelectorAll: () => [ribbon2]
  });
  expect("morph ribbon cleanup by root disconnects",
    disconnected, 2);
}

/* v428 Gemini styles cases: a standing
   Fruit draft auto-expands Guided's quiet
   panel once; a hand collapse is respected
   for that draft; no draft never expands. */
{
  const { panelDraftAutoExpand } = new Function(
    extract("panelDraftAutoExpand") +
    "\nreturn { panelDraftAutoExpand };")();
  const first = panelDraftAutoExpand(
    "sheet:1:entry", true, "");
  expect("fruit draft auto-expands quiet panel",
    first.expand, true);
  expect("fruit draft expansion key remembered",
    first.expandedKey, "sheet:1:entry");
  expect("hand collapse respected for same draft",
    panelDraftAutoExpand(
      "sheet:1:entry", true,
      first.expandedKey).expand, false);
  expect("different draft auto-expands again",
    panelDraftAutoExpand(
      "sheet:2:entry", true,
      first.expandedKey).expand, true);
  expect("no draft never auto-expands",
    panelDraftAutoExpand(
      "sheet:1:entry", false, "").expand, false);
}

console.log(failures
  ? failures + " failure(s)"
  : "all two-tab recovery cases pass");
process.exit(failures ? 1 : 0);
