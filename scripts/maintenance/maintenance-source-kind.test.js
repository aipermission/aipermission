const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { dirname, join } = require("node:path");
const test = require("node:test");

const policy = require("../../maintenance-policy.json");
const { isFrontendTestSupport, isTestSource } = require("../maintenance-source-kind");

const markers = policy.frontendArchitecture.testModuleMarkers;
const budgets = new Map(
  policy.sourceBudgets.map((budget) => [budget.id, budget]),
);

test("classifies test modules according to the enforced policy", () => {
  const cases = [
    ["go", "/tmp/service_test.go", true],
    ["go", "/tmp/runtime.test.fixture.go", false],
    ["markers", "/tmp/runtime.test.fixture.js", false],
    ["markers", "/tmp/cache.test.fixtures/production.js", false],
    ["markers", "C:\\tmp\\cache.spec.fixtures\\production.js", false],
    ["markers", "/tmp/client.fixture.ts", false],
    ["markers", "/tmp/runtime.test.js", true],
    ["markers", "/tmp/runtime.spec.mjs", true],
    ["markers", "/tmp/runtime.test.facade.js", false],
    ["all", "/tmp/helpers.js", true],
  ];
  for (const [classifier, path, expected] of cases) {
    assert.equal(isTestSource(classifier, path, markers), expected, path);
  }
});

test("MCP source tests and test support have an enforced test budget", () => {
  const source = budgets.get("mcp-source");
  const support = budgets.get("mcp-test");
  assert.equal(
    isTestSource(source.classifier, "example.test.js", markers),
    true,
  );
  assert.equal(isTestSource(support.classifier, "helpers.js", markers), true);
  assert.equal(source.testMaxLines, support.testMaxLines);
});

test("frontend support classification preserves root and filename boundaries", () => {
  for (const [file, expected] of [
    ["test/mail/fixtures.ts", true],
    ["test\\mail\\fixtures.ts", true],
    ["components/runtime.component.test.tsx", true],
    ["components\\runtime.spec.jsx", true],
    ["components/test/runtime.ts", false],
    ["components/test-fixtures/runtime.ts", false],
    ["components/runtime.test-helper.ts", false],
    ["testing/runtime.ts", false],
  ]) {
    assert.equal(isFrontendTestSupport(file, markers), expected, file);
  }
});

test("every maintenance tooling root has production and test budgets", () => {
  for (const id of ["repository-tooling", "frontend-tooling", "mcp-tooling"]) {
    for (const field of [
      "productionMaxLines",
      "testMaxLines",
      "testPackageMaxLines",
    ]) {
      assert.ok(budgets.get(id)?.[field], `${id} ${field}`);
    }
  }
});

test("frontend runtime, browser, and public roots all have source budgets", () => {
  for (const id of [
    "frontend",
    "frontend-e2e",
    "frontend-e2e-real",
    "frontend-public",
  ]) {
    assert.ok(budgets.has(id), `${id} source budget`);
  }
  assert.equal(budgets.get("frontend-e2e").classifier, "all");
  assert.equal(budgets.get("frontend-e2e-real").classifier, "all");
  assert.ok(budgets.get("frontend-public").productionMaxLines);
});

test("gateway behavior owners have explicit backend coverage floors", () => {
  for (const packagePath of [
    "internal/gatewayaccess",
    "internal/gatewayaccess/httpowner",
    "internal/gatewayconnectorapi",
    "internal/gatewayconnectormanagement",
    "internal/gatewayinfrastructure",
    "internal/gatewayvault",
    "internal/gatewayworkspace",
  ]) {
    assert.ok(
      policy.backendCoverageFloors[packagePath] > 0,
      `${packagePath} coverage floor`,
    );
  }
});

test("rejects unknown classifiers instead of silently weakening policy", () => {
  assert.throws(
    () => isTestSource("unknown", "/tmp/service.test.js", markers),
    /unknown maintenance source classifier/,
  );
});

test("Mail isolation runs without frontend dependencies and still rejects runtime branches", (t) => {
  const root = mkdtempSync(join(tmpdir(), "aipermission-mail-isolation-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const file of [
    "scripts/maintenance-source-kind.js",
    "scripts/verification/mail-isolation.test.mjs",
    "frontend/scripts/architecture-graph.mjs",
    "maintenance-policy.json",
  ]) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(__dirname, "../..", file), join(root, file));
  }
  const source = join(root, "frontend/src");
  mkdirSync(join(source, "test/mail-approval"), { recursive: true });
  mkdirSync(join(source, "components"));
  writeFileSync(join(source, "test/mail-approval/fixture.ts"), 'export const action = "send_message";\n');
  const runtime = join(source, "components/runtime.ts");
  writeFileSync(runtime, 'export const action = "generic";\n');
  const env = { ...process.env, NODE_PATH: "" };
  delete env.NODE_TEST_CONTEXT;
  const run = () => spawnSync(process.execPath, ["--test", join(root, "scripts/verification/mail-isolation.test.mjs")], {
    cwd: root,
    encoding: "utf8",
    env,
    timeout: 10_000,
  });
  const clean = run();
  assert.equal(clean.status, 0, clean.stdout + clean.stderr);
  assert.match(clean.stdout, /tests 2/);
  writeFileSync(runtime, 'export const action = "send_message";\n');
  const blocked = run();
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stdout + blocked.stderr, /components\/runtime\.ts/);
});
