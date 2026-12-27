/* Two-tab recovery conflict test (v385, Copilot
   audit, Joshua Dec 26 2026 10:07 PM).
   Extracts compareWriteStamps and recoveryDecision
   from app.js itself, then simulates two tabs
   sharing one localStorage, one write-stamp map,
   and one IndexedDB recovery store. Run:
     node scripts/test-recovery-conflict.mjs
   Exits 1 on any failure. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appJs = readFileSync(join(here, "..", "app.js"), "utf8");

function extract(name) {
  const start = appJs.indexOf("function " + name + "(");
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
const { compareWriteStamps, recoveryDecision } = new Function(
  extract("compareWriteStamps") + "\n" +
  extract("recoveryDecision") +
  "\nreturn { compareWriteStamps, recoveryDecision };")();

let failures = 0;
function expect(label, got, want) {
  const ok = got === want;
  if (!ok) failures++;
  console.log((ok ? "PASS" : "FAIL") + " " + label +
    (ok ? "" : " — got " + JSON.stringify(got) +
      ", want " + JSON.stringify(want)));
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

console.log(failures
  ? failures + " failure(s)"
  : "all two-tab recovery cases pass");
process.exit(failures ? 1 : 0);
