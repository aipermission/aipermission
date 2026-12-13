# Development Architecture

The [Contributor Map](contributor-map.md) links ownership and recovery decisions
to the canonical contracts below.

AIPermission is a monorepo because the gateway, frontend, MCP bridge, operator instructions, and docs share one security contract.

```txt
aipermission/
  backend/                  Go local gateway, connector runtime, and MCP API
  frontend/                 React web UI served by local nginx
  packages/mcp/             npm MCP bridge package
  packages/npm-placeholder/ unscoped npm placeholder package
  docs/                     product, API, security, and setup docs
```

## Runtime Shape

```txt
browser -> localhost frontend/nginx -> backend API -> encrypted SQLite + connector targets
MCP client -> localhost frontend/nginx -> backend /api/mcp/* -> connector targets
```

The backend is not a LAN service. Docker Compose publishes the UI on `127.0.0.1` by default, the backend binds to loopback, and nginx proxies `/api` internally. Backend origin checks and nginx Host validation also recognize `[::1]` for operators who explicitly publish the UI on IPv6 loopback; generated MCP configuration follows the loopback origin that opened the UI.

Connector targets use one shared security pipeline:

```txt
target + credential profile + action
  -> token permission
  -> approval policy
  -> connector execution
  -> history + audit
```

```mermaid
flowchart LR
  Client[Local UI or MCP client] --> Gateway[Generic gateway boundary]
  Gateway --> Resolve[Resolve project, target, and profile]
  Resolve --> Permission[Shared token permission and approval]
  Permission --> Connector[Connector-owned action preparation and execution]
  Connector --> Projection[Shared redaction and result projection]
  Projection --> History[Unified history and audit]

  subgraph ConnectorPackage[Connector package]
    Schema[Target and credential schemas]
    Catalog[Help and action catalog]
    Runtime[Transport-specific runtime]
    Templates[Frontend templates]
  end

  Schema -. public metadata .-> Resolve
  Catalog -. action definition .-> Connector
  Runtime -. typed execution contract .-> Connector
  Templates -. local UI surface .-> Client
```

Adding a normal connector changes the connector package and its registration,
not the permission, approval, history, audit, or MCP tool families. A
runtime-integrated connector may additionally implement a reviewed typed
adapter, but the gateway still owns the same authorization and projection
boundaries.

SSH, Postgres, ClickHouse, SQL Server, Redis / Valkey, RabbitMQ, Kafka / Redpanda, S3, Docker, Kubernetes, and Mail are
built-in connectors that share the same target/profile, permission, approval,
history, and audit model. SSH owns a live terminal and file-transfer surface;
Postgres, ClickHouse and SQL Server own structured database actions; Redis / Valkey owns bounded
key-browser actions; RabbitMQ owns queue browsing and bounded message previews;
Kafka / Redpanda owns stream metadata, lag, bounded partition reads, and its
guarded publish/offset controls.
Mail owns bounded IMAP reads, explicit mailbox mutations, and guarded SMTP
submission through the same structured connector path.
Future connectors should add their own execution surface without adding a new
permission or audit pipeline.

The 0.2 connector line is treated as a clean connector-schema boundary. It is
allowed to make breaking local database changes while the project is still
pre-1.0, and the implementation should avoid long-term compatibility shims that
keep SSH outside the shared connector path. Pre-0.2 preview databases are not
migrated automatically by the normal gateway; users should create a fresh 0.2
database or use the versioned local migration helper for important 0.1.x data.
Keep migration code separate from runtime compatibility code.

Connector work has two classes:

| Capability                                                | Normal structured connector           | Runtime-integrated connector |
| --------------------------------------------------------- | ------------------------------------- | ---------------------------- |
| Examples                                                  | Postgres, Redis / Valkey, API recipes | SSH live terminal and SFTP   |
| Backend connector package                                 | yes                                   | yes                          |
| Frontend template folder                                  | yes                                   | yes                          |
| Shared target/profile/action permissions                  | yes                                   | yes                          |
| Shared approval, history, and audit                       | yes                                   | yes                          |
| New permission/history/audit tables                       | no                                    | no                           |
| Generic route branches such as `kind == "redis"`          | no                                    | no                           |
| `connector_api_adapters.go` work                          | no                                    | only after design review     |
| Live console / file transfer / owned credential resources | no                                    | adapter contract required    |

If a connector cannot fit the normal structured path, treat that as a design
review signal before adding gateway-owned adapter capabilities. Adapter
capabilities must be expressed through the typed `internal/gatewayconnectorapi`
interfaces so runtime-integrated connectors do not invent parallel server,
runtime, lifecycle, or credential-resource contracts.

Those contracts are consumer-owned capability ports, not a single gateway or
runtime facade. Connector adapters receive connector-kind-scoped target/profile
operations, encrypted-resource stores, resolved runtime secrets, live-session,
peer-identity, action-completion, transfer, or lifecycle capabilities only when
that operation needs them. Raw database handles, Vault handles, untyped resource
maps, the concrete runtime, and the concrete gateway must never cross this
boundary. Keep read-only peer identity access separate from trust-store mutation.
The connector contract and API composition layer have regression tests for both the
declared interfaces and the concrete port method sets; expanding one is an
architecture change that requires review.

Built-in runtime adapters are constructed explicitly. Each connector-owned
adapter package exposes a constructor, `internal/connectors/builtin` registers
those constructors beside the structured connector catalog, and the gateway
receives both registries as one catalog. Do not use package `init()` functions,
blank imports, or package-global adapter maps; explicit construction keeps test
instances isolated and makes the complete runtime surface reviewable in one
place.

## Backend Boundaries

- `internal/api`: the HTTP/MCP transport and process-composition boundary. Its
  `httptransport` child owns route declarations, request deadlines, local-only
  policy, session/CSRF enforcement, and response security policy. API adapters
  translate transport DTOs into narrow gateway-owner ports; they do not own
  action, Vault-request, transfer-job, or runtime-state rules. Child packages
  under `internal/api` remain transport-only and may not import domain or
  gateway implementation packages to bypass the composition root.
- `internal/gatewayinfrastructure`: process and workspace ownership. It keeps
  raw database, Vault, security, connector-runtime, and observation resources
  behind an opaque `WorkspaceHandle`, then projects requirement-specific ports
  or complete HTTP handler sets to the API. The API must not reconstruct raw
  access or Vault HTTP scopes from those resources.
- `internal/connectors`: connector contracts and built-in connector
  implementations. Connector packages describe target schemas, credential
  schemas, help/actions, validation, and execution. They do not own
  permissions, audit, or history.
- `internal/connectortargets`: connector target/profile/action storage plus the
  shared action request model.
- `internal/connectorruntime` and `internal/connectorresources`: gateway-owned,
  connector-kind-scoped runtime ports and encrypted resource stores. These
  packages retain raw core dependencies while adapters receive only distinct
  least-authority interface implementations.
- `internal/actions`: shared connector action preparation, approval-context
  snapshots and drift comparison, connector dispatch, and execution-result
  contract enforcement. Permission persistence and audit transaction ownership
  remain in the gateway application layer.
- `internal/actionresult`: transport-neutral connector action response
  projection, credential-boundary redaction, and output-withholding
  representation. The API decides whether a token/session may receive output
  and fences the response write; the package decides how the safe result is
  represented and prevents delivered connector credentials from crossing a
  response or persistence boundary.
- `internal/api/connector_api_adapters.go`: generic gateway resolution for
  connector-owned capability adapters. API handlers ask the resolved adapter
  whether a connector supports live-console runtime ids, draft tests, target
  operations, async finalization, or other gateway-owned behavior. They should
  not branch on a connector kind directly.
- `internal/history`: unified history projection for command, action, and file
  transfer activity.
- `internal/console`: persistent connector console sessions, PTY websocket
  attach, AI command execution inside a shell session, transcript display
  cleanup, and transcript redaction before persistence. Terminal text parsing
  lives in `internal/console/terminaltext`; transport-neutral maintenance
  console contracts live at the console boundary. Console persistence uses a
  bounded session snapshot plus append-only transcript chunks so long-running
  sessions do not rewrite one large transcript row on every flush. Pending
  redacted output, including in-flight persistence, is capped at 512 KiB per
  session. Storage failure applies backpressure and one owned retry worker;
  successful writes acknowledge only the exact committed prefix. Closed
  sessions with failed finalization retain their capacity reservation until
  transcript/status/ownership finalization succeeds.
- `internal/maintenanceconsole`: the local maintenance-shell process
  supervisor, PTY lifecycle, websocket clients, and bounded transcript. The
  executable composition root injects it through the console-domain runtime
  port; API handlers only authorize and audit it.
- `internal/db`: SQLCipher open and schema migrations.
- `internal/databasecatalog`: encrypted database catalog, temporary-path
  cleanup, move ownership, and database lifecycle filesystem operations.
- `internal/tokens`: API token create/hash/revoke/permission storage.
- `internal/connectors/ssh/sshkeys`: gateway-owned SSH key generation, explicit private key import, and vault-backed private key storage used by the SSH connector.
- `internal/connectors/ssh/sshconfig`: conservative SSH config host discovery/parsing for SSH connector form prefill.
- `internal/connectors/ssh/execution`: SSH command execution, SFTP file
  transfer primitives, and host key verification owned by the SSH connector.
  Its `remotemetadata` owner reads bounded GNU/BSD stat responses from an
  authenticated session and preserves exact ownership IDs and full mode bits.
  It cannot authorize an upload, choose commit strategy or own staging cleanup;
  those remain in the transfer execution owner. A supplied metadata session's
  Close must unblock Run, which is drained before the metadata call returns.
- `internal/filetransfer`: file transfer history metadata, progress, status, and
  checksum storage. File contents are not stored in SQLCipher.
- `internal/gatewayoperations`: the command-request, backup, observation,
  message, and maintenance application boundary. It owns workspace-scoped
  command worker admission, cancellation, and terminal persistence. Its
  `transfer` boundary owns file-transfer
  authorization snapshots, connector adapter dispatch, and workspace
  initialization. HTTP route ownership remains in `internal/api/httptransport`.
  The transfer boundary's `runtime` child owns workers and lifecycle state;
  `internal/api` may import the boundary, never that child.
- `internal/transferjobs`: file/batch cancellation and pause gates isolated per
  unlocked runtime, plus terminal persistence recovery through narrow storage
  ports. Runtime shutdown closes the registry and immediately cancels late
  registrations. The `gatewayoperations/transfer` boundary keeps permission,
  adapter dispatch, and audit responsibility; `transferjobs` owns cancellation
  concurrency and the rule that an uncertain local finalization must never turn
  a possibly completed remote transfer into a retry-safe failure. Operational
  drain waits only for accepted file and batch work. Workspace
  shutdown separately cancels and waits for lifetime maintenance jobs, including
  periodic plaintext staging cleanup. This distinction prevents cleanup loops
  from making a completed transfer appear permanently active. A partially
  opened workspace uses the same cancel-and-drain boundary before encrypted
  storage closes, so cleanup workers cannot outlive their database. A pause cycle uses
  one broadcast channel so canceled waiters do not accumulate while a batch
  remains paused.
- `internal/vault`: AES-GCM secret payload encryption inside the SQLCipher database.
- `internal/projectvault`: Project Vault item metadata, encrypted values,
  project sharing, default session bindings, exact-session item tracking, and
  local-operator item and default-binding lifecycles. Its runtime owns mutation
  fencing, generated preview state, binding capability validation through a
  narrow port, required audit calls, and affected-session invalidation;
  `internal/api` maps HTTP input and status codes through narrow ports.
- `internal/sessionenv`: framed one-time session environment envelopes and
  acknowledgement parsing. It never persists plaintext values.
- `internal/vaultrequests`: tracked Prompt/Always Project Vault action request
  contracts, strict action input normalization, persisted approval context,
  lifecycle, idempotency, expiry, cancellation, stale transitions, and the
  claim/effect/finalize/repair/compensation workflow. API ports add transactional
  audit and encrypted Vault effects without merging this flow with connector
  action persistence.
- `internal/vaultsessions`: in-memory exact-session authorization leases for
  Project Vault application. SQL rows persist lease lifecycle/revocation
  metadata only; authorization is never restored after gateway restart.
- `internal/connectortargets`: connector target/profile persistence plus durable
  mutation-finalization intents. A mutation queues Vault-session and
  action-request invalidation in the mutation transaction, finalizes both
  components independently while holding the exclusive delivery gate, and
  keeps later delivery fail-closed until startup recovery has completed every
  pending component.
- `internal/runtimecontrol`: concurrency-safe per-workspace MCP availability
  state. Saved token permissions and the live Started/Stopped switch remain
  separate concepts.

`internal/vault` is the low-level encryption primitive used by credentials and
other encrypted payloads. Project Vault is the user-facing project secret
inventory built in `internal/projectvault`; do not merge these responsibilities.
Project Vault requests also remain distinct from connector action requests:
connector actions execute one connector-owned action against one target/profile,
while Vault requests authorize project-scoped secret inventory changes or
cross-connector session environment delivery. They may share orchestration
helpers, but must not share a persistence model that erases those different
authorization and compensation boundaries.

Large API files should be split by behavior before they become cross-domain
modules. Runtime-heavy domains should move out of `internal/api`; the console
and transfer runtimes are examples of that boundary. Prefer small transport
adapters such as `mcp_auth.go`, `command_request_composition.go`, and the
workflow-specific connector adapter files. Bind complete owner handler sets at
the composition root instead of adding domain behavior directly to `*Server`.

Transport adapters must preserve capability availability as well as values.
Keep an absent required callback `nil`; wrapping it in a non-nil closure bypasses
the owning handler's dependency check and can panic later. Scope admission,
request identity, context, errors, replay flags and unknown outcomes must survive
adaptation unchanged. Test both missing-capability rejection before any workflow
callback and a fully configured positive path through the actual handler factory.

Credential edits share the transaction-owned `updatePreparedCredentialProfile`
operation. It encrypts replacement material, checks the expected secret revision,
updates the profile, and reconciles runtime surfaces in the caller's transaction.
The caller retains its own audit events and post-commit invalidation; do not move
either domain writes or audit outbox writes outside that transaction. Metadata-only
edits must not rewrite ciphertext or advance the secret revision.

Production-size and dependency budgets are release gates, not aspirational
documentation. Connector source files have a tighter ceiling than general Go
files, backend package totals are bounded, and the architecture suite rejects
new internal import fan-out or dependency cycles. The frontend gate builds an
AST-derived graph that includes static imports, re-exports, static template
imports, and literal `import.meta.glob` edges. Non-static module loads fail
closed. The graph, ESLint, and maintenance budgets read the same supported
source-extension inventory from the frontend architecture policy. Static module
imports resolve query/hash-decorated paths to their source owner, including
Vite `?worker` and `?sharedworker` imports (also with `&inline` or `&url`).
The production/test import boundary uses the same identity rules and resolves
frontend `/src/` imports. Plain `?raw` and `?url` imports are data-only: they do
not execute the referenced source or create executable graph/escape edges.
Flags match the full Vite module ID literally, before query/hash removal for
owner resolution; percent-encoded flag names are not decoded. Worker matching
takes precedence over data-only matching. Thus `?raw#module` and `?url#module`
execute source, while `#?raw` and `?url&worker#module` are data-only. These
semantics are checked against offline Vite builds with `write: false`.
The gate caps production modules at 550 lines, rejects unclassified source layers, enforces
layer direction, and rejects connector-kind literals used for branching or
lookup maps outside concrete connector templates.
`internal/api` has no source, package, function, or dependency fan-out budget
exceptions. Keep it below the shared ceilings by moving behavior into its owning
application boundary; do not add an API override or raise a repository ceiling
merely to land a feature. Other composition-root exceptions, if ever required,
must be explicit, narrower than the inherited limit, and justified in review.

Changed-owner discovery reads NUL-delimited Git status/path records and keeps
the exact destination of a rename. Whitespace, tabs, line breaks, Unicode and
Git quoting preferences cannot silently remove a path from changed-owner discovery.

The changed-coverage gate owns browser component behavior. Retry-storage
internals are instead exercised through the Node IndexedDB integration suite in
`frontend/src/lib/api.test.ts`; the public retry facade remains in the browser
coverage ratchet. Async-state owners are registered beside their focused tests
in `frontend/test-suite-manifests.mjs`; the release gate discovers guarded,
abortable, timer-driven, and socket-driven production modules and rejects an
owner without an explicit test mapping.
Critical synchronous behaviors are registered separately in
`frontend/protected-behavior-owner-tests.json`. That manifest is ratcheted
against the trusted Git base, and every declared test must reach its owner in
the frontend import graph. A test may be renamed or consolidated only when a
real replacement preserves that relationship.

## Frontend Boundaries

All application modules and colocated tests in `frontend/src` use TypeScript
with strict checking. Keep native connector contracts at their owning template
boundary rather than introducing universal casts or bypassing runtime response
validation. The test-discovery gate rejects JavaScript source regressions in
this tree; JavaScript tooling outside `src` is not shipped application code.

- `src/pages`: route-level pages.
- `src/components`: reusable UI and domain components.
- `src/lib`: API client, gateway context, hooks, and shared helpers.
- `src/connectors/templates`: connector UI templates. Each connector kind owns
  its form, credential form, row actions, console surface, toolbar actions, and
  display model.
- `src/connectors/profile-lifecycle`: shared target/profile persistence and
  atomic saves. Both standard and database model constructors reuse these
  mutation functions; native serializers keep their distinct target/credential
  types and secret-omission behavior. Persistence does not infer connector kind,
  retry uncertain mutations, or register custom models as standard lifecycles.

Keep token connector-action permission logic in shared hooks such as
`useConnectorPermissions` instead of duplicating it between Console and Tokens
pages.

Route-level pages should render connector-specific UI through
`src/connectors/templates/registry.tsx`. Avoid adding new `if kind === "..."`
branches to pages when the behavior belongs to a connector template.

Target and credential editors use the typed native-family registries
`connector-family-registry.ts` and `credential-registry.ts`. Connector-owned
factory registrations retain native form, row, target, profile, and operation
types inside captured closures. The generic pages receive common lifecycle
commands and presentation projections rather than calling heterogeneous native
model functions. Native row operations stay inside their family provider;
neither the table nor the page dispatches raw operation payloads. The shared
command host coordinates exclusive drafts and active-family status without
depending on connector-specific fields. Template factories may import editor
contract types, but not captured registries or orchestration at runtime.

Credential mutations retain explicit UI ownership through both the model API
call and the follow-up inventory refresh. Closing or replacing an editor or
delete dialog, starting a newer mutation, or unmounting retires older UI
effects, including late refresh warnings. Each delete dialog opening has its
own identity, even when reopening the same row, and confirmation is claimed
synchronously to prevent duplicate dispatch. Retirement does not undo a
committed mutation: a successful save still clears its secret draft and remains
successful, while a retired delete cannot close a newer dialog. Same-owner
refresh failures retain the committed success with a list-refresh warning.

Console navigation, History labels, and permission capabilities use
`console-model-registry.ts`. Each native `consoleModel` is created by the typed
presentation capture, which retains its native decoder and exposes only read
methods. The registry checks capture provenance and connector/catalog identity;
common consumers cannot access form defaults or mutation methods through it.
Presentation decoding must not manufacture persistence or runtime identities.

History detail reads own one dialog opening, including when the same entry is
closed and reopened. A late detail response may fill in the entry's full data,
but it cannot replace labels changed by a successful attach/detach while that
read was pending. A failed detail read leaves the existing preview and newer
labels intact. Switching entries or closing the dialog retires the prior read.

The shared SQL Console admits one manual query at a time, including repeated
Ctrl+Enter events before React renders the busy state. Target or session
transitions retire prior handlers and in-flight results; closing and reopening
the same session identity does not revive an older request. Query admission
remains busy through the activity refresh, and failure releases it for a
deliberate retry without clearing the SQL draft.

SQL spreadsheet exports treat untrusted string cells and column names as text:
CSV and copied TSV prefix an apostrophe when the first non-whitespace/control
character is `=`, `+`, `-`, or `@`. Numeric cells retain their numeric spelling.
TSV replaces embedded tabs and line breaks in both headers and cells with
spaces to preserve row/column boundaries; CSV keeps standard quoted fields.
These are intentionally non-lossless spreadsheet views. The result table and
raw JSON copy/download remain unchanged for exact data transfer.

## MCP Package

`packages/mcp` is published as `@aipermission/mcp`. It should stay small:

- CLI entrypoint
- registry-driven client config and native skill installers
- scoped one-command setup and secret-safe setup diagnostics
- MCP stdio server
- bundled native operator skill and protocol-level server instructions
- tests for config writing and skill installation

The unscoped `aipermission` npm package is only a placeholder that points users to `@aipermission/mcp`.
