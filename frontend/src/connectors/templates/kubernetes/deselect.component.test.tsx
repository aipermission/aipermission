import { act, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { apiPost } from "../../../lib/api.ts";
import { useKubernetesBrowser } from "./use-kubernetes-browser";
import { browserRenderer, completed, pods, resetBrowserAPI } from "../../../test/kubernetes-browser-fixtures";
vi.mock("../../../lib/api.ts", () => ({ apiPost: vi.fn() }));
it.each(["success", "failure"])("releases kubernetes detail busy state before late %s", async (outcome) => {
  resetBrowserAPI();
  const { result } = browserRenderer(useKubernetesBrowser)();
  act(() => result.current.switchTab("pods"));
  await waitFor(() => expect(result.current.activeResources).toEqual(pods));
  let finish!: () => void;
  vi.mocked(apiPost).mockImplementationOnce(
    () =>
      new Promise((resolve, reject) => {
        finish = () => (outcome === "success" ? resolve(completed("describe_resource", { resource: pods[0] })) : reject(new Error("late")));
      }),
  );
  const toggle = () => result.current.selectResource(pods[0]);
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
  expect(result.current.detail).toBeNull();
  expect(result.current.state).toEqual({ state: "idle", error: "", message: "" });
});
