import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import assert from "node:assert/strict";

const template = readFileSync(new URL("../../../backend/internal/migration/server.go", import.meta.url), "utf8");
const script = template.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)?.[1];
assert.ok(script);

for (const outcome of ["ok", "http", "network"]) {
  test("migration summary survives a delayed catalog refresh: " + outcome, async () => {
    let submit!: (_event: { preventDefault: () => void }) => Promise<void>;
    const output = { textContent: "" },
      catalog = { textContent: "" };
    const nodes: Record<string, unknown> = {
      output,
      catalog,
      form: {
        addEventListener: (_type: string, handler: typeof submit) => {
          submit = handler;
        },
      },
      submit: {},
      toast: { classList: { add() {} } },
    };
    let first = true;
    let resolveRefresh!: (_value: unknown) => void, rejectRefresh!: (_error: Error) => void;
    const refresh = new Promise<unknown>((resolve, reject) => {
      resolveRefresh = resolve;
      rejectRefresh = reject;
    });
    const success = (data: unknown) => ({ ok: true, json: async () => data });
    await runInNewContext(script!, {
      document: { querySelector: () => ({ content: "test" }), getElementById: (id: string) => nodes[id] ?? {} },
      FormData: class {
        entries() {
          return [];
        }
      },
      window: { clearTimeout() {}, setTimeout() {} },
      fetch: async (path: string) => {
        if (path === "/api/migrate") return success({ target_database_name: "Example 2", target_database_id: "example-2", targets: 17 });
        if (first) {
          first = false;
          return success({});
        }
        return refresh;
      },
    });
    const saving = submit({ preventDefault() {} });
    await new Promise((resolve) => setImmediate(resolve));
    assert.match(output.textContent, /Example 2 \(example-2\)/);
    if (outcome === "network") rejectRefresh(new Error("offline"));
    else resolveRefresh(outcome === "http" ? { ok: false, json: async () => ({}) } : success({}));
    await saving;
    assert.match(output.textContent, /Example 2 \(example-2\)/);
    assert.match(output.textContent, /SSH connector targets: 17/);
    assert.match(catalog.textContent, outcome === "ok" ? /No source/ : /Could not refresh/);
  });
}
