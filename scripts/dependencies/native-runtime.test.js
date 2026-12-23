const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("backend runtime installs and enforces reviewed native package minimums", () => {
  const runtime = read("backend/Dockerfile").split("FROM debian:")[1];
  const inventory = JSON.parse(read("docs/security/native-dependencies.json"))
    .sqlcipher.container;
  const install = runtime
    .match(/apt-get -o Acquire::Retries=0 install[^\n]+/)[0]
    .split(/\s+/);
  for (const [names, version] of [
    ["libzstd1", "1.5.4+dfsg2-5+deb12u1"],
    ["zlib1g", "1:1.2.13.dfsg-1+deb12u1"],
    [
      "bsdutils libblkid1 libmount1 libsmartcols1 libuuid1 mount util-linux util-linux-extra",
      "2.38.1-5+deb12u4",
    ],
    ["libc-bin libc6", "2.36-9+deb12u15"],
    ["login passwd", "1:4.13.1+dfsg1-0+deb12u1"],
  ]) {
    for (const name of names.split(" ")) {
      assert.ok(install.includes(name));
      assert.ok(inventory.runtime_packages.includes(name));
      assert.equal(inventory.runtime_minimum_versions[name], version);
      const guard = `dpkg --compare-versions "$(dpkg-query -W -f='\${Version}' ${name})" ge "${version}"`;
      assert.ok(runtime.includes(guard));
      assert.ok(runtime.indexOf(guard) < runtime.indexOf("useradd --system"));
    }
  }
});

test("native review age uses UTC calendar days, inclusive through day 45", () => {
  const { reviewAgeFailures } = require("../native-dependency-freshness");
  const now = Date.parse("2026-03-01T23:59:59Z");
  const age = (reviewed_upstream_date) =>
    reviewAgeFailures({ reviewed_upstream_date, review_max_age_days: 45 }, now);
  assert.deepEqual(age("2026-01-15"), []);
  assert.match(age("2026-01-14")[0], /46 days old/);
  assert.match(age("2026-03-02")[0], /future/);
  assert.match(age("2026-02-30")[0], /invalid/);
});
