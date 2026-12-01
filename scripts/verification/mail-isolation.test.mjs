import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import sourceKind from "../maintenance-source-kind.js";

const sourceRoot = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "frontend",
  "src",
);
const mailRoot = join(sourceRoot, "connectors", "templates", "mail");
const { isTestSource } = sourceKind;
const { frontendArchitecture } = JSON.parse(
  readFileSync(join(sourceRoot, "..", "..", "maintenance-policy.json"), "utf8"),
);
const mailIdentifiers = [
  "imap_",
  "smtp_",
  '"list_folders"',
  '"check_mailbox"',
  '"search_messages"',
  '"get_message"',
  '"list_attachments"',
  '"mark_read"',
  '"mark_unread"',
  '"move_message"',
  '"archive_message"',
  '"send_message"',
  '"reply_message"',
  '"delete_message"',
  "templates/mail/",
];

test("shared frontend runtime contains no Mail-specific connector branches", () => {
  const violations = [];
  for (const path of sourceFiles(sourceRoot)) {
    if (
      path.startsWith(`${mailRoot}/`) ||
      isTestSupport(sourceRoot, path)
    )
      continue;
    const source = readFileSync(path, "utf8");
    const hasKindBranch =
      /(?:connector_kind|connectorKind|kind)\s*={2,3}\s*["']mail["']|["']mail["']\s*={2,3}\s*(?:connector_kind|connectorKind|kind)|(?:connector_kind|connectorKind|kind)\.includes\(["']mail["']\)|case\s+["']mail["']\s*:/.test(
        source,
      );
    const hasSpecificIdentifier = mailIdentifiers.some((identifier) =>
      source.toLowerCase().includes(identifier),
    );
    if (hasKindBranch || hasSpecificIdentifier) {
      violations.push(relative(sourceRoot, path));
    }
  }
  assert.deepEqual(violations, []);
});

test("Mail isolation distinguishes migrated tests from runtime modules", () => {
  for (const extension of frontendArchitecture.sourceExtensions) {
    assert.equal(isTestSupport(sourceRoot, join(sourceRoot, "test", "mail-approval", `fixtures${extension}`)), true);
    assert.equal(isTestSupport(sourceRoot, join(sourceRoot, "components", "test-fixtures", `fixture${extension}`)), false);
    assert.equal(
      isTestSource(
        "markers",
        `shared/profile.component.test${extension}`,
        frontendArchitecture.testModuleMarkers,
      ),
      true,
    );
    assert.equal(
      isTestSource(
        "markers",
        `shared/test-fixtures/profile${extension}`,
        frontendArchitecture.testModuleMarkers,
      ),
      false,
    );
    assert.equal(
      isTestSource(
        "markers",
        `shared/profile.test-helper${extension}`,
        frontendArchitecture.testModuleMarkers,
      ),
      false,
    );
  }
});

function isTestSupport(sourceRoot, path) {
  return sourceKind.isFrontendTestSupport(relative(sourceRoot, path), frontendArchitecture.testModuleMarkers);
}

function sourceFiles(root) {
  const files = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) files.push(...sourceFiles(path));
    else if (frontendArchitecture.sourceExtensions.includes(extname(path)))
      files.push(path);
  }
  return files;
}
