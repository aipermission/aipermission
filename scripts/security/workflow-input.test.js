const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");
const { parseYAMLMapping } = require("../workflow-contracts");
const { releaseVersionFromTag } = require("../verify-release-source");

const root = path.resolve(__dirname, "../..");
const workflowPath = ".github/workflows/publish-mcp.yml";
const workflow = parseYAMLMapping(
  fs.readFileSync(path.join(root, workflowPath), "utf8"),
  workflowPath,
);

test("CodeQL uses the reviewed credential-isolation patch and default CLI", () => {
  const file = ".github/workflows/codeql.yml";
  const jobs = parseYAMLMapping(fs.readFileSync(path.join(root, file), "utf8"), file).jobs;
  const revision = "536ab0cf61cdc964bbc218ac93b5274e7c297b2c";
  for (const name of ["analyze-go", "analyze-javascript"]) {
    assert.ok(jobs[name], `Required CodeQL job missing: ${name}`);
    const steps = jobs[name].steps.filter((step) =>
      step.uses?.startsWith("github/codeql-action/"),
    );
    assert.deepEqual(steps.map((step) => step.uses), [
      `github/codeql-action/init@${revision}`,
      `github/codeql-action/analyze@${revision}`,
    ]);
    assert.equal(steps[0].with.tools, undefined, "Use the patched CLI selected by the action");
  }
});

test("MCP release tag is validated as environment data before checkout", (t) => {
  const job = workflow.jobs.publish;
  const first = job.steps[0];
  assert.equal(first.name, "Validate release tag");
  assert.equal(first.env.RELEASE_TAG, "${{ inputs.release_tag }}");
  assert.equal(first.shell, "bash");
  assert.equal(first.if, undefined);
  assert.equal(first["continue-on-error"], undefined);
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), "aip-release-input-"),
  );
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const tags = [
    "v0.2.76",
    "v1.2.3-rc.1",
    "v1.2.3$(touch marker)",
    "v1.2.3`touch marker`",
    'v1.2.3";touch marker;#',
    "v1.2.3\n",
    "--help",
    "",
    "v1.2.3/branch",
  ];
  for (const tag of tags) {
    const valid = ["v0.2.76", "v1.2.3-rc.1"].includes(tag);
    if (valid) assert.doesNotThrow(() => releaseVersionFromTag(tag));
    else assert.throws(() => releaseVersionFromTag(tag), /invalid release tag/);
    const result = spawnSync(
      "bash",
      ["--noprofile", "--norc", "-eo", "pipefail", "-c", first.run],
      {
        cwd: directory,
        env: { PATH: process.env.PATH, RELEASE_TAG: tag },
        encoding: "utf8",
        timeout: 3000,
      },
    );
    assert.equal(
      result.status,
      valid ? 0 : 1,
      `tag ${JSON.stringify(tag)}: ${result.stderr}`,
    );
    assert.equal(fs.existsSync(path.join(directory, "marker")), false);
  }
});

test("MCP source verification receives the literal release tag via environment", () => {
  const step = workflow.jobs.publish.steps.find(
    (item) => item.name === "Verify tagged source and required checks",
  );
  assert.equal(step.env.RELEASE_TAG, "${{ inputs.release_tag }}");
  assert.ok(step.run.includes('--tag "${RELEASE_TAG}"'));
});

test("workflow inline scripts never interpolate dispatch or event data", () => {
  for (const name of fs.readdirSync(path.join(root, ".github/workflows"))) {
    if (!/\.ya?ml$/.test(name)) continue;
    const source = fs.readFileSync(
      path.join(root, ".github/workflows", name),
      "utf8",
    );
    const value = parseYAMLMapping(source, name);
    for (const job of Object.values(value.jobs)) {
      for (const step of job.steps || []) {
        if (typeof step.run !== "string") continue;
        assert.doesNotMatch(
          step.run,
          /\$\{\{\s*(?:inputs\b|github\.event\b|github\.head_ref\b)/,
          name,
        );
      }
    }
  }
});

test("release check restricts tracked databases to the two exact compatibility fixtures", (t) => {
  const cwd = fs.mkdtempSync(
    path.join(os.tmpdir(), "aipermission-fixture-check-"),
  );
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const dir = "backend/internal/db/testdata";
  fs.mkdirSync(path.join(cwd, dir), { recursive: true });
  const git = (...args) =>
    assert.equal(spawnSync("git", args, { cwd }).status, 0);
  git("init", "-q");
  const check = () =>
    spawnSync(process.execPath, [path.join(root, "scripts/secret-scan.js")], {
      cwd,
      encoding: "utf8",
    });
  const files = [
    "sqlcipher-4.4.2.aipdb",
    "aipermission-schema13-sqlcipher-4.4.2.aipdb",
  ];
  const copy = (file) =>
    fs.copyFileSync(path.join(root, dir, file), path.join(cwd, dir, file));
  files.forEach(copy);
  git("add", "-f", dir);
  assert.equal(check().status, 0);
  for (const file of files) {
    fs.appendFileSync(path.join(cwd, dir, file), "changed");
    assert.match(check().stderr, /fixture digest mismatch/);
    copy(file);
  }
  fs.copyFileSync(path.join(cwd, dir, files[0]), path.join(cwd, "other.aipdb"));
  git("add", "-f", "other.aipdb");
  assert.match(check().stderr, /other\.aipdb: tracked/);
});
