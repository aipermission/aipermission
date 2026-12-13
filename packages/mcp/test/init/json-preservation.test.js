import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { writeJSONMCPConfig } from "../../src/init.js";

test("JSON server edits preserve adjacent number literals and reject ambiguous or incompatible structures before recovery", async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "aipermission-config-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const file = path.join(home, "mcp.json");
  const update = () => writeJSONMCPConfig(file, "mine", { command: "local" }, "mcpServers", { trustedRoot: home });
  const source = '{"editor":{"id":9007199254740993},"mcpServers":{"other":{"scale":1.234567890123456789}}}';
  await fs.writeFile(file, source, { mode: 0o600 });
  const { recoveryPath } = await update();
  const next = await fs.readFile(file, "utf8");
  assert.match(next, /9007199254740993/);
  assert.match(next, /1\.234567890123456789/);
  assert.equal(JSON.parse(next).mcpServers.mine.command, "local");
  for (const invalid of [
    '[{"other":true}]',
    "42",
    "null",
    '{"mcpServers":[{"other":true}]}',
    '{"mcpServers":"other"}',
    '{"mcpServers":null}',
    '{"mcpServers":{},"mcpServers":{}}',
    '{"mcpServers":{"mine":{},"mine":{}}}',
    '{"editor":1,}',
    "{/*comment*/}",
  ]) {
    await fs.writeFile(file, invalid);
    await assert.rejects(update, /left unchanged/);
    assert.equal(await fs.readFile(file, "utf8"), invalid);
    assert.equal(await fs.readFile(recoveryPath, "utf8"), source);
  }
});
