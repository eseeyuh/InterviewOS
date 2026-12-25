# How InterviewOS handles your information

## On this computer

The Windows profile normally lives under `%APPDATA%\InterviewOS`. Electron also creates application caches and local storage, including your theme. A random installation identifier is stored in installation.id. Existing installations retain their registered host ID inside the encrypted vault. The vault stores profile identities, issued client IDs and tokens using Electron safeStorage and Windows OS encryption. The operating system account and device remain part of the trust boundary.

interviews.sqlite contains account identifiers, display name, model choice, employer and role, interview dates, descriptions, locations, URLs, résumé filenames and extracted text, research, references, checklist items and progress. It also records run status, stage, model, duration, retries, token counts when supplied and limited error categories. **SQLite, journals, backups and JSON exports are unencrypted.** Protect the device and backups. There is no analytics service, automatic diagnostic upload or cross-device sync.

PDF, DOCX and UTF-8 TXT files are read locally, up to 8,000,000 bytes. Processing keeps up to 30,000 characters and reads up to 20 PDF pages. The original file stays in place. Avoid sensitive information in uploads and postings. Demo uses separate local records and no inference. Loading a saved session at app startup can contact OpenAI. Fetching a posting or following a link can contact an external site, including in Demo.

## Network activity

- Sign-in opens the system browser for OpenAI authorization. The app exchanges the local callback code, verifies identity, retrieves eligible models and renews sessions. The provider receives registration and session information. Browser history may contain sign-in URLs. Never share them.
- Posting extraction requests the supplied URL and validated redirects directly. Sites can see the IP address, URL and basic request metadata. HTTP is unencrypted. Prefer public HTTPS pages without private query parameters. Opened sources use the default browser and its own cookies and redirect rules.
- Research sends job information, selected model and relevant evidence to OpenAI. Public research can use hosted web search for employer, role and interview information. Search queries may reach search providers. Do not paste private notes in job fields. The dedicated résumé field is excluded from search-enabled requests.
- The roadmap request has no search tool. It can include a previous candidate summary or up to 9,000 characters of extracted résumé text. Some contact information, identifiers and instruction-like phrases are filtered heuristically. Names, projects and other identifying details can remain. Repair requests may resend results. Cancelling may leave already processed usage. Requests use `store: false`. Provider processing and retention still depend on applicable policies. See [OpenAI privacy](https://openai.com/policies/privacy-policy/) and [ChatGPT data controls](https://help.openai.com/en/articles/7730893-data-controls-faq).

## Your choices

Use Export JSON to create a new local file. It includes interview fields, résumé filename, research, sources and progress. It excludes the extracted résumé body and authentication records. Generated content can still reflect personal details. Review before sharing. Archiving hides a record. Deleting an interview removes its related database rows. Clear local data removes this workspace and its local account registration. Application preferences, other workspaces, original documents, exports, backups and provider records can remain. Deletion cannot guarantee physical erasure.

Signing out clears local session tokens on a successful vault write and attempts to revoke the renewable session. The saved profile and interviews remain for reconnection. To withdraw access, disconnect InterviewOS in ChatGPT Settings, especially after an incomplete logout. Removing the portable folder alone leaves the user profile intact.
