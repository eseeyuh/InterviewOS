# InterviewOS security policy

## Scope and reporting

The v0.1.0-alpha release contains source code only. Only the current development line receives fixes. Older private builds have no support commitment. No public release or response SLA has been announced.

**Private channel pending configuration.** The repository owner must enable GitHub private vulnerability reporting under Settings → Advanced Security (or Code security) → Private vulnerability reporting. Verify the Security → Report a vulnerability button from a non-maintainer account before accepting reports. Until that exists, use an established private maintainer contact if you have one. Otherwise wait for a verified channel. Do not put sensitive reports in public issues or discussions.

Send the affected version, OS, relevant feature, expected and observed behaviour, impact, a harmless synthetic reproduction and any proposed mitigation. Omit credentials, callback URLs, personal résumés, screenshots with identifiers and database contents. Coordinate disclosure privately until users have a fix or mitigation. Test only isolated installations and synthetic data under your control. Third-party services, other people's accounts, account attacks and disruptive testing are outside scope.

## Boundaries and incident response

SQLite and exports are readable by processes with file access. The OS credential store cannot protect against all malware running as you. Treat sources, imported documents and AI claims as untrusted. See [privacy](PRIVACY.md) and [threat model](docs/threat-model.md).

If credentials may have leaked, stop using the affected build. From a trusted device disconnect InterviewOS in ChatGPT Settings, review sessions and follow the provider's account recovery guidance. Sign out locally, address device compromise and reconnect only on a trusted build. Report privately without including the token. Maintainers must coordinate credential invalidation with owners, identify affected artifacts, restrict distribution and review history, mirrors and caches. Obtain approval for history changes. Removing a file cannot invalidate a credential.

## Maintenance

Monitor security alerts and weekly dependency updates. Triage reachability, affected versions, severity and exposure privately. Keep a regression case, review dependencies and installation hooks, run the complete [verification sequence](docs/release-readiness.md) and request independent review. Block compromised releases. Issue a new semantic patch version for compatible fixes, update [the changelog](CHANGELOG.md), sign, attest and publish fresh checksums through the approved release process. Never replace prior artifacts silently. Use a coordinated advisory and release notes to notify affected users with remedial steps. Reassess risk after rollout.
