import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { apiGet as realGet, apiPost as realPost, apiPut as realPut } from "../../lib/api";
import { emptyVaultEditor, filterVaultItemsByExpiry, useVaultCollection } from "./use-vault-collection";
import type { VaultManagedItem } from "../../lib/gateway-contracts/vault-management-contract.ts";

vi.mock("../../lib/api", () => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn() }));
const apiGet = vi.mocked(realGet);
const apiPost = vi.mocked(realPost);
const apiPut = vi.mocked(realPut);

function fixtureItem(id: number, name: string): VaultManagedItem {
  return {
    id,
    name,
    owner_project_id: 4,
    source: "imported",
    secret_type: "generic_secret",
    value_version: 1,
    metadata_revision: 1,
    tags: [],
    usage_notes: [],
  };
}

function deferred() {
  let resolve!: (_value: unknown) => void;
  let reject!: (_reason: unknown) => void;
  const promise = new Promise<unknown>((next, failure) => {
    resolve = next;
    reject = failure;
  });
  return { promise, resolve, reject };
}

it("recovers the projects list as well as items on manual refresh", async () => {
  let projects = 0;
  apiGet.mockImplementation(async (path) => {
    if (path === "/api/projects") {
      if (!projects++) throw new Error("temporary");
      return { items: [{ id: 1, name: "My Project", slug: "my-project", target_count: 0 }] };
    }
    return { items: [], total: 0 };
  });
  const { result } = renderHook(() => useVaultCollection());
  await waitFor(() => expect(result.current.projects.state).toBe("error"));
  await act(async () => {
    await result.current.refresh();
  });
  expect(result.current.projects.data[0]?.name).toBe("My Project");
  expect(result.current.items.state).toBe("ready");
});

function CollectionHarness() {
  const vault = useVaultCollection();
  return (
    <div>
      <p data-testid="items">{vault.items.data.map((item) => item.name).join(",")}</p>
      <p data-testid="project">{vault.projects.data[0]?.name || ""}</p>
      <p data-testid="query">{vault.filters.query}</p>
      <p data-testid="items-state">{`${vault.items.state}:${vault.items.error || ""}`}</p>
      <p data-testid="editor">{`${vault.editor.open}:${vault.editor.owner_project_id}:${vault.editor.name}`}</p>
      <p data-testid="action">{vault.action.message || vault.action.error}</p>
      <button type="button" onClick={vault.openCreate}>
        Open
      </button>
      <button
        type="button"
        onClick={() =>
          vault.openEdit({
            ...fixtureItem(7, "existing_key"),
            id: 7,
            source: "imported",
            name: "existing_key",
            owner_project_id: 4,
            project_ids: [],
            secret_type: "generic_secret",
            metadata_revision: 3,
          })
        }
      >
        Edit
      </button>
      <button type="button" onClick={vault.closeEditor}>
        Close
      </button>
      <button type="button" onClick={() => vault.setEditor((current) => ({ ...current, name: "my_key", value: "secret" }))}>
        Fill
      </button>
      <button type="button" onClick={() => vault.setEditor((current) => ({ ...current, name: "broader_key" }))}>
        Broaden
      </button>
      <button type="button" onClick={(event) => void vault.saveItem(event)}>
        Save
      </button>
      <button type="button" onClick={() => vault.setFilters({ query: "current" })}>
        Filter
      </button>
    </div>
  );
}

beforeEach(() => {
  apiGet.mockReset();
  apiPost.mockReset();
  apiPut.mockReset();
  apiGet.mockImplementation((path) => {
    if (path === "/api/projects") return Promise.resolve({ items: [{ id: 4, name: "My Project", slug: "my-project", target_count: 0 }] });
    if (path.startsWith("/api/vault-items")) return Promise.resolve({ items: [fixtureItem(1, "KEY")], total: 1 });
    throw new Error(`Unexpected path ${path}`);
  });
  apiPost.mockResolvedValue({ id: 2 });
  apiPut.mockResolvedValue({ id: 7 });
});

it("owns debounced Vault listing and create lifecycle", async () => {
  const user = userEvent.setup();
  render(<CollectionHarness />);
  await waitFor(() => expect(screen.getByTestId("project")).toHaveTextContent("My Project"));
  await waitFor(() => expect(screen.getByTestId("items")).toHaveTextContent("KEY"));
  await user.click(screen.getByRole("button", { name: "Open" }));
  expect(screen.getByTestId("editor")).toHaveTextContent("true:4");
  await user.click(screen.getByRole("button", { name: "Fill" }));
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.getByTestId("action")).toHaveTextContent("Vault item created"));
  expect(apiPost).toHaveBeenCalledWith(
    "/api/vault-items",
    expect.objectContaining({ name: "MY_KEY", value: "secret", owner_project_id: 4 }),
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
});

it("filters expiry views at a stable point in time", () => {
  const now = Date.parse("2026-09-07T10:00:00Z");
  const items = [
    { id: 1, expires_at: "2026-09-06T10:00:00Z" },
    { id: 2, expires_at: "2026-09-10T10:00:00Z", expiry_warning_days: 7 },
    { id: 3, expires_at: null },
  ];
  expect(filterVaultItemsByExpiry(items, "expired", now).map((item) => item.id)).toEqual([1]);
  expect(filterVaultItemsByExpiry(items, "warning", now).map((item) => item.id)).toEqual([2]);
  expect(filterVaultItemsByExpiry(items, "none", now).map((item) => item.id)).toEqual([3]);
  expect(filterVaultItemsByExpiry(items, "all", now).map((item) => item.id)).toEqual([1, 2, 3]);
  expect(filterVaultItemsByExpiry([{ id: 4, expires_at: undefined }], "expired", now)).toEqual([]);
  expect(filterVaultItemsByExpiry([{ id: 4, expires_at: undefined }], "warning", now)).toEqual([]);
  expect(filterVaultItemsByExpiry([{ id: 4, expires_at: "2026-10-07T10:00:00Z" }], "warning", now)).toEqual([]);
});

it("creates a generated item with metadata and no imported secret value", async () => {
  const { result } = renderHook(() => useVaultCollection());
  act(() => result.current.setFilters({ project_id: "4" }));
  act(() => result.current.openCreate());
  act(() =>
    result.current.setEditor((current) => ({
      ...current,
      source: "generated",
      name: " project_token ",
      value: "not-for-generated-payload",
      generator_kind: "hex_secret",
      shared_project_ids: [5, 6],
      provider: "Example",
      environment: "test",
      description: "Fixture credentials",
      expiry_warning_days: "7",
      tags: "service, deployment, ,",
      usage_notes: [
        { location: "config", notes: "Fixture reference" },
        { location: " ", notes: "Ignored" },
      ],
    })),
  );
  await act(async () => result.current.saveItem({ preventDefault() {} }));
  expect(apiPost).toHaveBeenCalledExactlyOnceWith(
    "/api/vault-items",
    {
      name: "PROJECT_TOKEN",
      owner_project_id: 4,
      shared_project_ids: [5, 6],
      secret_type: "generic_secret",
      provider: "Example",
      environment: "test",
      description: "Fixture credentials",
      expires_at: "",
      expiry_warning_days: 7,
      tags: ["service", "deployment"],
      usage_notes: [{ location: "config", notes: "Fixture reference" }],
      source: "generated",
      value: "",
      generator_kind: "hex_secret",
    },
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
  expect(result.current.editor).toEqual(emptyVaultEditor);
});

it("does not expose a malformed current Vault revision as an editable item", async () => {
  apiGet.mockImplementation((path) =>
    Promise.resolve(
      path === "/api/projects"
        ? { items: [{ id: 4, name: "My Project", slug: "my-project", target_count: 0 }] }
        : { items: [{ ...fixtureItem(1, "KEY"), metadata_revision: "1" }], total: 1 },
    ),
  );
  render(<CollectionHarness />);
  await waitFor(() => expect(screen.getByTestId("items-state")).toHaveTextContent("error:Invalid Vault metadata revision"));
  expect(screen.getByTestId("items")).toBeEmptyDOMElement();
});

it("does not let a late create close a newly opened editor", async () => {
  const user = userEvent.setup();
  let resolveSave!: (_value: unknown) => void;
  const save = new Promise<unknown>((resolve) => {
    resolveSave = resolve;
  });
  apiPost.mockReturnValue(save);
  render(<CollectionHarness />);
  await waitFor(() => expect(screen.getByTestId("project")).toHaveTextContent("My Project"));

  await user.click(screen.getByRole("button", { name: "Open" }));
  await user.click(screen.getByRole("button", { name: "Fill" }));
  await user.click(screen.getByRole("button", { name: "Save" }));
  const options = apiPost.mock.calls[0]?.[2];
  const signal = options && "signal" in options ? options.signal : undefined;
  if (!(signal instanceof AbortSignal)) throw new Error("Missing save signal");
  await user.click(screen.getByRole("button", { name: "Close" }));
  await user.click(screen.getByRole("button", { name: "Open" }));
  expect(signal.aborted).toBe(true);
  expect(screen.getByTestId("editor")).toHaveTextContent("true:4:");

  await act(async () => resolveSave({ id: 2 }));
  expect(screen.getByTestId("editor")).toHaveTextContent("true:4:");
  expect(screen.getByTestId("action")).toHaveTextContent("");
});

it("keeps the submitted Vault snapshot locked and sends one mutation", async () => {
  const user = userEvent.setup();
  const pending = deferred();
  apiPost.mockReturnValue(pending.promise);
  render(<CollectionHarness />);
  await waitFor(() => expect(screen.getByTestId("project")).toHaveTextContent("My Project"));
  await user.click(screen.getByRole("button", { name: "Open" }));
  await user.click(screen.getByRole("button", { name: "Fill" }));
  await user.click(screen.getByRole("button", { name: "Save" }));
  await user.click(screen.getByRole("button", { name: "Broaden" }));
  await user.click(screen.getByRole("button", { name: "Save" }));

  expect(apiPost).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId("editor")).toHaveTextContent("true:4:my_key");
  await act(async () => pending.resolve({ id: 2 }));
  await waitFor(() => expect(screen.getByTestId("action")).toHaveTextContent("Vault item created"));
});

it("ignores delayed edits from a closed Vault drawer", () => {
  const { result } = renderHook(() => useVaultCollection());
  act(() => result.current.openCreate());
  const staleSetEditor = result.current.setEditor;
  act(() => result.current.closeEditor());
  act(() => result.current.openCreate());
  act(() => result.current.setEditor((current) => ({ ...current, name: "NEW_KEY" })));
  act(() => staleSetEditor((current) => ({ ...current, name: "OLD_KEY" })));
  expect(result.current.editor.name).toBe("NEW_KEY");
});

it("unlocks the Vault draft for correction after a failed mutation", async () => {
  const user = userEvent.setup();
  apiPost.mockRejectedValueOnce(new Error("Save failed"));
  render(<CollectionHarness />);
  await waitFor(() => expect(screen.getByTestId("project")).toHaveTextContent("My Project"));
  await user.click(screen.getByRole("button", { name: "Open" }));
  await user.click(screen.getByRole("button", { name: "Fill" }));
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.getByTestId("action")).toHaveTextContent("Save failed"));
  await user.click(screen.getByRole("button", { name: "Broaden" }));
  expect(screen.getByTestId("editor")).toHaveTextContent("true:4:broader_key");
});

it("does not restore a cleared secret through a delayed editor callback", async () => {
  const { result } = renderHook(() => useVaultCollection());
  act(() => result.current.openCreate());
  act(() => result.current.setEditor((current) => ({ ...current, name: "MY_KEY", value: "secret", owner_project_id: 4 })));
  const staleSetEditor = result.current.setEditor;
  await act(async () => result.current.saveItem({ preventDefault() {} }));
  act(() => staleSetEditor((current) => ({ ...current, value: "secret" })));
  expect(result.current.editor).toEqual(emptyVaultEditor);
});

it("updates Vault metadata without replacing the existing value", async () => {
  const user = userEvent.setup();
  render(<CollectionHarness />);
  await waitFor(() => expect(screen.getByTestId("project")).toHaveTextContent("My Project"));

  await user.click(screen.getByRole("button", { name: "Edit" }));
  expect(screen.getByTestId("editor")).toHaveTextContent("true:4:existing_key");
  await user.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(screen.getByTestId("action")).toHaveTextContent("Vault item updated"));
  expect(apiPut).toHaveBeenCalledWith(
    "/api/vault-items/7",
    expect.objectContaining({ name: "EXISTING_KEY", expected_metadata_revision: 3 }),
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
});

it.each([
  ["success", (pending: ReturnType<typeof deferred>) => pending.resolve({ items: [fixtureItem(9, "STALE")], total: 1 })],
  ["error", (pending: ReturnType<typeof deferred>) => pending.reject(new Error("stale failure"))],
])("invalidates a stale Vault list %s as soon as filters change", async (_outcome, settle) => {
  const user = userEvent.setup();
  const pending = deferred();
  apiGet.mockImplementation((path) => {
    if (path === "/api/projects") return Promise.resolve({ items: [{ id: 4, name: "My Project", slug: "my-project", target_count: 0 }] });
    if (path === "/api/vault-items") return pending.promise;
    if (path === "/api/vault-items?q=current") return Promise.resolve({ items: [fixtureItem(10, "CURRENT")], total: 1 });
    throw new Error(`Unexpected path ${path}`);
  });

  render(<CollectionHarness />);
  await waitFor(() =>
    expect(apiGet).toHaveBeenCalledWith("/api/vault-items", expect.objectContaining({ signal: expect.any(AbortSignal) })),
  );
  const readOptions = apiGet.mock.calls.find(([path]) => path === "/api/vault-items")?.[1];
  const staleSignal = readOptions && "signal" in readOptions ? readOptions.signal : undefined;
  if (!(staleSignal instanceof AbortSignal)) throw new Error("Missing list signal");

  await user.click(screen.getByRole("button", { name: "Filter" }));
  expect(screen.getByTestId("query")).toHaveTextContent("current");
  expect(staleSignal.aborted).toBe(true);
  settle(pending);

  await waitFor(() => expect(screen.getByTestId("items")).toHaveTextContent("CURRENT"));
  expect(screen.getByTestId("items")).not.toHaveTextContent("STALE");
  expect(screen.getByTestId("items-state")).not.toHaveTextContent("stale failure");
});
