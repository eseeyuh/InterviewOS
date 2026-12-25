# InterviewOS · v0.1.0-alpha

**Source-only alpha for Windows x64.** No installer or executable is distributed. The application is still under development and has not undergone an independent security audit.

A desktop workspace for deciding what to prepare for a specific interview. Job descriptions, company material and candidate accounts often disagree or cover different roles. InterviewOS keeps the evidence alongside the conclusions and turns priorities into a checklist you can edit.

![Fictional interview dashboard](docs/interviews.png)

## Features

- Create interviews manually or import public job postings. Attach an optional PDF, DOCX or TXT résumé.
- Review company and role research, compare reported and predicted questions, and follow citations.
- Track preparation topics across restarts, add custom tasks, resume incomplete research and export a workspace record as JSON.

## Explore with fictional data

After building locally, choose **Explore Demo Mode** for fictional AI Engineer and Data Analyst examples. Open any interview and select **Preparation Roadmap**. Check, add, reorder or filter topics. Exit from Settings and re-enter Demo Mode to revisit your changes. Demo never requests AI inference. Extract details still contacts a public URL if you request it.

![Preparation checklist](docs/roadmap.png)

## Install and develop from source

Open PowerShell in the repository root. Use Node.js 24.x with npm, Git and Windows x64. The tested environment used Node 24.18.0 and Electron 45.8.2. A first build requires access to npm and Electron release downloads.

```powershell
npm ci --ignore-scripts
npm run dev
```

To avoid opening an existing profile on a shared machine, use the following instead of `npm run dev` after installing dependencies.

```powershell
npm run build
$profileDir = Join-Path $env:TEMP ("InterviewOS-demo-" + [guid]::NewGuid())
.\node_modules\.bin\electron.cmd . "--user-data-dir=$profileDir"
```

Development rebuilds the renderer and desktop entry points and launches Electron. Rerun after edits. Use `npm start` to launch an existing build. If PowerShell blocks npm.ps1, use npm.cmd.

## Connect ChatGPT

1. Exit Demo Mode. Choose **Continue with ChatGPT** for a new registration or **Reconnect** for an existing one. Approve the application in the system browser. Allow its temporary 127.0.0.1 callback.
2. Check the account and select an available model in Settings. Use your own ChatGPT account with permission for direct plan usage. Availability, web tools, restrictions and limits depend on the account, model and workspace. No API key or fallback billing path is used.
3. Create an interview. A blank draft is valid. Enter a company, title, description or accessible posting URL for research. Choose **Extract details** to review the posting. Existing entries take precedence. Add an optional résumé and select screening, technical and coding, or leave the stage undecided.
4. Start research. Each stage saves locally. Use Overview to cancel, retry or resume. Individual sections can be regenerated. Review unsupported claims, distinguish candidate reports from predictions and open original citations. Regenerating the roadmap can replace unfinished AI suggestions. Custom and completed topics are retained.
5. Export JSON, delete records, disconnect or clear the current workspace in Settings. Disconnect keeps the local registration for later sign-in. Clearing removes it.

The client follows OpenAI’s [registration guide](https://developers.openai.com/siwc/token-sharing-open-source/sign-in), [session lifecycle](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions), [model and inference contract](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) and [preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations). It verifies the OIDC signature, issuer, audience, expiration and nonce, binds returning profiles to the original subject and client, and checks the direct plan scope. Model slugs come from the account catalogue. Responses use streaming with storage disabled. There is no ChatGPT history sync.

## Technology stack and architecture

Electron hosts a React and TypeScript interface built with Vite, Zustand and Tailwind CSS. The main process uses Node SQLite, Zod and jose. Tests use Vitest and Playwright.

```mermaid
flowchart LR
  UI[React 19 · Router · Zustand · Tailwind · Lucide] --> Bridge[Sandboxed preload]
  Bridge --> IPC[Main process · Zod validation]
  IPC --> Repo[Scoped repository]
  Repo --> DB[(Node SQLite)]
  IPC --> Engine[Research orchestrator]
  Engine --> Repo
  Engine --> AI[Responses stream]
  IPC --> Account[OAuth and PKCE]
  Account --> Vault[OS protected vault]
  Account --> AI
  IPC --> Extract[HTML · PDF · DOCX · TXT]
```

Strict TypeScript is shared between Vite and Electron. The main and preload entries use esbuild. The initial migration and restart recovery live in `src/main/database.ts`. Prompts and workflow version live in `src/main/prompts.ts`.

```mermaid
flowchart TD
  A[Local posting extraction] --> B[Company and role with cited products and skills]
  B --> C[Interview reports and predicted questions]
  C --> D[Personalised checklist without web search]
  B -. usable partial context .-> D
```

The five tabs are Overview, Company, Role Analysis, Interview Experiences and Preparation Roadmap. Overview and Company read the same description. Only the employer homepage and candidate account links are shown. JSON export retains source details. Older reports are condensed locally and stay in the database.

A new complete run normally makes three model requests. The first combines employer identification, product research, role expectations, skills and brief technical context. Interview reports use the employer, stage, role and compact skill context. The checklist request includes the relevant evidence keys and candidate information without enabling search. An exact account, vacancy, model and workflow match may reuse a validated company and role summary for 24 hours. Explicit regeneration bypasses that cache. No formatting call is needed to change tabs. Completion events that supply input and output token counts are recorded in local stage diagnostics.

Stages run sequentially. Completed sections are reused on resume. Missing, failed and web-limited sections can be retried. Generate Roadmap also works before research finishes. Preliminary roadmaps use available inputs and validated findings, and can be refined after recovery. Completed and custom topics survive regeneration. A local diagnostics table records run and stage identifiers, model, response status, safe validation paths, retries and duration. It excludes prompts, credentials and response bodies. Posting extraction caches up to 25 entries in memory for one hour. Model responses use structured output where available, Zod validation and one bounded format repair. The client checks source URLs against returned search results or annotations. This confirms provenance only. It cannot establish that a page supports a claim or that a review is authentic. Search restrictions and missing citations appear in the workspace. Ready requires completed research, linked external evidence and a persisted roadmap. Source provenance does not prove the claims.

## Tests and packaging

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Strict TypeScript |
| `npm run lint` | ESLint |
| `npm run format` | Prettier |
| `npm test` | Vitest unit, integration and synthetic evaluations |
| `npm run evaluate` | Four profession fixtures and two evidence/validation checks |
| `npm run e2e` | Build and run Playwright against Electron using a temporary profile |
| `npm run build` | Compile to dist |
| `npm run package` | Electron Builder Windows folder under release-security/win-unpacked |
| `npm audit --omit=dev` | Check production dependencies |

Run `npm run test:security`, `npm run check:static` and `npm run e2e` before packaging. Then run `npm run check:release`, `npm run test:packaged` and `npm run sbom`. Packaged tests use an isolated browser pipe and the synthetic PDF generated by e2e. Desktop tests write fictional demo screenshots to `test-results/`. CI runs synthetic tests without real accounts. Synthetic evaluation checks fixed outputs for expected keywords, stage direction, citation membership and unsupported claims. It does not measure live model accuracy. See [verification notes](docs/release-readiness.md).

## Privacy and limitations

- SQLite in the Electron user data directory (normally `%APPDATA%\InterviewOS\interviews.sqlite` on Windows) stores local interview data, including extracted résumé text, in plaintext. Protect the OS account and disk. Credentials use a separate encrypted vault. No analytics. See [Privacy](PRIVACY.md) and [security notes](SECURITY.md).
- Job links contact the posting host. Research sends job details, relevant findings and optional résumé text to OpenAI. Public web research occurs before résumé analysis. Never paste private résumé content into the vacancy fields. Exported findings may contain personal information.
- Only static, publicly accessible HTML is parsed. Sites requiring scripts, login or consent can require manual entry. Imports accept up to 8 MB. PDF extraction reads the first 20 pages without OCR. Résumé text is limited to 30,000 characters.
- The app processes one workflow at a time. Changes to inputs can invalidate prior sections. Regenerate dependent sections after manual refreshes. Topic matching uses normalized word overlap and can miss paraphrases.
- Windows x64 is the tested target. Other operating systems and signed installers remain future work. Before public release, validate live account access, review citations across professions, improve document isolation, audit dependencies again and sign distribution builds.

## License

[MIT](LICENSE). See [Contributing](CONTRIBUTING.md) for development expectations.

See the [historical security review](docs/security-audit.md) and [remaining verification requirements](docs/release-readiness.md).
