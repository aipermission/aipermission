# Release Checklist

Run this before publishing a public release candidate.

Shortcut:

```bash
make -f Makefile release-check
```

Set a new release version through the canonical manifest before writing the
matching changelog entry and in-app release note, then verify all metadata:

```bash
npm run version:set -- X.Y.Z
npm run version:check
```

## Backend

```bash
cd backend
go test ./...
go test -race ./...
go vet ./...
govulncheck ./...
```

From the repository root, also run the deterministic recovery and bounded fuzz
gates (both are included in `make -f Makefile release-check`):

```bash
make recovery-drill
make bounded-fuzz
```

## Frontend

```bash
cd frontend
npm test
npm run test:coverage
npm run build
npm run test:e2e
npm run test:e2e:real
npm audit --omit=dev --audit-level=moderate
```

## MCP Package

```bash
cd packages/mcp
npm test
npm run build
npm audit --omit=dev --audit-level=moderate
npm pack --dry-run
```

## NPM Placeholder Package

```bash
cd packages/npm-placeholder
npm pack --dry-run
```

## Supply Chain

- Read back the live [repository security settings](docs/maintainers/operations.md#repository-security-settings):
  required checks, push protection, private reporting, Dependabot security PRs,
  and the selected-action/SHA policy. Workflow YAML alone does not enable them.
- Confirm `CHANGELOG.md` includes the release notes for the tag being published.
- Confirm `release-manifest.json`, frontend metadata, MCP metadata, and the
  latest changelog entries pass `npm run version:check`.
- Review the native dependency inventory and upstream native-code advisories;
  `govulncheck` alone is not complete coverage for embedded C code.
- Confirm Dependabot is enabled for Go, npm, Docker, and GitHub Actions.
- Confirm CodeQL is enabled for Go and JavaScript.
- Confirm CI secret scanning passes.
- Confirm the blocking HIGH/CRITICAL container image scans pass.
- Confirm GitHub Actions are SHA-pinned and workflow permissions are minimal.
- Confirm Docker base images are digest-pinned.
- Confirm published GHCR image digests have BuildKit SBOM/provenance attestations
  and a keyless Cosign signature from `publish-images.yml`.
- Only the highest stable remote Git tag can advance `latest`. A retry of
  an older tag can finish immutable tags but must not move `latest`. If the
  previous digest pair cannot be matched to one of the newest 16 stable
  version tags, inspect both images before manual reconciliation. Roll back
  installations with an explicit version, not by rerunning an old workflow.
- Prefer the `Publish MCP Package` workflow with npm provenance for public releases.
- Require npm 2FA for package publishing/settings in the `aipermission` npm organization.
- Keep `@aipermission/mcp` as the real package and `aipermission` as the unscoped placeholder.
- Confirm `packages/mcp/package.json` `mcpName` matches `packages/mcp/server.json`.
- Confirm the bundled MCP operator skill matches `docs/skills/aipermission-operator/SKILL.md`.
- After the first public tag, do not edit baseline migration 1; add schema changes as migration 2+.

Manual early publish commands:

```bash
cd packages/mcp
npm publish --access public --provenance

cd ../npm-placeholder
npm publish
```

Verify a published container signature with the release tag or digest:

```bash
cosign verify ghcr.io/aipermission/aipermission-backend:vX.Y.Z \
  --certificate-identity-regexp '^https://github.com/aipermission/aipermission/.github/workflows/publish-images.yml@refs/tags/v' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

## Manual Smoke

- Start the local stack with `docker compose up -d --build`.
- Create or unlock an encrypted database.
- Capture fresh screenshots after final visual polish: unlock screen, dashboard, console approval dialog, tokens permissions, settings/security, history/audit.
- Create an SSH key and confirm the install command copies correctly.
- Add an SSH connector target and run the SSH connection test.
- Approve the first SSH host fingerprint after verifying it from a trusted source.
- Create a token and grant one connector target/action permission.
- Run one `approval_required` MCP command and approve it from Console.
- Run one `always_run` MCP command and confirm live Console output appears.
- Check the History page for the executed command and confirm the Audit Logs page shows the persisted audit entries from the encrypted database.
- Download a `.aipdb` backup and import it into a new named database.

## Security Review

- For an urgent security release, follow
  [Maintainer Operations And Recovery](docs/maintainers/operations.md) and keep
  exploit details inside a private GitHub Security Advisory until disclosure.
- Confirm Docker ports are bound to `127.0.0.1` and no Compose override publishes the UI/API on `0.0.0.0` or a LAN interface.
- Confirm `AIPERMISSION_BACKEND_HOST=0.0.0.0` fails startup with a local-only error.
- Confirm frontend nginx returns 403 for non-local Host headers.
- Confirm browser-like mutating requests without allowed `Origin` or `Referer` are rejected.
- Confirm docs describe AIPermission as local-only, not LAN-shareable, not remotely hostable, and not a DevOps platform.
- Run `node scripts/secret-scan.js`. Do not track credentials, local databases,
  private environment files, or SSH private keys. The only permitted `.aipdb`
  files are the following required synthetic compatibility fixtures. Both must
  match the SHA-256 values pinned by that command:
  - `backend/internal/db/testdata/sqlcipher-4.4.2.aipdb`
  - `backend/internal/db/testdata/aipermission-schema13-sqlcipher-4.4.2.aipdb`
- Confirm command examples do not print secrets by default.

## Public Repository Polish

- Confirm README screenshots use the final theme and current UI.
- Confirm `CHANGELOG.md` is updated for the release tag.
- Confirm root docs and `docs/` agree on current endpoints, ports, local-only boundary, and package names.
- If this is the first public tag and migration history was churned during private development, collapse/shrink migrations before tagging so first users start from a clean schema baseline.
- Publish `@aipermission/mcp` with the intended version.
- Publish or republish the unscoped `aipermission` placeholder with a new version after npm's unpublish cooldown if needed.
- Create initial GitHub labels: `security review`, `mcp client`, `docs`, `screenshots`, `dogfooding`, `good first issue`, `local-only`, `question`.
