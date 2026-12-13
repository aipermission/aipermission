import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { deferredResponse } from "../test/deferred-response";
import { DetailPlaceholder, useActivityDetail } from "./activity-detail";

type Detail = { id: number; summary: string; labels: string[]; output?: string };
type LoadDetail = (_id: number, _signal: AbortSignal) => Promise<Detail>;
const preview: Detail = { id: 11, summary: "List preview", labels: ["original"] };
const verified: Detail = { id: 11, summary: "Verified detail", labels: ["server"], output: "Captured output" };

describe("activity detail ownership", () => {
  it("keeps a preview loading until the verified detail arrives", async () => {
    const response = deferredResponse<Detail>();
    const load = vi.fn<LoadDetail>().mockReturnValue(response.promise);
    const { result } = renderHook(() => useActivityDetail(load));
    expect(result.current.selected).toBeNull();
    expect(result.current.progress).toBeUndefined();
    act(() => result.current.patch(preview.id, { labels: ["not selected"] }));
    expect(result.current.selected).toBeNull();

    let opening!: Promise<void>;
    act(() => {
      opening = result.current.open(preview);
    });
    expect(load).toHaveBeenCalledExactlyOnceWith(preview.id, expect.any(AbortSignal));
    expect(load.mock.calls[0][1].aborted).toBe(false);
    expect(result.current.selected).toEqual(preview);
    expect(result.current.selected?.output).toBeUndefined();
    expect(result.current.progress?.state).toBe("loading");

    await act(async () => {
      response.resolve(verified);
      await opening;
    });
    expect(result.current.selected).toEqual(verified);
    expect(result.current.progress?.state).toBe("ready");
  });

  it("merges labels edited during a pending read into the verified detail", async () => {
    const response = deferredResponse<Detail>();
    const load = vi.fn<LoadDetail>().mockReturnValue(response.promise);
    const { result } = renderHook(() => useActivityDetail(load));
    let opening!: Promise<void>;
    act(() => {
      opening = result.current.open(preview);
    });
    act(() => result.current.patch(preview.id, { labels: ["local label"] }));
    expect(result.current.selected).toEqual({ ...preview, labels: ["local label"] });
    expect(result.current.progress?.state).toBe("loading");

    await act(async () => {
      response.resolve(verified);
      await opening;
    });
    expect(result.current.selected).toEqual({ ...verified, labels: ["local label"] });
    expect(result.current.progress?.state).toBe("ready");
  });

  it("preserves pending label edits through failure, retry and verified replacement", async () => {
    const failure = deferredResponse<Error>();
    const response = deferredResponse<Detail>();
    const load = vi
      .fn<LoadDetail>()
      .mockImplementationOnce(async () => {
        throw await failure.promise;
      })
      .mockReturnValueOnce(response.promise);
    const { result } = renderHook(() => useActivityDetail(load));
    let opening!: Promise<void>;
    act(() => {
      opening = result.current.open(preview);
    });
    act(() => result.current.patch(99, { labels: ["unrelated"] }));
    expect(result.current.selected).toEqual(preview);
    act(() => result.current.patch(preview.id, { labels: ["local label"] }));

    await act(async () => {
      failure.resolve(new Error("Detail unavailable"));
      await opening;
    });
    expect(result.current.selected).toEqual({ ...preview, labels: ["local label"] });
    expect(result.current.progress?.state).toBe("error");
    act(() => result.current.progress?.retry());
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[1][0]).toBe(preview.id);
    expect(load.mock.calls[1][1]).not.toBe(load.mock.calls[0][1]);
    expect(result.current.selected).toEqual({ ...preview, labels: ["local label"] });
    expect(result.current.progress?.state).toBe("loading");

    await act(async () => response.resolve(verified));
    expect(result.current.selected).toEqual({ ...verified, labels: ["local label"] });
    expect(result.current.progress?.state).toBe("ready");
    act(() => result.current.patch(preview.id, { labels: [] }));
    expect(result.current.selected).toEqual({ ...verified, labels: [] });
    expect(preview.labels).toEqual(["original"]);
    expect(verified.labels).toEqual(["server"]);
  });

  it.each(["success", "failure"])("ignores a late %s from a previously selected entry", async (outcome) => {
    const response = deferredResponse<Detail>();
    const next = { ...verified, id: 22, summary: "Current selection" };
    const load = vi
      .fn<LoadDetail>()
      .mockImplementationOnce(async () => {
        const detail = await response.promise;
        if (outcome === "failure") throw new Error("Old read failed");
        return detail;
      })
      .mockResolvedValueOnce(next);
    const { result } = renderHook(() => useActivityDetail(load));
    let opening!: Promise<void>;
    act(() => {
      opening = result.current.open(preview);
    });
    await act(async () => result.current.open({ ...preview, id: next.id }));
    expect(load.mock.calls.map(([id]) => id)).toEqual([preview.id, next.id]);
    expect(load.mock.calls[0][1].aborted).toBe(true);
    expect(load.mock.calls[1][1].aborted).toBe(false);
    act(() => result.current.patch(preview.id, { labels: ["wrong owner"] }));
    expect(result.current.selected).toEqual(next);

    await act(async () => {
      response.resolve(verified);
      await opening;
    });
    expect(result.current.selected).toEqual(next);
    expect(result.current.progress?.state).toBe("ready");
  });

  it("ignores an older read of the same entry while its replacement is pending", async () => {
    const first = deferredResponse<Detail>();
    const second = deferredResponse<Detail>();
    const load = vi.fn<LoadDetail>().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => useActivityDetail(load));
    let older!: Promise<void>, current!: Promise<void>;
    act(() => {
      older = result.current.open(preview);
    });
    const newerPreview = { ...preview, summary: "Newer preview" };
    act(() => {
      current = result.current.open(newerPreview);
    });
    expect(load.mock.calls[0][1].aborted).toBe(true);
    await act(async () => {
      first.resolve(verified);
      await older;
    });
    expect(result.current.selected).toEqual(newerPreview);
    expect(result.current.progress?.state).toBe("loading");

    const newest = { ...verified, output: "Newest captured output" };
    await act(async () => {
      second.resolve(newest);
      await current;
    });
    expect(result.current.selected).toEqual(newest);
    expect(result.current.progress?.state).toBe("ready");
  });

  it.each(["success", "failure"])("does not reopen a closed detail after a late %s", async (outcome) => {
    const response = deferredResponse<Detail>();
    const load = vi.fn<LoadDetail>().mockImplementation(async () => {
      const detail = await response.promise;
      if (outcome === "failure") throw new Error("Closed read failed");
      return detail;
    });
    const { result } = renderHook(() => useActivityDetail(load));
    let opening!: Promise<void>;
    act(() => {
      opening = result.current.open(preview);
    });
    act(() => result.current.close());
    expect(load.mock.calls[0][1].aborted).toBe(true);
    expect(result.current.selected).toBeNull();
    expect(result.current.progress).toBeUndefined();
    act(() => result.current.patch(preview.id, { labels: ["closed edit"] }));

    await act(async () => {
      response.resolve(verified);
      await opening;
    });
    expect(result.current.selected).toBeNull();
    expect(result.current.progress).toBeUndefined();
  });

  it.each(["success", "failure"])("aborts an unmounted owner's read and ignores its late %s", async (outcome) => {
    const response = deferredResponse<Detail>();
    const load = vi.fn<LoadDetail>().mockImplementation(async () => {
      const detail = await response.promise;
      if (outcome === "failure") throw new Error("Unmounted read failed");
      return detail;
    });
    const { result, unmount } = renderHook(() => useActivityDetail(load));
    let opening!: Promise<void>;
    act(() => {
      opening = result.current.open(preview);
    });
    const lastRender = result.current;
    expect(load.mock.calls[0][1].aborted).toBe(false);
    unmount();
    expect(load.mock.calls[0][1].aborted).toBe(true);

    await act(async () => {
      response.resolve(verified);
      await opening;
    });
    expect(result.current).toBe(lastRender);
    expect(result.current.selected).toEqual(preview);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

it("renders loading and error placeholders and dispatches Retry only on click", async () => {
  const user = userEvent.setup();
  const retry = vi.fn();
  const { rerender } = render(<DetailPlaceholder progress={{ state: "loading", retry }} />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading details...");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  expect(retry).not.toHaveBeenCalled();

  rerender(<DetailPlaceholder progress={{ state: "error", retry }} />);
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("Could not load details. Only the summary is available.");
  const button = screen.getByRole("button", { name: "Retry" });
  expect(button).toHaveAttribute("type", "button");
  expect(retry).not.toHaveBeenCalled();
  await user.click(button);
  expect(retry).toHaveBeenCalledExactlyOnceWith(expect.anything());
});
