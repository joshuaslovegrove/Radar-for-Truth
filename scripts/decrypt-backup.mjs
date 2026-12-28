#!/usr/bin/env node
/* Standalone Radar for Truth encrypted-backup decryptor.
   Published format v1 (see README "Backup file format"):
   JSON envelope {kind:"radar-for-truth-backup-encrypted",
   version:1, exportedAt, journalEntries, passwordHint? (plain,
   visible to anyone with the file), kdf:{name:"PBKDF2",hash:"SHA-256",
   iterations,salt(base64,16 bytes)}, cipher:{name:"AES-GCM",
   iv(base64,12 bytes), data(base64)}}. Key = PBKDF2-HMAC-SHA256
   (password UTF-8, salt, iterations) -> 32-byte AES-256 key.
   data = AES-256-GCM ciphertext with the 16-byte GCM tag
   appended (WebCrypto layout). Plaintext = UTF-8 JSON of the
   plain backup envelope. No dependencies; Node 18+.
   Usage: RADAR_BACKUP_PASSWORD=... node scripts/decrypt-backup.mjs backup.json [out.json]
   Password may also be passed as --password=... (visible in
   shell history; the environment variable is safer). */
import { readFileSync, writeFileSync } from "node:fs";
import { pbkdf2Sync, createDecipheriv } from "node:crypto";

const args = process.argv.slice(2);
const pwArg = args.find(a => a.startsWith("--password="));
const files = args.filter(a => !a.startsWith("--"));
const password = pwArg ? pwArg.slice(11)
  : process.env.RADAR_BACKUP_PASSWORD;
if (!files[0] || !password) {
  console.error("Usage: RADAR_BACKUP_PASSWORD=... node " +
    "scripts/decrypt-backup.mjs <encrypted-backup.json> [out.json]");
  process.exit(2);
}
const env = JSON.parse(readFileSync(files[0], "utf8"));
if (env.kind !== "radar-for-truth-backup-encrypted" ||
    env.version !== 1 || !env.kdf || !env.cipher) {
  console.error("Not a Radar encrypted backup (format v1).");
  process.exit(1);
}
if (typeof env.passwordHint === "string" && env.passwordHint)
  console.error("Password hint (plain in the file): " +
    env.passwordHint);
const iterations = Number(env.kdf.iterations);
if (!(iterations >= 100000 && iterations <= 2000000)) {
  console.error("Refusing implausible iteration count.");
  process.exit(1);
}
const key = pbkdf2Sync(Buffer.from(password, "utf8"),
  Buffer.from(env.kdf.salt, "base64"), iterations, 32, "sha256");
const data = Buffer.from(env.cipher.data, "base64");
const tag = data.subarray(data.length - 16);
const body = data.subarray(0, data.length - 16);
const decipher = createDecipheriv("aes-256-gcm", key,
  Buffer.from(env.cipher.iv, "base64"));
decipher.setAuthTag(tag);
let plain;
try {
  plain = Buffer.concat([decipher.update(body), decipher.final()]);
} catch (e) {
  console.error("That password did not open this file.");
  process.exit(1);
}
const text = plain.toString("utf8");
JSON.parse(text); // prove it is the plain backup JSON
if (files[1]) {
  writeFileSync(files[1], text);
  console.error("Wrote plain backup JSON to " + files[1] +
    " — it is readable text; store it privately.");
} else {
  process.stdout.write(text + "\n");
}
