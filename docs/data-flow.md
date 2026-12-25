# Data flow

```mermaid
flowchart LR
  User --> UI[Sandboxed React UI]
  UI -->|fixed command and file bytes| Bridge[Isolated preload]
  Bridge -->|validated IPC| Main[Electron main]
  Main -->|owner scoped SQL| DB[(Local SQLite)]
  Main -->|encrypted session| Vault[OS safeStorage]
  Main -->|authorization| Browser[System browser]
  Browser -->|temporary loopback callback| Main
  Main -->|exchange and refresh| Auth[OpenAI identity]
  Main -->|public URL and pinned address| Site[Vacancy website]
  Main -->|bytes| Worker[Bounded text parser]
  Worker -->|plain text| Main
  Main -->|job fields| Search[OpenAI with web search]
  Main -->|evidence and filtered candidate text| Plan[OpenAI without web search]
  Search -->|validated evidence| Main
  Plan -->|validated topics| Main
  Main -->|user selected new file| Export[Plain JSON]
  Main -->|workspace projection| UI
```

Only the main service attaches credentials to the designated service endpoints. The browser can receive a returning-account ID hint through the official authorization URL. The extraction client has no session cookies or authorization headers. Source clicks leave the app after membership and destination checks.

The draft, extracted text and generated sections persist locally. The in-memory posting cache expires on use after one hour and resets on session changes. Eligible account-scoped company summaries can be reused for 24 hours. Logs of stage outcomes stay in the local database until associated records are removed. See [privacy](../PRIVACY.md) for limits and deletion.
