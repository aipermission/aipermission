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
  for (const [name, version] of [
    ["libzstd1", "1.5.4+dfsg2-5+deb12u1"],
    ["zlib1g", "1:1.2.13.dfsg-1+deb12u1"],
    ["bsdutils", "2.38.1-5+deb12u4"],
    ["libblkid1", "2.38.1-5+deb12u4"],
    ["libmount1", "2.38.1-5+deb12u4"],
    ["libsmartcols1", "2.38.1-5+deb12u4"],
    ["libuuid1", "2.38.1-5+deb12u4"],
    ["mount", "2.38.1-5+deb12u4"],
    ["util-linux", "2.38.1-5+deb12u4"],
    ["util-linux-extra", "2.38.1-5+deb12u4"],
    ["libc-bin", "2.36-9+deb12u15"],
    ["libc6", "2.36-9+deb12u15"],
  ]) {
    assert.ok(install.includes(name));
    assert.ok(inventory.runtime_packages.includes(name));
    assert.equal(inventory.runtime_minimum_versions[name], version);
    const guard = `dpkg --compare-versions "$(dpkg-query -W -f='\${Version}' ${name})" ge "${version}"`;
    assert.ok(runtime.includes(guard));
    assert.ok(runtime.indexOf(guard) < runtime.indexOf("useradd --system"));
  }
});
