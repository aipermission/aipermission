import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(
  new URL("../../frontend/package.json", import.meta.url),
);
const { satisfies, gte } = require("semver");
const { packages } = JSON.parse(
  readFileSync(
    new URL("../../frontend/package-lock.json", import.meta.url),
    "utf8",
  ),
);

test("keeps frontend test and tooling dependencies above reviewed security floors", () => {
  for (const [location, item] of Object.entries(packages)) {
    if (location.endsWith("/semver"))
      assert.ok(satisfies(item.version, ">=6.3.2 <7 || >=7.8.6"), location);
  }
  assert.ok(gte(packages["node_modules/parse5"].version, "8.1.1"));
  assert.ok(gte(packages["node_modules/jsdom"].version, "27.0.1"));
});
