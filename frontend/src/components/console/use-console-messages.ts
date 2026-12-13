import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { apiGet, apiPost } from "../../lib/api";
import { useRequestGuard } from "../../lib/request-guard";
import { runtimeMessagesResponse } from "../../lib/gateway-contracts/activity-resource-contracts.ts";
import type { RuntimeMessage, UnreadGroup } from "../../lib/gateway-contracts/activity-resource-contracts.ts";
import { errorMessage } from "../../lib/errors.ts";
import { isActiveToken } from "../../lib/token-status";
import { useTokenExpiryClock } from "../../lib/use-token-expiry-clock";

type MessageState = { state: "idle" | "loading" | "ready" | "sending" | "error"; data: RuntimeMessage[]; error: string | null };
type Props = {
  loadMessages: () => void | Promise<unknown>;
  markRuntimeMessagesRead: (_runtimeID: number, _messageIDs: readonly number[]) => Promise<unknown>;
  selectedRuntimeTarget: { id: number; name?: string } | null;
  selectedSession: { id?: number };
  selectedSessionLive: boolean;
  selectedTokenOptions: { id: number; name: string; revoked_at?: string | null; expires_at?: string | null }[];
  selectedUnreadMessages: UnreadGroup[];
};
const idleState: MessageState = { state: "idle", data: [], error: null };

export function useConsoleMessages({
  loadMessages,
  markRuntimeMessagesRead,
  selectedRuntimeTarget,
  selectedSession,
  selectedSessionLive,
  selectedTokenOptions,
  selectedUnreadMessages,
}: Props) {
  const [isOpen, setOpen] = useState(false);
  const [state, setState] = useState(idleState);
  const [text, setText] = useState("");
  const sendOwner = useRef<symbol | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [otherProfile, setOtherProfile] = useState<{ id: number; token: number } | null>(null);
  const [sending, setSending] = useState(false);
  const draftRevision = useRef(0);
  const displayedIDs = useRef<number[]>([]);
  const [selectedTokenID, setTokenID] = useState("");
  const handlers = useRef<{
    load?: () => Promise<void>;
    open?: (_tokenID?: string | number, _runtimeID?: number) => void;
    submit?: (_event: Pick<FormEvent<HTMLFormElement>, "preventDefault">) => Promise<void>;
    close?: () => void;
  }>({});
  const now = useTokenExpiryClock(selectedTokenOptions);
  const activeTokenOptions = useMemo(() => selectedTokenOptions.filter((token) => isActiveToken(token, now)), [selectedTokenOptions, now]);
  const selectedRuntime = selectedRuntimeTarget?.id;
  const runtimeID = otherProfile?.id ?? selectedRuntime;
  const options = conversationOptions(activeTokenOptions, selectedUnreadMessages, otherProfile);
  const selectedToken = options.find((token) => String(token.id) === selectedTokenID);
  const tokenID = selectedToken ? selectedTokenID : "";
  const requests = useRequestGuard(`console-messages:${selectedRuntime || "none"}`);

  useEffect(() => {
    setOtherProfile(null);
    setSendError(null);
    requests.invalidate("messages");
    requests.invalidate("send");
    requests.invalidate("mark-read");
    sendOwner.current = null;
    setSending(false);
    draftRevision.current += 1;
    setOpen(false);
    setState(idleState);
    setText("");
    setTokenID("");
    displayedIDs.current = [];
  }, [requests, selectedRuntime]);

  const loadFor = useCallback(
    async (token: string, runtime = runtimeID) => {
      if (!runtime) return;
      displayedIDs.current = [];
      const request = requests.begin("messages");
      setState((current) => ({ ...current, state: "loading", error: null }));
      try {
        const filter = token ? `&token_id=${encodeURIComponent(token)}` : "";
        const data = await apiGet(`/api/messages?runtime_id=${runtime}${filter}`, { signal: request.signal });
        if (!request.isCurrent()) return;
        setState({ state: "ready", data: runtimeMessagesResponse(data), error: null });
      } catch (error) {
        if (!request.isCurrent()) return;
        setState({ state: "error", data: [], error: errorMessage(error, "Could not load messages.") });
      } finally {
        request.complete();
      }
    },
    [requests, runtimeID],
  );

  const load = useCallback(() => loadFor(tokenID), [loadFor, tokenID]);
  const changeToken = useCallback(
    (token: string) => {
      setSendError(null);
      setTokenID(token);
      if (isOpen) void loadFor(token);
    },
    [isOpen, loadFor],
  );

  const open = useCallback(
    function openMessages(preferredTokenID: string | number = "", runtime = selectedRuntime) {
      if (handlers.current.open !== openMessages) return;
      displayedIDs.current = [];
      requests.invalidate("mark-read");
      const profile = runtime && runtime !== selectedRuntime && preferredTokenID ? { id: runtime, token: Number(preferredTokenID) } : null;
      const candidates = conversationOptions(
        activeTokenOptions.filter((t) => isActiveToken(t)),
        selectedUnreadMessages,
        profile,
      );
      const preferred = [preferredTokenID, ...selectedUnreadMessages.map((message) => message.token_id), tokenID];
      const next = preferred.map((id) => candidates.find((t) => String(t.id) === String(id))).find(Boolean) ?? candidates[0];
      const value = next ? String(next.id) : "";
      if (runtime !== runtimeID) {
        setState(idleState);
        setSendError(null);
      }
      setOtherProfile(profile);
      setTokenID(value);
      setOpen(true);
      void loadFor(value, runtime);
    },
    [activeTokenOptions, loadFor, requests, selectedUnreadMessages, tokenID, selectedRuntime, runtimeID],
  );

  const recordDisplayed = useCallback(
    (messageIDs: readonly number[]) => {
      if (!isOpen || state.state !== "ready") {
        displayedIDs.current = [];
        return;
      }
      const rendered = new Set(messageIDs);
      displayedIDs.current = state.data
        .filter(
          (message) =>
            rendered.has(message.id) &&
            (!tokenID || String(message.token_id) === tokenID) &&
            message.direction === "ai_to_user" &&
            !message.consumed_at,
        )
        .map((message) => message.id);
    },
    [isOpen, state, tokenID],
  );

  const close = useCallback(
    function closeMessages() {
      if (handlers.current.close !== closeMessages) return;
      const messageIDs = displayedIDs.current;
      displayedIDs.current = [];
      requests.invalidate("messages");
      requests.invalidate("send");
      setOpen(false);
      if (!runtimeID || messageIDs.length === 0) return;
      const request = requests.begin("mark-read");
      void markRuntimeMessagesRead(Number(runtimeID), messageIDs)
        .catch((error) => {
          if (request.isCurrent())
            setState((current) => ({ ...current, state: "error", error: errorMessage(error, "Could not mark messages read.") }));
        })
        .finally(request.complete);
    },
    [markRuntimeMessagesRead, requests, runtimeID],
  );

  const updateText = useCallback((value: string) => {
    draftRevision.current += 1;
    setText(value);
  }, []);

  const submit = useCallback(
    async function submitMessage(event: Pick<FormEvent<HTMLFormElement>, "preventDefault">) {
      event.preventDefault();
      if (
        sendOwner.current ||
        handlers.current.submit !== submitMessage ||
        !runtimeID ||
        !text.trim() ||
        !tokenID ||
        !selectedToken ||
        selectedToken.readOnly ||
        !isActiveToken(selectedToken)
      )
        return;
      const submittedDraftRevision = draftRevision.current;
      const request = requests.begin("send");
      const owner = Symbol();
      sendOwner.current = owner;
      setSendError(null);
      setSending(true);
      setState((current) => ({ ...current, error: null }));
      try {
        await apiPost(
          "/api/messages",
          {
            token_id: Number(tokenID),
            runtime_id: Number(runtimeID),
            session_id: selectedSessionLive ? (selectedSession.id ?? null) : null,
            direction: "user_to_ai",
            message: text,
          },
          { signal: request.signal },
        );
        if (!request.isCurrent()) return;
        if (draftRevision.current === submittedDraftRevision) setText("");
        await Promise.allSettled([handlers.current.load?.(), loadMessages()]);
      } catch (error) {
        if (!request.isCurrent()) return;
        setSendError(errorMessage(error, "Could not send message."));
      } finally {
        if (sendOwner.current === owner) {
          sendOwner.current = null;
          setSending(false);
        }
        request.complete();
      }
    },
    [loadMessages, requests, runtimeID, selectedSession.id, selectedSessionLive, selectedToken, text, tokenID],
  );

  // Only handlers from the committed view may change selection or dispatch.
  useLayoutEffect(() => {
    handlers.current = { open, submit, close, load };
    return () => {
      handlers.current = {};
    };
  }, [open, submit, close, load]);

  const visibleState: MessageState = sending
    ? { ...state, state: "sending" }
    : sendError
      ? { ...state, state: "error", error: sendError }
      : state;
  return {
    close,
    tokens: options,
    target: otherProfile ? { id: otherProfile.id, name: `Runtime #${otherProfile.id}` } : selectedRuntimeTarget,
    isOpen,
    load,
    open,
    recordDisplayed,
    setText: updateText,
    setTokenID: changeToken,
    state: visibleState,
    submit,
    text,
    tokenID,
  };
}

function conversationOptions(active: Props["selectedTokenOptions"], unread: UnreadGroup[], profile: { token: number } | null) {
  const tokens: (Props["selectedTokenOptions"][number] & { readOnly?: boolean })[] = profile ? [] : [...active];
  const seen = new Set(tokens.map((t) => t.id));
  for (const id of profile ? [profile.token] : unread.map((item) => item.token_id)) {
    if (seen.has(id)) continue;
    tokens.push({ id, name: `Token #${id} (read only)`, readOnly: true });
    seen.add(id);
  }
  return tokens;
}
