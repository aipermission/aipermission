import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { apiGet, apiPost } from "../../lib/api";
import { useConsoleMessages } from "../../components/console/use-console-messages";
import { deferredResponse } from "../deferred-response";

vi.mock("../../lib/api", () => ({ apiGet: vi.fn(), apiPost: vi.fn() }));
const mark = vi.fn().mockResolvedValue(undefined);
const note = { id: 4, direction: "ai_to_user" as const, runtime_id: 21, token_id: 8, message: "one", created_at: "2026-01-01" };
const props = {
  loadMessages: vi.fn(),
  markRuntimeMessagesRead: mark,
  selectedRuntimeTarget: { id: 21 },
  selectedSession: { id: 7 },
  selectedSessionLive: true,
  selectedTokenOptions: [{ id: 5, name: "Active" }],
  selectedUnreadMessages: [note],
};
beforeEach(() => {
  mark.mockClear();
  vi.mocked(apiGet).mockReset();
  vi.mocked(apiPost).mockReset();
});

it.each([
  { runtime: 22, token: 5 },
  { runtime: 21, token: 8 },
])("reads and acknowledges only the displayed scope $runtime/$token without inheriting send permissions", async ({ runtime, token }) => {
  vi.mocked(apiGet).mockResolvedValue([{ ...note, runtime_id: runtime, token_id: token }]);
  const { result } = renderHook(() => useConsoleMessages(props));
  await act(async () => result.current.open(token, runtime));
  expect(apiGet).toHaveBeenCalledWith(`/api/messages?runtime_id=${runtime}&token_id=${token}`, expect.anything());
  expect(result.current.target?.id).toBe(runtime);
  expect(result.current.tokens).toContainEqual(expect.objectContaining({ id: token, readOnly: true }));
  act(() => result.current.setText("private draft"));
  await act(async () => result.current.submit({ preventDefault: vi.fn() }));
  expect(apiPost).not.toHaveBeenCalled();
  act(() => {
    result.current.recordDisplayed([4]);
    result.current.close();
  });
  expect(mark).toHaveBeenCalledWith(runtime, [4]);
});

it("a delayed list refresh cannot erase a failed send", async () => {
  const { promise, resolve } = deferredResponse<unknown[]>();
  vi.mocked(apiGet).mockReturnValueOnce(promise);
  vi.mocked(apiPost).mockRejectedValueOnce(new Error("not delivered"));
  const { result } = renderHook(() => useConsoleMessages(props));
  act(() => {
    result.current.open(5);
    result.current.setText("keep draft");
  });
  await act(async () => result.current.submit({ preventDefault: vi.fn() }));
  await act(async () => resolve([]));
  expect(result.current.state.error).toBe("not delivered");
  expect(result.current.text).toBe("keep draft");
});
