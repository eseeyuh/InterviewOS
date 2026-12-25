# Threat model

Protect session credentials, account boundaries, interview records, contact details, progress, subscription allowance and the authenticity of distributed code. See [the data flow](data-flow.md).

| Actor or input | Boundary and controls | Remaining exposure |
|---|---|---|
| Unexpected browser callback | Main binds ephemeral IPv4 loopback. S256, random state and nonce, one-shot callback, jose signature, issuer, audience, expiry, identity and scope checks | Local interference can interrupt login. Test real provider behaviour separately. |
| Compromised page or renderer | Local packaged content, CSP, isolated sandbox, no Node, denied permissions and navigation, one typed IPC channel with sender and ownership checks | An active UI can request permitted operations. A compromised OS user is outside this boundary. |
| Other account or stale job | Verified subject and issued client key the repository. Demo is separate. SQL parameters, transactions and foreign keys protect related rows. | Same-user file access bypasses application permissions. Backups and exports require separate controls. |
| Hostile posting or source | Scheme and DNS checks, address pinning, per-hop checks, document and time limits. HTML is parsed as data. | Public sites see requests. Browser navigation after handoff is outside app control. |
| Malformed résumé | File limits, DOCX metadata and streaming caps, PDF text only, no external document fetch, worker deadline and heap limits | Worker threads share process privileges. Native allocations and PDF expansion lack a hard total byte limit. |
| Untrusted user text, retrieved instructions or invented citations | Field selection, limited tools, separate instructions and data, no search with résumé, schema and citation checks, escaped text, bounded repairs | Models can still err, echo personal information or misunderstand evidence. URL membership does not establish truth. |
| Compromised dependency or distributor | Lock integrity, restricted scripts, pinned workflows, content inventory, ASAR integrity and checksums | Advisory databases have gaps. Unsigned binaries can be replaced along with their checksum. Remote protections and independent review remain pending. |

Revisit this model before adding new tools, telemetry, remote content, installers, update clients or new account providers.
