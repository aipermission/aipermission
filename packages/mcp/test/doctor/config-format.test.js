import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { inspectClientSetup } from "../../src/doctor.js";
import { buildMCPServerConfig, writeProviderConfig } from "../../src/init.js";
import { installSkill } from "../../src/install-skill.js";

async function setupDoctor(t, client = "vscode", token = "SECRET") {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aipermission-doctor-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const scope = client === "vscode" ? "project" : "user";
  const options = { client, scope, [scope === "project" ? "projectDir" : "homeDir"]: directory };
  const config = buildMCPServerConfig({ apiUrl: "http://localhost:3210", token });
  const written = await writeProviderConfig(client, "aipermission", config, options);
  await installSkill(options);
  return { options, config, written };
}

test("doctor checks the same HTTP timeout as the bridge without printing the configured value", async (t) => {
  const { options, config, written } = await setupDoctor(t);
  for (const [timeout, ok] of [
    ["600000", true],
    ["600001", false],
    ["30s", false],
    ["0", false],
    ["CANARY", false],
  ]) {
    config.env.AIPERMISSION_HTTP_TIMEOUT_MS = timeout;
    await fs.writeFile(written.path, JSON.stringify({ servers: { aipermission: { ...config, type: "stdio" } } }));
    const result = await inspectClientSetup(options);
    assert.equal(result.ok, ok);
    if (!ok) assert.match(result.checks[0].message, /AIPERMISSION_HTTP_TIMEOUT_MS/);
    assert.doesNotMatch(JSON.stringify(result), /CANARY|SECRET/);
  }
});

for (const command of ["cmd", "cmd.exe"]) {
  test(`doctor accepts the exact documented ${command} wrapper without launching it`, async (t) => {
    const { options, config, written } = await setupDoctor(t, "vscode", "WRAPPER_CANARY_SECRET");
    config.command = command;
    config.args = ["/d", "/s", "/c", "npx", ...config.args];
    const source = JSON.stringify({ servers: { aipermission: { ...config, type: "stdio" } } });
    await fs.writeFile(written.path, source, { mode: 0o600 });
    const result = await inspectClientSetup(options);
    assert.equal(result.ok, true);
    assert.equal(await fs.readFile(written.path, "utf8"), source);
    assert.doesNotMatch(JSON.stringify(result), /CANARY|SECRET/);
  });
}

for (const args of [
  ["/d", "/s", "/k", "npx", "-y", "CURRENT"],
  ["/s", "/c", "npx", "-y", "CURRENT"],
  ["/d", "/s", "/c", "npx -y @aipermission/mcp"],
  ["/d", "/s", "/c", "node", "-y", "CURRENT"],
  ["/d", "/s", "/c", "npx", "-y", "@aipermission/mcp@0.0.0"],
  ["/d", "/s", "/c", "npx", "-y", "CURRENT", "&&", "echo", "CANARY"],
]) {
  test(`doctor rejects an altered Windows wrapper: ${JSON.stringify(args)}`, async (t) => {
    const { options, config, written } = await setupDoctor(t, "vscode", "WRAPPER_CANARY_SECRET");
    const source = JSON.stringify({
      servers: {
        aipermission: { ...config, type: "stdio", command: "cmd", args: args.map((arg) => (arg === "CURRENT" ? config.args[1] : arg)) },
      },
    });
    await fs.writeFile(written.path, source, { mode: 0o600 });
    const result = await inspectClientSetup(options);
    assert.equal(result.ok, false);
    assert.equal(await fs.readFile(written.path, "utf8"), source);
    assert.doesNotMatch(JSON.stringify(result), /CANARY|SECRET/);
  });
}

for (const marker of ["?", "#", "?#", "/#"]) {
  test(`doctor rejects a gateway origin containing the bare ${marker} marker`, async (t) => {
    const { options, config, written } = await setupDoctor(t);
    config.env.AIPERMISSION_API_URL += marker;
    const source = JSON.stringify({ servers: { aipermission: { ...config, type: "stdio" } } });
    await fs.writeFile(written.path, source, { mode: 0o600 });
    const result = await inspectClientSetup(options);
    assert.equal(result.ok, false);
    assert.match(result.checks[0].message, /origin only/);
    assert.equal(await fs.readFile(written.path, "utf8"), source);
  });
}

test("doctor reads VS Code JSONC comments and trailing commas without changing the file", async (t) => {
  const { options, config, written } = await setupDoctor(t, "vscode", "JSONC_CANARY_SECRET");
  const source = `{// preserved comment\n"servers":{"aipermission":${JSON.stringify({ ...config, type: "stdio" })},},}\n`;
  await fs.writeFile(written.path, source, { mode: 0o600 });

  const result = await inspectClientSetup(options);

  assert.equal(result.ok, true);
  assert.equal(await fs.readFile(written.path, "utf8"), source);
  assert.doesNotMatch(JSON.stringify(result), /CANARY|SECRET/);
});

for (const [client, root] of [
  ["vscode", "servers"],
  ["cursor", "mcpServers"],
]) {
  test(`doctor rejects duplicate ${client} paths even when the last server is valid`, async (t) => {
    const { options, written } = await setupDoctor(t, client, "DUPLICATE_CANARY_SECRET");
    const source = await fs.readFile(written.path, "utf8");
    assert.equal((await inspectClientSetup(options)).ok, true);
    for (const name of [root, "aipermission"]) {
      const duplicate = source.replace(`"${name}"`, `"${name}":{},"${name}"`);
      assert.notEqual(duplicate, source);
      await fs.writeFile(written.path, duplicate);
      const result = await inspectClientSetup(options);
      assert.equal(result.ok, false);
      assert.doesNotMatch(JSON.stringify(result), /CANARY|SECRET/);
      assert.equal(await fs.readFile(written.path, "utf8"), duplicate);
    }
  });
}

for (const client of ["cursor", "copilot"]) {
  test(`doctor keeps ${client} configs strict JSON`, async (t) => {
    const { options, written } = await setupDoctor(t, client, "STRICT_CANARY_SECRET");
    const source = await fs.readFile(written.path, "utf8");
    await fs.writeFile(written.path, source.replace("{", "{// not valid JSON\n"), { mode: 0o600 });

    const result = await inspectClientSetup(options);

    assert.equal(result.ok, false);
    assert.match(result.checks[0].message, /JSON parsing failed/);
    assert.doesNotMatch(JSON.stringify(result), /CANARY|SECRET/);
  });
}

for (const source of ['{"servers":{"aipermission":JSONC_CANARY_SECRET}}', '{"servers":{}, /* JSONC_CANARY_SECRET']) {
  test("doctor rejects malformed VS Code JSONC without parser context or file changes", async (t) => {
    const { options, written } = await setupDoctor(t);
    await fs.writeFile(written.path, source, { mode: 0o600 });

    const result = await inspectClientSetup(options);

    assert.equal(result.ok, false);
    assert.match(result.checks[0].message, /JSON parsing failed/);
    assert.doesNotMatch(JSON.stringify(result), /CANARY|SECRET/);
    assert.equal(await fs.readFile(written.path, "utf8"), source);
  });
}

for (const inherited of ["servers", "server fields"]) {
  test(`doctor does not accept inherited VS Code ${inherited}`, async (t) => {
    const { options, config: baseConfig, written } = await setupDoctor(t, "vscode", "PROTOTYPE_CANARY_SECRET");
    const config = { ...baseConfig, type: "stdio" };
    const source =
      inherited === "servers"
        ? `{"__proto__":{"servers":{"aipermission":${JSON.stringify(config)}}}}`
        : `{"servers":{"aipermission":{"__proto__":${JSON.stringify(config)}}}}`;
    await fs.writeFile(written.path, source, { mode: 0o600 });

    const result = await inspectClientSetup(options);

    assert.equal(result.ok, false);
    assert.doesNotMatch(JSON.stringify(result), /CANARY|SECRET/);
    assert.equal(await fs.readFile(written.path, "utf8"), source);
  });
}
