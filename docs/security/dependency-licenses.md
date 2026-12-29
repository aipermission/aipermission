# Dependency License Metadata Inventory

The remaining unreleased frontend refresh records Lucide1.96.0 (ISC),
TypeScript ESLint8.77.0, Globals17.15.1 and jsdom27.4.0 (MIT), including
jsdom's replacement CSS/encoding dependencies and their exact registry
integrities. The reviewed inventory retains all Go/native evidence and the
38 historical gaps. Lint rules, browser support and quality budgets are
unchanged; test-environment and icon compatibility are qualified separately.

The unreleased sanitizer refresh pins DOMPurify3.5.2 with the unchanged
MPL-2.0 OR Apache-2.0 declaration and reviewed registry integrity. The shared
Monaco sanitizer replacement remains in force. A bounded shadow-root regression
checks one sanitization visit per level and removal of every event handler;
the dependency-floor test prevents reverting below the reviewed patch. These
checks do not enable additional HTML capabilities or establish legal clearance.

The unreleased MCP development-tooling refresh records ESLint10.17.0,
Globals17.15.1 and Prettier3.10.3 with their unchanged MIT declarations and
exact lock identities. The runtime dependency graph and supported Node floors
are unchanged. Updating the reviewed source/npm metadata alongside the lock
also keeps whole-repository driver identity and coverage checks meaningful.

Unreleased maintenance records shell parser `mvdan.cc/sh/v3` 3.15.0 with
named BSD license evidence. Earlier Go checksums, the patched MSSQL driver's
exact upstream identities and all38 historical evidence gaps are preserved.
The gateway uses syntax/literal parsing, not the upstream shell interpreter;
heredoc and non-executing expansion regressions are qualified separately from
this metadata review. No legal compatibility assertion is made.

Release 0.2.81 also refreshes the MCP SDK's compatible transitive Hono lock to
4.13.28 for [GHSA-fchq-xxfc-3c5m](https://github.com/advisories/GHSA-fchq-xxfc-3c5m).
Its MIT declaration and SDK range are unchanged, with no dependency override.
This AWS Lambda adapter advisory is not evidence that the stdio bridge
exposes that adapter; the patched dependency is still preferred.

Release 0.2.81 advances x/net to 0.64.0 for
[GO-2026-7051](https://pkg.go.dev/vuln/GO-2026-7051), including its required
x/crypto 0.60.0 dependency. Named BSD license and patent evidence is collected
for both exact modules without dropping earlier checksum evidence or changing
the 38 historical owner-review gaps. Protocol tests and final binary scans
remain required independently of this metadata review.

The December 2026 untagged maintenance records x/net 0.63.0 with named BSD
license and patent evidence, preserving the locally patched MSSQL driver's
upstream checksum proof and all 38 exact historical evidence gaps. This
metadata review does not replace the published 0.2.80 artifacts or assert
legal compatibility; protocol and security qualification remain separate.

The MCP development refresh records Globals 17.15.0 and Prettier 3.10.2 with
unchanged MIT declarations and exact registry integrity. Runtime dependencies,
supported Node.js floors and published npm artifacts are unchanged.

The frontend refresh records DOMPurify 3.5.1 (MPL-2.0 OR Apache-2.0), Lucide
1.87.0 (ISC), Tailwind Merge 3.7.3, user-event 14.6.14, Globals 17.15.0,
Prettier 3.10.2 and jsx-a11y-x 0.2.1 (MIT), and Playwright 1.65.2 (Apache-2.0).
The accessibility plugin replaces its minimatch 10 dependency with picomatch
4.0.7 (MIT); no override or quality-floor relaxation is used. Sanitizer and
Monaco replacement regressions remain required, separately from metadata review.

The frontend's separate ESLint matcher copy is also refreshed to minimatch
11.0.10 for [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w).
Its existing compatible range and BlueOak-1.0.0 declaration are retained;
this development-only lock update does not change application permissions.

The untagged post-0.2.80 maintenance refresh records MCP Undici 8.14.0 and
development-only ESLint 10.16.0 with unchanged MIT declarations, plus the
compatible lint-tooling lockfile dependencies. Exact registry identities are
reviewed; existing Go/native evidence and the 38 historical gaps are preserved.
This source update does not replace the published 0.2.80 npm package or assert
legal compatibility or vulnerability clearance.

The same batch records frontend Lucide 1.83.0 (ISC), development-only
ESLint 10.16.0 (MIT) and their compatible lint-tooling dependency metadata.
React peer compatibility, existing icon imports and unchanged lint rules are
verified separately; no permission, connector or database contract changes.

The untagged post-0.2.79 maintenance refresh records Kafka kmsg 1.15.1 with
named BSD license evidence. Existing Go source checksums, patched MSSQL driver
identity, native evidence and the 38 acknowledged historical gaps are preserved.
This records dependency metadata, not legal compatibility or vulnerability
clearance.

The same maintenance batch records MCP Undici 8.13.0 with its unchanged MIT
declaration and exact registry integrity. Existing timeout, dispatcher disposal
and stdio artifact checks remain required; the published 0.2.79 npm package is
not replaced by this untagged source update.

The frontend refresh records DOMPurify 3.4.18 (MPL-2.0 OR Apache-2.0),
Lucide 1.77.0 (ISC), React Router 8.5.2, Tailwind Merge 3.7.1, user-event
14.6.13 and TypeScript ESLint 8.73.0 (MIT), and Playwright 1.65.1
(Apache-2.0). The parser's compatible minimatch 11 dependency retains its
BlueOak-1.0.0 declaration. The Monaco sanitizer bridge and existing quality
floors remain unchanged; this records artifact identity, not legal clearance.

The same untagged batch pins Gorilla WebSocket to upstream fix commit
`d67f41855da42d7bccd9ef050c49f7e54e783b95` for
[GO-2026-6278](https://pkg.go.dev/vuln/GO-2026-6278). Client frame masking uses
`crypto/rand` instead of `math/rand`; named BSD evidence and exact Go module
checksums are recorded. This dependency update does not change gateway origin,
session or authorization rules. Existing historical evidence gaps remain open.

Release 0.2.79 records pgx 5.13.0 and puddle 2.2.3 with named MIT evidence,
and MCP Hono 4.13.19 with its unchanged MIT declaration. It also records frontend
Lucide 1.72.0 (ISC), user-event 14.6.10, TypeScript ESLint 8.72.2, jscpd 5.4.3,
Vite 6.4.6 and Prettier 3.10.1 (MIT), plus fake-indexeddb 6.2.8 (Apache-2.0).
MCP's development Prettier uses the same reviewed patch. Exact npm integrity
and Go source checksums are captured; existing native evidence, patched MSSQL
ownership and the 38 acknowledged historical gaps remain unchanged. This is
metadata review, not legal compatibility or vulnerability clearance.

The same release records development-only ESLint 10.15.0 (MIT), config-array
0.23.6 (Apache-2.0), minimatch 11.0.8 and nonrecursive-glob-match 1.1.0
(BlueOak-1.0.0). These resolve within upstream dependency ranges; no override
forces minimatch 11 into frontend TypeScript or accessibility consumers that
still require version 10. Their development-only advisory remains open until
compatible fixes are available. Neither linter is shipped in the MCP artifact.

Release 0.2.78 records SCRAM 1.4.0 and removes its obsolete
`xdg-go/pbkdf2` dependency. SCRAM's named license hash is unchanged. Reviewed
upstream MSSQL snapshot checksums remain present even though `go mod tidy`
omits the replaced module; the patched-driver integrity check is not relaxed.
Other evidence and the 38 acknowledged historical gaps remain preserved.

The same batch records frontend Lucide 1.70.0 (ISC), Playwright 1.65.0
(Apache-2.0), Tailwind 4.3.5 (MIT) and Globals 17.14.0 (MIT), with Globals also
updated in MCP development tooling. The resolved CSS/native transitive packages
retain their declared license families, including Lightning CSS MPL-2.0.

[`dependency-licenses.json`](dependency-licenses.json) records dependency
identities, declared npm licenses, and available offline Go license-file
evidence. It is a reviewed metadata baseline, not a legal compliance decision,
license classifier, or assertion of SPDX compatibility. Independent maintainer
review is required before integrating the initial capture.

## Sources and Artifact Identity

The 0.2.77 action-timeout correction pins Undici 8.12.4 (MIT) for the MCP
runtime. Its own fetch, Request, Headers and Agent APIs are used together;
Node's bundled dispatcher interface is not mixed with this major version.
Explicit finite header/body budgets honor the shared action deadline, and the
dispatcher is destroyed when the MCP session closes. Lock identity and npm
metadata are recorded; existing Go/native evidence and historical gaps are
unchanged. This metadata review is not a legal compatibility assertion.

The 0.2.76 security update records Brotli 1.2.7 for
[GO-2026-6888](https://pkg.go.dev/vuln/GO-2026-6888). The new module checksums
are captured, and the named MIT and bundled flate BSD license-file hashes match
the previous version. Existing evidence and the 38 acknowledged historical
gaps remain unchanged. This metadata review is not a legal determination or
a substitute for the separate vulnerability and protocol-conformance gates.

The inventory covers the canonical frontend, MCP, and repository-tooling npm
lockfiles, their package manifests, `backend/go.mod`, `backend/go.sum`, and
[`native-dependencies.json`](native-dependencies.json). Exact SHA-256 source
hashes deliberately make even formatting changes require a baseline review.
No installed npm dependency tree is used.

The untagged post-0.2.75 tooling refresh records ESLint 10.14.0 (MIT) in both
frontend and MCP development dependencies. ESLint remains development-only;
the published 0.2.75 MCP package is not replaced. Go/native evidence and acknowledged
historical evidence gaps are preserved; no legal compatibility is inferred.

The same maintenance batch records frontend Lucide 1.66.0 with its unchanged
ISC declaration and exact registry integrity. It updates the icon dependency,
not connector actions, permission rules, or the encrypted database schema.

The 0.2.75 MCP maintenance refresh records `@hono/node-server` 2.1.6 (MIT)
for [GHSA-rmxm-3fg6-px4f](https://github.com/advisories/GHSA-rmxm-3fg6-px4f).
An isolated filesystem regression resolves the SDK's actual static middleware
and verifies that encoded paths cannot bypass a protected prefix. The MCP
bridge remains stdio-only; this does not claim an exposed HTTP static server.
Unchanged Go evidence and acknowledged historical gaps remain preserved.

The same release records MCP SDK 1.32.2 with its unchanged MIT declaration,
registry integrity and dependency metadata. The stdio contract suite and
minimum-supported-runtime packaged smoke tests qualify the patch; Go and
native evidence are unchanged.

The frontend refresh records Lucide 1.65.0 (ISC), React Router 8.5.1 (MIT),
TypeScript ESLint parser and its aligned 8.72.1 packages (MIT), and
fake-indexeddb 6.2.7 (Apache-2.0). License declarations are unchanged; exact
lockfile identities are reviewed without expanding existing quality budgets.

ClickHouse driver 2.50.0 retains its Apache-2.0 named evidence. Its updated
decimal dependency retains MIT evidence; OpenTelemetry 1.47.0 retains
Apache-2.0 evidence. Brotli 1.2.6 retains MIT and its bundled flate BSD evidence.
The exact new checksums and named-file hashes are captured without changing
the 38 acknowledged historical evidence gaps. Protocol conformance remains a
separate required release gate, not a conclusion of license metadata review.

The post-0.2.74 maintenance refresh records klauspost/compress 1.20.3 and its
named license evidence for
[GHSA-fpmh-frq8-7rj8](https://github.com/klauspost/compress/security/advisories/GHSA-fpmh-frq8-7rj8).
A regression reproduces the two-block FSE panic through Kafka's actual bounded
streaming decompressor on 1.20.1 and verifies the patched dependency alongside
valid payload and decompressed-size boundary cases. Memory/output limits do
not replace this dependency fix. Unchanged Go evidence and acknowledged gaps
are preserved; this inventory remains metadata review, not legal advice.

The same maintenance batch records frontend Vite 6.4.5 (MIT), jscpd 5.4.2
and its platform packages (MIT), and Lucide 1.61.0 (ISC). A real loopback Vite
server regression verifies that transform query suffixes cannot bypass an
explicit filesystem deny rule while allowed files remain readable. Duplication
ratchets retain their existing configuration and ceilings after the jscpd patch;
no semantic model download or new enforcement mode is enabled.

The MCP SDK's transitive `proxy-addr` dependency is locked to 2.0.8 for
[GHSA-jqcg-44mw-7w3h](https://github.com/advisories/GHSA-jqcg-44mw-7w3h).
Its declared MIT license, registry integrity and lockfile metadata are reviewed
in the inventory. A behavioral regression checks the actual dependency resolved
through SDK/Express against IPv4-mapped IPv6 trust subnet spoofing. This does
not imply that the stdio MCP bridge exposes an Express HTTP server.

The post-0.2.72 MCP lockfile also updates the SDK's transitive `ip-address`
dependency to 10.7.4 for
[GHSA-rxp7-6hxx-x8q5](https://github.com/advisories/GHSA-rxp7-6hxx-x8q5).
Its MIT declaration is unchanged. A bounded child-process regression resolves
the actual dependency through SDK/express-rate-limit and verifies rejection
of oversized IPv6 zone strings with line terminators, retaining valid IPv4,
IPv6 and zone handling. This does not establish exposure of the stdio bridge
to an untrusted HTTP request body.

The 0.2.73 review records Zod 4.6.7 (MIT), body-parser 2.4.0 (MIT), its required
content-type 2.1.0 / iconv-lite 0.7.3 (MIT) and qs 6.16.1 (BSD-3-Clause), and
fast-uri 3.1.9 (BSD-3-Clause). Registry integrity and location identities are
retained; these dependency updates do not resolve the separately documented
SQLCipher native follow-up. Go evidence and acknowledged license-evidence gaps
are preserved rather than recaptured from a different local cache.

The frontend's development-only `source-map-js` dependency is locked to 1.2.2
for [GHSA-68fv-2mgg-jv7q](https://github.com/advisories/GHSA-68fv-2mgg-jv7q).
Its BSD-3-Clause declaration is unchanged. A regression resolves the actual
Vite/PostCSS dependency and verifies immediate rejection of invalid, excessive,
and cumulative nested indexed-map offsets while retaining valid mappings.
This build-tool dependency is not part of the production npm dependency tree.

Each npm record retains its lockfile and installation location, package name
(including explicit alias targets), version, resolved URL, integrity, and
verbatim declared license. A canonical metadata hash covers all package-entry
fields, including development, optional, platform, and install-script flags.
Nested duplicate versions stay separate. Root package records are included.
Declarations such as `SEE LICENSE IN ...` are preserved, not interpreted or
resolved against downloaded packages.

Go requirements are parsed by the Go tool's `go mod edit -json`, not a custom
go.mod parser. The complete parser output is captured alongside its source
hash. The three-column go.sum records are validated and grouped by exact
module/version, retaining module and go.mod checksums separately. Direct and
indirect requirements are distinguished from checksum-only versions.
The only supported replacement is the reviewed local SQL Server driver.
Its module, required version, replacement path and patch manifest must match
the [driver inventory](../../third_party/go-mssqldb-upstream.json). Other
replacements, excludes and retracts fail generation and checking.

Go evidence is collected from the supplied extracted module cache using Go's
case-escaped module/version paths. Recursive named LICENSE/LICENCE, COPYING,
NOTICE, and PATENTS documents are recorded with cache-relative paths, byte
sizes, and SHA-256 hashes. Filename discovery is intentionally limited; it is
not text-based license detection. Empty files do not count, and symlinks are
rejected. Nested evidence is retained without classifying it.

The native record references the existing native inventory and its source
hash. It does not label SQLCipher, SQLite, OpenSSL, or container packages with
invented license identifiers.

## Offline Generation and Review

Generate a candidate separately from the default read-only check:

```bash
node scripts/dependency-license-generate.js \
  --go-mod-cache "$(go env GOMODCACHE)" \
  --output /tmp/dependency-licenses.candidate.json
node scripts/dependency-license-check.js
node scripts/native-dependency-check.js
```

Use an existing cache on other machines. Generation requires a local Go binary;
`--go-binary` selects one explicitly. It sets `GOPROXY=off`, `GOSUMDB=off`,
`GOTOOLCHAIN=local`, and `GOWORK=off`, and never runs graph resolution,
downloads, npm installation, or registry queries. Without `--output`, it emits
JSON to stdout. Both CLIs accept `--root` for disposable fixtures.

Generation is deterministic for identical inputs, Go parser output, and cache
evidence; there are no timestamps or absolute cache paths. Use the reviewed
contributor Go 1.27.5 toolchain for byte-for-byte regeneration because parser
JSON fields can vary between Go versions. Every newly generated candidate has
`review.status=pending-owner-review`, so copying generated output alone cannot
pass the gate. Compare the candidate with the baseline, review changed
identities and declarations and inspect evidence files, then explicitly record
`metadata-reviewed` and the actual reviewer. Every evidence gap must retain its
exact identity and reason, a meaningful note, and the disposition
`acknowledged-owner-review-required`. This acknowledges a gap, not a license.
Commit the reviewed inventory with its input changes after maintainer review.

The checker reads repository source files and the recorded inventory only:
it needs Node but neither Go nor installed dependencies nor a module cache.
Added, changed, deleted, missing, malformed, or unsupported source metadata
fails closed. Missing or pending review, missing records, and malformed
evidence also fail. The existing hygiene command invokes this check through
`scripts/native-dependency-check.js`; verification recipes and budgets are
unchanged.

## Evidence Gaps and Limits

The 0.2.73 runtime refresh changes the MCP root's engine metadata to patched
Node.js release lines. Package identities and license declarations are unchanged;
Go/native evidence and all acknowledged historical gaps are preserved.

The same security update records Zod 4.6.7 for the MCP runtime and frontend
development tooling, retaining its MIT declaration. The MCP uses v4 record
schemas without a legacy adapter; failure-first response validation retains
the existing secret, identity and withheld-output contracts. This is reviewed
dependency metadata, not a claim of legal compliance or universal DoS resistance.

The subsequent frontend router refresh records React Router 8.5.0 with its
unchanged MIT declaration. Its optional React type peers match the existing
React 19.3 type packages; the application retains its existing browser-router
configuration. The development-only TypeScript ESLint parser and its coordinated
package family are aligned at 8.72.0, retaining their MIT declarations and
existing lint configuration. Go/native evidence and acknowledged gaps are unchanged.

The post-0.2.72 maintenance updates record MCP's development-only ESLint
10.13.0 with its unchanged MIT declaration, plus frontend Lucide 1.59.0
(ISC), ESLint 10.13.0 (MIT) and fake-indexeddb 6.2.6 (Apache-2.0). These
declarations are unchanged; Lucide remains a runtime icon dependency while
ESLint and fake-indexeddb are development-only. Go/native evidence and the 38
acknowledged historical gaps are unchanged. This is metadata review, not a
legal determination.

The 0.2.72 refresh aligns the compiler/parser capture and native builder with
Go 1.27.3 and records Kafka kmsg 1.15.0's named BSD license evidence. Frontend
React/Radix, DOMPurify 3.4.17, Lucide 1.58.0, Playwright 1.64.1, Vitest 4.1.12
and Prettier 3.9.10 retain their prior license declarations, as does MCP's
formatter update. The existing 38 historical Go evidence gaps remain explicit;
this is metadata review, not a legal determination.

The 0.2.71 refresh aligns the compiler/parser capture and native builder image
with Go 1.26.9, and records x/net 0.61.0 with the coordinated crypto/sys/text
requirements and updated sync/term checksum evidence. New LICENSE and PATENTS
hashes match the prior Go BSD evidence. The MCP SDK 1.32.1, smol-toml 1.9.1,
frontend Radix/Lucide updates, Playwright 1.64.0, Vite 6.4.4 and lint/duplication
tooling retain their recorded license declarations. Unchanged Go identities
retain their previously reviewed evidence and all 38 acknowledged historical
gaps remain explicit. This is metadata review, not a legal determination.

The local sanitizer update changes only the frontend root metadata and
DOMPurify identity to 3.4.16; its `(MPL-2.0 OR Apache-2.0)` declaration is
unchanged. All Go records, evidence, and 38 acknowledged gaps are preserved.
This remains a metadata review, not a compatibility or legal determination.

The local 0.2.64 release assembly refresh aligns the npm records and source
hashes with the current exact lockfiles: MCP SDK 1.31.0, frontend Node types
24.19.0, TypeScript ESLint parser and related packages 8.71.0, jscpd and its
platform packages 5.3.3, and undici-types 7.24.6. All recorded license
declarations are unchanged. The native inventory reference already matches
the PCRE2 runtime minimum of `10.42-1+deb12u1` enforced by the backend Dockerfile;
its hash is unchanged. The prior Go parser capture, evidence records, metadata
review, and 38 acknowledged gaps are preserved unchanged. This is an offline
metadata alignment, not a new Go evidence review or legal determination.

The 0.2.65 security refresh raises the backend PCRE2 runtime minimum to
`10.42-1+deb12u2` and updates the native inventory reference hashes. The
patched image must pass the same vulnerability scan as every release image;
the package-version guard is not a substitute for scanning the final image.

The local 0.2.67 metadata refresh changes only four package-source hashes and
the two application-root version records. Dependency identities and declared
licenses are unchanged, as are Go/native evidence and acknowledged gaps.

The initial offline capture has 602 npm records (including three roots),
88 Go module/version records, and local named-file evidence for all 37 current
Go requirements. The 38 absent versions are historical checksum-only entries.
They are listed individually with owner-review notes in
`review.missing_go_evidence` and in their Go evidence records:

- `github.com/davecgh/go-spew@v1.1.0`
- `github.com/emersion/go-message@v0.15.0`
- `github.com/emersion/go-sasl@v0.0.0-20200509203442-7bfe0ed36a21`
- `github.com/emersion/go-textwrapper@v0.0.0-20200911093747-65d896831594`
- `github.com/stretchr/objx@v0.1.0`
- `github.com/stretchr/testify@v1.7.0`
- `github.com/yuin/goldmark@v1.4.13`
- `golang.org/x/crypto@v0.0.0-20190308221718-c2843e01d9a2`
- `golang.org/x/crypto@v0.0.0-20210921155107-089bfa567519`
- `golang.org/x/mod@v0.6.0-dev.0.20220419223038-86c51ed26bb4`
- `golang.org/x/mod@v0.8.0`
- `golang.org/x/net@v0.0.0-20190620200207-3b0461eec859`
- `golang.org/x/net@v0.0.0-20210226172049-e18ecbb05110`
- `golang.org/x/net@v0.0.0-20220722155237-a158d28d115b`
- `golang.org/x/net@v0.6.0`
- `golang.org/x/sync@v0.0.0-20190423024810-112230192c58`
- `golang.org/x/sync@v0.0.0-20220722155255-886fb9371eb4`
- `golang.org/x/sys@v0.0.0-20190215142949-d0b11bdaac8a`
- `golang.org/x/sys@v0.0.0-20201119102817-f84b799fce68`
- `golang.org/x/sys@v0.0.0-20210615035016-665e8c7367d1`
- `golang.org/x/sys@v0.0.0-20220520151302-bc2c85ada10a`
- `golang.org/x/sys@v0.0.0-20220722155257-8c9f86f7a55f`
- `golang.org/x/sys@v0.5.0`
- `golang.org/x/term@v0.0.0-20201126162022-7de9c90e9dd1`
- `golang.org/x/term@v0.0.0-20210927222741-03fcf44c2211`
- `golang.org/x/term@v0.5.0`
- `golang.org/x/text@v0.3.0`
- `golang.org/x/text@v0.3.3`
- `golang.org/x/text@v0.3.6`
- `golang.org/x/text@v0.3.7`
- `golang.org/x/text@v0.7.0`
- `golang.org/x/tools@v0.0.0-20180917221912-90fa682c2a6e`
- `golang.org/x/tools@v0.0.0-20191119224855-298f0cb1881e`
- `golang.org/x/tools@v0.1.12`
- `golang.org/x/tools@v0.6.0`
- `golang.org/x/xerrors@v0.0.0-20190717185122-a985d3407aa7`
- `gopkg.in/check.v1@v0.0.0-20161208181325-20d25e280405`
- `gopkg.in/yaml.v3@v3.0.0-20200313102051-9f266ea9e77c`

Do not reuse another version's license to fill these gaps. Owner follow-up
must supply evidence for the exact artifact or document the unresolved gap;
this offline topic does not fetch missing sources.

go.sum is not a build graph or a distribution bill of materials. Cache files
are local observations and are not authenticated against the module h1
checksum by this tool. The default checker validates recorded evidence shape
and identity but cannot rehash files that are not present on CI. It does not
discover files outside the named-file convention or decide which nested
license terms apply to shipped code.

Standard-library, OS-package, image-SBOM, and full downloaded npm license texts
remain outside this inventory. SPDX parsing, compatibility, notice delivery,
and distribution obligations require separate owner/legal review. This is not
a history-ratcheted or cryptographically signed approval system: deliberate
baseline edits remain subject to independent review.

## Embedded Editor Sanitizer

The locked Monaco build includes an embedded DOMPurify copy as well as a declared npm
dependency. An npm override alone does not replace that embedded code.
See the [frontend manifest](../../frontend/package.json) for the DOMPurify
pin and [lockfile](../../frontend/package-lock.json) for both resolved versions.
The frontend's Vite bridge redirects only Monaco's
exact sanitizer import to that package in both the production graph and Vite's
development dependency optimizer. An actual optimizer regression verifies the
patched output and source identity. Production graph verification rejects
the embedded module or a missing replacement. The override also keeps Monaco's
declared dependency on the same reviewed version.

[GHSA-p98j-92pf-mc4p](https://github.com/advisories/GHSA-p98j-92pf-mc4p)
requires `IN_PLACE` sanitization with a node-removing afterSanitize hook. The
dependency regression reproduces detached-handler retention on 3.4.15 and
checks both patched hook paths; it is not evidence that the application's
string-based editor sanitization exposed that exploit. Retain the bridge until
a reviewed Monaco upgrade removes the affected embedded copy, and rerun editor
browser tests when changing either sanitizer or editor versions.
