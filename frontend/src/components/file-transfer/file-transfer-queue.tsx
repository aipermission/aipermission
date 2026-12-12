import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { Button } from "../ui/button";
import { displayTransferPath } from "./display-transfer-path";
import { ProgressBar } from "../ui/progress-bar";
import { fileTransferFailureText, formatBytes, formatETA, pendingBatchItemIDs, transferProgress } from "../../lib/file-transfer-utils";

type QueueItem = {
  id: string | number;
  name?: string;
  file_name?: string;
  path?: string;
  remote_path?: string;
  size?: number;
  size_bytes?: number;
  transferred_bytes?: number;
  eta_seconds?: number;
  status?: string;
  failure_kind?: string;
  error?: string | null;
};
type QueueBatch = {
  status: string;
  size_bytes?: number;
  total_items?: number;
  bytes_per_second?: number;
  eta_seconds?: number;
  items?: (QueueItem & { status: string })[];
};
type QueueListProps = {
  mode: "upload" | "download";
  queue: QueueItem[];
  batch: QueueBatch | null;
  active: boolean;
  canEditPausedBatch: boolean;
  onRemove: (_id: QueueItem["id"]) => void;
  onMove: (_id: QueueItem["id"], _direction: number) => void;
};

export function QueueSummary({
  batch,
  queue,
  mode,
  progress,
}: Pick<QueueListProps, "batch" | "queue" | "mode"> & { progress: { percent: number } }) {
  const totalSize = batch ? batch.size_bytes : queue.reduce((sum, item) => sum + Number(item.size || 0), 0);
  const totalItems = batch ? batch.total_items : queue.length;
  return (
    <div className="grid gap-3 rounded-md border border-stone-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Summary</p>
          <p className="mt-1 text-sm font-semibold text-stone-900">
            {totalItems} item{totalItems === 1 ? "" : "s"}
          </p>
        </div>
        <span className="rounded-full border border-stone-200 px-2.5 py-1 text-xs font-semibold text-stone-600">
          {batch?.status || mode}
        </span>
      </div>
      <div className="grid gap-2 text-sm">
        <div className="flex justify-between gap-3">
          <span className="text-stone-500">Total size</span>
          <span className="font-mono text-stone-800">{formatBytes(totalSize)}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-stone-500">Progress</span>
          <span className="font-mono text-stone-800">{progress.percent}%</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-stone-500">Speed</span>
          <span className="font-mono text-stone-800">{batch?.bytes_per_second ? `${formatBytes(batch.bytes_per_second)}/s` : "-"}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-stone-500">ETA</span>
          <span className="font-mono text-stone-800">{formatETA(batch?.eta_seconds)}</span>
        </div>
      </div>
      <ProgressBar value={progress.percent} active={batch?.status === "running"} />
    </div>
  );
}

export function QueueList({ mode, queue, batch, active, canEditPausedBatch, onRemove, onMove }: QueueListProps) {
  const items = batch?.items || queue;
  const editableIDs = canEditPausedBatch ? pendingBatchItemIDs(batch) : [];
  if (items.length === 0) {
    return (
      <div className="grid min-h-72 place-items-center rounded-md border border-dashed border-stone-300 bg-stone-50 p-8 text-center text-sm text-stone-500">
        {mode === "upload" ? "Add local files to build an upload queue." : "Add remote files to build a download queue."}
      </div>
    );
  }
  return (
    <div className="min-h-0 overflow-hidden rounded-md border border-stone-200 bg-white">
      <div className="max-h-[48vh] overflow-auto">
        {items.map((item, index) => {
          const editableIndex = editableIDs.indexOf(Number(item.id));
          return (
            <QueueRow
              key={item.id || item.path || item.remote_path}
              item={item}
              index={index}
              total={items.length}
              active={active}
              batchMode={Boolean(batch)}
              canEditPausedBatch={canEditPausedBatch}
              canMoveUp={editableIndex > 0}
              canMoveDown={editableIndex >= 0 && editableIndex < editableIDs.length - 1}
              mode={mode}
              onRemove={onRemove}
              onMove={onMove}
            />
          );
        })}
      </div>
    </div>
  );
}

function QueueRow({
  item,
  index,
  total,
  active,
  batchMode,
  canEditPausedBatch,
  canMoveUp,
  canMoveDown,
  mode,
  onRemove,
  onMove,
}: Omit<QueueListProps, "batch" | "queue"> & {
  item: QueueItem;
  index: number;
  total: number;
  batchMode: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const name = displayTransferPath(item.file_name || item.name || item.path || item.remote_path);
  const source = displayTransferPath(mode === "upload" ? item.remote_path : item.path || item.remote_path);
  const progress = transferProgress(item.status ? item : null);
  const failureText = fileTransferFailureText(item);
  const canEdit = !batchMode || (canEditPausedBatch && item.status === "pending");
  return (
    <div className="grid gap-2 border-b border-stone-100 p-3 last:border-b-0">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-stone-900" title={name}>
            {name}
          </p>
          <p className="truncate font-mono text-xs text-stone-500" title={source}>
            {source}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {canEdit ? (
            <>
              <Button
                type="button"
                variant="ghost"
                className="h-8 w-8 px-0"
                onClick={() => onMove(item.id, -1)}
                disabled={batchMode ? !canMoveUp : active || index === 0}
              >
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-8 w-8 px-0"
                onClick={() => onMove(item.id, 1)}
                disabled={batchMode ? !canMoveDown : active || index === total - 1}
              >
                <ArrowDown className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-8 w-8 px-0 text-red-700"
                onClick={() => onRemove(item.id)}
                disabled={!batchMode && active}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </>
          ) : (
            <span className="rounded-full border border-stone-200 px-2 py-1 text-xs font-semibold text-stone-600">{item.status}</span>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 text-xs text-stone-500">
        <span>{formatBytes(item.size || item.size_bytes || 0)}</span>
        {batchMode ? <span>{formatETA(item.eta_seconds)}</span> : <span>#{index + 1}</span>}
      </div>
      {batchMode ? <ProgressBar value={progress.percent} active={item.status === "running"} compact /> : null}
      {failureText ? <p className="text-xs text-red-700">{failureText}</p> : null}
    </div>
  );
}
