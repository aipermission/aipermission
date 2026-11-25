import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { apiPost, currentWorkspaceBinding } from "../../../../lib/api";
import { errorMessage } from "../../../../lib/errors";
import { Notice } from "../../../../components/ui/notice";
import { Button } from "../../../../components/ui/button";
import { consumeMailOAuthPending, type MailOAuthCallback } from "./callback-state";
import { mailOAuthStatus } from "./contracts";

export function MailOAuthCallbackPage({
  callback,
  ready,
  unavailable,
}: {
  callback: MailOAuthCallback;
  ready: boolean;
  unavailable: boolean;
}) {
  const completion = useRef<Promise<string> | null>(null);
  const [state, setState] = useState({ status: "pending", error: "" });
  useEffect(() => {
    if (!ready) return;
    let current = true;
    if (!completion.current) completion.current = complete(callback);
    void completion.current.then(
      () => {
        if (current) setState({ status: "connected", error: "" });
      },
      (error: unknown) => {
        if (current)
          setState({
            status: "error",
            error: errorMessage(error, "Mail connection could not be confirmed. Check connection status before starting sign-in again."),
          });
      },
    );
    return () => {
      current = false;
    };
  }, [ready, callback]);
  return (
    <main className="mx-auto grid w-full max-w-xl gap-4 px-6 py-12">
      <h1 className="text-lg font-semibold">Mail account connection</h1>
      {unavailable ? (
        <Notice tone="bad">The original database session is no longer available. Unlock AIPermission and start sign-in again.</Notice>
      ) : state.status === "connected" ? (
        <Notice tone="good">Mailbox connected.</Notice>
      ) : state.error ? (
        <Notice tone="bad">{state.error}</Notice>
      ) : (
        <Notice>Completing mailbox authorization...</Notice>
      )}
      <Button type="button" variant="outline" onClick={() => window.location.replace("/connectors")}>
        <ArrowLeft className="h-4 w-4" />
        Return to connectors
      </Button>
    </main>
  );
}

async function complete(callback: MailOAuthCallback) {
  const workspace = currentWorkspaceBinding();
  const pending = consumeMailOAuthPending(callback, workspace);
  const result = await apiPost(
    `/api/connector-targets/${pending.targetID}/operations/oauth-finish`,
    { profile_id: String(pending.profileID), input: { code: callback.code, state: callback.state } },
    { workspaceBinding: workspace },
  );
  const status = mailOAuthStatus(result);
  if (status !== "connected") throw new Error("Mail connection was not confirmed.");
  return status;
}
