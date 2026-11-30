import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { apiPost } from "../../lib/api";
import { useFolderDiscovery } from "../../connectors/templates/mail/folders/use-folder-discovery";
import { formFromTarget } from "../../connectors/templates/mail/model";
import type { MailProfileForm } from "../../connectors/templates/mail/form-types";

const binding = vi.hoisted(() => ({ value: "workspace-one" }));
vi.mock("../../lib/api", () => ({ apiPost: vi.fn(), currentWorkspaceBinding: () => binding.value }));
const folders = {
  folders: [{ name: "INBOX", role: "inbox", selectable: true }],
  count: 1,
  bounded: true,
  truncated: false,
  trust: "untrusted_external_content",
};
const form = () =>
  formFromTarget({
    target: {
      id: 4,
      connector_kind: "mail",
      name: "Mailbox",
      profiles: [{ id: 5, kind: "password", label: "Mailbox", public: { mailbox_address: "mailbox@example.test" } }],
    },
  });
beforeEach(() => {
  vi.mocked(apiPost).mockReset();
  binding.value = "workspace-one";
});

it("does nothing for unsaved credentials and keeps failed requests retryable", async () => {
  const initial: MailProfileForm = { ...form(), oauth_profile_id: undefined };
  const { result, rerender } = renderHook(({ value }: { value: MailProfileForm }) => useFolderDiscovery(value), {
    initialProps: { value: initial },
  });
  await act(() => result.current.load());
  expect(apiPost).not.toHaveBeenCalled();
  rerender({ value: { ...form(), oauth_profile_id: 5 } });
  vi.mocked(apiPost).mockRejectedValueOnce("unavailable");
  await act(() => result.current.load());
  expect(result.current.state.status).toBe("error");
  vi.mocked(apiPost).mockResolvedValueOnce(folders);
  await act(() => result.current.load());
  expect(result.current.state.status).toBe("ready");
});

it("hides previous data immediately when the workspace binding changes and ignores stale errors", async () => {
  let fail!: (_error: Error) => void;
  vi.mocked(apiPost).mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
  );
  const { result, rerender } = renderHook(({ value }) => useFolderDiscovery(value), { initialProps: { value: form() } });
  let pending!: Promise<void>;
  act(() => {
    pending = result.current.load();
  });
  const signal = vi.mocked(apiPost).mock.calls[0][2]?.signal;
  binding.value = "workspace-two";
  rerender({ value: form() });
  expect(result.current.state.status).toBe("idle");
  expect(signal?.aborted).toBe(true);
  await act(async () => {
    fail(new Error("old workspace error"));
    await pending;
  });
  expect(result.current.state.error).toBe("");
  vi.mocked(apiPost).mockResolvedValueOnce(folders);
  await act(() => result.current.load());
  expect(apiPost).toHaveBeenLastCalledWith(
    expect.any(String),
    expect.any(Object),
    expect.objectContaining({ workspaceBinding: "workspace-two" }),
  );
  expect(result.current.state.folders).toHaveLength(1);
});

it("latest refresh wins without a stale successful response restoring older choices", async () => {
  let finish!: (_value: unknown) => void;
  vi.mocked(apiPost)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce(folders);
  const { result } = renderHook(() => useFolderDiscovery(form()));
  let first!: Promise<void>;
  act(() => {
    first = result.current.load();
  });
  await act(() => result.current.load());
  await act(async () => {
    finish({ ...folders, folders: [], count: 0 });
    await first;
  });
  expect(result.current.state.folders).toHaveLength(1);
});
