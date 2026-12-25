# Task Assignment Application

The REST API tracks tasks and assigns them to developers based on required skills. It uses TypeScript, Node.js, Express 5 and PostgreSQL 16. The React frontend uses Ant Design and TanStack Query for task creation and list workflows.

## Getting Started

Docker with the Compose plugin is the only prerequisite. For custom settings, copy [`.env.example`](.env.example) to `.env` and edit it before starting the application from the repository root.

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

| Field         | Type              | POST                | PATCH    | Constraints                                                                                 |
| ------------- | ----------------- | ------------------- | -------- | ------------------------------------------------------------------------------------------- |
| `title`       | string            | Required            | —        | 1–500 characters after trimming                                                             |
| `skills`      | string[]          | Defaults to `[]`    | —        | Existing names, each 1–100 characters after trimming. Matching ignores case and duplicates. |
| `developerId` | integer or `null` | Defaults to `null`  | Optional | Existing developer ID or `null` for no assignee                                             |
| `status`      | string            | Defaults to `To-do` | Optional | `To-do`, `In-Progress` or `Done`                                                            |
| `subtasks`    | task[]            | Defaults to `[]`    | —        | Nested creation objects with the same fields and independent defaults                       |

Submit one new root and its nested `subtasks` in a single POST. Nesting defines the relationships. The server generates all IDs and rejects client-supplied `id` and `parentId`. Omit `subtasks` or use `[]` for a leaf.

`GET /tasks/constraints` returns `{ "data": { "maxDepth": 5, "maxTasks": 20 } }` by default. Depth counts the root as level 1. The task count includes the root and all descendants in one POST. The task count is an application-level creation limit and is separate from Express's JSON request-size limit.

Each task has its own skills, assignee and status. Nothing is inherited or combined across levels. An assignee must have **all skills required by that task**. With no requirements, any existing developer qualifies. Omitted or empty skills currently mean no requirements. LLM skill identification is deferred.

PATCH requires `developerId`, `status` or both. Omitted fields retain their values. An invalid combined update changes neither field. Complete tasks from the leaves up. To reopen a subtask, first reopen any completed ancestors from the root down. Status changes never propagate.

| Request            | Example body                                                                        |
| ------------------ | ----------------------------------------------------------------------------------- |
| `POST /tasks`      | `{"title":"Connect the dashboard","skills":["Frontend","Backend"],"developerId":3}` |
| `PATCH /tasks/:id` | `{"status":"In-Progress"}`                                                          |
| `PATCH /tasks/:id` | `{"developerId":null}`                                                              |

**Single Save example.** The parent requires Frontend, the first child requires Backend and the other tasks have no skill requirements. All four can be drafted before any task has a database ID.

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

The [task service](backend/src/services/taskService.ts) resolves skill names on creation and reads stored requirements on reassignment. Both paths use the same [eligibility rule](backend/src/domain/assignmentRules.ts) to compare skill IDs before the write transaction. This relies on task requirements and developer skills being immutable through the API. Direct database writes can bypass the rule.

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

**Assessment requirements.** Subtasks have the same properties as tasks (4.1). Completion requires all descendants to be Done (4.2). The frontend supports drafting and saving a complete hierarchy in one request (4.3). Persisted hierarchy presentation in the Task List is deferred to a later change.

**Backend assumptions and design decisions**

- **Validation.** To avoid a database lookup per task, the service fetches all requested skills in one query and all referenced developers in another. It skips either query when unnecessary. Each assignee is checked against that task's own requirements.
- **Atomic creation.** After validation, one transaction inserts parents before children so each child can reference its parent's generated ID. Skill links are inserted together. A failed write rolls back the entire tree.
- **Hierarchy and deletion.** An indexed nullable `tasks.parent_id` keeps existing tasks as roots. A foreign key, self-reference check and trigger enforce parent-first inserts and immutable links, preventing cycles. Database deletion cascades through the selected subtree and its skill links. Shared developers, skills and surviving task statuses are unchanged.
- **Limits.** The wireframe's three levels are illustrative. The configured depth (default 5, range 3–10) and 20 tasks per POST including the root bound creation work. The count was reduced from 100 in preparation for Part 5, where skill classification may call an external LLM once per task. This is an engineering assumption, not a measured capacity guarantee. Express's JSON request-size protection remains a separate transport limit. Reads always return the complete branch.
- **Frontend draft identity and presentation.** The creation page keeps draft nodes in an in-memory tree with stable internal keys and stores fields in one Ant Design form. A `useTaskDraft` hook owns tree changes, count and collapse state; keys do not depend on titles or sibling positions and are never sent as task identifiers. The UI does not add visible hierarchical numbering or permanent user-facing task IDs. Nested cards use progressive indentation. Collapse hides the clicked task's fields and full descendant branch while leaving its card header visible; the hidden subtree remains mounted for validation. The frontend reads limits from `GET /tasks/constraints` and blocks creation if that information is unavailable.
- **Draft removal.** Removing a non-empty subtask confirms that the complete descendant subtree will be discarded. Empty subtasks can be removed directly. Descendants are not promoted, and no persisted deletion API is involved.
- **Creation validation and errors.** Every task is validated before the single POST. Developer eligibility is task-specific. Done status requires all descendants to be Done; parent status is never changed automatically. Backend task paths are returned in `error.details` so nested failures can be associated with the matching draft node. A failed request keeps the draft available for correction and retry.
- **Part 5 compatibility.** Skills remain optional and independent for each task. The single hierarchy request and limits bound future classification to at most 20 task titles, each at most 500 characters. LLM integration and background processing are not included here.
- **Scope and limitations.** This change supports creation of new hierarchies only. Appending subtasks to persisted tasks, persisted task deletion, reparenting, and Task List hierarchy presentation are deferred. Since persisted tasks cannot be extended through this workflow, the per-creation count also bounds the size of hierarchies constructible through the current UI.
- **Verification.** Frontend tests cover creation through 20 draft nodes and the backend integration suite covers 20 tasks with 500-character titles. These tests verify supported cases; no separate browser responsiveness benchmark or capacity guarantee has been established.
- **Reads.** The unpaginated list uses one joined query and assembles trees in linear time. PostgreSQL's recursive CTEs retrieve a single branch in one query. The existing SQL client supports both queries without a separate tree library.
- **Completion.** The API maintains the rule continuously. A task can start Done only if every descendant starts Done. Reopening requires an open parent. Checking each direct relationship at creation and on changes covers all levels. Repeating a status is allowed, and assignment changes remain independent.
- **Concurrency.** A status PATCH locks the immediate parent, if any, then the target. Reopening checks the locked parent. Completion uses a fresh Read Committed query after locking to see any child changes committed while waiting. This serializes competing updates on adjacent tasks. Direct SQL writes can bypass the application rule.

**Deferred operations.** There is no append, reparent or delete API. A future append operation should require reopening a completed parent first. A future delete UI should confirm descendant removal.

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

Local processes use `DATABASE_URL`. Match it to the Compose `POSTGRES_*` settings in `.env`. If the containerised API occupies the same port, stop it with `docker compose stop backend`.

```sh
cp -n .env.example .env
docker compose up -d --wait db
cd backend
npm ci
npm run migrate:up -- --envPath ../.env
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

## Limitations

- The API has no authentication. Compose sets `CORS_ORIGIN` to the frontend origin by default. A local API process reflects the requesting origin when `CORS_ORIGIN` is unset. The default credentials and published ports are intended for local use.
