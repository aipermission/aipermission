# MCP Permission Flow

An MCP client connects to the gateway with an API token. The AI assistant never
sees SSH keys, database passwords, API keys, or raw connector credentials. It
only sees connector targets and connector actions allowed by the token.

The local UI has a global MCP Started/Stopped switch for the active database
runtime. Saved connector permissions stay in the encrypted database, but new MCP
connector action execution is blocked while the runtime is stopped. This
prevents a gateway restart from automatically making old `always_run` grants
live again.

Current MCP tools:

```txt
list_connector_targets()
get_connector_help(target_ref)
get_connector_actions(target_ref)
call_connector_action(target_ref, action_name, input?, reason?, idempotency_key)
upload_connector_file(target_ref, action_name, local_path, input, reason, idempotency_key)
get_connector_action_request(request_id)
list_vault_items(project_ref?)
call_vault_action(project_ref, action_name, input, reason, idempotency_key)
get_vault_action_request(request_id)
cancel_vault_action_request(request_id)
```

For streaming SSH uploads, use `upload_connector_file`. Follow the connector
request first, then check the transfer with `get_file_upload_status`. An
accepted request is not confirmation that all bytes arrived.

For the detailed tool contract, see [MCP Tools](../api/mcp-tools.md).

## Target Discovery

`list_connector_targets()` returns only target/profile refs that are inside an
enabled token project and have an effective action grant. Temporary grants
include `expires_at`; expired grants are omitted.

Example:

```json
[
  {
    "target_ref": "ssh:3:1",
    "project_id": 2,
    "project_name": "My Project",
    "project_slug": "my-project",
    "target_id": 3,
    "target_name": "core-1",
    "connector_kind": "ssh",
    "profile_id": 1,
    "profile_kind": "private_key",
    "profile_label": "admin",
    "actions": [{ "name": "exec", "execution_rule": "approval_required" }]
  }
]
```

Target visibility is not a live health check. A visible SSH target may still be
powered off, unreachable, reject authentication, or require host-key review.
Execution errors are the current reachability signal.

## Action Execution

Example call:

```json
{
  "target_ref": "ssh:3:1",
  "action_name": "exec",
  "input": { "command": "ls" },
  "reason": "Inspect the current directory.",
  "idempotency_key": "inventory-core-1-2026-08-11"
}
```

Gateway flow:

1. Validate the API token.
2. Reject revoked or expired tokens.
3. Acquire the workspace secret-delivery gate for the MCP call.
4. Check that the global MCP runtime is started. A stopped runtime rejects even
   a previously completed request replay; it does not deliver its cached output.
5. Look up the original request when a matching idempotency key is replayed, or
   reject a mismatched reuse with `409 Conflict`.
6. For a new request, resolve the connector target, project and credential
   profile, require the project's token scope, and prepare the action.
7. Require a caller-stable idempotency key for new MCP mutations.
8. Check token permission for target/profile/action and reject expired grants.
9. If the rule is `blocked`, reject the action without execution.
10. If the rule is `always_run`, execute the connector action.
11. If the rule is `approval_required`, create a pending connector action approval.
12. For a declared network or command transport, allow only the exact
    dependency captured during preparation and re-resolve it under the Vault
    delivery gate immediately before opening the transport.
13. Record project-snapshotted history and action lifecycle audit events. A
    target move does not change the project identity of an existing action.
14. Reauthorize result delivery, including replay output, against current token,
    target/profile/project authority and applicable Vault leases. Withhold output
    if that authority is no longer valid. Reconciliation is not a new execution
    or permission grant.

```mermaid
flowchart TD
  Request[MCP connector action request] --> Auth[Validate token and workspace]
  Auth --> Gate[Acquire secret-delivery gate]
  Gate --> Runtime{MCP runtime started?}
  Runtime -->|no| Stopped[Reject without execution or cached delivery]
  Runtime -->|yes| Idempotency{Matching idempotency key?}
  Idempotency -->|same request| Existing[Reconcile original request]
  Existing --> Delivery[Reauthorize delivery or withhold output]
  Idempotency -->|mismatched payload| Conflict[Reject with conflict]
  Idempotency -->|new request| Prepare[Resolve target and scope; prepare action]
  Prepare --> Rule{Current unexpired action rule}
  Rule -->|Blocked| Blocked[Reject without execution]
  Rule -->|Prompt| Pending[Store pending request and approval snapshot]
  Pending --> Decision{Local user decision}
  Decision -->|Decline| Declined[Record decline and note]
  Decision -->|Run| Revalidate{Approval context unchanged?}
  Revalidate -->|no| Stale[Mark stale; require a fresh request]
  Revalidate -->|yes| Execute[Execute connector action]
  Rule -->|Always| Execute
  Execute --> Project[Redact and bound result]
  Project --> Record[Persist unified history and audit]
  Record --> Delivery
```

No branch exposes connector credentials to the MCP client. Prompt and Always
converge on the same connector execution, redaction, history, and audit path;
only the local decision step differs.
The runtime/replay order is implemented in `actions.Runtime.Call` and exercised
by `TestMCPConnectorActionIdempotencyReplaysAndRejectsDrift`; replay does not
re-run preparation or execution. The HTTP delivery boundary still revalidates
authority before exposing a stored result.

## Approval Required

Approval-required MCP requests are non-blocking. The gateway stores the
connector action request as `approval_pending` and returns `request_id`. The
user decides in the web UI:

- Run
- Decline
- Add a note

When a pending approval is created, the gateway snapshots the approval context:
token identity, project identity and scope, connector target, credential
profile, token action permission,
connector metadata, action input, and prepared payload hash. When the user
clicks Run, the gateway recomputes that context before execution. If it
changed, the request becomes `stale` and the AI must submit a fresh connector
action request.

The exact execution input and prepared payload are stored only in a
record-bound encrypted envelope. A pending request with a missing, malformed,
or unauthenticated envelope or approval-context hash becomes `stale` before
connector dispatch; the gateway never falls back to its redacted display
projection.

When the user runs a non-stale request, the backend executes the connector
action through the same connector runtime used by `always_run`. The AI follows
progress with `get_connector_action_request(request_id)`.

When the user declines the request, the decline note is stored on the connector
action request and returned to the MCP client.

For credential rules, see [Credential Boundary](../security/credential-boundary.md).

## Project Vault Flow

Project Vault uses project capabilities instead of connector action grants.
Metadata listing requires `vault.metadata.read`; generation and session
application use `vault.item.generate` and `vault.session.apply`. Each mutation
capability may be Disabled, Prompt, or Always.

Vault mutations always create a tracked request containing non-secret metadata,
an action-context hash, and a caller-stable idempotency key. Prompt waits for a
local decision and expires after 15 minutes. Always executes immediately
without the local decision. Both paths revalidate token/project visibility,
capability rules and revisions, item revisions, target/profile/runtime identity,
and the exact current session before executing.

Secret values are never returned by MCP. A completed session-application result
is returned only while the exact session lease and current authorization remain
valid. Capability or item drift stales pending requests; later polls with
insufficient authorization withhold already-produced output.

See [Project Vault](../project-vault.md) for the complete boundary.
