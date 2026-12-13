#!/usr/bin/env node
const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const { createHash } = require("node:crypto");
const path = require("node:path");

const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);

const skippedPathParts = new Set(["node_modules", "dist", "coverage", "test-results", ".git"]);
const fixturePatterns = [
  /(^|\/)(test|tests|e2e)\//,
  /_test\.go$/,
  /\.test\.(js|jsx|ts|tsx)$/,
  /(^|\/)docs\/api\/rest-api\.md$/,
  /(^|\/)docs\/security\/threat-model\.md$/,
];
// Test sources intentionally contain synthetic credential-shaped strings for
// redaction coverage. Full-history Gitleaks still scans these paths; this fast
// scanner skips them to avoid maintaining a second fixture allowlist.
const allowedEncryptedFixtures = new Map([
  ["backend/internal/db/testdata/aipermission-schema13-sqlcipher-4.4.2.aipdb", "f99ce9213896517a77fd0eabb59a349cc1fc29b758fd0f1984a5140b58fb7233"],
  ["backend/internal/db/testdata/sqlcipher-4.4.2.aipdb", "5970ba8021680c642a0514a7d3675f09f9ffd142861f8b6c97c5e68511cc896d"],
]);
const blockedTrackedNames = [
  /^\.env$/,
  /^\.env\.(?!example$).+/,
  /(^|\/)gateway\.secret$/,
  /(^|\/)known_hosts$/,
  /(^|\/)id_(rsa|ed25519)(\.pub)?$/,
  /\.(aipdb|aipbackup|pem|key|p12|pfx)$/,
];
const secretPatterns = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bghp_[A-Za-z0-9_]{36,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{40,}\b/,
  /\bsk-[A-Za-z0-9]{32,}\b/,
];

function isSkipped(file) {
  const parts = file.split(/[\\/]/);
  if (parts.some((part) => skippedPathParts.has(part))) return true;
  return fixturePatterns.some((pattern) => pattern.test(file));
}

const findings = [];
for (const file of tracked) {
  const normalized = file.split(path.sep).join("/");
  const expectedHash = allowedEncryptedFixtures.get(normalized);
  if (expectedHash) {
    if (createHash("sha256").update(readFileSync(file)).digest("hex") !== expectedHash) {
      findings.push(`${file}: compatibility fixture digest mismatch`);
    }
    allowedEncryptedFixtures.delete(normalized);
    continue;
  }
  if (blockedTrackedNames.some((pattern) => pattern.test(normalized))) {
    findings.push(`${file}: tracked local secret-like file name`);
    continue;
  }
  if (isSkipped(normalized)) continue;
  let content;
  try {
    content = readFileSync(file, "utf8");
  } catch (error) {
    findings.push(`${file}: could not read tracked file (${error instanceof Error ? error.message : String(error)})`);
    continue;
  }
  for (const pattern of secretPatterns) {
    if (pattern.test(content)) {
      findings.push(`${file}: matched ${pattern}`);
      break;
    }
  }
}

for (const file of allowedEncryptedFixtures.keys()) findings.push(`${file}: required compatibility fixture is not tracked`);

if (findings.length > 0) {
  console.error("Secret scan failed:");
  for (const finding of findings) console.error(`- ${finding}`);
  process.exit(1);
}

console.log(`Secret scan passed (${tracked.length} tracked files checked).`);
