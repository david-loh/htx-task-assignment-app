# Task Assignment Application

The REST API tracks tasks and assigns them to developers based on required skills. It uses TypeScript, Node.js, Express 5 and PostgreSQL 16. The React frontend currently renders a placeholder heading.

## Getting Started

Docker with the Compose plugin is the only prerequisite. For custom settings, copy [`.env.example`](.env.example) to `.env` and edit it before starting the application from the repository root.

```sh
docker compose up --build
```

- **Frontend** `http://localhost:5173` (host port configurable via `FRONTEND_PORT`)
- **API base URL** `http://localhost:3000/api` (host port configurable via `PORT`)
- **PostgreSQL** `localhost:5432`

Compose derives the backend's allowed browser origin (`CORS_ORIGIN`) and the frontend's API URL (`VITE_API_BASE_URL`) from these host ports. Override both URLs in the root `.env` when using a different hostname. Vite reads `VITE_*` values at build time, so keep secrets out of them and rebuild the frontend after changes.

The backend container applies pending migrations and seeds the developer and skill catalogue on startup. Repeated seeding preserves tasks and avoids duplicate catalogue entries.

If overriding `POSTGRES_*`, use URI-safe values. Changing these variables does not reconfigure an existing database volume.

`docker compose down` preserves data. **`docker compose down -v` deletes the application and test databases.**

## API Reference

Paths are relative to `/api`. Resource responses wrap a single object or an array in `data`. IDs range from 1 to 2,147,483,647. Path parameters (`:id`) accept decimal digits only.

| Method | Path              | Success | Response                                     |
| ------ | ----------------- | ------- | -------------------------------------------- |
| GET    | `/health`         | 200     | `{"status":"ok"}` for HTTP availability only |
| GET    | `/tasks`          | 200     | Tasks ordered by creation time, then ID      |
| GET    | `/tasks/:id`      | 200     | Task                                         |
| POST   | `/tasks`          | 201     | Created task                                 |
| PATCH  | `/tasks/:id`      | 200     | Updated task                                 |
| GET    | `/developers`     | 200     | Developers ordered by ID                     |
| GET    | `/developers/:id` | 200     | Developer                                    |
| GET    | `/skills`         | 200     | Skills ordered by ID                         |
| GET    | `/skills/:id`     | 200     | Skill                                        |

### Task requests

`POST /tasks` and `PATCH /tasks/:id` accept `application/json`. Unknown fields and null characters in titles or skill names are invalid.

| Field         | Type              | POST                | PATCH    | Constraints                                                                                  |
| ------------- | ----------------- | ------------------- | -------- | -------------------------------------------------------------------------------------------- |
| `title`       | string            | Required            | —        | 1–500 characters after trimming                                                              |
| `skills`      | string[]          | Defaults to `[]`    | —        | Catalogue names, each 1–100 characters after trimming. Matching ignores case and duplicates. |
| `developerId` | integer or `null` | Defaults to `null`  | Optional | Existing developer ID or `null` for no assignee                                              |
| `status`      | string            | Defaults to `To-do` | Optional | `To-do`, `In-Progress` or `Done`                                                             |

A task may be unassigned or have one assignee. On creation or reassignment, the selected developer must have **all required skills**. Any existing developer qualifies when the task has no skill requirements.

PATCH requires `developerId`, `status` or both. Omitted fields retain their values. An invalid combined update changes neither field. All status transitions are allowed, including reopening a completed task.

| Request            | Example body                                                                        |
| ------------------ | ----------------------------------------------------------------------------------- |
| `POST /tasks`      | `{"title":"Connect the dashboard","skills":["Frontend","Backend"],"developerId":3}` |
| `PATCH /tasks/:id` | `{"status":"In-Progress"}`                                                          |
| `PATCH /tasks/:id` | `{"developerId":null}`                                                              |

### Resource responses

- **Skill** objects contain `id` and `name`. All `skills` arrays use catalogue names and sort by skill ID.
- **Developer** objects contain `id`, `name` and `skills`.
- **Task** responses include a compact `assignee` object with only `id` and `name`. Unassigned tasks have `null` for both `assignee` and `developerId`.

**Task response** (`201 Created`)

```json
{
  "data": {
    "id": 1,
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

Errors include `error.message`. When a developer lacks required skills, the message lists them. Schema validation failures also include `error.details` with a path and message per issue.

```json
{
  "error": {
    "message": "Validation failed",
    "details": [{ "path": "title", "message": "Task title is required" }]
  }
}
```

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
    skills ||--o{ task_skills : identifies
```

Separate junction tables distinguish skills a developer has from skills a task requires while sharing one catalogue. Composite primary keys prevent duplicate links. Unique indexes on `LOWER(name)` prevent case variants of developer and skill names. A status constraint rejects invalid values, and deleting a developer clears the assignment without deleting the task.

### Transactions and migrations

Postgres.js keeps parameterised SQL and transaction boundaries together in the [task repository](backend/src/repositories/taskRepo.ts). A task and its skill links commit together. PATCH updates only supplied columns, so concurrent changes to status and assignment preserve each other. Reading the result before releasing the row lock gives each caller the version it wrote.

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
