# Task Assignment Application

The REST API tracks tasks and assigns them to developers based on required skills. It uses TypeScript, Node.js, Express 5 and PostgreSQL 16. The React frontend uses Ant Design and TanStack Query for task creation and list workflows.

## Getting Started

Docker with the Compose plugin is the only prerequisite. For custom settings, copy [`.env.example`](.env.example) to `.env` and edit it before starting the application from the repository root.

For automatic skill identification, set `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.5-flash-lite` in the root `.env`. This [model](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) supports structured JSON output. Set `GEMINI_REQUESTS_PER_MINUTE` to a positive integer within your [project quota](https://ai.google.dev/gemini-api/docs/rate-limits). The default is 5. Keep the key local and backend-only.

The app runs without these credentials. Tasks saved without skills will then enter `failed` and remain unassignable. Configuring Gemini later does not requeue failed tasks. Use non-sensitive titles and skill names because the backend sends these to Gemini.

```sh
docker compose up --build
```

- **Frontend** `http://localhost:5173` (host port configurable via `FRONTEND_PORT`)
- **API base URL** `http://localhost:3000/api` (host port configurable via `PORT`)
- **PostgreSQL** `localhost:5432`

Compose derives the backend's allowed browser origin (`CORS_ORIGIN`) and the frontend's API URL (`VITE_API_BASE_URL`) from these host ports. Override both URLs in the root `.env` when using a different hostname. Vite reads `VITE_*` values at build time, so keep secrets out of them and rebuild the frontend after changes.

Set `MAX_TASK_DEPTH` in the root `.env` before startup. It defaults to 5 and must be an integer from 3 to 10. Invalid values prevent startup. The root counts as level 1 (depth 0 in the wireframe). Lowering the limit affects new trees only. Existing deeper tasks remain readable and editable.

The backend container applies pending migrations and seeds developers and skills on startup. Repeated seeding preserves tasks and avoids duplicates.

If overriding `POSTGRES_*`, use URI-safe values. Changing these variables does not reconfigure an existing database volume.

`docker compose down` preserves data. **`docker compose down -v` deletes the application and test databases.**

### Evaluator smoke check

1. Open the frontend and check API availability at `http://localhost:3000/api/health`.
2. Create a task requiring Frontend with a subtask requiring Backend. The parent should offer Alice and Carol as assignees. Mark the child Done before marking the parent Done.
3. With a working Gemini key, create a task titled “Build a responsive homepage” with no skills selected. The Task List should show generation in progress and then display the inferred skills. Without a key, this step ends in a failed generation state.

## API Reference

Paths are relative to `/api`. Resource responses wrap a single object or an array in `data`. IDs range from 1 to 2,147,483,647. Path parameters (`:id`) accept decimal digits only.

| Method | Path                 | Success | Response                                              |
| ------ | -------------------- | ------- | ----------------------------------------------------- |
| GET    | `/health`            | 200     | `{"status":"ok"}` for HTTP availability only          |
| GET    | `/tasks`             | 200     | Root tasks with nested descendants                    |
| GET    | `/tasks/constraints` | 200     | Effective hierarchy depth and per-request task limits |
| GET    | `/tasks/:id`         | 200     | Requested task and all its descendants                |
| POST   | `/tasks`             | 201     | Created task tree                                     |
| PATCH  | `/tasks/:id`         | 200     | Updated task only, without `subtasks`                 |
| GET    | `/developers`        | 200     | Developers ordered by ID                              |
| GET    | `/developers/:id`    | 200     | Developer                                             |
| GET    | `/skills`            | 200     | Skills ordered by ID                                  |
| GET    | `/skills/:id`        | 200     | Skill                                                 |

### Task requests

`POST /tasks` and `PATCH /tasks/:id` accept `application/json`. Unknown fields and null characters in titles or skill names are invalid.

| Field         | Type              | POST                | PATCH    | Constraints                                                                                             |
| ------------- | ----------------- | ------------------- | -------- | ------------------------------------------------------------------------------------------------------- |
| `title`       | string            | Required            | —        | 1–500 characters after trimming                                                                         |
| `skills`      | string[]          | Defaults to `[]`    | —        | Existing names, each 1–100 characters after trimming. Case, whitespace and duplicate names are ignored. |
| `developerId` | integer or `null` | Defaults to `null`  | Optional | Existing developer ID or `null` for no assignee                                                         |
| `status`      | string            | Defaults to `To-do` | Optional | `To-do`, `In-Progress` or `Done`                                                                        |
| `subtasks`    | task[]            | Defaults to `[]`    | —        | Nested creation objects with the same fields and independent defaults                                   |

Submit one new root and its nested `subtasks` in a single POST. Nesting defines the relationships. The server generates all IDs and rejects client-supplied `id` and `parentId`. Omit `subtasks` or use `[]` for a leaf.

`GET /tasks/constraints` returns `{ "data": { "maxDepth": 5, "maxTasks": 20 } }` by default. Depth counts the root as level 1. The task count includes the root and all descendants in one POST. The task count is an application-level creation limit and is separate from Express's JSON request-size limit.

Each task has its own skills, assignee and status. Nothing is inherited or combined across levels. An assignee must have **all skills required by that task**. On POST, omitting `skills` or sending `[]` requests automatic identification and requires an omitted or null `developerId`. Providing explicit skills skips Gemini for that node. Violating these rules rejects the entire request with HTTP 400.

PATCH requires `developerId`, `status` or both. Omitted fields retain their values. An invalid combined update changes neither field. Complete tasks from the leaves up. To reopen a subtask, first reopen any completed ancestors from the root down. Status changes never propagate.

| Request            | Example body                                                                        |
| ------------------ | ----------------------------------------------------------------------------------- |
| `POST /tasks`      | `{"title":"Connect the dashboard","skills":["Frontend","Backend"],"developerId":3}` |
| `PATCH /tasks/:id` | `{"status":"In-Progress"}`                                                          |
| `PATCH /tasks/:id` | `{"developerId":null}`                                                              |

**Single Save example.** The parent requires Frontend, the first child requires Backend and the remaining two tasks independently enter background processing. All four can be drafted before any task has a database ID.

```json
{
  "title": "Build dashboard",
  "skills": ["Frontend"],
  "subtasks": [
    {
      "title": "Expose metrics API",
      "skills": ["Backend"],
      "subtasks": [{ "title": "Document response fields" }]
    },
    { "title": "Review dashboard" }
  ]
}
```

### Resource responses

- **Skill** objects contain `id` and `name`. Responses use the stored skill names and sort skills by ID.
- **Developer** objects contain `id`, `name` and `skills`.
- **Task** responses include a compact `assignee` object with only `id` and `name`. Unassigned tasks have `null` for both `assignee` and `developerId`.
- Every task includes `parentId` (`null` for roots). GET and POST include `subtasks` recursively, with `[]` for leaves. The list returns each task once, ordered among its siblings by creation time then ID.

**Task response** (`201 Created`)

```json
{
  "data": {
    "id": 1,
    "parentId": null,
    "subtasks": [],
    "title": "Connect the dashboard",
    "status": "To-do",
    "skillGenerationStatus": "not_required",
    "developerId": 3,
    "assignee": { "id": 3, "name": "Carol" },
    "skills": [
      { "id": 1, "name": "Frontend" },
      { "id": 2, "name": "Backend" }
    ],
    "createdAt": "2026-12-24T03:56:54.357Z"
  }
}
```

### Errors

Errors include `error.message`. When a developer lacks required skills, the message lists them. Schema validation failures also include `error.details` with a path and message per issue. Service validation errors include a task and field path when the failing node is known.

```json
{
  "error": {
    "message": "Validation failed",
    "details": [{ "path": "title", "message": "Task title is required" }]
  }
}
```

Invalid trees return HTTP 400, missing developers 404 and oversized bodies 413. A conflicting PATCH returns HTTP 409 with `error.code` set to `INCOMPLETE_SUBTASKS` or `PARENT_TASK_DONE` and a user-facing message.

## Design Decisions

### Frontend

The [React shell](frontend/src/App.tsx) sets up Ant Design for shared UI configuration, a TanStack Query client for server data and React Router's declarative `BrowserRouter` for browser history. Each mount gets its own query cache so tests stay isolated. Vite builds static assets, and `serve -s` returns the entry document for direct visits to client routes.

### Request handling and eligibility

Express 5 forwards rejected async route handlers to shared error middleware, keeping HTTP error mapping out of the services. Zod validates external input and supplies the task service's TypeScript types from the same [request schemas](backend/src/schemas/taskSchemas.ts).

The [task service](backend/src/services/taskService.ts) resolves skill names on creation and reads stored requirements on reassignment. Both paths use the same [eligibility rule](backend/src/domain/assignmentRules.ts) to compare skill IDs before the write transaction. Eligibility is checked only after requirements are known. The API cannot change those requirements or developer qualifications afterwards. Direct database writes can bypass the rule.

### Dependency rationale

| Libraries                                                | Role in this application                                                                                                            |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Ant Design and Ant Design Icons                          | Supply the editable task table, nested form controls, and consistent feedback.                                                      |
| TanStack Query, Axios, and React Router                  | Manage server cache and polling, centralise HTTP requests and error handling, and provide shareable SPA routes.                     |
| Vite and `serve`                                         | Build the frontend and serve the static bundle with fallback for direct visits to SPA routes.                                       |
| Express, CORS, Helmet, Zod, and http-status-codes        | Route requests, configure browser access and response headers, validate API and model data, and use named HTTP status codes.        |
| Postgres.js and node-pg-migrate                          | Keep SQL parameterised and transactions explicit, and apply versioned schema changes in development, tests, and Compose.            |
| Pino and dotenv                                          | Emit structured operational logs and support local configuration from environment files.                                            |
| Vitest, React Testing Library, jsdom, MSW, and Supertest | Exercise frontend workflows with mocked HTTP and verify the Express API against PostgreSQL without a separately running API server. |

### Data integrity

```mermaid
erDiagram
    developers ||--o{ developer_skills : has
    skills ||--o{ developer_skills : identifies
    developers o|--o{ tasks : handles
    tasks ||--o{ task_skills : requires
    tasks o|--o{ tasks : contains
    skills ||--o{ task_skills : identifies
```

Developers and tasks reference the same skill records through separate junction tables. This keeps developer qualifications independent of task requirements. Composite primary keys prevent duplicate links. Unique indexes on `LOWER(name)` prevent case variants of developer and skill names. A status constraint rejects invalid values, and deleting a developer clears the assignment without deleting the task.

### Part 4 — Task hierarchy

**Assessment requirements.** Subtasks have the same properties as tasks (4.1). Completion requires all descendants to be Done (4.2). The frontend supports drafting and saving a complete hierarchy in one request (4.3). The Task List displays the saved hierarchy.

**Backend assumptions and design decisions**

- **Validation.** To avoid a database lookup per task, the service fetches all requested skills in one query and all referenced developers in another. It skips either query when unnecessary. Each assignee is checked against that task's own requirements.
- **Atomic creation.** After validation, one transaction inserts parents before children so each child can reference its parent's generated ID. Skill links are inserted together. A failed write rolls back the entire tree.
- **Hierarchy and deletion.** An indexed nullable `tasks.parent_id` keeps existing tasks as roots. A foreign key, self-reference check and trigger enforce parent-first inserts and immutable links, preventing cycles. Database deletion cascades through the selected subtree and its skill links. Shared developers, skills and surviving task statuses are unchanged.
- **Limits.** The wireframe's three levels are illustrative. The configured depth (default 5, range 3–10) and 20 tasks per POST including the root bound creation work. Each title can contain up to 500 characters. Express's JSON request-size protection remains a separate transport limit. Reads always return the complete branch.
- **Frontend draft identity and presentation.** The creation page keeps draft nodes in an in-memory tree with stable internal keys and stores fields in one Ant Design form. A `useTaskDraft` hook owns tree changes, count and collapse state; keys do not depend on titles or sibling positions and are never sent as task identifiers. The UI does not add visible hierarchical numbering or permanent user-facing task IDs. Nested cards use progressive indentation. Collapse hides the clicked task's fields and full descendant branch while leaving its card header visible; the hidden subtree remains mounted for validation. The frontend reads limits from `GET /tasks/constraints` and blocks creation if that information is unavailable.
- **Draft removal.** Removing a non-empty subtask confirms that the complete descendant subtree will be discarded. Empty subtasks can be removed directly. Descendants are not promoted, and no persisted deletion API is involved.
- **Creation validation and errors.** Every task is validated before the single POST. Developer eligibility is task-specific. Done status requires all descendants to be Done; parent status is never changed automatically. Backend task paths are returned in `error.details` so nested failures can be associated with the matching draft node. A failed request keeps the draft available for correction and retry.
- **Scope and limitations.** Appending subtasks to persisted tasks, persisted task deletion and reparenting are deferred. The per-creation count also bounds the size of hierarchies constructible through the current UI.
- **Verification.** Frontend tests cover creation through 20 draft nodes and the backend integration suite covers 20 tasks with 500-character titles. These tests verify supported cases; no separate browser responsiveness benchmark or capacity guarantee has been established.
- **Reads.** The unpaginated list uses one joined query and assembles trees in linear time. PostgreSQL's recursive CTEs retrieve a single branch in one query. The existing SQL client supports both queries without a separate tree library.
- **Completion.** The API maintains the rule continuously. A task can start Done only if every descendant starts Done. Reopening requires an open parent. Checking each direct relationship at creation and on changes covers all levels. Repeating a status is allowed, and assignment changes remain independent.
- **Concurrency.** A status PATCH locks the immediate parent, if any, then the target. Reopening checks the locked parent. Completion uses a fresh Read Committed query after locking to see any child changes committed while waiting. This serializes competing updates on adjacent tasks. Direct SQL writes can bypass the application rule.

**Deferred operations.** There is no append, reparent or delete API. A future append operation should require reopening a completed parent first. A future delete UI should confirm descendant removal.

### Part 5 — Automatic skill identification

Part 5 requires the backend to identify skills from each new task or subtask title when the user leaves skills blank. The following choices cover details the brief leaves open.

**Reuse equivalent skills.** The [prompt](backend/src/prompts/skillGeneration.ts) asks Gemini to classify each title independently and reuse a catalog name wherever it covers the same skill. Distinct new skills are retained alongside known ones. For example, a task requiring Frontend and Graphic Design keeps both requirements even if only Frontend is in the catalog. Generation does not grant qualifications. The Task List disables assignment when no developer has every required skill.

**Save first and assign later.** The same PostgreSQL transaction saves the tree and marks each node with omitted or empty skills as pending. POST returns 201 after commit, without waiting for Gemini. Explicit skills bypass generation for that node. The UI and API block assignment while requirements are unknown because a later result could disqualify the assignee. Clearing the last skill also clears the draft assignee. Status changes remain available under the usual hierarchy rules.

| Read-only `skillGenerationStatus` | Meaning                                         | Assignment                                                               |
| --------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------ |
| `not_required`                    | Explicit skills or a task created before Part 5 | Requires all listed skills. Legacy tasks with none accept any developer. |
| `pending`                         | Queued or waiting to retry                      | Blocked                                                                  |
| `processing`                      | A worker is identifying skills                  | Blocked                                                                  |
| `completed`                       | Validated skills saved                          | Requires all listed skills                                               |
| `failed`                          | Requirements remain unknown                     | Blocked                                                                  |

**Background processing.** One [worker](backend/src/services/generationWorker.ts) runs in the API process. Storing work on the task makes it durable across restarts without another queue service. Every two seconds when idle, the worker [claims](backend/src/repositories/generationRepo.ts) up to five titles from the same submission using `FOR UPDATE SKIP LOCKED`. This keeps unrelated submissions separate and limits a 20-task tree to four initial requests. Database locks are released before the network call.

Each claim increments the attempt number and sets a 90-second expiry. The same timestamp schedules retries after a known failure. Only the current, unexpired attempt can write results. Each task commits its skills, links and completed state together. If the process stops, another attempt can reclaim expired work. Gemini may receive the same title twice, but a late response cannot overwrite a newer attempt.

**Gemini and cost controls.** The [client](backend/src/services/gemini.ts) uses Node fetch for one REST operation and Zod for [structured output](https://ai.google.dev/gemini-api/docs/structured-output) and validation. This avoids adding an SDK. The backend sends only request-local IDs, titles and [up to 100 skill names](backend/src/repositories/skillRepo.ts), prioritising seed skills, title matches and recent additions. Instructions are separate from the untrusted input. Calls have a 30-second timeout and 4,096 output tokens. One backend process runs one call at a time, waiting at least `60 / GEMINI_REQUESTS_PER_MINUTE` seconds between calls. Multiple instances would need shared rate limiting.

**Validation and failures.** Each result needs one unambiguous ID and one to five skill names of up to 100 characters each. Names must contain a letter and may include common technical punctuation such as `C++`, `C#` and `.NET`. Missing or duplicate result IDs, empty lists and invalid names fail only the affected task. Duplicate skill names collapse to one link. Unknown IDs are ignored. Blocked or unreadable responses fail the batch. Timeouts, network errors, HTTP 408, 429 and server errors allow up to three total attempts, with 5- and 10-second retry delays subject to request pacing and longer `Retry-After` values. Check `docker compose logs backend` for task IDs, error categories and retries.

**Skill deduplication.** PostgreSQL ignores case and whitespace in the unique skill key, so `Front end` and `Frontend` resolve to one ID. Inserts handle concurrent writers and check all skills in the database, including names omitted from the prompt. The [migration](backend/migrations/003_skill_generation.sql) moves duplicate task and developer links to the oldest matching ID. Rolling back cannot restore merged duplicates.

**Frontend updates.** The Task List polls every three seconds while any task or descendant is pending or processing. An open draft continues following work already seen on the list and refreshes its skill options without clearing form fields. Polling stops when all observed work finishes.

### Transactions and migrations

Postgres.js keeps parameterised SQL and transaction boundaries together in the [task repository](backend/src/repositories/taskRepo.ts). PATCH updates only supplied columns, so concurrent changes to status and assignment preserve each other. Reading the result before releasing the row lock gives each caller the version it wrote.

`node-pg-migrate` applies the same versioned [SQL migrations](backend/migrations/) during container startup and integration tests. Running migrations at startup removes a separate deployment step but requires schema modification privileges for the API's database user.

## Development & Testing

Local development requires npm and Node.js 22.x (22.18 or later). Start each command block at the repository root.

### Local frontend

The shell and its smoke test run without the API or PostgreSQL. Vite reads the root `.env` and uses port 5173. If the containerised frontend occupies that port, stop it with `docker compose stop frontend`.

```sh
cd frontend
npm ci
npm run dev
```

Run the frontend checks from a second terminal after installation.

```sh
cd frontend
npm run typecheck
npm run lint
npm run format:check
npm run test
npm run build
```

Vitest and React Testing Library mount the shell in jsdom. MSW intercepts network requests and reports any without a matching handler.

### Local API

If you change the local API port, set `VITE_API_BASE_URL` in the root `.env` to match it.

Local processes use `DATABASE_URL`. Match it to the Compose `POSTGRES_*` settings in `.env`. If the containerised API occupies the same port, stop it with `docker compose stop backend`.

The migration scripts load the root `.env`. An exported `DATABASE_URL` takes precedence. Check the target before a rollback and use `--dry-run` to preview the selected migration.

```sh
cp -n .env.example .env
docker compose up -d --wait db
cd backend
npm ci
npm run migrate:up
npm run seed
npm run dev
```

### Backend tests

**Integration tests truncate task data.** The root `.env.test` must target a dedicated database (`task_assignment_test` by default) with matching PostgreSQL credentials. Setup checks the resolved database name for the `_test` suffix before migration and seeding.

```sh
docker compose up -d --wait db
cd backend
npm ci
npm test
```

Separate Vitest projects in `backend/` keep `npm run test:unit` independent of PostgreSQL. `npm run test:integration` uses Supertest to exercise the Express app against PostgreSQL without a separate API process.

Compose creates the test database only on a fresh volume. If it is missing, run `docker compose exec db createdb -U postgres task_assignment_test` from the repository root with the configured database owner.

### Part 5 verification

Automated tests simulate Gemini, so they need no key or quota. They cover mixed trees, 20 maximum-length titles, invalid or partial results, retries, concurrent claims, late responses, migration and rollback, skill reuse, assignment checks and UI updates during a save.

For a live check, start with the two seed skills and create a hierarchy with these titles. Leave skills blank except on the last row. Watch the Task List after saving. Each live request uses Gemini quota and results can vary.

| Example                                      | Expected behaviour                                           |
| -------------------------------------------- | ------------------------------------------------------------ |
| Responsive homepage for desktop and mobile   | Frontend                                                     |
| Audit logs for data access and modifications | Backend                                                      |
| Profile editing and photo upload             | Frontend and Backend                                         |
| Translate an employee handbook into French   | A new skill such as Translation appears in the creation form |
| Any title with Backend explicitly selected   | Backend is retained and the title is skipped                 |

## Limitations

- A task with a newly inferred skill can remain unassignable even after successful generation if no seeded developer has that skill. The application has no workflow for editing task requirements or developer qualifications.
- Schema checks cannot guarantee semantic accuracy or prevent every prompt injection. The prompt includes a limited list of existing skills, so Gemini can miss related skills and suggest similar names.
- There is no manual retry or retrospective generation. Failed tasks may remain without skills. A future retry action could requeue failed tasks while retaining assignment safeguards. Developer skill management remains separate.
- The API has no authentication. Compose sets `CORS_ORIGIN` to the frontend origin by default. A local API process reflects the requesting origin when `CORS_ORIGIN` is unset. The default credentials and published ports are intended for local use.
