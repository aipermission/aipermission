# REST API

This document tracks the public-ish REST surface used by the web UI and MCP bridge. The API is local-only and assumes the encrypted database has been unlocked unless the endpoint is part of setup/unlock.

The web REST API is not a remote multi-user API. After database unlock, protected web REST endpoints require a local HttpOnly browser session cookie. Mutating requests send a double-submit CSRF header/cookie pair and `X-AIPermission-Workspace`, the workspace identity observed by that browser tab. Recovery, diagnostics, and file download GETs also require the workspace header so a workspace switch cannot return data from a different unlocked database. Browser WebSocket attach routes carry the same binding in the required `workspace` query parameter because the WebSocket API cannot set custom request headers. A valid session without the required matching workspace binding is rejected with `409 Conflict`; clients must refresh instead of replaying the operation against another workspace. Setup and recovery mutations that can run while locked require the header only after a workspace is unlocked. MCP endpoints do not use browser cookies or this workspace binding; they authenticate with API tokens.

Browser requests that explicitly pin a workspace must send that exact binding
and verify the response workspace header before accepting success or rejection.
Missing or mismatched headers leave a dispatched mutation unconfirmed; they do
not authorize a workspace switch, a definitive rejection, or blind replay.
Unpinned database-switch requests retain their normal workspace discovery.

Ordinary browser JSON reads also send the tab's captured workspace and reject a
successful reply with a missing or different workspace header before exposing
its data or settling a retry. A changed-workspace hint cannot override that
ownership check. Unlock-status discovery remains available while locked; when
it reports a different unlocked database, the old workspace view is discarded
and the page reloads. Successful database switches invalidate sibling views.

Workspace-bound download, diagnostics, and browser attach routes do not support
`HEAD`. Session and workspace validation run first: a stale or missing workspace
binding receives `409 Conflict`; a matching authenticated request receives
`405 Method Not Allowed` with `Allow: GET`. No export, download audit, or console
attach is started for `HEAD`, and its response has no body. Ordinary status and
health routes retain their existing method behavior.

The machine-readable [OpenAPI contract](openapi.json) is generated from the
core route registration source, connector-owned adapter route catalogs, and a
single schema catalog in `backend/internal/restcontract`. Backend tests block
core or adapter route and schema drift.
Typed response validation checks inclusive integer `minimum`/`maximum` bounds
with exact signed 64-bit comparisons, rejecting fractional or overflowing
values and invalid bounds. A generated schema or a passing response validator
does not claim complete JSON Schema support for every keyword.
Shared error, target/profile/action, approval, history, and audit response
families are typed. Operations that have not yet migrated remain explicitly
marked `route-inventory`; this document remains authoritative for those request
and response shapes.

## Error Shape

Setup and unlock classify invalid selections as `400`, rejected credentials as
`401`, and database ownership/existence conflicts as `409`. Unexpected internal
errors use a generic `500` response instead of returning filesystem details.
Deliberate migration recovery guidance, including a retained snapshot path,
remains available in the known initialization-conflict response.

Errors use a JSON object:

```json
{
  "error": "message",
  "code": "stable_machine_readable_code"
}
```

`code` is optional and appears when the endpoint can classify the failure with a
stable machine-readable value. Clients should branch on `code` when present and
must not parse the human-readable `error` string.

Request bodies reject unknown fields where structured decoding is used.
Resource-bearing JSON also rejects malformed UTF-8 and unpaired Unicode
surrogate escapes before typed decoding or action dispatch. Valid Unicode,
including literal replacement characters, retains its exact identity. The
same validation applies to JSON `relative_paths` in multipart file uploads.

JSON request bodies are limited to 1 MiB by default. The two connector-action
execution routes, `POST /api/connector-actions/local-run` and
`POST /api/mcp/connector-actions/call`, allow up to 32 MiB because a connector
may carry its own explicitly bounded binary input as encoded action data.
Oversized JSON returns `413 Payload Too Large` with
`code: "request_body_too_large"`. Database restore and file-transfer multipart
routes use their separately documented route-specific limits; they do not
inherit the JSON allowance.

## Health And Unlock

```txt
GET  /health
GET  /api/status
GET  /api/unlock/status
POST /api/unlock/setup
POST /api/unlock
POST /api/backup/import
POST /api/databases/switch
POST /api/databases/rename
POST /api/databases/delete
POST /api/databases/delete-locked
POST /api/databases/change-password
POST /api/lock
```

`/health` is a lightweight process health check and does not require an unlocked database.

`POST /api/databases/rename` requires `database_name` and `current_password`.
The password is verified before the active runtime is closed and is used only
to recover the original runtime if the filesystem move fails. It is not stored.

`/api/status` returns public gateway status and configuration shape for the web
UI. It does not expose local database file paths. The `audit` object combines
process-local write diagnostics with durable outbox health: pending event
count, oldest pending timestamp, retried event count, dispatcher failure count,
last delivery error/failure, and last successful delivery. A `degraded` status
means the local audit projection needs attention; committed outbox events remain
in the encrypted database for retry. Security-sensitive local mutations and
their audit intent commit atomically. Read observations and remote-side-effect
telemetry are a separate best-effort class. See
[ADR 0007](../adr/0007-transactional-audit-outbox.md).

Most `/api/*` application endpoints return `423 Locked` until a database is unlocked. Setup/import/unlock endpoints remain available while locked. After a database is unlocked, protected web REST endpoints return `401 Unauthorized` if the local browser session cookie is missing or invalid.

The browser session and local connector retry cookies are scoped by the local
HTTP origin and bound to the active local database identity. A restored copy
with the same embedded workspace UUID receives a distinct retry identity, so a
pending mutation from the source database cannot be replayed accidentally from
the restored copy.

Database unlock is process state. Closing the browser does not lock the backend. If the browser session cookie is deleted or expires while the backend remains unlocked, `GET /api/unlock/status` returns `state: "session_required"` and the UI asks for the same database password to issue a new session cookie. Unlock status lists database IDs/names/states for the UI, but omits local filesystem paths. `Switch` can move the UI context to another already-unlocked database without stopping work in the previous workspace.

If a target database is locked, `switch` requires its password. If the same API token exists in more than one unlocked database, MCP authentication returns `409 Conflict`.

`POST /api/databases/delete-locked` is available from the locked unlock screen
for local database cleanup. It requires the selected database id and that
database password, validates the encrypted file without running schema
migrations, and deletes only the local database file. It is intended for
removing old pre-0.2 source databases after migration.

## Projects

```txt
GET /api/projects
POST /api/projects
PUT /api/projects/{id}
DELETE /api/projects/{id}
GET /api/tokens/{id}/project-scopes
PUT /api/tokens/{id}/project-scopes
GET /api/tokens/{id}/project-capabilities
PUT /api/tokens/{id}/project-capabilities
```

Projects organize connector targets for one local developer. Existing targets
are assigned to the protected `Ungrouped` project during migration. Creating a
project initializes a disabled project-scope row for every existing API token;
enable it explicitly before MCP discovery or execution. Existing scope states
and revisions do not change. New token creation still enables all projects
active at that time; it never opts that token into later project creation.
Renaming a project preserves its stable slug. A project can be archived only
after its active connector targets have been moved elsewhere; `Ungrouped`
cannot be archived.

Token project scopes are an MCP visibility boundary above target/profile/action
permissions. `GET` returns every active project with its enabled state plus a
`revision`. `PUT` accepts
`{"enabled_project_ids":[1,2],"expected_revision":"..."}` and replaces the
token's project scope.
Disabling a project hides all of its connector targets from MCP discovery and
prevents connector actions for that project, while preserving the underlying
per-action grants for later re-enablement.

The Console keeps project-scope reads separate from the owned visibility
mutation. Inventory polling for the same target cannot cancel that mutation;
refreshes defer the token's scope read while it is saving. Switching target or
removing the token retires the old UI result, not an already admitted server
mutation. After returning, the Console reloads the authoritative snapshot.

Project capability responses use the same `revision` / `expected_revision`
contract. These three full-list authorization APIs reject a missing revision
with `400 Bad Request` and a stale revision with `409 Conflict`; callers must
reload instead of overwriting a newer authorization edit.

Project capabilities are separate from connector action permissions. The
capability response includes the supported definitions and the token's
explicit grants. `vault.metadata.read` accepts `always_run`;
`vault.item.generate` and `vault.session.apply` accept `approval_required` or
`always_run`. Omitting a capability disables it. Enabling project visibility
never creates a Vault capability grant automatically.

## Connector Catalog And Targets

```txt
GET /api/connectors
GET /api/connectors/{kind}
GET /api/targets
GET /api/connector-targets
GET /api/connector-targets/inventory
POST /api/connector-targets/with-profile
POST /api/connector-targets
POST /api/connector-targets/ping
POST /api/connector-targets/test
GET /api/connector-targets/{id}
PUT /api/connector-targets/{id}/with-profile/{profile_id}
PUT /api/connector-targets/{id}
DELETE /api/connector-targets/{id}
POST /api/connector-targets/{id}/operations/{operation}
GET /api/connector-targets/{id}/profiles
POST /api/connector-targets/{id}/profiles
POST /api/connector-targets/{id}/profiles/{profile_id}/provision
PUT /api/connector-targets/{id}/profiles/{profile_id}
DELETE /api/connector-targets/{id}/profiles/{profile_id}
POST /api/connector-targets/{id}/profiles/{profile_id}/test
GET /api/connector-targets/{id}/profiles/{profile_id}/actions
POST   /api/connectors/ssh/host-keys/approve
```

Connector catalog endpoints expose built-in connector metadata for the local
UI. They do not return credential secrets and do not execute actions.
Connector-owned credential resource endpoints, such as SSH key resources, are
listed in [Connector Credential Resources](#connector-credential-resources).

`GET /api/connectors` returns stable connector summaries:

```json
{
  "items": [
    {
      "kind": "postgres",
      "label": "Postgres",
      "version": "0.2"
    },
    {
      "kind": "ssh",
      "label": "SSH",
      "version": "0.2"
    }
  ]
}
```

`GET /api/connectors/{kind}` returns connector metadata, target schema,
credential schemas, and generic AI-readable help text. The connector action
catalog is stable for a connector kind; the target/profile actions route below
returns that same action shape with the selected target/profile context.

`GET /api/targets` returns the unified target/profile list used by the console
and permission UI. Every target/profile pair uses the same connector-ref shape,
including `ssh:3:5`, `postgres:7:11`, and `mail:13:8`. Secret payloads are never
included.

`GET /api/connector-targets/inventory` returns active targets, active profiles,
and connector action definitions in one response for permission-management UI.
Use it when a screen needs the target/profile/action graph; use
`GET /api/connector-targets` for lightweight target lists.

Connector target responses never include decrypted credential payloads. A target
contains non-secret connector configuration, and one or more credential profiles
contain public credential metadata plus encrypted secret material that is only
resolved during approved execution.

Generic target create shape:

```json
{
  "project_id": 2,
  "connector_kind": "postgres",
  "name": "main-db",
  "config": {
    "connection_mode": "direct",
    "host": "127.0.0.1",
    "port": 5432,
    "database": "app",
    "ssl_mode": "auto",
    "transport_target_ref": ""
  }
}
```

Postgres supports `connection_mode=direct` and `connection_mode=over_ssh`.
When `over_ssh` is used, `host` and `port` are resolved from the selected SSH
server and `transport_target_ref` must point at an SSH connector profile such as
`ssh:3:5`. New Postgres targets default to `ssl_mode=auto`: direct remote hosts
resolve to `verify-full`, while loopback and SSH-tunneled targets resolve to
`require`. Existing explicit modes are preserved, and legacy targets without a
stored `ssl_mode` continue to resolve to `require` until the operator selects a
new mode. `require` encrypts traffic without verifying server identity;
`prefer` and `disable` weaken transport security further and should be
deliberate operator choices.

`POST /api/connector-targets/with-profile` creates a connector target and its
initial credential profile in one database transaction:

```json
{
  "target": {
    "connector_kind": "postgres",
    "name": "main-db",
    "config": { "host": "127.0.0.1", "port": 5432, "database": "app" }
  },
  "profile": {
    "kind": "username_password",
    "label": "readonly",
    "public": { "username": "app_reader" },
    "secret": { "password": "..." }
  }
}
```

SSH target create/update shape:

```json
{
  "connector_kind": "ssh",
  "name": "worker-2",
  "config": {
    "host": "159.69.12.186",
    "port": 22,
    "description": "maintenance target",
    "startup_input_after_connect": "",
    "force_shell_command": ""
  }
}
```

SSH username/key material belongs to the selected credential profile, not the
target config. The UI may accept `username` and `ssh_key_id` while creating an
SSH target so it can create the first profile in one step, but saved target
config remains non-secret endpoint metadata.

`startup_input_after_connect` and `force_shell_command` are optional advanced
SSH compatibility settings. They are intended for appliances that show an
interactive menu before a normal shell, such as some NAS devices. The startup
input is written exactly to the PTY after connect. The forced shell command
starts that command instead of the default SSH shell. Leave both empty for
normal Linux servers.

Direct console-session request parameters cannot override the saved forced
command. Only a connector-owned nested transport launch may select its own
command; this delegation is not a client JSON field.

Target-specific custom hints are not accepted by the connector target API in the
current MVP. Connector help may still return gateway-generated operational
hints, such as safe package verification or bounded log commands.

`POST /api/connector-targets/test` tests an unsaved connector target payload
before save when the connector supports draft tests. In 0.2.x this draft-test
route is implemented for the SSH adapter because host-key approval and
gateway-managed key selection happen before the target is saved. Other
connectors should normally use saved profile tests through
`POST /api/connector-targets/{id}/profiles/{profile_id}/test`.

`POST /api/connector-targets/ping` runs four bounded TCP reachability checks
from the selected connection mode. This is a local UI helper for connector forms
and does not use credential secrets or connector action permissions. It checks
the service port, not ICMP ping:

```json
{
  "project_id": 2,
  "host": "127.0.0.1",
  "port": 5432,
  "mode": "over_ssh",
  "transport_target_ref": "ssh:3:5",
  "attempts": 4
}
```

When `mode=over_ssh`, the TCP checks are dialed through the referenced SSH
connector profile so the result matches what Redis / Valkey, Postgres, RabbitMQ, or a
future TCP-backed connector would see from that SSH target. `project_id` is
required, and the transport target must belong to that same project.

If the request is canceled or its deadline expires during the checks, the
handler returns `408` instead of publishing a completed reachability result or
completed ping observation. A probe's own timeout while the request is still
active remains a failed attempt in the normal `200` measurement response.

`POST /api/connector-targets/{id}/operations/docker-check` runs a read-only,
on-demand Docker status command through the SSH connector adapter. It does not
persist inventory or poll in the background. The response includes whether
Docker is available and the current running containers:

```json
{
  "target_id": 3,
  "target_name": "worker-2",
  "available": true,
  "ok": true,
  "containers": [
    {
      "id": "abc123",
      "name": "web",
      "image": "nginx:alpine",
      "status": "Up 2 minutes",
      "ports": "0.0.0.0:8080->80/tcp"
    }
  ],
  "exit_code": 0,
  "duration_ms": 320
}
```

If Docker is installed but the status command fails, the response keeps `available: true` and returns `ok: false` with stderr/stdout details. The UI shows this as a Docker access/service problem rather than as an empty container list.

`POST /api/connector-targets/{id}/operations/docker-logs` reads the latest logs
for one container from the selected SSH target. The request body is:

```json
{
  "container_ref": "abc123",
  "tail": 300
}
```

The backend runs a bounded `docker logs --tail N --timestamps` command through
the SSH connector and returns stdout, stderr, exit code, and duration. `tail` is
optional, defaults to 300, and is capped at 5000 lines. This endpoint is
on-demand; it does not poll or persist Docker inventory.

If a test or SSH-backed action reaches an unknown host key, the backend returns:

```json
{
  "error": "ssh host key approval required",
  "code": "unknown_ssh_host_key",
  "host_key": {
    "host": "159.69.12.186",
    "port": 22,
    "hostname": "159.69.12.186:22",
    "key_type": "ssh-ed25519",
    "fingerprint_sha256": "SHA256:...",
    "public_key": "hex:HOST_PUBLIC_KEY_BYTES"
  }
}
```

The UI asks the user to verify and approve the fingerprint. The `public_key` response uses hex-encoded SSH key bytes so token redaction cannot corrupt Base64 substrings. `POST /api/connectors/ssh/host-keys/approve` records the key in the local `known_hosts` file and also accepts the earlier Base64 encoding.

`DELETE /api/connector-targets/{id}` removes the connector from active local
use by archiving the target and hiding its credential profiles from future
permission checks. Connector action requests, history rows, and audit records
remain readable for review. SSH targets also support `?remove_key=true`, which
first connects with the target's gateway key, removes remote
`~/.ssh/authorized_keys` entries containing that public key blob, then archives
the local target. This handles changed comments or authorized_keys options. If
remote cleanup fails or cannot be confirmed, the local target remains active.
Exact confirmed absence or a matching prior durable confirmation permits local
archival even when this attempt removes no new entries. A successful response
can therefore contain `remote_key_removed: false` and `remote_keys_removed: 0`;
the removal count is not proof that archival failed.

Active transfers and outstanding remote staging cleanup block deletion of the
owning target or profile with `409 Conflict`, before closing its consoles or
attempting remote key removal. Wait for completion or cleanup and retry.
Transfer creation rechecks the target and profile after preflight.

`POST /api/connector-targets/{id}/profiles` creates one credential profile:

```json
{
  "kind": "username_password",
  "label": "readonly",
  "public": {
    "username": "app_readonly"
  },
  "secret": {
    "password": "local-password"
  },
  "risk_label": "read-only"
}
```

Responses include profile refs such as `postgres:7:11`, which bind a connector
kind, target id, and credential profile id without exposing the encrypted
secret payload.

`POST /api/connector-targets/{id}/profiles/{profile_id}/provision` asks a
connector to create a managed external credential through the selected profile
and then stores the generated credential profile encrypted in AIPermission. The
built-in Postgres connector uses this to create scoped database roles with
random passwords. Managed profiles carry public metadata so deleting the local
profile can run connector cleanup before the profile is archived.
The Postgres `managed_` metadata namespace is connector-owned: ordinary profile
creation cannot assert managed ownership, and edits preserve recorded fields
including their absence. A managed profile's username cannot be changed or
normalized into another role identity through editing.

```text
GET /api/connector-targets/{id}/profiles/{profile_id}/backup
POST /api/connector-targets/{id}/profiles/{profile_id}/restore
```

`GET /api/connector-targets/{id}/profiles/{profile_id}/backup` asks a connector
with backup support to produce a downloadable backup artifact through the
selected credential profile. The built-in Postgres connector returns a plain SQL
dump generated by `pg_dump`. The Postgres connector reads `server_version_num`
through the same CLI connection and selects a verified matching-major
`pg_dump`, preferring the gateway's versioned client installation. Gateway
images bundle clients 14 through 18. Native installations can use a matching
client on `PATH`; a missing or mismatched client fails before dumping with an
installation hint. Newer-client output is not silently rewritten for older
servers. Artifact metadata includes `server_major` and `dump_major`.

`POST /api/connector-targets/{id}/profiles/{profile_id}/restore` restores a
connector backup artifact through the selected credential profile. The route
expects `multipart/form-data` with a `dump` file field and a `confirm_target`
field matching the connector target name exactly and a caller-stable
`idempotency_key`. Before dispatch, the gateway hashes the complete artifact
and durably claims that key for the exact target, profile, filename, size, and
digest. Replays never dispatch a second restore, and a key reused for another
artifact is rejected. The file limit applies to the artifact itself; the HTTP
boundary allows only a small, bounded multipart envelope beyond it. The
built-in Postgres connector validates the exact declared size and rejects psql
control commands such as `\\set`, `\\quit`, `\\include`, and inline `\\gexec`
outside quoted SQL content. Only one canonical, matching `\\restrict TOKEN` /
`\\unrestrict TOKEN` pair with an alphanumeric or underscore token is accepted.
Validated dump restriction markers are removed from the private staged stream;
COPY data is preserved. The gateway enters `psql` restricted mode with its own
unpredictable key before the staged SQL and exits it only after the complete
stream, so the artifact cannot enable local shell or file meta-commands.
It then streams the staged SQL to `psql` with
`ON_ERROR_STOP` and requests `psql`'s single-transaction mode. This is not an
atomicity guarantee for arbitrary SQL: explicit transaction control in the
artifact can end or replace that wrapper transaction. It ignores user `psqlrc`
files and appends a one-time
completion marker to prove that `psql` consumed the complete upload. SQL with
top-level explicit transaction control is reported as `outcome_unknown` even
when that marker is observed. `PREPARE TRANSACTION` is included in this
boundary; ordinary SQL `PREPARE name AS ...` remains valid. Every failure or
missing completion marker after process start is also terminal
`outcome_unknown`; inspect the target database before deciding whether to retry.
Every dispatched restore records a required terminal audit event, including
failed, canceled, and uncertain outcomes. An audit persistence failure is
reported explicitly and remains attached to the durable restore operation; it
must not be retried without inspecting the target.

The route holds the workspace's exclusive target/profile mutation gate from
profile resolution through terminal persistence. Configured history retention
later removes terminal operation detail but leaves a non-secret 30-day replay
tombstone. Reusing the same key returns its recorded terminal status; reusing it
for a different artifact remains a conflict.

`PUT /api/connector-targets/{id}` updates connector target metadata and
non-secret config. Connector-specific runtime behavior, such as SSH remote-key
cleanup, host-key approval, persistent console, and SFTP-backed file transfer,
is owned by the connector implementation.

Target/profile updates and deletions persist a lifecycle-finalization intent in
the same SQL transaction as the mutation. The gateway then invalidates affected
Vault sessions and tracked connector requests independently before releasing
the exclusive delivery gate. If either cleanup cannot be confirmed, the
mutation remains committed and the API returns `409` with
`connector_lifecycle_finalization_pending`; connector delivery stays blocked
until workspace-open recovery completes the pending intent. Clients must reload
state rather than retrying the already committed mutation.

`PUT /api/connector-targets/{id}/with-profile/{profile_id}` updates the target
and one credential profile in one database transaction. Prefer it for add/edit
forms that present target and profile fields together. The nested `profile.secret`
uses the same merge rules as the profile-only PUT below.

`POST /api/connector-targets/{id}/operations/{operation}` runs a connector
template UI operation for one saved target when that connector adapter supports
the operation. The built-in SSH adapter currently backs on-demand Docker checks
and bounded Docker log reads through operations such as `docker-check` and
`docker-logs`. These operations are local UI helpers, not generic connector
actions and not MCP tools.

Mail's `oauth-status`, `oauth-begin`, `oauth-finish` and `oauth-disconnect`
operations use this local browser route with an exact saved profile:
`{"profile_id":"2","input":{}}`. The profile ID is a canonical decimal string.
`oauth-finish` instead accepts `input` containing only `state` and `code` from
the same-tab provider callback. Existing authenticated cookie, CSRF, browser
origin and workspace checks apply; these are not MCP or remote integration
endpoints. Begin derives the loopback redirect from the validated browser
origin, never from an arbitrary supplied callback URL.

Status returns `{"status":"connected"}`, `disconnected` or `refreshing` without
tokens. Begin returns only `authorization_url` and `expires_at` for a five-minute
PKCE attempt. Finish verifies the exact saved mailbox before storing the grant;
disconnect removes the local grant, not the provider's application consent.
Tokens and verifier material never appear in responses. Codes are single-use:
after an uncertain finish, inspect status rather than replaying the code. See
[Mail setup](../setup/mail.md#connection-lifecycle) for lifecycle and scope rules.

The Postgres adapter exposes read-only `role-lifecycle-status` on this same
authenticated local UI route. Use `{}` for the first page or
`{"after_resource_id":"64"}` for a continuation. Responses contain `target_id`,
at most 64 `entries`, `has_more` and `next_after_resource_id`. Entry `resource_id`
and continuation IDs are canonical decimal strings, preserving large IDs.
An empty list is `entries: []`, not evidence of remote cleanup. This inspection
does not dial a server, read secrets, adopt a role, release a lifecycle fence or
repeat any mutation. It lists the exact local target, not other same-cluster
aliases. Response paging currently does not bound the underlying journal scan.
Unavailable or corrupt journal evidence returns a sanitized conflict response.
The scan validates journal evidence outside the returned page, including rows
before the cursor. `BenchmarkHistoryForTarget` measures decode/filter cost for
100, 1000 and 10000 records; it excludes SQLite I/O and is not evidence of a
bounded storage scan. A future indexed inspection path must preserve the
documented corruption/fencing contract rather than silently skipping it.

The optional credential-backed operator contract uses the same route with
`{"profile_id":"2","input":{...}}`. The profile ID must be canonical positive
decimal text. Core acquires exclusive workspace lifecycle admission, reloads
the target and selected active profile, validates the profile kind, decrypts
only that profile, and masks audit and response payloads with its credential
boundary. This contract does not deliver action or console lifecycle capabilities
to its adapter and is not a new MCP action or token permission mode.

Postgres `role-lifecycle-reconcile` accepts `input: {"expected": ENTRY}` using a
complete entry from the current role-history page, including its generation.
The selected admin profile must still match the recorded local authority;
selecting another profile does not adopt or rebind the role. A required intent
audit precedes the remote connection. Under a catalog fence, the connector checks
cluster, database, successor, role OID, exact name and operation marker, and keeps
that fence through the durable decision's write and fresh readback. Exact presence
can confirm a bound provisioning intent or restore an interrupted cleanup intent
to `provisioned`. No CREATE, grant, ownership transfer, revoke or DROP is repeated.
The success response contains `target_id`, the confirmed `entry`, and
`evidence: "exact_remote_identity_present"`. It does not recover a password or
publish a credential profile. Unbound, missing, changed or terminal role evidence
remains unresolved; absence never confirms cleanup. Continuous authoritative
cluster history is required: this check cannot establish provenance after a
clone, point-in-time restore or privileged reconstruction.

Postgres `role-lifecycle-cleanup` accepts
`input: {"expected": ENTRY, "confirmed_role_name": "exact role name"}`.
Only a fresh `provisioned` entry is eligible. This operator operation can clean
an orphan role whose remote provisioning committed without local profile
publication. First reconcile a bound interrupted provisioning intent by exact
presence, then review the new generation before deciding to clean it up.
The selected original admin authority, required intent/terminal audits and
catalog identity fence are the same as the credential cleanup workflow. The
connector uses its existing transaction plan to reassign owned objects, revoke
supported privileges and drop the exact role; it never uses `DROP OWNED`.
It returns `evidence: "acknowledged_remote_cleanup"` only after remote commit
and durable confirmation. It does not create, delete or edit a local profile.
Interrupted cleanup remains unresolved; neither absent roles nor a lost commit
acknowledgement authorize replay. Markerless profiles still require explicit
adoption or manual external-cleanup evidence, not this operation.

The connector's local role-history dialog offers presence decisions only for
bound provisioning or cleanup intents, and remote cleanup only for provisioned
entries. Cleanup also requires typing the exact role name. Both require the
recorded admin profile and an explicit acknowledgement of continuous
original-cluster history; changing the
selected profile or displayed role evidence invalidates that acknowledgement.
Refresh, pagination and dismissal are disabled while the decision and its
evidence reload are pending. Every response, including an uncertain or malformed
response, is followed by a fresh history read, never an automatic mutation retry.
If that read fails, the previous entry is discarded and no further decision is
offered until history can be loaded again. A workspace change invalidates the
dialog and permits dismissal without applying a late response.

Failed verification returns `409` with `role_reconciliation_required`. If the
required terminal audit cannot be confirmed, the code is
`role_reconciliation_audit_outcome_unknown`; a local decision may already have
been recorded. Reload role history and inspect the audit rather than submitting
the same stale snapshot or blindly repeating the original operation. Connection
and pre-audit cancellation remain attached to the request; terminal audit is
attempted with a detached five-second deadline.

`PUT /api/connector-targets/{id}/profiles/{profile_id}` updates one credential
profile. For this PUT and the combined PUT, the following profile fragments
illustrate how secret fields are merged. Keep the required profile metadata
alongside these fields. All changes remain subject to connector validation.

| Profile fragment | On successful update |
| --- | --- |
| Omit `secret` | Keep the encrypted payload and its revision. |
| `{"secret":{}}` | Retain all fields, re-encrypt and advance the secret revision. |
| `{"secret":{"access_key_id":"example"}}` | Change only that field, preserving other fields, and advance the revision. |
| `{"secret":{"session_token":null}}` | Remove the optional field and advance the revision. |

Omitting a field inside the object does not clear it. Explicitly clear an
obsolete optional field when changing credentials.

`DELETE /api/connector-targets/{id}/profiles/{profile_id}` archives one
connector credential profile. Archived profiles are hidden from future
permission checks, while previous action requests and history keep their target
and profile labels. Built-in SSH follows the same profile lifecycle as other
connectors: deleting a profile cancels that profile's live-console runtime, and
deleting the target handles persistent console, file-transfer, and
authorized_keys cleanup state together.
Managed connector profiles can also perform external cleanup before the local
profile is archived. For example, deleting a Postgres credential profile created
by AIPermission verifies the saved cluster/database/role identity under a catalog
fence, reassigns current-database objects to the recorded admin role, revokes
supported privileges, and then drops the role. It never uses `DROP OWNED` to
delete objects. Shared ownership, other-database dependencies, missing catalog
privileges, changed authority or unresolved lifecycle evidence reject automatic
cleanup. Older managed profiles without durable identity evidence require
operator adoption or manual reconciliation; matching a username alone is not
sufficient. Missing role names never prove successful cleanup. The local
profile is archived only after the connector reports completed external cleanup;
the redacted cleanup summary is retained in the deletion audit event.

Managed Postgres provisioning stores connector-owned `managed_identity` evidence
in the public profile metadata, backed by an encrypted connector-scoped resource
journal. Ordinary profile create/edit requests cannot supply or replace the
connector's `managed_*` lifecycle metadata. Intent precedes remote role creation;
exact OID binding precedes COMMIT. Cleanup intent precedes destructive dispatch.
Ambiguous cleanup COMMIT leaves unresolved evidence instead of authorizing a
blind retry.

Credential provisioning's local profile, runtime surfaces and required audit are
published in one transaction. Automatic remote compensation requires confirmed
local rollback or proof that no local transaction began. A commit/rollback error
alone is not that proof. The transaction owner must first establish finality or
retire its uncertain physical connection: uncommitted rows visible on a reused
connection are not evidence of publication. After that boundary, fresh exact
readback of the fully prepared profile may confirm success and return `201`. Missing,
changed or unreadable evidence returns `409` with
`profile_persistence_outcome_unknown`; no remote cleanup is dispatched, and a
required reconciliation audit is attempted. If that audit cannot be persisted,
the API returns `500` with `provisioning_reconciliation_audit_failed`. Inspect
local and remote state before creating a new user or retrying the mutation.

`POST /api/connector-targets/{id}/profiles/{profile_id}/test` runs the
connector's side-effect-free connection test when the connector implements one.
The response includes `ok`, connector-specific `status`, message, and duration.

`GET /api/connector-targets/{id}/profiles/{profile_id}/actions` returns the
stable action contract for the selected target/profile pair. The route is
contextual for labels, refs, and future validation metadata; it should not make
the action catalog depend on network state or raw credential values.

The shared action projection preserves numeric data across persistence, replay,
MCP and browser clients. Safe integers and round-trippable decimals remain JSON
numbers. Integers outside `[-9007199254740991, 9007199254740991]`, decimals that
would be rounded, overflow/underflow values and negative zero become their exact
numeric text as JSON strings. Oversized numeric tokens (over 1024 bytes) also
remain strings rather than incur unbounded rational-comparison work. Existing
strings are unchanged; output/redaction limits still apply. Clients must not
coerce these strings to JavaScript `Number`. This boundary cannot reconstruct
precision already lost by an upstream driver or service.

Postgres `query_readonly` is defense-in-depth, not a SQL sandbox. Schema-qualified
typed literals are rejected for ASCII, Unicode, quoted, and `U&"..." UESCAPE`
identifier forms: user-defined domain checks can have side effects even for an
ordinary database role inside a read-only transaction. The action rejects
obvious writes plus session/transaction and dynamic-execution statements such as
`SELECT INTO`, `SET`, `NOTIFY`, `PREPARE`, and `EXECUTE`. It also runs inside a
read-only transaction, accepts only an audited set of read-only `pg_catalog`
functions, restricts read-query name resolution to `pg_catalog`, caps rows and
output bytes, and applies a statement timeout. Application relations therefore
must be schema-qualified, for example `public.orders`. Unknown,
extension-provided, schema-qualified non-catalog, and quoted function calls are
rejected. Operators should still use dedicated
least-privilege database roles and prefer `approval_required` for ad-hoc
queries over sensitive data.

Postgres and SQL Server also expose the explicitly authorized `execute_sql`
action through these same routes. It always has write authority and a
non-idempotent retry policy, including for SELECT text submitted in that mode.
Data/schema changes and routines may commit before a later error; dispatched
failures are conservatively `outcome_unknown`, not automatic rollback or safe
retry. See [Explicit SQL Execution](../setup/sql-execution.md) for the bounded
input/result contract and action-scoped transaction semantics. Existing read
permissions do not grant this new action.

Postgres network cleanup is bounded independently of the action context:
rollback and connection close each receive up to five seconds after cancellation
or a query error. Cleanup preserves the original query outcome and always
attempts connection close even when rollback fails or times out; a silent server
cannot retain the handler indefinitely through its rollback response.

ClickHouse exposes `get_databases`, `get_tables`, `describe_table`, and
`query_readonly` through the same target/profile/action routes. It uses the
native ClickHouse protocol over Direct or generic Over SSH network transport.
`query_readonly` accepts one `SELECT`, `WITH`, `SHOW`, or `EXPLAIN` statement,
sets ClickHouse `readonly=1`, and caps execution time, rows, cell size, and
persisted output bytes. It is not a SQL sandbox; use a dedicated read-only
ClickHouse credential profile and prefer `approval_required` for exploratory
queries.

Docker mutation actions use the same unknown-outcome contract. A dispatched
`start_container`, `stop_container`, or `restart_container` whose CLI response
fails is `outcome_unknown` with `retry_safe: false`; a CLI exit code alone is
not proof that the daemon did nothing. `container_exec` uses a per-invocation
inner-command completion record to distinguish an observed user-command exit
from a lost Docker reply. Missing or inconsistent records on nonzero CLI
responses remain uncertain, and unconfirmed output is withheld. This record
is an observation mechanism, not a sandbox or protection against hostile code
running inside the container. Inspect external state and reconcile the original
request before retrying with a new idempotency key.

## Console Commands

```txt
POST /api/console/bulk-exec
GET  /api/console/capacity
GET  /api/console/capacity/attach
POST /api/console/capacity/close
GET  /api/settings/console-cleanup
PUT  /api/settings/console-cleanup
GET  /api/console/sessions
POST /api/console/sessions
GET  /api/console/sessions/{id}
POST /api/console/sessions/{id}/input
POST /api/console/sessions/{id}/close
GET  /api/console/sessions/{id}/attach
POST /api/console/runtime-surfaces/{id}/restart
POST /api/console/targets/{id}/restart
```

`GET /api/console/capacity` returns the current workspace's
finite console limit, retained-session count, free slots, revision, observation
time and transcript-free session metadata. It is a short UI-authenticated read,
not an MCP tool. `GET /api/console/capacity/attach?workspace=<id>` upgrades through
the existing authenticated WebSocket boundary, releases the workspace read lease
on upgrade, and sends only revision-change notifications. It never reads database
metadata after upgrade. The sidebar and dialog share one watch, coalesce changes,
and reconcile every 30 seconds; hidden tabs stop watching. Terminal output only
updates activity in memory. Idle watchers do not hold up database Lock/Switch.

`POST /api/console/capacity/close` requires UI authentication, workspace/CSRF
binding and a local operator. Body: `idle_minutes` and `sessions`, with each
selection containing `id`, `generation`, and the exact `last_activity` timestamp
from the snapshot. Supported bulk thresholds are 10, 20, 30 (UI default), 45, 60,
120, 180 and 360 minutes. Zero is allowed only for one explicitly selected
session. At most the shared console limit can be submitted, without duplicates.
The backend rechecks activity and tracked execution atomically before closing;
changed, running, unfinished or untracked sessions are protected. Results return
`closed`, `skipped`, and `uncertain` ID arrays and are audited. Do not blindly
retry an uncertain mutation; refresh and inspect the exact session first.
Closing affects that shell and its viewers. Inactivity does not prove detached
remote work has stopped. This is separate from per-token request storage capacity.
Manual terminal input retains cleanup protection for the lifetime of that
session, even if best-effort History recognizes a prompt or a later automated
command completes. Prompt-shaped process output does not prove manual work
exited. Use normal explicit End Session/restart after reviewing such a session.

The dialog searches loaded connector/session names, kind, owner and session ID
without an additional gateway request. Search does not clear the reviewed idle
selection; confirmation lists every exact session that will be attempted.

`GET /api/settings/console-cleanup` returns `enabled` (default false) and
`idle_minutes` (default 60). `PUT` requires both fields, local UI authentication,
the matching workspace and CSRF. The idle threshold must be one of 10, 20, 30, 45,
60, 120, 180, 360 minutes; zero is not an automatic-cleanup option. Policy and audit
commit together in the encrypted workspace. Saving does not immediately close
sessions. Checks run at the start of each hour while that workspace is unlocked,
with a 30-second operation budget, and stop when its console manager shuts down.
Disabled cleanup reads only its small policy row, without scanning sessions.

Automatic cleanup reuses the same exact-identity/activity and tracked-work guards
as reviewed cleanup. Startup commands, interrupted work without confirmed exit,
and uncertain manual work remain protected. The operator's opt-in includes idle
agent sessions and attached viewers; no new MCP cleanup privilege is granted.
An audit intent must be accepted before closure; outcomes distinguish closed,
skipped and uncertain sessions, including items not attempted after cancellation.
It closes live transports, not history or audit rows.

A full console pool returns `console_session_limit_reached`, `used` and `limit`
from the UI create endpoint, with guidance to review Capacity. Connector/MCP
errors retain the same human-readable counts and ownership guidance through the
existing error path. This is not request-storage backpressure, and no blind retry
or new permission is implied.

`POST /api/console/bulk-exec` runs one local-UI command across selected SSH
connector targets. It is not an MCP tool. The command runs through each
target's persistent SSH console session and creates one `source: "manual"`
command history row per target.

The request body currently uses the SSH runtime ids behind the selected
connector targets and requires an exact confirmation string based on the target
count:

```json
{
  "target_ids": [3, 4, 7],
  "command": "apt update",
  "reason": "weekly package metadata refresh",
  "confirmation": "RUN ON 3 TARGETS",
  "idempotency_key": "weekly-package-refresh-001"
}
```

The backend validates duplicate IDs, command size, and confirmation text before
creating history rows. Execution is limited to a small parallelism window so a
large target selection does not fan out all SSH sessions at once. The response
returns the command request IDs; poll `GET /api/console/command-requests/{id}`
or use the History page for per-target output, exit code, error, and status.

To reconcile an uncertain submission, add `"lookup_only": true` to the body
with the original inputs and `idempotency_key`. This **never dispatches**.
The stored response is available for 24 hours (`202`); missing or expired
results return `410`, and different inputs for a reserved key return `409`.
New submissions prune expired response data but reserve keys for 30 days.
After pruning, or for keys already lost on older versions, a normal POST
can start new work. Never use a normal POST to check an uncertain result.
A `410` is not evidence that the command did not run.

A post-dispatch observation failure is `outcome_unknown`, not an ordinary error;
the command record retains the available session ID but withholds output that
could not be authorized. A background timeout also remains uncertain even if
an interrupt was sent, because interruption does not prove completion or rollback.
Inspect that existing session and external state before starting a new attempt.
Lock, shutdown, and startup recovery apply the same rule. A durable dispatch
admission is recorded before executing a queued command. Only records proved
to be still queued without a bound session become `canceled`; admitted commands
and older records without dispatch evidence become `outcome_unknown` with no
exit code. Admission is not proof of remote delivery or success. Already-known
terminal results are preserved, including replies observed during shutdown.
Canonical command, history, and audit-outbox status changes are transactional.
If terminal persistence retries are exhausted, the running gateway retains a
sanitized pending completion and available session ID for shutdown recovery;
this does not guarantee recovery after process loss while storage is unwritable.

A typical accepted response is:

```json
{
  "parallelism": 3,
  "items": [
    {
      "request_id": 101,
      "target_id": 3,
      "target_name": "worker-1",
      "status": "running"
    }
  ]
}
```

## File Transfers

```txt
GET  /api/file-transfers
GET  /api/file-transfers/{id}
GET  /api/file-transfers/{id}/download
POST /api/file-transfers/{id}/cancel
GET  /api/file-transfer-batches
GET  /api/file-transfer-batches/{id}
GET  /api/file-transfer-batches/{id}/download
POST /api/file-transfer-batches/{id}/pause
POST /api/file-transfer-batches/{id}/resume
POST /api/file-transfer-batches/{id}/cancel
POST /api/file-transfer-batches/{id}/queue
POST /api/file-transfer-batches/{id}/approve
POST /api/file-transfer-batches/{id}/decline
POST /api/file-transfers/browse
POST /api/file-transfers/expand
POST /api/file-transfers/upload
POST /api/file-transfers/upload-batch
POST /api/file-transfers/download
POST /api/file-transfers/download-batch
```

File transfers run through a connector profile's generic `file_transfer`
runtime surface. SSH profiles provide that surface over SFTP; S3 profiles use
bounded object transfers and multipart upload for larger files. AIPermission
stores transfer metadata, status, progress, and checksum only. File contents
are never stored in SQLCipher. Uploads and downloads use private short-lived
temporary staging files under the local data directory.

These endpoints are local UI endpoints for connector transfer runtimes. They
use the shared target/profile identity and are normalized into history/audit,
but they are not connector-action REST endpoints. MCP file-transfer support is
exposed through connector actions and still goes through token
target/profile/action permission checks.

The local UI can upload local files, download remote files, and pause/resume or
cancel transfer queues. SSH exposes `browse_remote_files`,
`start_file_download`, `upload_file`, and `get_file_upload_status` through
the MCP connector action pipeline. The streaming upload endpoint below is
separate from the UI endpoints. Save-file dialogs and queue pause/resume/cancel
remain local web UI operations. MCP transfer-related
responses never include file contents, local temporary paths, archive staging
paths, or local upload contents.

`GET /api/file-transfers` returns paginated transfer history. Optional filters
include `direction`, `status`, the connector transfer `runtime_id`, and `q`:

```txt
GET /api/file-transfers?paginated=true&direction=download&status=completed&q=backup
```

Failed transfer and batch records may include a structured `failure_kind` such
as `timeout`, `validation`, `interrupted`, `local_persistence`, or
`outcome_unknown`. An `outcome_unknown` result means the remote operation may
have completed but the gateway could not confirm its local terminal record;
inspect the destination before retrying to avoid a duplicate transfer.

`POST /api/file-transfers/browse` lists one remote directory or virtual object
prefix through the selected connector transfer runtime so the local UI can
select upload/download paths:

```json
{
  "runtime_id": 3,
  "path": "/home/deploy"
}
```

`POST /api/file-transfers/expand` expands one directory or virtual prefix into
a bounded recursive file list. The connector must explicitly implement
recursive listing. Expansion is limited to 100 files and 1 GiB total size:

```json
{
  "runtime_id": 3,
  "path": "/daily/reports"
}
```

`POST /api/file-transfers/upload` accepts `multipart/form-data`:

```txt
runtime_id=3
remote_path=/tmp/app.log
overwrite=false
idempotency_key=<caller-stable UUID>
file=<browser selected file>
```

Uploads are staged in a private, workspace-namespaced local temporary
directory. One unlocked database's scavenger cannot inspect or remove another
workspace's staging files. SSH transfers copy
to a temporary remote file and move it into place after completion. S3
transfers use a direct bounded PUT for small objects and multipart upload for
objects larger than 16 MiB; failed or canceled multipart uploads are aborted.
The local staging file is removed after a completed or definite failed upload.
When the remote commit outcome is unknown, the gateway retains the bounded
staging artifact until its normal private-temp TTL expires and records the
expected SHA-256 and byte count for reconciliation.
Uploads do not overwrite an existing remote file unless `overwrite=true` is
sent after an explicit local UI confirmation. SSH overwrite additionally
requires the remote SFTP server's atomic POSIX rename extension and a complete
GNU/BSD `stat` metadata probe over an SSH exec channel so destination ownership
and permissions can be preserved. SFTP-only accounts, incomplete metadata, or
servers without that extension fail closed and leave the destination unchanged
instead of deleting it before replacement. A lost atomic-rename reply is
recorded as `outcome_unknown`; inspect the destination before retrying.
SSH no-overwrite publication requires the OpenSSH hardlink SFTP extension so
the target can be created atomically without replacing a concurrent file. A
server without that extension returns `atomic_create_unsupported`; the gateway
does not fall back to a check-then-rename race. The gateway durably records a
remote staging path only after exclusive creation proves that the current
transfer owns it. Recovery never cleans staging still owned by an active upload.
Interrupted uploads are reconciled on the next workspace open and
periodically while that workspace remains open, through the owning connector's
bounded asynchronous cleanup hook after the transfer worker has stopped. While
cleanup is unresolved, retention preserves its evidence and target or
credential mutations that could change the cleanup identity are rejected.
Completed
multi-file download archives persist their cleanup deadline, so restart does
not turn temporary archives into unbounded local files.
Existing directories or virtual prefixes are rejected.

`POST /api/file-transfers/download` starts a remote file download:

```json
{
  "runtime_id": 3,
  "remote_path": "/var/log/syslog",
  "idempotency_key": "caller-stable UUID"
}
```

The backend downloads to a private temporary file and returns `202 Accepted`
with the transfer record. Poll `GET /api/file-transfers/{id}` until the status
is `completed`, then use `GET /api/file-transfers/{id}/download` to download the
temporary file through the browser. Temporary download files are short-lived and
may return `410 Gone` after cleanup.

`POST /api/file-transfers/{id}/cancel` cancels a pending or running transfer and
closes the active SFTP operation when it is still in progress.

The local UI primarily uses the batch queue endpoints. `POST
/api/file-transfers/upload-batch` accepts `multipart/form-data`:

```txt
runtime_id=3
remote_dir=/home/deploy
overwrite=false
idempotency_key=<caller-stable UUID>
files=<browser selected file>
files=<another browser selected file>
relative_paths=["reports/2026/a.csv","reports/2026/b.csv"]
```

The backend stages each selected file in a private temporary directory, creates
a batch record and per-file transfer records, then copies files sequentially
through the selected connector transfer runtime. `relative_paths` is optional;
when supplied, it must contain one safe relative path per uploaded file and
preserves selected folder structure. If any target file already exists and
`overwrite=false`, the endpoint returns `409 Conflict` with `code:
"remote_files_exist"` and a `conflicts` array. The UI asks for explicit
confirmation before retrying with `overwrite=true`. Duplicate target paths in
the same queue are rejected before the transfer starts.
Confirmation covers the selected files and destination directory only.
After a lost overwrite response, starting that same selection again in
the open dialog asks for confirmation again and reuses the overwrite key.

`POST /api/file-transfers/download-batch` starts a queued remote download:

```json
{
  "runtime_id": 3,
  "remote_paths": ["/var/log/syslog", "/var/log/auth.log"],
  "archive_name": "logs.zip",
  "idempotency_key": "caller-stable UUID"
}
```

Every local UI transfer-start request requires an `idempotency_key` of at most
128 bytes. Reuse one key only when retrying the exact same logical start after
an uncertain or lost response. The gateway atomically binds the key to the
normalized request and returns the original transfer or batch on replay.
Replaying does not launch, resume, or cancel the original job. Only the
creator hands the committed job to the workspace runner, even if the HTTP
client disconnects after commit. Using
that key with different paths, files, content, or overwrite behavior returns
`409 Conflict`. Completed keys remain reserved for 30 days even when normal
history retention removes the transfer record; a replay whose result has
expired returns `410 Gone` and must use a new key after the destination is
inspected.

Remote files are downloaded sequentially to private temporary files. A single
download is served as the downloaded file. Multiple completed downloads are
packaged into a temporary zip, then served through `GET
/api/file-transfer-batches/{id}/download`. Duplicate remote paths in the same
queue are rejected. Generated zip archives preserve paths relative to the
downloaded files' common remote directory and add numeric suffixes only for
colliding entries. A download batch is limited to 1 GiB of actual downloaded
content, not only the pre-download stat estimates. Each stream receives the
smaller of its object limit and the remaining batch budget. Bytes written by
failed or canceled attempts still consume this budget even when their staging
files are removed. Once the budget is exhausted, additional pending files are
not downloaded; limit rejection persists a validation failure, removes owned
staging after durable failure, and never publishes a completed ZIP.
Download adapters retain failed partial staging until the gateway persists its
final byte evidence. That evidence, its history projection, and batch byte totals
commit together, including late observations after cancellation. Cleanup skips
active owners; after a restart, retained download staging is reconciled before
deletion. This does not turn a canceled or failed transfer back into a success.

`GET /api/file-transfer-batches` returns a paginated batch list with `items`,
`total`, `limit`, `offset`, and `next_offset` when more batches remain. It accepts
`direction`, `status`, connector transfer `runtime_id`, and `q` filters; `q`
matches archive names or target names. On this batch endpoint `status=active`
groups pending approval, pending, running, and paused queues. The Transfer
Center uses this filter when the recent list has additional pages.
The default limit is 50 and the maximum
is 100. Batches are ordered by creation time descending, then id descending.
Each returned batch includes its per-file items ordered by queue index, then
id ascending (the batch's `items` field is omitted if it has no files); only
batches on the requested page have their items loaded.
An empty page returns `items: []` while retaining the matching total. Storage
uses three SQL queries for a nonempty page (count, batches, and page items),
or two for an empty page, independent of the number of returned batches.

`GET /api/file-transfer-batches/{id}` returns the batch record, aggregate
progress, speed/ETA, and ordered per-file items. `POST
/api/file-transfer-batches/{id}/pause` pauses the active queue while the current
gateway process keeps running. `resume` continues the same in-process transfer
where practical; if the gateway process, Docker container, or computer restarts,
unfinished queues should be started again. `cancel` cancels the active queue and
cleans staged temporary files.

During shutdown recovery, transfer states, affected batch aggregates, and the
derived history projection are updated in one transaction. Counts and byte
totals retain completed/canceled items alongside the interrupted items.
Terminal batches report zero speed and ETA; an active batch without a measurable
rate keeps ETA unknown (`-1`). An aggregate or history error rolls back the
shutdown transition rather than publishing a partial summary.

`POST /api/file-transfer-batches/{id}/queue` edits pending items in a paused
queue:

```json
{
  "item_ids": [12, 14, 13]
}
```

Only pending items can be reordered or removed. Omitted pending items are
removed from the queue; already running, completed, failed, or canceled items
are not modified. Removed pending items are removed from transfer history because
they were never copied.

`POST /api/file-transfer-batches/{id}/approve` approves a pending MCP transfer
queue. The body selects the item ids that may run; unchecked pending items are
rejected and kept in history as canceled items with the note:

```json
{
  "item_ids": [12, 14],
  "note": "Skip auth.log because it is not the latest file."
}
```

`POST /api/file-transfer-batches/{id}/decline` rejects the whole pending
approval queue:

```json
{
  "note": "Please send the latest archive instead."
}
```

Remote paths must be absolute file paths. Filesystem-backed paths must be valid
UTF-8, at most 4096 bytes overall, and at most 255 bytes per path component;
uploaded filenames are additionally limited to 160 characters. These portable
bounds reject paths that the remote filesystem could not create before any
connector I/O begins. Bounded recursive selection is
available through `/api/file-transfers/expand` when the connector implements
the recursive transfer adapter. Arbitrary recursive copy, remote glob
expansion, restart-surviving resumable transfers, and SSH-agent/ProxyJump based
transfers are not part of this MVP.

MCP uses connector actions instead of separate file-transfer HTTP endpoints.
For SSH remote browsing and download queues, call `call_connector_action` with
the SSH connector actions `browse_remote_files` or `start_file_download`.
Transfer queue state is visible in the local Transfer Center UI.

Each SSH directory browse bounds the SFTP response stream to 4 MiB and 5,000
metadata entries, including handshake/control replies and REALPATH names.
Canonical paths are at most 4,096 bytes and constructed entry paths share a
4 MiB budget. Exceeding a budget fails the browse without returning a partial
listing or claiming a complete count; browse a smaller directory instead.
Upload, download, and stat streams use their existing transfer limits.

```json
{
  "target_ref": "ssh:3:1",
  "action_name": "start_file_download",
  "input": {
    "remote_paths": ["/var/log/syslog", "/var/log/auth.log"],
    "archive_name": "logs.zip"
  },
  "reason": "Download bounded log files for local inspection.",
  "idempotency_key": "ssh-core-1-log-download-20260904T120000Z"
}
```

Keep this caller-stable key for the original download submission. If the
response is lost, invalid, or `outcome_unknown`, do not retry automatically or
generate a new key. Poll `get_connector_action_request` when a request ID is
known. If the ID is unavailable, explicitly reconcile by submitting the same
key with unchanged target/profile, action, input, and reason. This recovers the
original gateway submission, not a new external attempt; inspect the recorded
request and external state before deciding whether another attempt is safe.

File-transfer queue and status responses do not include transferred file bytes,
local temporary paths, or archive staging paths. Explicitly authorized connector
read actions may return bounded content, such as S3 `download_object`
`content_base64` or SSH command output; treat it as sensitive target data.

## Connector Credential Resources

```txt
GET    /api/connectors/{kind}/credentials
POST   /api/connectors/{kind}/credentials
POST   /api/connectors/{kind}/credentials/import
GET    /api/connectors/{kind}/credentials/{id}
PUT    /api/connectors/{kind}/credentials/{id}
DELETE /api/connectors/{kind}/credentials/{id}
GET    /api/connectors/ssh/config/discover
POST   /api/connectors/ssh/config/parse
```

These endpoints manage connector-owned credential resources. In 0.2.x the
built-in SSH connector uses them for gateway-owned SSH key material. Other
connector credential profiles are managed under
`/api/connector-targets/{id}/profiles`; future connectors may add resource
handlers only when their template needs connector-owned material outside a
single target profile.

Credential resources are namespaced by connector kind and resource kind in the
frontend state, for example `ssh:ssh_key:17`. Connector-owned resource APIs
must not return raw secret material; SSH key resources expose public key
metadata and keep private key material encrypted in the local vault.

SSH credential resource create shape:

```json
{
  "name": "main",
  "key_type": "ed25519"
}
```

Supported SSH `key_type` values:

```txt
ed25519
rsa
```

Import shape:

```json
{
  "name": "existing-laptop-key",
  "private_key": "-----BEGIN OPENSSH PRIVATE KEY-----\n...\n-----END OPENSSH PRIVATE KEY-----",
  "passphrase": "optional import-time passphrase"
}
```

Update shape:

```json
{
  "name": "main-renamed"
}
```

Updates only rename the credential and refresh the public install-command
comment. They do not rotate private key material; import or generate a new
credential to rotate keys.

Imported keys support common OpenSSH private key formats, including ed25519,
rsa, and ecdsa keys that the backend can parse. Imported RSA keys must be at
least 2048 bits. If the source key is
passphrase-protected, the passphrase is used only to parse the key during
import. AIPermission then stores a normalized private key inside the encrypted
local vault. The original passphrase is not stored.

Response may include public key, fingerprint, and install command. It must not include the private key.

`GET /api/connectors/ssh/config/discover` reads SSH host metadata from the gateway process user's
`~/.ssh/config` when that file is available. Docker installs may not expose the
host user's SSH config unless the user mounted it deliberately.

`POST /api/connectors/ssh/config/parse` parses explicit SSH host config content selected
from a local file or pasted by the user:

```json
{
  "content": "Host worker\n  HostName 10.0.0.42\n  User ubuntu\n"
}
```

Host import returns concrete host entries with alias, host, port, username,
identity file path, proxy jump metadata, whether a `ProxyCommand` is configured,
and warnings where OpenSSH tokens are present. The raw `ProxyCommand` value is
not returned. It does not import private key material silently. Wildcard-only
blocks such as `Host *` are not returned as servers, but matching fields are
applied in first-value-wins order. This is a bounded metadata prefill parser,
not a complete OpenSSH evaluator: `Include`, `Match`, wildcard/negated host
patterns, and token expansion are not evaluated. Unsupported directives are
ignored and every prefilled field must be reviewed before connector creation.
Docker installs should use explicit file parsing or pasted config content unless
the host SSH config was deliberately mounted into the gateway container.

## Tokens

```txt
GET    /api/tokens
POST   /api/tokens
POST   /api/tokens/{id}/revoke
GET    /api/tokens/{id}/connector-permissions
PUT    /api/tokens/{id}/connector-permissions
GET    /api/settings/security
PUT    /api/settings/security
GET    /api/settings/retention
GET    /api/settings/connector-capacity
PUT    /api/settings/retention
POST   /api/settings/retention/purge
GET    /api/settings/redaction-rules
POST   /api/settings/redaction-rules
PUT    /api/settings/redaction-rules/{id}
DELETE /api/settings/redaction-rules/{id}
GET    /api/settings/maintenance-console/status
POST   /api/settings/maintenance-console/open
GET    /api/settings/maintenance-console/attach
POST   /api/settings/maintenance-console/close
GET    /api/settings/diagnostics
```

Maintenance console open returns an opaque `generation`, renewed even when
opening the same shell. Reconnect via WebSocket attach with `?generation=...`
instead of opening it again. Pass it as `{"generation":"..."}` to close.
A provided null or empty generation is not a legacy close and is rejected.
A superseded generation returns `closed: false` and leaves the active shell
alone. An empty legacy close request targets the current console unconditionally.

Token create returns the token value once. `expires_at` is optional and must be
an RFC3339 timestamp in the future when present:

```json
{
  "name": "codex-maintenance",
  "expires_at": "2026-06-01T14:00:00Z"
}
```

`GET /api/tokens` does not return token values by default. If reusable token
copy is enabled in Security, token values created after that setting is enabled
are stored encrypted and can be returned for UI copy. Revoked or expired tokens
are rejected by MCP endpoints.

Security settings:

```json
{
  "reusable_tokens": false,
  "expose_mcp_server_metadata": false,
  "mcp_start_enabled": false,
  "redaction_mode": "basic",
  "revision": "current-revision-from-get"
}
```

`PUT /api/settings/security` replaces the complete settings document and
requires the revision returned by the latest GET:

```json
{
  "reusable_tokens": false,
  "expose_mcp_server_metadata": false,
  "mcp_start_enabled": false,
  "redaction_mode": "basic",
  "expected_revision": "current-revision-from-get"
}
```

A stale `expected_revision` returns `409 Conflict`; clients must reload before
retrying so one browser tab cannot restore settings disabled in another tab.
`revision` is also accepted as the revision field name. Both alternatives in
the canonical request schema require the complete settings document and a
nonblank revision. Generated frontend types enforce the required fields and
value types rather than treating the update as an unknown value; nonblank string
constraints are enforced by schema and runtime validation, not TypeScript.

`expose_mcp_server_metadata` controls whether MCP connector target discovery includes SSH `host`, `port`, and `username`. `redaction_mode` is `basic` or `off`; basic redaction masks common token/password/API-key/private-key patterns before command history, connector action history, console transcripts, and audit payloads are persisted or returned through MCP.

When `redaction_mode` is `basic`, custom redaction rules can be added on top of the built-in patterns:

```json
{
  "name": "Internal token",
  "pattern": "(?i)internal_[a-z0-9]{24,}",
  "enabled": true
}
```

Patterns use Go RE2 syntax, are limited in size, and replace matches with `[REDACTED]`. Custom rules are stored in the encrypted database and move with `.aipdb` backups/imports.

Retention settings:

```json
{
  "history_days": 0,
  "audit_days": 0,
  "console_days": 0,
  "message_days": 0
}
```

`0` disables automatic cleanup for that category. Cleanup runs when a database
is unlocked, immediately after retention settings are saved, and hourly while
the database remains unlocked. `POST /api/settings/retention/purge` runs a
one-time manual purge:

```json
{
  "target": "history",
  "days": 30
}
```

Valid targets are `history`, `audit`, `console`, and `messages`.

### Connector Capacity And Retention

`GET /api/settings/connector-capacity` is an authenticated local UI read, not
an MCP action. It returns unrevoked token names and lossless decimal-string
`token_id` values, plus `rows`, `stored_bytes`, `reserved_bytes`, `running`,
`pending`, and a backend-classified `level` for each token. It never returns
token values, credentials, commands, or request content. Responses are private
and not cached. Reports are scoped to the current unlocked database.

The top-level `row_limit`, `byte_limit`, `running_limit`,
`next_request_reservation_bytes`, and `history_days` describe the current
configuration. `stored_bytes` measures persisted request fields, not physical
database size or RAM. Active running and approval-pending requests reserve
6 MiB each for terminal results. Storage warnings start at 80%, become critical
at 90%, and show `exhausted` when another record and its result reservation
cannot fit. Concurrency saturation is independent of storage warning levels.
No records are removed and no limits change when this endpoint is read.

Settings displays this report and refreshes every 30 seconds while visible.
Failed refreshes explicitly mark the last reading as stale; UI session
invalidation clears cached token identities. Disabled history retention (`0`)
is highlighted because retained completed requests continue to consume the
budget. Hourly cleanup only frees eligible older records. Increasing retention
frequency does not remove recent records, and automatic cleanup does not
guarantee headroom for a high-volume workload.

Completed idempotent connector actions leave a non-secret replay tombstone when
their detailed history expires. The tombstone preserves target/profile/action
identity and retry policy, but not input, output, reason, or credential data.
It expires independently after 30 days and is pruned by the hourly retention
worker even when configurable history retention is disabled.

The maintenance console is a local UI-only realtime PTY for diagnostics inside
the gateway runtime container. It is protected by the normal local HTTP
boundary, UI session, and CSRF checks, is not exposed through MCP, and uses the
same browser terminal component as SSH console sessions. The API exposes
`open`, websocket `attach`, and `close`; lifecycle events are audited, but the
terminal transcript is kept as bounded in-memory UI state rather than stored as
command history. Persistent shell history is disabled. Locking the final
database, locking all databases, or stopping the gateway terminates the PTY and
its attached browser clients. The shell receives a minimal allowlisted
environment for basic terminal operation; gateway configuration, provider
credentials, proxy values, and other backend process environment variables are
not inherited. This is a trusted local-operator diagnostic shell inside the
gateway container, not a sandbox boundary against the gateway process or its
local filesystem.

Maintenance-console supervision requires Linux procfs to expose the gateway's
current PID namespace and a readable process inventory. An incompatible mount
or missing process visibility makes the capability unavailable and session
startup fail closed. Inventory failures are not treated as successful empty
child cleanup; disappearing non-root processes are tolerated as normal races.
Linux pidfd process handles must also be available. Teardown signals only
currently validated descendants through stable handles after rechecking ancestry,
so PID reuse cannot redirect a cleanup signal. Partial inventories can still
clean readable descendants, but do not count as verified complete cleanup.
The explicitly owned shell is killed within the supervisor's single grace
period rather than waiting through another grace after descendant cleanup.

A maintenance session admits at most eight simultaneous browser websocket
clients. Excess attachments receive an `error` frame with `client_limit` status
and are closed without replacing existing clients. Disconnecting a client or
failing an initial snapshot/ready frame releases its admission slot.
The retained transcript is capped at 200 KiB on UTF-8 character boundaries;
reconnecting clients receive the same valid, bounded snapshot. Trimming old
output never retains only part of a multibyte character.

`GET /api/settings/diagnostics` downloads a bounded JSON support report after
normal local UI-session authentication. The strict allowlist includes release,
architecture, schema, connector-version, runtime-health, aggregate
`outcome_unknown`, and categorized recent-error metadata. It excludes raw error
text together with credentials, tokens, endpoints, target/profile/database
names, addresses, commands, action payloads, message content, raw output, and
private paths. Creating the report writes a metadata-only Audit event.

Connector permission update shape:

Supported execution rules:

```txt
always_run
approval_required
blocked
```

The UI may show `Disabled` when no connector permission row exists for a
token/target/profile/action. The API-level `blocked` rule is an explicit stored
deny state; omitted permissions and `blocked` both prevent execution.

```json
{
  "expected_revision": "current-revision-from-get",
  "permissions": [
    {
      "target_id": 7,
      "profile_id": 11,
      "action_name": "query_readonly",
      "execution_rule": "approval_required",
      "expires_at": "2026-06-10T12:00:00Z"
    }
  ]
}
```

`PUT /api/tokens/{id}/connector-permissions` replaces the full connector action
permission set for the token. Each grant binds one connector target, one
credential profile, and one connector action. The response includes safe
metadata such as target name, profile label, connector kind, and target ref; it
never includes credential secrets. `GET` and successful `PUT` responses include
the current authorization `revision`; every `PUT` must carry that value as
`expected_revision` so stale forms cannot erase a newer permission change.
The corresponding audit event stores the previous and new revisions, row counts,
and a bounded compact permission snapshot. If that snapshot exceeds the audit
budget, `permissions_truncated` is true; the revision still identifies the full
permission set. A mutation that cannot be audited rolls back.

The browser permission editor freezes rule changes and dismissal while its
submitted mutation and parent refresh are pending. The validated response
becomes the displayed snapshot; editing afterwards clears the saved notice.
A parent refresh failure is reported separately from a successful permission
commit. Changing tokens retires local response ownership, not a gateway
mutation already admitted; reopen the token to reconcile its current revision.

`expires_at` is optional and must be an RFC3339 timestamp in the future when
present. It creates a temporary token action permission grant. Expired grants
are kept in the local database for audit clarity, but MCP discovery and
permission checks no longer treat them as effective.

## Backup And Import

```txt
GET  /api/backup/download
POST /api/backup/import
POST /api/backup/remote/list
POST /api/backup/remote/restore
GET  /api/backup/providers/catalog
GET  /api/backup/providers
POST /api/backup/providers
PUT  /api/backup/providers/{id}
DELETE /api/backup/providers/{id}
POST /api/backup/providers/{id}/enable
POST /api/backup/providers/{id}/test
GET  /api/backup/freshness
GET  /api/backup/providers/{id}/records
GET  /api/backup/providers/{id}/storage
GET  /api/backup/providers/{id}/retention
POST /api/backup/providers/{id}/retention/preview
PUT  /api/backup/providers/{id}/retention
POST /api/backup/providers/{id}/upload
POST /api/backup/providers/{id}/prune
POST /api/backup/providers/{id}/records/delete
GET  /api/backup/providers/{id}/records/{record_id}/download
POST /api/backup/providers/{id}/records/{record_id}/restore
```

`GET /api/backup/download` returns the active SQLCipher database as a binary `.aipdb` file. The backend creates a temporary SQLCipher snapshot and serves that snapshot instead of streaming the live database file directly. Snapshot creation and provider download/restore operations share a gateway-wide two-operation limit, honor request cancellation while queued or snapshotting, and reject snapshots larger than the 256 MiB gateway import/snapshot boundary.

Database import and connector-profile restore accept artifacts up to exactly
256 MiB. Their multipart HTTP envelopes have a separate 1 MiB allowance (257 MiB
total) in both the backend and local proxy; this does not increase the artifact
limit. Empty and one-byte-oversized artifacts are rejected before installation
or connector restore dispatch.

`POST /api/backup/import` should use `multipart/form-data`:

```txt
sqlite=<database file>
database_name=Project Alpha
database_password=DATABASE_PASSWORD
```

The multipart field name must be `sqlite`. JSON/base64 database import is not supported; use multipart so the backend can stream the uploaded file to a temporary encrypted import path.

An unreadable encrypted file or incorrect password returns `400`. A readable
backup that needs a newer gateway or a migration prerequisite resolved at
the source returns `409` without charging a password failure. Local storage
failures are server errors. A rejected import does not publish a database.

The import body has a 30-second inactivity window, renewed as reads make
progress. An upload may take longer overall while it continues transferring
data. A stalled or canceled body is interrupted at the transport/body boundary
and returns `408 Request Timeout`; incomplete multipart headers are subject to
the same window. Temporary multipart files and read deadlines are cleaned up
when the request finishes.

Multipart import shares the gateway's two-operation backup limit. Uploading
and validating the encrypted candidate do not hold the exclusive workspace
lifecycle lease. Before publication, the gateway acquires that lease and
rechecks the workspace identity and, for an initially unlocked workspace, the
UI session, CSRF token, and workspace binding. A workspace change rejects the
staged import with `409`; an invalidated UI session returns `401`. Neither
case publishes the candidate. Locked recovery imports remain available without
a prior UI session, but cannot replace a workspace unlocked while uploading.

Import can run while locked. The backend validates the uploaded database with
the provided password, stores it as a named local database, and unlocks it.
Import never overwrites an existing database file. A colliding normalized name
is rejected so the operator can choose another name explicitly. Normalized
database identifiers are at most 63 characters and reserve internal aliases
such as `local-default`. Older files created with an overlong or reserved
identifier remain available through a non-mutating recovery reference in the
database catalog and can then be renamed normally.

Older `.aipbackup` JSON export/restore endpoints are no longer registered in the public REST surface. Use `.aipdb` download/import instead.

Backup provider endpoints store optional self-hosted encrypted-backup service
metadata. Provider service tokens are encrypted with the local gateway vault and
are never returned by list/detail responses. A provider is always created in the
`disabled` state. `POST /api/backup/providers/{id}/enable` requires the current
database password, applies the stronger remote-backup password policy, and checks
the service protocol before enabling uploads. `POST .../{id}/test` checks the
service without enabling it.

Remote provider records are metadata only. A provider account stores encrypted
`.aipdb` blobs as-is; it is not a remote gateway, does not receive MCP tokens,
does not receive connector credentials, and cannot decrypt a database without
the database password.

`POST /api/backup/providers/{id}/upload` creates a temporary SQLCipher snapshot
of the currently unlocked database, uploads that encrypted `.aipdb` file to the
connected provider, and stores a local backup record with provider file id,
filename, size, checksum, source installation, and timestamps. The service
receives the encrypted database bytes and its own bearer token, but never the
database password.

Uploads use a durable idempotency identity. If the backup service has retained
that identity after its immutable version was removed, it returns `410` with
the machine-readable code `operation_expired`. The service is authoritative for
that replay window; the gateway does not expire unresolved operations from its
earlier local claim timestamp. After the service response, the gateway
terminalizes the local operation and later retries of that identity stop before
another snapshot is created. A new intentional upload must use a new
idempotency key.

`GET /api/backup/providers/{id}/storage` returns service-reported storage usage,
quota, remaining capacity, backup/stream counts, and pending remote deletions.
A failed service check is returned as an error; clients must not render it as
zero usage or healthy capacity.

`GET /api/backup/providers/{id}/retention` returns the current stream policy.
`POST .../retention/preview` accepts `{"keep_latest": 10}` and reports the exact
version/byte counts that would be retained and deleted. `PUT .../retention`
accepts `enabled`, `keep_latest`, and `apply_now`; enabling requires a bounded
count from 1 to 1000. The backup service always protects the final recovery
version. Policy changes and applied deletion counts are audited.

`POST /api/backup/providers/{id}/prune` accepts `{"keep_latest": 10}` with a
bounded value from 1 to 1000. It permanently removes only older versions from
the provider's current database stream, reconciles local backup metadata, and
writes an audit event with the retention count and number deleted.

`POST /api/backup/providers/{id}/records/delete` accepts 1 to 100 unique local
backup record ids. AIPermission resolves them to immutable remote version ids,
verifies that every record belongs to the provider's current stream, and asks
the backup service to delete that exact set. The service refuses to delete the
final recovery version in a stream.

`GET /api/backup/freshness` checks active self-hosted backup providers once and
returns remote streams whose latest immutable version is newer than the version
last uploaded or restored by the open local database. Remote metadata sync does
not advance this encrypted local baseline. Provider check failures are isolated
in `check_errors` so one unavailable backup service does not hide warnings from
other providers.

`GET /api/backup/providers/{id}/records/{record_id}/download` downloads a
previously uploaded encrypted `.aipdb` backup record from the provider after
checking the stored size and checksum metadata.

`POST /api/backup/providers/{id}/records/{record_id}/restore` downloads the
remote encrypted `.aipdb`, verifies the size/checksum metadata, validates the
provided database password, and imports it under the requested new local
database name. Restore records the selected immutable remote version inside the
restored encrypted database so later unlocks can detect newer remote backups.
Restore never overwrites the currently open database.

`POST /api/backup/remote/list` and `POST /api/backup/remote/restore` are also
available before a local database has been created or unlocked. They accept the
service URL and token only for that request and never persist or return them.
Restore re-lists the selected immutable version, verifies its size and SHA-256,
then validates the SQLCipher password and schema before installing it under the
user-supplied local database name. Plain HTTP service URLs are rejected except
on loopback. Remote stream ids come from the stable random workspace UUID stored
inside each encrypted database, not from its potentially duplicated display
name.

## Console Sessions

The Console token options, Always counts and warnings, and Messages recipients
exclude revoked or expired tokens, even when saved grants are permanent. A
malformed non-empty token expiry is also ineligible. The view updates on token
expiry without reloading grants; preferred selections and unread notes cannot
override eligibility. Sending rechecks expiry, and superseded selection/send
handlers cannot revive a removed token or overwrite a newer selection or draft.
These views are informational; gateway authorization remains authoritative.

```txt
GET    /api/console/capacity
GET    /api/console/capacity/attach
POST   /api/console/capacity/close
GET    /api/settings/console-cleanup
PUT    /api/settings/console-cleanup
GET    /api/console/sessions
POST   /api/console/sessions
GET    /api/console/sessions/{id}
POST   /api/console/sessions/{id}/input
POST   /api/console/sessions/{id}/close
GET    /api/console/sessions/{id}/attach
POST   /api/console/runtime-surfaces/{id}/restart
POST   /api/console/targets/{id}/restart
```

The backend owns the SSH shell. Browser and MCP clients attach to the same `session_id`; if the browser closes while Docker/backend keeps running, the shell and transcript remain in the backend. Recent transcript text is kept as a bounded session snapshot, while the persistent stream is also stored as append-only chunks for long-running sessions.

Transcript recovery reads newest chunks until the requested byte budget is
filled, independent of flush size. Many small flushes do not shorten the
recovered tail. Output order and UTF-8 boundaries are retained.

Console websockets are locally hardened with bounded message size, client count, read deadlines, ping/pong keepalive, and lightweight input/resize frequency limits. These are abuse guardrails for the local gateway; they are not a remote multi-user quota system.

Pending redacted transcript output is bounded to 512 KiB per session, including
an in-flight database write. A storage failure retains accepted bytes and
retries with one session-owned worker; a full buffer pauses output consumption
instead of growing memory or silently discarding the pending transcript. Each
write attempt has a two-second deadline. A canceled output observer can stop
waiting even when another producer is paused on persistence. Interrupted
observation does not prove a dispatched command stopped.

Failed finalization is reported by close/shutdown and keeps the session's slot
reserved against the 32-session limit until retry succeeds. Repair the storage
failure and retry closing the existing session; do not repeatedly create new
sessions to bypass a failed durable close. This bounded in-memory retry state is
not crash-proof storage: terminating the process before a successful write can
lose still-pending output.

Automated execution checks request cancellation at command admission and again
before writing the command payload. A request canceled while waiting for an
execution/input lock does not send a new command. Cancellation after the
terminal prelude restores terminal input before returning. Once the payload has
been sent, a request deadline does not prove the command stopped: the response
retains the session/generation handle and running state for reconciliation.
Observe or interrupt that existing command instead of blindly submitting it again.

SSH connector actions keep that exact session ID and generation when the
command was dispatched but its result cannot be observed. The shared action
pipeline records `outcome_unknown` and `retry_safe: false`, withholds the
unobserved output, and retains the handle for reconciliation. Background
timeouts and lost observation remain uncertain even after a best-effort
interrupt; an observed exit code still distinguishes completed from failed.

`close_existing=true` closes any open shell for the same server and starts a new one. The UI New Session action uses this.

`POST /api/console/runtime-surfaces/{id}/restart` is the local UI recovery
action for a stuck persistent console session. The id is the connector-profile
runtime surface id, not a generic connector target id. It closes live console
sessions for that runtime surface, settles running command requests using
their dispatch evidence (`outcome_unknown` after possible dispatch, without
inventing an exit code), writes an audit event, and lets the next command open a
fresh connector runtime session. This route is protected by the UI session and
CSRF checks.

`POST /api/console/targets/{id}/restart` is a compatibility alias for the same
runtime-surface recovery action.

The initial snapshot is sent before live output for that connection. Output
recipient membership is captured atomically with the transcript update: a
newly attached client receives an update through its snapshot or live stream,
never both. Reconnecting starts a fresh snapshot; these messages are not an
exactly-once replay protocol across connections.

On spontaneous transport completion, shutdown drains admitted manual history
work before final capture and stale manual-row cleanup. Exact-value redaction
remains available during that cleanup. A late insert that already observes a
prompt completes in its admitted operation rather than losing completion to a
closed work-admission gate. Manual canonical/projection updates are transactional;
this cleanup does not cancel unrelated automated command requests.

Attach WebSocket messages from the server include:

```json
{ "type": "snapshot", "status": "connected", "data": "...", "session_id": 12 }
{ "type": "ready", "status": "connected", "session_id": 12 }
{ "type": "output", "status": "connected", "data": "..." }
{ "type": "error", "data": "PTY error" }
{ "type": "exit", "status": "closed", "data": "" }
```

Client messages include:

```json
{ "type": "input", "data": "ls\n" }
{ "type": "resize", "cols": 120, "rows": 30 }
```

SSH connections use a gateway `known_hosts` file under the data path. The first unknown host key returns `409 unknown_ssh_host_key` with a SHA256 fingerprint. After the user approves that fingerprint, later mismatches are rejected.

## MCP HTTP Endpoints

The npm MCP bridge uses local credential-safe HTTP endpoints:

```txt
GET  /api/mcp/connector-targets
GET  /api/mcp/connector-help
GET  /api/mcp/connector-actions
POST /api/mcp/connector-actions/call
POST /api/mcp/connector-actions/upload
GET  /api/mcp/connector-action-requests/{id}
```

MCP endpoints authenticate with the API token. They reject revoked or expired
tokens and check token/target/profile/action permissions.

`POST /api/mcp/connector-actions/upload` accepts `multipart/form-data`:
first a JSON `metadata` part (at most 16 KiB), then a single binary `file`
part. Request `GET /api/mcp/connector-actions?target_ref=...&upload=stream-v1`
to include upload actions in discovery; older clients do not see the new
capability field. The metadata has `target_ref`, `action_name`, `reason`,
`idempotency_key` and `manifest` with `file_name`, `remote_path`,
`size_bytes`, `checksum_sha256` (lowercase hex), and `overwrite`
(default false). Only actions with a positive `max_upload_bytes` accept this
endpoint. The caller's local path is not sent to the gateway. The action
response follows the normal connector-action contract; approval request status
and eventual transfer status are distinct. See
[MCP File Upload](mcp-tools.md#mcp-file-upload).

Connector MCP endpoints expose connector targets visible to the token,
AI-readable connector help, action lists, action execution, and action request
polling. `POST /api/mcp/connector-actions/call` evaluates the exact
token/target/profile/action permission before execution. `always_run` actions
execute immediately, `approval_required` actions create a pending connector
action request, and `blocked` or missing permissions do not execute.

`GET /api/mcp/connector-targets` is permission-scoped and does not perform live
health checks. By default it returns only target/profile/action identifiers,
labels, rules, expiry, and connector hints. If the local user enables
`expose_mcp_server_metadata` in Security settings, SSH target refs may also
include an allowlisted `metadata` object with `host`, `port`, and `username` so
AI clients can write clearer operator reasons. The metadata object never
contains private keys, reusable API tokens, encrypted secrets, SSH key ids, or
raw credential payloads.

```text
GET /api/settings/mcp-runtime
PUT /api/settings/mcp-runtime
```

The web UI also exposes `GET/PUT /api/settings/mcp-runtime` for the local user.
That route is protected by the UI session and CSRF checks, not by MCP token auth.
It controls whether new MCP connector action execution is currently Started or
Stopped. Saved token connector permissions are preserved while stopped.

## History and connector approvals

```txt
GET  /api/history
GET  /api/history/targets
GET  /api/history/{id}
POST /api/history/{id}/labels
DELETE /api/history/{id}/labels/{label_id}
GET  /api/console/command-requests/{id}
GET  /api/connector-action-approvals
GET  /api/connector-action-approvals/{id}
POST /api/connector-action-approvals/{id}/run
POST /api/connector-action-approvals/{id}/decline
POST /api/connector-actions/local-run
GET  /api/history-labels
POST /api/history-labels
DELETE /api/history-labels/{id}
```

`GET /api/history` is the canonical activity stream for connector targets.
MCP connector actions pass through the connector action token permission,
approval, history, and audit pipeline. SSH UI console/manual input and
SFTP-backed file transfers are SSH runtime adapter surfaces; they are
normalized into unified history/audit, but local UI activity is not an MCP
token approval request. `runtime_id` on these endpoints is the SSH
connector-profile runtime id kept for the live-console/file-transfer API
payloads, not a generic connector target id. Use `connector_kind` to filter by
connector type (`ssh`, `postgres`, `mail`, and future connectors). `activity_type` is a
technical shape filter for API clients that need command/action/file-transfer
payloads. Use `target_id` to filter one connector target, and `profile_id` when
the target has multiple credential profiles such as `admin` and `readonly`:

```txt
GET /api/history?limit=50&connector_kind=ssh&activity_type=file_transfer&status=completed&q=backup
GET /api/history?connector_kind=postgres&target_id=7&profile_id=11
GET /api/history?connector_kind=mail&target_id=13&profile_id=8&status=completed
```

`POST /api/connector-actions/local-run` is the unlocked web UI path for local
operator connector consoles. It runs one connector action as source `manual`
without MCP token permission checks, stores the action request in the shared
connector history/audit pipeline, and is protected by the UI session plus CSRF.
MCP clients must use `POST /api/mcp/connector-actions/call` instead.
Both execution routes require an `idempotency_key` of at most 128 UTF-8 bytes
for mutations. Gateway 0.2.43 temporarily permits older MCP clients to omit it
for read-only actions; current MCP packages require it for every action. The
browser generates one key per deliberate local submission and retains it after
an uncertain network failure, unreadable response body, malformed success JSON,
or `5xx` response. A valid positive `request_id` with `running` or
`approval_pending` retains the key. Release requires a validated definitive
terminal response, including replay, or a validated observation matching the
original workspace, request, target and action, as detailed below. A fresh
definitive `4xx` rejection may release its new identity; a carried retry or
`outcome_unknown` does not gain that exception. If remote
execution finishes but terminal database/audit persistence cannot be confirmed,
the gateway returns `503` with `status: outcome_unknown`, code
`connector_action_persistence_unknown`, and the existing request id. A replay
with the same caller scope and request identity returns the original request
with `replayed: true`; it does not execute again or reset approval age. Reusing
the key with different target/profile, action, input, or reason returns `409
Conflict`.
Blocked and missing-permission outcomes are also replayed. After changing a
permission, a client must use a new key for the new logical attempt rather than
retrying the previously blocked request.

The browser keeps unresolved local retry identities in an origin-local bounded
IndexedDB ledger. Cross-tab reservations are transactional, and request
signatures use a non-extractable origin-local HMAC key rather than persisting
raw request input. The ledger is scoped by an opaque per-installation database
identity that remains stable across rename but rotates when a database copy is
imported or restored. Transport failures and acknowledged `running` or
`approval_pending` connector actions reuse the same identity on the next
identical submission, including browser storage reconnection. A pending reply
records the request ID, target reference, and action name but does not count as
terminal completion. A validated definitive terminal response, including
replay, or a validated approval read can release that identity. Approval reads
must match the captured workspace,
request ID, target reference, and action name, and retain the exact revision
while active attempts remain protected. The entire list is validated before
settling any entry. A read reporting `outcome_unknown` promotes the retained
identity to manual reconciliation without releasing an active attempt.
Local storage failures do not hide a successful gateway read: the ledger stays
protected, a fixed diagnostic is emitted, and Settings refreshes its
reconciliation state. Mutations still fail closed when storage is unavailable.
Overlapping attempts merge
their observations atomically without replacing the idempotency key: pending
replies cannot downgrade an unknown outcome, and a terminal identity stays
retired until its remaining attempts drain. A different terminal request ID
cannot release the protected identity. An `outcome_unknown` identity is never discarded automatically:
the operator must inspect History and external state, then explicitly mark it
reconciled in Settings or confirm that the next identical submission is a new
external attempt. Browser storage corruption also fails closed and requires an
explicit ledger reset from Settings. Reconciliation uses an exact idempotency-key
and revision CAS, and a carried identity survives pre-handler authentication,
CSRF, or locked-database errors. Missing or corrupt IndexedDB/signing-key state
fails closed. Storage is bounded to 128 entries per workspace, 512 entries per
origin, and 64 active signing scopes. Completed scopes are reclaimed
automatically. Transactional short-lived signing reservations prevent another
tab from deleting a scope key between signature creation and retry-entry
reservation. When all scope slots protect unresolved work, Settings identifies
the entries that must be inspected and explicitly reconciled before a new scope
can be created. A legacy localStorage retry ledger is not silently migrated
because its signatures were not keyed; Settings requires an explicit
reconciliation/reset first.

Explicit connector reconciliation atomically records the exact workspace,
request ID, target reference, and action name alongside the retry-entry CAS.
These origin-local records contain no command text, input, or secret values.
They suppress rediscovery of that exact `outcome_unknown` request after polling,
remount, or another tab reads the same browser storage; they do not turn the
request into a successful result or suppress a running request. Reconciliation
records are bounded to 512 per origin and are reclaimed by matching definitive
server observations. Capacity or quota failures preserve the protected retry
entry. An explicit retry-storage reset removes this evidence, so any remaining
server-side unknown requests are discovered and blocked again rather than
silently treated as completed.

If the original POST reply was lost entirely, no server request ID is inferred
from a similar local target/action. Settings also lists unresolved server
requests independently. After inspecting the exact request and external state,
the operator can reconcile that server identity; the UI re-reads its exact ID
with the captured workspace binding and requires unchanged target/action plus
`outcome_unknown`. An unidentified local retry is reconciled separately, never
automatically linked or removed by this server-side observation.
The server list returns the newest 100 matching requests. Settings also supports
an exact request-ID lookup, so older unknown requests remain recoverable even
when newer reconciled requests still occupy that list. A storage-observation
failure does not trigger another server lookup; recovery remains explicit and
protected writes stay blocked.

`GET /api/history/targets` returns target/profile facets derived from
`history_entries`, not only currently active connector targets. Use it for
history filters so archived targets remain discoverable in past activity. Some
live-console history rows may return a runtime-only facet with
`runtime_id` and no active `target_id`/`profile_id`; pass that
`runtime_id` back to `GET /api/history` to filter those rows.

`GET /api/history/{id}` returns the detail payload for one normalized history
entry. List responses omit large output bodies; detail responses include
`input_text`, `input_json`, `output_text`, and `output_json` when available.

`GET /api/console/command-requests/{id}` returns one live-console command
request detail row for UI bulk command polling and output inspection. It is not
an approval API. MCP approvals use connector action requests only.
An accepted bulk response reserves command IDs; it does not prove the commands
finished. The browser retains the original batch key until every exact command
ID and runtime ID has a definitive outcome observed in the same workspace.
Only ID/status metadata enters its bounded retry ledger, never command text,
reason, target labels, or output. Partial completion, observation errors, and
overlapping replay replies cannot discard the batch. `outcome_unknown` and
`untracked` results require explicit operator reconciliation before a new
external attempt. Console command IDs and connector approval IDs have distinct
observation namespaces even when their numeric values collide.

The bulk dialog blocks another submission while the current workspace has a
protected batch, including after closing, reopening, or remounting the dialog.
Admission is reserved atomically in the retry ledger, not just by disabling a
button. Background recovery only reads known command IDs with bounded,
workspace-bound requests; it never resubmits a command. Failed result reads
retain the last execution status and output, display a separate refresh error,
and permit a later bounded read to recover. Activity-feed refresh failures do
not change execution outcomes. Result details display captured stdout, stderr,
and outcome diagnostics separately; output on one stream does not hide another
stream or an unknown-outcome warning. Viewing results never retries a command.
Closing the dialog aborts its observations, and
late replies cannot replace a new workspace's draft or results.

The History page uses stable cursor pagination ordered by `(created_at, id)`.
The first page includes an exact `total` by default. Follow `next_cursor` for
later pages; cursor pages omit the count unless `include_total=true` is
explicitly requested. This avoids both deep `OFFSET` scans and repeated exact
counts during polling. Cursors are opaque and must not be constructed or
modified by clients. `offset` is rejected on this endpoint.

`q` searches command text, structured connector input/output JSON, reason,
status, captured output, error, target/profile name, action name, and token
name. History uses SQL `LIKE` patterns, not full-text indexing. Connector
action reasons are searchable while the source request is retained, even
when a separate summary is displayed. Use the `status` filter for an exact match:

```txt
GET /api/history?limit=50&q=docker&connector_kind=ssh&status=completed&label_id=4
GET /api/history?limit=50&cursor=MjAyNi0wOS0wNVQxMjozMDowMC4wMDBaCjEyMA
```

History response items include `source`, `tracking_reason`, and `output_truncated`. Manual Console command logging records typed or pasted terminal input as `source = manual`. For simple commands, AIPermission uses the normal PTY transcript to capture output when the shell prompt returns, then marks the row `completed` or `canceled`. Because the gateway does not install shell hooks or append hidden command suffixes, it cannot reliably infer every interactive shell state. Interactive commands, nested shells, heredocs, and unsafe control sequences are stored as `untracked` best-effort rows, with output still available in the Console transcript. Arrow/history recall uses a placeholder command because the terminal does not send the recalled command text; simple recalled commands may still capture output when the prompt returns, while ambiguous interactive recalled commands are left `untracked`.

Manual heredoc capture recognizes shell redirections rather than matching text
containing `<<`. Here-strings, quoted text and arithmetic shifts do not suspend
subsequent history capture. Actual heredoc bodies are omitted until their exact
delimiter (with tab stripping only for `<<-`); cancellation resets capture.
This remains best-effort terminal observation, not a shell execution audit.

The paginated response is an envelope:

```json
{
  "items": [],
  "total": 120,
  "limit": 50,
  "next_cursor": "MjAyNi0wOS0wNVQxMjozMDowMC4wMDBaCjEyMA",
  "has_more": true
}
```

`total` is optional on cursor pages. `has_more = false` means
`next_cursor` is omitted. A changed filter set starts a new traversal without
a cursor.

Paginated list responses omit full stdout/stderr. `GET /api/history/{id}` returns the normalized detail payload. `GET /api/console/command-requests/{id}` returns the raw command request detail for Console-specific flows.

History labels are user-managed tags for normalized history entries. They do not change execution, connector behavior, or audit behavior. Use `POST /api/history-labels` to create or return an existing label. New labels return `201 Created`; reused labels return `200 OK`:

```json
{
  "name": "issue-440",
  "color": "#0f766e"
}
```

Use `POST /api/history/{id}/labels` to attach an existing label to any normalized history entry by `label_id`, or create-and-attach by `name`:

```json
{
  "name": "docker"
}
```

Deleting a label removes its history-entry relationships. The history records remain intact, and filtering by the deleted label returns no entries.

Approval-required connector actions use connector action request endpoints.
`GET /api/connector-action-approvals?status=approval_pending` lists pending
connector requests for the local UI with their stored redacted previews.
The local UI can recover ownership of an unresolved action outside the bounded
activity feed with `target_ref`, `action_name`, and `active=true`; active means
`approval_pending`, `running`, or `outcome_unknown`, and a fully scoped query
returns at most the newest matching request.
Redis / Valkey, Kafka / Redpanda, and RabbitMQ write dialogs use a shared,
workspace-and-profile-scoped mutation owner. They discover each write action
separately and retain its retry identity across dialog closure, draft changes,
session changes, and remounts. IndexedDB admission checks competing writes in
the same transaction as identity creation, including writes from another tab.
Observation reads carry the captured workspace binding and have bounded
timeouts. A failed read does not turn the remote request into a failed write.
Known request IDs are read directly when absent from the active listing;
unconfirmed identities remain protected. Unknown outcomes require operator
reconciliation in Settings, never an automatic new key or mutation POST.
`GET /api/connector-action-approvals/{id}` transiently decrypts the exact
bounded prepared preview from its encrypted execution envelope for a pending
request so the operator can review what will run. This detail endpoint requires
an authenticated local UI session; it is not available to MCP bearer tokens.
The stored preview and normal list, history, audit, and MCP fields remain
redacted.

Run changes an `approval_pending` connector action to `running`, validates the
current token/target/profile/action permission and approval-context hash, then
decrypts the stored payload and executes the connector. It requires a JSON body
with the exact `approval_context_hash` returned by the reviewed detail response;
`user_note` is optional (at most 8142 UTF-8 bytes before and after redaction,
reserving 50 bytes for the Run prefix) and, when provided, is delivered to the matching MCP
token through the message queue. Missing or malformed decision input returns
`400`, a missing request returns `404`, and changed context returns `409`.
When the bounded action runner is at capacity, Run returns `429 Too Many
Requests` with `code: connector_action_backpressure` and a bounded
`Retry-After` header. The approval remains `approval_pending`; wait for that
interval and re-read the same request before trying Run again. An admitted
request later becomes `completed`, `failed`, `error`, or `stale`.

If the token, connector action permission, target/profile context, credential
profile revision, connector action definition, MCP tool metadata, or prepared
payload hash changes before Run, the backend marks the request `stale`, records
a coarse `approval_context_drift` reason such as `token`, `permission`,
`target`, `profile`, `action_definition`, or `payload`, and returns `409
Conflict`. The AI should submit a fresh `call_connector_action` request.

If execution finishes but terminal persistence cannot be proven, Run returns
`503 Service Unavailable` with `status: outcome_unknown`, the durable
`request_id`, and explicit no-automatic-retry guidance. Inspect that request
and the external target before deciding whether another action is safe.

Decline also requires the reviewed `approval_context_hash` and changes the
connector action request to `declined`. The optional `user_note` is stored on
the connector action request and returned to MCP as operator guidance. It uses
the same `400`, `404`, and `409` decision errors as Run.

Connector approval context includes token validity, permission rule,
target/profile public
metadata, profile revision, encrypted secret revision, connector kind/version,
action definition, and payload hash. If that context changed, the request
becomes `stale` and the AI must send a fresh connector call.

## Messages

```txt
GET  /api/messages
POST /api/messages
POST /api/messages/read
```

`POST /api/messages` creates a user-to-AI note:

```json
{
  "token_id": 2,
  "runtime_id": 3,
  "session_id": 12,
  "message": "Also inspect Docker logs on the next check."
}
```

User-to-AI messages are token-scoped. If `runtime_id` is set, the note is consumed only by matching target profile runtime responses. If `session_id` is also set, it is consumed only by MCP responses attached to that exact persistent console session. Generic notes can omit both `runtime_id` and `session_id`.

Clients opt in with `X-AIPermission-Operator-Notes: 1` on MCP connector action
calls and request polls. Authorized, non-withheld responses may include
`operator_note: {id, message}`. The most specific scope wins (session,
runtime, then token), oldest first. Each request can claim one note. While
retained and authorized, polling the same request returns the same note;
deduplicate by note ID. `consumed_at` records assignment, not proof the client
received it. After note retention removes the content, only the request's
claim remains until request deletion. A replay cannot claim another note.
A note is context, never permission to perform another action.
Schema 44 enrolls only new notes. Notes predating the upgrade remain local;
deleting a session or runtime never widens its notes to other scopes.

GET `/api/messages?summary=unread` returns compact unread counts grouped by
token and runtime, without note bodies. Console counts exclude messages with
no runtime because they cannot be acknowledged in a console. The operator
can read and acknowledge a token's unread notes even after it expires;
that does not grant permission to send new notes. The conversation list filters by
`token_id` and `runtime_id` before the 100-message limit. Unread AI notes
come first, so older unread notes remain reachable across refreshes. Closing the Messages drawer acknowledges
only unread AI notes in the successfully loaded, rendered token-filtered window.
Pending, failed or malformed loads do not acknowledge unseen notes.

`POST /api/messages/read` requires an exact selection:

```json
{
  "runtime_id": 3,
  "message_ids": [17, 19]
}
```

The selection must contain 1 to 100 distinct positive message IDs. Missing,
empty, duplicate or oversized selections return `400` without mutation. The
update also requires matching runtime, `ai_to_user` direction and an unread
record. IDs for other runtimes and outbound or already consumed notes do not
change; repeat acknowledgements return a zero count. This endpoint does not
mark all messages read and cannot acknowledge notes outside the selected IDs.

## Audit

```txt
GET /api/audit-logs
GET /api/audit-logs/{id}
```

Returns paginated audit events. Optional filters include `q`, `actor`,
`runtime_id`, `connector_kind`, and `target_id`. Audit action and payload search
use SQLCipher-backed FTS4 indexes; server, connector target, connector kind,
and token names remain regular filtered fields:

```txt
GET /api/audit-logs?limit=50&offset=0&q=docker&actor=mcp&runtime_id=3
```

Audit list responses use the shared offset pagination envelope and include a
payload preview. `GET /api/audit-logs/{id}` returns the full payload.

Token create/revoke, permission changes, security settings changes, retention cleanup, maintenance console lifecycle, connector console lifecycle/input, MCP execution states, and approval decisions are written.

Automatic startup/hourly retention cleanup appends one gateway-owned
`settings.retention.automatic_cleanup` summary in the same transaction as the
deletions. The payload contains policy days and counts, never deleted content.
No-op cleanup emits no event; audit failure rolls back cleanup. Audit deletion
counts include removed delivered/dead-lettered outbox rows as well as log rows.

Secret payloads, SSH private keys, and token values must not be written to audit logs.

Command text is stored in audit/history records. Users should avoid putting secret values directly in command strings and should be cautious when printing files or environment output that may contain secrets.

## Project Vault

```text
GET /api/vault-items
POST /api/vault-items
GET /api/vault-items/{id}
PUT /api/vault-items/{id}
POST /api/vault-items/{id}/generate-preview
POST /api/vault-items/{id}/value
POST /api/vault-items/{id}/reveal
POST /api/vault-items/{id}/delete
GET /api/vault-default-bindings
PUT /api/vault-default-bindings
POST /api/vault-default-bindings/{id}/delete
GET /api/vault-session-options
GET /api/vault-action-approvals
GET /api/vault-action-approvals/{id}
POST /api/vault-action-approvals/{id}/run
POST /api/vault-action-approvals/{id}/decline
GET /api/mcp/vault-items
POST /api/mcp/vault-actions/call
GET /api/mcp/vault-action-requests/{id}
POST /api/mcp/vault-action-requests/{id}/cancel
```

Project Vault endpoints are local UI operations. Metadata responses never
contain stored values. Reveal is an explicit audited `POST` response with
`Cache-Control: no-store, private`; create, update, replacement, and deletion
use revision preconditions so stale forms cannot overwrite newer state.
Value replacement accepts either an explicitly imported value or a supported
local `generator_kind`. The local preview endpoint returns the generated value
with no-store headers and a five-minute encrypted preview token. Confirmation
sends that token rather than the plaintext value back to the replacement
endpoint. Generated replacement responses contain source and generator
metadata but never the generated value. Imported values and generators are
mutually exclusive in one request.

Default bindings associate an exact Vault item assignment with one connector
target and credential profile that advertises the typed session-environment
capability. They preselect future session environment content but do not grant
token permission. Binding updates and deletes use the current
`binding_revision` for optimistic concurrency. Re-saving an identical binding
returns the existing revision and does not invalidate an active session.

MCP Vault mutations use explicit Disabled, Prompt, or Always project
capabilities. Prompt requests expire after 15 minutes and can be declined by
the local user, canceled by the owning token, or marked stale when
authorization/item/session context changes. Always requests execute immediately
through the same context-drift, history, audit, and redaction path. List,
request, history, and audit payloads contain metadata only; secret values are
never returned through MCP.

Public Vault request metadata is processed by the active custom-redaction
policy before it reaches request rows, History, Audit, approval projections, or
MCP responses. Exact normalized execution metadata is kept separately in a
record-bound encrypted envelope. It is decrypted only inside the authorized
execution path and is not a fallback display source.
This includes selected item names in the public approval context and item or
environment names in terminal output. Approval hashes, ownership checks, and
idempotency comparisons still use the exact sealed execution context; a
redaction collision does not make two different calls equivalent. Generated
items and their redacted completion output commit in one transaction. Output
projection failure rolls back generation; session workflows retain exact
effect data for compensation without publishing it.
Closed-schema object keys and approval machine context (action constants,
ownership identifiers, hashes and peer identities) are not display labels and
remain unchanged by custom patterns. Item names in the approval context and
string metadata in execution output are redacted without renaming those keys.

Vault action input is decoded against an action-specific strict schema before
request persistence. Unknown keys are rejected, so an accidental raw `value`,
`token`, or other undeclared field is not written to the request/history
pipeline. `usage_notes` entries accept `location` and optional `notes` only.
Session selections accept `item_id`, `source_project_id`, and optional
`replace_existing` only.

See [Project Vault](../project-vault.md) for session identity, environment
application, and exfiltration boundaries.
