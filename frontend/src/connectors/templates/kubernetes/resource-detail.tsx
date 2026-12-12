import { LoaderCircle } from "lucide-react";
import { TerminalBlock } from "../../../components/ui/terminal-block";
import { connectorActionBusy } from "../_shared/action-state";
import { HighlightedText } from "../_shared/highlighted-text";
import { ConnectorResultHeader, RawDataSection } from "../_shared/result-sections";
import { resourceSubtitle } from "./helpers";
import type { ConnectorActionResponse } from "../../../lib/gateway-contracts/security-contracts";
import type { KubernetesResource, KubernetesResourceKind } from "./resource-types";
import type { KubernetesTarget } from "./form-types";

interface KubernetesResourceDetailProps {
  tab: KubernetesResourceKind;
  resource: KubernetesResource | null;
  detail: Pick<ConnectorActionResponse, "output"> | null;
  logs: string;
  search: string;
  onSearch: (_search: string) => void;
  inputClass: string;
  mutedClass: string;
}

export function KubernetesResourceDetail({
  tab,
  resource,
  detail,
  logs,
  search,
  onSearch,
  inputClass,
  mutedClass,
}: KubernetesResourceDetailProps) {
  if (!resource) {
    return (
      <div className={`grid h-full min-h-0 place-items-center rounded-lg border border-dashed p-8 text-center text-sm ${mutedClass}`}>
        Select a Kubernetes resource to inspect metadata, logs, and raw JSON.
      </div>
    );
  }
  const output = detail?.output;
  const nestedResource = output && typeof output === "object" && "resource" in output ? output.resource : null;
  const rawResource = nestedResource || output || resource;
  const rawValue = JSON.stringify(rawResource || {}, null, 2);
  const topTitle = kubernetesTopTitle(tab);
  const topSubtitle = kubernetesTopSubtitle(tab, resource);
  const topCopyValue = tab === "pods" ? logs : kubernetesMetadataText(tab, resource);
  const showLogSurface = tab === "pods";
  return (
    <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,600px)_minmax(0,1fr)] overflow-hidden">
      <ConnectorResultHeader
        title={topTitle}
        subtitle={topSubtitle}
        copyValue={topCopyValue}
        search={search}
        onSearch={onSearch}
        inputClass={inputClass}
        searchPlaceholder={tab === "pods" ? "Search logs" : "Search metadata"}
      />
      {showLogSurface ? (
        <TerminalBlock className="h-full min-h-0 max-h-full overflow-auto whitespace-pre text-xs" surface="log">
          <HighlightedText text={logs || "Click Logs to load bounded pod logs for this pod."} query={search} />
        </TerminalBlock>
      ) : (
        <div className="min-h-0 overflow-auto rounded-md border border-stone-700 bg-[#1a1a1a] p-3">
          <KubernetesSummaryCards tab={tab} resource={resource} mutedClass={mutedClass} />
          {tab === "nodes" ? (
            <p className="mt-3 rounded-md border border-amber-700/50 bg-amber-950/30 p-3 text-xs text-amber-100">
              Kubernetes nodes do not expose pod-style logs through kubectl logs. Use metadata, conditions, and events for node
              investigation.
            </p>
          ) : null}
          {tab === "events" && resource.message ? (
            <TerminalBlock className="mt-3 min-h-32 text-xs" surface="dark">
              <HighlightedText text={resource.message} query={search} />
            </TerminalBlock>
          ) : null}
        </div>
      )}
      <RawDataSection
        title="Kubernetes raw data"
        value={rawValue}
        search={search}
        onSearch={onSearch}
        inputClass={inputClass}
        className="mt-3"
        blockClassName="mt-2 h-full"
      />
    </div>
  );
}

export function KubernetesHeaderStatus({ state, mutedClass }: { state: { state: string; error?: string }; mutedClass: string }) {
  if (connectorActionBusy(state)) {
    return (
      <p className="mt-1 flex min-h-4 items-center gap-1 truncate text-[11px] text-amber-500">
        <LoaderCircle className="h-3 w-3 shrink-0 animate-spin" />
        <span className="truncate">{state.state}</span>
      </p>
    );
  }
  if (state.state === "error" && state.error) {
    return <p className="mt-1 min-h-4 truncate text-[11px] text-red-500">{state.error}</p>;
  }
  return <p className={`mt-1 min-h-4 text-[11px] ${mutedClass}`}>&nbsp;</p>;
}

function kubernetesTopTitle(tab: KubernetesResourceKind) {
  if (tab === "pods") return "Pod logs";
  if (tab === "nodes") return "Node metadata";
  if (tab === "events") return "Event details";
  return "Resource metadata";
}

function kubernetesTopSubtitle(tab: KubernetesResourceKind, resource: KubernetesResource | null) {
  if (!resource) return "";
  if (tab === "pods") return `${resource.namespace}/${resource.name}`;
  if (tab === "nodes") return "Node logs are not available through kubectl logs.";
  if (tab === "events") return `${resource.namespace || "-"} · ${resource.object || "-"}`;
  return resourceSubtitle(tab, resource);
}

function kubernetesMetadataText(tab: KubernetesResourceKind, resource: KubernetesResource) {
  return summaryRows(tab, resource)
    .map((row) => `${row.label}: ${row.value || "-"}`)
    .join("\n");
}

function KubernetesSummaryCards({ tab, resource, mutedClass }: Pick<KubernetesResourceDetailProps, "tab" | "resource" | "mutedClass">) {
  if (!resource) {
    return <p className={`text-sm ${mutedClass}`}>No resource selected.</p>;
  }
  const rows = summaryRows(tab, resource);
  return (
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {rows.map((row) => (
        <div key={row.label} className="rounded-md border border-stone-700/40 p-2">
          <p className={`text-[11px] uppercase ${mutedClass}`}>{row.label}</p>
          <p className="truncate text-sm font-semibold" title={String(row.value || "-")}>
            {row.value || "-"}
          </p>
        </div>
      ))}
    </div>
  );
}

export function KubernetesFooter({
  target,
  borderClass,
  mutedClass,
}: {
  target: Pick<KubernetesTarget, "config">;
  borderClass: string;
  mutedClass: string;
}) {
  return (
    <div className={`flex min-h-9 items-center justify-between border-t px-4 py-2 text-xs ${borderClass} ${mutedClass}`}>
      <span>Kubernetes transport</span>
      <span className="font-mono">{target.config?.transport_target_ref || "no transport"}</span>
    </div>
  );
}

function summaryRows(tab: KubernetesResourceKind, resource: KubernetesResource) {
  if (tab === "workloads")
    return [
      { label: "Kind", value: resource.kind },
      { label: "Namespace", value: resource.namespace },
      { label: "Ready", value: resource.ready },
      { label: "Image", value: resource.image },
    ];
  if (tab === "pods")
    return [
      { label: "Namespace", value: resource.namespace },
      { label: "Phase", value: resource.phase },
      { label: "Ready", value: resource.ready },
      { label: "Restarts", value: resource.restarts },
    ];
  if (tab === "services")
    return [
      { label: "Namespace", value: resource.namespace },
      { label: "Type", value: resource.type },
      { label: "Cluster IP", value: resource.cluster_ip },
      { label: "Ports", value: resource.ports },
    ];
  if (tab === "ingress")
    return [
      { label: "Namespace", value: resource.namespace },
      { label: "Class", value: resource.class },
      { label: "Hosts", value: resource.hosts },
      { label: "Paths", value: resource.paths },
      { label: "Age", value: resource.age },
    ];
  if (tab === "nodes")
    return [
      { label: "Name", value: resource.name },
      { label: "Ready", value: resource.ready },
      { label: "Roles", value: resource.roles },
      { label: "Version", value: resource.version },
    ];
  return [
    { label: "Type", value: resource.type },
    { label: "Reason", value: resource.reason },
    { label: "Object", value: resource.object },
    { label: "Count", value: resource.count },
  ];
}
