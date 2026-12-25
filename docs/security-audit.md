# Historical InterviewOS security review

This internal review covered an earlier private Windows build with an internal 1.0.0 version label. It is preserved as historical evidence for the underlying application. The findings and artifact checks refer to that build. See [source release status](release-readiness.md) for v0.1.0-alpha. There has been no independent security audit.

**CONDITIONAL GO for private preparation only. Hold public executable distribution.** The 1.0.0 Windows x64 candidate has 21 of 25 verified P0 controls. Close the four remaining P0 checks and complete the external gates in [release readiness](release-readiness.md). No live account, inference, remote repository change, publication or independent penetration test was performed in this review.

| Security category | Total checks | Passed | Failed | Unverified / Blocked |
|---|---:|---:|---:|---:|
| P0 Authentication & credentials | 5 | 5 | 0 | 0 |
| P0 Application security | 7 | 6 | 0 | 1 |
| P0 AI & privacy | 6 | 6 | 0 | 0 |
| P0 GitHub & release | 7 | 4 | 0 | 3 |
| P1 Public project quality | 8 | 6 | 0 | 2 |
| P2 Production hardening | 5 | 2 | 0 | 3 |
| **Total** | **38** | **29** | **0** | **9** |

Eight controls are BLOCKED and one is IMPLEMENTED, NOT VERIFIED. Neither status counts as passed. A PASS concerns the named control and recorded evidence. It does not certify the app. Remote settings, independent testing and live authentication have separate rows.

## Baseline and findings

Reviewed the local project, package manifests, Electron entry and preload, typed bridge, React views and state, authentication, SQLite schema and repositories, extraction, prompts, streaming, diagnostics, scripts, CI, tests and old output. There was no Git metadata. Node 24.18.0, npm 12.2.3, Electron 45.8.2 and electron-builder 26.18.0 were used. The registry latest tag for Electron matched the installed version at review time.

The following are **11 observed control weaknesses**, grouped by cause. One high, five medium and five low. Ten were addressed in the candidate. F04 remains partially mitigated. No confirmed critical vulnerability before or after. One high-rated build dependency finding remediated, zero critical fixes. Potential impact is a risk assessment, not a claim that exploitation occurred. The npm package counts overlap F01 and F02. External readiness gaps such as missing signatures are tracked separately.

| ID and severity | Component and observed cause | Potential impact and existing mitigation | Remediation and verification |
|---|---|---|---|
| F01 High | Build tree included tar 7.5.24 with high advisories | Archive handling risk in build tools. Development dependency only | Resolve 8.2.1. Clean install, audits, Windows build and launch passed |
| F02 Medium | Packaging dependency ranges retained flagged minimatch and semver | Resource consumption during packaging. Inputs mainly local | Override affected ranges, resolve minimatch 11.0.22 and semver 7.8.6 in affected paths. Audits and packaging passed |
| F03 Medium | Provider sent raw candidate excerpt and untrimmed job URL | Excess contact and query information could reach provider. Résumé already isolated from search | Minimize copy and allowlist public fields. V privacy tests passed |
| F04 Medium | Complex file parsing ran in main, no parser deadline or total DOCX inflation checks | Oversized work could stall the UI despite the input cap | Use workers, archive inspection and streaming. S and P passed. Bound PDF native and decompressed memory independently before closure |
| F05 Medium | Export used replacing write to dialog result | Overwrite of a selected file or final link target. Dialog required | Require absolute new JSON path and exclusive create. S existing-file check and E export passed |
| F06 Medium | Executable retained general Electron startup features | Additional local startup and debugging surface despite renderer sandbox | Disable three runtime features and require validated ASAR. R wire readback |
| F07 Low | Callback server accepted duplicate parameters and remained open until exchange ended | Ambiguous requests during an attempt. Random state and single promise already constrained exchange | One-shot close, duplicate checks and fresh state. S replay, U callback tests |
| F08 Low | Fixed staging path and write-only backend check in vault lifecycle | Local interference with encrypted writes. OS encryption already in place | Random exclusive staging, backend checks both ways, schema validation. S and E |
| F09 Low | CSP allowed inline styles and application errors could include library messages | Unnecessary UI exposure. Scripts already restricted and React escaped text | Tighten CSP and operation errors. R policy, S redaction and E canary checks |
| F10 Low | Old packaged dependencies included test fixtures and maps | Extra content and misleading scanner hits. No real secret confirmed | Exclude unnecessary sources and default application. R and G |
| F11 Low | Ordinary workflow used moving action tags | Upstream tag change could alter CI. Read-only permissions already present | Pin official commits and separate attestation privileges. T and YAML inspection |

## Verification evidence

- **U** — 53/53 Vitest unit and integration cases, including six research evaluations. SQL rollback, interrupted runs, legacy projection, citation checks, PKCE, expiry, cancellation and repair limits.
- **S** — 44/44 boundary cases in tests/security/boundaries.test.ts. Local synthetic identities, mock transports, typed IPC, storage errors, network policy, invalid documents and ownership. No unrelated network targets were contacted for these cases.
- **V** — 25/25 security evaluations in tests/security/evaluation.test.ts. Five prompt-injection containment, five benign acceptance, seven private information isolation and eight response validation cases. Assertions examine payloads, tool lists, schemas and evidence with fixed inputs and mocked outputs. No live model resistance rate can be inferred.
- **E** — 2/2 Playwright desktop scenarios using temporary profiles. Demo, all five tabs, edit, archive, search, file import, export, deletion, theme, progress, restart, simulated research failure and resume. A synthetic credential marker was checked against renderer state, storage, DOM, console/process output, vault plaintext, SQLite, export and mocked request bodies.
- **P** — Production pipe test ran on both the built and extracted candidates, each with two temporary profiles and two launches per profile. Verified empty tables, distinct stable IDs, no existing vault, isolated bridge, Demo navigation, checklist restart and packaged document import. No external debugging port, Node inspector or sandbox override. No installer.
- **T** — ESLint, tsc, focused static checks and four YAML parses passed. Full action refs verified via official Git tag lookups, including the peeled CodeQL tag. Local configuration review does not establish hosted workflow success.
- **R** — Checked the archive tree, native payload and package metadata, read CSP and fuse bytes from disk, extracted ASAR and compared ZIP contents byte-for-byte. All 77 files matched. The archive had 1,012 entries including directories. Checked 930 extracted files excluding the root manifest. Differences from same-path files reflected builder manifest processing and relocated dependencies. All non-manifest differences matched installed package bytes by hash. The unpacked resources included the native Skia module and its supporting data. Electron file privileges remain for the local entry point. Production menus, Node integration, webviews and developer tools are disabled.
- **G** — Gitleaks 8.30.1 in redacted directory mode returned 1 with five raw full-tree hits. Mapped line offsets to archive members. Both jose matches were PEM delimiter handling in the original and candidate archives. The old archive also contained three Zod test values. Compared affected files byte-for-byte with locally installed dependency copies. The extracted ZIP scan returned 1 for the same jose marker. Separate scans of the extracted app and dependency tree outside the default node_modules exclusion returned 0. No confirmed credentials. Application source and docs were checked for local user paths and previous identifying fixture labels. No Git history was available to scan. Binary marker scans and signatures cannot rule out all embedded information.

**Automated totals** — 124/124 distinct test cases, including 69/69 security regressions (S + V). Named evaluation reruns and package smoke launches are excluded from this count. Initial failures in obsolete stage fixtures and an archive path assertion were corrected. The final desktop suite includes additional canary assertions. All final test commands exited 0.

**Supply chain** — Initial full npm audit returned 1 with 0 critical, 1 high, 7 moderate and 0 low entries, including transitive parent entries. Clean npm ci with lifecycle hooks disabled and npm ls --all succeeded. Both final audits returned 0 with zero reported vulnerabilities. Checked 536 registry resolutions with SHA-512 integrity and six bundled Tailwind WASM dependency records. Lockfile installation hooks were listed for esbuild, electron-winstaller and fsevents. The cached Electron Windows archive was checked against the locked package checksum before extraction. Warnings included deprecated build dependencies such as inflight, glob, rimraf, boolean and ESLint 9. Plan a tested tooling upgrade and retire overrides when upstream constraints allow. The audit database is incomplete by design.

**Storage review** — Existing schema version 2, read-only quick_check ok and no foreign-key violations. Existing data was not used as a test fixture. No migration change, credential revocation, deletion or backup modification. Account-scoped reads and edits coexist with database-wide startup recovery of interrupted runs. OS profile permissions protect SQLite, its possible WAL/journals, prior backups and application cache. Export uses exclusive creation, but parent folders and network mappings must be trusted. No guarantee of physical erasure.

## All 38 checks

Source references beginning with main/ or ui/, plus preload.ts and shared.ts, are relative to src/. Initial status reflects the original evidence available to this review. FAIL can denote a missing required control without an observed exploit.

| Check | Requirement | Initial status | Finding | Change | Files | Method and evidence | Final status | Limitation |
|---|---|---|---|---|---|---|---|---|
|P0-A01|OAuth flow|FAIL|Listener remained open through exchange, duplicate parameters accepted|Consume once, reject duplicates, pin discovery origins, enforce authorized party|main/auth.ts|U + S signed synthetic tokens, mismatched state, nonce, audience, issuer, expiry, replay and real loopback with fake exchange|PASS|Provider acceptance pending D06|
|P0-A02|Credential storage|IMPLEMENTED, NOT VERIFIED|OS encryption on write, predictable staging name|Check backend on read too, validate vault, unique exclusive temporary file|main/index.ts, auth.ts, security.ts|S rejects unavailable and basic_text. E encrypted canary survives restart|PASS|Same OS user may decrypt, Linux runtime untested|
|P0-A03|Credential isolation|IMPLEMENTED, NOT VERIFIED|Main holds tokens, some underlying errors surfaced|Allowlist operation errors, limit traces and restrict renderer state|main/index.ts, security.ts, diagnostics.ts|E synthetic canary, S local export and error checks, T and R inspect bundles|PASS|No guarantee for external browser history or OS dumps|
|P0-A04|Independent installations|IMPLEMENTED, NOT VERIFIED|Fresh ID originally persisted at first login|Add stable installation.id and hide saved profiles in Demo, prohibit login while in Demo|main/index.ts, security.ts|P two distinct stable IDs and no vault. S separate synthetic profiles|PASS|Copying a profile also copies its identity|
|P0-A05|Refresh and logout|IMPLEMENTED, NOT VERIFIED|Refresh serialized, revocation retried, session change edge|Reject stale refresh, persist login before publishing state, disclose revocation and save failures|main/auth.ts, index.ts, ui/app.tsx|U concurrent refresh and logout, S switching and missing permission|PASS|Real revocation and eligibility untested|
|P0-B01|Renderer sandbox|IMPLEMENTED, NOT VERIFIED|One isolated sandboxed window|Explicit web security, deny permissions, downloads and attachment|main/index.ts|E effective web preferences. P no process or require|PASS|Renderer can still invoke intended commands|
|P0-B02|Node and fuses|FAIL|No fuse policy|Disable Node startup, options and inspector, require validated ASAR, disable production devtools|package.json, main/index.ts|R fuse wire 0/2/3 disabled, 4/5 enabled. P packaged bridge check|PASS|Local file origin retained, unsigned host|
|P0-B03|IPC allowlist|IMPLEMENTED, NOT VERIFIED|Single channel and typed command union|Match sender, frame and local document, validate filenames, MIME and size|preload.ts, shared.ts, main/index.ts|S unexpected commands, extra properties, bad IDs, oversized input, frame mismatch. T single channel|PASS|IPC serialization precedes main validation|
|P0-B04|CSP and navigation|FAIL|Inline styling allowed, implicit defaults|Remove unsafe-inline, deny connections, objects, workers and frames, block child navigation|index.html, main/index.ts|R packaged policy, E denies window.open and renders all tabs|PASS|System browser outside policy|
|P0-B05|URL and network|IMPLEMENTED, NOT VERIFIED|DNS pin and redirects present, no DNS deadline, permissive content type|Bound DNS, restrict names, MIME, encoding and downgrade redirects, use normalized external URL|main/extract.ts, index.ts, shared.ts|S synthetic resolution, redirect, timeout, address, header and size tests. U posting parsing|PASS|External browser resolves independently. HTTP remains optional|
|P0-B06|Documents|FAIL|Complex parsers ran in main without deadline or DOCX expansion budget|Worker deadline and heap limits, text-only DOCX extraction, MIME and signature checks|main/extract.ts, documents.ts, document-worker.ts|S malformed PDF, archive budget, invalid names, size and timeout. E all formats. P packaged PDF and DOCX|IMPLEMENTED, NOT VERIFIED|No demonstrated hard bound on total PDF decompression or native memory|
|P0-B07|AI output|IMPLEMENTED, NOT VERIFIED|Question count and source metadata lacked individual caps|Bound arrays, text, links and stream completion. Retain strict Zod shapes and React text|shared.ts, main/provider.ts, research.ts, ui/workspace.tsx|V malformed outputs, oversized input and invented citations. U incomplete stream|PASS|No semantic claim verification|
|P0-C01|Prompt injection|IMPLEMENTED, NOT VERIFIED|Instructions separated, existing restricted tools|Strengthen instructions, filter fields and common instruction phrases, reject unexpected stages|main/prompts.ts, privacy.ts, provider.ts|V five synthetic containment and five benign scenarios|PASS|Tests measure app boundaries only|
|P0-C02|Résumé separation|IMPLEMENTED, NOT VERIFIED|Separate roadmap context already existed|Add outbound field allowlist per public step|main/research.ts, privacy.ts|U private marker appears only at step 9. V no web tool on 9|PASS|Private content pasted in public fields may pass|
|P0-C03|Minimisation|FAIL|Raw résumé segment and posting query forwarded|Remove common contact, identifier and query data on outgoing copies|main/privacy.ts|V six synthetic patterns, preserved skills and original input|PASS|Heuristic misses and over-redaction possible|
|P0-C04|Usage limits|IMPLEMENTED, NOT VERIFIED|Busy guard and four-attempt budget|Reject duplicate active database run. Retain cancellation, one repair and selective resume|main/database.ts, research.ts, provider.ts|S duplicate run, U cancellation and repair. E 3 then 5 calls, no calls on checklist or tabs|PASS|Auth refresh can replay one HTTP request. Processed usage remains|
|P0-C05|Database separation|IMPLEMENTED, NOT VERIFIED|Owner guard on interviews, run relation implicit in some writes|Check run membership before section, finish and diagnostic writes|main/database.ts|S separate owners, demo and clear. U rollback and restart. Local read-only integrity check|PASS|Database readable by OS account|
|P0-C06|Privacy disclosure|FAIL|No standalone notice|Document local records, network, diagnostics, exports and deletion in notice and Settings|PRIVACY.md, ui/app.tsx|Cross-read notice against account, extraction, research and export code. E Settings view|PASS|Review when provider behaviour changes|
|P0-D01|Git secrets|BLOCKED|No Git metadata, real-world employer label in regression fixture|Fictionalize fixture and expand ignore rules|.gitignore, tests/unit/recovery.test.ts|G full directory scan and source scan. Git status and rev-list returned 128|BLOCKED|No history, refs, index or tracked set to attest|
|P0-D02|Artifact inspection|FAIL|Previous ASAR included dependency maps and test fixtures|Exclude maps, TS sources, redundant UI packages and default app|package.json, scripts/after-pack.cjs, scripts/check-release.js|G + R 77 files, 1012 ASAR entries, unpacked resources, ZIP byte comparison|PASS|Heuristic scan, ASAR offers no confidentiality|
|P0-D03|Dependencies|FAIL|One high and seven moderate audit entries|Constrain tar, minimatch and semver. Replace mammoth with yauzl|package.json, package-lock.json|Clean npm ci, npm ls, T lock checks and both audits zero|PASS|Deprecated build dependencies remain, review overrides each upgrade|
|P0-D04|Clean Windows build|IMPLEMENTED, NOT VERIFIED|Old output path shared with working build|Build separately with verified Electron and restricted package contents|package.json, scripts/main.js|R and P successful against built and extracted copies|PASS|Local Windows toolchain only|
|P0-D05|Independent machine|BLOCKED|Only current machine available|Add isolated fresh-profile production smoke test|scripts/smoke.js|P first launch, empty database, Demo, persistence, restart|BLOCKED|Need separate Windows host or disposable VM. Portable build has no installer|
|P0-D06|Independent live account|BLOCKED|User deferred live verification|Synthetic registrations, identity separation and model transport|tests/security/boundaries.test.ts, tests/e2e/fixture.mjs|U + S + E mocked registration, model catalogue, missing permission, logout and research|BLOCKED|No independent live registration, inference or logout performed|
|P0-D07|Checksums|IMPLEMENTED, NOT VERIFIED|Old checksums covered earlier outputs|Separate final manifest and re-read validation|SHA256SUMS.txt, docs/release-readiness.md|PowerShell Get-FileHash on exact output files and ZIP contents|PASS|Checksum needs a trusted reference|
|P1-A01|Repository protections|BLOCKED|No connected project repository|Document security feature activation|docs/release-readiness.md|Local Git metadata check failed, no remote toggles available|BLOCKED|Owner must enable and verify|
|P1-A02|Dependabot configuration|FAIL|No schedule|Group weekly npm and Actions updates with caps|.github/dependabot.yml|YAML parsed, reviewed ecosystems and schedule|PASS|Remote jobs unobserved|
|P1-A03|Static checks|FAIL|Lint alone|Add focused static policy checks and CodeQL configuration|scripts/static.js, .github/workflows/codeql.yml|T passed locally and YAML parsed|PASS|CodeQL execution pending, pattern checks have limited coverage|
|P1-A04|Workflow controls|FAIL|Mutable action tags|Pin actions, disable credential persistence and caches, restrict privileges and tag builds|.github/workflows|git ls-remote official tags, peeled CodeQL tag, T and YAML parse|PASS|Remote rules and execution require GitHub|
|P1-A05|Security policy|IMPLEMENTED, NOT VERIFIED|Incomplete pre-release reporting instructions|Document supported branch, safe testing and compromise response|SECURITY.md|Reviewed against reporting and maintenance requirements|PASS|Channel availability tracked in A06|
|P1-A06|Private reporting|BLOCKED|No verified channel|Add owner setup and redaction guidance|SECURITY.md|Repository unavailable, no report sent|BLOCKED|Verify from non-maintainer account|
|P1-A07|Threat model|FAIL|No dedicated model or data flow|Document boundaries and findings|docs/threat-model.md, docs/data-flow.md, docs/security-audit.md|Compared with main, preload, SQLite, worker and provider paths|PASS|Self-review only|
|P1-A08|Patch process|FAIL|No versioned security process|Document triage, release checks and user notification|SECURITY.md, CHANGELOG.md|Reviewed maintenance and incident procedures|PASS|No release published|
|P2-A01|Authenticode|BLOCKED|Signing disabled by default|Document explicit protected signing override and failure gate|package.json, docs/release-readiness.md|Get-AuthenticodeSignature returned NotSigned on both copies|BLOCKED|Valid authorized signer required|
|P2-A02|Attestations|BLOCKED|No approved remote build|Manual protected-tag workflow with isolated attestation job|.github/workflows/provenance.yml|Reviewed pinned YAML and subject paths|BLOCKED|No attestation issued|
|P2-A03|SBOM|FAIL|No candidate inventory|Generate CycloneDX 1.5 from production tree plus Electron|scripts/sbom.js, InterviewOS.cdx.json|npm run sbom and JSON inspection, 27 components|PASS|Package-level inventory excludes nested Chromium internals|
|P2-A04|Independent review|BLOCKED|No independent reviewer|Provide reproducible tests and self-review evidence|docs/security-audit.md, docs/release-readiness.md|Self-review, static checks, Gitleaks and package checks|BLOCKED|Independent assessment pending|
|P2-A05|Future updates|FAIL|No updater or security design|Document future signing, metadata, channels, recovery and downgrade controls|docs/release-readiness.md|Reviewed startup, dependency and network paths, no automatic updater|PASS|Requirements only until an updater exists|

## Historical changes by file

- Runtime under src/main — auth.ts, database.ts, diagnostics.ts, document-worker.ts, documents.ts, extract.ts, index.ts, privacy.ts, prompts.ts, provider.ts, security.ts
- Renderer and bridge — index.html, src/preload.ts, src/shared.ts, src/ui/app.tsx, src/ui/workspace.tsx
- Tests — tests/unit/core.test.ts, tests/unit/recovery.test.ts, tests/e2e/desktop.spec.ts, tests/e2e/fixture.mjs, tests/e2e/recovery.spec.ts, tests/security/boundaries.test.ts, tests/security/evaluation.test.ts
- Release — package.json, package-lock.json, .gitignore, scripts/after-pack.cjs, scripts/check-release.js, scripts/sbom.js, scripts/smoke.js, scripts/static.js
- Automation — .github/dependabot.yml and .github/workflows/{ci,codeql,provenance}.yml
- Documentation — README.md, SECURITY.md, PRIVACY.md, CHANGELOG.md, docs/{data-flow,threat-model,security-audit,release-readiness,verification}.md. Demo screenshots interviews.png and roadmap.png regenerated by tests. This inventory is based on edits and generated outputs. No Git diff exists.

## Reference guidance

- [Electron security](https://www.electronjs.org/docs/latest/tutorial/security/)
- [Context isolation](https://www.electronjs.org/docs/latest/tutorial/context-isolation)
- [IPC](https://www.electronjs.org/docs/latest/tutorial/ipc)
- [Fuses](https://www.electronjs.org/docs/latest/tutorial/fuses)
- [safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage)
- [Sign in with ChatGPT](https://developers.openai.com/siwc/quickstart)
- [Open source token sharing](https://developers.openai.com/siwc/token-sharing-open-source)
- [OAuth flow](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
- [Profiles and sessions](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)
- [Inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)
- [Preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)
- [OWASP prompt injection](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html)
- [OWASP SSRF](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- [OWASP uploads](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
- [GitHub security](https://docs.github.com/en/code-security)
- [Secure Actions](https://docs.github.com/en/actions/reference/security/secure-use)
- [Removing sensitive data](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)
- [Attestations](https://docs.github.com/en/actions/concepts/security/artifact-attestations)
- [Electron releases](https://releases.electronjs.org/)
- [Windows signing](https://www.electron.build/v26/docs/features/code-signing/)
- [Private vulnerability reporting](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository)
- [GitHub attest action](https://github.com/actions/attest)
