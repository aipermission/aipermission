# Native Dependency Inventory

AIPermission tracks native code separately from ordinary Go and npm package
updates because Go vulnerability tooling may not fully model C code embedded in
a wrapper module.

The machine-readable inventory is
[`native-dependencies.json`](native-dependencies.json). CI checks that it agrees
with `backend/go.mod`, `backend/go.sum`, the runtime assertions in `internal/db`,
the pinned container bases, and the explicit CGO/OpenSSL build boundary.

The same offline hygiene entry point also checks the
[dependency license metadata inventory](dependency-licenses.md). That inventory
references this native record without claiming native license compliance.

## SQLCipher

| Component                                     | Pinned version                                       | Notes                                                       |
| --------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------- |
| `github.com/SE-I-T-Digital/go-sqlcipher`      | commit `8f19266d2b2782e348b49e04848c6830429c8174`    | Go SQLite driver containing the amalgamated native source   |
| SQLCipher runtime                             | `4.16.0 community`                                   | Verified with `PRAGMA cipher_version` in backend tests      |
| Embedded SQLite runtime                       | `3.53.1`                                             | Verified with `sqlite_version()` in backend tests           |
| OpenSSL provider                              | `3.x` from the digest-pinned Debian image repository | Exact package version is captured in the image SBOM         |
| Latest official SQLCipher reviewed for update | `4.22.0`, commit `9c847bda1c2a...`                   | Reviewed 2026-12-23; not active until the wrapper embeds it |

The 2026-12-23 upstream review includes the
[4.22.0 release](https://www.zetetic.net/blog/2026/12/15/sqlcipher-4.22.0-and-5.0.0-rc.1-release/)
and its SQLite 3.55.0 baseline, export registration and rekey error-handling
changes. The selected wrapper branch still resolves to the pinned commit.
This review does not install those changes or close the native-update follow-up
below. The vendor recommends upgrading; an independently reviewed wrapper
update or maintained backport remains separate work, with encrypted compatibility
and recovery tests required before adoption.

The backend does not rely on an untracked system SQLCipher library. The wrapper
module contains the native SQLite/SQLCipher amalgamation compiled into the Go
binary. Its OpenSSL cryptographic provider is linked from the backend image's
explicit `libssl3` runtime package. Container provenance and SBOM attestations
record the resolved native package; CI and local container builds install the
matching development headers explicitly. `CGO_ENABLED=1` is explicit in the
builder image so a build cannot silently switch to a different storage runtime.

The source boundary is deliberately narrow: AIPermission consumes the
`SE-I-T-Digital/go-sqlcipher` `main` branch only through the pinned Go
pseudo-version and full commit above. It does not fetch SQLCipher C sources at
build time and does not substitute a system SQLCipher library. The module and
`go.mod` checksums in the JSON inventory must match `backend/go.sum`.

The committed SQLCipher 4.4.2 fixture contains synthetic data only. Its checked
hash protects the compatibility baseline from accidental regeneration. The
active runtime must open it before an update can be accepted.

The 2026-10-24 review checked the release advisory, the GitHub advisory pages,
the pinned amalgamation, and the wrapper's unchanged source commit. Two known
native fixes remain absent from the embedded SQLCipher 4.16.0 runtime:

- [Malformed `hexkey` handling](https://github.com/sqlcipher/sqlcipher/commit/0c1c46a84620766483395543c66a71181fb33150)
  can create an unencrypted database instead of rejecting an invalid key.
- [Schema alias escaping in `sqlcipher_export()`](https://github.com/sqlcipher/sqlcipher/commit/4abaa9cd85d2c0e3344e6029c90a6e6806d36673)
  protects callers that supply attacker-controlled attached schema names.

AIPermission uses neither API surface: the opener encodes the filename and
`_key` passphrase separately, and snapshots use parameter-bound `VACUUM INTO ?`.
`sqlcipher_security_test.go` exercises real create/import/migration entry points
with URI-option-looking filenames and passwords, adversarial snapshot names,
encrypted headers, exact-password reopen, and rekey isolation. These tests
protect the application boundary; they do **not** patch the native library.

**Open native-update follow-up:** consume a reviewed wrapper commit embedding
these upstream fixes once available, then rerun the encrypted fixture suite.
No patched artifact is currently published on the selected wrapper branch.
Maintainers accepted this limited deferral for v0.2.73; arbitrary SQL access or
future use of either affected API requires a new assessment before release.
The inventory's `no-known-applicable-advisory` result describes current
application reachability, not absence of known native issues. Neither
`govulncheck` nor the container scan certifies the embedded C code. This release
does not change the storage runtime or database compatibility baseline.

## Update Policy

For every SQLCipher wrapper or native runtime update:

1. Review upstream wrapper and SQLCipher security advisories, not only
   `govulncheck` output.
2. Update `backend/go.mod`, the machine-readable inventory, and the expected
   runtime version together.
3. Run encrypted database create, reopen, rekey, snapshot, import, and migration
   tests against representative `.aipdb` fixtures.
4. Confirm `PRAGMA cipher_version`, the exact cipher page size, KDF iteration
   count, HMAC/KDF algorithms, and foreign keys in backend tests.
5. Document any encryption-format or compatibility change in the release notes
   and backup/restore documentation.
6. Update the full wrapper and upstream commit identities, Go checksums,
   embedded SQLite version, advisory result, and review date in the inventory.

The review must be refreshed at least every 45 days even when neither upstream
source has moved. A stale review fails the scheduled check so the absence of an
upstream version bump cannot be mistaken for a current advisory assessment.

The scheduled `Native Dependency Freshness` workflow compares the full pinned
wrapper commit, configured source branch, last reviewed official SQLCipher
release, and review age with GitHub. It opens no pull request and merges
nothing; a changed source or stale review fails the scheduled check so a
maintainer can review it deliberately.

Dependabot and `govulncheck` remain useful signals for the Go wrapper, but they
are not treated as complete native-code CVE coverage.

## Frontend Runtime Packages

The untagged post-0.2.79 maintenance refresh requires
`nginx>=1.30.7-r0` and `libxml2>=2.13.9-r5` after a fresh image scan.
See the [nginx advisories](https://nginx.org/en/security_advisories.html) and
[Alpine libxml2 tracker](https://security.alpinelinux.org/vuln/CVE-2026-11979).
The immutable base remains unchanged. Its inactive GeoIP, image-filter, njs
and XSLT modules are removed before upgrading nginx: their exact old-version
dependencies otherwise prevent APK from selecting a patched binary. The
gateway configuration loads none of these optional modules, and the rebuilt
image must pass `nginx -t` as UID101.
These package matches do not assert that optional HTTP/2, HTTP/3, mail proxy
or XML utilities are enabled by the gateway configuration.

The backend image explicitly upgrades and enforces
`libpam-modules`, `libpam-modules-bin`, `libpam-runtime` and `libpam0g`
at `1.5.2-6+deb12u3` or newer for
[Debian DLA-4941-1](https://security-tracker.debian.org/tracker/DLA-4941-1).
The native inventory records these floors; the final image scan remains a
separate required check. This does not add PAM authentication to AIPermission.

The backend also explicitly upgrades `libzstd1` to at least
`1.5.4+dfsg2-5+deb12u1` and `zlib1g` to at least
`1:1.2.13.dfsg-1+deb12u1`. Both package floors are checked during the image
build and recorded in the native inventory. Cached base layers must not leave
older installed compression libraries behind; the exact rebuilt image still
requires a fresh vulnerability scan.

The frontend Dockerfile upgrades the pinned nginx image's Alpine packages and
requires `libx11>=1.8.14-r0` for CVE-2026-88806, alongside the existing PCRE2 and
TIFF minimums. The unprivileged base is pinned to nginx 1.30.6's immutable image
digest; the patched binary resolves under the newer floors above. The earlier
`nginx>=1.30.6-r0` floor addressed CVE-2026-15176, CVE-2026-93479 and CVE-2026-97205; see the
[upstream nginx advisories](https://nginx.org/en/security_advisories.html).
This package floor is not evidence that the application's configuration exposes
each advisory's prerequisites. A source regression preserves the guards and
the return to unprivileged UID101. Scan the final rebuilt image: package
minimums alone do not certify that all image dependencies are free of known
vulnerabilities.
Use a fresh vulnerability database for pre-push scans and retain its metadata
alongside the exact image identity. A still-valid cached database can predate
new advisories and is not evidence of parity with CI's fresh scan.

The untagged post-0.2.80 maintenance refresh enforces BusyBox, `busybox-binsh`
and `ssl_client` at `1.37.0-r32` or newer for
[CVE-2026-140044](https://security.alpinelinux.org/vuln/CVE-2026-140044).
It also raises `libcrypto3` and `libssl3` to `3.5.10-r0` or newer for
[CVE-2026-107494](https://security.alpinelinux.org/vuln/CVE-2026-107494).
Explicit package floors invalidate cached vulnerable runtime layers and are
installed before returning to UID101. BusyBox's HTTP daemon is not the gateway's
web server; these package matches alone do not prove exploitable application
paths. Verify the actual package versions and scan the exact rebuilt image.

Release 0.2.81 further raises all three BusyBox binary packages to
`1.37.0-r35`, covering
[CVE-2026-124747](https://security.alpinelinux.org/vuln/CVE-2026-124747) and
[CVE-2026-38754](https://security.alpinelinux.org/vuln/CVE-2026-38754).
The prior explicit floor could still reuse an older cached installation.
Keep the fixed-package floor and final exact-image scan together.

The post-0.2.74 maintenance patch retains nginx's stable 1.30.6 base and adds
explicit `curl>=8.23.0-r0` and `libcurl>=8.23.0-r0` floors for
[CVE-2026-92392](https://curl.se/docs/CVE-2026-92392.html). Both packages must
resolve together before the image returns to UID101. The advisory concerns
HTTP/2 uploads to a malicious peer; package presence alone does not establish
that the gateway exposes those prerequisites. Rebuild and scan the final image
instead of relying on an nginx minor-version change to patch its dependencies.

The 0.2.75 frontend runtime also enforces `libexpat>=2.10.0-r0` for
CVE-2026-117610 and CVE-2026-118370. A fresh candidate scan identified the
older installed package in a cached runtime layer. The explicit floor forces
that layer to resolve a patched package, while a regression retains the floor
and unprivileged UID101. This does not assert an exposed XML parsing path;
the rebuilt exact image must still pass the vulnerability scan.

The frontend also requires `brotli-libs>=1.2.1-r0` for CVE-2026-111497. This
native decoder dependency is separate from the Go Brotli module and Node.js's
bundled decoder; patching one does not patch the others. See the
[upstream Brotli releases](https://github.com/google/brotli/releases).
The reviewed Node.js builder is 24.24.0, and MCP startup separately enforces
patched Node release lines. A loaded library or advisory match is not proof
that the application exposes the decoder's malformed-input prerequisites.

## December 2026 Debian Runtime Floors

The runtime explicitly installs the util-linux binary family at
`2.38.1-5+deb12u4` or newer and glibc's `libc6` / `libc-bin` at
`2.36-9+deb12u15` or newer. The
[util-linux](https://security-tracker.debian.org/tracker/CVE-2026-53613) and
[glibc](https://security-tracker.debian.org/tracker/CVE-2026-136270) tracker
entries identify these Bookworm fixes. Every installed member has a checked
version floor in the native inventory and Dockerfile. This invalidates stale
package layers without claiming the gateway exposes the advisories' local
privilege prerequisites. Scan the exact final image and verify its actual
production entrypoint before publication.

The same explicit install and version checks require `login` and `passwd`
`1:4.13.1+dfsg1-0+deb12u1` or newer for the Bookworm
[shadow-utils update](https://security-tracker.debian.org/tracker/CVE-2026-150246).
The gateway image does not run AccountsService, but a missing application
prerequisite is not an exception to the fixed-package image gate.

## Disposable Protocol Qualification

The conformance-only Docker VM uses Docker 28.5.1 from its immutable image
digest in `backend/testdata/connector-conformance/Dockerfile`. Alpine's kernel
and OpenSSH, and Debian's QEMU/CPIO, resolve from distribution repositories at
fixture-image build time. They are not application runtime dependencies and
are not claimed to be byte-reproducible. The guest has no NIC or host mounts;
its daemon uses only owned RAM storage. Dovecot/Postfix/OpenSSH fixtures have
the same build-time distribution-package limitation. Production SQLCipher and
container-base checks above remain unchanged.
