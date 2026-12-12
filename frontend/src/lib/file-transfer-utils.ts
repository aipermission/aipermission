type RuntimeIdentity = { id: number | string } | null | undefined;
type PathJoin = (_directory: string, _name: string) => string;
type PathNormalize = (_value: string) => string;

export function transferProgress(item: { status?: string; size_bytes?: number; transferred_bytes?: number } | null | undefined) {
  if (!item) return { percent: 0, label: "" };
  const total = Number(item.size_bytes || 0);
  const transferred = Number(item.transferred_bytes || 0);
  const terminal = item.status === "completed" || item.status === "canceled";
  const percent = terminal ? 100 : total > 0 ? Math.min(100, Math.round((transferred / total) * 100)) : 0;
  return {
    percent,
    label: total > 0 ? `${formatBytes(transferred)} / ${formatBytes(total)}` : `${formatBytes(transferred)} transferred`,
  };
}

export function fileTransferFailureText(item: { failure_kind?: string; error?: string | null } | null | undefined, fallback = "") {
  if (!item) return fallback;
  if (item.failure_kind === "outcome_unknown") {
    return "The remote operation may have completed. Inspect the destination before retrying to avoid a duplicate transfer.";
  }
  return item.error || fallback;
}

export function defaultRemoteDirectory() {
  return "/home";
}

export function fileTransferPathPolicy({
  joinRemotePath: join = joinRemotePath,
  normalizeRemoteDirectoryInput: normalize = normalizeRemoteDirectoryInput,
}: {
  joinRemotePath?: PathJoin;
  normalizeRemoteDirectoryInput?: PathNormalize;
}) {
  return { joinRemotePath: join, normalizeRemoteDirectoryInput: normalize };
}

export function pendingBatchItemIDs(batch: { items?: { id: string | number; status: string }[] } | null | undefined) {
  return (batch?.items || []).filter((item) => item.status === "pending").map((item) => Number(item.id));
}

export function rememberedDownloadPath(server: RuntimeIdentity, fallback: string, normalize = normalizeRemoteDirectoryInput) {
  const defaultPath = normalize(fallback || "/home");
  if (typeof window === "undefined" || !server?.id) return defaultPath;
  const value = readLocalPreference(downloadPathStorageKey(server.id));
  if (!value) return defaultPath;
  return normalize(value);
}

export function rememberDownloadPath(server: RuntimeIdentity, path: string, normalize = normalizeRemoteDirectoryInput) {
  if (typeof window === "undefined" || !server?.id) return;
  writeLocalPreference(downloadPathStorageKey(server.id), normalize(path || "/home"));
}

export function forgetDownloadPath(server: RuntimeIdentity) {
  if (typeof window === "undefined" || !server?.id) return;
  removeLocalPreference(downloadPathStorageKey(server.id));
}

export function joinRemotePath(remoteDir: string, remoteName: string) {
  const dir = normalizeRemoteDirectoryInput(remoteDir);
  const name = String(remoteName || "").replace(/^\/+/, "");
  if (dir === "/") return `/${name}`;
  return `${dir.replace(/\/+$/, "")}/${name}`;
}

export function relocateUploadQueue<T extends { name: string; relative_path?: string }>(
  queue: T[],
  directory: string,
  join = joinRemotePath,
) {
  return queue.map((item) => ({ ...item, remote_path: join(directory, item.relative_path || item.name) }));
}

export function normalizeRemoteDirectoryInput(value: string) {
  const text = value?.startsWith("/") ? value : String(value || "").trim() || "/";
  const rooted = text.startsWith("/") ? text : `/${text}`;
  return rooted.replace(/\/+$/, "") || "/";
}

export function localFileID(file: Pick<File, "name" | "size" | "lastModified">) {
  return `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(16).slice(2)}`;
}

export function mergeUploadQueue<T extends { remote_path: string }>(
  current: T[] | null | undefined,
  additions: T[] | null | undefined,
): T[] {
  const next = [...(current || [])];
  const byDestination = new Map(next.map((item, index) => [item.remote_path, index]));
  for (const item of additions || []) {
    const index = byDestination.get(item.remote_path);
    if (index === undefined) {
      byDestination.set(item.remote_path, next.length);
      next.push(item);
    } else {
      next[index] = item;
    }
  }
  return next;
}

export function suggestedArchiveName() {
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
  return `aipermission-download-${stamp}.zip`;
}

export function formatBytes(value: unknown) {
  const bytes = Number(value || 0);
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let amount = bytes / 1024;
  let index = 0;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  return `${amount.toFixed(amount >= 10 ? 1 : 2)} ${units[index]}`;
}

export function formatETA(value: unknown) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0) return "-";
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes}m ${rest}s`;
}

export function formatShortDate(value: string | number | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function downloadPathStorageKey(runtimeID: string | number) {
  return `aipermission-file-transfer-download-path:${runtimeID}`;
}
import { readLocalPreference, removeLocalPreference, writeLocalPreference } from "./browser-storage.ts";
