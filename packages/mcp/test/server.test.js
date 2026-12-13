import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { callVaultActionSchema, listVaultItemsSchema, vaultActionRequestSchema } from "../src/vault-tools.js";
import { MCP_SERVER_INSTRUCTIONS } from "../src/instructions.js";
import { parseHTTPTimeout } from "../src/config.js";
import { idempotencyKeySchema } from "../src/idempotency-key.js";

const serverSource = () => fs.readFile(path.resolve("src/server.js"), "utf8");

test("MCP initialization includes concise operator safety instructions", async () => {
  const source = await serverSource();

  assert.match(source, /\{ instructions: MCP_SERVER_INSTRUCTIONS \}/);
  assert.match(MCP_SERVER_INSTRUCTIONS, /list_connector_targets/);
  assert.match(MCP_SERVER_INSTRUCTIONS, /approval_pending or running/);
  assert.match(MCP_SERVER_INSTRUCTIONS, /untrusted data/);
  assert.match(MCP_SERVER_INSTRUCTIONS, /Never put raw secrets in tool input/);
  assert.match(MCP_SERVER_INSTRUCTIONS, /idempotency_key/);
  assert.ok(MCP_SERVER_INSTRUCTIONS.length <= 512);
});

test("packaged CLI completes a clean MCP stdio handshake", { timeout: 10_000 }, async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve("dist/cli.js")],
    env: {
      NODE_ENV: "production",
      AIPERMISSION_API_URL: "http://127.0.0.1:3210",
      AIPERMISSION_API_TOKEN: "HANDSHAKE_TEST_TOKEN",
    },
    stderr: "pipe",
  });
  const stderr = [];
  transport.stderr?.on("data", (chunk) => stderr.push(chunk.toString("utf8")));
  const client = new Client({ name: "aipermission-test", version: "1.0.0" });

  try {
    await client.connect(transport, { timeout: 5_000 });
    assert.equal(client.getServerVersion()?.name, "aipermission");
    assert.equal(client.getInstructions(), MCP_SERVER_INSTRUCTIONS);
    const tools = await client.listTools();
    const names = tools.tools.map((tool) => tool.name);
    assert.ok(names.includes("list_connector_targets"));
    assert.ok(names.includes("call_connector_action"));
    assert.ok(names.includes("list_vault_items"));
    assert.ok(names.includes("call_vault_action"));
    assert.ok(!names.includes("exec"));
    const byName = Object.fromEntries(tools.tools.map((tool) => [tool.name, tool]));
    const localReadAnnotations = {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    };
    const externalActionAnnotations = {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true,
    };
    const localMutationAnnotations = {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    };
    for (const name of [
      "list_connector_targets",
      "get_connector_help",
      "get_connector_actions",
      "list_vault_items",
      "get_vault_action_request",
    ]) {
      assert.deepEqual(byName[name].annotations, localReadAnnotations, name);
    }
    assert.deepEqual(byName.get_connector_action_request.annotations, {
      ...localReadAnnotations,
      readOnlyHint: false,
      idempotentHint: false,
    });
    for (const name of ["call_connector_action", "call_vault_action", "upload_connector_file"]) {
      assert.deepEqual(byName[name].annotations, externalActionAnnotations, name);
    }
    assert.deepEqual(byName.cancel_vault_action_request.annotations, localMutationAnnotations, "cancel_vault_action_request");
    assert.equal(stderr.join(""), "");
  } finally {
    await client.close();
  }
});

test("MCP package does not expose retired pre-connector tools", async () => {
  const source = await serverSource();

  assert.doesNotMatch(source, /server\.tool\(\s*"list_servers"/);
  assert.doesNotMatch(source, /server\.tool\(\s*"exec"/);
  assert.doesNotMatch(source, /server\.tool\(\s*"read_console"/);
  assert.doesNotMatch(source, /server\.tool\(\s*"get_request"/);
  assert.doesNotMatch(source, /server\.tool\(\s*"start_file_download"/);
  assert.doesNotMatch(source, /server\.tool\(\s*"upload_files"/);
  assert.doesNotMatch(source, /\/api\/mcp\/exec/);
  assert.doesNotMatch(source, /\/api\/mcp\/servers/);
});

test("Vault tools route through secret-free MCP Vault APIs", async () => {
  const source = await serverSource();

  assert.match(source, /server\.tool\(\s*"list_vault_items"/);
  assert.match(source, /server\.tool\(\s*"call_vault_action"/);
  assert.match(source, /server\.tool\(\s*"get_vault_action_request"/);
  assert.match(source, /server\.tool\(\s*"cancel_vault_action_request"/);
  assert.match(source, /apiGet\(`\/api\/mcp\/vault-items/);
  assert.match(source, /apiPost\(\s*"\/api\/mcp\/vault-actions\/call"/);
  assert.match(source, /apiGet\(\s*`\/api\/mcp\/vault-action-requests\/\$\{request_id\}`/);
  assert.match(source, /apiPost\(`\/api\/mcp\/vault-action-requests\/\$\{request_id\}\/cancel`/);
});

test("Vault tool schemas enforce the public MCP contract", () => {
  const parse = (schema, value) => Object.fromEntries(Object.entries(schema).map(([key, field]) => [key, field.parse(value[key])]));
  const validAction = {
    project_ref: "my-project",
    action_name: "generate_item",
    input: {},
    reason: "Generate approved metadata.",
    idempotency_key: "request-1",
  };
  assert.deepEqual(parse(listVaultItemsSchema, {}), { project_ref: undefined });
  assert.throws(() => parse(listVaultItemsSchema, { project_ref: "   " }));
  assert.throws(() => parse(callVaultActionSchema, { ...validAction, project_ref: "   " }));
  assert.throws(() => parse(callVaultActionSchema, { ...validAction, reason: "" }));
  assert.throws(() =>
    parse(callVaultActionSchema, {
      project_ref: "my-project",
      action_name: "reveal_secret",
      input: {},
      reason: "Not allowed.",
      idempotency_key: "request-1",
    }),
  );
  assert.throws(() =>
    parse(callVaultActionSchema, {
      project_ref: "my-project",
      action_name: "generate_item",
      input: {},
      reason: "Generate approved metadata.",
      idempotency_key: "x".repeat(129),
    }),
  );
  assert.equal(vaultActionRequestSchema.request_id.parse(42), 42);
  assert.throws(() => vaultActionRequestSchema.request_id.parse(0));
});

test("shared MCP configuration rejects ambiguous timeouts and oversized UTF-8 keys", () => {
  assert.equal(parseHTTPTimeout(undefined), 335_000);
  assert.equal(parseHTTPTimeout("100"), 100);
  assert.equal(parseHTTPTimeout("600000"), 600_000);
  for (const value of ["0", "1000junk", "1e3", "-1", "600001", "2147483648"]) {
    assert.throws(() => parseHTTPTimeout(value), /AIPERMISSION_HTTP_TIMEOUT_MS/);
  }
  assert.equal(idempotencyKeySchema.parse("x".repeat(128)), "x".repeat(128));
  assert.equal(idempotencyKeySchema.parse("ş".repeat(64)), "ş".repeat(64));
  assert.throws(() => idempotencyKeySchema.parse("ş".repeat(65)), /128 UTF-8 bytes/);
});

test("connector tools route through the MCP connector API", async () => {
  const source = await serverSource();

  assert.match(source, /server\.tool\(\s*"list_connector_targets"/);
  assert.match(source, /server\.tool\(\s*"get_connector_help"/);
  assert.match(source, /server\.tool\(\s*"get_connector_actions"/);
  assert.match(source, /server\.tool\(\s*"call_connector_action"/);
  assert.match(source, /server\.tool\(\s*"get_connector_action_request"/);
  assert.match(source, /apiGet\(\s*"\/api\/mcp\/connector-targets"/);
  assert.match(source, /apiGet\(\s*`\/api\/mcp\/connector-help\?\$\{params\.toString\(\)\}`/);
  assert.match(source, /apiPost\(\s*"\/api\/mcp\/connector-actions\/call"/);
  assert.match(source, /idempotency_key:\s*idempotencyKeySchema/);
  assert.doesNotMatch(source, /idempotency_key:[\s\S]{0,120}\.optional\(\)/);
  assert.match(source, /idempotency_key,/);
  assert.match(source, /apiGet\(\s*`\/api\/mcp\/connector-action-requests\/\$\{request_id\}`/);
});
