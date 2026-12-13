#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const repositoryRoot = path.join(__dirname, "../../..");
const workflow = fs.readFileSync(
  path.join(repositoryRoot, ".github", "workflows", "publish-images.yml"),
  "utf8",
);
const {
  promotionScript,
  candidateScript,
  runExistingCandidate,
  runPromotion,
} = require("./registry-fixture");

test("container release validates both candidates before promotion", () => {
  const build = workflow.indexOf("Build both candidate images");
  const scan = workflow.indexOf("Scan both exact candidate digests");
  const sign = workflow.indexOf("Sign and attest both candidate digests");
  const promote = workflow.indexOf("Promote signed pair with rollback");
  assert.ok(build >= 0 && build < scan && scan < sign && sign < promote);
  assert.doesNotMatch(workflow, /strategy:\s*\n\s+matrix:/);
});

test("release reruns reuse only signed immutable images with matching source attestations", () => {
  const script = fs.readFileSync(candidateScript, "utf8");
  assert.match(script, /resolve_optional_digest "\$\{release\}"/);
  assert.doesNotMatch(script, /resolve_optional_digest "\$\{candidate\}"/);
  assert.match(script, /cosign verify \\/);
  assert.match(script, /cosign verify-attestation \\/);
  assert.match(script, /\$p\.repository == \$repository/);
  assert.match(script, /\$p\.commit == \$commit/);
});

test("verified immutable release digest wins over a hypothetical different rebuild", (t) => {
  const { result, output, dockerLog, cosignLog } = runExistingCandidate(t);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(output, /backend_digest=sha256:verified/);
  assert.doesNotMatch(dockerLog, /buildx build/);
  assert.match(cosignLog, /^verify /m);
  assert.match(cosignLog, /^verify-attestation /m);
});

test("immutable reuse rejects failed verification and every mismatched source claim", (t) => {
  const cases = [
    ["failed signature", { cosignMode: "signature-failure" }],
    ["failed attestation verification", { cosignMode: "attestation-failure" }],
    ["missing attestation", { cosignMode: "missing-attestation" }],
    [
      "repository mismatch",
      { predicateOverrides: { repository: "other/repository" } },
    ],
    ["commit mismatch", { predicateOverrides: { commit: "other-commit" } }],
    [
      "workflow mismatch",
      { predicateOverrides: { workflow: ".github/workflows/other.yml" } },
    ],
    ["ref mismatch", { predicateOverrides: { ref: "refs/tags/v9.9.9" } }],
  ];
  for (const [description, options] of cases) {
    const { result, output, dockerLog } = runExistingCandidate(t, options);
    assert.notEqual(result.status, 0, `${description} should be rejected`);
    assert.equal(output, "", `${description} wrote candidate outputs`);
    assert.doesNotMatch(
      dockerLog,
      /buildx build/,
      `${description} triggered a rebuild fallback`,
    );
  }
});

test("immutable tag conflicts fail before any registry mutation", (t) => {
  const { result, log } = runPromotion(t, {
    "ghcr.io/aipermission/aipermission-backend:latest": "sha256:old-backend",
    "ghcr.io/aipermission/aipermission-frontend:latest": "sha256:old-frontend",
    "ghcr.io/aipermission/aipermission-backend:v0.2.38": "sha256:conflict",
  });

  assert.notEqual(result.status, 0, result.stdout + result.stderr);
  assert.match(
    result.stderr,
    /Refusing to replace existing immutable image tag/,
  );
  assert.doesNotMatch(log, /imagetools create/);
});

test("frontend immutable conflicts are also found before backend mutation", (t) => {
  const { result, log } = runPromotion(t, {
    "ghcr.io/aipermission/aipermission-backend:latest": "sha256:old-backend",
    "ghcr.io/aipermission/aipermission-frontend:latest": "sha256:old-frontend",
    "ghcr.io/aipermission/aipermission-frontend:0.2.38": "sha256:conflict",
  });

  assert.notEqual(result.status, 0, result.stdout + result.stderr);
  assert.match(
    result.stderr,
    /Refusing to replace existing immutable image tag/,
  );
  assert.doesNotMatch(log, /imagetools create/);
});

test("an immutable tag inserted after preflight is rejected and remains untouched", (t) => {
  const target = "ghcr.io/aipermission/aipermission-frontend:0.2.38";
  const { result, state, log } = runPromotion(
    t,
    {
      "ghcr.io/aipermission/aipermission-backend:latest": "sha256:old-backend",
      "ghcr.io/aipermission/aipermission-frontend:latest":
        "sha256:old-frontend",
    },
    {
      FAKE_DOCKER_MUTATE_ON_MISSING_INSPECT_TARGET: target,
      FAKE_DOCKER_MUTATION_DIGEST: "sha256:concurrent-writer",
    },
  );

  assert.notEqual(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /changed after preflight/);
  assert.equal(state[target], "sha256:concurrent-writer");
  assert.doesNotMatch(
    log,
    new RegExp(`--tag ${target.replaceAll(".", "\\.")}`),
  );
});

test("partial latest promotion restores both previous digests", (t) => {
  const { result, state } = runPromotion(
    t,
    {
      ...versionPair("v0.2.37", "old"),
      "ghcr.io/aipermission/aipermission-backend:latest": "sha256:old-backend",
      "ghcr.io/aipermission/aipermission-frontend:latest":
        "sha256:old-frontend",
    },
    {
      FAKE_DOCKER_FAIL_CREATE_TARGET:
        "ghcr.io/aipermission/aipermission-frontend:latest",
    },
  );

  assert.match(result.stderr, /rollback/);
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
  assert.equal(
    state["ghcr.io/aipermission/aipermission-backend:latest"],
    "sha256:old-backend",
  );
  assert.equal(
    state["ghcr.io/aipermission/aipermission-frontend:latest"],
    "sha256:old-frontend",
  );
});

function versionPair(tag, marker) {
  return Object.fromEntries(
    ["backend", "frontend"].map((component) => [
      `ghcr.io/aipermission/aipermission-${component}:${tag}`,
      `sha256:${marker}-${component}`,
    ]),
  );
}

for (const [scenario, previous, tag, success, advance] of [
  ["forward", "v0.2.37", "v0.2.38", true, true],
  ["same", "v0.2.38", "v0.2.38", true, false],
  ["older", "v0.2.39", "v0.2.38", true, false],
  ["release candidate", "v0.2.37", "v0.2.38-rc.1", true, false],
  ["unidentified", "unmatched", "v0.2.38", false, false],
  ["mixed", "mixed", "v0.2.38", false, false],
]) {
  test("stable latest promotion: " + scenario, (t) => {
    const marker = scenario === "same" ? "new" : "old";
    const initial = {
      ...versionPair(previous, marker),
      ...versionPair("latest", marker),
    };
    if (scenario === "mixed")
      initial["ghcr.io/aipermission/aipermission-backend:v0.2.37"] =
        "sha256:old-backend";
    const { result, state, log } = runPromotion(t, initial, {
      GITHUB_REF_NAME: tag,
      FAKE_STABLE_TAGS:
        "v0.2.9,v0.2.37,v0.2.38,v0.2.40-rc.1" +
        (scenario === "older" ? ",v0.2.39" : ""),
    });
    assert.equal(result.status === 0, success, result.stdout + result.stderr);
    for (const [name, digest] of Object.entries({
      ...versionPair(tag, "new"),
      ...versionPair("latest", advance ? "new" : marker),
    }))
      assert.equal(state[name], digest);
    if (!advance) assert.doesNotMatch(log, /--tag \S+:latest/);
  });
}
test("first release preserves immutable version tags without an unsafe latest mutation", (t) => {
  const { result, state, log } = runPromotion(t, {});

  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(
    state["ghcr.io/aipermission/aipermission-backend:v0.2.38"],
    "sha256:new-backend",
  );
  assert.equal(
    state["ghcr.io/aipermission/aipermission-backend:0.2.38"],
    "sha256:new-backend",
  );
  assert.equal(
    state["ghcr.io/aipermission/aipermission-frontend:v0.2.38"],
    "sha256:new-frontend",
  );
  assert.equal(
    state["ghcr.io/aipermission/aipermission-frontend:0.2.38"],
    "sha256:new-frontend",
  );
  assert.equal(
    state["ghcr.io/aipermission/aipermission-backend:latest"],
    undefined,
  );
  assert.equal(
    state["ghcr.io/aipermission/aipermission-frontend:latest"],
    undefined,
  );
  assert.doesNotMatch(
    log,
    /--tag ghcr\.io\/aipermission\/aipermission-(?:backend|frontend):latest/,
  );
});

test("asymmetric previous latest state fails before any registry mutation", (t) => {
  const { result, log } = runPromotion(t, {
    "ghcr.io/aipermission/aipermission-backend:latest": "sha256:old-backend",
  });

  assert.notEqual(result.status, 0, result.stdout + result.stderr);
  assert.match(
    result.stderr,
    /only one image has a restorable previous latest digest/,
  );
  assert.doesNotMatch(log, /imagetools create/);
});

test("container release is resumable without deleting package versions", () => {
  const script = fs.readFileSync(promotionScript, "utf8");
  assert.match(
    script,
    /ensure_immutable_tag "\$\{backend\}:\$\{GITHUB_REF_NAME\}"/,
  );
  assert.match(script, /ensure_immutable_tag "\$\{frontend\}:\$\{version\}"/);
  assert.match(script, /already points to the expected digest/);
  assert.match(script, /run_promotion/);
  assert.match(script, /rollback/);
  assert.match(script, /trap 'interrupt_with_rollback 130' INT/);
  assert.match(script, /trap 'interrupt_with_rollback 143' TERM/);
  assert.doesNotMatch(
    workflow,
    /gh api --method DELETE|delete_candidate_version/,
  );
});
