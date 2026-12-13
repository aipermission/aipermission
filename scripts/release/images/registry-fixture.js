const childProcess = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const repositoryRoot = path.join(__dirname, "../../..");
const promotionScript = path.join(
  __dirname,
  "..",
  "..",
  "promote-container-images.sh",
);
const candidateScript = path.join(
  __dirname,
  "..",
  "..",
  "build-container-candidate.sh",
);

function writeExecutable(filePath, contents) {
  fs.writeFileSync(filePath, contents, { mode: 0o755 });
}

function createFakeDocker(directory, state) {
  const binDirectory = path.join(directory, "bin");
  const statePath = path.join(directory, "state.json");
  const logPath = path.join(directory, "docker.log");
  fs.mkdirSync(binDirectory);
  fs.writeFileSync(statePath, JSON.stringify(state));
  writeExecutable(
    path.join(binDirectory, "docker"),
    `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_DOCKER_LOG, args.join(" ") + "\\n");
const state = JSON.parse(fs.readFileSync(process.env.FAKE_DOCKER_STATE, "utf8"));
if (args[0] !== "buildx") process.exit(2);
if (args[1] === "imagetools" && args[2] === "inspect") {
  const digest = state[args[3]];
  if (!digest && args[3] === process.env.FAKE_DOCKER_MUTATE_ON_MISSING_INSPECT_TARGET) {
    state[args[3]] = process.env.FAKE_DOCKER_MUTATION_DIGEST;
    fs.writeFileSync(process.env.FAKE_DOCKER_STATE, JSON.stringify(state));
  }
  if (!digest) { console.error("manifest unknown"); process.exit(1); }
  console.log("Digest: " + digest);
  process.exit(0);
}
if (args[1] === "imagetools" && args[2] === "create") {
  const target = args[args.indexOf("--tag") + 1];
  if (target === process.env.FAKE_DOCKER_FAIL_CREATE_TARGET) process.exit(42);
  const source = args.at(-1);
  state[target] = source.slice(source.lastIndexOf("@") + 1);
  fs.writeFileSync(process.env.FAKE_DOCKER_STATE, JSON.stringify(state));
  process.exit(0);
}
if (args[1] === "build") {
  const metadata = args[args.indexOf("--metadata-file") + 1];
  fs.writeFileSync(metadata, JSON.stringify({ "containerimage.digest": process.env.FAKE_BUILD_DIGEST }));
  process.exit(0);
}
process.exit(2);
`,
  );
  return { binDirectory, statePath, logPath };
}

function runExistingCandidate(
  t,
  { cosignMode = "success", predicateOverrides = {} } = {},
) {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), "aipermission-image-candidate-"),
  );
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const release = "ghcr.io/aipermission/aipermission-backend:v0.2.38";
  const fake = createFakeDocker(directory, { [release]: "sha256:verified" });
  const outputPath = path.join(directory, "github-output");
  const cosignLog = path.join(directory, "cosign.log");
  const predicate = Buffer.from(
    JSON.stringify({
      predicate: {
        repository: "aipermission/aipermission",
        commit: "commit-sha",
        workflow: ".github/workflows/publish-images.yml",
        ref: "refs/tags/v0.2.38",
        ...predicateOverrides,
      },
    }),
  ).toString("base64");
  writeExecutable(
    path.join(fake.binDirectory, "cosign"),
    `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_COSIGN_LOG, args.join(" ") + "\\n");
if (process.env.FAKE_COSIGN_MODE === "signature-failure" && args[0] === "verify") process.exit(1);
if (process.env.FAKE_COSIGN_MODE === "attestation-failure" && args[0] === "verify-attestation") process.exit(1);
if (args[0] === "verify-attestation" && process.env.FAKE_COSIGN_MODE !== "missing-attestation") {
  console.log(JSON.stringify({ payload: process.env.FAKE_ATTESTATION_PAYLOAD }));
}
`,
  );

  const result = childProcess.spawnSync(
    "bash",
    [candidateScript, "backend", "./backend"],
    {
      cwd: repositoryRoot,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${fake.binDirectory}:${process.env.PATH}`,
        FAKE_DOCKER_LOG: fake.logPath,
        FAKE_DOCKER_STATE: fake.statePath,
        FAKE_BUILD_DIGEST: "sha256:different-rebuild",
        FAKE_COSIGN_LOG: cosignLog,
        FAKE_COSIGN_MODE: cosignMode,
        FAKE_ATTESTATION_PAYLOAD: predicate,
        GITHUB_OUTPUT: outputPath,
        GITHUB_REF_NAME: "v0.2.38",
        GITHUB_REF: "refs/tags/v0.2.38",
        GITHUB_SHA: "commit-sha",
        GITHUB_REPOSITORY: "aipermission/aipermission",
        RUNNER_TEMP: directory,
      },
    },
  );
  return {
    result,
    output: fs.existsSync(outputPath)
      ? fs.readFileSync(outputPath, "utf8")
      : "",
    dockerLog: fs.readFileSync(fake.logPath, "utf8"),
    cosignLog: fs.readFileSync(cosignLog, "utf8"),
  };
}

function runPromotion(t, state, overrides = {}) {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), "aipermission-image-promotion-"),
  );
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const fake = createFakeDocker(directory, state);
  writeExecutable(
    path.join(fake.binDirectory, "git"),
    `#!/usr/bin/env node
if (process.argv[2]!=="ls-remote") process.exit(2);
for(const version of process.env.FAKE_STABLE_TAGS.split(","))console.log("fixture refs/tags/"+version);
`,
  );
  const result = childProcess.spawnSync("bash", [promotionScript], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${fake.binDirectory}:${process.env.PATH}`,
      FAKE_DOCKER_LOG: fake.logPath,
      FAKE_DOCKER_STATE: fake.statePath,
      FAKE_STABLE_TAGS: "v0.2.37,v0.2.38",
      GITHUB_REF_NAME: "v0.2.38",
      BACKEND_DIGEST: "sha256:new-backend",
      FRONTEND_DIGEST: "sha256:new-frontend",
      ...overrides,
    },
  });
  return {
    result,
    state: JSON.parse(fs.readFileSync(fake.statePath, "utf8")),
    log: fs.existsSync(fake.logPath)
      ? fs.readFileSync(fake.logPath, "utf8")
      : "",
  };
}

module.exports = { promotionScript, candidateScript, runExistingCandidate, runPromotion };
