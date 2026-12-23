import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { apiPost, saveBlob } from "../../../lib/api.ts";
import { useS3Browser } from "./use-s3-browser";
import { connectorActionFixture } from "../../../test/connector-action-fixtures";
import { consoleWorkspaceFixture } from "../../../test/console-workspace-fixtures";
import { gatewayTargetFixture } from "../../../test/connector-inventory-fixtures";
import { S3ConnectorConsoleTemplate } from "./console";
vi.mock("../../../lib/api.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api.ts")>()),
  apiPost: vi.fn(),
  saveBlob: vi.fn(),
}));
vi.mock("./lifecycle-dialog", () => {
  throw new Error("Lifecycle chunk unavailable");
});

beforeEach(() => {
  vi.mocked(apiPost).mockReset();
  vi.mocked(saveBlob).mockReset();
});

it("contains a rejected lifecycle import without discarding the browser draft or issuing writes", async () => {
  vi.mocked(apiPost).mockResolvedValue(
    connectorActionFixture({ target_ref: "s3:1:1", connector_kind: "s3", action_name: "list_objects", output: { objects: [] } }),
  );
  const target = gatewayTargetFixture({ ref: "s3:1:1", connector_kind: "s3" });
  const props = consoleWorkspaceFixture({ target, session: { active: true, startedAt: "now" } });
  render(<S3ConnectorConsoleTemplate {...props} />);
  await waitFor(() => expect(screen.getByTitle("Bucket lifecycle")).toBeEnabled());
  const search = screen.getByPlaceholderText("Search object keys");
  fireEvent.change(search, { target: { value: "Retain this search" } });
  const opener = screen.getByTitle("Bucket lifecycle");
  opener.focus();
  fireEvent.click(opener);
  expect(await screen.findByText("Lifecycle window could not load. Refresh AIPermission before trying again.")).toBeVisible();
  expect(search).toHaveValue("Retain this search");
  fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
  await waitFor(() => expect(opener).toHaveFocus());
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(search).toHaveValue("Retain this search");
  expect(apiPost).toHaveBeenCalledOnce();
});

it.each(["success", "failure"])("releases s3 detail busy state before late %s", async (outcome) => {
  const key = "sample";
  const reply = (action_name: string, output: unknown) =>
    connectorActionFixture({ target_ref: "s3:1:1", connector_kind: "s3", action_name, output });
  vi.mocked(apiPost).mockResolvedValue(reply("list_objects", { objects: [{ key, size: 1 }] }));
  const { result } = renderHook(() =>
    useS3Browser({
      target: { ref: "s3:1:1" },
      approvals: { data: [] },
      session: { active: true, startedAt: "now" },
      onRefreshActivity: vi.fn(),
    }),
  );
  await waitFor(() => expect(result.current.objects).toHaveLength(1));
  let finish!: () => void;
  vi.mocked(apiPost).mockImplementationOnce(
    () =>
      new Promise((resolve, reject) => {
        finish = () => (outcome === "success" ? resolve(reply("get_object_metadata", { key })) : reject(new Error("late")));
      }),
  );
  const toggle = () => result.current.selectObject(key);
  let pending!: Promise<void>;
  act(() => {
    pending = toggle();
  });
  expect(result.current.state.state).toBe("reading");
  await act(toggle);
  expect(result.current.state.state).toBe("idle");
  await act(async () => {
    finish();
    await pending;
  });
  expect(result.current.metadata).toBeNull();
  expect(result.current.state).toEqual({ state: "idle", error: "", message: "" });
});

it.each(["picker", "response"])("does not save a deselected object after the download %s settles", async (stage) => {
  const key = "sample";
  const reply = (action_name: string, output: unknown) =>
    connectorActionFixture({ target_ref: "s3:1:1", connector_kind: "s3", action_name, output });
  const createWritable = vi.fn();
  let finishPicker!: (_handle: { createWritable: typeof createWritable }) => void;
  const picker = vi.fn(
    () =>
      new Promise<{ createWritable: typeof createWritable }>((resolve) => {
        finishPicker = resolve;
      }),
  );
  vi.stubGlobal("showSaveFilePicker", picker);
  vi.mocked(apiPost).mockResolvedValue(reply("list_objects", { objects: [{ key, size: 1 }] }));
  const { result } = renderHook(() => useS3Browser({ target: { ref: "s3:1:1" }, session: { active: true, startedAt: "now" } }));
  await waitFor(() => expect(result.current.objects).toHaveLength(1));
  vi.mocked(apiPost).mockResolvedValueOnce(reply("get_object_metadata", { key }));
  await act(async () => result.current.selectObject(key));

  let finishDownload!: () => void;
  vi.mocked(apiPost).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishDownload = () => resolve(reply("download_object", { content_base64: "eA==" }));
      }),
  );
  let pending!: Promise<void>;
  act(() => {
    pending = result.current.downloadSelected();
  });
  expect(picker).toHaveBeenCalledWith({ suggestedName: key });
  if (stage === "response") {
    await act(async () => finishPicker({ createWritable }));
    expect(result.current.state.state).toBe("downloading");
  }
  act(() => result.current.clearSelection());
  await act(async () => {
    if (stage === "picker") finishPicker({ createWritable });
    else finishDownload();
    await pending;
  });

  expect(result.current.selectedKey).toBe("");
  expect(result.current.metadata).toBeNull();
  expect(createWritable).not.toHaveBeenCalled();
  expect(saveBlob).not.toHaveBeenCalled();
  expect(apiPost).toHaveBeenCalledTimes(stage === "picker" ? 2 : 3);
});
