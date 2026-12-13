package api

//go:generate go run ../../cmd/openapi -routes httptransport/routes.go -output ../../../docs/api/openapi.json -frontend-output ../../../frontend/src/lib/gateway-contracts/generated-connector-contract.ts -mcp-output ../../../packages/mcp/src/generated-connector-contract.js

import (
	"net/http"

	"github.com/aipermission/aipermission/backend/internal/api/httptransport"
	gatewayaccesshttp "github.com/aipermission/aipermission/backend/internal/gatewayaccess/httpowner"
	connectorapi "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi"
	gatewayinfra "github.com/aipermission/aipermission/backend/internal/gatewayinfrastructure"
	gatewayoperations "github.com/aipermission/aipermission/backend/internal/gatewayoperations"
)

type mcpHandlers struct{ *Server }
type diagnosticsHandlers struct{ *Server }

func (s *Server) routes() {
	observation := s.observationOwner.ObservationHTTPHandlers(s.activeRuntimeOrLocked)
	backup := s.backupApplication().HTTPHandlers()
	connectorManagement := s.connectorManagementApplication()
	connectorHTTP := connectorManagement.HTTPHandlers()
	mcp := mcpHandlers{s}
	commandHTTP := s.commands.HTTPHandlers(gatewayoperations.CommandScopeProviders{
		Bulk: s.bulkCommandHTTPScope, Requests: s.commandRequestHTTPScope,
	})
	accessHTTP := s.accessOwner.HTTPHandlers(s.access, gatewayaccesshttp.Factory{}, gatewayinfra.AccessHTTPDependencies{
		Active: s.activeRuntimeOrLocked, TokenAccess: s.accessControlPorts,
		MCPRuntime: s.mcpRuntimePorts, MCPRead: mcp.mcpConnectorReadPorts,
		MCPAction: mcp.mcpConnectorActionPorts,
	})
	vaultHTTP := s.vaultOwner.HTTPHandlers(s.vaultApplication(), gatewayinfra.VaultHTTPDependencies{
		Active: s.activeRuntimeOrLocked, RuntimePorts: s.vaultRuntimePorts,
		ProjectPorts: s.projectPorts, MCP: mcp.mcpVaultPorts,
	})

	httptransport.Register(s.mux, httptransport.Dependencies{
		Health: httptransport.Health, Status: s.status, Diagnostics: (diagnosticsHandlers{s}).download,
		Security:    accessHTTP.Security,
		Retention:   observation.Retention,
		Maintenance: gatewayoperations.NewMaintenanceHTTPHandlers(s.maintenanceConsoleHTTPScope),
		Workspaces:  s.workspaceLifecycleHTTPHandlers(),

		Credentials:     connectorManagement.CredentialResources(),
		TokenAccess:     accessHTTP.TokenAccess,
		TargetOperation: connectorHTTP.TargetOperation.Run,

		Backup: httptransport.Backup{
			Download: httptransport.Handler(backup.Download), Import: httptransport.Handler(backup.Import),
			RestoreRemote: httptransport.Handler(backup.RestoreRemote), RestoreProvider: httptransport.Handler(backup.RestoreProvider),
		},
		TransientBackup: backup.Transient, BackupProviders: backup.Providers,

		Console:            connectorapi.NewLiveConsoleHTTPHandlers(s.consoleSessionHTTPScope),
		BulkConsole:        commandHTTP.Bulk,
		CommandRequests:    commandHTTP.Requests,
		ConnectorApprovals: connectorHTTP.Approvals,
		LocalActions:       s.localConnectorActionHTTP(),
		History:            observation.History,

		Projects: vaultHTTP.Projects, VaultItems: vaultHTTP.ProjectVault, VaultApprovals: vaultHTTP.VaultApprovals,
		FileTransfers: s.fileTransferHTTPHandlers(),

		ConnectorQueries:  connectorHTTP.Queries,
		CombinedMutations: connectorHTTP.CombinedMutations,
		TargetMutations:   connectorHTTP.TargetMutations,
		HostPing:          connectorHTTP.HostPing,
		TestTarget:        connectorHTTP.TargetDraft.Test,
		DeleteTarget:      connectorHTTP.TargetDelete.Delete,
		ProfileMutations:  connectorHTTP.ProfileMutations,
		ProfileProvision:  connectorHTTP.ProfileProvision,
		ProfileBackup:     connectorHTTP.ProfileBackup,
		ProfileDelete:     connectorHTTP.ProfileDelete,
		ProfileTest:       connectorHTTP.ProfileTest,

		Messages: gatewayoperations.NewMessageHTTPHandlers(s.messageQueueScope), Audit: observation.Audit,
		MCPRuntime:          accessHTTP.MCPRuntime,
		MCPConnectorReads:   accessHTTP.MCPConnectorReads,
		MCPConnectorActions: accessHTTP.MCPConnectorActions,
		MCPVaultActions:     vaultHTTP.MCPVault,
		AdapterRoutes:       connectorAdapterRoutes(s),
	})
}

func (s *Server) status(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"service": "aipermission", "status": "running",
		"audit":  s.observationOwner.ObservationHealthSnapshot(r.Context(), s.activeRuntime()),
		"config": s.config.PublicStatusMinimal(),
		"features": []string{
			"local-docker-runtime", "react-dashboard", "sqlcipher-sqlite-storage", "database-unlock-screen",
			"encrypted-vault", "credential-management", "connector-target-management", "api-token-management",
			"connector-action-permissions", "persistent-console-sessions", "local-node-mcp-bridge",
			"encrypted-backup-restore", "mcp-gateway",
		},
	})
}
