import { useEffect, useRef, useState } from "react";
import { validateStringWrite } from "./model";
import { maxDeleteKeys, uniqueRedisKeys, valueToEditableText } from "./browser-helpers";
import { errorMessage } from "../../../lib/errors";
import { useRequestGuard } from "../../../lib/request-guard";
import type { RedisConfirmState, RedisMutationOptions } from "./browser-types";

export const emptyRedisConfirmDialog: Readonly<RedisConfirmState> = Object.freeze({
  open: false,
  type: "",
  title: "",
  description: "",
  details: [],
  tone: "warn",
  pending: false,
  error: "",
  onConfirm: null,
});

export function useRedisMutations(options: RedisMutationOptions) {
  const {
    resetKey,
    mutationLocked,
    product,
    activeKey,
    keyResult,
    valueDraft,
    newKey,
    newValue,
    ttlDraft,
    selectedKeys,
    setState,
    setNewKey,
    setNewValue,
    setKeys,
    setSelectedKeys,
    setActiveKey,
    setKeyResult,
    setValueDraft,
    runAction,
    loadKey,
  } = options;
  const [confirmDialog, setConfirmDialog] = useState<RedisConfirmState>(emptyRedisConfirmDialog);
  const requests = useRequestGuard(resetKey);
  const pendingAction = useRef<ReturnType<typeof requests.begin> | null>(null);

  useEffect(() => setConfirmDialog(emptyRedisConfirmDialog), [resetKey]);

  const stringDirty = keyResult?.type === "string" && valueDraft !== valueToEditableText(keyResult);

  function validatedTTL(persistent: 0 | -1) {
    const text = ttlDraft.trim();
    if (!text || text === String(persistent)) return persistent;
    const seconds = Number(text);
    if (/^\d+$/.test(text) && seconds >= 1 && seconds <= 31_536_000) return seconds;
    setState({ state: "idle", error: "Enter 1 to 31536000 whole seconds, or leave TTL blank for persistent storage.", message: "" });
    return null;
  }

  function saveStringValue(event?: { preventDefault?: () => void }) {
    event?.preventDefault?.();
    const key = activeKey || newKey;
    const value = activeKey ? valueDraft : newValue;
    if (activeKey && (keyResult?.key !== activeKey || keyResult.type !== "string" || keyResult.truncated === true)) {
      setState({ state: "idle", error: "Reload the complete string value before saving it.", message: "" });
      return;
    }
    const validationError = validateStringWrite({ key, value });
    if (validationError) {
      setState({ state: "idle", error: validationError, message: "" });
      return;
    }
    const ttlSeconds = validatedTTL(0);
    if (ttlSeconds === null) return;
    openConfirm({
      type: "save-string",
      title: activeKey ? `Save ${product} string` : `Create ${product} string key`,
      description: activeKey ? `This will overwrite the selected key as a ${product} string.` : `This will create a ${product} string key.`,
      tone: "warn",
      details: [
        { label: "Key", value: key },
        { label: "TTL", value: ttlSeconds > 0 ? `${ttlSeconds}s` : "persistent" },
      ],
      onConfirm: async (isCurrent) => {
        const written = await runAction({
          actionName: "set_string",
          input: { key, value, ttl_seconds: ttlSeconds, ...(!activeKey && { create_only: true }) },
          reason: `manual ${product} browser string write`,
          busy: "writing",
        });
        if (!written || !isCurrent()) return false;
        setNewKey("");
        setNewValue("");
        setKeys((current) => uniqueRedisKeys([...current, key]).sort());
        await loadKey(key);
        return isCurrent();
      },
    });
  }

  function updateTTL() {
    if (!activeKey || keyResult?.key !== activeKey || keyResult.type === "none") return;
    if (stringDirty) return;
    const normalizedTTL = validatedTTL(-1);
    if (normalizedTTL === null) return;
    openConfirm({
      type: "ttl",
      title: normalizedTTL < 0 ? `Persist ${product} key` : `Update ${product} TTL`,
      description: normalizedTTL < 0 ? "This removes the expiration from the selected key." : "This changes when the selected key expires.",
      tone: "warn",
      details: [
        { label: "Key", value: activeKey },
        { label: "TTL", value: normalizedTTL < 0 ? "persistent" : `${normalizedTTL}s` },
      ],
      onConfirm: async (isCurrent) => {
        const updated = await runAction({
          actionName: "expire_key",
          input: { key: activeKey, ttl_seconds: normalizedTTL },
          reason: `manual ${product} browser TTL update`,
          busy: "writing",
        });
        if (!updated || !isCurrent()) return false;
        await loadKey(activeKey);
        const result = updated.output;
        if (isCurrent() && result && typeof result === "object" && "changed" in result && result.changed === false) {
          const message = updated.display_text || "TTL unchanged.";
          setState((current) => (current.state === "idle" && !current.error ? { ...current, message } : current));
        }
        return isCurrent();
      },
    });
  }

  function deleteSelected() {
    const keys = selectedKeys.length > 0 ? selectedKeys : activeKey ? [activeKey] : [];
    if (keys.length === 0 || keys.length > maxDeleteKeys) return;
    openConfirm({
      type: "delete",
      title: `Delete ${keys.length} ${product} key${keys.length === 1 ? "" : "s"}`,
      description: `This permanently deletes the selected ${product} key data.`,
      tone: "bad",
      details: keys
        .slice(0, 8)
        .map((key) => ({ label: "Key", value: key }))
        .concat(keys.length > 8 ? [{ label: "More", value: `${keys.length - 8} additional key(s)` }] : []),
      onConfirm: async (isCurrent) => {
        const deleted = await runAction({
          actionName: "delete_keys",
          input: { keys },
          reason: `manual ${product} browser key delete`,
          busy: "deleting",
        });
        if (!deleted || !isCurrent()) return false;
        setKeys((current) => current.filter((key) => !keys.includes(key)));
        setSelectedKeys([]);
        if (keys.includes(activeKey)) {
          setActiveKey("");
          setKeyResult(null);
          setValueDraft("");
        }
        return true;
      },
    });
  }

  function openConfirm(value: Omit<RedisConfirmState, "open" | "pending" | "error">) {
    if (mutationLocked) return;
    requests.invalidate("confirm");
    setConfirmDialog({ open: true, ...value, pending: false, error: "" });
  }

  async function confirmPendingAction() {
    if (mutationLocked || !confirmDialog.onConfirm || pendingAction.current?.isCurrent()) return;
    const request = requests.begin("confirm");
    pendingAction.current = request;
    setConfirmDialog((current) => ({ ...current, pending: true }));
    try {
      const completed = await confirmDialog.onConfirm(request.isCurrent);
      if (!request.isCurrent()) return;
      setConfirmDialog(completed === false ? (current) => ({ ...current, pending: false }) : emptyRedisConfirmDialog);
    } catch (error) {
      if (!request.isCurrent()) return;
      setConfirmDialog((current) => ({ ...current, pending: false, error: errorMessage(error, `${product} action failed.`) }));
    } finally {
      request.complete();
      if (pendingAction.current === request) pendingAction.current = null;
    }
  }

  return {
    confirmDialog: { ...confirmDialog, pending: confirmDialog.pending || mutationLocked },
    closeConfirmDialog: () => {
      requests.invalidate("confirm");
      setConfirmDialog(emptyRedisConfirmDialog);
    },
    saveStringValue,
    updateTTL,
    deleteSelected,
    confirmPendingAction,
    creatingKey: !activeKey,
    stringDirty,
    editableString: !activeKey || (keyResult?.key === activeKey && keyResult.type === "string" && keyResult.truncated !== true),
  };
}
