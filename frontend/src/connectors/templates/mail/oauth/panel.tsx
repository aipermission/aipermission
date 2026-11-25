import { useEffect, useEffectEvent, useState } from "react";
import { LogIn, RefreshCcw, Unplug } from "lucide-react";
import { Button } from "../../../../components/ui/button";
import { Notice } from "../../../../components/ui/notice";
import { apiPost, currentWorkspaceBinding } from "../../../../lib/api";
import { errorMessage } from "../../../../lib/errors";
import { useRequestGuard } from "../../../../lib/request-guard";
import { mailOAuthAuthorization, mailOAuthPendingKey, mailOAuthSignature, mailOAuthStatus } from "./contracts";
import type { MailProfileForm } from "../form-types";

export function MailOAuthPanel({ form }: { form: MailProfileForm }) {
  const [state, setState] = useState({ status: "disconnected", pending: false, error: "" });
  const signature = mailOAuthSignature(form);
  const identity = `${form.oauth_target_id || ""}:${form.oauth_profile_id || ""}:${signature}`;
  const saved = Boolean(
    form.oauth_target_id && form.oauth_profile_id && form.oauth_saved_signature === signature && !form.oauth_client_secret,
  );
  const guard = useRequestGuard(`${identity}:${saved}`);
  const refreshStatus = useEffectEvent(() => {
    if (saved) void run("status", true);
  });

  useEffect(() => {
    setState({ status: "disconnected", pending: false, error: "" });
    refreshStatus();
  }, [identity, saved]);

  async function run(operation: "status" | "begin" | "disconnect", initial = false) {
    if (!saved || (state.pending && !initial)) return;
    const owner = guard.begin("oauth");
    const workspace = currentWorkspaceBinding();
    setState((value) => ({ ...value, pending: true, error: "" }));
    try {
      const result = await apiPost(
        `/api/connector-targets/${form.oauth_target_id}/operations/oauth-${operation}`,
        { profile_id: String(form.oauth_profile_id), input: {} },
        { workspaceBinding: workspace, signal: owner.signal },
      );
      if (!owner.isCurrent()) return;
      if (operation === "begin") {
        const authorization = mailOAuthAuthorization(result, form.auth_provider || "", form.oauth_client_id || "", window.location.origin);
        sessionStorage.setItem(
          mailOAuthPendingKey,
          JSON.stringify({
            targetID: form.oauth_target_id,
            profileID: form.oauth_profile_id,
            state: authorization.state,
            expiresAt: authorization.expiry,
            workspace,
          }),
        );
        window.location.assign(authorization.url);
      } else {
        setState({ status: mailOAuthStatus(result), pending: false, error: "" });
      }
    } catch (error) {
      if (owner.isCurrent()) setState((value) => ({ ...value, pending: false, error: errorMessage(error, "Mail OAuth request failed.") }));
    } finally {
      owner.complete();
    }
  }

  return (
    <div className="grid gap-3">
      {!saved ? <Notice>Save this mailbox profile, then reopen Edit to connect the saved account.</Notice> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={() => void run("begin")} disabled={!saved || state.pending}>
          <LogIn className="h-4 w-4" />
          {form.auth_provider === "google" ? "Connect with Google" : "Connect with Microsoft"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => void run("status")}
          disabled={!saved || state.pending}
          title="Refresh connection status"
          aria-label="Refresh connection status"
        >
          <RefreshCcw className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => void run("disconnect")}
          disabled={!saved || state.pending}
          title="Disconnect mailbox OAuth"
          aria-label="Disconnect mailbox OAuth"
        >
          <Unplug className="h-4 w-4" />
        </Button>
        <span className="text-xs text-stone-500">{state.pending ? "Connecting..." : state.status}</span>
      </div>
      {state.error ? <Notice tone="bad">{state.error}</Notice> : null}
    </div>
  );
}
