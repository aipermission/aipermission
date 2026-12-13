const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { verifyWorkflows } = require("../verification-policy");

const gatePolicy = {
  required_checks: [
    {
      name: "Gate",
      workflow: "fixture.yml",
      job: "gate",
      job_name: "Gate",
      commands: ["node verify.js"],
    },
  ],
};
const workflow = (steps, extra = "") =>
  `name: Fixture\njobs:\n  gate:\n    name: Gate\n    steps:\n${steps}\n${extra}`;

function useFixture(t) {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "aipermission-workflow-fixture-"),
  );
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return Object.assign(
    (source) => fs.writeFileSync(path.join(root, "fixture.yml"), source),
    {
      root,
      actionPath: path.join(root, ".github", "actions", "verification-fixture"),
      verify: (policy = gatePolicy) => verifyWorkflows(policy, root),
    },
  );
}

function writeLocalActionFixture(write, source) {
  fs.mkdirSync(write.actionPath, { recursive: true });
  fs.writeFileSync(path.join(write.actionPath, "action.yml"), source);
}

module.exports = { gatePolicy, workflow, useFixture, writeLocalActionFixture };
