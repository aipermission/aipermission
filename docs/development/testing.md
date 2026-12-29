# Development Testing

When a contained-service fixture fails to start or its runner fails, the
conformance harness reports states/health and bounded logs for all nine
fixture services, including RabbitMQ. Logs are limited to 40 lines per service
and 64 KiB total. Diagnostics inspect only the run's owned project, never the
operator's stable stack, Docker environment or mount configuration. A passing
retry does not establish the cause of an earlier fixture failure.
Postgres role-fence failures also log at most 12 catalog lock owners, backend
types and lock modes without query text. A controlled maintenance-lock probe
verifies that the production NOWAIT fence rejects contention and leaves its
connection idle; native setup does not retry or bypass that security decision.
Diagnostics exclude their own observer connection and do not prove that a lock
observed after failure was the original blocker. The disposable Postgres service
disables background autovacuum so positive catalog-fence cases have controlled
writers. The required maintenance-lock scenario still holds a real conflicting
catalog lock and checks the unchanged production fence returns `SQLSTATE 55P03`.
This fixture-only setting does not change production autovacuum or add retries.

Use the root `Makefile` for the common verification set.

Direct backend tests require a C compiler and OpenSSL 3 development headers
because the pinned SQLCipher wrapper uses CGO. Debian/Ubuntu contributors can
install `build-essential libssl-dev`; the backend Docker build installs the
same native dependency itself. CI uses the shared
`.github/actions/setup-backend-native` action so all Go jobs stay aligned.

Linux backend tests also require `kubectl` on `PATH`. The shared CI setup
checks that dependency explicitly. The documented Docker `test` target supplies
checksum-pinned kubectl for
Linux amd64 contributors without a host installation. Production images do not
inherit this test-only tool. Connector probe regressions execute the real
CLI with an isolated HOME and kubeconfig, never the developer's cluster config.
The grammar test uses `--help` without network access; separate HTTP fixtures
verify one namespaced pod API page, including empty lists and permission errors.
These protocol fixtures do not replace real-cluster or SSH transport tests.

Linux CI and publication jobs use `ubuntu-24.04`, not the moving
`ubuntu-latest` label. Repository tooling tests check every workflow's runner
label; Windows and macOS runtime jobs retain their native hosted runners.
Before changing the Linux image, qualify native SQLCipher/OpenSSL builds,
kubectl fixtures, browser tests, and the contained-service matrix on the new
image. Pinning the OS label does not freeze installed packages or prove Ubuntu
26 compatibility; that migration needs separate evidence.

CodeQL `init` and `analyze` use the reviewed 4.39.7 commit for
[GHSA-r4rr-x8p7-qv2x](https://github.com/github/codeql-action/security/advisories/GHSA-r4rr-x8p7-qv2x),
with the action's default patched CLI selection rather than a custom `tools`
override. The current workflows do not pass registry or external-repository
credentials; this update does not establish past credential exposure. The
workflow regression checks both language jobs and their immutable action pins.

## Quick Checks

```bash
make -f Makefile test
make -f Makefile build
make -f Makefile audit
```

`make build` (and root `npm run build`) compiles every backend package before
building the frontend and MCP package. The native Go build requires the same
compiler/OpenSSL development dependencies described above; cross-builds alone
do not replace it. Use `make backend-build` for just this native compilation.

## Release Candidate Checks

Workflow policy tests use an explicit disposable repository root, including
local composite actions and alternate Makefile fixtures. They never write
synthetic workflows or actions into the checkout being verified; overlapping
tests and separate verifier processes therefore keep independent inputs.
Local action paths are checked for both lexical and symlink escapes from the
canonical repository root.

```bash
make -f Makefile release-check
```

`make hygiene` is a repository and executable-tooling gate, not a static-only
scan. Besides tracked-file and policy checks, it runs dependency audits, Go
tooling, an actual Docker build-context fixture, ephemeral loopback Vite
servers, and dependency-optimizer/build checks. Have the supported Node/Go
toolchains, installed dependencies, a working Docker daemon, and network access
for audits available; tooling fixtures also need local loopback listeners.
It does not run Gitleaks or inspect full Git history. Use
`make secret-history-check` for the pinned full-history scan. Both checks are
mandatory in `make release-check` and CI; hygiene alone is not release
qualification.

This runs:

- repository secret, line-ending, source-size, and frontend hook-debt budgets
  (source and package line budgets warn at 85% and 90% utilization; warnings
  never change the hard limits or turn an over-budget failure into success)
- pinned Gitleaks scanning across current files and complete Git history, with
  exact synthetic-fixture fingerprints in `.gitleaksignore` and a narrow
  semantic allowlist for generated SHA-256 recipe digests in `.gitleaks.toml`
- a fast tracked-file pattern scan; test sources with synthetic secret-shaped
  fixtures are intentionally skipped there and remain covered by the
  full-history Gitleaks scan
- a scheduled informational issue for direct npm majors and Go majors reported
  on an existing module path; path-changing Go majors such as `/v2` remain a
  manual maintainer review, and the workflow never creates or merges
  bot-authored dependency commits. Empty scans create no issue; cleared scans
  close the existing generated report, and later findings reuse that issue.
  Unchanged reports cause no writes. Scan/search errors and ambiguous ownership
  fail the workflow instead of closing or overwriting an unrelated issue.
  The workflow owns the generated body; put maintainer notes in issue comments.
  It rechecks the selected issue before a write, but GitHub issue edits do not
  provide an atomic lock against a simultaneous human body edit.
- canonical release-note artifact, release-version, and native-dependency
  inventory consistency checks
- generated OpenAPI route and typed-schema drift
- native backend source build, in addition to the separate Windows/macOS
  source cross-builds and native platform runtime jobs
- architecture guards that keep API child packages transport-only, prohibit
  direct SQL and raw workspace-scope consumption in production API code, trace
  the OpenAPI generator to one canonical route source, and keep backend,
  frontend, and documented connector catalogs aligned
- architecture guards that reject production API type re-exports, mutable
  function/value facades, and every API-specific source, package, function, or
  dependency fan-out budget override
- backend unit tests with an aggregate summary and reviewed floors for auth,
  permission, approval, Vault, session injection, target lifecycle, and audit
  outbox packages
- deterministic encrypted recovery drills for backup/import, wrong-password,
  migration-fixture, restart, and stored gateway-secret continuity
- bounded fuzzing for approval contexts, SQL safety, redaction, Redis RESP,
  transfer paths, backup metadata, and connector payload normalization
- backend race tests
- backend vet
- backend govulncheck
- frontend tests
- Playwright policy validation that rejects skipped/fixed scenarios, requires
  the complete smoke, accessibility, high-risk, real-backend, and responsive
  viewport manifests to remain discoverable, and rejects removal of a
  base-branch gate in the same change
- frontend suite-manifest validation that discovers production owners using
  request/generation guards, abort controllers, polling timers, or sockets and
  requires each owner to map to a test that reaches it through the real import
  graph; this is a discovery/ownership gate, while cancellation and stale-result
  behavior remain explicit assertions in the mapped tests
- a trusted-base-ratcheted manifest for critical synchronous frontend behavior,
  including unlock, restore, transfer confirmation, Vault approval, maintenance,
  and token-secret dismissal; removing a test requires a replacement that still
  reaches the protected owner through the import graph
- frontend duplicate-block comparison against the base Git revision
- frontend test suites are grouped by permission, SQL, transport, and activity
  responsibility under `frontend/src/test`; source and test-package budgets
  remain unchanged, and discovery/ownership manifests enforce their execution
- backend and MCP baseline-based duplicate-block comparison that rejects new
  meaningful clones; existing clones are recorded without retroactive CI failure
- strict TypeScript checks for every production module and colocated test in
  `frontend/src`, including connector action, permission, approval, Vault, and
  session contracts; the source tree has no JavaScript fallback or excluded
  migration islands, and untrusted HTTP responses are still validated at runtime
- frontend test discovery rejects JavaScript source regressions inside `src`;
  JavaScript build scripts and browser test tooling outside `src` remain separate
  from the shipped TypeScript application
- a measured initial JavaScript budget with the maintenance terminal loaded
  only when Settings opens it
- frontend per-file coverage floors for connector permission editing, shared
  connector action and target/profile lifecycles, approval dialogs, and console
  page-state boundaries
- frontend production build
- frontend Playwright browser smoke plus explicit accessibility and high-risk
  workflow gates for keyboard focus, responsive unlock/setup, database import,
  token permissions, Prompt approval, structured session isolation, live-console
  reconnect, transfer cancellation, mobile navigation, Console drawers, and
  viewport-contained permission dialogs
- frontend Playwright lifecycle coverage against a real encrypted backend for
  Prompt approval, completion, stale-context rejection, lock/unlock, and restart
- explicit frontend async-state ownership coverage for stale completion,
  scoped cancellation, target/profile changes, WebSocket closure,
  reconciliation, and transfer ownership
- frontend production npm audit
- MCP package tests
- MCP package build
- MCP production npm audit
- MCP package dry pack
- unscoped placeholder package dry pack

The reviewed backend coverage floors are enforced by
`backend/cmd/coveragecheck` after the full package test run. That command is the
consumer; `maintenance-policy.json` is the single source of truth for numeric
thresholds. Both `internal/*` and executable `cmd/*` packages are inventoried.
Every measured executable owner now requires an explicit reviewed floor;
the historical default number is not a fallback for an unregistered package.
Adding a package without its measured floor fails even with 100% coverage.
The 101 previously default-only owners have package-local measured baselines,
with small margins below the recorded run and no decrease to existing floors.
This freezes observed coverage, not a claim that every owner has adequate
failure-path coverage. Low baselines still identify debt: behavioral tests,
not a percentage-only increase, must justify stronger assurance. Cross-package
integration coverage complements rather than replaces the package-local run.
The workspace owner also exercises `Component.Open` against disposable native
SQLCipher files: exclusive ownership, failed-open cleanup, persistent replay
identity, rotating runtime identity, workspace-bound capability projections,
and worker recovery before storage release. Its HTTP unlock/lock fixture uses
that same runtime factory; it does not replace authenticated browser acceptance
or connector-service conformance tests.
Generic connector transport tests use disposable SQLCipher targets and profiles
to prove snapshot drift rejection, project isolation, delivery admission release,
and kind-scoped runtime resolution before adapter dispatch. Command deadline
tests also cover integer overflow and uncertain-result single dispatch. Direct
TCP has a real loopback byte-exchange fixture; fake transport adapters do not
replace credential decryption or remote-service conformance tests.
Infrastructure composition also opens native disposable workspaces to check
handle/component isolation, captured action authority, closed-handle rejection,
and settings rollback on required audit failure. These scoped controls ratchet
their owner baseline without claiming complete entrypoint or service coverage.
Action workflow fixtures combine native SQLCipher, authenticated record crypto,
and the actual audit coordinator: authority drift prevents dispatch, replay
does not re-execute, audit failure rolls back admission or terminal persistence,
and mandatory credential masking survives optional transforms in history.
Connector execution remains an in-memory fixture, not remote-service proof.
The frontend changed-owner inventory also has no zero-valued owner floors;
its full per-owner measurement remains part of the final candidate gate.
The policy protects transport, gateway-owner, audit, connector, session, token,
Vault, storage, and command packages. Runtime scopes and critical owner floors
include failure-path tests; a new security-sensitive package must be added once
its baseline coverage is established.

Linux coverage inventory and floors are complemented by native
`windows-latest` and `macos-26-intel` backend jobs. The macOS job runs on Intel
hardware to avoid reliance on the hosted ARM runner pool; this is native Intel
macOS evidence, not ARM runtime coverage or guaranteed runner availability.
They execute platform behavior tests rather than merely cross-compiling
binaries. They first compile and start the complete `_test.go` graph with an
empty test selection, then require package-bound pass events for every named
behavior test. Each mapped
platform source is checked against its own native coverage floor. The macOS
runtime inventory also requires the encrypted transfer store and HTTP batch-list
query-count fixtures. Its runner enables `sqlite_trace` for compilation and
execution and requires both named fixtures to pass exactly once; an omitted or
skipped query-count test fails the gate. The Linux job
also cross-builds the complete Windows and macOS source graphs. Active host,
Windows, and macOS source inventories are merged. The tagged `cmd/e2e` browser harness is also
inventoried explicitly and excluded only while it belongs exclusively to the
declared `linux-e2e` build context. If it enters the host production graph, the
coverage gate fails even while its package remains listed as an exclusion.
Executable Windows and macOS files must be mapped in
`backendCoveragePlatformFiles` with their exact `//go:build` constraint, native
required tests, and coverage floor instead of disappearing from coverage
silently. Platform mappings and command exclusions are one-time ratcheted
exceptions. A new platform mapping is accepted only when the same reviewed
policy change registers exact native runtime evidence, requires 100% coverage
for the mapped source, and leaves every other exception budget unchanged.
Keep all checks required: platform-tagged ownership behavior must not be
represented as Linux coverage, and `go test -exec=true` alone is rejected as
behavior evidence.

Repository tooling tests are recursively discovered and must exactly match the
ratcheted `toolingTestFiles` inventory beneath explicit `toolingTestRoots`.
Discovery uses the same `.test`/`.spec` markers and JavaScript extensions as the
source classifier, so changing a suffix cannot silently bypass execution.
Native platform behavior tests similarly come from `windowsRuntimeTests` and
`darwinRuntimeTests`; each runner rejects execution on any other operating
system and requires one package-bound pass event per entry.
Deleting a test together with its manifest entry therefore fails the ratchet.
Required-check and command moves use a two-change authorization flow: first add
the exact migration while the old gate remains active, then move the gate only
after that migration exists in the trusted base revision.
Source-owner depth migrations use the same two-change rule after initial policy
bootstrap: authorize the exact depth and cap transition first, then apply it
from a later trusted base. Obsolete platform mappings and command exclusions
may be removed without weakening the additions-only exception ratchet.

Dependency license inventory fixtures run with
`node scripts/run-tooling-tests.js scripts/dependencies`. They exercise offline
generation, explicit metadata review, input drift rejection, missing evidence,
and the actual native hygiene entry point. The read-only
`node scripts/dependency-license-check.js` requires repository inputs only;
see [the inventory boundary](../security/dependency-licenses.md) for evidence
limits and the separate generation command.

Coverage floors intentionally trail the measured baseline by a small margin so
toolchain-only statement shifts do not create noise. Critical package floors
cannot be removed or decreased by the maintenance ratchet; raise them
incrementally when a release adds behavioral coverage.

The frontend coverage gate uses per-file V8 thresholds rather than one broad
aggregate percentage. This keeps a well-covered utility from masking a weak
authorization or session surface. Every production JavaScript module is a
coverage owner unless it is an explicitly listed generated or test-support
file. The checked baseline is compared with the base Git revision, so a change
cannot weaken its baseline in the same pull request. New modules must meet the
full floor; an existing module below the floor must improve by at least one
percentage point whenever it changes, until it reaches the floor.
Changed-coverage runs allocate an isolated temporary report directory, so
parallel or interrupted checks cannot reuse stale coverage artifacts. The
accepted bootstrap is pinned by both commit and Git tree, preserving the same
boundary when a rebase merge rewrites commit identities. Missing or malformed
base state fails closed, and untracked production owners are included before
the first commit. Baseline updates preserve both stronger accepted metrics and
the next required ratchet; the normal read-only gate must still pass afterward.
The IndexedDB-backed local action retry ledger has a separate Node coverage
gate that checks every retry module independently, so aggregate coverage or a
well-tested sibling cannot hide an under-tested storage boundary.

Playwright release gates run with retries disabled and reject committed
`test.only` calls in CI. A flaky first attempt is therefore a failure, while
failure traces remain available for diagnosis. High-risk route fixtures assert
the HTTP method and request body, and responsive accessibility checks run after
every tested unlock/setup tab transition. The checked manifest is ratcheted
against the base Git revision, so deleting both a critical test and its current
manifest entry cannot make the same pull request pass.

Mock-browser specs share a deny-by-default API fixture installed before their
known routes. Unexpected HTTP calls are recorded and aborted; unexpected API
websockets are closed, and teardown requires an empty unexpected-call log.
Service workers are blocked. Known routes declare their methods, while named
JSON response fixtures are deep-cloned per test. The isolation regression uses
an owned ephemeral loopback server to verify that unknown reads, mutations,
and websocket connections never reach the wire; only its exact intentional
probe log is consumed before teardown. These checks do not require a live API.

Postgres, ClickHouse and SQL Server SQL Console browser fixtures include a recent query.
At 390px and 1920px they assert bounding-box containment and non-overlap for
query/session controls and save screenshots plus JSON bounds. Keyboard checks
load the recent query, settle an empty focused editor, accept completions twice
each with Enter and Tab, and verify that Ctrl/Cmd+Enter sends exactly `SELECT 1`.
These mock-API checks do not establish live database behavior.

The real-backend browser test runs the production API, SQLCipher database,
UI-session authentication, CSRF, connector permission, approval, and history
paths. Its deterministic in-process connector replaces only the remote service,
so it can assert lifecycle behavior without network flakiness.

Run recovery and fuzz gates independently while developing:

```bash
make -f Makefile recovery-drill
make -f Makefile bounded-fuzz
```

Normal `go test` runs the committed fuzz seed corpus. `make -f Makefile bounded-fuzz` also
mutates each security boundary for 1,000 executions by default. Maintainers may
set `AIPERMISSION_FUZZ_TIME` to an integer execution count ending in `x`, or a
millisecond/second duration capped at 30 seconds, for a different local pass.
The bounded runner uses one fuzz worker so CI results remain reproducible.

The required connector conformance workflow exercises ClickHouse, Postgres, SQL Server,
Valkey, RabbitMQ, S3, Apache Kafka, OpenSSH, and Dovecot/Postfix Mail against disposable pinned service
containers on pull requests and pushes to `main` and `dev`, weekly, and on
demand. The runner joins the internal fixture network, with no published ports,
host Docker socket, host credentials or production target configurations.
Its image contains an allowlisted source snapshot, including current new code
but excluding ignored operator files; the working checkout is never mounted.
Images and module dependencies are prepared before this offline execution.
Native conformance tests are compiled, but not executed, during image preparation
with `GOFLAGS="-mod=readonly -p=1"`. The image's build cache seeds the fresh owned
compiler volume. Runtime verification still executes the exact required test
inventory with `-count=1`; no cached test result counts as a pass. The runner's
2 GiB, two-CPU and 12-minute limits remain unchanged.
The fixture target requires a Linux shell, GNU tar, Compose v2, and a local
Unix-socket Docker endpoint; remote Docker contexts are rejected before setup.
Compose does not load operator `.env` files for this isolated target.
The protected check keeps its existing name for branch-protection continuity.
SQL Server's executing-query cancellation probe holds and observes an explicit
exclusive table lock in the disposable fixture, with snapshot reads disabled.
The reader remains least-privilege; cancellation is asserted only after its
actual SELECT is observed waiting on that lock, not after an assumed delay.
Docker runs in a no-NIC QEMU guest nested inside the unprivileged runner, using
TCG rather than KVM. The Linux/amd64 guest has its own RAM filesystem, pinned
Docker 28.5.1 daemon, VFS storage, owned loopback OpenSSH and two offline-seeded
containers. No host socket, device, shared directory or network is available.
Real scope refusal, redacted inspect, logs, exec/exit identity and stop/start
persistence are checked against the daemon; guest memory is discarded on exit.
The guest test is CGO-free; the enclosing gateway suite remains CGO-enabled.
Distribution kernel, SSH and QEMU packages resolve during image builds, so this
qualification is not a byte-reproducible dependency or native desktop-platform
claim. Allocate sufficient resources for the software-emulated guest (1 GiB
guest RAM in addition to the runner and service fixtures).
Kubernetes additionally uses a digest-pinned, agentless
K3s API fixture without privilege, host sockets, external routes or inherited
kubeconfigs. The connector invokes the pinned CLI over the owned SSH daemon,
with a namespace-limited service account. Independent TLS-verified HTTP
readback checks real API persistence, RBAC refusal and resourceVersion
preconditions; selected-scope connection tests cover empty and populated
namespaces. Stale conditional restarts must not mutate a second time.
Metadata-only server audit independently witnesses one accepted PATCH, one
stale-version conflict and one RBAC-denied workload PATCH, without recording
request/response content or headers. Denied mutations preserve resource readback.
The observer's elevated fixture token is root-only and unavailable to the SSH
connector user. This API-only scenario does not qualify kubelet logs, pod
exec, scheduling, readiness or an actual rolling workload restart.

OpenSSH conformance covers explicit owned host-key approval, changed-key refusal
before dispatch, stdout/stderr/exit identity, cancellation, and atomic SFTP
create/overwrite/download with permission preservation and staging cleanup.
It exercises connector-owned transport code, not a duplicated test runtime
adapter; persistent gateway sessions and approval lifecycle remain separately
tested. Dovecot/Postfix conformance covers verified implicit TLS and STARTTLS,
folder ordering, bounded UID continuation, read-only Seen preservation, explicit
flag changes, UID-safe move/staleness, SMTP acceptance, and independently read
local recipient delivery. Wrong credentials and TLS hostname mismatch fail
closed. Only generated fixture keys/certificates are shared read-only with the
runner; server private keys remain in the daemon's private tmpfs. The pinned
Debian base still installs distribution packages at image-build time, so this is
not a byte-reproducible native dependency claim.

Kafka conformance covers the real single-broker KRaft implementation, binary
publish/readback identity, bounded sampling without offset commits, exact
single-partition offset mutation and refusal while a consumer is joined.
Every bootstrap and advertised-broker dial is restricted to the fixture
endpoint. Plaintext is fixture-only; this receipt is not proof of SASL/TLS,
Redpanda parity, multi-broker failover or post-dispatch network-loss behavior.

## Manual Smoke

```bash
make docker-up
make docker-ps
```

Use the full stack command for rebuilds. The backend intentionally shares the
frontend container network namespace so the gateway can stay on loopback; do not
recreate only the frontend service during local testing.

Then verify:

1. The UI opens on `http://localhost:3210` or the configured localhost port.
2. An encrypted database can be created or unlocked.
3. Existing connector targets appear under `Ungrouped`; a project can be
   created, renamed, and assigned while saving a connector target.
4. SSH key creation shows an install command.
5. Existing SSH private key import stores the key without returning private material in API responses.
6. SSH config discovery or parsing can prefill an SSH connector form without silently importing private keys.
7. SSH connector connection test asks for host fingerprint approval on first contact.
8. A Postgres connector target/profile can be created with a dedicated read-only database role.
9. Postgres Console can browse schemas/tables, prepare a `SELECT ... LIMIT`
   query from the browser, and run it through the structured activity surface.
10. Postgres connector operations can create a managed scoped database role with
    a random password saved as an encrypted credential profile.
11. Postgres connector operations can download a SQL dump and restore a SQL
    dump only after typing the connector target name exactly. Restore ignores
    `psqlrc`, validates the exact artifact size, rejects psql meta-commands,
    requires proof that the complete input stream was consumed, and records
    every post-start failure or missing completion marker as
    `outcome_unknown` without automatic retry. Success, failure, cancellation,
    and uncertain outcomes all produce a required terminal audit record. A
    durable artifact-bound key prevents response loss from dispatching twice.
    Explicit transaction-control SQL is tested as an uncertain-outcome boundary,
    not advertised as an atomic restore guarantee. Malformed, repeated, mismatched,
    or shell-active `\\restrict` markers must fail before `psql` starts. A lost
    transaction response and pending terminal audit must replay the original
    operation identity without redispatch. `PREPARE TRANSACTION` is uncertain,
    while ordinary prepared statements remain accepted. Concurrent target or
    profile mutation is blocked for the full restore. History purge retains a
    non-secret replay tombstone, and tombstone expiry is independently tested.
12. A ClickHouse connector can connect directly and Over SSH through the native
    protocol with a dedicated read-only credential profile.
13. ClickHouse Console can browse visible databases, tables, and ordered
    columns, prepare bounded SQL, and persist results in structured History.
14. ClickHouse rejects writes and multi-statement SQL, caps `max_rows` at 1000,
    preserves duplicate result columns with deterministic names, caps the final
    serialized output, and returns timeout, authentication, and network failures
    without exposing the stored password.
15. A token can enable one project, hide another project, and keep separate
    target/profile/action grants inside the enabled project.
16. MCP `list_connector_targets`, `get_connector_actions`, and
    `call_connector_action` omit and reject targets from hidden projects.
17. An `approval_required` SSH, Postgres, or ClickHouse connector action appears in Console and can be Run or Declined.
18. An `always_run` SSH command streams to the persistent console, while Postgres and ClickHouse actions appear in the structured activity surface and History.
19. History and Audit Logs show and filter the project snapshot together with connector kind, target/profile context, input, output, status, and redacted errors.
20. Console can upload a queued set of local files to a remote folder, including
    overwrite confirmation when a remote file already exists. SSH overwrite
    succeeds only with atomic POSIX rename support; unsupported servers fail
    closed without removing the existing destination.
    A new destination, including `overwrite=false`, is published with the
    OpenSSH hardlink extension so a target created after the preflight check
    cannot be replaced. Servers without that atomic no-replace primitive fail
    closed instead of falling back to a racy rename.
    Restart recovery removes durably recorded remote staging artifacts through
    the owning connector, while completed download archives retain their
    persisted private-temp expiry across restart. Unresolved cleanup evidence is
    retention-safe and blocks target/profile mutations. Startup temp scavenging
    removes only old, unreferenced, regular files with owned filename patterns;
    symlinks and unknown files remain untouched. Its namespace is derived from
    the durable local database-copy identity, which rotates on import; copied
    databases that retain the same backup workspace UUID therefore cannot
    scavenge each other's staging files.
21. Console can download one or more remote files, pause/resume or cancel an
    active queue, and History can show completed transfer metadata through the
    unified connector activity stream. Multi-file downloads should save as a zip.
22. Settings can download an `.aipdb` backup and import it as a named database.
23. A Mail profile can test implicit TLS and STARTTLS without sending a message;
    IMAP-only mode keeps SMTP unavailable and separate SMTP credentials stay
    encrypted.
24. Mail folder listing preserves configured policy order, maps configured Sent,
    Archive, and Trash roles, and labels folder/message/server content as
    untrusted external data.
25. Mail unread search and message reads leave the IMAP Seen flag unchanged;
    explicit mark read/unread, move, archive, and Trash moves affect only the
    exact UID/UIDVALIDITY reference.
26. Mail compose/reply approval shows every recipient including BCC, complete
    bounded text, safe formatted projection, and a captured source reference.
    Verify rejected recipients and unknown final SMTP responses are not retried
    automatically.
27. Over-SSH Mail test and host reachability reject a missing or cross-project
    transport before network access.
28. Mail protocol tests lock context-driven connection cancellation, the total
    SMTP deadline, single-part `BODY.PEEK[TEXT]`, MIME traversal/result bounds,
    RFC recipient parsing, classified error redaction, and unknown final SMTP
    response semantics. The IMAP library parses envelope/BODYSTRUCTURE data
    inside the 4 MiB connection budget; 10-level/100-part caps apply while the
    connector traverses the parsed tree.
29. S3 Files browse a prefix with more than one page, use **Load more** without
    losing prior entries/selections, expand a bounded prefix, and reject an
    object over 512 MiB or a queue over 100 objects / 1 GiB before transfer.
30. S3 upload uses conditional single PUT or multipart completion when
    overwrite is disabled; a concurrent or repeated write cannot replace the
    object. Presigned no-overwrite upload results expose the signed
    `If-None-Match: *` required header.
31. S3 version and lifecycle dialogs distinguish versions/delete markers,
    paginate exact-key history, require destructive acknowledgement, and show
    bounded lifecycle raw XML.
32. Remote backup records show service quota/usage and retention policy in the
    same dialog. Preview changes no state; save without **Apply now** reports no
    deletion; save with it applies the preview while preserving the final
    recovery version.

## npm Publish Checks

Dry run before publishing:

```bash
cd packages/mcp
npm pack --dry-run

cd ../npm-placeholder
npm pack --dry-run
```

For public releases, prefer npm trusted publishing or provenance from CI. Local manual publish is acceptable for early testing, but it does not provide the same supply-chain signal.

Tagged container publication and MCP publication verify the exact tag commit
before publishing. The source commit must have successful CI jobs and both
CodeQL language analyses, and its tag, package versions, generated release
notes, changelog, and build metadata must agree. A rerun is evaluated by its
newest check run, so an old failed attempt cannot mask a newer result or block a
successful rerun.

Real-service connector conformance is a mandatory release check for the exact
source commit. The ClickHouse, Postgres, Valkey, RabbitMQ, and S3 job must be
successful before tagging; a temporary service outage therefore pauses the
release rather than weakening the connector contract. Native dependency
freshness remains an advisory signal because it can require a documented
maintainer review instead of an automatic dependency change. Source
verification reports stale or failed advisory signals for that review.

Container CI treats fixed HIGH and CRITICAL Trivy findings as blocking. Published
GHCR images include explicit BuildKit SBOM and maximum-mode provenance
attestations plus keyless Cosign signatures bound to immutable image digests.

The MCP package includes `server.json` plus `mcpName` metadata for MCP Registry compatibility. Keep those values aligned with `packages/mcp/package.json`.
