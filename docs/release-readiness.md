# v0.1.0-alpha release status

This alpha contains source code only. No Windows executable, account, installation ID or prebuilt application profile belongs in the repository. Demo data is fictional. Use a separate OS account or fresh Electron profile when evaluating a build on a machine with an existing installation.

## Verification scope

The [historical security review](security-audit.md) recorded 29 passed, eight blocked and one incompletely verified control out of 38 for a previous private build. Those counts describe the original assessment. They are not a certification of this release. No independent security audit has been completed.

Use the [README](../README.md) test sequence on a clean checkout. The automated suite uses synthetic accounts and mocked AI responses. The packaged smoke test uses two fresh profiles on the same machine. It checks distinct installation IDs, empty account and interview tables, no session vault, the sign-in option, Demo navigation, document import and checklist persistence. It cannot establish live provider eligibility.

## Remaining work

- Before public hosting, review the staged content and full new history with Gitleaks. Recheck the GitHub owner and visibility before any push. Enable secret scanning, push protection, dependency alerts and private vulnerability reporting where supported. Verify hosted CI and CodeQL results.
- Before distributing binaries, verify hard limits on PDF expansion and native memory. Repeat first-run checks on an independent Windows machine. With explicit consent, verify registration, switching, inference, logout and eligibility errors with a separate eligible ChatGPT account. Arrange an independent review.
- Require an approved signing identity, a timestamped signature, verified provenance and checksums for the exact final artifacts. The manual provenance workflow requires a protected version tag, explicit ENABLE_BINARY_PROVENANCE opt-in and a release-approval environment. Leave it disabled for the alpha. Configure mandatory reviewers before use.
- No auto-updater is included. Future updates must authenticate publishers and metadata, verify artifact digests, use trusted HTTPS channels, prevent unauthorized downgrade, notify users and support safe rollback.
