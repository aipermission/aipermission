import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { RefreshCcw } from "lucide-react";
import { apiGet, apiPost } from "../../../lib/api";
import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { Dialog } from "../../../components/ui/dialog";
import { TerminalBlock, OutputTruncatedNotice } from "../../../components/ui/terminal-block";
import { useRequestGuard } from "../../../lib/request-guard";
import { errorMessage } from "../../../lib/errors";
import {
  maximumBatchSize,
  isDefinitiveConsoleCommandStatus,
  isUnknownConsoleCommandStatus,
} from "../../../lib/gateway-contracts/console-command-contract";
import { useConsoleBatchOwnership } from "../_shared/use-console-batch-ownership";
import { bulkCommandResponse, bulkCommandDetailResponse, bulkCommandNeedsObservation } from "./bulk-command-contracts";
import { BulkCommandInputs } from "./bulk-command-inputs";
import type { ComponentProps, FormEvent, RefObject } from "react";
import type { SSHConsoleRuntime } from "./console-types";
import type { BulkCommandItem, BulkCommandState } from "./bulk-command-contracts";

type Props = {
  open: boolean;
  targets: SSHConsoleRuntime[];
  selectedTarget: SSHConsoleRuntime | null;
  onClose: () => void;
  onRefresh?: () => void | Promise<unknown>;
};
type TargetPickerProps = {
  visibleTargets: SSHConsoleRuntime[];
  selected: Record<number, boolean>;
  selectedCount: number;
  totalCount: number;
  targetQuery: string;
  setTargetQuery: (_value: string) => void;
  setAllTargets: (_value: boolean) => void;
  toggleTarget: (_value: number) => void;
};

export function BulkCommandDialog({ open, targets, selectedTarget, onClose, onRefresh }: Props) {
  const [selected, setSelected] = useState<Record<number, boolean>>({});
  const [command, setCommand] = useState("");
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [targetQuery, setTargetQuery] = useState("");
  const [runState, setRunState] = useState<BulkCommandState>({ state: "idle", error: null, items: [], parallelism: 3 });
  const [selectedResultID, setSelectedResultID] = useState<number | null>(null);
  const delayedRefreshRef = useRef<number | null>(null);
  const ownership = useConsoleBatchOwnership(open, runState.items.length === 0);
  const requests = useRequestGuard(`ssh-bulk:${ownership.workspaceID}:${open ? "open" : "closed"}:${selectedTarget?.id || "none"}`);
  const refreshInFlight = useRef<ReturnType<typeof requests.begin> | null>(null);

  const visibleTargets = useMemo(() => {
    const query = targetQuery.trim().toLowerCase();
    if (!query) return targets;
    return targets.filter((target) => `${target.name} ${target.username} ${target.host}`.toLowerCase().includes(query));
  }, [targets, targetQuery]);
  const selectedIDs = useMemo(
    () => targets.filter((target) => selected[target.id]).map((target) => Number(target.id)),
    [targets, selected],
  );
  const confirmationText = selectedIDs.length > 0 ? `RUN ON ${selectedIDs.length} TARGETS` : "RUN ON 0 TARGETS";
  const hasActiveItems = runState.items.some(bulkCommandNeedsObservation);
  const canRun =
    selectedIDs.length > 0 &&
    selectedIDs.length <= maximumBatchSize &&
    command.trim() &&
    confirmation === confirmationText &&
    runState.state !== "starting" &&
    !hasActiveItems &&
    !runState.items.some((item) => isUnknownConsoleCommandStatus(item.status)) &&
    !ownership.locked;
  const requestStatusSignature = runState.items.map((item) => `${item.request_id}:${item.status}`).join(",");
  const refreshRequestsForEffect = useEffectEvent(() => refreshRequests(runState.items, true));

  useEffect(() => {
    invalidateBulkRequests(requests, delayedRefreshRef);
    if (!open) return undefined;
    const initial: Record<number, boolean> = {};
    if (selectedTarget?.id) {
      initial[selectedTarget.id] = true;
    }
    setSelected(initial);
    setCommand("");
    setReason("");
    setConfirmation("");
    setTargetQuery("");
    setRunState({ state: "idle", error: null, items: [], parallelism: 3 });
    setSelectedResultID(null);
    return () => {
      invalidateBulkRequests(requests, delayedRefreshRef);
    };
  }, [open, requests, selectedTarget?.id, ownership.workspaceID]);

  useEffect(() => {
    if (!open || !hasActiveItems) return undefined;
    const timer = window.setInterval(() => {
      void refreshRequestsForEffect();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [open, hasActiveItems, requestStatusSignature]);

  function toggleTarget(runtimeID: number) {
    if (!selected[runtimeID] && selectedIDs.length >= maximumBatchSize) return;
    setSelected((current) => ({ ...current, [runtimeID]: !current[runtimeID] }));
    setConfirmation("");
  }

  function setAllTargets(value: boolean) {
    if (value && targets.length > maximumBatchSize) return;
    const next: Record<number, boolean> = {};
    if (value) {
      targets.forEach((target) => {
        next[target.id] = true;
      });
    }
    setSelected(next);
    setConfirmation("");
  }

  async function startBulkCommand(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canRun) return;
    const request = requests.begin("run");
    requests.invalidate("refresh");
    if (delayedRefreshRef.current !== null) window.clearTimeout(delayedRefreshRef.current);
    setRunState((current) => ({ ...current, state: "starting", error: null }));
    setSelectedResultID(null);
    try {
      const data = await apiPost(
        "/api/console/bulk-exec",
        {
          target_ids: selectedIDs,
          command: command.trim(),
          reason: reason.trim(),
          confirmation,
        },
        { signal: request.signal, exclusiveConsoleBatch: true },
      );
      if (!request.isCurrent()) return;
      const parsed = bulkCommandResponse(data);
      const items = parsed.items;
      setRunState({
        state: "running",
        error: null,
        items,
        parallelism: parsed.parallelism,
      });
      void refreshActivity(request);
      delayedRefreshRef.current = window.setTimeout(() => void refreshRequests(items, true), 1000);
    } catch (error) {
      if (!request.isCurrent()) return;
      setRunState((current) => ({ ...current, state: "error", error: errorMessage(error) }));
    } finally {
      request.complete();
    }
  }

  async function refreshActivity(request: ReturnType<typeof requests.begin>) {
    if (!request.isCurrent()) return;
    const activity = requests.begin("activity");
    try {
      await onRefresh?.();
      if (request.isCurrent() && activity.isCurrent()) setRunState((current) => ({ ...current, activity_error: undefined }));
    } catch (error) {
      if (request.isCurrent() && activity.isCurrent()) setRunState((current) => ({ ...current, activity_error: errorMessage(error) }));
    } finally {
      activity.complete();
    }
  }

  async function refreshRequests(items = runState.items, pendingOnly = false) {
    if (items.length === 0 || refreshInFlight.current?.isCurrent()) return;
    if (delayedRefreshRef.current !== null) window.clearTimeout(delayedRefreshRef.current);
    delayedRefreshRef.current = null;
    const request = requests.begin("refresh");
    refreshInFlight.current = request;
    try {
      const details = await Promise.all(
        items.map(async (item) => {
          if (pendingOnly && !bulkCommandNeedsObservation(item)) return item;
          try {
            const detail = await apiGet(`/api/console/command-requests/${item.request_id}`, {
              signal: request.signal,
              workspaceBinding: ownership.workspaceID,
              timeoutMs: 10000,
            });
            return bulkCommandDetailResponse(detail, item);
          } catch (error) {
            return { ...item, refresh_error: errorMessage(error) };
          }
        }),
      );
      if (!request.isCurrent()) return;
      setRunState((current) => ({
        ...current,
        state: details.some(bulkCommandNeedsObservation) ? "running" : "done",
        items: details,
        error: null,
      }));
      void refreshActivity(request);
    } catch (error) {
      if (!request.isCurrent()) return;
      setRunState((current) => ({ ...current, activity_error: errorMessage(error) }));
    } finally {
      request.complete();
      if (refreshInFlight.current === request) refreshInFlight.current = null;
    }
  }

  return (
    <Dialog
      open={open}
      title="Bulk command"
      description="Run one shell command across selected SSH connector targets."
      onClose={onClose}
      size="wide"
      className="h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-[1600px] grid-rows-[auto_minmax(0,1fr)] sm:h-[calc(100dvh-64px)] xl:w-[85vw]"
      closeOnOverlay={false}
      autoFocusClose={false}
      bodyClassName="grid min-h-0 gap-4 overflow-hidden"
    >
      <form
        className="grid h-full min-h-0 grid-rows-[minmax(180px,35%)_minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)] lg:grid-rows-1"
        onSubmit={startBulkCommand}
      >
        <BulkTargetPicker
          visibleTargets={visibleTargets}
          selected={selected}
          selectedCount={selectedIDs.length}
          totalCount={targets.length}
          targetQuery={targetQuery}
          setTargetQuery={setTargetQuery}
          setAllTargets={setAllTargets}
          toggleTarget={toggleTarget}
        />

        <section className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-4">
          <BulkCommandInputs
            command={command}
            reason={reason}
            confirmation={confirmation}
            confirmationText={confirmationText}
            setCommand={setCommand}
            setReason={setReason}
            setConfirmation={setConfirmation}
            parallelism={runState.parallelism}
            canRun={Boolean(canRun)}
            error={runState.error}
            activityError={runState.activity_error}
            ownershipNotice={runState.items.length === 0 && runState.state !== "starting" ? ownership.notice : ""}
          />

          <section className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-stone-950">Results</p>
                <p className="text-xs text-stone-500">
                  {runState.items.length > 0 ? resultSummary(runState.items) : "Results appear here after the command starts."}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-8 px-2 text-xs"
                onClick={() => void refreshRequests()}
                disabled={runState.items.length === 0}
              >
                <RefreshCcw className="h-3.5 w-3.5" />
                Refresh
              </Button>
            </div>
            {runState.items.length > 0 ? (
              <div className="grid min-h-0 gap-3 lg:grid-cols-[minmax(180px,230px)_minmax(0,1fr)]">
                <div className="min-h-0 overflow-auto rounded-md border border-stone-200">
                  {runState.items.map((item) => (
                    <BulkCommandResultRow
                      key={item.request_id}
                      item={item}
                      selected={selectedResultID === item.request_id}
                      onSelect={() => setSelectedResultID((current) => (current === item.request_id ? null : item.request_id))}
                    />
                  ))}
                </div>
                <BulkCommandResultDetail item={runState.items.find((item) => item.request_id === selectedResultID)} />
              </div>
            ) : (
              <div className="grid min-h-0 place-items-center rounded-md border border-dashed border-stone-300 bg-stone-50 p-6 text-center text-sm text-stone-500">
                Choose targets, enter a command, and run it to see per-target status and output.
              </div>
            )}
          </section>
        </section>
      </form>
    </Dialog>
  );
}

function invalidateBulkRequests(requests: ReturnType<typeof useRequestGuard>, delayedRefreshRef: RefObject<number | null>) {
  requests.invalidate("run");
  requests.invalidate("refresh");
  requests.invalidate("activity");
  if (delayedRefreshRef.current !== null) window.clearTimeout(delayedRefreshRef.current);
  delayedRefreshRef.current = null;
}

function BulkTargetPicker({
  visibleTargets,
  selected,
  selectedCount,
  totalCount,
  targetQuery,
  setTargetQuery,
  setAllTargets,
  toggleTarget,
}: TargetPickerProps) {
  return (
    <section className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-3">
      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-stone-950">Targets</p>
            <p className="text-xs text-stone-500">{selectedCount} selected</p>
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-8 px-2 text-xs"
              disabled={totalCount > maximumBatchSize}
              onClick={() => setAllTargets(true)}
            >
              All
            </Button>
            <Button type="button" variant="outline" className="h-8 px-2 text-xs" onClick={() => setAllTargets(false)}>
              None
            </Button>
          </div>
        </div>
        <input
          className="h-9 rounded-md border border-stone-300 px-3 text-sm outline-none focus:border-emerald-700"
          value={targetQuery}
          onChange={(event) => setTargetQuery(event.target.value)}
          placeholder="Search targets"
        />
      </div>
      <div className="min-h-0 overflow-auto rounded-md border border-stone-200">
        {visibleTargets.map((target) => (
          <BulkTargetRow
            key={target.id}
            target={target}
            full={selectedCount >= maximumBatchSize}
            selected={Boolean(selected[target.id])}
            onToggle={toggleTarget}
          />
        ))}
        {visibleTargets.length === 0 ? <p className="px-3 py-6 text-center text-sm text-stone-500">No matching targets.</p> : null}
      </div>
    </section>
  );
}

function BulkTargetRow({
  target,
  selected,
  full,
  onToggle,
}: {
  full: boolean;
  target: SSHConsoleRuntime;
  selected: boolean;
  onToggle: (_id: number) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 border-b border-stone-100 px-3 py-2 last:border-b-0 hover:bg-stone-50">
      <input
        type="checkbox"
        aria-label={`Select ${target.name}`}
        className="mt-1 h-4 w-4 accent-emerald-800"
        checked={selected}
        disabled={!selected && full}
        onChange={() => onToggle(target.id)}
      />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-stone-900">{target.name}</span>
        <span className="block truncate text-xs text-stone-500">
          {target.username}@{target.host}:{target.port}
        </span>
      </span>
    </label>
  );
}

function BulkCommandResultRow({ item, selected, onSelect }: { item: BulkCommandItem; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      className={`grid w-full gap-1 border-b border-stone-100 px-3 py-2 text-left last:border-b-0 hover:bg-stone-50 ${
        selected ? "border-l-4 border-l-emerald-700 bg-emerald-50 pl-2" : "border-l-4 border-l-transparent"
      }`}
      onClick={onSelect}
    >
      <span className="flex min-w-0 items-center justify-between gap-2">
        <span className="truncate text-sm font-semibold text-stone-950">{item.target_name || `Target ${item.target_id || "unknown"}`}</span>
        <Badge tone={statusTone(item.status)} className="shrink-0 px-2 py-0.5 text-[11px]">
          {statusLabel(item.status)}
        </Badge>
      </span>
      <span className="flex items-center justify-between gap-2 text-xs text-stone-500">
        <span>#{item.request_id}</span>
        {typeof item.exit_code === "number" ? (
          <span>exit {item.exit_code}</span>
        ) : (
          <span>
            {isDefinitiveConsoleCommandStatus(item.status) || isUnknownConsoleCommandStatus(item.status) ? "exit unavailable" : "running"}
          </span>
        )}
      </span>
      {item.refresh_error ? <span className="text-xs text-amber-700">Result refresh: {item.refresh_error}</span> : null}
    </button>
  );
}

function BulkCommandResultDetail({ item }: { item?: BulkCommandItem }) {
  if (!item) {
    return (
      <div className="grid min-h-0 place-items-center rounded-md border border-dashed border-stone-300 bg-stone-50 p-5 text-center text-sm text-stone-500">
        Select a result on the left to inspect its captured console output.
      </div>
    );
  }
  const outputs = [
    { label: "Standard output", value: item.stdout },
    { label: "Standard error", value: item.stderr },
    { label: "Outcome diagnostic", value: item.error },
  ].filter((output) => output.value);
  return (
    <article className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-2 rounded-md border border-stone-200 p-3">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-stone-950">{item.target_name || `Target ${item.target_id || "unknown"}`}</p>
          <p className="text-xs text-stone-500">Request #{item.request_id}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {typeof item.exit_code === "number" ? <Badge tone="neutral">exit {item.exit_code}</Badge> : null}
          <Badge tone={statusTone(item.status)}>{statusLabel(item.status)}</Badge>
        </div>
      </div>
      <div className="min-h-0 space-y-3 overflow-auto">
        {item.output_truncated ? <OutputTruncatedNotice /> : null}
        {outputs.length ? (
          outputs.map((output) => (
            <section key={output.label}>
              <p className="mb-1 text-xs font-semibold text-stone-500">{output.label}</p>
              <TerminalBlock surface="log" className="p-3 text-xs">
                {output.value}
              </TerminalBlock>
            </section>
          ))
        ) : (
          <TerminalBlock surface="log" className="p-3 text-xs">
            No output captured yet.
          </TerminalBlock>
        )}
      </div>
    </article>
  );
}

function resultSummary(items: BulkCommandItem[]) {
  const running = items.filter(
    (item) => !isDefinitiveConsoleCommandStatus(item.status) && !isUnknownConsoleCommandStatus(item.status),
  ).length;
  const failed = items.filter((item) => item.status === "failed" || item.status === "error").length;
  const done = items.length - running;
  if (running > 0) return `${done}/${items.length} finished, ${running} running`;
  if (failed > 0) return `${done}/${items.length} finished, ${failed} failed`;
  return `${done}/${items.length} finished`;
}

function statusLabel(status: string) {
  if (status === "approval_pending") return "pending";
  if (status === "untracked") return "not tracked";
  return status || "running";
}

function statusTone(status: string): ComponentProps<typeof Badge>["tone"] {
  if (status === "completed") return "good";
  if (status === "running" || status === "approval_pending") return "warn";
  if (status === "failed" || status === "error" || status === "declined" || status === "stale") return "bad";
  return "neutral";
}
