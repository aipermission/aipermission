import { useCallback, useRef, useState } from "react";
import { apiGet, apiPut } from "./api";
import { useRequestGuard } from "./request-guard";
import { tokenActionPermissionSnapshot } from "./gateway-contracts/security-contracts";
import type { TokenActionPermission } from "./gateway-contracts/security-contracts";
import type { components } from "../../types/generated-openapi";
import {
  connectorActionsResponse as connectorActions,
  type ConnectorPermissionAction,
} from "./gateway-contracts/connector-catalog-contract";
export type { ConnectorPermissionAction } from "./gateway-contracts/connector-catalog-contract";

type Token = { id: number };
type Target = {
  id?: number;
  target_id?: number;
  connector_kind?: string;
  profile_id?: number;
  profiles?: { id: number }[];
};
type Action = ConnectorPermissionAction;
type PermissionInput = components["schemas"]["ConnectorPermissionInput"];

export type PermissionState = {
  state: "idle" | "loading" | "ready" | "error";
  data: Record<number, TokenActionPermission[]>;
  failedTokenIDs?: number[];
  revisionsByToken: Record<number, string>;
  actionsByTargetRef: Record<string, Action[]>;
  error: string | null;
};

const emptyState: PermissionState = {
  state: "idle",
  data: {},
  revisionsByToken: {},
  actionsByTargetRef: {},
  error: null,
};

export function useConnectorPermissions(initialTokens: Token[] = []) {
  const [permissionState, setPermissionState] = useState<PermissionState>(emptyState);
  const permissionRevisionRef = useRef(0);
  const serverRevisionsRef = useRef<Record<number, string>>({});
  const requestGuard = useRequestGuard("connector-permissions");

  const loadAllConnectorPermissions = useCallback(
    async (tokenItems: Token[] = initialTokens, { requireCurrent = false }: { requireCurrent?: boolean } = {}) => {
      const request = requestGuard.begin("permissions:load");
      const revision = permissionRevisionRef.current;
      if (tokenItems.length === 0) {
        if (request.isCurrent()) {
          serverRevisionsRef.current = {};
          setPermissionState((current) => ({
            ...current,
            state: "ready",
            data: {},
            failedTokenIDs: [],
            revisionsByToken: {},
            error: null,
          }));
        }
        request.complete();
        return {};
      }
      setPermissionState((current) => ({ ...current, state: "loading", error: null }));
      try {
        const results = await Promise.allSettled(
          tokenItems.map(async ({ id }) =>
            tokenActionPermissionSnapshot(await apiGet(`/api/tokens/${id}/connector-permissions`, { signal: request.signal })),
          ),
        );
        if (!request.isCurrent() || revision !== permissionRevisionRef.current) {
          if (requireCurrent) throw new Error("Permission refresh was superseded before it could be applied.");
          return {};
        }
        const data: PermissionState["data"] = {};
        const revisionsByToken: PermissionState["revisionsByToken"] = {};
        const failedTokenIDs: number[] = [];
        let error: Error | null = null;
        for (const [index, result] of results.entries()) {
          const id = tokenItems[index].id;
          if (result.status === "fulfilled") {
            data[id] = result.value.items;
            revisionsByToken[id] = result.value.revision;
          } else {
            failedTokenIDs.push(id);
            error ??= result.reason instanceof Error ? result.reason : new Error("Failed to load connector permissions.");
            if (serverRevisionsRef.current[id]) revisionsByToken[id] = serverRevisionsRef.current[id];
          }
        }
        serverRevisionsRef.current = revisionsByToken;
        setPermissionState((current) => {
          const retained = { ...data };
          for (const id of failedTokenIDs) if (current.data[id]) retained[id] = current.data[id];
          return {
            ...current,
            state: error ? "error" : "ready",
            data: retained,
            revisionsByToken,
            failedTokenIDs,
            error: error?.message ?? null,
          };
        });
        if (error && requireCurrent) throw error;
        return data;
      } finally {
        request.complete();
      }
    },
    [initialTokens, requestGuard],
  );

  const loadConnectorActions = useCallback(
    async (targetOrKind: Target | string | null | undefined): Promise<Action[]> => {
      if (!targetOrKind) return [];
      setPermissionState((current) => ({ ...current, error: null }));
      let request = null;
      try {
        if (typeof targetOrKind === "object") {
          const target = targetOrKind;
          const targetID = target.target_id || target.id;
          const profileID = target.profile_id || (target.profiles?.length === 1 ? target.profiles[0]?.id : "");
          if (!targetID || !profileID) return [];
          const cacheKey = connectorActionCacheKey(target, profileID);
          request = requestGuard.begin(`actions:${cacheKey}`);
          const result = await apiGet(`/api/connector-targets/${targetID}/profiles/${profileID}/actions`, { signal: request.signal });
          if (!request.isCurrent()) return [];
          const actions = connectorActions(result);
          setPermissionState((current) => ({
            ...current,
            actionsByTargetRef: {
              ...current.actionsByTargetRef,
              [cacheKey]: actions,
            },
            error: null,
          }));
          return actions;
        }
        return [];
      } catch (error) {
        if (request && !request.isCurrent()) return [];
        setPermissionState((current) => ({
          ...current,
          state: "error",
          error: error instanceof Error ? error.message : "Failed to load connector actions.",
        }));
        return [];
      } finally {
        request?.complete();
      }
    },
    [requestGuard],
  );

  const replaceTokenConnectorPermissions = useCallback(
    async (tokenID: number, permissions: PermissionInput[]) => {
      permissionRevisionRef.current += 1;
      requestGuard.invalidate("permissions:load");
      const request = requestGuard.begin(`permissions:write:${tokenID}`);
      try {
        const expectedRevision = serverRevisionsRef.current[tokenID] || "";
        const response = await apiPut(
          `/api/tokens/${tokenID}/connector-permissions`,
          { permissions: permissions.map(permissionInput), expected_revision: expectedRevision },
          { signal: request.signal },
        );
        if (!request.isCurrent()) return [];
        const result = tokenActionPermissionSnapshot(response);
        const items = result.items;
        serverRevisionsRef.current = { ...serverRevisionsRef.current, [tokenID]: result.revision };
        setPermissionState((current) => ({
          ...current,
          state: "ready",
          failedTokenIDs: current.failedTokenIDs?.filter((id) => id !== tokenID),
          data: {
            ...current.data,
            [tokenID]: items,
          },
          revisionsByToken: {
            ...current.revisionsByToken,
            [tokenID]: result.revision,
          },
          error: null,
        }));
        return items;
      } catch (error) {
        if (!request.isCurrent()) return [];
        setPermissionState((current) => ({
          ...current,
          state: "error",
          error: error instanceof Error ? error.message : "Failed to update connector permissions.",
        }));
        throw error;
      } finally {
        if (request.isCurrent()) {
          permissionRevisionRef.current += 1;
          requestGuard.invalidate("permissions:load");
        }
        request.complete();
      }
    },
    [requestGuard],
  );

  return {
    connectorPermissionState: permissionState,
    loadAllConnectorPermissions,
    loadConnectorActions,
    replaceTokenConnectorPermissions,
  };
}

export function connectorActionCacheKey(target: Target | null | undefined, profileID: number | string | null | undefined): string {
  const targetID = target?.target_id || target?.id || "";
  const kind = target?.connector_kind || "connector";
  return `${kind}:${targetID}:${profileID || ""}`;
}

function permissionInput(permission: PermissionInput): PermissionInput {
  return {
    target_id: permission.target_id,
    profile_id: permission.profile_id,
    action_name: permission.action_name,
    execution_rule: permission.execution_rule,
    expires_at: permission.expires_at || undefined,
  };
}
