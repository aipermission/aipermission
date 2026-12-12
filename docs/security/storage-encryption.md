# Storage Encryption

aipermission uses two storage protection layers:

1. Full SQLite database encryption with SQLCipher.
2. Field-level secret payload encryption through the gateway vault.

On supported Unix platforms, both native and container runtimes start with a
private file-creation mask. A newly created database directory is restricted to
`0700`. Existing parent-directory permissions are never changed implicitly;
group- or other-writable parents are rejected. The main SQLCipher file plus
WAL/SHM/journal sidecars are restricted to `0600` when opened. This limits local
ciphertext copying; it does not replace a strong database password.

Project Vault values use both layers. Each value is encrypted with associated
data bound to the workspace, item id, and value revision so ciphertext cannot be
silently moved to a different item or revision. Metadata lists never decrypt
values; explicit local reveal and approved session application are the only
decryption paths.

Other persistent gateway secrets use a versioned AES-256-GCM record envelope.
Its authenticated associated data binds the ciphertext to the workspace,
secret domain, database record id, and encrypted field. Connector credentials,
connector credential resources such as SSH private keys, reusable API token
values, prepared connector actions, encrypted command bodies, and backup
provider credentials therefore fail authentication if ciphertext is copied to
another record, field, domain, or workspace.

When an existing supported database is unlocked for the first time after this
format is introduced, the gateway verifies current envelopes and rewrites
legacy field ciphertext in one database transaction. The completion marker is
committed only after every encrypted record succeeds. A malformed record,
unknown envelope version, authentication failure, or write failure rolls back
the complete rewrite and fails unlock instead of leaving a partly migrated
secret store. Records are traversed by increasing primary key and only one
ciphertext is held for migration at a time, so unlock memory use is bounded by
the largest supported record rather than total encrypted history size. Current
execution paths accept only the versioned record format; legacy decoding is
restricted to this explicit migration boundary.

The completion marker is paired with an authenticated storage-binding
sentinel. Unlock verifies that sentinel even when no rewrite is needed, so a
copied marker cannot bypass workspace/domain/record binding checks. Databases
that already carry the envelope marker must also carry their embedded
workspace UUID and gateway secret; the runtime does not silently replace
either identity from process configuration.

Connector action request identities are HMAC tags derived from the embedded
gateway secret and workspace UUID. The stored tag cannot be used as a plain
SHA-256 oracle for guessing request input. It remains stable when the operator
changes the SQLCipher database password, while a different workspace derives a
different key. The schema migration invalidates legacy unkeyed request digests
and removes legacy replay tombstones instead of treating them as authenticated
identities.

## Current Model

The SQLite file is encrypted with SQLCipher 4.16.0 through a pinned Go wrapper
and the OpenSSL 3 provider. The backend does not open it automatically at
startup; the web UI first checks unlock status. A committed database generated
by the previous 4.4.2 runtime verifies that existing SQLCipher 4 files remain
readable before a native runtime update is accepted.

The database password is escaped before it is passed to SQLCipher PRAGMA key/rekey handling. Regression tests cover quotes and semicolons so user-entered password text cannot change SQL parsing.

New database passwords and password-change destinations must be passphrases,
not SQLCipher raw-key notation. The pinned runtime recognizes `x'<hex>'`
(case-insensitive `x`) with 64, 96, or 160 hex characters as direct key material
rather than a PBKDF2 passphrase. All three forms are rejected for new password
selection and remote-backup enablement. Existing raw-key databases remain
readable through unlock/import; an operator can change their password to a
normal passphrase before enabling remote backup. No key text is converted or
rewritten silently. Encrypted-page regression tests verify this compatibility
and the subsequent password change.

Backend tests also assert the inventoried SQLCipher runtime is active, the
configured 4096-byte cipher page size and 256,000 PBKDF2-HMAC-SHA512 iterations
are applied for passphrase-based databases, HMAC-SHA512 page authentication is active, and SQLite foreign keys
are enabled on encrypted connections. Dependency updates are
watched with `govulncheck` and Dependabot, while the embedded native runtime is
tracked under the [native dependency inventory](native-dependencies.md).

Schema migrations never rewrite the only database copy. Before opening a
supported older schema, the gateway creates an encrypted sibling file named
`<database>.pre-migration-v<version>.aipdb` with owner-only permissions. It uses
the same database password and remains available if the migration fails.
Repeated attempts from the same schema atomically replace this one recovery
slot instead of retaining an unbounded series of full database copies. A
completed pending snapshot replaces the previous slot only after creation
succeeds. To recover, stop the gateway, preserve the failed database, rename
the pre-migration snapshot to a normal `.aipdb` filename, and open it with a
gateway version that supports the snapshot schema. A successful upgrade does
not delete this rollback copy automatically; remove it only after the new
database has been verified or retain it as an encrypted recovery artifact.

Startup cleanup only removes stale scratch files in the reserved
`.aipermission-temp` directories after 24 hours. Older installations may
leave hidden temporary files beside databases. Verify ownership and recovery
needs before manually removing any such files; a filename alone is ambiguous.

Databases created with non-default SQLCipher 4 parameters are not guessed open:
the same symptom can mean a wrong password, corruption, or custom cipher/KDF
settings. Open such a file with the exact legacy runtime and parameters that
created it, export or normalize it to the documented SQLCipher 4 defaults, then
import the normalized encrypted copy. Preserve the original file first. The
gateway intentionally has no UI switch that weakens or probes cipher settings.

If no database exists, the first screen shows:

- Create Database
- Import Database

Create Database asks the user to set a local database password:

- password and confirmation are collected in two inputs
- new passwords must contain at least 14 Unicode code points and include ASCII uppercase letters, lowercase letters, and numbers
- the password is never returned in backend responses
- the password is not an API token or a separate backup password
- the password is not stored as persistent plaintext
- the password cannot be recovered if forgotten

If databases exist, the login screen asks the user to choose a database first. This allows separate encrypted local databases for different projects.

For an encrypted database, the tabs are:

- Unlock Database
- New Database
- Import Database

Unlock Database requires the selected database password. New Database creates a separate named encrypted database and does not delete or archive the current one. Import Database imports a user-selected SQLCipher-encrypted `.aipdb` or `.db` file as a named local database.

The configured default database filename does not require a `.db` extension;
named catalog databases use `.db`. Rename journals apply the same canonical
catalog-directory, symlink, exact-artifact and 64-artifact checks before any
move and during restart recovery. Filename characters are matched literally
when collecting sidecars and retained migration snapshots. Interrupted moves
restore the source artifact set; a durable completion marker keeps the target
authoritative.

Plain SQLite files are intentionally unsupported. If a plaintext SQLite file is detected in the data directory or uploaded during import, the backend rejects it instead of converting it or keeping plaintext backup files.

Until unlock succeeds, server, token, key, console, history, and MCP endpoints are unavailable.

Unlock is process-level state. Closing the browser tab does not lock the backend. This allows MCP/AI work to continue while the browser is closed.

The browser's local connector-action retry ledger is separate from secret
storage. It uses IndexedDB transactions so concurrent tabs reserve one retry
identity for the same logical request. Request signatures are HMACed with a
non-extractable origin-local WebCrypto key; raw action input is never written to
the ledger. The scope is an opaque per-database-installation identity stored
inside the encrypted database. Import and remote restore rotate that identity,
preventing an unresolved browser retry from one installation from being reused
against a restored copy. A legacy localStorage retry ledger fails closed until
the operator explicitly reconciles or resets it in Settings. Browser runtimes
also fail closed when IndexedDB or its non-extractable signing key is missing or
corrupt. Reconciliation compares the complete idempotency key and record
revision so a stale tab cannot remove a newer in-flight identity. The ledger is
bounded across both one workspace and the browser origin. Completed scopes
release their signing keys automatically. Short-lived signing reservations keep
a key alive while another tab prepares a request, so cleanup cannot invalidate
an in-flight signature.

Web REST calls use a local HttpOnly browser session cookie after unlock. If that cookie is missing or expired while the backend process still has the database open, the UI returns to the unlock form and asks for the same database password to issue a new cookie. The database password is not used as an API bearer token.

The backend can keep multiple named databases unlocked as live workspaces in the same process. The UI `Switch` action does not ask for a password when the target database is already unlocked, and it does not close the previous workspace. MCP commands, console sessions, and request polling in other unlocked workspaces continue running.

One encrypted database file can be owned by only one live AIPermission process.
Unlock returns a conflict while another process owns that file. Rename, delete,
catalog recovery, and legacy migration use the same cross-process ownership
boundary rather than modifying files opened by another gateway.

If the target database is not unlocked yet, the Switch dialog asks for that database password, opens the workspace, and makes it the active UI context.

The database password is required again when:

- the backend/container restarts
- the target named database has not been unlocked in this process
- the browser session cookie is missing or expired
- the user explicitly locks the current database or all databases

If more than one database is unlocked, the UI asks whether to lock the current database or all databases. Lock current closes only the active workspace and promotes another unlocked workspace if available. Lock all closes every unlocked workspace and stops MCP/API commands until a database is unlocked again. Switch is not a lock operation and must not interrupt running AI work.

## Change Password

Settings rekeys the active database with SQLCipher `rekey`.

- the current password must be verified first
- the new password must contain at least 14 Unicode code points and include ASCII uppercase letters, lowercase letters, and numbers
- the operation applies only to the active unlocked database
- the current backend process remains unlocked
- after container restart or Lock Database, the new password is required

Previously downloaded `.aipdb` backups keep the password they had when created. Backups downloaded after Change Password use the new password.
This also applies to remote backup versions and sibling
`<database>.pre-migration-v<version>.aipdb` recovery snapshots. Change Password
does not rewrite or delete any of these independent copies; Settings warns
before rekeying. Preserve the original password for retained recovery copies.
If rotating because the old password may be compromised, inventory and remove
or independently re-encrypt those copies, including remote/offline backups,
after verifying a replacement recovery set. Removing a file does not guarantee
physical erasure from snapshots, SSD storage or other backup systems.

## Delete Database

Settings can delete a named local database. Deletion is intentionally a two-step
operation:

- the UI shows the selected database name for review
- the user must enter the current database password
- the backend verifies that password against the selected SQLCipher database
  before deleting the local file

Once workers have stopped, deletion also claims recorded transfer files
in the selected workspace's staging directory. The delete journal uses
hard links to identify those exact files without copying their contents.
Keep staging and databases on the same hard-link-capable filesystem;
failure to pin a present file stops deletion before moving the database.
Rollback leaves the original downloads intact. After commit, interrupted
cleanup is retried during catalog recovery and skips replaced files.
Locking alone does not delete downloads.

This is local destructive cleanup only. It does not connect to connector
targets, remove remote SSH `authorized_keys` lines, or revoke credentials
outside the local database file.

## Forgotten Password

If the database password is forgotten, the encrypted SQLite file cannot be opened. This is the expected security behavior and does not create a vulnerability.

The user loses:

- local connector targets and credential profiles
- API tokens
- command/session history
- gateway-stored SSH private keys
- message queue records

Unified history, audit logs, closed console sessions, and consumed messages can
also be cleaned by configurable retention settings. History retention covers
connector action requests, live-console command rows, file transfer metadata,
and the normalized history projection. Connector action data can include
bounded fetched mail bodies and encrypted outbound approval payloads; those
values also travel with encrypted `.aipdb` backups until retention cleanup.
Retention values are stored inside the encrypted database; `0` disables
automatic cleanup for that category.

Connector targets are not changed. For SSH targets, existing public key lines
may remain in remote `authorized_keys` files; the user can remove them manually
or create and install a new aipermission key.

## Backup Relationship

The active backup model is a `.aipdb` file:

- the file is a SQLCipher encrypted SQLite database
- there is no separate backup password
- import requires the database password
- the backup opens with the database password used at download time

The gateway vault derives its AES-GCM key from the gateway secret with HKDF-SHA256. The HKDF salt is public domain-separation data, not a second secret. The gateway vault secret is also stored in encrypted DB settings, so a single `.aipdb` file is enough to restore encrypted connector credentials on another machine. Record-bound associated data is derived from database identity and contains no additional secret.

The same `.aipdb` relationship applies to Project Vault values. Restoring the
encrypted database restores their ciphertext, metadata, revisions, and the
gateway material needed to decrypt them after the correct database password is
provided.

Important: the gateway vault secret is sensitive. If it is lost, vault-encrypted payloads cannot be decrypted. If it is exposed together with database contents while the database password is known, vault-protected SSH key and reusable token payloads should be treated as compromised.

`AIPERMISSION_GATEWAY_SECRET` may be omitted. In that default mode, the visible local-development placeholder is replaced at startup by a generated high-entropy secret stored in the local data directory with owner-only permissions.

The generated `gateway.secret` file is replaced atomically and kept at owner-only permissions. Startup fails closed when an existing file is empty, too short, a symlink, or not a regular file; it never replaces an invalid existing secret with newly generated material. Existing custom secrets of at least 32 characters remain supported so upgrades do not rotate gateway encryption material.

SSH host key pins are not part of the SQLCipher database. They live in the local `known_hosts` file under the data path and contain host key metadata only, not SSH private keys. A `.aipdb` backup restores gateway credentials and settings, but host key trust still belongs to the local machine that approved it.

## Product Decision

Token values are shown once by default. Tokens may also have an `expires_at`
timestamp for temporary MCP access. Token action permission grants can also have
an `expires_at` timestamp for temporary maintenance windows. When reusable token
copy is disabled, newly created token values are not stored for later copying;
authentication still uses SHA256 hashes of high-entropy random token values.
The create path reads this policy inside the same audited database transaction
that inserts the token, so a concurrent disable either prevents reusable
storage or commits afterward and clears it.

If the user enables reusable token copy for local convenience, token values created after that point are stored in encrypted `token_value` form through the gateway vault and can be copied again from the UI. Disabling the setting clears stored reusable token values. Token hashes remain for authentication, but token values cannot be recovered after clearing.
