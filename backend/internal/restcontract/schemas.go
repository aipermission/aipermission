package restcontract

import (
	"fmt"
	"maps"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/connectortargets"
)

type operationContract struct {
	StatusCode          string
	RequestSchema       map[string]any
	ResponseSchema      map[string]any
	AdditionalResponses map[string]map[string]any
	ResponseHeaders     map[string]map[string]map[string]any
}

func sharedSchemas() map[string]any {
	stringMap := objectSchema(map[string]any{}, nil)
	stringMap["additionalProperties"] = true
	schemas := map[string]any{
		"Error": objectSchema(map[string]any{
			"error": stringSchema(),
			"code":  stringSchema(),
		}, []string{"error"}),
		"ConnectorActionBackpressure": objectSchema(map[string]any{
			"error": nonBlankStringSchema(),
			"code":  enumSchema("connector_action_backpressure"),
		}, []string{"error", "code"}),
		"ConnectorActionDefinition": connectorActionDefinitionSchema(stringMap),
		"ConnectorCredentialProfile": objectSchema(map[string]any{
			"id":                      integerSchema(),
			"target_id":               integerSchema(),
			"ref":                     stringSchema(),
			"connector_kind":          stringSchema(),
			"kind":                    stringSchema(),
			"label":                   stringSchema(),
			"public":                  stringMap,
			"risk_label":              stringSchema(),
			"actions":                 arraySchema(refSchema("ConnectorActionDefinition")),
			"runtime_id":              integerSchema(),
			"transfer_runtime_id":     integerSchema(),
			"vault_session_supported": boolSchema(),
			"created_at":              dateTimeSchema(),
			"updated_at":              dateTimeSchema(),
		}, []string{"id", "target_id", "connector_kind", "kind", "label", "vault_session_supported", "created_at", "updated_at"}),
		"ConnectorTarget": objectSchema(map[string]any{
			"id":             integerSchema(),
			"project_id":     integerSchema(),
			"project_name":   stringSchema(),
			"project_slug":   stringSchema(),
			"ref":            stringSchema(),
			"connector_kind": stringSchema(),
			"name":           stringSchema(),
			"config":         stringMap,
			"status":         stringSchema(),
			"created_at":     dateTimeSchema(),
			"updated_at":     dateTimeSchema(),
			"profiles":       arraySchema(refSchema("ConnectorCredentialProfile")),
		}, []string{"id", "project_id", "project_name", "project_slug", "connector_kind", "name", "status", "created_at", "updated_at"}),
		"TargetProfile": objectSchema(map[string]any{
			"ref":                 stringSchema(),
			"project_id":          integerSchema(),
			"project_name":        stringSchema(),
			"project_slug":        stringSchema(),
			"connector_kind":      stringSchema(),
			"target_id":           integerSchema(),
			"target_name":         stringSchema(),
			"profile_id":          integerSchema(),
			"profile_kind":        stringSchema(),
			"profile_label":       stringSchema(),
			"runtime_id":          integerSchema(),
			"transfer_runtime_id": integerSchema(),
			"config":              stringMap,
			"public":              stringMap,
			"status":              stringSchema(),
			"created_at":          dateTimeSchema(),
			"updated_at":          dateTimeSchema(),
		}, []string{"ref", "project_id", "project_name", "project_slug", "connector_kind", "target_id", "target_name", "profile_id", "profile_kind", "profile_label", "status", "created_at", "updated_at"}),
		"ConnectorActionApprovalSummary": connectorActionApprovalSchema(false),
		"ConnectorActionApprovalDetail":  connectorActionApprovalSchema(true),
		"ApprovalDecisionRequest": objectSchema(map[string]any{
			"user_note":             stringSchema(),
			"approval_context_hash": nonBlankStringSchema(),
		}, []string{"approval_context_hash"}),
		"VaultSessionItem":         vaultSessionItemSchema(),
		"VaultApprovalContext":     vaultApprovalContextSchema(),
		"SecuritySettingsDocument": securitySettingsSchema("revision"),
		"SecuritySettingsUpdate":   securitySettingsUpdateSchema(),
		"VaultGeneratedItem": objectSchema(map[string]any{
			"vault_ref":         nonBlankStringSchema(),
			"item_id":           integerSchema(),
			"project_id":        integerSchema(),
			"name":              nonBlankStringSchema(),
			"secret_type":       nonBlankStringSchema(),
			"status":            nonBlankStringSchema(),
			"expires_at":        stringSchema(),
			"value_version":     integerSchema(),
			"metadata_revision": integerSchema(),
		}, []string{
			"vault_ref", "item_id", "project_id", "name", "secret_type", "status", "expires_at", "value_version", "metadata_revision",
		}),
		"VaultGeneratedOutput": objectSchema(map[string]any{
			"item":            refSchema("VaultGeneratedItem"),
			"secret_returned": map[string]any{"type": "boolean", "const": false},
		}, []string{"item", "secret_returned"}),
		"VaultSessionOutput": objectSchema(map[string]any{
			"session_id":         integerSchema(),
			"session_generation": integerSchema(),
			"runtime_id":         integerSchema(),
			"status":             nonBlankStringSchema(),
			"environment_names":  arraySchema(stringSchema()),
			"expires_at":         dateTimeSchema(),
		}, []string{"session_id", "session_generation", "runtime_id", "status", "environment_names", "expires_at"}),
		"VaultActionOutput": map[string]any{"anyOf": []any{
			refSchema("VaultGeneratedOutput"),
			refSchema("VaultSessionOutput"),
		}},
		"VaultActionRequest": objectSchema(map[string]any{
			"id":                    integerSchema(),
			"token_id":              integerSchema(),
			"token_name":            stringSchema(),
			"project_id":            integerSchema(),
			"project_name":          stringSchema(),
			"project_slug":          stringSchema(),
			"runtime_id":            integerSchema(),
			"action_name":           stringSchema(),
			"source":                stringSchema(),
			"input":                 stringMap,
			"reason":                stringSchema(),
			"status":                enumSchema("approval_pending", "running", "completed", "failed", "declined", "stale", "canceled", "expired"),
			"approval_context":      refSchema("VaultApprovalContext"),
			"approval_context_hash": nonBlankStringSchema(),
			"idempotency_key":       stringSchema(),
			"error":                 stringSchema(),
			"output":                refSchema("VaultActionOutput"),
			"user_note":             stringSchema(),
			"created_at":            dateTimeSchema(),
			"expires_at":            dateTimeSchema(),
			"completed_at":          dateTimeSchema(),
			"updated_at":            dateTimeSchema(),
		}, []string{
			"id", "token_id", "token_name", "project_id", "project_name", "project_slug", "action_name", "source", "input", "reason",
			"status", "approval_context_hash", "idempotency_key", "created_at", "expires_at", "updated_at",
		}),
		"LocalConnectorActionRequest": objectSchema(map[string]any{
			"target_ref":      stringSchema(),
			"action_name":     stringSchema(),
			"input":           stringMap,
			"reason":          stringSchema(),
			"idempotency_key": stringSchema(),
		}, []string{"target_ref", "action_name"}),
		"ConnectorActionResponse": objectSchema(map[string]any{
			"status":              connectorActionStatusSchema(),
			"request_id":          integerSchema(),
			"target_ref":          stringSchema(),
			"target_name":         stringSchema(),
			"connector_kind":      stringSchema(),
			"profile_label":       stringSchema(),
			"action_name":         stringSchema(),
			"input":               stringMap,
			"output":              map[string]any{},
			"display_text":        stringSchema(),
			"error":               stringSchema(),
			"retry_policy":        retryPolicySchema(),
			"retry_after_seconds": integerSchema(),
			"assistant_hint":      stringSchema(),
			"output_withheld":     boolSchema(),
			"replayed":            boolSchema(),
		}, connectorActionResponseRequiredFields),
		"ConnectorActionOutcomeUnknown": objectSchema(map[string]any{
			"status":         enumSchema("outcome_unknown"),
			"code":           enumSchema("connector_action_persistence_unknown"),
			"request_id":     integerSchema(),
			"error":          stringSchema(),
			"assistant_hint": stringSchema(),
		}, []string{"status", "code", "request_id", "error", "assistant_hint"}),
		"HistoryEntry": historyEntrySchema(),
		"AuditEntry":   auditEntrySchema(),
		"HistoryPage":  cursorPageSchema(refSchema("HistoryEntry")),
		"AuditPage":    pageSchema(refSchema("AuditEntry")),
		"DiagnosticsConnector": objectSchema(map[string]any{
			"kind": stringSchema(), "version": stringSchema(),
		}, []string{"kind", "version"}),
		"DiagnosticsErrorSummary": objectSchema(map[string]any{
			"connector_kind": stringSchema(), "activity_type": stringSchema(), "status": stringSchema(),
			"category": stringSchema(), "count": integerSchema(), "latest_at": dateTimeSchema(),
		}, []string{"connector_kind", "activity_type", "status", "category", "count"}),
		"DiagnosticsReport":       diagnosticsReportSchema(),
		"ConnectorCapacityReport": capacityReportSchema(),
	}
	for name, schema := range permissionSchemas() {
		schemas[name] = schema
	}
	maps.Copy(schemas, consoleCapacitySchemas())
	return schemas
}

func vaultSessionItemSchema() map[string]any {
	return objectSchema(map[string]any{
		"item_id": integerSchema(), "name": nonBlankStringSchema(), "source_project_id": integerSchema(),
		"value_version": integerSchema(), "metadata_revision": integerSchema(), "replace_existing": boolSchema(),
		"binding_id": integerSchema(), "binding_revision": integerSchema(),
	}, []string{"item_id", "name", "source_project_id", "value_version", "metadata_revision", "replace_existing"})
}

func connectorActionDefinitionSchema(stringMap map[string]any) map[string]any {
	return objectSchema(map[string]any{
		"name":                   stringSchema(),
		"label":                  stringSchema(),
		"description":            stringSchema(),
		"category":               stringSchema(),
		"risk":                   enumSchema("read", "write", "destructive", "credential_sensitive"),
		"input_schema":           stringMap,
		"sensitive_input_fields": arraySchema(stringSchema()),
		"output_hint":            stringMap,
		"retry_policy":           retryPolicySchema(),
		"max_input_bytes":        map[string]any{"type": "integer", "minimum": 1, "maximum": connectors.MaximumActionInputBytes},
		"max_upload_bytes":       map[string]any{"type": "integer", "minimum": 1, "maximum": connectors.MaximumFileUploadBytes},
	}, []string{"name", "label", "description", "risk", "input_schema", "retry_policy", "max_input_bytes"})
}

func typedOperationContracts() map[Route]operationContract {
	return map[Route]operationContract{
		{Method: "POST", Path: "/api/messages/read"}:                                       messageReadContract(),
		{Method: "GET", Path: "/api/targets"}:                                              okContract(itemsSchema(refSchema("TargetProfile"))),
		{Method: "GET", Path: "/api/connector-targets"}:                                    okContract(itemsSchema(refSchema("ConnectorTarget"))),
		{Method: "GET", Path: "/api/connector-targets/{id}"}:                               okContract(refSchema("ConnectorTarget")),
		{Method: "GET", Path: "/api/connector-targets/{id}/profiles"}:                      okContract(itemsSchema(refSchema("ConnectorCredentialProfile"))),
		{Method: "GET", Path: "/api/connector-targets/{id}/profiles/{profile_id}/actions"}: okContract(itemsSchema(refSchema("ConnectorActionDefinition"))),
		{Method: "GET", Path: "/api/tokens/{id}/connector-permissions"}:                    okContract(refSchema("ConnectorPermissionsResponse")),
		{Method: "PUT", Path: "/api/tokens/{id}/connector-permissions"}: {
			StatusCode: "200", RequestSchema: refSchema("UpdateConnectorPermissionsRequest"), ResponseSchema: refSchema("ConnectorPermissionsResponse"),
			AdditionalResponses: map[string]map[string]any{"400": refSchema("Error"), "404": refSchema("Error"), "409": refSchema("Error")},
		},
		{Method: "GET", Path: "/api/tokens/{id}/project-scopes"}: okContract(refSchema("TokenProjectScopesResponse")),
		{Method: "PUT", Path: "/api/tokens/{id}/project-scopes"}: {
			StatusCode: "200", RequestSchema: refSchema("UpdateTokenProjectScopesRequest"), ResponseSchema: refSchema("TokenProjectScopesResponse"),
			AdditionalResponses: map[string]map[string]any{"400": refSchema("Error"), "404": refSchema("Error"), "409": refSchema("Error")},
		},
		{Method: "GET", Path: "/api/connector-action-approvals"}:      okContract(arraySchema(refSchema("ConnectorActionApprovalSummary"))),
		{Method: "GET", Path: "/api/connector-action-approvals/{id}"}: okContract(refSchema("ConnectorActionApprovalDetail")),
		{Method: "POST", Path: "/api/connector-action-approvals/{id}/run"}: {
			StatusCode:     "200",
			RequestSchema:  refSchema("ApprovalDecisionRequest"),
			ResponseSchema: refSchema("ConnectorActionApprovalSummary"),
			AdditionalResponses: map[string]map[string]any{
				"400": refSchema("Error"),
				"404": refSchema("Error"),
				"409": refSchema("Error"),
				"429": refSchema("ConnectorActionBackpressure"),
				"503": refSchema("ConnectorActionOutcomeUnknown"),
			},
			ResponseHeaders: map[string]map[string]map[string]any{
				"429": {
					"Retry-After": {
						"description": "Seconds before retrying after connector action capacity is exhausted.",
						"schema":      integerSchema(),
					},
				},
			},
		},
		{Method: "POST", Path: "/api/connector-action-approvals/{id}/decline"}: {
			StatusCode: "200", RequestSchema: refSchema("ApprovalDecisionRequest"),
			ResponseSchema: refSchema("ConnectorActionApprovalSummary"),
			AdditionalResponses: map[string]map[string]any{
				"400": refSchema("Error"), "404": refSchema("Error"), "409": refSchema("Error"),
			},
		},
		{Method: "GET", Path: "/api/history"}:                     okContract(refSchema("HistoryPage")),
		{Method: "GET", Path: "/api/history/{id}"}:                okContract(refSchema("HistoryEntry")),
		{Method: "GET", Path: "/api/audit-logs"}:                  okContract(refSchema("AuditPage")),
		{Method: "GET", Path: "/api/audit-logs/{id}"}:             okContract(refSchema("AuditEntry")),
		{Method: "GET", Path: "/api/settings/diagnostics"}:        okContract(refSchema("DiagnosticsReport")),
		{Method: "GET", Path: "/api/settings/connector-capacity"}: okContract(refSchema("ConnectorCapacityReport")),
		{Method: "GET", Path: "/api/console/capacity"}:            okContract(refSchema("ConsoleCapacityReport")),
		{Method: "GET", Path: "/api/settings/console-cleanup"}:    okContract(refSchema("ConsoleCleanupPolicy")),
		{Method: "PUT", Path: "/api/settings/console-cleanup"}:    {StatusCode: "200", RequestSchema: refSchema("ConsoleCleanupPolicy"), ResponseSchema: refSchema("ConsoleCleanupPolicy"), AdditionalResponses: map[string]map[string]any{"400": refSchema("Error"), "403": refSchema("Error")}},
		{Method: "POST", Path: "/api/console/capacity/close"}: {
			StatusCode: "200", RequestSchema: refSchema("ConsoleCapacityCloseRequest"), ResponseSchema: refSchema("ConsoleCapacityCloseResult"),
			AdditionalResponses: map[string]map[string]any{"400": refSchema("Error"), "403": refSchema("Error")},
		},
		{Method: "GET", Path: "/api/settings/security"}: okContract(refSchema("SecuritySettingsDocument")),
		{Method: "PUT", Path: "/api/settings/security"}: {
			StatusCode: "200", RequestSchema: refSchema("SecuritySettingsUpdate"), ResponseSchema: refSchema("SecuritySettingsDocument"),
			AdditionalResponses: map[string]map[string]any{"400": refSchema("Error"), "409": refSchema("Error")},
		},
		{Method: "GET", Path: "/api/vault-action-approvals"}:      okContract(arraySchema(refSchema("VaultActionRequest"))),
		{Method: "GET", Path: "/api/vault-action-approvals/{id}"}: okContract(refSchema("VaultActionRequest")),
		{Method: "POST", Path: "/api/vault-action-approvals/{id}/run"}: {
			StatusCode: "200", RequestSchema: refSchema("ApprovalDecisionRequest"), ResponseSchema: refSchema("VaultActionRequest"),
			AdditionalResponses: map[string]map[string]any{"400": refSchema("Error"), "404": refSchema("Error"), "409": refSchema("Error")},
		},
		{Method: "POST", Path: "/api/vault-action-approvals/{id}/decline"}: {
			StatusCode: "200", RequestSchema: refSchema("ApprovalDecisionRequest"), ResponseSchema: refSchema("VaultActionRequest"),
			AdditionalResponses: map[string]map[string]any{"400": refSchema("Error"), "404": refSchema("Error"), "409": refSchema("Error")},
		},
		{Method: "POST", Path: "/api/connector-actions/local-run"}: {
			StatusCode:     "200",
			RequestSchema:  refSchema("LocalConnectorActionRequest"),
			ResponseSchema: refSchema("ConnectorActionResponse"),
			AdditionalResponses: map[string]map[string]any{
				"409": refSchema("Error"),
				"503": refSchema("ConnectorActionOutcomeUnknown"),
			},
		},
	}
}

func securitySettingsSchema(revisionField string) map[string]any {
	return objectSchema(map[string]any{
		"reusable_tokens":            boolSchema(),
		"expose_mcp_server_metadata": boolSchema(),
		"mcp_start_enabled":          boolSchema(),
		"redaction_mode":             enumSchema("off", "basic"),
		revisionField:                nonBlankStringSchema(),
	}, []string{"reusable_tokens", "expose_mcp_server_metadata", "mcp_start_enabled", "redaction_mode", revisionField})
}

func securitySettingsUpdateSchema() map[string]any {
	schema := objectSchema(map[string]any{
		"reusable_tokens":            boolSchema(),
		"expose_mcp_server_metadata": boolSchema(),
		"mcp_start_enabled":          boolSchema(),
		"redaction_mode":             enumSchema("off", "basic"),
		"expected_revision":          nonBlankStringSchema(),
		"revision":                   nonBlankStringSchema(),
	}, []string{"reusable_tokens", "expose_mcp_server_metadata", "mcp_start_enabled", "redaction_mode"})
	var alternatives []any
	for _, revisionField := range []string{"expected_revision", "revision"} {
		branch := cloneSchema(schema)
		required := append([]string(nil), schema["required"].([]string)...)
		branch["required"] = append(required, revisionField)
		alternatives = append(alternatives, branch)
	}
	return map[string]any{"anyOf": alternatives}
}

func vaultApprovalContextSchema() map[string]any {
	return objectSchema(map[string]any{
		"schema": nonBlankStringSchema(), "action_name": nonBlankStringSchema(), "token_id": integerSchema(),
		"project_id": integerSchema(), "workspace_id": nonBlankStringSchema(), "runtime_instance_id": nonBlankStringSchema(),
		"capability_name": nonBlankStringSchema(), "execution_rule": nonBlankStringSchema(),
		"capability_execution_rule": nonBlankStringSchema(), "capability_revision": integerSchema(),
		"capability_expires_at": stringSchema(), "token_expires_at": stringSchema(), "token_updated_at": stringSchema(),
		"input_hash": nonBlankStringSchema(), "runtime_id": integerSchema(), "runtime_surface_updated_at": stringSchema(),
		"runtime_capability_version": stringSchema(), "target_id": integerSchema(), "profile_id": integerSchema(),
		"connector_kind": stringSchema(), "connector_action_name": stringSchema(), "connector_execution_rule": stringSchema(),
		"connector_permission_expires_at": stringSchema(), "connector_permission_updated_at": stringSchema(),
		"target_context_hash": stringSchema(), "expected_peer_identities": arraySchema(stringSchema()),
		"expected_session_id": integerSchema(), "expected_session_generation": integerSchema(),
		"expected_cols": integerSchema(), "expected_rows": integerSchema(), "environment_content_hash": stringSchema(),
		"items": arraySchema(refSchema("VaultSessionItem")), "source_project_ids": arraySchema(integerSchema()),
		"project_scope_hash": stringSchema(),
	}, nil)
}

func connectorActionApprovalSchema(exactPreview bool) map[string]any {
	stringMap := objectSchema(map[string]any{}, nil)
	stringMap["additionalProperties"] = true
	preview := stringMap
	if exactPreview {
		preview = cloneSchema(stringMap)
		preview["description"] = "Exact bounded prepared preview, available only from the authenticated local UI detail endpoint while approval is pending."
	} else {
		preview = cloneSchema(stringMap)
		preview["description"] = "Redacted approval preview safe for list and mutation responses."
	}
	schema := objectSchema(map[string]any{
		"id":                    integerSchema(),
		"token_id":              integerSchema(),
		"token_name":            stringSchema(),
		"target_id":             integerSchema(),
		"target_name":           stringSchema(),
		"target_ref":            stringSchema(),
		"profile_id":            integerSchema(),
		"profile_label":         stringSchema(),
		"connector_kind":        stringSchema(),
		"action_name":           stringSchema(),
		"title":                 stringSchema(),
		"summary":               stringSchema(),
		"preview":               preview,
		"input":                 stringMap,
		"reason":                stringSchema(),
		"status":                connectorActionStatusSchema(),
		"output":                map[string]any{},
		"display_text":          stringSchema(),
		"error":                 stringSchema(),
		"retry_policy":          retryPolicySchema(),
		"approval_context_hash": stringSchema(),
		"created_at":            dateTimeSchema(),
		"completed_at":          dateTimeSchema(),
		"retry_after_seconds":   integerSchema(),
		"assistant_hint":        stringSchema(),
	}, []string{"id", "target_id", "target_name", "target_ref", "profile_id", "profile_label", "connector_kind", "action_name", "status", "retry_policy", "created_at"})
	schema["allOf"] = []any{map[string]any{
		"if": map[string]any{
			"properties": map[string]any{"status": map[string]any{"const": "approval_pending"}},
			"required":   []string{"status"},
		},
		"then": map[string]any{
			"properties": map[string]any{"approval_context_hash": nonBlankStringSchema()},
			"required":   []string{"approval_context_hash"},
		},
	}}
	return schema
}

func cloneSchema(schema map[string]any) map[string]any {
	clone := make(map[string]any, len(schema)+1)
	for key, value := range schema {
		clone[key] = value
	}
	return clone
}

func diagnosticsReportSchema() map[string]any {
	application := objectSchema(map[string]any{
		"service": stringSchema(), "version": stringSchema(),
	}, []string{"service", "version"})
	architecture := objectSchema(map[string]any{
		"os": stringSchema(), "arch": stringSchema(), "go_version": stringSchema(),
	}, []string{"os", "arch", "go_version"})
	database := objectSchema(map[string]any{
		"encrypted": boolSchema(), "schema_version": integerSchema(), "supported_schema_version": integerSchema(),
		"migration_count": integerSchema(), "migration_state": stringSchema(), "sqlcipher_version": stringSchema(),
	}, []string{"encrypted", "schema_version", "supported_schema_version", "migration_count", "migration_state", "sqlcipher_version"})
	audit := objectSchema(map[string]any{
		"status": stringSchema(), "failure_count": integerSchema(), "pending_count": integerSchema(),
		"dead_letter_count": integerSchema(), "retried_event_count": integerSchema(),
	}, []string{"status", "failure_count", "pending_count", "dead_letter_count", "retried_event_count"})
	runtime := objectSchema(map[string]any{
		"gateway": stringSchema(), "database": stringSchema(), "mcp": stringSchema(), "audit": audit,
		"running_actions": integerSchema(), "pending_approvals": integerSchema(),
		"open_consoles": integerSchema(), "open_transfers": integerSchema(),
	}, []string{"gateway", "database", "mcp", "audit", "running_actions", "pending_approvals", "open_consoles", "open_transfers"})
	outcomes := objectSchema(map[string]any{
		"unknown_total": integerSchema(), "unknown_last_24_hours": integerSchema(),
	}, []string{"unknown_total", "unknown_last_24_hours"})
	redaction := objectSchema(map[string]any{
		"policy": stringSchema(), "excluded_by_design": arraySchema(stringSchema()), "error_detail": stringSchema(),
	}, []string{"policy", "excluded_by_design", "error_detail"})
	return objectSchema(map[string]any{
		"report_format_version": stringSchema(), "generated_at": dateTimeSchema(), "application": application,
		"architecture": architecture, "database": database, "connectors": arraySchema(refSchema("DiagnosticsConnector")),
		"runtime": runtime, "outcomes": outcomes, "recent_errors": arraySchema(refSchema("DiagnosticsErrorSummary")), "redaction": redaction,
	}, []string{"report_format_version", "generated_at", "application", "architecture", "database", "connectors", "runtime", "outcomes", "recent_errors", "redaction"})
}

// ValidateTypedRoutes ensures the hand-reviewed typed subset cannot silently
// drift away from the registered route inventory.
func ValidateTypedRoutes(routes []Route) error {
	registered := make(map[Route]struct{}, len(routes))
	for _, route := range routes {
		registered[route] = struct{}{}
	}
	for route := range typedOperationContracts() {
		if _, ok := registered[route]; !ok {
			return fmt.Errorf("typed contract references unregistered route %s %s", route.Method, route.Path)
		}
	}
	return nil
}

func okContract(schema map[string]any) operationContract {
	return operationContract{StatusCode: "200", ResponseSchema: schema}
}

func historyEntrySchema() map[string]any {
	properties := map[string]any{
		"id": integerSchema(), "source_ref_type": stringSchema(), "source_ref_id": integerSchema(),
		"connector_kind": stringSchema(), "activity_type": stringSchema(), "token_id": integerSchema(),
		"token_name": stringSchema(), "project_id": integerSchema(), "project_name": stringSchema(),
		"runtime_id": integerSchema(), "target_id": integerSchema(), "profile_id": integerSchema(),
		"target_name": stringSchema(), "profile_label": stringSchema(), "source": stringSchema(),
		"status": historyActivityStatusSchema(), "action_name": stringSchema(), "title": stringSchema(), "summary": stringSchema(),
		"preview_json": stringSchema(), "input_text": stringSchema(), "input_json": stringSchema(),
		"output_text": stringSchema(), "output_json": stringSchema(), "error": stringSchema(),
		"retry_policy_json": stringSchema(),
		"output_truncated":  boolSchema(), "tracking_reason": stringSchema(),
		"exit_code": integerSchema(), "progress_current": integerSchema(), "progress_total": integerSchema(),
		"bytes_done": integerSchema(), "bytes_total": integerSchema(), "approval_required": boolSchema(),
		"user_note": stringSchema(), "created_at": dateTimeSchema(), "started_at": dateTimeSchema(),
		"completed_at": dateTimeSchema(), "updated_at": dateTimeSchema(), "labels": arraySchema(historyLabelSchema()),
	}
	return objectSchema(properties, []string{"id", "source_ref_type", "source_ref_id", "connector_kind", "activity_type", "target_name", "source", "status", "action_name", "title", "summary", "progress_current", "progress_total", "bytes_done", "bytes_total", "approval_required", "created_at", "updated_at", "labels"})
}

func retryPolicySchema() map[string]any {
	return objectSchema(map[string]any{
		"class":               enumSchema(ConnectorRetryClasses()...),
		"precondition_fields": arraySchema(stringSchema()),
		"guidance":            stringSchema(),
	}, []string{"class", "guidance"})
}

func auditEntrySchema() map[string]any {
	return objectSchema(map[string]any{
		"id": integerSchema(), "event_version": integerSchema(), "actor_type": stringSchema(), "token_id": integerSchema(), "token_name": stringSchema(),
		"project_id": integerSchema(), "project_name": stringSchema(), "runtime_id": integerSchema(),
		"connector_kind": stringSchema(), "target_id": integerSchema(), "target_name": stringSchema(),
		"profile_id": integerSchema(), "action_request_id": integerSchema(), "action": stringSchema(),
		"lifecycle_phase": stringSchema(), "payload_json": stringSchema(), "created_at": dateTimeSchema(),
	}, []string{"id", "event_version", "actor_type", "action", "lifecycle_phase", "payload_json", "created_at"})
}

func pageSchema(item map[string]any) map[string]any {
	return objectSchema(map[string]any{
		"items": arraySchema(item), "total": integerSchema(), "limit": integerSchema(), "offset": integerSchema(),
		"next_offset": integerSchema(),
	}, []string{"items", "total", "limit", "offset"})
}

func cursorPageSchema(item map[string]any) map[string]any {
	return objectSchema(map[string]any{
		"items": arraySchema(item), "total": integerSchema(), "limit": integerSchema(),
		"next_cursor": stringSchema(), "has_more": boolSchema(),
	}, []string{"items", "limit", "has_more"})
}

func itemsSchema(item map[string]any) map[string]any {
	return objectSchema(map[string]any{"items": arraySchema(item)}, []string{"items"})
}

func historyLabelSchema() map[string]any {
	return objectSchema(map[string]any{
		"id": integerSchema(), "name": stringSchema(), "color": stringSchema(),
		"created_at": dateTimeSchema(), "updated_at": dateTimeSchema(),
	}, []string{"id", "name", "color"})
}

func objectSchema(properties map[string]any, required []string) map[string]any {
	schema := map[string]any{"type": "object", "properties": properties, "additionalProperties": false}
	if len(required) > 0 {
		schema["required"] = required
	}
	return schema
}

func arraySchema(items map[string]any) map[string]any {
	return map[string]any{"type": "array", "items": items}
}
func stringSchema() map[string]any { return map[string]any{"type": "string"} }
func nonBlankStringSchema() map[string]any {
	return map[string]any{"type": "string", "minLength": 1, "pattern": `\S`}
}
func integerSchema() map[string]any  { return map[string]any{"type": "integer", "format": "int64"} }
func boolSchema() map[string]any     { return map[string]any{"type": "boolean"} }
func dateTimeSchema() map[string]any { return map[string]any{"type": "string", "format": "date-time"} }
func refSchema(name string) map[string]any {
	return map[string]any{"$ref": "#/components/schemas/" + name}
}
func enumSchema(values ...string) map[string]any {
	return map[string]any{"type": "string", "enum": values}
}

func connectorActionStatusSchema() map[string]any {
	return enumSchema(ConnectorActionStatuses()...)
}

func historyActivityStatusSchema() map[string]any {
	return enumSchema(
		"completed", "failed", "canceled", "running", "approval_pending",
		"pending_approval", "blocked", "stale", "declined", "expired", "error",
		"outcome_unknown", "pending", "paused", "untracked",
	)
}

var connectorActionResponseRequiredFields = []string{
	"status", "request_id", "target_ref", "connector_kind", "action_name", "retry_policy",
}

func ConnectorActionStatuses() []string {
	statuses := connectors.ResultStatuses()
	values := make([]string, len(statuses))
	for index, status := range statuses {
		values[index] = string(status)
	}
	return values
}
func ConnectorRetryClasses() []string {
	classes := connectors.RetryClasses()
	values := make([]string, len(classes))
	for index, class := range classes {
		values[index] = string(class)
	}
	return values
}
func ConnectorExecutionRules() []string {
	rules := connectortargets.ActionPermissionRules()
	values := make([]string, len(rules))
	for index, rule := range rules {
		values[index] = string(rule)
	}
	return values
}
func ConnectorActionResponseRequiredFields() []string {
	return append([]string(nil), connectorActionResponseRequiredFields...)
}
