# Changelog

<!-- Generated from release-notes.json. Do not edit directly. -->

All notable changes to this project will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses semantic versioning for public releases.

## [Unreleased]

## [0.2.84] - 2026-12-30

### Security

- Pin CodeQL init and analyze to the credential-isolation fixes in 4.39.7, retain
  default patched CLI selection and guard both language jobs against pin regressions.
  Existing workflows do not supply the affected registry or external-repository
  credentials.
- Update DOMPurify to 3.5.2 for template and shadow-root hardening, retain Monaco's
  shared sanitizer routing, and lock the reviewed security floor and bounded
  nested-shadow sanitization with regressions.

### Maintenance

- Update the shell syntax parser to 3.15.0, verify heredoc expansions remain literal and
  never execute, and preserve all reviewed historical Go checksums including the patched
  SQL Server driver's upstream identity.
- Refresh MCP development-only ESLint, Globals and Prettier minimums and locks, and
  review their dependency inventory in the same change without altering runtime packages
  or supported Node.js floors.
- Refresh Lucide icons, TypeScript ESLint, Globals and jsdom with matching reviewed
  dependency metadata, retain existing lint rules and quality budgets, and keep
  large-fixture permission tests bounded under coverage without reducing their boundary
  cases.

## [0.2.83] - 2026-12-24

### Fixed

- Record SSH exit codes only for observed process results, propagate truncated-output
  warnings through console and bulk History, and preserve UTF-8 across transcript
  boundaries.
- Finalize sessions closed during startup, distinguish unavailable session storage from
  missing sessions, reserve websocket capacity before upgrade and apply the latest
  terminal size after connect or resize bursts.
- Drain final maintenance-terminal output before normal shell exit and bind delayed
  panel cleanup to its own open generation.
- Keep pending operator messages locked across refreshes, count unread messages across
  every group and filter conversations before pagination.
- Bind each operator note to one scoped action for replay, validate deliverable note
  size before approval and return notes through MCP only on authorized opt-in action
  responses.
- Edit only the requested JSON MCP server while preserving incompatible configurations,
  release interactive input on completion and report bridge timeout settings accurately
  in doctor.
- Filter Vault session defaults by current sharing rules, search literally, revalidate
  the approved environment before replacing a running console and audit incidental
  approval expiry within its parent transaction.
- Retain actual Vault execution start times and display confirmed decisions even when
  follow-up resource refreshes fail.
- Search History action reasons and status consistently, retain active Audit filters and
  distinguish previews from verified details with explicit read retries.
- Invalidate connection tests when target or profile revisions change, retry connector
  catalogs and Vault project lists on refresh, and reconcile MCP status across tabs
  without racing writes.
- Keep submitted SSH, Vault, project and token changes independent from later editor
  drafts; retain partial permission-refresh state and enforce batch limits while
  selecting inputs.
- Replace reconciled retry identities atomically after operator confirmation, reclaim
  retired entries, scope expired attempt keys and retain completed migration summaries
  across catalog refreshes.
- Distinguish active dashboard targets, profiles and standalone credentials instead of
  combining unrelated resource counts.

### Maintenance

- Prevent stale image reruns from moving latest aliases backwards and qualify
  registry-fixture cleanup, exact synthetic database fixture paths and hashes, integer
  enums and real-browser persisted permission changes.
- Verify canonical Makefile identity, Vite import extension fallback and API-package
  OpenAPI generation; release temporary MCP and backend fixture resources during test
  teardown.
- Align streaming, SQL execution and MCP setup documentation, and make nginx
  configuration readability explicit at build time under its non-root runtime user.
- Load Settings only when its route opens, retain navigation after a chunk failure and
  enforce its deferred production chunk without increasing the initial JavaScript
  budget.
- Retain the reviewed dependency, runtime and security floors from 0.2.81 and 0.2.82
  without changing the selected SQLCipher runtime or weakening coverage, architecture or
  initial bundle budgets.

## [0.2.82] - 2026-12-23

### Fixed

- Reject invalid connector ports and Redis database identities instead of selecting a
  default target, use checked native-width port conversions, and delegate hostname
  resolution to the selected direct or tunneled network.
- Keep lossy Redis string previews read-only, validate exact TTL writes, preserve edited
  strings and distinguish fixed display literals from value echoes.
- Preserve RabbitMQ numeric text and applied vhost identity, distinguish partial binding
  reads from empty lists and retain unrouted publish drafts.
- Reject S3 lifecycle text that cannot round-trip through XML, require verified policy
  reads before changes and report incomplete lifecycle summaries explicitly.
- Verify consumed S3 keys when resuming within a search page and distinguish overwrite
  permission from prior object existence.
- List the full allowed Kubernetes scope without duplicate namespaces and report
  expected pod readiness and ingress routes accurately.
- Preserve fractional Mail search bounds, fetch only the requested UID page and
  lookahead, retire old pages when filters change and offer only supported OAuth SMTP
  modes.
- Retain submitted Mail drafts and S3 queues until completion, and release S3 and
  Kubernetes detail reads when their selection is cleared.
- Treat PostgreSQL system-schema prefixes literally, truncate structured reads before
  canonical output limits discard them and keep SQL results bound to their selected
  activity after refresh failures.
- Distinguish measured Docker usage from uninspected inventory, preserve exact
  repository and tag selections and reject malformed SSH Docker inventories instead of
  returning partial counts.
- Mark Kafka lag summaries partial when partition measurements fail and allow settled
  write dialogs to close without releasing mutation locks.
- Compare upload limits during action-stability checks, parse complete bounded SSH
  configuration lines while preserving equals in values and retain draft connection
  diagnostics with accurate command-failure classification.

### Maintenance

- Keep the reviewed runtime, dependency and security floors from 0.2.81 while qualifying
  the existing connector corrections against the published base.
- Add measured S3 cursor coverage at a 95% floor and register both PostgreSQL
  conformance scenarios without reducing existing coverage, inventory or architecture
  guards.
- Load the S3 lifecycle dialog only when opened and enforce its deferred production
  chunk without increasing the initial JavaScript budget.

## [0.2.81] - 2026-12-23

### Fixed

- Confine startup scratch cleanup to owned managed directories so live databases,
  migration copies and operator files are not scavenged.
- Journal database moves and owned transfer cleanup durably; retain ambiguous moves for
  recovery and roll back failed deletion without replacing the original database.
- Preserve accepted upload staging across disconnects and idempotent replay, and
  finalize accepted jobs when their initial runtime-state write fails.
- Bind queued file names, destinations and overwrite consent to the submitted batch;
  reject stale folder choices and revalidate edited downloads after paused preflight.
- Keep active transfer queues visible and retain child details until their batch
  expires; verify transfer blockers before connector deletion side effects.
- Create Redis and Valkey keys atomically without replacing an existing value.
- Bound PostgreSQL startup over SSH tunnels and close SSH transports before joining SFTP
  readers; reject truncated downloads and directory names that cannot be represented
  losslessly.
- Separate bulk result lookup from new command dispatch so replay cannot execute an
  earlier command again.
- Read retention policy, target/profile views, History labels/counts/pages and batch
  totals/rows from consistent database snapshots.
- Require complete backup listings before expiring upload receipts, distinguish missing
  restore selections from missing endpoints, and atomically claim and finalize canceled
  restore handoffs.
- Report missing migration prerequisites independently from rejected credentials and
  keep import credential accounting accurate.

### Security

- Require patched Node.js 22.24.0+, 24.24.0+, or 26.15.1+ for the MCP bridge; reject
  older runtimes before gateway access, including the affected Node 26 JSON parser
  releases, and qualify the packaged bridge on its exact minimum runtime.
- Update Undici to 8.14.1, the MCP SDK to 1.32.3 and its compatible transitive Hono
  dependency to 4.13.28 without relaxing gateway identity, approval or redaction checks.
- Enforce explicit Bookworm glibc, util-linux and shadow account utility package floors
  and Alpine BusyBox 1.37.0-r35 in production images, retaining existing OpenSSL and
  compression package protections.
- Update x/net to 0.64.0 and its required x/crypto 0.60.0 dependency for bounded IDNA
  processing, retaining exact module checksums, license evidence and protocol
  qualification.
- Patch the development-only HTML parser through jsdom 27.0.1 and parse5 8.1.1, and
  update compatible semver 6.3.2/7.8.6 dependency lines. Preserve exact identity
  assertions, add malformed-Unicode and dependency-floor regressions, and retain all
  audit thresholds without new overrides.

### Maintenance

- Align reviewed Go 1.27.5 and Node.js 24.24.0 across CI, Docker and contributor
  instructions; refresh immutable CodeQL action pins without changing required checks.
- Update ClickHouse to 2.52.0 with its coupled Go modules and retain explicit server
  execution/result limits; refresh reviewed frontend runtime, browser, type and lint
  packages with exact license evidence.
- Include previously untagged setup-node, x/net, frontend and MCP maintenance with
  preserved MSSQL driver provenance and unchanged historical license-evidence
  follow-ups.
- Add early executable-owner coverage and conformance-inventory validation, retain
  measured frontend baselines, directly qualify transfer cleanup at a 90% floor and
  execute native-unavailable credential classification without coverage exclusions.
- Preserve constant batch-list data-query budgets while explicitly verifying both
  read-snapshot boundaries in SQLite trace tests.

### Notes

- SQLCipher remains the selected wrapper's 4.16.0 runtime. Reviewing upstream 4.22.0
  does not install its native changes or close the separately tracked wrapper upgrade;
  encrypted compatibility and recovery baselines remain unchanged.

## [0.2.80] - 2026-12-01

### Added

- Connect personal Outlook.com/Hotmail and Gmail accounts through local browser
  OAuth/PKCE with encrypted token rotation, reconnect/disconnect and unchanged Mail
  action permissions. Provider application registration remains required; SMTP stays
  separately opt-in.
- Prefill Gmail, personal Outlook.com/Hotmail and Yandex server settings behind
  collapsed advanced settings, while keeping Custom fields visible and preserving OAuth
  endpoint restrictions.
- Discover exact mailbox folder names during local setup and explicitly select readable
  folders, mutation sources, move destinations and Sent/Archive/Trash roles without
  granting access merely by discovering a folder.
- Show readable Mail approvals with sender, recipients, subject, destination and
  complete bounded drafts. Verify existing-message headers through local-only read-only
  context, collapse technical details and block Run when context cannot be verified.

### Security

- Keep remote MIME and IMAP diagnostics out of public Mail action errors while
  preserving unknown outcomes and retry guidance; retain untrusted-content provenance
  across IMAP mutation and MCP responses.
- Require native UID MOVE without an expunge fallback, preserve uncertain SMTP final
  replies without automatic resend, and reject target identity metadata in withheld MCP
  responses. Advance the Mail contract version so old pending approvals become stale
  instead of dispatching under changed semantics.
- Update compatible cross-spawn dependencies to 7.1.2 for GHSA-ghv9-86vm-4v8m and
  subsequent Windows batch-path regression fixes, without dependency overrides or a
  claim that Linux exposes the Windows-specific prerequisites.
- Update DOMPurify to 3.5.0 while retaining the shared sanitizer override, and include
  the previously untagged upstream cryptographic WebSocket masking fix.
- Update jsdom's transitive development-only ws dependency to 8.23.1 for
  GHSA-37g9-w4hg-h9qr automatic-Pong memory exhaustion. Keep the production graph,
  dependency ranges and audit thresholds unchanged, without overrides or unrelated
  upgrades.
- Enforce reviewed backend libzstd1 and zlib1g package floors and frontend
  libcrypto3/libssl3 minimum 3.5.9-r2; include the previously untagged PAM, nginx and
  libxml2 runtime updates. Exact rebuilt images still require fresh vulnerability scans.

### Maintenance

- Refresh reviewed Go builder and golang.org/x/crypto 0.59.0 dependencies, Undici
  8.13.1, Lucide 1.82.0, Monaco 0.58.0, React Router 8.5.3 and frontend
  type/accessibility tooling with exact license metadata. The updated SSH library no
  longer supports legacy DSA keys.
- Refresh reviewed CodeQL 4.39.5 and Cosign installer 4.1.4 commit pins without
  weakening workflow permissions or exact-source release checks; include the earlier
  untagged setup-go 7.1.0 and Kafka codec updates.
- Prepare native fixture compilation during image builds, then execute the unchanged
  required test inventory with fresh results inside the existing 2 GiB, two-CPU and
  12-minute offline conformance limits.
- Run the unchanged required native macOS inventory on reviewed macOS 26 Intel runners
  to avoid reliance on hosted ARM capacity. Preserve CGO, platform coverage and
  fail-closed source checks without claiming ARM runtime evidence.
- Share dependency-free frontend test classification with repository isolation guards
  and verify their execution without frontend packages, preserving runtime violation
  detection and all existing policy limits.
- Document Google personal-use application setup, separate SMTP enablement, dedicated
  mailbox reader tokens and the unchanged local-only credential and approval boundaries.

## [0.2.79] - 2026-11-16

### Added

- Stream MCP client-local files to SSH through token-scoped SFTP upload actions, with
  workspace-bounded source access, optional explicit directories, size and checksum
  verification, approval, and transfer status.

### Fixed

- Bound intermediate transfer-progress persistence to the owning transfer lifetime so
  database contention cannot indefinitely block streaming or cancellation; keep final
  evidence and terminal writes authoritative.
- Preserve upload authorization failure causes and stage information without exposing
  raw revalidation errors or confusing local cancellation with permission loss; retain
  fail-closed checks and unknown-outcome precedence.
- Keep SSH upload byte evidence after interrupted writes, retain the approved digest
  when content validation fails, and prevent secondary staging-record cleanup deadlines
  from replacing the primary failure.
- Finalize canceled console transcript and transfer lifecycle writes through the shared
  transaction owner, preserving warm encrypted connections after acknowledged rollback
  instead of repeatedly reopening SQLCipher. Keep caller deadlines, atomic history
  updates, and fail-closed delivery checks.
- Capture rate-limited pool counts and bounded code-location evidence on delivery
  database deadlines without logging SQL, arguments, paths or credentials; retain
  existing authorization failures and timeout limits.
- Use the existing nonempty-key partial index for connector idempotency lookups, upload
  status and pre-dispatch cleanup instead of scanning retained request payloads. Share
  the persisted action-owner scope and preserve token checks, replay identity and
  retention tombstones without changing schema, pool size or authorization deadlines.

### Security

- Update development-only ESLint to 10.15.0 and its compatible config/glob dependencies
  for GHSA-g3hv-75wg-m249. Retain the separately tracked frontend
  TypeScript/accessibility tooling advisory until compatible upstream fixes exist; do
  not force dependency overrides.
- Refresh the MCP SDK's transitive Hono dependency to 4.13.19, including upstream
  middleware security fixes, without exposing an HTTP server or changing the stdio
  gateway boundary.
- Update PostgreSQL pgx to 5.13.0 for GHSA-w9rp-vfrh-q8vv; malformed wire rows fail
  without publishing partial results or retrying the query, with a native protocol
  regression test.
- Update the reviewed Node.js toolchain to 24.22.3 and MCP runtime floors to 22.23.5,
  24.22.3 or 26.13.1 for the November security release; restart AI clients after
  updating Node.js.
- Align native builders, CI and contributor verification on Go 1.27.4 for GO-2026-6859
  (CVE-2026-97054), preserving the existing bounded HTTP body and authorization checks.
- Require patched libxslt 1.1.43-r4 or later in the frontend runtime for CVE-2026-87636
  and CVE-2026-9947; stop image builds when the patched package is unavailable.

### Maintenance

- Refresh frontend Lucide 1.72.0, user-event 14.6.10, TypeScript ESLint 8.72.2,
  fake-indexeddb 6.2.8, jscpd 5.4.3, Vite 6.4.6 and frontend/MCP Prettier 3.10.1 through
  maintainer-authored commits, preserving existing quality budgets.

## [0.2.78] - 2026-11-09

### Added

- Show live shared console capacity below Transfers with a bounded, visibility-aware
  watch, grouped activity views, configurable idle thresholds and audited conditional
  single/bulk cleanup without closing tracked running commands.
- Search loaded console sessions without extra requests and optionally save an hourly
  idle-cleanup policy in Settings; default disabled, with running, startup and uncertain
  work protected.

### Fixed

- Render console capacity with the shared native progress bar and static semantic
  colors, retaining CSP inline-style restrictions and bounded accessible progress
  values.

### Maintenance

- Refresh reviewed CodeQL 4.39.3 and Cosign installer 4.1.3 action commits without
  weakening workflow checks, permissions or source verification.
- Update frontend Lucide to 1.70.0, Playwright to 1.65.0, Tailwind to the reviewed 4.3.5
  patch and Globals to 17.14.0; align MCP development Globals and exact dependency
  license metadata.
- Separate SQL Server grammar acceptance tests from load-sensitive admission timing
  while retaining the fixed one-second production deadline, syntax-work limits and
  zero-dispatch timeout evidence.

### Security

- Update SCRAM to 1.4.0 and lock rejected-password redaction with a regression through
  the PostgreSQL managed-role verifier; retain pinned upstream checksums for the
  reviewed local SQL Server driver patch.
- Keep sessions with manual terminal input protected from idle cleanup independently of
  best-effort History prompt detection; abandoned automation and prompt-shaped process
  output cannot certify that manual work exited.

## [0.2.77] - 2026-11-07

### Security

- Align PostgreSQL readonly lexical inspection with server whitespace and CR comment
  boundaries; reject hidden function calls before network execution while preserving
  quoted values and identifiers.
- Constrain all Kafka broker connections to explicitly configured bootstrap and
  additional advertised endpoints. Require verified TLS or separate deliberate plaintext
  exceptions for PLAIN and SCRAM, including Over SSH.
- Pass MCP publication tags as environment data, validate them before checkout, and
  enforce adversarial workflow-input regressions in local and hosted checks.
- Reject SQLCipher raw-key notation for newly migrated database passphrases, restrict
  update links to HTTPS repository releases, and retain supervisor process identity
  during termination.
- Revalidate Redis and RabbitMQ runtime configuration against each connector's existing
  schema before credentials or transport access. This closes malformed-row fallback in
  depth without duplicating select-option policy or changing intentional plaintext
  settings.
- Require musl and musl-utils 1.2.6-r3 or later in the frontend runtime for
  CVE-2026-107891; fail the image build if patched packages are unavailable.

### Fixed

- Align the shared action request budget at 330 seconds and the default MCP HTTP budget
  at 335 seconds so explicit SQL execution can use its existing 300-second maximum.
  Preserve caller cancellation and unknown-outcome reconciliation without automatic
  mutation replay.
- Configure explicit bounded MCP header/body timeouts and close its HTTP pool on stdio
  shutdown, avoiding a shorter hidden transport deadline and abandoned connections.
- Keep source Vite and its default API address on the same hostname and scheme without
  relaxing CSRF checks; preserve explicit overrides and production relative URLs.

### Maintenance

- Retain native PostgreSQL 16/17 readonly lexical and side-effect controls, ClickHouse
  readonly source-function rejection, and deterministic PostgreSQL catalog-maintenance
  contention tests.
- Capture bounded PostgreSQL role-fence lock-owner diagnostics without recording query
  text or relaxing NOWAIT behavior.
- Isolate disposable PostgreSQL catalog-fence positive scenarios from background
  autovacuum while retaining the required explicit maintenance-lock refusal test.
  Exclude diagnostic observers from lock reports; production maintenance and NOWAIT
  settings are unchanged.

### Notes

- Existing Kafka profiles must explicitly list discovered endpoints outside their
  bootstrap set. Plaintext SCRAM profiles must enable TLS or deliberately opt into the
  independent SCRAM exception; missing settings fail closed.
- Use the operator skill bundled with the exact installed MCP version instead of
  downloading instructions from a moving branch. AIPermission remains local-only and
  single-user; this hardening does not add a connector, database migration or permission
  bypass.

## [0.2.76] - 2026-11-06

### Added

- Postgres and SQL Server expose separately authorized execute_sql for data changes,
  schema migrations and procedures through the existing connector permission, approval,
  history, audit and MCP pipeline. Protected read-only actions remain independent.
- The shared SQL console provides explicit read-only/execution modes, configurable
  deadlines and bounded multiple-result views. SQL Server supports bounded standalone GO
  batches; Postgres preserves native statement lists and dollar-quoted routine bodies.

### Changed

- Load the Vault workspace only when its unlocked route is opened, retaining the
  existing initial JavaScript budget rather than increasing it for SQL execution
  support.
- Opening the bare Console route leaves targets unselected; explicit target links and
  manual profile selection remain available without silently choosing a replacement
  target.
- Show all built-in connectors near the top of README using the canonical
  metadata-driven catalog, and reset SQL execution context after target, profile or
  project reconfiguration without discarding unresolved mutation ownership.

### Fixed

- SQL Server connection shutdown joins native response readers before returning pooled
  buffers. Ordinary statement failures drain the active batch; fatal protocol failures
  wake execution promptly and later GO batches are not submitted after failure.
- Postgres output-setting changes retain undecodable values as complete server text with
  notices, while unsupported client encodings are explicitly omitted instead of silently
  changing characters. Remaining commands continue to drain.
- Preserve Postgres JSON number identity, infinite dates and non-finite scalar/array
  values including NULLs. Generated duplicate column labels no longer consume another
  original column name.
- Account for whole-envelope JSON depth and node limits during SQL retention, and
  enforce the declared byte cap after redaction and numeric projection. Omitted rows are
  marked truncated without interrupting later mutations.
- Initialize fixed T-SQL grammar state outside the per-script parse timer and provide
  action-specific validation errors while preserving cancellation, syntax-work and input
  limits.

### Security

- Update the Go Brotli decompressor to 1.2.7 for GO-2026-6888 / CVE-2026-111497, which
  fixes excessive allocation from crafted compressed streams; preserve exact module and
  named-license evidence and verify both patched and upstream dependency graphs.
- Require Debian APT and libapt-pkg6.0 2.6.2 or later for CVE-2026-109518. Disable
  download retries while bootstrapping patched APT and fail image builds when the fixed
  packages are unavailable.
- SQL execution is always a separate write action, including scripts containing only
  SELECT. Existing read permission does not grant it; final output rejection preserves
  outcome_unknown rather than replaying a mutation.

### Maintenance

- Maintain a narrowly patched, source-pinned Microsoft SQL driver with readable upstream
  diff, license/integrity checks, reader ownership regressions and both patched/upstream
  vulnerability scans.
- Retain real-service regressions for committed-but-lost replies, cross-GO
  physical-session continuity, output-setting changes, structural limits and transaction
  cleanup, together with native-wire, race and coverage checks.
- Include the previously untagged ESLint 10.14.0 and Lucide 1.66.0 maintenance updates,
  preserving verification budgets and unchanged dependency evidence gaps.

### Notes

- AIPermission remains local-only and single-user. execute_sql is broad and potentially
  destructive under the database login's grants, not a SQL sandbox. Prompt and Always
  are deliberate operator choices; scripts control transactions and partial commits or
  external effects may persist.
- Uncertain mutations require reconciliation, never blind replay with a new idempotency
  key. PostgreSQL client COPY streams remain unsupported. Driver allocation limits are
  not a universal heap ceiling, and local cancellation is not proof that all remote
  effects stopped.
- Back up the encrypted database before upgrading and publish the MCP package
  separately. Linux SQL Server 2022 fixtures do not certify every Windows server
  configuration; existing SQLCipher and development-only minimatch follow-ups remain
  documented.

## [0.2.75] - 2026-11-03

### Added

- Added an isolated SQL Server connector with direct TCP SQL authentication, verified
  TLS and private-CA support; no SSH or Windows-side gateway agent is required.
- SQL Server reuses the shared SQL console, schema browser, autocomplete, sessions and
  result exports. Five read-only actions use the existing permission, approval, history,
  audit and MCP pipeline.
- Added full-grammar, fail-closed T-SQL read validation and a disposable SQL Server 2022
  fixture covering TLS, cancellation, writable-canary policy regressions, exact scalar
  values and result limits.
- SQL Server checks supported result types before query execution, preserves
  timezone-free date/time semantics, and requires a submitted password when changing a
  profile username. Shared SQL completion preserves escaped identifiers and supports
  quoted Enter/Tab acceptance.

### Security

- Updated golang.org/x/net to 0.62.0 for GO-2026-6860 in Mail HTML parsing, with a
  bounded allocation regression for ignored-tag text coalescing.
- Updated the MCP SDK's transitive Hono Node adapter to 2.1.6 for GHSA-rmxm-3fg6-px4f;
  an encoded-path regression fails against the vulnerable dependency. The bridge remains
  stdio-only.
- The frontend runtime explicitly requires libexpat 2.10.0-r0 or later for
  CVE-2026-117610 and CVE-2026-118370; a fresh image scan found the older package in a
  cached layer.
- SQL Server execution uses checked platform-width integer conversions for ports and row
  limits, with invalid-range and 32-bit boundary regressions; malformed query plans fail
  before opening a connection.
- Patched Kafka's klauspost/compress dependency to 1.20.3 for GHSA-fpmh-frq8-7rj8. A
  regression reproduces the prior two-block zstd panic through the actual bounded
  decompressor and retains normal decoding and size-limit checks.
- The unprivileged frontend image requires curl and libcurl 8.23.0-r0 or later for
  CVE-2026-92392 while retaining the stable nginx 1.30.6 base.
- Updated development-only Vite to 6.4.5; a real loopback server regression checks
  filesystem denial with transform-query suffixes.

### Maintenance

- Refreshed the Go 1.27.3 builder image digest together with the native dependency
  inventory, frontend Lucide/jscpd patches, and immutable CodeQL 4.39.1 action pins.
- Aligned contributor, CI and frontend builder Node.js pins at 24.22.2, and updated MCP
  SDK 1.32.2, ClickHouse driver 2.50.0, React Router 8.5.1, Lucide 1.65.0, TypeScript
  ESLint 8.72.1 and fake-indexeddb 6.2.7 through maintainer-authored commits.
- SQL Server cancellation conformance observes an explicit fixture-only exclusive table
  lock and a blocked SELECT before cancellation, rather than assuming a no-op update
  holds the required lock.
- Reviewed dependency license identities retain unchanged Go evidence and acknowledged
  historical gaps. Existing quality and verification budgets remain enforced.

### Notes

- The SQL Server connector is read-only: stored procedures, write SQL, managed users and
  backup/restore are not included. Use least-privilege database credentials. No database
  migration or new MCP tool family is introduced.
- AIPermission remains local-only and single-user. Back up the encrypted database before
  upgrading; publish the MCP package separately. Conformance uses SQL Server 2022 on
  Linux, not a certification of every Windows server configuration.
- Development-only minimatch consumers retain a moderate amplification advisory pending
  compatible upstream updates. Production npm audits pass; existing SQLCipher
  native-update limitations remain documented.

## [0.2.74] - 2026-10-25

### Security

- Kubernetes resource descriptions mask inline environment values and embedded
  last-applied manifests; logs and arbitrary application fields still require operator
  care.
- Postgres managed roles use client-derived SCRAM-SHA-256 verifiers instead of plaintext
  passwords in role statements. Newly managed roles require SCRAM-capable clients.
- Setup and unlock classify known validation and recovery errors while withholding
  unexpected internal failure details.

### Fixed

- Best-effort manual console capture distinguishes real heredocs from shifts, quoted
  operators and here-strings; regression tests cover literal delimiters, compound
  statements, body omission and subsequent history resumption.
- ClickHouse metadata identifiers and remote filesystem paths retain exact identity
  through preparation and execution; malformed transfer path arrays are rejected.
- Typed REST responses enforce published inclusive integer bounds without losing int64
  precision.
- Credential editors can explicitly remove optional S3 session tokens and Redis
  passwords; leaving a secret blank still preserves its stored value.

### Maintenance

- Added atomic read-triggered Vault expiry audit tests, bounded diagnostics for all
  conformance fixtures, role-history scaling measurements, and corrected MCP replay and
  configurable migration-port guidance.
- Settings and storage documentation clarify that changing the active database password
  does not re-encrypt existing snapshots or remote backups.

### Notes

- AIPermission remains local-only, single-user and developer-focused. No new connector
  or database schema migration is introduced; back up the encrypted database before
  upgrading.
- Full role-history inspection remains a measured scalability limitation, not a
  bounded-scan implementation. Previously documented SQLCipher native limitations remain
  unchanged; this release does not update the cipher.
- The MCP package must be published separately after the GitHub release.

## [0.2.73] - 2026-10-24

### Security

- MCP requires patched Node.js release lines: 22.23.4+, 24.22.1+, or 26.12.1+;
  unsupported runtimes fail before gateway access. Contributor, CI and builder pins use
  Node.js 24.22.1.
- The unprivileged frontend runtime pins nginx 1.30.6 for CVE-2026-15176, CVE-2026-93479
  and CVE-2026-97205, and requires native Brotli 1.2.1-r0 for CVE-2026-111497.
- MCP uses patched Zod 4.6.7 with failure-first gateway validation and record schemas
  compatible with the SDK. The frontend's development-only Zod copy is aligned.
- Patched the SDK dependency tree's body-parser to 2.4.0, fast-uri to 3.1.9 and
  ip-address to 10.7.4. Isolated regressions cover decoder teardown, URI ambiguity and
  oversized IPv6 zone input without adding an HTTP server to the stdio bridge.

### Maintenance

- Reviewed frontend router/icon and MCP ESLint/TypeScript ESLint metadata updates retain
  the dependency license inventory and maintainer-authored history.
- Added encrypted storage boundary tests for URI-option-looking filenames and passwords,
  adversarial snapshot names, exact-password reopen and rekey isolation.

### Notes

- Upgrade the Node.js interpreter used by your MCP client before installing this
  package, then restart the client. An already running client does not adopt a newly
  installed interpreter automatically.
- SQLCipher remains 4.16.0: the selected wrapper has no published patched artifact. Two
  known native fixes are not reachable through current application APIs;
  application-boundary tests are not a native patch. The upstream update remains
  explicitly tracked in the native dependency documentation.
- AIPermission remains local-only, single-user and developer-focused. No connector,
  database schema migration or permission change is introduced. Back up the encrypted
  database before upgrading.
- The MCP package must be published separately after the GitHub release.

## [0.2.72] - 2026-10-20

### Security

- The frontend runtime requires libX11 1.8.14-r0 or later for CVE-2026-88806, retaining
  existing PCRE2/TIFF guards and the unprivileged runtime user.
- DOMPurify is pinned to 3.4.17; Monaco's production and development sanitizer
  replacement remains enforced.
- Go 1.27.3 includes the upstream crypto/x509 security mitigation for CVE-2026-111943.

### Fixed

- Deferred transfer recovery assertions use explicit synchronization so a successful
  asynchronous retry cannot produce a false shutdown-order failure.
- Architecture verification avoids repeated allocating inventory scans and reuses
  context-scoped detached snapshots without dropping platform, fixture or security
  checks.
- The editor optimizer regression reads the exact sanitizer version from the package
  manifest instead of rejecting a valid reviewed patch update.

### Maintenance

- Coordinated Go 1.27.3 and Node.js 24.22.0 across contributor setup, CI, Docker
  builders and native dependency metadata.
- Updated Kafka kmsg to 1.15.0, React to 19.3.1, dialog and icon dependencies,
  Playwright to 1.64.1, Vitest to 4.1.12 and Prettier to 3.9.10 with reviewed license
  metadata.
- Pinned Linux workflows to Ubuntu 24.04 and updated both CodeQL analyses to immutable
  4.39.0 action references.
- Documented live repository protection checks and the private vulnerability reporting
  channel; bot dependency proposals are replaced by maintainer-authored commits.

### Notes

- AIPermission remains local-only, single-user and developer-focused; connector
  isolation, token permissions, Always grants and finite resource limits are unchanged.
- Back up the encrypted database before upgrading. No database schema migration or new
  connector is introduced.
- The MCP package must be published separately after the GitHub release.

## [0.2.71] - 2026-10-15

### Security

- SMTP PLAIN authentication registers its reusable wire credential for mandatory
  masking, including reflected authentication errors and optional-redaction-off mode.
- Postgres bounds incoming protocol message bodies to 4 MiB during startup and query
  execution, independently of the returned-output budget.
- Maintenance console startup requires procfs in the current PID namespace; teardown
  continues cleaning validated descendants when unrelated process metadata is
  unavailable, sends final signals after slow validation and reports incomplete
  verification.
- Coordinated Go 1.26.9 compiler, CI and container pins with golang.org/x/net 0.61.0 and
  its required crypto, sys and text updates address newly reported standard-library and
  HTTP/2 advisories.
- The frontend runtime requires TIFF 4.7.2-r0 or later to address CVE-2026-4775 while
  retaining the patched PCRE2 minimum and unprivileged runtime user.

### Fixed

- Mail outbound actions retain uncertain and pending request ownership across drafts and
  remounts until exact reconciliation; canceled in-flight replies retain their source
  message and subsequent uncertain sends retain their own message identity.
- Definitive local mail dispatch failures are distinguished from uncertain remote
  outcomes without enabling automatic resend.
- S3 uploads accept explicitly empty text or Base64 content through the generic action
  schema while preserving single-content-field validation and overwrite preconditions.

### Maintenance

- Date conversion tests exercise UTC, Istanbul and Los Angeles without relying on the
  contributor's timezone.
- The documented Linux amd64 backend test image includes checksum-pinned kubectl without
  adding it to the production image.
- Contributor documentation distinguishes authorized action execution from scoped
  credential management capabilities.
- Updated MCP SDK to 1.32.1, smol-toml to 1.9.1, frontend dialog/icon dependencies,
  Playwright to 1.64.0, Vite to 6.4.4 and related lint/duplication tooling with reviewed
  license metadata.
- Updated immutable GitHub Actions pins for setup-node 7.1.0 and CodeQL 4.38.3.

### Notes

- AIPermission remains local-only, single-user and developer-focused; token permissions,
  Always grants and finite resource limits are unchanged.
- Back up the encrypted database before upgrading. No new database schema migration is
  introduced.
- The MCP package must be published separately after the GitHub release.

## [0.2.70] - 2026-10-08

### Security

- MCP config updates retain private recovery snapshots, detect conflicting writers and
  reject tracked recovery paths, including case variants; filesystem limitations remain
  explicit.
- MCP structural dispatch identifiers are canonicalized while exact response identity
  checks and opaque action inputs remain unchanged.
- Redis query changes and refresh retire stale confirmations and UI results without
  canceling an already dispatched mutation.

### Fixed

- Kafka preserves exact consumer group identities, including whitespace, and reports
  payload bytes only for returned records.
- Redis scan cursors, results and selections belong to their applied query; backup
  provider collections reject stale replies across refresh and workspace changes.
- RabbitMQ binary previews enforce decoded-byte limits and preserve valid Base64; text
  previews retain valid UTF-8 boundaries.
- Unknown SMTP submission outcomes use the canonical dispatch-stage and reconciliation
  metadata without automatic retry.

### Maintenance

- The npm placeholder ships the AGPL license with package-content verification.
- Packaged MCP stdio behavior is exercised on the minimum Node.js 20.0.0 runtime on
  Linux x64; maintained Node.js releases remain recommended.
- Credential documentation distinguishes mandatory registered-secret masking from
  best-effort handling of unrelated or transformed data.

### Notes

- AIPermission remains local-only, single-user and developer-focused; permissions,
  Always grants and finite resource limits are unchanged.
- Back up the encrypted database before upgrading. No new database schema migration is
  introduced.
- Config recovery is not a portable filesystem compare-and-swap guarantee; review
  retained snapshots before removing them. Windows filesystems without hard links reject
  first-time credential config creation with recovery guidance.
- The MCP package must be published separately after the GitHub release.

## [0.2.69] - 2026-10-08

### Security

- Postgres restore artifacts stay within gateway restricted mode; backup execution
  selects a client matching the server major version.
- MCP secret input detaches terminal echo before reading credentials, and frontend reads
  reject cross-workspace responses before applying data.
- SSH directory metadata is bounded before accumulation, preserving finite resource
  limits.

### Fixed

- Console transcript tail reconstruction follows actual UTF-8 byte boundaries.
- Postgres read-only validation distinguishes boolean grouping from function calls
  without broadening the allowed function policy.
- Postgres Console discovers tables through get_tables and lazily loads ordered columns
  through describe_table, including across new sessions and retained SQL drafts.
- Automatic retention cleanup records its audit atomically with the cleanup transaction.
- New database password length is measured in Unicode code points; existing passwords
  remain unchanged.
- MCP doctor recognizes the exact Windows npx launcher.

### Maintenance

- Kubernetes documentation clarifies that autonomous restart grants are optional and
  remain explicitly operator-controlled.
- Behavioral regressions cover credential input, workspace identity, transcript
  reconstruction, bounded metadata, SQL validation, retention and console metadata
  ownership.

### Notes

- AIPermission remains local-only, single-user and developer-focused; connector
  permission and approval policies are unchanged.
- Back up the encrypted database before upgrading. This release adds no database schema
  migration.
- The MCP package must be published separately after the GitHub release.

## [0.2.68] - 2026-10-07

### Added

- Settings displays per-token retained request bytes, records, result reservations,
  running requests and pending approvals, with storage warnings at 80% and 90% and
  explicit exhaustion guidance.
- An authenticated local-only capacity report exposes configured limits and history
  retention without returning token values, credentials, commands or request payloads.
- The operator-owned AIPERMISSION_CONNECTOR_REQUEST_STORAGE_MIB setting accepts integer
  budgets from 256 to 4096 MiB; the default remains 256 MiB and invalid configuration
  prevents startup.

### Fixed

- Persisted request storage exhaustion reports a stable limit reason and safe
  token-scoped usage instead of suggesting that waiting 60 seconds always restores
  capacity; concurrency exhaustion retains retry guidance.
- Capacity polling has a bounded deadline, ignores stale completions, clears cached
  token identities after UI session invalidation and explicitly marks failed refreshes
  as stale.

### Changed

- Schema migration 43 installs a compact numeric request-usage projection maintained
  atomically by canonical writes, rollback and retention, avoiding repeated aggregation
  of retained request payloads without duplicating secret content.
- Storage accounting preserves UTF-8 byte sizes, active result reservations, atomic
  admission, idempotent replay and existing row and concurrency limits.

### Notes

- Back up the encrypted database before upgrading. Migration runs on unlock; rolling
  back to an older binary requires restoring the pre-upgrade database rather than
  opening schema 43 with that binary.
- Larger finite budgets can still fill. Review retention and disk capacity; this release
  does not silently erase recent history, increase limits automatically or change
  connector permissions.
- AIPermission remains local-only, single-user and developer-focused. The MCP package
  must be published separately after the GitHub release.

## [0.2.67] - 2026-10-06

### Security

- Mandatory credential masking checks canonical numeric and boolean result leaves
  through the shared boundary before delivery and durable history, without changing
  unrelated scalar types.
- Backup service JSON decoder errors use fixed diagnostics, while transport and
  download-reader errors with known credential forms are withheld before exposure or
  upload-journal persistence; malformed upload success metadata retains its original
  outcome_unknown identity.
- MCP's transitive proxy-addr dependency is locked to 2.0.8 for GHSA-jqcg-44mw-7w3h,
  with SDK-resolved IPv4-mapped IPv6 trust regression coverage and reviewed dependency
  metadata.
- Frontend development source-map-js is locked to 1.2.2 for GHSA-68fv-2mgg-jv7q, with
  Vite/PostCSS-resolved malformed and cumulative nested offset regressions; production
  dependency audit remains clean.

### Fixed

- Shared target HTTP errors, console restart admission, startup failure handling and
  credential dispatch preparation preserve connector-owned behavior without duplicate
  gateway policy.
- Initial SSH trust survives retry, maintenance console attachments remain bounded, and
  retained maintenance snapshots preserve UTF-8 across buffer trimming and WebSocket
  reconnects.
- SMTP STARTTLS completes its verified handshake before authentication capability
  discovery, preserving certificate and post-TLS greeting failure classification.
- Database import progress owns its watchdog lifecycle; existing databases remain
  openable while new password selections reject SQLCipher raw-key syntax that bypasses
  passphrase derivation.
- New token projects require explicit opt-in, internal console launch inputs retain
  exact provenance, and Kubernetes execution uses the connector's validated CLI path
  contract.

### Maintenance

- Credential compensation, backup rollback and bounded cleanup regressions strengthen
  assurance without lowering coverage floors or increasing source budgets.
- SQL result display, clipboard and Blob exports preserve exact numeric strings;
  combined Mail admission rejects malformed policy before persistence, and S3 HTTP
  regressions retain replacement-character and surrogate-pair object identities without
  dispatching malformed JSON.
- Schema definitions, console input observation, SSH transfer metadata, credential
  preparation, backup journals and token action capacity have cohesive owners with
  unchanged parent budgets and stricter local child guards.
- Native authority, approval, audit and delivery regressions raise explicit coverage
  floors for runtime, gateway, transport and action owners; shared template persistence
  and typed action and HTTP responses reduce duplicated implementation without widening
  connector capabilities.
- Canonical disposable-service qualification now includes owned OpenSSH, IMAP/SMTP,
  Kafka, Kubernetes API and an isolated Docker daemon alongside PostgreSQL, ClickHouse,
  Valkey, RabbitMQ and S3.
- Compose loopback binding, strict preview ports, method-scoped browser isolation,
  workflow Go pins, build-context exclusions and exact local verification recipes are
  checked by structured contracts.
- Contributor navigation, setup-lock diagnostics, status and retention examples,
  screenshot references, security documentation and the offline dependency-license
  inventory remain aligned.
- Maintainer-owned Lucide React 1.50.0 update keeps exact package integrity and license
  metadata aligned without merging bot-authored commits.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- Real-service qualification is bounded Linux AMD64 evidence, not complete platform
  certification. The Kubernetes API-only fixture does not claim actual pod logs, exec,
  readiness or workload rolling restart; Docker qualification cannot access the host
  daemon or network.
- Native Windows/macOS runtime checks and signed release images require their separate
  CI runners; package pins and local receipts do not imply bit-for-bit reproducibility
  or an independent security audit.
- The MCP package must be published separately after the GitHub release.

## [0.2.66] - 2026-10-05

### Fixed

- Permission saves preserve edits made after submission; Console project visibility
  separates reads from owned writes and reconciles authoritative visibility and
  revisions after a same-scope parent refresh.
- Connector and Vault approval decisions retain their own completion, reconciliation and
  session refresh; connector deletion remains owned through the resulting resource
  refresh.
- Message acknowledgement requires the exact successfully rendered unread window,
  retaining token filters and leaving hidden or unloaded messages untouched; invalid
  selections fail before mutation and replays report no newly read messages.
- S3 object and version listings request URL encoding and decode resource identities
  exactly once without decoding opaque pagination tokens; incomplete replies with
  missing or repeated progress are rejected.
- Live console and maintenance output preserve split UTF-8 characters with bounded
  per-stream state, byte-level redaction and explicit EOF finalization.
- RabbitMQ search applies the existing server-side filter beyond the initially loaded
  queue window, labels partial results and rejects stale query or virtual-host
  completions.

### Security

- MCP setup detects external edits before replacing client configuration and Git
  protection files, preserving formatting, permissions and useful conflict feedback.
- MCP setup, doctor and runtime share rejection of empty query or fragment markers in
  local gateway origins; valid local request paths remain exact.

### Maintenance

- On-demand Vault approval and canonical changelog presentation reduce the eager
  frontend bundle without raising its budget; emitted-module ownership and browser
  regressions preserve complete release history.
- Frontend Docker build inputs exclude local secrets and test artifacts while retaining
  the required production graph guards; typed message contracts and generated API
  documentation remain aligned.
- Regression tests exercise request ownership, delayed parent refresh, exact
  acknowledgement windows, UTF-8 and secret boundaries, S3 protocol identities and a
  disposable RabbitMQ search beyond 250 queues.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- External configuration edit detection is optimistic, not atomic compare-and-swap
  against noncooperating writers; RabbitMQ listings remain bounded and expose partial
  results.
- The MCP package must be published separately after the GitHub release.

## [0.2.65] - 2026-10-05

### Security

- Shared bounded JSON admission rejects malformed UTF-8 and unpaired surrogates before
  resource lookup or dispatch; valid replacement characters, surrogate pairs and exact
  upload path identities remain supported.
- PostgreSQL readonly policy rejects Unicode-qualified typed literals at prepare and
  execution, while Mail configuration rejects malformed policy lists rather than
  interpreting them as unrestricted access.
- Locked or unauthorized browser views are invalidated across same-origin tabs and
  reconciled with bounded gateway status reads; frontend notices do not grant
  authentication or weaken session and CSRF checks.
- Monaco's declared and embedded sanitizers use pinned DOMPurify 3.4.16 without
  downgrading the editor; actual development optimizer tests and a fail-closed
  production graph guard prevent the embedded copy from shipping.
- Backend container builds require PCRE2 10.42-1+deb12u2 or newer; the patched native
  package and both final release images remain subject to the vulnerability gate.

### Fixed

- Canonical action results and persisted replays preserve unsafe integers and inexact
  decimal tokens as exact strings across JSON and JavaScript boundaries, with output
  limits and redaction reapplied after projection.
- Command dispatch evidence distinguishes undispatched cancellation from uncertain
  remote execution during lock, shutdown and restart recovery; known terminal results
  remain authoritative and unknown outcomes do not gain invented exit codes.
- PostgreSQL rollback and close use bounded independent cleanup contexts after
  cancellation or network failure without replacing the original query outcome.
- Remote backup restore performs download and verification outside the exclusive
  lifecycle writer, then rechecks workspace, browser, provider and artifact identity
  before publication; stalled headers and bodies have bounded progress deadlines.
- Console persistence bounds pending and in-flight data, retries autonomously after
  transient storage failures and retains failed finalizations for explicit durable
  retry; output ordering and cancellation remain owned.
- Console readiness retains the recorded, redacted startup failure when runtime shutdown
  wins the wait, instead of masking a connection error with a generic closed-session
  message.
- Database move producers and recovery share the same path and artifact limits, support
  arbitrary configured filename suffixes and match owned artifacts literally rather than
  interpreting filename characters as globs.

### Maintenance

- Regression tests cover encrypted schema upgrades and replay, real PostgreSQL domain
  side effects, silent-peer cleanup, restore authorization drift, persistence pressure
  and actual two-tab browser lock transitions.
- Measured coverage floors for new cleanup, finality and download watchdog owners are
  explicit; frontend ownership migrations preserve accepted coverage without weakening
  source, isolation or duplication budgets.
- Maintainer-owned dependency updates include compression 1.20.1, Lucide React 1.49.0,
  Node.js types 24.19.1, globals 17.13.0 and jscpd 5.4.0; exact license metadata remains
  aligned with the lockfiles.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- Pending transcript memory is not crash-durable, browser invalidation cannot erase
  copied data, and numeric projection cannot recover precision already lost inside an
  upstream driver.
- The MCP package must be published separately after the GitHub release.

## [0.2.64] - 2026-10-02

### Fixed

- Connector confirmations, credential editors, Kubernetes namespace caches, S3
  pagination and SSH key-file imports preserve the request and view that own each
  asynchronous completion.
- Mail mutation completion cannot reload a newer mailbox view, cancel a newer outbound
  submission, or let delayed browser snapshots resurrect an acknowledged removal; send
  and reply outcomes retain their own presentation.
- Vault permission saves preserve newer drafts and server revisions, History detail
  completion preserves current labels, and expired tokens cannot remain eligible through
  old grants.
- Manual SQL queries claim admission before repeated keyboard dispatch; bulk output
  displays stdout, stderr and uncertain outcome diagnostics together.
- Postgres and ClickHouse SQL controls remain contained at narrow and wide browser
  sizes, and VS Code doctor accepts JSONC using the shared safe setup parser.

### Security

- SQL spreadsheet exports escape formula-like string cells and delimiter characters;
  canonical JSON remains the lossless output option.
- Mock browser tests block unexpected API HTTP and WebSocket traffic, while executable
  import guards follow actual Vite query, worker and loader behavior.

### Maintenance

- Every measured backend owner requires an explicit coverage floor; existing floors
  remain intact, with early warnings below unchanged source and test budget limits.
- MCP setup separates configuration, Git protection and TOML responsibilities, loads its
  UI only on navigation, and documented examples execute through the packaged MCP
  server.
- Workflow fixtures bind to explicit repository roots, changed-owner discovery preserves
  exact Git paths, and shared fixture setup reduces test duplication without weakening
  assertions.
- The common build entry point compiles native backend packages; contributor guidance
  maps lifecycle owners and the pinned native runner.
- Offline dependency-license metadata is checked against exact source identities, with
  historical evidence gaps recorded explicitly rather than inferred.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- Measured coverage floors and license metadata do not assert complete security coverage
  or legal compliance; platform and provenance limitations remain explicit.
- The MCP package must be published separately after the GitHub release.

## [0.2.63] - 2026-10-02

### Fixed

- Managed SSH key and PostgreSQL role cleanup records durable intent before remote
  changes and requires exact historical evidence to reconcile uncertain outcomes without
  blind replay.
- PostgreSQL role cleanup uses catalog fences, exact grant identities and
  observation-only reconciliation after lost COMMIT replies; confirmed historical
  cleanup can retire a local credential without its original admin secret.
- SSH cleanup inspection and external attestation remain available after the last
  profile is removed, while remote deletion retains its saved-profile preflight.
- PostgreSQL bytea query values use bounded hexadecimal output, and schema/table/column
  identities survive metadata and managed-grant dispatch unchanged.
- Redis and RabbitMQ reject lossy Unicode resource identities; RabbitMQ binding
  discovery handles bounded array responses without repeated fetching or claiming an
  incomplete scan is complete.
- Console output preserves transcript order and recipient snapshots, bounds websocket
  writes, and drains admitted manual work before finalizing late history.
- Credential publication and resource transactions distinguish acknowledged rollback
  from uncertain commits and retire unsafe physical connections before readback.
- Transfers enforce cumulative byte budgets and reconcile shutdown summaries; batch
  pages load their children in one bounded query.
- Imports initialize token project scopes atomically, backup uploads distinguish
  artifact limits from multipart envelopes, and storage move rollback markers are
  synchronized before restoration.
- Browser mutations verify pinned workspace ownership before accepting successful,
  failed or uncertain gateway replies.

### Changed

- Connector-owned PostgreSQL role history exposes exact operation, cluster, admin and
  generation evidence with explicit operator decisions and mandatory fresh readback
  after uncertain acknowledgements.
- Read-only cleanup evidence, protected runtime capabilities and authenticated local
  operator decisions have separate authority contracts; connector-specific operations
  remain inside their connector owners.
- Redis collection previews, Kubernetes namespace probes, host ping completion and S3
  lifecycle-policy errors preserve their bounded protocol and cancellation semantics.

### Maintenance

- Regression fixtures cover encrypted restart recovery, wire-level COMMIT reply loss,
  concurrent ownership changes, exact resource selection, transaction finality and
  bounded transport output.
- Capability and credential cleanup owners retain 100 percent measured coverage;
  PostgreSQL lifecycle owners enforce explicit coverage floors without budget or
  isolation exceptions.
- Native service conformance, recovery and fuzz inventories require the new cases, and
  contributor/security documentation describes the canonical evidence and retry
  boundaries.
- Review MCP SDK 1.31.0 issuer binding and frontend Node types, TypeScript parser and
  jscpd updates in maintainer-authored commits; preserve local-only tooling and existing
  duplication limits.
- Separate deep PostgreSQL role-history cursor regressions from repeated full-page
  rendering while preserving wire-valid pagination, UI navigation assertions and
  unchanged coverage thresholds.
- Isolate workspace snapshot lock tests from encrypted runtime startup latency, with
  deterministic snapshot and staging lock probes and unchanged timeout limits.
- Exercise real TCP backpressure with a larger bounded payload without coupling socket
  deadline checks to thousands of display-filter calls; retain client eviction, healthy
  output, pong traffic and command completion assertions.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- External absence attestations are explicit operator assertions, not automatic proof of
  remote state; unknown outcomes require reconciliation.
- The MCP package must be published separately after the GitHub release.

## [0.2.62] - 2026-10-02

### Fixed

- Browser mutation identities survive running approvals, uncertain replies, overlapping
  submissions, remounts and cross-tab polling until a verified terminal result or
  explicit reconciliation.
- Bulk command polling validates every request and session identity without
  redispatching writes or treating observation failures as execution failures.
- SSH and Docker retain dispatched uncertainty and reconciliation handles; canceled
  console admission rejects work before dispatch.
- MCP preserves Vault project references and validates withheld connector responses
  without losing recorded request identity.
- Encrypted database imports use renewable inactivity deadlines and stage uploads
  outside exclusive lifecycle ownership, then revalidate authorization before
  publication.
- PostgreSQL read-only validation rejects unsupported multipart function qualification,
  and Kafka bounded reads reject invalidated offsets instead of silently rewinding.
- SQL editor suggestions, keyboard selection and browser workers remain functional with
  the reviewed Monaco update; RabbitMQ routing choices close without deferred lifecycle
  updates.

### Security

- Mandatory credential masking remains active independently of optional pattern rules,
  preserves redaction markers and keeps structured JSON projections valid.
- Vault public metadata and console lifecycle errors are redacted without changing
  sealed inputs, authorization identity or request reconciliation.
- Implicit HEAD downloads enforce workspace binding and cannot dispatch export or
  console attachment.
- Reviewed dependency updates include patched MCP URI parsing and address validation
  dependencies.
- The frontend container requires PCRE2 10.49-r0 or newer while retaining its
  digest-pinned base and unprivileged runtime.

### Maintenance

- Deferred major dependency reporting updates one actionable report without empty issue
  churn.
- API integration fixtures share the runtime-owned database connection pool, preventing
  competing test writers during retention and Vault authorization checks.
- Regression tests cover cancellation, withheld output, lost replies, storage failures,
  import concurrency and mutation ownership; critical execution and Vault coverage
  floors increase without weaker gates.
- Contributor, operator, REST and security guidance describe the updated retry and
  import contracts.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- Unknown remote outcomes require reconciliation; an idempotency key does not guarantee
  remote exactly-once execution.
- The MCP package must be published separately after the GitHub release.

## [0.2.61] - 2026-09-27

### Changed

- Every production module and colocated test in frontend/src uses strict TypeScript;
  source discovery rejects JavaScript migration regressions.
- Connector-owned credential, editor, console presentation and runtime recovery models
  preserve their native types through shared captured providers.
- Shared SQL, resource browser, transfer, backup and session workflows retain runtime
  response validation and stale-operation guards.

### Fixed

- Audit payload previews preserve zero-valued fields.

### Maintenance

- Typed behavioral tests, import boundaries, test discovery and measured per-owner
  coverage protect the completed migration.

### Notes

- JavaScript build and browser-test tooling outside frontend/src remains supported.
- Runtime authorization and database formats are unchanged.
- AIPermission remains local-only, single-user, and developer-focused.
- The MCP package must be published separately after the GitHub release.

## [0.2.60] - 2026-09-27

### Changed

- Console permission, target selection, session coordination and live socket workflows
  use strict TypeScript contracts.
- Token and Vault permission dialogs, connector and credential editors, file-transfer
  queues and backup workflows use typed state and validated responses.
- Connector profile forms share lifecycle defaults while preserving connector-owned
  configuration and UI behavior.

### Maintenance

- Async ownership, stale completion, project scope validation and typed workflow
  coverage have regression tests and enforced checks.

### Notes

- This release continues the frontend TypeScript migration; the remaining source modules
  migrate in the next release.
- Runtime authorization and database formats are unchanged.
- AIPermission remains local-only, single-user, and developer-focused.
- The MCP package must be published separately after the GitHub release.

## [0.2.59] - 2026-09-27

### Added

- Generated frontend TypeScript contracts derive security-sensitive API models from the
  canonical OpenAPI schema.
- Strict type checks cover permission, approval, Vault, connector action, token and
  project scope contracts.

### Changed

- Permission and Vault draft helpers use shared typed contracts while preserving the
  existing user workflows and runtime validation.

### Maintenance

- Generated-contract drift checks and compile-time regression tests protect the first
  phase of the frontend TypeScript migration.

### Notes

- This release introduces the TypeScript foundations; the remaining frontend workflows
  and source modules migrate in subsequent releases.
- AIPermission remains local-only, single-user, and developer-focused.
- The MCP package must be published separately after the GitHub release.

## [0.2.58] - 2026-09-25

### Fixed

- SSH key removal preserves unrelated authorized keys on interrupted writes, and
  management requests reject oversized or trailing JSON.
- File-transfer cleanup leaves active uploads alone and reports download close failures
  instead of claiming success.
- Vault and project mutations recover committed session invalidation after failure or
  restart; in-flight credential, connector, and Vault edits preserve newer drafts.
- RabbitMQ lists and Redis previews are bounded before materialization, while Kubernetes
  connection tests work with namespace-scoped permissions.
- MCP setup preserves VS Code JSONC comments, and gateway responses enforce a size limit
  without hiding uncertain post-dispatch outcomes.

### Changed

- Vault session item selection searches and pages beyond the first 100 items; connector
  principal validation and action response projection use shared contracts.

### Security

- Security-sensitive policy and request scans fail closed when SQL row iteration fails.

### Maintenance

- Deterministic regression tests cover interrupted writes, stale completion, pagination,
  bounded responses, and recovery.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- The MCP package must be published separately after the GitHub release.

## [0.2.57] - 2026-09-23

### Fixed

- Database cleanup preserves persistent workspaces, and interrupted database deletion
  recovers its artifacts together.
- Interactive console input no longer holds the session lock during writes, while
  transcript capture preserves output order.
- S3 browser actions, pending message drafts, and approval detail dialogs remain bound
  to the selected item and retain useful errors.
- MCP setup reads piped tokens before asynchronous preflight, and empty backend bind
  hosts are rejected.

### Security

- Kubernetes rejects flag-like or invalid resource names and optional scopes before any
  transport call.
- Unlock backoff survives system errors; terminal Vault activity is retained only for
  its configured period while replay protection remains intact.
- Audit redaction keeps structured JSON valid after sensitive fields are removed.

### Maintenance

- Focused regression tests and three independent strict review passes cover the
  corrected behavior.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- The MCP package must be published separately after the GitHub release.

## [0.2.56] - 2026-09-22

### Changed

- Workspace, project, credential, approval, token, and live-session mutations now use
  stricter ownership and lifecycle boundaries so stale or concurrent operations cannot
  act on newer state.
- Connector execution applies consistent admission, timeout, output, identity, and
  resource limits across SSH, Postgres, ClickHouse, Redis / Valkey, S3, Docker,
  Kubernetes, Kafka, and Mail workflows.
- Frontend request owners retire superseded dialogs, saves, transfers, approvals, and
  detail loads instead of allowing late responses to replace current user intent.

### Fixed

- Interactive consoles preserve ordered input, transcript positions, workspace binding,
  shutdown behavior, and connector-specific runtime identity through reconnects and
  replacements.
- File transfers, backups, catalog publication, host-key replacement, and S3 multipart
  operations preserve durable identities and reject unsafe paths, stale claims, and
  ambiguous overwrites.
- Database and messaging connectors preserve exact names and bytes, fail closed on
  parser or result-limit gaps, and report workload or restore state consistently.
- SSH directory listings and environment bootstrap reads are bounded, while network
  fallback and portable remote wrapper handling remain compatible across supported
  hosts.

### Security

- Approval delivery, reusable token storage, Vault output, project scope revisions,
  settings writes, and gateway response decoding are bound to the authorization context
  that created them.
- Sensitive connector operations use fail-closed parsing and bounded persistence,
  download, metadata, and action-result projections.

### Maintenance

- Release verification now mirrors macOS, Windows, vulnerability, recovery, fuzz,
  coverage, architecture, and connector-contract gates with pinned workflow actions.
- Kafka protocol support, frontend and MCP tooling, UI dependencies, and the Node.js
  container image include reviewed maintainer-authored updates.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- The MCP package must be published separately after the GitHub release.

## [0.2.55] - 2026-09-19

### Changed

- Connector actions share one post-dispatch completion path that preserves request
  identity and records late session-capture failures consistently.
- Approved action execution and MCP polling use aligned deadlines; Docker rejects
  requested timeouts beyond its command transport budget.

### Fixed

- MCP returns empty action fields as arrays, preserves TOML sections after quoted
  markers, reports failed action calls as tool errors, and validates recorded request
  lifecycles against the generated contract.
- Dismissed Vault approvals can reopen while still pending, and completed upload batches
  no longer relaunch.
- SQLite database paths are encoded as file URIs, and read-only SQL accepts comments
  after the final statement terminator.

### Security

- Gateway secret-file reads and browser-buffered downloads have explicit size bounds.

### Maintenance

- Vault approval notices are isolated, action workflow coverage is ratcheted, and backup
  and connector action examples are aligned with current behavior.
- Go network and crypto modules, MCP and repository YAML parsers, and frontend UI
  dependencies include reviewed maintenance updates.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- The MCP package must be published separately after the GitHub release.

## [0.2.54] - 2026-09-17

### Changed

- MCP tools declare behavior annotations, propagate caller cancellation, and validate
  successful gateway envelopes before projecting connector or Vault results.
- Native Linux Docker installs expose host.docker.internal to connector transports
  through the shared network owner while the gateway remains bound to loopback.
- Contributor and CI Node.js versions are exact, workflow runs are bounded and
  deduplicated, and repository verification dependencies are covered by maintenance
  automation.

### Fixed

- Connector approvals preserve the protected execution payload while display redaction
  remains fail-closed, including collisions between distinct sensitive keys.
- Postgres and shared SQL handling preserve literal CLI database names and accept
  consistent keyword whitespace without weakening read-only policy checks.
- Frontend polling retains last-known-good data through transient failures, bounds
  background reads, tolerates blocked preference storage, and cleans up History label
  timers safely.
- Frontend action recovery, composite-field semantics, prerelease comparisons, and
  compact regression coverage now follow one consistent contract.
- S3 object deletion binds confirmed objects to their observed ETag when available so a
  stale confirmation cannot remove a changed object.

### Security

- Connector management adapters return bounded non-secret projections instead of
  transport internals, and MCP successful responses fail closed when their contract is
  malformed.
- Short credential redaction behavior and class-specific secret boundaries are
  documented and locked by regression tests.

### Maintenance

- The frontend test stack moves past its reviewed advisory while preserving
  changed-owner coverage, architecture, duplication, and initial-bundle ratchets.
- The SQLCipher 4.19.0 upstream release review is recorded while the pinned runtime
  remains unchanged until a coordinated native dependency upgrade.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- The MCP package must be published separately after the GitHub release.

## [0.2.53] - 2026-09-16

### Changed

- Frontend connector action status, retry classification, and required-field contracts
  are generated from the backend REST contract and untrusted responses are validated at
  the caller boundary.
- Local release checks and CI now share one ratcheted verification policy, command
  context, tooling ownership model, and frontend release gate inventory.

### Fixed

- Retention setting mutations are serialized so stale completions cannot replace newer
  UI state.
- The MCP bridge preserves request identity, Retry-After metadata, timeout
  classification, bounded configuration values, and source-archive test coverage.
- MCP setup commands preserve explicitly configured local gateway origins instead of
  silently returning to the default origin.
- Postgres read-only policy parsing accepts declaration column lists, derived-table
  aliases, and EXPLAIN options while continuing to reject explicit casts and prohibited
  function calls.
- Recovered file transfers detach unsafe foreign temporary-path references without
  deleting files outside the active workspace.

### Security

- Generated verification recipe digests use a narrow semantic Gitleaks allowlist while
  default secret-detection rules and complete-history scanning remain active.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- The MCP package must be published separately after the GitHub release.

## [0.2.52] - 2026-09-16

### Fixed

- Vault records preserve JSON integer precision while decrypting structured metadata
  instead of silently rounding large numeric values.
- Connector action audit records retain the project snapshot captured at request time
  even when the target later moves to another project.

### Security

- Permission audit snapshots are bounded before persistence so oversized action catalogs
  cannot produce unbounded audit records.
- Encrypted database artifacts and related sidecar files are created and reopened with
  owner-only file permissions.

### Maintenance

- Audit documentation now describes bounded permission snapshots and immutable project
  attribution.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- The MCP package must be published separately after the GitHub release.

## [0.2.51] - 2026-09-15

### Changed

- Security-sensitive connector, token, approval, Vault, and API response models now have
  typed frontend boundaries with runtime response validation.
- Settings loads its maintenance terminal only when opened, with a ratcheted startup
  JavaScript budget.

### Fixed

- Retention settings cannot be saved before a successful load, and a failed database
  lock no longer appears successful or clears the open database.
- Deferred SQL editor loading preserves the latest controlled text and disabled state,
  while Project mutations cannot close or clear a newer draft.
- Destructive S3 confirmations remain open and focused through pending approval or
  failure, with result feedback inside the dialog.
- History label suggestions are keyboard-operable, and connector, Vault, Project, and
  permission controls remain usable at supported mobile widths.

### Security

- Typed frontend models complement, rather than replace, runtime validation and the
  gateway's authoritative permission checks.
- Stale UI completions cannot overwrite a newer editor draft or disguise a failed
  destructive operation as success.

### Maintenance

- CI ratchets TypeScript security-model migration, shared-owner duplicate-code limits,
  startup chunk size, critical coverage floors, and mobile accessibility checks.
- Connector transfer validation and store scanning share bounded contracts, with
  regression fixtures for real frontend imports and runtime authority.

### Notes

- AIPermission remains local-only, single-user, and developer-focused.
- The MCP package must be published separately after the GitHub release.

## [0.2.50] - 2026-09-15

### Changed

- Connector action calls now apply per-token rate, concurrency, request-body, and
  persisted-output limits with bounded retry feedback.
- JSON API helpers require valid JSON success responses by default and model legitimate
  no-content or non-JSON endpoints explicitly.

### Fixed

- MCP connector references are resolved inside the active project before persistence and
  execution; invisible and nonexistent targets have equivalent public results.
- Interrupted plaintext transfers retain cleanup state across restart, and SFTP
  subsystem setup now stops promptly on cancellation.
- MCP setup preserves unrelated TOML array tables, and connector output and upload names
  truncate on UTF-8 boundaries.

### Security

- Vault request metadata, reasons, usage notes, history, audit, and MCP projections
  apply the active redaction policy without exposing execution secrets.
- MCP gateway origins containing URL credentials are rejected before use without
  reflecting the supplied username or password.
- Valid-token floods fail with bounded responses instead of unbounded memory or
  encrypted-storage growth.

### Maintenance

- Regression suites cover visibility equivalence, quota exhaustion, transfer scavenging,
  redaction, cancellation, UTF-8 boundaries, malformed JSON, and TOML round trips.
- Gateway and database test fixtures now separate open guards, migration setup, and
  shared MCP token initialization.

### Notes

- Resource-limit rejections return HTTP 429 with Retry-After; callers should respect the
  retry interval rather than immediately resending.
- The MCP package must be published separately after the GitHub release.

## [0.2.49] - 2026-09-15

### Changed

- Database catalog creation, import, rename, and reopen now share canonical identifier
  rules; older reserved or overlong encrypted filenames remain accessible through stable
  recovery references.
- Connector-profile restore attempts now hold a target/profile mutation gate and an
  artifact-bound idempotency claim before dispatch.

### Fixed

- Failed Project Vault actions roll back item and relation changes while retaining a
  separate terminal request and audit record.
- SFTP overwrite no longer deletes the destination before a replacement is durable;
  uncertain commits retain bounded local reconciliation evidence.
- Postgres restore and gateway recovery preserve uncertain remote outcomes and required
  terminal audit state instead of reporting false success or silently redispatching.

### Security

- Catalog recovery rejects symlinked or unrelated artifacts, and remote transfer
  failures fail closed when the final destination state cannot be proven.

### Maintenance

- Regression tests cover transactional Vault failures, catalog recovery, SFTP disconnect
  and cancellation, and restore idempotency and audit persistence.

### Notes

- A Postgres restore reported as outcome_unknown requires target inspection before
  retry; an idempotency claim prevents duplicate dispatch but does not prove arbitrary
  SQL ran in one transaction.

## [0.2.48] - 2026-09-14

### Changed

- Backend application behavior now lives behind explicit workspace, connector, action,
  Vault, backup, transfer, access-control, and observability owners, leaving the API
  package as a bounded composition and HTTP transport layer.
- Workspace startup, mutation, shutdown, and failed-open cleanup now use typed lifecycle
  capabilities with one authoritative runtime identity and deterministic teardown
  ordering.
- Connector management and execution now use immutable catalogs, typed route authority,
  and owner-provided runtime ports without mutable service locators or
  connector-specific shared-code branches.

### Fixed

- Console, command, transfer, backup, audit, and workspace shutdown paths now preserve
  remote outcome ownership, drain bounded work, and retain cleanup capabilities until
  finalization completes.
- Bulk dispatch retries, generated Vault items, remote backup uploads, and approval
  completion now reconcile idempotently instead of duplicating work or reporting an
  unsafe completed state.
- SSH handshakes now honor cancellation, locked workspaces revoke active UI sessions,
  compact continuation prompts stay clean, and history and audit rows again open from
  the full row surface.

### Security

- Connector route namespaces, read and mutation authority, capability registration, and
  approval outcome contracts now fail closed on collisions, stale state, unclassified
  results, and uncertain remote completion.
- Release verification now proves workflow provenance, trusted history depth, effective
  required-job commands, bounded fuzz execution, complete coverage profiles, and exact
  source-commit status before publication.
- MCP cleanup remains cancellation-safe, Windows private-file ACL behavior is exercised
  natively, and the frontend runtime includes the patched operating-system package
  baseline.
- Host reachability probes now enforce a constant attempt bound at the execution
  boundary, while UI authorization remains isolated in an HttpOnly cookie from
  explicitly client-readable CSRF and retry-scope identifiers.

### Maintenance

- Exception-free architecture and maintenance budgets now guard owner boundaries,
  package fan-out, mutable registries, test classification, platform suites, recovery
  checks, and changed behavior coverage.
- CodeQL, ESLint, pgx, React, Playwright, Lucide, and frontend duplication tooling use
  their reviewed maintainer-authored updates.
- Architecture, testing, connector, REST, MCP, and verification documentation now
  describes the enforced ownership and release contracts.
- Accessibility browser validation now recognizes connector selection state consistently
  across pull-request and main-branch workflows.

### Notes

- Upgrade the separate AIPermission Backup service to v0.3.0 before upgrading the
  gateway to v0.2.48; older backup service protocols are incompatible with this release.

## [0.2.47] - 2026-09-09

### Changed

- Permission retries and database lifecycle mutations now rebuild from current
  authoritative state instead of stale frontend snapshots.
- File transfer history, audit projections, batch finalization, and terminal cleanup now
  commit through durable lifecycle boundaries.
- RabbitMQ publish ownership and request retirement now remain consistent across
  concurrent completion and vhost changes.

### Fixed

- Transfer replays, cancellation, portable filenames, and supported filename identities
  remain correct across cleanup and restart paths.
- Postgres read-only SQL validation now resolves dialect-sensitive statements and blocks
  ambiguous or mutating forms.
- Malformed permission expiry values fail closed, and unlock lifecycle ownership remains
  stable during concurrent transitions.

### Security

- Local API preflight and migration browser access now enforce the local-only boundary
  before processing requests.
- Windows MCP private-file validation now verifies exact ACL identities and permissions.
- Security documentation now states the redaction guarantees and their limits
  explicitly.

### Maintenance

- Frontend behavior coverage now ratchets the permission, lifecycle, and strict expiry
  paths changed in this release.
- CI history checks now fail closed when the Git history required for validation cannot
  be read.

## [0.2.46] - 2026-09-08

### Maintenance

- Frontend icons, routing, interaction tests, and lint globals now use their reviewed
  maintenance releases.
- The MCP lint environment and backend compression runtime now use their reviewed
  maintenance releases.
- The Go container baseline remains on the coordinated Go 1.26.6 toolchain until its
  compiler, CI, tooling, and image update can be validated together.

## [0.2.45] - 2026-09-08

### Release status

- Version 0.2.45 was not tagged, published, or distributed; this preparation record
  became public with version 0.2.46.

### Added

- The application shell now provides an accessible mobile navigation path while
  preserving the dense desktop operator workspace.

### Changed

- Console, connector, transfer, token, Vault, unlock, history, security, backup, and
  settings interfaces are split into behavior-owned coordinators and presentation
  components with shared layout, focus, empty-state, and action-menu primitives.
- Connector templates now own their browser and session workflows behind explicit
  transport and capability contracts instead of page-level connector assumptions.
- Backend search parsing, rate limiting, transfer storage, and transport delegation now
  live behind smaller behavior-owned boundaries.

### Fixed

- Superseded, dismissed, or cross-target browser requests can no longer overwrite newer
  console, connector, transfer, Vault, restore, permission, or activity state.
- Connector action feedback is serialized so overlapping completions preserve the newest
  visible result.
- Transfer starts are idempotent across retries and concurrent requests while preserving
  one stable start identity.
- Console session lifecycle, messages, permission dialogs, project scope changes, and
  uncertain retries now remain bound to the initiating token, target, and request owner.
- Narrow-screen navigation, connector pickers, drawers, dialogs, audit details, and
  primary workflows now preserve keyboard and screen-reader access.

### Security

- Token connector, project, and Vault authorization mutations now reject stale revisions
  instead of applying permissions derived from an obsolete snapshot.
- Runtime recovery, SSH bulk and transfer operations, connector templates, and delegated
  transports now enforce explicit capability and ownership boundaries.

### Maintenance

- Frontend architecture gates now ratchet module size, complexity, duplication, async
  ownership, accessibility, responsive behavior, connector isolation, changed-line
  coverage, and critical Playwright workflows.
- Connector conformance can require same-commit real-service validation, and backend
  architecture checks now ratchet dependency boundaries.
- Focused regression coverage locks stale completion handling, request identity
  preservation, permission revisions, transfer idempotency, responsive layouts, and
  accessible interaction contracts.

## [0.2.44] - 2026-09-05

### Changed

- History now uses stable created-at and record-ID cursors instead of offset pagination,
  preserving deterministic navigation as new activity arrives.
- Connector runtime integrations now receive consumer-owned capability ports, while
  token activity, attachment responses, diagnostics metadata, Vault workflows, transfer
  finalization, and connector action projections live with their behavior owners.

### Fixed

- Redis and Valkey scans now preserve real cursor progress, bound total work, honor
  cancellation, retain continuation state, and remove duplicate keys across pages.
- S3 object keys remain opaque remote identities across search, actions, presigned URLs,
  versions, uploads, downloads, and transfers without filesystem-style normalization.
- The MCP bridge keeps one deadline through response-body consumption and distinguishes
  local pre-dispatch failures from uncertain mutation outcomes after a gateway reply is
  lost.
- History polling and filter changes no longer allow older responses or cursors to
  overwrite newer interactive results.
- Transfer pause, resume, cancellation, shutdown, and terminal finalization now share
  one atomic lifecycle owner.
- Unlock tabs remain usable without horizontal overflow on 320 to 360 pixel browser
  widths.

### Maintenance

- Large Docker, Kubernetes, RabbitMQ, Redis, and S3 connector implementations are split
  into behavior-owned catalog, client, resource, action, and value modules without
  changing the generic connector pipeline.
- Architecture checks now ratchet production-file size, package size, dependency
  fan-out, cycles, connector isolation, and gateway-state access.
- The frontend runtime image upgrades to the patched Alpine libuuid package required by
  the container vulnerability gate.
- Contributor, connector, REST, MCP, S3, and architecture documentation now describes
  the final registration, identity, retry, and runtime ownership contracts.

## [0.2.43] - 2026-09-04

### Changed

- Connector action discovery now publishes an effective retry policy that distinguishes
  read-only, idempotent, conditional, and non-idempotent operations.
- MCP guidance now requires callers to preserve one idempotency key only for the same
  logical request and avoid automatic retries when a mutation outcome is uncertain.
- Connector action responses and history now preserve retry guidance, and the history
  detail view visibly warns when the remote outcome is unknown.
- Independent credential deliveries can now proceed concurrently while credential,
  permission, trust, and token mutations retain an exclusive delivery fence.

### Security

- Persistent connector credentials, SSH keys, reusable token values, prepared actions,
  MCP execution command bodies, and backup-provider secrets now use versioned
  AES-256-GCM envelopes bound to their workspace, domain, record, and field.
  Manual-console history remains redacted-only inside the encrypted SQLCipher database.
- Supported legacy encrypted fields are verified and rewritten atomically during unlock,
  with fail-closed rollback for malformed, unknown, or unauthenticated records.
- Connector request identities now use workspace-bound keyed tags, while browser retries
  use bounded transactional IndexedDB reservations, exact key-and-revision
  reconciliation, and non-extractable origin-local signing keys without persisting raw
  action input.
- MCP connector output authorization is revalidated at the response delivery boundary,
  withholding request and result content when token, Vault, or runtime authorization has
  changed.
- Connector credential provisioning and cleanup now apply an unconditional
  credential-output boundary to responses, failures, and compensation audits, including
  encoded credential forms and dynamically generated S3 authorization headers.
- Condition-dependent S3 object mutations fail closed when provider conditional
  semantics are unverified, enforce available preconditions, classify uncertain
  transport or completion outcomes, and advertise conditional retries only after
  explicit operator verification. Explicitly unguarded mutations remain non-idempotent.
- RabbitMQ and S3 mutations distinguish failures before request dispatch from uncertain
  transport or service failures after dispatch.
- Approved connector actions register their dispatch boundary before external execution,
  distinguish pre-dispatch invalidation from uncertain remote outcomes, and preserve
  pending approvals across transient storage errors.
- Encrypted database runtimes, catalog recovery, and legacy migration now use
  cross-process ownership locks so a second gateway cannot rewrite or recover a database
  owned by a live process.
- Kubernetes rollout restart failures distinguish errors before remote dispatch from
  uncertain outcomes after command execution begins.

### Fixed

- Database deletion now durably quarantines the encrypted database and sidecars before
  catalog removal, allowing interrupted, partially failed, or power-loss-affected
  deletion to recover safely.
- Database imports and catalog moves now use atomic no-clobber publication and
  whole-artifact fail-closed recovery so concurrent names, stale journals, and rollback
  conflicts cannot overwrite or mix sidecars with a newer database.
- Backup downloads and connector file listings now reject credential reflection across
  streamed bodies and structured provider responses before local publication.
- Database snapshots now honor request cancellation, enforce a gateway-wide concurrency
  and size bound, and remove oversized temporary snapshots before delivery.
- Connector execution now rejects missing or gateway-owned result statuses instead of
  silently recording them as completed, and the MCP package preserves safe
  outcome-unknown request and retry metadata.
- Browser mutation retries now fail closed when durable IndexedDB state is unavailable
  and retain carried idempotency keys across pre-handler authorization or lock
  responses.
- Manual console command records and their normalized history projections now commit
  atomically.

### Maintenance

- Secret-leak canary coverage now exercises approval previews, connector errors,
  history, audit logs, terminal transcripts, MCP responses, and plaintext persistence
  surfaces.
- Connector contract tests now lock retry-policy defaults, validation, approval-context
  drift, guarded mutation behavior, and legacy read-only MCP compatibility.
- The frontend browser compatibility metadata chain now uses a patched Browserslist
  release, and release gates audit both production dependencies and the complete build
  dependency tree.

## [0.2.42] - 2026-09-03

### Changed

- Local browser and generated MCP URLs now handle IPv4 and IPv6 loopback addresses
  consistently while preserving loopback-only defaults.
- Frontend progress indicators now use one shared component with stable layout behavior
  across history, transfers, permissions, and connector views.

### Security

- JSON request bodies now use a conservative default limit with explicit larger
  allowances only for connector actions, restores, and file-transfer routes that require
  them.
- Backend responses now consistently disable caching, prevent content sniffing, and
  sanitize bounded attachment filenames across database, diagnostic, connector, and
  transfer downloads.
- The local reverse proxy now enforces loopback Host validation, stricter browser
  security headers, and a script policy that blocks inline JavaScript while retaining
  the bounded style support required by Monaco and xterm.

### Maintenance

- Native dependency inventory now records the pinned SQLCipher wrapper, embedded SQLite
  and SQLCipher versions, reviewed upstream release, container digests, and freshness
  review deadline.
- Route-class conformance and native dependency checks now lock body limits, Host
  rejection, cache policy, download headers, SQLCipher runtime identity, and build
  configuration.

## [0.2.41] - 2026-09-03

### Changed

- Unlocked workspaces now enforce configured history and audit retention every hour
  instead of waiting for the next unlock, with supporting indexes and query shapes for
  high-volume local use.
- Connector integer fields now use exact shared semantics and reject fractional, unsafe,
  or out-of-range values consistently.
- Source builds now require Go 1.26 or newer while the repository remains pinned to the
  reviewed Go 1.26.6 toolchain.

### Fixed

- Redis and Valkey scans and collection previews now surface malformed protocol replies,
  deadline failures, and iteration errors instead of recording false completion.
- Live connector consoles now preserve unexpected runtime lookup, database,
  cancellation, and deadline errors while continuing only when a runtime surface is
  explicitly unavailable.
- Connector background finalization, Mail deadline cleanup, and S3 multipart abort
  failures are now reported instead of being silently discarded.

### Security

- Concurrent first-time gateway-secret creation now uses an exclusive winner-and-reload
  flow with durable file and directory synchronization, preventing competing processes
  from silently selecting different secrets.
- The Go cryptography dependency now includes the SSH channel deadlock denial-of-service
  fixes reported as GO-2026-6354 and GO-2026-6355.
- The MCP package now resolves query-string parsing through the patched dependency
  release that closes GHSA-x5fp-wj9c-mxmx and GHSA-4mjr-xmp4-gh2g.

### Maintenance

- Setup documentation now uses version-neutral placeholders, and the local audit
  guarantee now clearly describes configured retention and deletion boundaries.
- Focused regression coverage now locks retention scheduling, exact integer decoding,
  runtime error propagation, gateway-secret races, and connector cleanup failures.

## [0.2.40] - 2026-09-02

### Fixed

- The local reverse proxy now accepts the documented 512 MiB single-file and 1 GiB batch
  transfer limits while returning route-specific JSON errors for oversized uploads.
- Browser save-picker downloads now stream responses directly to disk when supported,
  avoiding duplicate in-memory buffering while retaining the existing fallback.

### Security

- Token create, list, and revoke responses now use explicit private no-store cache
  policy alongside Vault reveal and preview responses.
- Generated gateway secrets now use validated regular files, owner-only permissions,
  atomic durable writes, and fail-closed startup without rotating invalid existing key
  material.

### Maintenance

- Roadmap and contributor guidance now describe the shipped warning-only command policy
  accurately and reserve future work for evidence-backed expansion or explicit deny
  evaluation.
- Focused regression coverage now locks transfer proxy limits, sensitive response
  headers, streaming download fallback, and gateway-secret compatibility behavior.

## [0.2.39] - 2026-09-01

### Added

- A client-aware MCP setup command now configures supported local AI clients at user or
  project scope and installs the native AIPermission operator skill where the client
  supports Agent Skills.
- A secret-safe setup doctor now validates client configuration, installed skills,
  gateway reachability, and a real MCP protocol handshake without printing reusable
  credentials.
- Native setup support now covers Codex, Claude Code, Cursor, VS Code, GitHub Copilot
  CLI, Windsurf Cascade, Antigravity IDE and CLI, Gemini CLI, Grok Build, and
  standards-compatible custom agents.

### Changed

- MCP client metadata, configuration formats, scope behavior, documentation, and
  frontend setup guidance now derive from one shared compatibility catalog.
- Operator instructions now use the canonical native skill package instead of legacy
  always-on rule files when a supported client provides Agent Skills.

### Security

- Setup rejects unknown flags, unsafe symbolic-link or junction targets, Git-tracked
  secret-bearing project files, and non-private writes while preserving side-effect-free
  print output.
- Configuration and skill installation use atomic private writes, and diagnostic output
  redacts credential-bearing values and parser failures.

### Maintenance

- The MCP package now locks the supported-client compatibility matrix, setup lifecycle,
  package contents, and real protocol negotiation with focused regression coverage.
- Client setup documentation now distinguishes native skills, legacy rule formats, local
  and hosted client boundaries, project scope, Node.js requirements, and Windows
  execution guidance.

## [0.2.38] - 2026-09-01

### Changed

- Frontend connector forms now share one tested network transport field implementation
  without changing connector-owned behavior.
- JavaScript workspaces now use package-local lockfiles as the canonical dependency
  boundary for reproducible frontend and MCP builds.

### Security

- The local maintenance console now runs with an isolated environment and supervised
  process lifecycle so database credentials, proxy settings, and stale child processes
  do not escape their intended boundary.
- Container releases now build immutable source candidates, verify the exact source
  commit, and promote only validated image digests to public version and latest tags.
- MCP configuration and installed skill files now use private, atomic file handling with
  package-level lint, format, test, build, and audit gates.
- The frontend runtime image now upgrades Expat to the patched Alpine package that
  closes CVE-2026-66046 and CVE-2026-76641.

### Maintenance

- Frontend risk coverage now exercises approval dialogs, transfers, unlock and restore
  flows, maintenance console lifecycle, and connector transport forms across
  asynchronous failure paths.
- Release automation now verifies pinned release images, package lock ownership, MCP
  package quality, and container publication workflow behavior before promotion.

## [0.2.37] - 2026-09-01

### Fixed

- Docker connector execution now accepts only the standard CLI or an absolute wrapper,
  verifies Docker identity, and shares the same renderer across actions and live
  consoles.
- S3 object rename is disabled because S3-compatible APIs cannot provide an atomic
  cross-key move; source deletion remains a separate destructive operator decision.

### Security

- New direct remote Postgres targets now default to hostname-verified TLS while explicit
  and legacy transport modes remain compatible.
- Backup service requests ignore ambient process proxies and refuse redirects so
  encrypted snapshots and provider tokens stay on the operator-selected route.
- Database mutation paths now preserve affected-row driver failures instead of treating
  them as successful zero-row updates.
- The backend now uses the patched Go cryptography module release that closes
  CVE-2026-56854 in SSH source-address restriction enforcement.

## [0.2.36] - 2026-08-31

### Changed

- Connector target and credential profile lifecycle code now shares one frontend
  implementation across built-in connector templates.
- Dense generic connector action, connector target, and file transfer modules now use
  smaller behavior-owned boundaries without changing connector contracts.
- The product overview is shorter and canonical connector documentation is generated
  from connector metadata to reduce semantic drift.

### Fixed

- Managed credential deletion now requires confirmed external cleanup before removing
  the local profile, and Postgres cleanup ownership reassignment is explained before
  deletion.
- File transfers now classify timeout, interruption, validation, local persistence, and
  uncertain remote outcomes while warning users to inspect the destination before
  retrying.
- Connector permission, lifetime, and action failures now remain visible and retryable
  in the interface, including non-standard JavaScript rejection values.

### Security

- Uncertain external side effects no longer encourage blind retries, and managed
  credential cleanup results are redacted before entering audit records.

### Maintenance

- Critical backend and frontend lifecycle coverage expanded with higher enforced floors
  and focused permission, cleanup, transfer, and connector architecture tests.
- Maintainer recovery guidance now records the current single-maintainer risk, emergency
  release procedure, and explicit backup ownership criteria without overstating project
  capacity.

## [0.2.35] - 2026-08-31

### Fixed

- Connector credential provisioning now compensates completed external steps when later
  secret encryption or profile persistence fails, preventing orphaned managed
  credentials.
- File transfers now preserve the difference between user cancellation and deadline
  expiry across item, batch, history, and API lifecycle updates.
- Pending connector approvals now surface activity refresh failures instead of silently
  leaving the interface with stale completion state.

### Security

- Legacy database migration now fails closed when schema probes cannot be completed,
  rather than treating probe failures as absent legacy tables.

### Maintenance

- Updated LZ4 compression support, frontend icons and test tooling, ESLint, and pinned
  CodeQL actions through maintainer-authored dependency commits.

## [0.2.34] - 2026-08-31

### Changed

- Console connection lifecycle, Redis browser state, migration maintenance, token
  dialogs, and genuinely shared credential profile fields now live in smaller
  behavior-owned modules.
- Contributor architecture and approval-flow diagrams now document the generic connector
  pipeline, while canonical recovery guidance explains safe retry and failure handling.

### Fixed

- Malformed console WebSocket frames now produce a bounded warning without terminating
  an otherwise healthy session.
- Token revocation keeps explicit success feedback visible, generated token values clear
  at lifecycle boundaries, and Redis confirmations cannot carry across target changes.
- Legacy database migration output is staged and published without overwriting an
  existing destination, with interrupted attempts cleaned up safely.

### Security

- Non-interactive MCP initialization now requires an explicit provider and protects
  tracked project configuration in normal repositories, linked worktrees, and
  submodules.
- The security policy now documents supported versions, bounded approval decryption,
  single-user deployment expectations, and clearer private vulnerability reporting.

### Maintenance

- Offline Markdown link validation and Go and frontend function-complexity budgets now
  run in repository hygiene checks.
- Deterministic recovery drills now cover the self-hosted backup download path and
  interrupted legacy migration publication.

## [0.2.33] - 2026-08-31

### Maintenance

- Critical backend packages and frontend authorization/session surfaces now have
  explicit coverage floors enforced by CI and release checks.
- A real encrypted backend browser flow now verifies Prompt approval, connector
  completion, stale-context rejection, lock/unlock, and backend restart recovery.
- Deterministic recovery drills now exercise encrypted backup/import, wrong-password
  rejection, legacy migration fixtures, and gateway-secret continuity across restart.
- Bounded fuzz gates now protect approval contexts, SQL safety, redaction, Redis
  parsing, transfer paths, backup metadata, and connector payload normalization.

### Security

- Read-only SQL validation now rejects unterminated quoted values, identifiers, dollar
  quotes, and block comments instead of passing malformed input to a connector.
- Connector number fields now reject NaN and infinite values before canonical approval
  hashing or JSON persistence.

## [0.2.32] - 2026-08-30

### Changed

- Pending connector approvals now use small typed orchestration steps while preserving
  authorization, stale-context, claim, audit, execution, and completion ordering.
- Runtime-backed connector adapters are constructed explicitly per gateway catalog
  instead of relying on package-global registration or package initialization side
  effects.

### Maintenance

- Focused transition tests now lock approval-pending, running, completion, failure,
  history, and audit ordering.
- Catalog-derived import and runtime isolation checks now cover every built-in connector
  and prevent shared gateway packages from depending on connector implementations.

## [0.2.31] - 2026-08-30

### Changed

- New ClickHouse, Redis / Valkey, and RabbitMQ targets prefer verified TLS for remote
  Direct endpoints while preserving explicit local, Over SSH, and existing saved
  transport choices.

### Fixed

- Redis, RabbitMQ, and ClickHouse now distinguish optional missing secrets from Vault or
  secret-provider failures instead of silently downgrading failed credential resolution.
- Kubernetes normal actions and live pod consoles now share one connector-owned kubectl
  command validator that rejects shell syntax before execution.

### Security

- Every database-password verification route now shares one metadata-free rate-limit
  scope, preventing endpoint rotation from bypassing unlock throttling.
- Redis string values and RabbitMQ message payloads and properties are redacted from
  persisted approval previews, history, audit, and MCP projections while exact encrypted
  execution payloads remain available to the action runner.

## [0.2.30] - 2026-08-30

### Changed

- Container and MCP publication now verify the exact tagged source commit, release
  metadata, mandatory CI and CodeQL results, package tests, builds, and pack output
  before publishing.
- Real-service connector conformance and native dependency freshness remain visible
  advisory release signals instead of unreliable unconditional external-service gates.

### Fixed

- Direct API server construction now returns workspace and runtime identity
  initialization failures instead of starting with incomplete execution identity.

### Security

- Malformed non-empty token, connector-permission, and project-capability expiry values
  now fail closed while an explicit empty expiry remains permanent.
- The local HTTP boundary now rejects missing or malformed Host and RemoteAddr values
  and accepts only parsed loopback request origins.

## [0.2.29] - 2026-08-26

### Changed

- REST contract generation now combines core routes with connector-owned adapter routes,
  keeping runtime registration, OpenAPI, and documentation tests on one inventory.
- Release content now lives in one structured source that generates the complete
  changelog and the bounded in-app release artifact.
- Updated go-smtp to 0.25.0, lucide-react to 1.33.0, testing-library user-event to
  14.6.5, and the pinned CodeQL action to 4.37.8.

### Fixed

- Release checks now detect and update MCP workspace version drift in the root lockfile.
- Generated release artifacts fail validation when stale, out of order, duplicated, or
  inconsistent with the release manifest.

### Security

- The Mail SMTP client update keeps dynamic authentication responses out of format
  strings and adds SMTPUTF8 address handling.
- The frontend runtime image upgrades Alpine OpenSSL packages to the patched release
  detected by the container security gate.
- SQLCipher 4.18.0 was reviewed with no published GitHub security advisories; the pinned
  wrapper and active SQLCipher 4.16.0 runtime remain unchanged.

## [0.2.28] - 2026-08-18

### Changed

- Updated the Go toolchain and container build baseline to 1.26.6, Franz-Go to 1.21.6,
  frontend lint globals to 17.11.0, and the pinned CodeQL action to 4.37.7.

### Fixed

- Encrypted databases now repair recorded-but-incomplete audit recovery schema changes,
  including missing outbox columns, indexes, and command lifecycle triggers.
- SSH connection establishment and command execution now use separate deadlines, so a
  slow command no longer inherits the connector dial timeout.
- Long-running commands in Vault-authorized sessions now revalidate with a fresh bounded
  context after dispatch, preserving valid leases and returning an explicit unknown
  outcome only when the result truly cannot be projected.

### Security

- Go 1.26.6 resolves the standard-library vulnerabilities detected by release
  `govulncheck` and container scanning in URL, TLS, HTTP, XML, ASN.1, and template
  processing paths.

## [0.2.27] - 2026-08-12

### Changed

- Generated MCP runtime configurations now pin the exact package version that created
  them, while explicit install and upgrade commands remain unpinned.

### Fixed

- Connector results that cannot be safely projected after remote execution now finish as
  `outcome_unknown` instead of inviting an unsafe automatic retry.

### Security

- Every connector action result now crosses one canonical JSON boundary before
  persistence or MCP projection, with global byte, depth, node, string, and key limits
  plus recursive redaction for typed and custom-marshaled values.
- Persisted connector output and the matching MCP response now reuse the same canonical
  redacted projection, preventing representation drift or typed-value redaction
  bypasses.

## [0.2.26] - 2026-08-12

### Added

- Added a bounded, redacted diagnostics export for local troubleshooting and expanded
  typed REST contracts, connector conformance, browser coverage, and critical backend
  coverage gates.
- Added transactional audit outbox delivery so security-relevant domain mutations and
  their audit records commit together and project idempotently.

### Changed

- Split large frontend runtime and connector-console modules, shared common action,
  request, SQL, result, editor, and live-console primitives, and added stale-response
  guards across asynchronous UI flows.
- Backup integration now requires protocol v2 capabilities. Upgrade the backup service
  to v0.2.0 before upgrading the AIPermission gateway.

### Fixed

- Canceled connector actions now finalize consistently, stale responses are rejected
  across scope changes, unchanged runtime revisions remain stable, and Vault lease
  repair runs only after audit recovery is available.
- Gateway shutdown, bounded HTTP failures, MCP authentication backoff, audit lifecycle
  accounting, diagnostic metadata, and encrypted database upgrade recovery now preserve
  explicit and reviewable failure states.

### Security

- Vault and backup mutations are bound to the transactional audit outbox, and connector
  action recovery is protected against ambiguous retries and stale completion responses.
- SQLCipher upgrades verify encrypted database compatibility, repository history is
  scanned for secrets, diagnostics have redaction regression tests, and CI maintenance
  checks enforce release integrity.

## [0.2.25] - 2026-08-11

### Added

- Added bounded S3 multipart upload and recursive file-transfer queues with progress,
  pause, cancellation, overwrite checks, and explicit count/byte limits.
- Added short-lived S3 download/upload URLs, object-version browsing and deliberate
  restore/delete actions, plus bucket lifecycle visibility and guarded policy
  replacement/deletion.
- Added automatic encrypted-backup retention with preview/final-version protection and
  provider quota/usage visibility.

### Changed

- Generalized connector file-transfer runtimes so SSH and S3 use the same queue
  lifecycle without moving connector-specific transport behavior into shared API code.

### Security

- Presigned URLs are limited to one exact key and at most one hour. Lifecycle
  replacement, lifecycle deletion, and version deletion are explicit destructive
  connector actions.

## [0.2.24] - 2026-08-11

### Changed

- Added one canonical release manifest plus a hygiene check that keeps the UI, frontend
  package, MCP package, MCP registry metadata, and changelog version aligned.
- Pull request CI now runs the Playwright browser smoke suite and retains its failure
  report for diagnosis.

### Fixed

- Connector action lifecycle updates now commit their canonical request and History
  projection together. Interrupted running actions recover as `outcome_unknown` so
  clients do not blindly retry a possibly completed remote side effect.
- Failed database rename operations reopen the original encrypted runtime, and failed
  imports remove or quarantine unusable targets instead of leaving a misleading occupied
  database name.

### Security

- Added a machine-readable native dependency inventory and a runtime assertion for the
  SQLCipher version embedded by the Go driver.
- Container publishing now scans the exact candidate registry digest before promoting
  that same digest to release tags, and requires the tagged source commit's CI checks to
  have passed.

## [0.2.23] - 2026-08-11

### Changed

- Split large backend and frontend modules by responsibility, established a frontend
  formatting baseline, and reduced the enforced React hook suppression budget to zero.
- Added a generated OpenAPI route inventory derived from backend route registration,
  with exact drift checks in the release gate.
- Added maintainer-triggered real-service connector conformance for Postgres, Valkey,
  RabbitMQ, and S3, plus project governance and ownership guidance.

### Fixed

- Gateway containers recover after host reboot, and owned console sessions now recover
  from missing, expired, or stale Vault authorization leases.
- Runtime audit records preserve target names, stale approval history remains
  synchronized, and connector restore uploads stream bounded payloads instead of
  buffering the full file in memory.

### Security

- Connector-owned HTTP transports ignore ambient proxy credentials, and approval
  execution freezes the validated credential material at claim time.
- Audit persistence failures are surfaced through degraded health state, while connector
  credential/output boundary regression tests guard against returning gateway-held
  secret values.
- CI blocks fixed HIGH/CRITICAL findings in locally built container images; publishing
  adds SBOM/provenance attestations and digest signing, while CI dependencies remain
  SHA-pinned.

### Maintenance

- Added source-size, coverage reporting, formatting, REST-contract, and frontend
  hook-debt checks to the maintenance/release workflow.
- Updated verified Go, frontend, MCP, and container dependencies through
  maintainer-authored commits.
- Documented the proposed transactional audit outbox boundary for a future atomic
  persistence implementation.

## [0.2.22] - 2026-08-03

### Added

- Added an isolated IMAP and SMTP Mail connector with bounded folder browsing, message
  search and reading, read-state changes, safe moves, archive and Trash workflows,
  compose, and reply.
- Added direct TLS and generic Over SSH transport support with independent IMAP and SMTP
  connection diagnostics.

### Changed

- Connector approval snapshots now bind generic execution context and dependent
  transport target/profile revisions, requiring fresh approval after drift.
- Mail content is rendered as bounded untrusted data, with complete outbound approval
  projections and explicit protocol/result limits.

### Security

- Mail authentication requires verified TLS; plaintext IMAP/SMTP transports, POP3, and
  attachment download are intentionally unsupported.
- Recipient, folder, message-reference, MIME, response-size, and timeout boundaries are
  revalidated during execution, while BCC remains envelope-only.
- SMTP acceptance uncertainty is reported without unsafe automatic retry hints.

### Maintenance

- Updated the pinned unprivileged nginx runtime image, Go compression library, Lucide
  icon package, and Playwright test package through maintainer-authored dependency
  commits.

## [0.2.21] - 2026-08-01

### Added

- Added exact single and selected remote backup deletion from Settings, with local
  record reconciliation after confirmed service deletion.
- Added encrypted per-service recovery baselines and an unlock-time warning when the
  remote backup service contains a newer recovery version.

### Changed

- Remote restore versions are grouped by source installation and show both relative and
  exact timestamps for safer recovery selection.
- Backup cleanup can combine explicit selection with the existing keep-last-N retention
  workflow.

### Security

- The backup service refuses to delete the final recovery version in a stream.
- Freshness baselines stay inside the encrypted local database and advance only after a
  successful upload or restore; sync checks never mark unseen backups as reviewed.
- Failed remote freshness checks are shown explicitly instead of being treated as an
  up-to-date result.

## [0.2.20] - 2026-07-31

### Added

- Added the provider-neutral AIPermission Backup protocol client for immutable encrypted
  `.aipdb` upload, version listing, download, and restore.
- Added first-run remote restore so a new machine can select a database stream and
  immutable backup version before any local database exists.
- Added explicit stream pruning that retains a chosen number of newest immutable
  versions and permanently removes only older versions.
- Added a separate self-hosted backup service with bounded authenticated APIs, atomic
  blob storage, checksums, non-root container hardening, and no gateway or connector
  execution surface.

### Changed

- Replaced Google Drive OAuth backup runtime support with the self-hosted AIPermission
  Backup provider. Existing Google provider secrets are cleared and their records
  archived during database migration.
- New remote providers start disabled and require an explicit protocol test and
  database-password verification before uploads are enabled.
- Restore now accepts an editable local database name and shows shortened stable stream
  identities so same-named databases remain distinguishable.

### Security

- Remote backup requires a stronger database password because possession of an encrypted
  remote file enables offline password guessing.
- The backup service receives encrypted database bytes and its own bearer token, never
  the database password, gateway vault key, decrypted contents, MCP tokens, connector
  credentials, SSH keys, or permission rules.
- First-run service URL, token, and database password remain transient request values
  and are not persisted in browser storage or a local provider record.

## [0.2.19] - 2026-07-31

### Added

- Added guarded Kafka / Redpanda `publish_message` writes with explicit partition
  selection, bounded keys, values, and headers, all-in-sync-replica acknowledgements,
  and no automatic topic creation.
- Added destructive `set_consumer_group_offset` control for one explicit topic
  partition, including a best-effort inactive-group guard, valid log-range validation,
  post-commit verification, and post-commit group-state reporting.
- Added local browser dialogs with explicit confirmation for publishing messages and
  changing inactive consumer-group offsets. Browser actions use the shared connector
  execution, history, and audit path; MCP calls continue to use token permissions and
  Prompt/Always policy.

### Security

- Publish approval previews expose content lengths instead of raw message bytes. Raw
  keys, values, and headers remain only in the encrypted execution envelope and are
  redacted from displayed request input.
- Offset changes require an inactive consumer group immediately before commit and are
  classified destructive. Kafka cannot provide an atomic member-join lock across that
  interval, so Prompt remains the recommended rule.

## [0.2.18] - 2026-07-31

### Added

- Added one built-in Kafka / Redpanda connector with Direct and Over SSH connection
  modes, multiple bootstrap brokers, optional TLS/custom CA, and optional PLAIN or SCRAM
  SASL credential profiles.
- Added read-focused actions for cluster metadata, topics, partitions, consumer groups,
  committed offsets, lag, and bounded message samples.
- Added a structured Kafka / Redpanda browser for topic and consumer-group inspection
  without joining a consumer group or committing offsets.

### Fixed

- Scoped local UI session and CSRF cookies by frontend port so development and stable
  localhost stacks can remain unlocked independently.

### Security

- Message sampling uses explicit partition assignment, strict record/byte/time bounds,
  no automatic topic creation, and no consumer offset commits.

## [0.2.17] - 2026-07-31

### Added

- Added Valkey compatibility to the built-in Redis connector, including Redis/Valkey
  product selection, server identity detection, Direct and Over SSH connections, and the
  existing bounded key browser/action surface.

### Changed

- Renamed the product-facing connector label to Redis / Valkey while preserving the
  existing `redis` connector kind, target refs, permissions, and actions.

### Security

- Bounded RESP line, bulk, array, nesting, total-byte, and total-value parsing before
  allocation so malformed Redis-compatible responses fail closed.

## [0.2.16] - 2026-07-30

### Added

- Added Project Vault for encrypted project-scoped secret inventory, metadata,
  expiration tracking, local reveal, generated-value replacement, and default
  connector-session bindings.
- Added an Always-only project capability for metadata listing plus Prompt and Always
  capabilities for secret generation and exact-session environment application without
  returning secret values through MCP.
- Added local Vault approval, request history, audit events, exact-session authorization
  leases, peer-identity binding, and context-drift invalidation.

### Security

- Bound Vault session use to the exact token, workspace, runtime, session, generation,
  approval context, environment content, target/profile state, and connector peer
  identity.
- Added framed one-time SSH environment delivery, terminal echo suppression, exact-value
  transcript and manual-history redaction, strict action input normalization, bounded
  approval lifetimes and request creation, and fail-closed session cleanup.

### Documentation

- Added the Project Vault guide and aligned the MCP, REST, architecture,
  connector-development, credential, storage, and threat-model documentation.

## [0.2.15] - 2026-07-29

### Changed

- Updated the MCP SDK to 1.30.0 and refreshed its production dependency tree.
- Migrated the frontend from `react-router-dom` 7 to the patched `react-router` 8 line,
  and updated verified React, Radix, Lucide, Tailwind, and Playwright dependencies.
- Refreshed the pinned Go builder image and upgraded `actions/checkout` to 4.4.0 across
  CI and publishing workflows.
- Kept Monaco Editor on 0.53 because 0.56 removes the worker import path used by the SQL
  console and currently breaks the production build.

### Security

- Updated `github.com/pkg/sftp` to 1.13.11, which bounds untrusted SFTP
  extended-attribute preallocation and prevents a peer from forcing excessive memory
  allocation.
- Removed the current production npm audit findings from the frontend and MCP package
  dependency trees.

### Tests

- Re-ran backend tests, race detection, vet, `govulncheck`, frontend runtime tests,
  production build, Playwright scenarios, MCP tests/build/package validation, production
  npm audits, and a full Docker Compose rebuild.

## [0.2.14] - 2026-07-18

### Added

- Added ClickHouse as a built-in connector with native-protocol Direct and generic Over
  SSH connection modes.
- Added structured ClickHouse actions for visible databases, tables, ordered column
  metadata, and bounded read-only analytics queries.
- Added a ClickHouse Console workspace with database/table browsing, SQL completion,
  structured results, raw JSON, and per-session activity.

### Changed

- Postgres and ClickHouse now share connector-owned SQL console primitives, read-only
  SQL validation, bounded result serialization, and reusable network transport fields
  without adding database-specific branches to generic pages.
- Updated Go cryptography dependencies, including `golang.org/x/crypto` 0.54.0.

### Security

- ClickHouse queries reject writes and multi-statement SQL, run with `readonly=1`, and
  enforce timeout, row, cell-size, and serialized-output limits. Database grants remain
  the primary least-privilege boundary.
- Kept Monaco Editor on the audit-clean 0.53 line because the proposed 0.55.1 update
  currently introduces a production DOMPurify advisory.

### Tests

- Added ClickHouse Direct, Over SSH, TLS, metadata, query, parser, output-limit,
  connector registration, and shared SQL console coverage.

## [0.2.13] - 2026-07-11

### Added

- Added first-class local projects for organizing connector targets, with a protected
  `Ungrouped` project for existing and unassigned targets.
- Added project management and grouped connector navigation in Connectors and Console,
  including project-aware search and stable collapsed groups.
- Added project-scoped MCP visibility controls to Tokens and the Console token panel.

### Changed

- MCP target discovery now returns only targets in projects enabled for the calling
  token, while preserving existing target/profile/action grants when a project is
  temporarily disabled.
- History and Audit Logs now store project snapshots and support project filters; the
  History search and filter controls use a clearer two-row layout.
- Updated the Go toolchain baseline to 1.26.5.

### Security

- Project scope is an additional local visibility boundary above connector action
  permissions. It does not introduce team RBAC, multi-user isolation, remote hosting, or
  a tenant security boundary.

### Maintenance

- Updated Lucide, React Router, and Tailwind frontend patch dependencies while keeping
  the production dependency audit clean.

### Tests

- Added migration, project lifecycle, target assignment, token project scope, MCP
  visibility, history/audit snapshot, and connector project-edit coverage.

## [0.2.12] - 2026-06-30

### Changed

- Improved S3 MCP/operator guidance so agents use `bucket_info`, `list_objects`,
  directory `browse_input`, pagination `cursor`, object metadata, bounded
  download/upload, rename, and delete actions more reliably.
- Added S3 list response hints for folder browsing and pagination, including
  `assistant_hints`, per-folder `browse_input`, and `next_page_input`.
- Clarified S3 action input descriptions for prefix browsing, search, pagination,
  metadata-first reads, bounded object content, overwrite behavior, and destructive
  deletes.

### Security

- S3 operator guidance now explicitly warns agents not to put access keys, signed URLs,
  reusable tokens, or other secret material into connector action input.

### Tests

- Added S3 connector coverage for directory browse hints and pagination follow-up input.

## [0.2.11] - 2026-06-29

### Added

- Added S3 as a built-in connector with Direct and Over SSH connection modes.
- Added S3-compatible bucket browsing, object metadata reads, bounded object
  download/upload, object rename, and explicit delete actions.
- Added an S3 Console browser template for object search, metadata inspection, download,
  upload, rename, and delete flows.

### Changed

- Moved live-console recovery action selection into connector frontend templates, so
  recovery UI is connector-defined instead of SSH-specific.
- Moved connector-provisioned credential metadata ownership behind connector contracts,
  so managed profile details no longer live in generic API handlers.
- Removed a stale Docker-shaped target-operation request DTO from generic connector
  target handlers.

### Fixed

- Direct connector TCP dials now prefer IPv4 before IPv6 fallback when both are
  available, avoiding Docker-hosted gateway timeouts on providers whose IPv6 endpoint is
  unreachable from the container network.

### Tests

- Added S3 connector tests for SigV4 request signing, path escaping, upload preview
  redaction, list filtering, and overwrite protection.
- Added direct connector dial ordering coverage for dual-stack DNS responses.
- Added backend and frontend boundary checks that guard against connector details
  leaking back into generic API handlers or generic Console code.

### Security

- S3 credentials are stored only as connector credential profile secrets, and object
  content upload/download actions are bounded by connector size limits.

## [0.2.10] - 2026-06-23

### Added

- Added Kubernetes as a built-in connector that runs bounded `kubectl` templates through
  an SSH transport profile.
- Added Kubernetes Console resource tabs for workloads, pods, services, ingress, nodes,
  and events, with namespace filtering and selected-resource details.
- Added Kubernetes MCP actions for cluster version, namespaces, workloads, pods,
  services, ingress, nodes, warning-first events, resource describe, and bounded pod log
  tails.
- Added live Kubernetes pod console sessions that reuse the same terminal component as
  SSH and Docker console while entering one selected pod/container.
- Added an explicit `rollout_restart` deployment action for operator-approved restarts.

### Fixed

- Fixed manual command history completion for Kubernetes/BusyBox-style path prompts such
  as `/ #` and `/app $`, so pod-console commands no longer remain stuck as `running`.

### Security

- Kubernetes does not expose raw `kubectl`, manifest apply/edit/delete, pod deletion,
  scaling, or Secret value browsing.
- Kubernetes profiles scope access by namespace visibility, and pod logs remain bounded
  by requested tail limits.
- `rollout_restart` is the only Kubernetes write action in this release and is still
  governed by token/action permissions and approval policy.

## [0.2.9] - 2026-06-23

### Added

- Added Docker inventory actions for scoped image, network, and volume reads.
- Added Docker Console inventory tabs for Containers, Images, Networks, and Volumes,
  with searchable metadata and raw JSON copy/search views.
- Added Docker container health and Docker Compose project/service metadata to scoped
  container list output when Docker labels/status expose it.
- Added scoped `container_exec` for bounded non-interactive commands inside one visible
  container.
- Added live Docker container console sessions that reuse the same terminal component as
  SSH console while entering a selected container through the configured SSH transport
  profile.
- Added a tag-triggered GitHub Actions workflow for publishing ready-to-run backend and
  frontend images to GitHub Container Registry.
- Added `docker-compose.release.yml` for users who want to pull published images instead
  of building from source.

### Security

- Selected Docker credential profiles only expose images used by visible containers, and
  derive networks/volumes from scoped container inspect output.
- Prebuilt-image Compose keeps the UI port bound to `127.0.0.1` and does not change
  AIPermission's local-only gateway boundary.
- Docker `container_exec` and live container console are scoped to one visible
  container. Docker still does not expose arbitrary host-level Docker commands,
  container/image removal, prune, or raw Docker command execution.

## [0.2.8] - 2026-06-23

### Added

- Added Docker as a built-in connector that runs bounded Docker CLI templates through an
  SSH transport profile.
- Added Docker actions for version metadata, scoped container listing, redacted inspect
  metadata, bounded log tails, and explicit start/stop/restart lifecycle operations.
- Added a Docker Console container browser with profile-scoped container lists, logs,
  inspect output, and lifecycle confirmation dialogs.
- Added Docker credential profile scopes so a token can be limited to all containers,
  selected container names/IDs, or name patterns.

### Changed

- Added a generic connector command transport capability so structured connectors can
  run reviewed command templates through connector transports without importing
  SSH-specific code.

### Security

- Docker does not expose arbitrary `docker exec`, container/image removal, prune, shell,
  or raw Docker command execution in the 0.2.8 MVP.
- Docker inspect output masks container environment values before returning structured
  output to UI, MCP, history, or audit.
- Container-targeted Docker actions resolve the requested container first and enforce
  the credential profile scope before reading logs, inspecting metadata, or running
  lifecycle changes.

## [0.2.7] - 2026-06-19

### Added

- Added a Settings-only realtime Maintenance Console for local diagnostics inside the
  gateway runtime.
- Added backup provider metadata storage with Google Drive as the first provider type.
- Added Settings UI for adding, editing, disabling, and archiving remote backup provider
  metadata.
- Added Google Drive device-code authorization that stores OAuth token payloads as
  encrypted backup-provider secrets.
- Added Google Drive encrypted database backup upload from the Settings provider row,
  with local backup record metadata for uploaded `.aipdb` files.
- Added remote backup record download and restore-as-new-local-database flows for
  connected Google Drive providers.
- Added upload confirmation that shows the encrypted snapshot size before a remote
  backup upload starts.

### Security

- Maintenance Console is local UI only, unavailable to MCP, and audits terminal
  lifecycle events without exposing the local terminal through MCP.
- Backup providers are storage metadata only. They do not receive MCP tokens, connector
  credentials, or the database password.
- Google Drive OAuth tokens are encrypted with the local vault and are not returned by
  provider list/detail responses.
- Google Drive uploads send encrypted `.aipdb` snapshots only; database passwords and
  connector credentials are not uploaded.
- Google Drive restores verify stored size/checksum metadata and never overwrite the
  currently open database.

## [0.2.6] - 2026-06-18

### Added

- Added RabbitMQ as a built-in connector with Direct and Over SSH connection modes
  through the shared connector permission, approval, history, and audit pipeline.
- Added RabbitMQ actions for overview metadata, visible vhosts, bounded queue lists,
  queue details, bindings, bounded message peeking with `ack_requeue_true`, and explicit
  message publishing.
- Added a RabbitMQ Console queue browser with vhost filtering, queue counters, binding
  inspection, and bounded message payload previews.
- Added connector form host reachability checks that run four TCP dials directly or
  through the selected SSH transport profile.

### Changed

- Direct connector targets can use `host.docker.internal` to reach services running on
  the same Linux host as AIPermission Docker.

### Security

- RabbitMQ message preview actions are bounded by count and payload truncation limits.
  `publish_message` is a separate write action; purge, ack, nack, delete, or other
  destructive queue operations are intentionally not part of the 0.2.6 MVP.

## [0.2.5] - 2026-06-18

### Added

- Added Over SSH connection mode for Postgres connector targets, using the same generic
  connector network transport introduced for Redis.
- Added Postgres target form controls for selecting an SSH transport profile when the
  database is reachable only from a remote server.

### Changed

- Postgres actions, connection tests, managed role provisioning, backup, and restore now
  use the connector transport abstraction instead of a direct-only code path.

## [0.2.4] - 2026-06-18

### Added

- Added Redis as a built-in connector with Direct and Over SSH connection modes through
  the shared connector permission, approval, history, and audit pipeline.
- Added Redis actions for `ping`, `info`, bounded `scan_keys`, `get_key`, `set_string`,
  `expire_key`, and explicit `delete_keys`.
- Added a Redis Console key browser with SCAN search, key inspection, string editing,
  TTL updates, and multi-key delete.

### Changed

- Added a generic network transport capability so protocol connectors can open direct
  TCP connections or delegate to reviewed connector transports such as SSH without
  importing SSH-specific code.
- Updated connector docs and MCP package docs to describe Redis as a built-in connector.

## [0.2.3] - 2026-06-18

### Changed

- Console now shows one row per connector target and keeps credential profiles
  selectable from the target header, so a Postgres target with multiple profiles no
  longer looks like multiple databases.
- Connector token controls now infer Basic, Grouped, or Advanced permission mode from
  the current action rules instead of always returning to a fixed default view.
- Postgres Console now keeps profile-scoped sessions and activity easier to inspect when
  switching between credential profiles.

### Added

- Added Postgres recent-query shortcuts so prior SQL can be loaded back into the editor.
- Added Postgres request-level SQL actions for loading or copying the SQL from an
  inspected request.

## [0.2.2] - 2026-06-17

### Added

- Added Postgres managed database-user provisioning with schema/table/column scope
  selection, random password generation, encrypted credential storage, and managed-role
  cleanup when the profile is deleted.
- Added Postgres SQL backup/download and restore/upload through a local UI operator flow
  backed by `pg_dump` and `psql`.
- Added a Postgres schema/table browser in the Console SQL surface.

## [0.2.1] - 2026-06-16

### Changed

- Refreshed backend and frontend Docker base image digests through Dependabot.
- Refreshed the frontend npm dependency group through Dependabot.
- Updated the MCP package metadata to 0.2.1.
- Kept `monaco-editor` on the audit-clean 0.53 line until the newer line clears its
  transitive `dompurify` advisory.

### Security

- Updated `golang.org/x/crypto` to 0.53.0.
- Updated MCP transitive `hono` resolution to a non-vulnerable version.
- Hardened SSH connector integer config parsing with native-int bounds checks to close
  CodeQL narrowing-conversion findings.

## [0.2.0] - 2026-06-16

### Added

- Added the connector-native runtime model: connector target, credential profile, token
  action permission, approval policy, connector execution, history, and audit.
- Added Postgres as the first structured connector, with schema discovery, table
  metadata, and bounded read-only SQL actions through database credential profiles.
- Added connector UI templates for target forms, credential forms, connector list
  operations, Console activity surfaces, and toolbar actions.
- Added connector approval-context snapshots that cover target/profile metadata,
  credential revisions, connector action definitions, permission state, and prepared
  payload hashes before approval execution.
- Added typed connector adapter contracts for runtime-backed capabilities such as live
  terminals, file transfer, credential resources, and target lifecycle cleanup.

### Changed

- SSH now uses the same connector target/profile/action vocabulary as structured
  connectors, while keeping its live terminal and file transfer adapter surfaces.
- Frontend connector templates now validate required slots, model exports, and metadata
  icons during tests so new connector kinds cannot silently ship partial UI contracts.
- Postgres targets now default to `ssl_mode=require`; weaker modes remain an explicit
  local-lab choice.
- Reset the local schema as a clean 0.2 connector-native baseline while the project is
  still pre-1.0.
- Pre-0.2 preview databases are not migrated automatically by the normal gateway. Create
  a fresh 0.2 database, or run the local migration helper with `docker compose --profile
  migrate up -d --build migration` and open `http://localhost:3211` to migrate important
  0.1.x data into a new 0.2 database.

### Security

- Structured connector outputs use shared redaction before MCP responses, history, and
  audit persistence.
- Target schemas reject secret fields; credential profile schemas own encrypted secret
  material.
- Stale approval requests now record a coarse drift reason such as token, permission,
  target, profile, action definition, or payload drift.

## [0.1.14] - 2026-06-10

### Changed

- Relicensed AIPermission to AGPL-3.0-only from this release onward.
- Documented that versions up to and including v0.1.13 remain available under their
  original MIT license.

## [0.1.13] - 2026-06-09

### Added

- MCP `exec` can now run the same command across multiple visible SSH targets, while
  preserving one request, approval decision, audit record, output, and error per target.
- MCP `read_console` can now inspect several always-run SSH target consoles in one
  read-only call.
- MCP command responses can include basic policy warnings for common high-risk command
  patterns such as destructive file operations, package/service changes, firewall
  changes, credential reads, and container/cluster destructive actions.

### Changed

- The MCP bridge keeps multi-server command execution on the existing `exec` tool
  instead of exposing a separate bulk command tool, reducing tool-list clutter for AI
  clients.
- Operator instructions now tell AI clients to use multi-server `read_console` after
  multi-server `exec` when several always-run targets are still running.

### Fixed

- NAS/appliance console prompt detection now recognizes bracket-style shell prompts such
  as `[~] #`, improving QNAP-style interactive shell compatibility.

### Security

- Multi-server MCP execution does not bypass per-server token permissions,
  approval-required prompts, blocked rules, approval-context drift checks, or
  token-scoped history.
- Policy warnings are best-effort UX safety rails and do not replace local operator
  approval, token permissions, or command review.

## [0.1.12] - 2026-06-09

### Added

- Console Bulk command can run one shell command across multiple selected servers from
  the local UI.
- Bulk command requires an explicit confirmation phrase, records one manual command
  request per target server, and runs through the same persistent SSH console path as
  normal Console commands.
- Bulk command results show per-server status and selectable captured output, with a
  compact target search for larger server lists.

### Security

- Bulk command remains local UI only and requires the existing unlocked UI session plus
  CSRF checks.
- Bulk command history rows are stored as manual command requests without MCP token
  identity, so MCP approval and token-scoped history semantics stay separate.

## [0.1.11] - 2026-06-08

### Added

- SSH connectors can now store optional advanced startup settings for NAS and appliance
  targets that show an interactive menu before a normal shell.
- Advanced startup settings support post-connect input, such as `q\n` for some QNAP
  menus, and an optional forced shell command for compatibility targets.

### Changed

- Updated the Go toolchain/Docker builder image, frontend dependencies, and the SFTP
  dependency after local test verification.

### Fixed

- Windows checkouts now preserve LF line endings for Docker shell scripts, with a
  hygiene check to catch CRLF entrypoint regressions.
- Console recovery banners now distinguish manual console commands from MCP/AI commands.
- SSH command execution, Docker checks, and connection tests now share clearer timeout,
  connection refused, authentication, and host-key error messages.
- Approval Run now checks SSH session readiness before closing the prompt, so
  unreachable/offline targets surface a readable terminal error immediately.
- Basic redaction no longer masks normal shell `PWD=/path` output while still masking
  lowercase `pwd=...`, password, token, API key, bearer token, and private-key patterns.
- README and operator instructions now clarify that `list_servers` is permission-scoped
  and not a live SSH health check.

## [0.1.10] - 2026-06-08

### Added

- Console now shows active long-running MCP commands for the selected server, including
  running age, token label, command, reason, and stuck-session guidance.
- Local operators can restart a server-scoped persistent console session from the
  Console UI when it appears wedged.
- MCP running-request hints and operator instructions now document the recovery
  sequence: poll `get_request`, inspect `read_console`, then use
  `restart_console_session(server_id)` when no useful progress is visible.

### Fixed

- Hide internal persistent-console prelude lines from the live console and MCP command
  output when a PTY echoes setup commands.
- MCP server-list hints now clarify that `list_servers` is permission-scoped; agents
  should rely on `exec` dial, timeout, SSH authentication, and host-key errors for
  current reachability.

## [0.1.9] - 2026-06-07

### Added

- Pending MCP connector-action approvals now store an approval-context snapshot covering
  the token, target/profile/action permission, target metadata, credential profile
  revision, connector action definition, MCP tool metadata, and prepared payload hash.
- Approval dialogs show how long ago the request was created.
- MCP clients can restart a stuck persistent console session for a visible server,
  causing the next `exec` call to open a fresh SSH session.

### Security

- If a pending command's approval context changes before the operator clicks Run,
  AIPermission marks the request `stale` and requires the AI to submit a fresh request
  instead of executing an old approval.

### Fixed

- MCP command execution is more resilient when a persistent console session is closed or
  restarted while a command request is still running.

## [0.1.8] - 2026-06-07

### Added

- Token/server permissions can now have an optional `expires_at` timestamp for temporary
  maintenance grants.
- Console token controls can turn active Prompt or Always permissions into 1-hour,
  4-hour, or 1-day temporary grants.
- The Console always-run warning shows a countdown when an active `always_run` grant is
  temporary.
- MCP `list_servers` includes `expires_at` for temporary grants and omits expired
  grants.

### Security

- Expired token/server permissions are not treated as effective by MCP command, console,
  file-transfer, or server-list permission checks.
- Permission expiration is a local safety rail for temporary maintenance windows. It
  does not change the local-only threat model or make exposed gateway ports safe.

## [0.1.7] - 2026-06-06

### Added

- MCP file transfer status tools for token-scoped transfer and batch metadata.
- MCP remote directory browsing and remote download queue start tools for `always_run`
  server permissions.
- MCP `save_file_download` for writing completed gateway downloads to an explicit local
  path from the local MCP process.
- MCP `upload_files` for uploading explicitly named local files to a remote directory
  through the gateway.
- MCP transfer start tools now support `approval_required` server permissions by
  creating a local Transfer Center approval queue where selected files can be approved
  and the rest rejected with a note.
- MCP pause, resume, and cancel tools for active transfer queues.
- Transfer Center in the local UI for monitoring active and recent UI/MCP transfer
  queues without keeping the original dialog open.

### Security

- MCP transfer responses never include local temporary paths, local upload paths,
  archive staging paths, or file contents.
- MCP direct transfer tools require explicit local paths. `always_run` starts queues
  immediately, while `approval_required` creates a local Transfer Center approval queue
  before touching the remote server.

## [0.1.6] - 2026-06-06

### Added

- Queued SSH/SFTP uploads and downloads from the local Console UI.
- Multi-file upload queue with per-file ordering, removal, overwrite confirmation, live
  progress, speed, and ETA.
- Multi-file remote download queue with zip packaging after remote downloads complete.
- Pause and resume controls for active transfer queues while the gateway process remains
  running.
- Batch transfer REST endpoints for queue status, pause, resume, cancel, and final
  download delivery.
- Duplicate remote paths are rejected before transfer start; download zip entries get
  stable numeric suffixes when remote basenames collide.

### Security

- File contents remain outside SQLCipher. Transfer history stores metadata, status,
  progress, checksum, path, and errors only.
- Uploads are written to a temporary remote file first and moved into place only after
  the upload completes, so canceling an upload does not leave a partial target file
  behind.
- Download batches are capped at 1 GiB total remote file size.
- Pause/resume is intentionally process-local. If the gateway process, Docker container,
  or computer restarts, unfinished transfer queues should be started again instead of
  resumed from old local state.
- MCP file-transfer tools remain intentionally unavailable while UI transfer safety and
  audit semantics are dogfooded.

## [0.1.5] - 2026-06-05

### Added

- SSH file transfer history model for upload/download metadata, status, progress,
  checksums, and errors.
- UI-driven single-file upload over SFTP from Console.
- UI-driven single-file remote download over SFTP, with browser download after
  completion.
- Remote file/folder browser for selecting SFTP upload directories and download files
  from the local UI.
- Cancel support for pending or running UI file transfers.
- Explicit overwrite confirmation before replacing an existing remote file.
- File Transfer History tab with pagination, search, server/status/direction filters,
  live progress display, and detail dialog.

### Security

- File contents are never stored in SQLCipher. Uploads are staged in a private temporary
  directory and removed after the remote transfer finishes or fails.
- Remote downloads are staged in a private temporary file and served through the browser
  only after the transfer reaches `completed`; temporary downloads are short-lived.
- File transfer is currently exposed through the local web UI only. MCP file-transfer
  tools are intentionally not exposed in this release.

### Notes

- This is a conservative single-file MVP. Directory transfer, recursive copy, remote
  glob expansion, resumable transfers, and SSH-agent/ProxyJump based transfer transports
  are still future work.

## [0.1.4] - 2026-06-05

### Added

- Manual Console command logging for simple terminal input. Manually typed or pasted
  commands are recorded as `source = manual` without changing normal terminal behavior.
- Best-effort output capture for simple manual commands. When the shell prompt returns,
  History records captured output and marks the command `completed` or `canceled`.
- History source filters and badges for MCP and manual command records.
- `source`, `tracking_reason`, and `output_truncated` command request fields for manual
  command records.

### Security

- MCP request list/detail APIs explicitly remain scoped to MCP-origin command requests
  so manual History rows cannot leak through MCP tools.

### Notes

- Interactive commands, nested shells, heredocs, and unsafe control sequences are stored
  as `untracked` best-effort records. Arrow/history recall is stored with a placeholder
  command because the terminal does not send the recalled command text; simple recalled
  commands may still capture output when the prompt returns, while ambiguous interactive
  recalled commands are left `untracked`.
- This release does not install shell hooks, append hidden command suffixes, or infer
  shell history recall from arrow keys.

## [0.1.3] - 2026-06-04

### Added

- Existing SSH private key import with optional import-time passphrase handling.
- SSH host import from OpenSSH config files and pasted config content for prefilling
  server records.

### Changed

- Terminal-like command, output, log, and setup code blocks now share consistent
  typography.
- SSH host import avoids sending `IdentityFile` paths into server descriptions and
  reports `ProxyCommand` without returning the raw command.
- SSH config parsing follows OpenSSH-style first-value-wins behavior for matching `Host`
  blocks.
- Imported RSA private keys must be at least 2048 bits.

## [0.1.2] - 2026-06-03

### Added

- History labels for tagging command requests, filtering history by label, and cleaning
  up labels from Settings without deleting history records.
- On-demand Docker quick checks from the Servers page for current container status and
  exposed ports.

## [0.1.1] - 2026-06-02

### Added

- Manual GitHub release update check in the in-app changelog dialog.
- Bulk token permission updates for applying one rule to every server.
- Optional approval-run notes that are delivered back to the AI after approval.

### Changed

- Console side panels can collapse for narrower screens.
- Browser title now shows the MCP runtime state and active database name after unlock.
- Console server status dots now reflect live session, pending, and running state
  instead of decorative window controls.
- Database deletion now requires a second confirmation dialog with the current database
  password.

### Notes

- This release is focused on dogfooding polish after the first public RC.

## [0.1.0-rc.1] - 2026-06-02

### Added

- Local-only Docker gateway with React UI on `http://localhost:3210`.
- SQLCipher-encrypted named `.aipdb` databases with unlock, switch, import, backup,
  rename, delete, and password-change flows.
- Gateway-owned SSH key generation, public-key install commands, SSH host fingerprint
  approval, and server records.
- Token-scoped MCP command execution with `always_run`, `approval_required`, and
  `blocked` rules.
- Persistent web console sessions, live output streaming, approval dialogs, messages,
  command history, and audit logs.
- `@aipermission/mcp` package with init and operator-skill installer for common AI
  clients.
- Security controls for local-only HTTP boundaries, UI session cookies, CSRF, redaction
  rules, reusable-token opt-in, and supply-chain checks.

### Security

- SSH private keys and reusable token values stay inside the local encrypted gateway.
- API tokens are stored as hashes and shown once by default.
- Approval-required raw commands are encrypted separately so display redaction cannot
  mutate execution payloads.
- `read_console` requires `always_run` permission to avoid exposing unrelated manual
  transcripts to approval-only tokens.

### Notes

- This RC is a local developer gateway, not a remote DevOps platform.
- Do not expose the UI/API on a LAN or the public internet.
