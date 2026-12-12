import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiPost as realPost } from "../../lib/api";
import { useConsoleConnections } from "./use-console-connections";
const apiPost = vi.mocked(realPost);

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal()),
  apiPost: vi.fn(),
  currentWorkspaceBinding: vi.fn(() => "workspace-a"),
}));

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  url: string;
  readyState: number;
  onclose = () => {};
  onopen = () => {};
  onmessage = (_event: { data: string }) => {};

  constructor(url: string) {
    this.url = url;
    this.readyState = FakeWebSocket.CONNECTING;
    FakeWebSocket.instances.push(this);
  }

  close() {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.();
  }

  send = vi.fn();
}

type TestSession = { id: number; status: string; transcript: string; error: string | null };
function useHarness(initialSession: TestSession = { id: 7, status: "connected", transcript: "ready\r\n", error: null }) {
  const [sessions, setConsoleSessions] = useState<{ state: string; data: TestSession[]; error: string | null }>({
    state: "ready",
    data: [initialSession],
    error: null,
  });
  return { sessions, connections: useConsoleConnections({ setConsoleSessions }) };
}

describe("useConsoleConnections", () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    apiPost.mockReset();
    vi.stubGlobal("WebSocket", FakeWebSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the session alive and emits a bounded warning for malformed frames", () => {
    const { result, unmount } = renderHook(() => useHarness());

    act(() => result.current.connections.attachSession(7));
    const socket = FakeWebSocket.instances[0];
    expect(socket.url).toContain("/api/console/sessions/7/attach?workspace=workspace-a");
    act(() => socket.onmessage({ data: "{" }));

    expect(result.current.sessions.data[0]).toMatchObject({
      status: "connecting",
      error: "Ignored malformed console server message.",
    });
    expect(result.current.sessions.data[0].transcript).toContain("[console protocol warning] Ignored malformed server message.");
    expect(socket.readyState).toBe(FakeWebSocket.CONNECTING);

    unmount();
    expect(socket.readyState).toBe(FakeWebSocket.CLOSED);
  });

  it("marks a live session failed when its socket closes unexpectedly", () => {
    const { result } = renderHook(() => useHarness());

    act(() => result.current.connections.attachSession(7));
    const socket = FakeWebSocket.instances[0];
    act(() => socket.close());

    expect(result.current.sessions.data[0]).toMatchObject({
      status: "error",
      error: "Console connection closed unexpectedly. Reconnect to continue.",
    });
  });

  it("preserves a terminal exit state when the socket closes afterward", () => {
    const { result } = renderHook(() => useHarness());

    act(() => result.current.connections.attachSession(7));
    const socket = FakeWebSocket.instances[0];
    act(() => socket.onmessage({ data: JSON.stringify({ type: "exit", status: "closed", data: "Remote shell exited." }) }));
    act(() => socket.close());

    expect(result.current.sessions.data[0]).toMatchObject({ status: "closed", error: "Remote shell exited." });
  });

  it("applies snapshot, ready, output, and error protocol frames", () => {
    const { result } = renderHook(() => useHarness());
    act(() => result.current.connections.attachSession(7));
    const socket = FakeWebSocket.instances[0];

    act(() => socket.onmessage({ data: JSON.stringify({ type: "snapshot", data: "snapshot", status: "connecting" }) }));
    expect(result.current.sessions.data[0]).toMatchObject({ transcript: "snapshot", status: "connecting", error: null });
    act(() => socket.onmessage({ data: JSON.stringify({ type: "ready" }) }));
    expect(result.current.sessions.data[0]).toMatchObject({ status: "connected", error: null });
    act(() => socket.onmessage({ data: JSON.stringify({ type: "output", data: " output" }) }));
    expect(result.current.sessions.data[0].transcript).toBe("snapshot output");
    act(() => socket.onmessage({ data: JSON.stringify({ type: "error", data: "remote failure" }) }));
    expect(result.current.sessions.data[0]).toMatchObject({ status: "error", error: "remote failure" });
  });

  it("sends input and resize frames over an open socket", () => {
    const { result } = renderHook(() => useHarness());
    act(() => result.current.connections.attachSession(7));
    const socket = FakeWebSocket.instances[0];
    socket.readyState = FakeWebSocket.OPEN;

    act(() => {
      result.current.connections.sendInput(7, "ls\n");
      result.current.connections.resizeSession(7, 120, 40);
    });

    expect(socket.send).toHaveBeenNthCalledWith(1, JSON.stringify({ type: "input", data: "ls\n" }));
    expect(socket.send).toHaveBeenNthCalledWith(2, JSON.stringify({ type: "resize", cols: 120, rows: 40 }));
  });

  it("queues connecting input and flushes it in order without HTTP fallback", () => {
    const { result } = renderHook(() => useHarness());

    act(() => {
      result.current.connections.resizeSession(7, 80, 24);
      result.current.connections.sendInput(7, "echo first\n");
      result.current.connections.resizeSession(7, 100, 40);
      result.current.connections.sendInput(7, "echo second\n");
    });
    const socket = FakeWebSocket.instances[0];
    expect(socket.send).not.toHaveBeenCalled();
    expect(apiPost).not.toHaveBeenCalled();

    act(() => {
      socket.readyState = FakeWebSocket.OPEN;
      socket.onopen();
    });

    expect(socket.send).toHaveBeenNthCalledWith(1, JSON.stringify({ type: "resize", cols: 100, rows: 40 }));
    expect(socket.send).toHaveBeenNthCalledWith(2, JSON.stringify({ type: "input", data: "echo first\n" }));
    expect(socket.send).toHaveBeenNthCalledWith(3, JSON.stringify({ type: "input", data: "echo second\n" }));
  });

  it("bounds input queued while the console socket connects", () => {
    const { result } = renderHook(() => useHarness());

    act(() => result.current.connections.sendInput(7, "x".repeat(64 * 1024 + 1)));

    expect(result.current.sessions.data[0]).toMatchObject({
      status: "error",
      error: "Console input queue is full. Wait for the connection before sending more input.",
    });
    expect(FakeWebSocket.instances[0].send).not.toHaveBeenCalled();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it("ignores the replaced socket close while forcing a reconnect", () => {
    const { result } = renderHook(() => useHarness());

    act(() => result.current.connections.attachSession(7));
    const first = FakeWebSocket.instances[0];
    act(() => result.current.connections.attachSession(7, { force: true }));

    expect(first.readyState).toBe(FakeWebSocket.CLOSED);
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(result.current.sessions.data[0]).toMatchObject({ status: "connecting", error: null });
  });

  it("disconnects only the requested sessions and permits a fresh attachment", () => {
    const { result } = renderHook(() => useHarness());
    act(() => result.current.connections.attachSession(7));
    const first = FakeWebSocket.instances[0];

    act(() => result.current.connections.resizeSession(7, 80, 24));
    act(() => result.current.connections.disconnectSessions([999, 7]));
    expect(first.readyState).toBe(FakeWebSocket.CLOSED);

    act(() => result.current.connections.sendInput(7, "pwd\n"));
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(FakeWebSocket.instances[1].readyState).toBe(FakeWebSocket.CONNECTING);
    act(() => FakeWebSocket.instances[1].onopen());
    expect(FakeWebSocket.instances[1].send).toHaveBeenCalledTimes(1);
  });

  it("keeps a user-closed session closed when its socket closes", async () => {
    apiPost.mockResolvedValue({});
    const { result } = renderHook(() => useHarness());
    act(() => result.current.connections.attachSession(7));

    await act(async () => result.current.connections.closeSession(7));

    expect(apiPost).toHaveBeenCalledWith("/api/console/sessions/7/close", {});
    expect(FakeWebSocket.instances[0].readyState).toBe(FakeWebSocket.CLOSED);
    expect(result.current.sessions.data[0]).toMatchObject({ status: "closed", error: null });
  });

  it("reports a failed close when the socket disappears before the API rejects", async () => {
    let rejectClose!: (_reason: unknown) => void;
    apiPost.mockImplementation(
      () =>
        new Promise<unknown>((_resolve, reject) => {
          rejectClose = reject;
        }),
    );
    const { result } = renderHook(() => useHarness());
    act(() => result.current.connections.attachSession(7));

    let closePromise: Promise<void> | undefined;
    act(() => {
      closePromise = result.current.connections.closeSession(7);
    });
    const socket = FakeWebSocket.instances[0];
    act(() => socket.close());
    expect(result.current.sessions.data[0]).toMatchObject({ status: "connecting", error: null });

    await act(async () => {
      rejectClose(new Error("close endpoint unavailable"));
      await expect(closePromise).rejects.toThrow("close endpoint unavailable");
    });

    expect(result.current.sessions.data[0]).toMatchObject({
      status: "error",
      error: "Console connection closed before the session could be ended: close endpoint unavailable",
    });
  });

  it("reports a failed close while the current socket remains open", async () => {
    apiPost.mockRejectedValue(new Error("close endpoint unavailable"));
    const { result } = renderHook(() => useHarness());
    act(() => result.current.connections.attachSession(7));
    const socket = FakeWebSocket.instances[0];
    socket.readyState = FakeWebSocket.OPEN;

    await act(async () => {
      await expect(result.current.connections.closeSession(7)).rejects.toThrow("close endpoint unavailable");
    });

    expect(socket.readyState).toBe(FakeWebSocket.OPEN);
    expect(result.current.sessions.data[0]).toMatchObject({
      status: "error",
      error: "Failed to end console session: close endpoint unavailable",
    });
  });

  it("commits a close when the socket disappears before the API succeeds", async () => {
    let resolveClose!: (_value: unknown) => void;
    apiPost.mockImplementation(
      () =>
        new Promise<unknown>((resolve) => {
          resolveClose = resolve;
        }),
    );
    const { result } = renderHook(() => useHarness());
    act(() => result.current.connections.attachSession(7));

    let closePromise: Promise<void> | undefined;
    act(() => {
      closePromise = result.current.connections.closeSession(7);
    });
    const socket = FakeWebSocket.instances[0];
    act(() => socket.close());

    await act(async () => {
      resolveClose({});
      await closePromise;
    });

    expect(result.current.sessions.data[0]).toMatchObject({ status: "closed", error: null });
  });
});
