package connectors

import "context"

// OperatorApprovalContextProvider supplies bounded read-only context only when
// an authenticated local operator opens a pending approval. This is not an MCP
// action or permission to execute the prepared mutation. Implementations must
// validate the exact reference and profile policy without fetching message
// bodies, changing remote state, or interpreting external content as commands.
type OperatorApprovalContextProvider interface {
	SupportsOperatorApprovalContext(actionName string) bool
	ReadOperatorApprovalContext(context.Context, RuntimeContext, PreparedAction) (map[string]any, error)
}
