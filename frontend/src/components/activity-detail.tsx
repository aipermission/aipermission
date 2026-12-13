import { useState } from "react";
import { useRequestGuard } from "../lib/request-guard";
import { Button } from "./ui/button";

type DetailState = "loading" | "ready" | "error";
export type DetailProgress = { state: DetailState; retry: () => void };

export function useActivityDetail<T extends { id: number }>(load: (_id: number, _signal: AbortSignal) => Promise<T>) {
  const requests = useRequestGuard("activity-detail");
  const [selection, setSelection] = useState<{ item: T; edits: Partial<T>; state: DetailState } | null>(null);

  async function open(item: T, edits: Partial<T> = {}) {
    const request = requests.begin("detail");
    setSelection({ item, edits, state: "loading" });
    try {
      const verified = await load(item.id, request.signal);
      if (!request.isCurrent()) return;
      setSelection((current) =>
        current?.item.id === item.id ? { ...current, item: { ...verified, ...current.edits }, state: "ready" } : current,
      );
    } catch {
      if (request.isCurrent()) setSelection((current) => (current ? { ...current, state: "error" } : null));
    } finally {
      request.complete();
    }
  }

  function patch(id: number, fields: Partial<T>) {
    setSelection((current) =>
      current?.item.id === id ? { ...current, item: { ...current.item, ...fields }, edits: { ...current.edits, ...fields } } : current,
    );
  }

  function close() {
    requests.invalidate("detail");
    setSelection(null);
  }

  // Retain label edits made while loading, including across retries.
  const progress: DetailProgress | undefined = selection
    ? { state: selection.state, retry: () => void open(selection.item, selection.edits) }
    : undefined;
  return { selected: selection?.item ?? null, open, patch, close, progress };
}

export function DetailPlaceholder({ progress }: { progress: DetailProgress }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 p-5 text-sm">
      {progress.state === "loading" ? (
        <span role="status">Loading details...</span>
      ) : (
        <>
          <p role="alert">Could not load details. Only the summary is available.</p>
          <Button type="button" variant="outline" onClick={progress.retry}>
            Retry
          </Button>
        </>
      )}
    </div>
  );
}
