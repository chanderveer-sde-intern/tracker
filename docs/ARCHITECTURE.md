# Architecture

## Components

```mermaid
flowchart LR
  subgraph visitor["Visitor's browser (any website)"]
    SDK["SDK<br/>rrweb, clicks, scroll, navigation<br/>queue + IndexedDB outbox"]
  end
  subgraph server["Your server"]
    API["API (Express)<br/>validation, auth, rate limits"]
    DB[("PostgreSQL")]
    FS[("Screenshot files<br/>api/storage")]
  end
  subgraph admin["Admin's browser"]
    DASH["Dashboard (React)<br/>projects, sessions, replay"]
  end

  SDK -- "POST /sessions, /events/batch, /screenshots<br/>(project key + allowed origin)" --> API
  DASH -- "GET /projects, /sessions, /replay ...<br/>(login token)" --> API
  API --> DB
  API --> FS
```

The SDK and the dashboard never talk to each other. The API is the only part that touches the database and the files.

## What happens to one batch of events

```mermaid
sequenceDiagram
  participant S as SDK
  participant O as IndexedDB outbox
  participant A as API
  participant D as PostgreSQL

  S->>O: save batch (new batchId)
  S->>A: POST /events/batch
  alt network down or 5xx
    A--xS: no answer / error
    Note over S,O: batch stays in the outbox, retried with backoff or when the browser is back online
    S->>A: POST /events/batch (same batchId)
  end
  A->>A: check project key and origin, validate body
  A->>D: one transaction: insert batch row, insert events, update session summary
  alt batchId already stored
    D-->>A: unique violation
    A-->>S: 200 duplicate (nothing stored twice)
  else new batch
    A-->>S: 201 accepted
  end
  S->>O: delete batch
```

## Database (ER diagram)

```mermaid
erDiagram
  PROJECTS ||--o{ SESSIONS : has
  SESSIONS ||--o{ EVENT_BATCHES : receives
  SESSIONS ||--o{ EVENTS : records
  EVENT_BATCHES ||--o{ EVENTS : contains
  SESSIONS ||--o{ SCREENSHOTS : has

  PROJECTS {
    uuid id PK
    text name
    text project_key UK
    text_array allowed_origins
    timestamp created_at
  }
  SESSIONS {
    text id PK "made by the SDK"
    uuid project_id FK
    timestamp started_at
    timestamp ended_at
    text user_agent
    text entry_url
    timestamp first_event_at
    timestamp last_event_at
    int event_count
    int page_count
    timestamp updated_at
  }
  EVENT_BATCHES {
    text id PK "batch_id, makes retries safe"
    text session_id FK
    int event_count
    timestamp received_at
  }
  EVENTS {
    uuid id PK
    int seq "insertion order"
    text session_id FK
    text batch_id FK
    text type "rrweb click scroll navigation"
    json data
    timestamp timestamp
    timestamp created_at
  }
  SCREENSHOTS {
    uuid id PK
    text session_id FK
    text url
    text label
    text mime_type
    int size_bytes
    int width
    int height
    text storage_key "file path in storage"
    timestamp captured_at
    timestamp created_at
  }
  ADMIN_USERS {
    uuid id PK
    text email UK
    text password_hash
    timestamp created_at
  }
```

`ADMIN_USERS` stands alone: it holds the people who can log in to the dashboard.

Deleting a project or a session removes everything below it (database cascade); the API also deletes the screenshot files.

## Who is responsible for what

| Part | Folder | Responsibility |
|---|---|---|
| Collector | `sdk/` | Records the visit, batches events, delivers them reliably, applies privacy rules in the browser |
| Backend | `api/` | Checks keys and origins, validates, stores, serves data to the dashboard, enforces login and limits |
| Viewer | `dashboard/` | Login, project selector, session list, timeline, screenshots, replay player |
| Demo customer | `test-site/` | A website that installs the SDK like a real customer |

## Key design decisions

| Decision | Reason |
|---|---|
| Batches with a client-made `batchId` | Retries are safe: the server stores each batch once |
| Outbox in IndexedDB | Events survive network loss and closed tabs |
| `seq` column besides `timestamp` | Events in the same millisecond keep their true order (rrweb Meta, then snapshot) |
| Summary columns on `sessions` | The session list never has to count millions of events |
| Privacy rules in the SDK | Sensitive data never leaves the visitor's browser |
| Two CORS policies | Any website may reach the SDK routes (checked per project); only the dashboard may call admin routes |
| scrypt for passwords, JWT for login | No native add-ons needed; standard, well understood |
