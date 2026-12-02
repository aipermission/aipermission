const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { parse } = require("yaml");
const { workflowManifestFiles } = require("../workflow-files");
const root = path.resolve(__dirname, "../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const [workflow, makefile] = [
  read(".github/workflows/ci.yml"),
  read("Makefile"),
];
const policy = require("../../maintenance-policy.json");
const rootPackage = require("../../package.json");
test("all workflow jobs use reviewed hosted runner labels", () => {
  const runners = new Set(["ubuntu-24.04", "windows-latest", "macos-26-intel"]);
  for (const file of workflowManifestFiles(root)) {
    const jobs = parse(fs.readFileSync(file, "utf8")).jobs;
    for (const [id, job] of Object.entries(jobs)) {
      assert.ok(
        runners.has(job["runs-on"]),
        `${path.relative(root, file)} ${id}: runner requires review`,
      );
    }
  }
});
test("CI and local release checks preserve every required gate", () => {
  assert.match(workflow, /node scripts\/connector-catalog\.js --check/);
  assert.match(workflow, /node scripts\/mcp-client-catalog\.mjs --check/);
  for (const testRoot of policy.toolingTestRoots)
    assert.match(workflow, new RegExp(`run-tooling-tests\\.js ${testRoot}`));
  assert.match(
    makefile,
    /frontend-shared-duplication:\n\tcd frontend && npm run test:duplication:shared[\s\S]*frontend-types:\n\tcd frontend && npm run test:types[\s\S]*frontend-initial-bundle: frontend-build\n\tcd frontend && npm run test:bundle:initial[\s\S]*release-check:[^\n]*frontend-shared-duplication[^\n]*frontend-types[^\n]*frontend-initial-bundle/,
  );
  assert.ok(
    [
      "node scripts/go-toolchain-check.js",
      "node scripts/verification-policy.js --verify-local-release",
      "node scripts/verification-policy.js --verify-ratchet",
    ].every((command) => rootPackage.scripts.hygiene.includes(command)),
  );
});
test("CI uses the fail-closed Windows ACL suite", () => {
  assert.match(workflow, /run: npm run test:windows-acl/);
  assert.doesNotMatch(workflow, /node --test.+Windows ACL/);
});
test("native Windows runtime evidence stays on a Windows runner", () => {
  assert.match(
    workflow,
    /backend-windows-runtime:[\s\S]*?runs-on: windows-latest[\s\S]*?node \.\.\/scripts\/ci\/windows-runtime-tests\.js/,
  );
});
test("native macOS runtime stays required on the reviewed Intel runner", () => {
  const job = parse(workflow).jobs["backend-darwin-runtime"];
  assert.deepEqual([job.name, job["runs-on"], job["timeout-minutes"], job["continue-on-error"], job.if],
    ["Backend macOS Runtime", "macos-26-intel", 15, undefined, undefined]);
  assert.deepEqual(job.steps.at(-1), { name: "Catalog move behavior", "working-directory": "backend", run: "node ../scripts/ci/darwin-runtime-tests.js" });
});
test("backend CI enforces formatting and bounded fuzz dependencies", () => {
  const backendJob =
    /\n  backend:\n([\s\S]*?)\n  backend-windows-runtime:/.exec(
      workflow,
    )?.[1] || "";
  assert.match(
    backendJob,
    /name: Go format\s+run: ['"]test -z "\$\{MAKEFILES:-\}" && make -f Makefile backend-format-check['"]/,
  );
  assert.match(
    backendJob,
    /name: Generated REST contracts\s+run: ['"]test -z "\$\{MAKEFILES:-\}" && make -f Makefile rest-contract-check['"]/,
  );
  assert.match(
    makefile,
    /backend-format-check:\n\tsh scripts\/go-format-check/,
  );
  assert.match(
    backendJob,
    /setup-node@[a-f0-9]+[\s\S]*?npm ci --prefix scripts --workspaces=false[\s\S]*?make -f Makefile bounded-fuzz/,
  );
});
test("the recovery drill uses its exact manifest runner", () => {
  assert.match(makefile, /recovery-drill:\n\tsh scripts\/run-recovery-drill/);
  assert.doesNotMatch(makefile, /internal\/migration -run RecoveryDrill/);
});
test("frontend ratchets derive trusted bases from the GitHub event", () => {
  for (const variable of [
    "FRONTEND_COVERAGE_BASE",
    "FRONTEND_DUPLICATION_BASE",
    "FRONTEND_TEST_OWNER_BASE",
    "PLAYWRIGHT_GATE_BASE",
  ]) {
    assert.doesNotMatch(workflow, new RegExp(`${variable}:`));
  }
});

test("full-source frontend verification has a bounded thirty-minute budget", () => {
  const frontend = parse(workflow).jobs.frontend;
  assert.equal(frontend["timeout-minutes"], 30);
});

test("backend runtime enforces its patched PCRE2 inventory minimum", () => {
  const inventory = JSON.parse(read("docs/security/native-dependencies.json"));
  assert.equal(inventory.sqlcipher.container.runtime_minimum_versions["libpcre2-8-0"], "10.42-1+deb12u2");
  assert.match(read("backend/Dockerfile"), /dpkg --compare-versions[^\n]+libpcre2-8-0[^\n]+ge "10\.42-1\+deb12u2"/);
});

test("backend bootstraps patched APT without vulnerable download retries", () => {
  const dockerfile = read("backend/Dockerfile");
  const inventory = JSON.parse(read("docs/security/native-dependencies.json"));
  for (const name of ["apt", "libapt-pkg6.0"]) {
    assert.equal(inventory.sqlcipher.container.runtime_minimum_versions[name], "2.6.2");
    assert.ok(dockerfile.includes(`dpkg --compare-versions "$(dpkg-query -W -f='\${Version}' ${name})" ge "2.6.2"`));
  }
  assert.equal((dockerfile.match(/RUN apt-get -o Acquire::Retries=0 update/g) || []).length, 2);
  assert.equal((dockerfile.match(/apt-get -o Acquire::Retries=0 install -y --no-install-recommends apt /g) || []).length, 2);
});

test("frontend runtime installs patched native packages before dropping root", () => {
  assert.match(
    read("frontend/Dockerfile"),
    /USER root\s+# [^\n]+\nRUN apk del --no-cache nginx-module-geoip nginx-module-image-filter nginx-module-njs nginx-module-xslt \\\n\s+&& apk upgrade --no-cache [^\n]*\\\n\s+&& apk add --upgrade --no-cache 'busybox>=1\.37\.0-r32' 'busybox-binsh>=1\.37\.0-r32' 'ssl_client>=1\.37\.0-r32' 'libcrypto3>=3\.5\.10-r0' 'libssl3>=3\.5\.10-r0' 'pcre2>=10\.49-r0' 'tiff>=4\.7\.2-r0' 'libx11>=1\.8\.14-r0' 'nginx>=1\.30\.7-r0' 'brotli-libs>=1\.2\.1-r0' 'curl>=8\.23\.0-r0' 'libcurl>=8\.23\.0-r0' 'libexpat>=2\.10\.0-r0' 'musl>=1\.2\.6-r3' 'musl-utils>=1\.2\.6-r3' 'libxslt>=1\.1\.43-r4' 'libxml2>=2\.13\.9-r5'\s+USER 101/,
  );
});

test("backend runtime installs and enforces patched PAM package minimums", () => {
  const dockerfile = read("backend/Dockerfile");
  const inventory = JSON.parse(read("docs/security/native-dependencies.json"));
  const install = dockerfile.split("FROM debian:")[1].match(/apt-get -o Acquire::Retries=0 install[^\n]+/)[0];
  for (const name of ["libpam-modules", "libpam-modules-bin", "libpam-runtime", "libpam0g"]) {
    assert.ok(install.split(/\s+/).includes(name));
    assert.ok(inventory.sqlcipher.container.runtime_packages.includes(name));
    assert.equal(inventory.sqlcipher.container.runtime_minimum_versions[name], "1.5.2-6+deb12u3");
    assert.ok(dockerfile.includes(`dpkg --compare-versions "$(dpkg-query -W -f='\${Version}' ${name})" ge "1.5.2-6+deb12u3"`));
  }
});
