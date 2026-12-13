<div align="center">
  <img src="frontend/public/icon.svg" width="112" alt="AIPermission logo" />
  <h1>AIPermission</h1>
  <p><strong>Local permission gateway for AI agents.</strong></p>
  <p>
    Let AI assistants operate developer-owned systems through scoped connector
    actions without giving the assistant your credentials.
  </p>
  <p>
    <a href="#quick-start">Quick Start</a>
    ·
    <a href="#mcp-setup">MCP Setup</a>
    ·
    <a href="docs/connectors.md">Connectors</a>
    ·
    <a href="docs/index.md">Documentation</a>
  </p>
  <p>
    <img alt="Local-only" src="https://img.shields.io/badge/security-local--only-064e3b" />
    <img alt="MCP" src="https://img.shields.io/badge/MCP-ready-0f766e" />
    <img alt="Docker" src="https://img.shields.io/badge/runtime-Docker-2563eb" />
    <img alt="License" src="https://img.shields.io/badge/license-AGPL--3.0--only-111827" />
  </p>
</div>

---

## Built-In Connectors

<!-- connector-overview:start -->
<strong>ClickHouse</strong> &middot; <strong>Docker</strong> &middot; <strong>Kafka / Redpanda</strong> &middot; <strong>Kubernetes</strong> <br />
<strong>Mail</strong> &middot; <strong>Postgres</strong> &middot; <strong>RabbitMQ</strong> &middot; <strong>Redis / Valkey</strong> <br />
<strong>S3</strong> &middot; <strong>SQL Server</strong> &middot; <strong>SSH</strong>
<!-- connector-overview:end -->

Every connector uses the same scoped permissions, approvals, history, and audit.
[Explore connector capabilities and setup](docs/connectors.md).

## What It Is

AIPermission is a local, single-user developer gateway. You register connector
targets, keep their credential profiles inside an encrypted local database, and
grant each AI token only the target/profile/action combinations it may use.

| You keep control of | The AI gets |
| --- | --- |
| connector credentials | scoped MCP connector actions |
| project and token visibility | only visible target/profile references |
| Disabled, Prompt, or Always rules | execution after the effective rule is checked |
| local approval decisions | bounded action results and status |
| encrypted history and audit | no raw credential values |

All built-in connectors use the same project, target, credential profile,
permission, approval, history, and audit pipeline. They are connector types
rather than separate product modes. The generated
[connector catalog](docs/connectors.md) is the canonical current list and owns
their capability summaries.

SQL Server targets support direct TCP SQL authentication, including databases
running on Windows without SSH. Postgres and SQL Server share a SQL console
with protected read-only queries and a separately authorized `execute_sql`
action for writes, migrations and routines. See
[SQL Server setup and TLS](docs/setup/sql-server.md) and
[Explicit SQL Execution](docs/setup/sql-execution.md).
SQL Server read queries require SQL Server 2012+ result-metadata inspection;
unsupported XML/variant/CLR results need an explicit scalar CAST. Use separate
least-privilege profiles for read and write workflows; write permission is not
a SQL sandbox or a guarantee of whole-script atomicity.

History and audit are encrypted, local, retention-controlled records for the
active database. They are not an immutable external audit archive: configured
retention can delete them, and deleting or replacing the local database removes
its records.

Settings shows per-token connector request storage usage, result reservations,
running work, and warnings before capacity is exhausted. Retained output counts
toward storage limits even when no action is running. Review
[capacity and retention guidance](docs/api/rest-api.md#connector-capacity-and-retention) rather than
assuming that waiting alone frees retained records.

The sidebar's **Capacity** view separately tracks live console slots, searchable
by connector, session or owner. Settings can opt into hourly cleanup with a saved
idle threshold; it is disabled by default. Cleanup closes only eligible idle
consoles, protects tracked or uncertain work, and retains history. Inactivity
does not prove that detached remote processes have stopped. Sessions with manual
terminal input remain protected until explicitly ended; prompt-shaped output
alone is not a verified process exit.

> **Local-only security boundary:** run AIPermission on your own machine and
> keep its published Docker port bound to `127.0.0.1`. It is not a remote
> multi-user service, LAN gateway, hosted control plane, or team RBAC system.
> Do not change the Compose bind to `0.0.0.0`; browser session, Host, CORS,
> and CSRF checks are defense in depth, not remote authentication.

AIPermission is pre-1.0 developer software. Read the
[project principles](docs/project-principles.md), [threat model](docs/security/threat-model.md),
and [credential boundary](docs/security/credential-boundary.md) before using it
with important systems.

Security updates cover both gateway images and the MCP client's Node.js
runtime. Use patched Node 22.24.0+, 24.24.0+, or 26.15.1+ for MCP, then restart
the client after upgrading its interpreter. See the [changelog](CHANGELOG.md)
and [native dependency inventory](docs/security/native-dependencies.md), including
the explicitly tracked SQLCipher upstream follow-up.

## Why

Without a gateway, AI-assisted operations often alternate between generated
commands and pasted terminal output, or expose broad credentials directly to an
agent. AIPermission provides a third path:

1. The developer stores credentials in the local encrypted gateway.
2. An MCP token receives explicit project and connector action permissions.
3. The AI requests a connector action with a reason.
4. The gateway blocks it, asks the developer, or runs it according to the
   current effective rule.
5. Results appear in structured History and Audit; supported runtime connectors
   also expose live local console surfaces.

Connector credentials are used only inside the gateway. They are not returned
through MCP or the normal REST API.

The [Mail connector](docs/setup/mail.md) supports personal Outlook.com/Hotmail
and Gmail browser-based OAuth, as well as account-supported app passwords and
custom IMAP/SMTP servers. Provider application registration is required for
OAuth; mailbox passwords and renewable tokens remain local to the encrypted gateway.
Mail approvals show sender, recipients, subject and the requested effect before
technical details, with read-only header verification for existing messages.

## Screenshots

![AIPermission demo: AI operates through approval-based connector access](docs/assets/demo/aipermission-demo.gif)

| Human approval | Live connector console |
| --- | --- |
| ![Approval prompt](docs/assets/screenshots/07-approval-health-snapshot.png) | ![Persistent console](docs/assets/screenshots/09-console-messages.png) |

| Token-scoped access | Auditable history |
| --- | --- |
| ![Token permissions](docs/assets/screenshots/06-tokens-create.png) | ![History detail](docs/assets/screenshots/12-history-detail.png) |

## Quick Start

Requirements:

- Docker with Docker Compose
- Patched Node.js 22.24.0+, 24.24.0+, or 26.15.1+ with npm/npx for the MCP bridge; Node.js 24.24.0 is the reviewed development toolchain

Start from a full Git checkout so version pinning and repository verification
metadata remain available:

```bash
git clone https://github.com/aipermission/aipermission.git
cd aipermission
```

Start from published images:

```bash
docker compose -f docker-compose.release.yml pull
docker compose -f docker-compose.release.yml up -d
docker compose -f docker-compose.release.yml ps
curl --fail http://localhost:3210/health
```

Or build the current source tree:

```bash
docker compose up -d --build
docker compose ps
curl --fail http://localhost:3210/health
```

Open:

```txt
http://localhost:3210
```

Both Compose files publish only to `127.0.0.1`. The backend is not exposed as
a separate host port. To use another local UI port:

```bash
AIPERMISSION_FRONTEND_PORT=3212 docker compose up -d --build
```

The release Compose file defaults to the version shipped in the checkout, so
these commands work unchanged in POSIX shells, PowerShell, and Command Prompt.
To run a different release, set `AIPERMISSION_VERSION` in your shell first.
Avoid opting into mutable `latest` when you need reproducible upgrades or
rollback.

```bash
export AIPERMISSION_VERSION=VERSION
docker compose -f docker-compose.release.yml up -d
```

Containers use the `unless-stopped` restart policy. See
[Docker Runtime](docs/setup/docker-runtime.md) for Windows line endings, host
services, logs, and recovery guidance.

Published container images are currently built and validated for Linux AMD64.
ARM64 hosts may use platform emulation or build from source, but native ARM64
images are not yet part of the supported release matrix. If startup or health
verification fails, inspect the first bounded log sample before changing the
gateway bind or deleting local data:

```bash
docker compose -f docker-compose.release.yml logs --tail=100
```

### First Setup

1. Create and unlock an encrypted local database.
2. Create or select a Project.
3. For SSH, generate or import a key in Credentials first. For target-bound
   credentials such as PostgreSQL, start in Connectors.
4. In Connectors, create the target together with its first profile. Add
   additional profiles to an existing target in Credentials.
5. Test the connector.
6. Create an MCP token.
7. Enable the projects that token may discover.
8. Grant target/profile/action rules.
9. Configure the token in the AI client.
10. Start MCP from the sidebar.

Projects organize one developer's local workspace; they are not team tenancy.
See [Projects](docs/projects.md). Project Vault is a separate project-scoped
secret inventory and exact-session application flow; see
[Project Vault](docs/project-vault.md).

## MCP Setup

Install the official MCP bridge into a supported client:

```bash
npx -y @aipermission/mcp@VERSION setup \
  --provider codex \
  --scope user \
  --name aipermission
```

The setup command asks for the API token with a hidden prompt, writes a config
pinned to the package version that created it, and installs the native operator
skill. Restart the AI client after installation.

Validate both paths without printing the token:

```bash
npx -y @aipermission/mcp@VERSION doctor --client codex --scope user
```

Supported client presets and source-development setup are documented in
[MCP Client Setup](docs/setup/mcp-client-setup.md). The MCP tool contract is
documented in [MCP Tools](docs/api/mcp-tools.md).

For SSH file uploads, the Linux MCP bridge can stream a client-local file
from the current MCP workspace (or explicitly configured directories) through
the same token and approval
pipeline. See [MCP file upload](docs/api/mcp-tools.md#mcp-file-upload).

Replace `VERSION` with the exact published version you intend to pin.
When reading a development branch, use the matching local package build instead
of copying a placeholder command.

## Execution Rules

Each token/target/profile/action permission resolves to one backend rule:

- `blocked`: execution is denied
- `approval_required`: a pending request appears in the local UI
- `always_run`: execution starts after current token, project, target,
  credential, and action checks pass

The UI presents these as Disabled, Prompt, and Always where appropriate. Use
Prompt for real systems until the workflow is trusted. Temporary permissions
can expire automatically. The global MCP Started/Stopped switch is an
additional runtime boundary; saved Always rules do not bypass a stopped MCP
gateway.

Pending approvals carry a context snapshot. Relevant token, permission,
connector, target, credential, dependency, or action changes make the request
stale and require a fresh approval. See
[MCP Permission Flow](docs/architecture/mcp-permission-flow.md).

## Security Model

Important boundaries:

- Runtime data is stored in a SQLCipher-encrypted local SQLite database.
- Connector-profile credentials stay gateway-owned and are not exposed as
  credential data to the AI client. Permitted target output remains untrusted;
  see the [credential boundary](docs/security/credential-boundary.md) for the
  exact class-specific response and redaction contract.
- MCP clients authenticate with scoped API tokens, not connector credentials.
- Web mutations require the unlocked local browser session and CSRF checks.
- Lock/session invalidation hides cached unlocked views in active same-origin
  tabs. Focus and bounded status checks reconcile other clients; browser
  notifications cannot unlock a database or grant authorization.
- Connector outputs, command text, mail content, paths, and notes are untrusted
  data and may contain secrets. Use a scoped reader token for
  [mail monitoring](docs/setup/mail.md#scheduling); content warnings do not
  replace action permissions or isolate an AI client's other tools.
- Gateway-held credentials and correctly declared sensitive fields use a
  mandatory boundary; pattern matching for arbitrary output remains
  best-effort. Disabling optional pattern rules does not disable the mandatory
  credential boundary. See the
  [redaction guarantee matrix](docs/security/credential-boundary.md#redaction-guarantee-matrix),
  and do not intentionally print credentials into action output or console
  transcripts.
- Always is for intentional trusted automation, not a substitute for least
  privilege.
- Resource identifiers are exact action data, not display labels. Do not trim,
  truncate or repair a returned name before a later operation. Connector
  contracts reject identities that cannot cross their action boundary losslessly;
  see the [MCP connector boundaries](docs/api/mcp-tools.md).
- A timeout or lost reply after dispatch is not proof of failure. Preserve the
  original request and idempotency key, and reconcile `outcome_unknown` before
  another external attempt; see the
  [operator retry guidance](docs/skills/aipermission-operator/SKILL.md#discovery).
- Downloaded encrypted database backups remain sensitive and require a strong
  database password. Changing the active database password does not re-encrypt
  existing snapshots or backups; review old copies separately if a password
  was compromised. See [encrypted storage](docs/security/storage-encryption.md).
- The unlocked backend process and trusted browser profile are part of the
  local security boundary.

Canonical detail:

- [Security Policy](SECURITY.md)
- [Threat Model](docs/security/threat-model.md)
- [Credential Boundary](docs/security/credential-boundary.md)
- [Storage Encryption](docs/security/storage-encryption.md)
- [Backup And Restore](docs/security/backup-restore.md)
- [Native Dependencies](docs/security/native-dependencies.md)

## Backup And Migration

The UI can download and import encrypted `.aipdb` database files. The optional
self-hosted AIPermission Backup provider stores versioned encrypted database
streams without receiving the database password or encryption key. See
[AIPermission Backup](docs/providers/aipermission-backup.md).
Recovery-grade database and transfer downloads require a browser with a native
streaming Save dialog so the UI never buffers an unknown-size encrypted
artifact in memory. Other bounded downloads can use the response-stream
fallback, which buffers at most 64 MiB. Browsers without response streaming
cannot safely download through this UI.

Version 0.2.0 established the connector-native database baseline. Important
0.1.x preview data can be imported with the local one-time migration helper;
the normal gateway intentionally carries no pre-0.2 compatibility shim. See
[Database Migration](docs/setup/database-migration.md).

## Development

Install the independently locked repository verification, frontend, and MCP
packages, then run the standard gates:

```bash
npm ci --prefix scripts --workspaces=false
npm ci --prefix frontend --workspaces=false
npm ci --prefix packages/mcp --workspaces=false
make -f Makefile test
make -f Makefile build
make -f Makefile audit
```

The package-local lockfiles are canonical. Do not run `npm install` at the
repository root or create a root `package-lock.json`.

Full release validation:

```bash
make -f Makefile release-check
```

Useful package checks:

```bash
npm --prefix frontend run lint
npm --prefix frontend run format:check
npm --prefix frontend run test:coverage
npm --prefix frontend run test:e2e
npm --prefix packages/mcp run build
```

Read [CONTRIBUTING](CONTRIBUTING.md) and
[Development Testing](docs/development/testing.md) before opening a pull
request. Releases use [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md).

## Developing Connectors

A normal connector adds:

- `backend/internal/connectors/<kind>/`
- `frontend/src/connectors/templates/<kind>/`
- connector metadata, docs, and tests

It must use the generic connector pipeline rather than adding its own
permission, approval, history, audit, or MCP tool family. Runtime-backed
capabilities require reviewed shared adapter contracts.

The complete contract, isolation rules, required frontend slots, credential
schema requirements, and test checklist live in
[Add A Connector](docs/development/add-a-connector.md).

## Documentation

S3 operations preserve exact object keys; see the [S3 transfer identity and
mapping limits](docs/setup/s3.md#object-browser-and-transfers).

[docs/index.md](docs/index.md) is the canonical navigation and ownership index.
Use it for architecture, setup, security, API, connector, operator, and
maintainer documentation.

## Project Status

AIPermission is pre-1.0, local-only developer software. Breaking changes may be
made when they remove technical debt or strengthen the security model, and are
documented in release notes. Only the latest tagged stable release receives
security fixes.

The public roadmap is in [docs/ROADMAP.md](docs/ROADMAP.md).

For a reproducible bug, open a [bug report](.github/ISSUE_TEMPLATE/bug_report.yml).
For a security-sensitive finding, use the private reporting instructions in
[SECURITY.md](SECURITY.md), not a public issue. Design proposals can start in
[GitHub Discussions](https://github.com/aipermission/aipermission/discussions).

## License

AIPermission is licensed under AGPL-3.0-only from v0.1.14 onward. See
[LICENSE](LICENSE).

Versions through v0.1.13 remain available under their original MIT license.
Commercial use is allowed under AGPL terms; forks must not imply endorsement by
the official AIPermission project.
