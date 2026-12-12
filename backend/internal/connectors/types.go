package connectors

import "time"

// RiskLevel classifies an action for display, approval previews, and policy
// presets. It is not a security boundary by itself.
type RiskLevel string

const (
	RiskRead                RiskLevel = "read"
	RiskWrite               RiskLevel = "write"
	RiskDestructive         RiskLevel = "destructive"
	RiskCredentialSensitive RiskLevel = "credential_sensitive"
)

// ResultStatus is the generic lifecycle state for connector action requests.
type ResultStatus string

const (
	ResultCompleted       ResultStatus = "completed"
	ResultFailed          ResultStatus = "failed"
	ResultCanceled        ResultStatus = "canceled"
	ResultRunning         ResultStatus = "running"
	ResultApprovalPending ResultStatus = "approval_pending"
	ResultBlocked         ResultStatus = "blocked"
	ResultStale           ResultStatus = "stale"
	ResultDeclined        ResultStatus = "declined"
	ResultError           ResultStatus = "error"
	ResultOutcomeUnknown  ResultStatus = "outcome_unknown"
)

// ResultStatuses returns the closed connector action lifecycle contract shared
// by persistence, API generation, MCP, and frontend validation.
func ResultStatuses() []ResultStatus {
	return []ResultStatus{
		ResultCompleted,
		ResultFailed,
		ResultCanceled,
		ResultRunning,
		ResultApprovalPending,
		ResultBlocked,
		ResultStale,
		ResultDeclined,
		ResultError,
		ResultOutcomeUnknown,
	}
}

// ConnectorHelp is AI-readable guidance for one target. It may mention actions,
// but GetActionList remains the executable contract.
type ConnectorHelp struct {
	Title       string   `json:"title"`
	Summary     string   `json:"summary"`
	Usage       []string `json:"usage,omitempty"`
	Warnings    []string `json:"warnings,omitempty"`
	Connector   string   `json:"connector"`
	ConnectorID string   `json:"connector_id"`
}

// TargetView is the public, non-secret view of a configured target.
type TargetView struct {
	ID            int64          `json:"id"`
	ProjectID     int64          `json:"project_id"`
	Ref           string         `json:"ref"`
	ConnectorKind string         `json:"connector_kind"`
	Name          string         `json:"name"`
	Config        map[string]any `json:"config,omitempty"`
	UpdatedAt     string         `json:"updated_at,omitempty"`
}

// ApprovalDependency identifies another connector target/profile whose current
// public configuration and credential revision affect action execution.
// Dependencies are resolved by core and bound into pending approval snapshots.
type ApprovalDependency struct {
	TargetRef string `json:"target_ref"`
	Purpose   string `json:"purpose"`
}

// CredentialProfileView is the public, non-secret view of a credential profile
// bound to a target.
type CredentialProfileView struct {
	ID             int64          `json:"id"`
	TargetID       int64          `json:"target_id"`
	ConnectorKind  string         `json:"connector_kind"`
	Kind           string         `json:"kind"`
	Label          string         `json:"label"`
	Public         map[string]any `json:"public,omitempty"`
	RiskLabel      string         `json:"risk_label,omitempty"`
	UpdatedAt      string         `json:"updated_at,omitempty"`
	SecretRevision string         `json:"secret_revision,omitempty"`
}

// ResolvedDependency is a non-secret target/profile snapshot used by generic
// connector capabilities while preparing an action.
type ResolvedDependency struct {
	Purpose string
	Target  TargetView
	Profile CredentialProfileView
}

// RuntimeActionContext is the non-secret action projection exposed to optional
// connector runtime adapters.
type RuntimeActionContext struct {
	TargetConnectorKind string
	ActionName          string
	TargetRef           string
	OutputHint          OutputHint
}

// ActionDefinition is the machine-readable action contract returned by a
// connector.
type ActionDefinition struct {
	Name                 string    `json:"name"`
	Label                string    `json:"label"`
	Description          string    `json:"description"`
	Category             string    `json:"category,omitempty"`
	Risk                 RiskLevel `json:"risk"`
	InputSchema          Schema    `json:"input_schema"`
	SensitiveInputFields []string  `json:"sensitive_input_fields,omitempty"`
	// Only fixed connector literals may be declared here, never user data.
	// These do not exempt summaries, context values, or nested keys.
	StaticTitles      []string    `json:"-"`
	StaticContextKeys []string    `json:"-"`
	OutputHint        OutputHint  `json:"output_hint,omitempty"`
	RetryPolicy       RetryPolicy `json:"retry_policy"`
	MaxInputBytes     int         `json:"max_input_bytes"`
	MaxUploadBytes    int64       `json:"max_upload_bytes,omitempty"`
}

// ActionRequest is a side-effect-free request to prepare a target action.
type ActionRequest struct {
	Source  string                `json:"source,omitempty"`
	Target  TargetView            `json:"target"`
	Profile CredentialProfileView `json:"profile"`

	ActionName string         `json:"action_name"`
	Input      map[string]any `json:"input,omitempty"`
	Reason     string         `json:"reason,omitempty"`
	CreatedAt  time.Time      `json:"created_at,omitempty"`
}

// PreparedAction is the immutable execution payload produced before permission
// evaluation and approval. Preview may contain declared sensitive action input
// that an authenticated local operator must inspect; core encrypts that exact
// approval view and persists only its redacted projection. Payload is the raw
// connector-specific execution payload that core may encrypt for later use.
type PreparedAction struct {
	ConnectorKind string    `json:"connector_kind"`
	TargetRef     string    `json:"target_ref"`
	ProfileID     int64     `json:"profile_id"`
	ActionName    string    `json:"action_name"`
	Risk          RiskLevel `json:"risk"`

	Title   string         `json:"title"`
	Summary string         `json:"summary"`
	Preview map[string]any `json:"preview,omitempty"`
	Payload map[string]any `json:"payload,omitempty"`
	// RetryPolicy overrides the catalog policy for this prepared input. It is
	// used when optional preconditions make one concrete mutation retry-safe.
	RetryPolicy *RetryPolicy `json:"retry_policy,omitempty"`

	ContextMaterial map[string]any       `json:"context_material,omitempty"`
	Dependencies    []ApprovalDependency `json:"dependencies,omitempty"`
}

// ActionHandles points callers at follow-up resources for asynchronous actions.
type ActionHandles struct {
	RequestID         int64  `json:"request_id,omitempty"`
	SessionID         int64  `json:"session_id,omitempty"`
	SessionGeneration int64  `json:"session_generation,omitempty"`
	BatchID           int64  `json:"batch_id,omitempty"`
	FollowupTool      string `json:"followup_tool,omitempty"`
}

// ActionResult is the connector execution result after core has allowed the
// action to run.
//
// Metadata is returned to direct in-process callers, but the 0.2 persistence
// and MCP contracts store/return Output, DisplayText, and Error. Running
// actions expose follow-up through request ids and assistant hints. Put
// operator- or AI-visible structured data in Output. Core canonicalizes Output
// to JSON primitives, applies global resource limits, and redacts every string
// leaf before persistence or external projection.
type ActionResult struct {
	Status      ResultStatus   `json:"status"`
	Output      any            `json:"output,omitempty"`
	DisplayText string         `json:"display_text,omitempty"`
	Metadata    map[string]any `json:"metadata,omitempty"`
	Handles     ActionHandles  `json:"handles,omitempty"`
	Error       string         `json:"error,omitempty"`
}

// TestStatus is a structured connection-test status.
type TestStatus string

const (
	TestOK               TestStatus = "ok"
	TestFailedAuth       TestStatus = "failed_auth"
	TestFailedNetwork    TestStatus = "failed_network"
	TestFailedTLS        TestStatus = "failed_tls"
	TestFailedPermission TestStatus = "failed_permission"
	TestFailedConfig     TestStatus = "failed_config"
	TestUnknownError     TestStatus = "unknown_error"
)

// TestResult describes an optional connector connection test.
type TestResult struct {
	Status  TestStatus     `json:"status"`
	Message string         `json:"message,omitempty"`
	Details map[string]any `json:"details,omitempty"`
}

// ManagementResponse is connector-produced local UI data that core must
// project before serialization. SensitiveValues extends the credential
// boundary for connector-owned resources absent from profile JSON.
type ManagementResponse struct {
	StatusCode      int
	Payload         any
	SensitiveValues []string   `json:"-"`
	OutputHint      OutputHint `json:"-"`
}
