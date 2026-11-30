import { useEffect, useState } from "react";
import { apiPost, currentWorkspaceBinding } from "../../../../lib/api";
import { errorMessage } from "../../../../lib/errors";
import { useRequestGuard } from "../../../../lib/request-guard";
import { mailOAuthSignature } from "../oauth/contracts";
import { folderInventory, folderTargetSignature } from "./contracts";
import type { MailFolder } from "./contracts";
import type { MailProfileForm } from "../form-types";

type DiscoveryState = {
  owner: string;
  status: "idle" | "loading" | "ready" | "error";
  folders: MailFolder[];
  truncated: boolean;
  error: string;
};
const emptyState: Omit<DiscoveryState, "owner"> = { status: "idle", folders: [], truncated: false, error: "" };

export function useFolderDiscovery(form: MailProfileForm) {
  const signature = mailOAuthSignature(form);
  const hasUnsavedSecret = Boolean(form.imap_username || form.imap_password || form.oauth_client_secret);
  const saved = Boolean(
    Number.isSafeInteger(form.oauth_target_id) &&
    Number(form.oauth_target_id) > 0 &&
    Number.isSafeInteger(form.oauth_profile_id) &&
    Number(form.oauth_profile_id) > 0 &&
    form.oauth_saved_signature === signature &&
    !hasUnsavedSecret &&
    (!form.folder_saved_target_signature || form.folder_saved_target_signature === folderTargetSignature(form)),
  );
  const workspace = saved ? currentWorkspaceBinding() : undefined;
  const identity = JSON.stringify([workspace, form.oauth_target_id, form.oauth_profile_id, signature, saved]);
  const guard = useRequestGuard(identity);
  const [state, setState] = useState<DiscoveryState>({ ...emptyState, owner: identity });
  useEffect(() => setState({ ...emptyState, owner: identity }), [identity]);

  async function load() {
    if (!saved) return;
    const owner = guard.begin("folder-discovery");
    setState({ ...emptyState, owner: identity, status: "loading" });
    try {
      const result = await apiPost(
        `/api/connector-targets/${form.oauth_target_id}/operations/discover-folders`,
        { profile_id: String(form.oauth_profile_id), input: {} },
        { workspaceBinding: workspace, signal: owner.signal },
      );
      if (owner.isCurrent()) setState({ owner: identity, status: "ready", ...folderInventory(result), error: "" });
    } catch (error) {
      if (owner.isCurrent())
        setState({ ...emptyState, owner: identity, status: "error", error: errorMessage(error, "Mailbox folder discovery failed.") });
    } finally {
      owner.complete();
    }
  }

  return { saved, state: state.owner === identity ? state : { ...emptyState, owner: identity }, load };
}
