# EduGazer Codebase Review

Below is a comprehensive architectural overview and file-level review of the three core applications in the EduGazer repository: the **Chrome Extension**, the Node.js **Server**, and the React **Dashboard**.

---

## 1. Extension (`apps/extension`)

### Brief Description

The Chrome extension is responsible for observing student behavior during live Google Meet sessions. It captures live webcam data via WebGazer for eye-tracking (focused vs. distracted), extracts live captions from the Meet DOM (for AI transcript generation), and interacts with the student (via UI overlays, nudges, and connection status indicators).

### Folder Structure

```
apps/extension/
├── background.js       # Background service worker (WebSocket, state management)
├── content.js          # Injected script into Google Meet (DOM scraping, tracking)
├── popup.html / .js    # Extension popup UI (Identity & configuration)
├── calibration.html/js # UI for calibrating the eye-tracker
├── webgazer.js         # Core gaze-tracking library
└── manifest.json       # Chrome extension config
```

### Files & Explanation

- **`background.js`**: Runs dynamically in the background. It manages the Socket.IO connection to the `server` and acts as the communications bridge. It listens for DOM-derived events from `content.js` and relays them as `report:attention` or `report:transcript` sockets to the backend. It also listens for server commands (like `student:nudge`) and triggers native Chrome Notifications.
- **`content.js`**: Injected directly into the Google Meet DOM (`meet.google.com/*`). Responsibilities include:
  - Scraping the DOM for the user's name (`detectViaEmail`, `detectViaXPath`), with fallback polling for late discovery.
  - Injecting UI overlays into the Meet interface (calibration buttons, floating connection status `wg-conn-dot`).
  - Running `webgazer.js` on the browser to track eye movement, determining FOCUSED/DISTRACTED states. It applies a majority-vote debouncing algorithm over window blur/focus events.
  - Monitoring the DOM for live speech captions, processing text chunks through a 2-second grace period array, catching mic/cam toggles, and relaying these events.
- **`popup.html` / `popup.js`**: The UI users click in the Chrome toolbar. Allows setting up the server URL (`fractal.qzz.io` fallback) and configuring their student identity (username, email). Shows live WebSocket connection status via background messages.
- **`manifest.json`**: Grants necessary permissions (`storage`, `tabs`, `notifications`, `activeTab`, `scripting`) and configures background and content scripts enforcing Manifest V3 constraints.

### Extra Descriptions

The extension employs a multi-strategy transcript engine that relies on observing Meet's specific caption DOM nodes. Because Google Meet frequently updates its classes, it employs a fallback strategy watching the `[data-captions-display-area]`. The extension relies on a locally stored `wgtok` (WebGazer validation token) appended to the Meet URL to authenticate socket payloads automatically upon joining the class.

---

## 2. Server (`apps/server`)

### Brief Description

The Node.js/Express backend that acts as the source of truth for the entire ecosystem. It manages an ultra-fast SQLite database, handles REST API endpoints utilized by the dashboard, and acts as a Socket.IO real-time hub connecting the Chrome extension (students) to the Dashboard (teachers). It also pipelines transcript data to Ollama to generate AI behavioral reports.

### Folder Structure

```
apps/server/
├── src/
│   ├── index.ts        # Main Express and Socket.IO server entrypoint
│   ├── db.ts           # SQLite Database access layer and metrics logic
│   └── shared.ts       # Shared utility functions
└── database.sqlite     # (Generated) SQLite database file
```

### Files & Explanation

- **`index.ts`**: The core server logic. It boots the Express HTTP app and sets up Socket.IO. It handles dynamic socket routing, joining attendees to rooms based on normalized `meeting_link` strings. It acts as the routing middleman for events like `teacher:nudge` from the dashboard to `student:nudge` on the extension. Contains routes for saving session metrics, fetching history, handling CSV data, and a POST trigger that calls the external Ollama endpoint with the accumulated text logs for AI summarization.
- **`db.ts`**: Uses the `better-sqlite3` library for synchronous, fast database access. Handles everything from basic CRUD (users, sessions, notes, transcripts) to very complex aggregations (e.g., `getSessionMetrics`). Built for performance, it avoids N+1 query problems by pre-loading session events into memory (`O(1)` map lookups) for expensive charts (e.g. tracking "Peak Distraction" times).
- **`shared.ts`**: Contains pure helper utilities used across the ecosystem, primarily `normalizeMeetingLink` which strips query parameters to ensure `https://meet.google.com/abc-defg-hij` maps to the exact same room ID as `abc-defg-hij`.

### Database & Architecture (Extra Description)

The server runs on a synchronous SQLite database using WAL (Write-Ahead Log) mode to permit concurrent reads and writes simultaneously without locking the thread.

- **Events Table**: The backbone tracking metric. Every state change (FOCUSED, DISTRACTED, NO_FACE) is an append-only event.
- **Transcripts**: Real-time transcripts are pushed to both an in-memory ring buffer (to support instant "context recovery" when a student returns from a distraction) and persisted to SQLite for the end-of-class AI reporter.
- **Socket Rooms**: The server natively uses normalized `meeting_link` strings as Socket.io rooms. Teachers and students in the same standard Meet URL automatically join the exact same internal room, isolating data perfectly.

```mermaid
erDiagram
    SESSIONS ||--o{ EVENTS : "has many"
    SESSIONS ||--o{ TRANSCRIPTS : "contains"
    SESSIONS ||--o{ NOTES : "has"
    USERS ||--o{ EVENTS : "generates"
    TEACHERS }o--o{ SESSIONS : "manages"
```

---

## 3. Dashboard (`apps/dashboard2`)

### Brief Description

A modernized React/Vite Single Page Application (SPA) serving as the interface for teachers. It provides a real-time monitor of live classes, as well as an extensive historical analytics suite to review past sessions and AI-generated text summaries.

### Folder Structure

```
apps/dashboard2/
├── src/
│   ├── App.tsx                    # Main app state machine / Router
│   ├── components/                # Modular React UI views
│   │   ├── LiveDashboard.tsx      # Real-time student grid & metrics
│   │   ├── SessionDetailView.tsx  # Analytics and AI report for past sessions
│   │   ├── StudentDetailView.tsx  # Deep dive into a single student's history
│   │   ├── HistoryView.tsx        # List of all past sessions
│   │   └── AuthScreen.tsx         # Teacher login/registration
│   └── index.css / theme.ts       # Mantine UI global styles & tokens
```

### Files & Explanation

- **`App.tsx`**: Uses an explicit finite state machine (`viewState`) to navigate the teacher between conceptual views (e.g., `AUTH`, `LIVE_PROMPT`, `LIVE_DASHBOARD`, `HISTORY`). It holds the master Socket.IO connection for the teacher, processing incoming `class:update` events to keep the active student dictionary fresh.
- **`LiveDashboard.tsx`**: The real-time operations view. Subscribes to the live `students` state passed down from `App.tsx` and renders a responsive data grid. Visually highlights distracted students with red indicators, computes live aggregate class scores, and provides the "Nudge" button to send an alert overlay to a student's Chrome window.
- **`SessionDetailView.tsx`**: The primary post-class analytics view. Pulls historical data from the REST API (`/api/session/:id/metrics`) to map timeline area charts of the class focus level. Provides CSV exports of engagement, allows file note uploads for the class, and generates/views the final Ollama AI behavior report. Assures multi-tenant data privacy by fetching sessions securely by `teacherId`.
- **`StudentDetailView.tsx`**: Allows the teacher to click on a specific user ID and instantly see an aggregate of their timeline, lifetime engagement score average, and a history of their past attendances and nudges.

### Extra Descriptions

The dashboard UI heavily utilizes `@mantine/core` for accessible, premium polished UI components (Cards, Badges, Modals) and `@mantine/charts` for mapping the timeline area arrays effectively. The communication strategy is hybrid: real-time updates use active `Socket.io` event listeners, while historical metrics and AI report polling utilize standard `fetch()` mechanisms to the server's REST API.

---

## Architectural Data Flow

```mermaid
graph TD
    subgraph Extension["Chrome Extension (Student)"]
        C[content.js] -->|Scraping / Webgazer| B[background.js]
        P[popup.js] -.->|Settings| B
        C_N[Nudge Overlay]
    end

    subgraph Backend["Node/Express API (Server)"]
        B <-->|Socket.io| S[index.ts / sockets]
        S <--> DB[(SQLite database)]
        S -->|HTTP POST| OLLAMA[Ollama Llama 3 API]
    end

    subgraph Web["React Dashboard (Teacher)"]
        D[App.tsx] <-->|Socket.io 'class:update'| S
        D2[SessionDetailView] -->|REST fetch()| S
        D_N[LiveDashboard 'Nudge' btn]
    end

    %% Key Workflows
    C --"FOCUSED/DISTRACTED"--> B
    B --"report:attention"--> S
    S --"emit live status"--> D

    D_N --"teacher:nudge"--> S
    S --"student:nudge"--> B
    B --"trigger notification"--> C_N
```
