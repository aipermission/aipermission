import type { ComponentType } from "react";
import type { ConsoleToolbarSlotProps, ConsoleWorkspaceSlotProps } from "../../components/console/console-workspace-types";
import type { ConnectorApproval } from "../../lib/gateway-contracts/security-contracts";

export type ConnectorApprovalPresentation = Readonly<{
  kind: string;
  Preview: ComponentType<{ approval: ConnectorApproval }>;
  canApprove: (_approval: ConnectorApproval) => boolean;
}>;

export interface ConsoleTemplateContract {
  Console: ComponentType<ConsoleWorkspaceSlotProps>;
  ToolbarActions?: ComponentType<ConsoleToolbarSlotProps>;
  ApprovalPresentation?: ConnectorApprovalPresentation;
  [slot: string]: unknown;
}
