import assert from "node:assert/strict";
import test from "node:test";
import { withGateway } from "../support/http-gateway.js";

test("only connector calls and polls opt in to replayable operator notes", { timeout: 10000 }, async (t) => {
  const note = { id: 8, message: "Operator context" };
  const action = {
    status: "running",
    request_id: 71,
    target_ref: "redis:1:1",
    connector_kind: "redis",
    action_name: "get_string",
    retry_policy: { class: "read_only", guidance: "Read again if needed." },
    operator_note: note,
  };
  const client = await withGateway(
    t,
    (request, response) => {
      assert.equal(request.headers["x-aipermission-operator-notes"], "1");
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(action));
    },
    2000,
  );
  const poll = { name: "get_connector_action_request", arguments: { request_id: 71 } };
  for (const tool of [
    {
      name: "call_connector_action",
      arguments: { target_ref: action.target_ref, action_name: action.action_name, idempotency_key: "operator-note-test" },
    },
    poll,
  ]) {
    const result = await client.callTool(tool);
    assert.notEqual(result.isError, true);
    assert.deepEqual(JSON.parse(result.content[0].text).operator_note, note);
  }
  Object.assign(action, { output_withheld: true, target_ref: "", connector_kind: "" });
  const invalid = await client.callTool(poll);
  assert.equal(invalid.isError, true);
  assert.doesNotMatch(invalid.content[0].text, /Operator context/);
});
