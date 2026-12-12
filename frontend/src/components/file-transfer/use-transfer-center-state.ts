import { useCallback, useMemo, useRef, useState } from "react";
import { apiGet, apiPost } from "../../lib/api";
import { pollReadOptions } from "../../lib/async-resource";
import { isActiveTransferBatch } from "../app-shell-runtime";
import { errorMessage } from "../../lib/errors";
import { createFileTransferBatchActions } from "./file-transfer-actions";
import {
  createFileTransferListState,
  fileTransferListBatchResponse,
  fileTransferListResponse,
  loadCurrentFileTransferBatches,
  type FileTransferListState,
} from "./file-transfer-list-state";

async function transferCenterPage(path: string, generation?: number) {
  const raw: unknown = await apiGet(path, pollReadOptions(undefined, generation));
  return fileTransferListResponse(raw);
}

async function transferCenterQueues(
  generation: number | undefined,
  pollIsCurrent: (_generation?: number) => boolean,
  retry = true,
): Promise<{ items: FileTransferListState["data"] }> {
  const recent = await transferCenterPage("/api/file-transfer-batches?limit=30", generation);
  if (recent.next == null) return recent;
  const queues = new Map(recent.items.map((batch) => [batch.id, batch]));
  let offset = 0;
  // Bound this refresh by its first snapshot even if new transfers keep arriving.
  let limit = recent.total;
  let activeTotal: number | undefined;
  while (offset < limit && pollIsCurrent(generation)) {
    const page = await transferCenterPage(`/api/file-transfer-batches?status=active&limit=100&offset=${offset}`, generation);
    // A completion can shift an unseen approval behind this offset.
    const total = page.total ?? offset + page.items.length;
    if (retry && activeTotal !== undefined && activeTotal !== total && pollIsCurrent(generation)) {
      return transferCenterQueues(generation, pollIsCurrent, false);
    }
    activeTotal = total;
    for (const batch of page.items) queues.set(batch.id, batch);
    if (page.next == null) break;
    if (page.next !== offset + page.items.length) {
      throw new Error("Invalid active transfer pagination.");
    }
    limit = Math.min(limit, page.total);
    offset = page.next;
  }
  return { items: [...queues.values()] };
}

export function useTransferCenterState({ pollIsCurrent }: { pollIsCurrent: (_generation: number | undefined) => boolean }) {
  const [open, setOpen] = useState(false);
  const [batches, setBatches] = useState<FileTransferListState>({ state: "loading", data: [], error: null });
  const seenPendingApprovalsRef = useRef(new Set<number>());
  const listState = useRef(createFileTransferListState()).current;

  const loadBatches = useCallback(
    async (options: { keepData?: boolean } = {}, generation?: number) =>
      loadCurrentFileTransferBatches({
        request: () => transferCenterQueues(generation, pollIsCurrent),
        pollGeneration: generation,
        pollIsCurrent,
        listState,
        onItems: (items) => {
          const pendingApprovals = items.filter((item) => item.status === "pending_approval");
          const hasNewPendingApproval = pendingApprovals.some((item) => !seenPendingApprovalsRef.current.has(item.id));
          pendingApprovals.forEach((item) => seenPendingApprovalsRef.current.add(item.id));
          if (hasNewPendingApproval) setOpen(true);
          setBatches({ state: "ready", data: items, error: null });
        },
        onError: (error) => {
          setBatches((current) => ({
            state: "error",
            data: options.keepData ? current.data : [],
            error: errorMessage(error, "Could not load file transfers."),
          }));
        },
      }),
    [listState, pollIsCurrent],
  );

  const actions = useMemo(
    () =>
      createFileTransferBatchActions({
        post: async (path, body) => {
          const response: unknown = await apiPost(path, body);
          return fileTransferListBatchResponse(response);
        },
        applyResult: (batch) => setBatches((current) => listState.applyBatch(current, batch)),
        refresh: loadBatches,
      }),
    [listState, loadBatches],
  );

  return {
    actions,
    activeCount: batches.data.filter(isActiveTransferBatch).length,
    batches,
    close: () => setOpen(false),
    loadBatches,
    open,
    show: () => setOpen(true),
  };
}
