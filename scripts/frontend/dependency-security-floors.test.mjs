import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const frontend = new URL("../../frontend/", import.meta.url);
const require = createRequire(new URL("package.json", frontend));
const { satisfies, gte } = require("semver");
const { packages } = JSON.parse(
  readFileSync(
    new URL("package-lock.json", frontend),
    "utf8",
  ),
);

test("keeps sanitizers and frontend tooling above reviewed security floors", () => {
  for (const [location, item] of Object.entries(packages)) {
    if (location.endsWith("/semver"))
      assert.ok(satisfies(item.version, ">=6.3.2 <7 || >=7.8.6"), location);
  }
  for (const [name, minimum] of Object.entries({ parse5: "8.1.1", jsdom: "27.0.1", dompurify: "3.5.2" }))
    assert.ok(gte(packages[`node_modules/${name}`].version, minimum), name);
});
