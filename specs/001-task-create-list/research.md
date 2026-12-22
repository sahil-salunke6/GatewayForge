# Research: Create and List Tasks

**Feature**: `001-task-create-list` | **Date**: 2026-12-21, revised 2026-12-22 | **Constitution**: v2.0.0

**Revision (2026-12-22)**: R-6 and R-8 use synchronous file calls, so there is no concurrency
mechanism of any kind. R-10 adds the `TASKFLOW_DATA_FILE` override (spec C-037, FR-032).
New R-11 fixes the source layout: `task.ts`, `task-store.ts`, `errors.ts`, `app.ts`, `server.ts`.

**Owner decisions (2026-12-22)**: The project owner approved plan.md PQ-1 to PQ-5. R-2 records the
`@types/node` approval (PQ-1); R-6/R-8 (PQ-2), R-3 (PQ-3, PQ-4) and R-10 (PQ-5) are now confirmed.

Planning decisions for the simplified learning-project scope. Each entry gives the decision, why, and
what was rejected. The previous production-grade research (R-1 to R-21, v1.1.0) is archived at
`docs/archive/001-full-remediation/specs/001-task-create-list/research.md` and is not in force.

## R-1 Runtime, language and tooling

- **Decision**: Node.js 24 (installed; `engines.node: ">=24"`), TypeScript with `strict: true`,
  ES modules (`"type": "module"`, `module`/`moduleResolution` `NodeNext`). Source is compiled with
  `tsc` to `dist/` and run with `node`. Scripts: `build`, `start`, `test`, `typecheck`.
- **Rationale**: Matches C-003, C-004, C-034 and the constitution's Technology Standards. Compiling
  with `tsc` is the plainest path and needs no extra tool.
- **Alternatives**: `tsx` or Node's built-in type stripping for running `.ts` directly. Rejected:
  `tsx` is an extra dependency, and type stripping restricts syntax for no benefit here.

## R-2 Dependencies

- **Decision**: Runtime: `fastify` 5.x only. Development: `typescript`, `vitest` and `@types/node`.
  Exact versions are the latest stable releases at install time, pinned by `package-lock.json`.
- **Rationale**: Fastify, TypeScript and Vitest are named by the constitution. `@types/node` is
  needed for `strict` type checking of `node:fs`, `node:path` and `node:crypto` imports.
- **Owner approval (Principle V)**: Any dependency other than Fastify needs owner approval recorded
  here. TypeScript and Vitest are named in the constitution. **`@types/node` was approved by the
  project owner on 2026-12-22 as a development dependency (PQ-1 in plan.md).** No other dependency
  is approved or planned.
- **Alternatives**: Zod/TypeBox for validation, lowdb for storage, a mutex package. All rejected under
  Principle V: a few lines of plain TypeScript do the same job.

## R-3 HTTP contract (spec A-3)

- **Decision**: As approved in spec A-3:
  - `POST /tasks` → `201` with the task object `{ id, title, createdAt, status }`.
  - `GET /tasks` → `200` with `{ "tasks": [ ... ] }`.
  - Application errors → `{ "error": { "code", "message" } }`.

  | Status | `code` | When |
  |---|---|---|
  | 400 | `INVALID_BODY` | Body is not valid JSON, or is not a JSON object, or Fastify rejects it before the handler (FR-011) |
  | 400 | `UNSUPPORTED_FIELD` | Body has any property other than `title` (FR-009, FR-021) |
  | 400 | `TITLE_REQUIRED` | `title` missing, empty or whitespace-only (FR-003) |
  | 400 | `TITLE_NOT_TEXT` | `title` is not a string (FR-003) |
  | 400 | `TITLE_TOO_LONG` | Trimmed `title.length` > 200 (FR-004) |
  | 409 | `TITLE_ALREADY_EXISTS` | Trimmed title equals a saved title (FR-005) |
  | 500 | `STORAGE_WRITE_FAILED` | The file write failed (FR-013) |
  | 500 | `INTERNAL_ERROR` | Any other unexpected error |

- **Fastify defaults kept** (constitution IV, C-035): unknown routes and unsupported methods get
  Fastify's default `404`. Fastify's own body errors (malformed JSON, empty JSON body, unsupported
  content type `415`, body over its default 1 MiB limit `413`, prototype-poisoning keys) keep
  Fastify's status code; the app's error handler only rewrites the body into the error shape with
  code `INVALID_BODY`. No body limit, parser or content-type option is changed. (Owner-approved,
  PQ-3.) The five specific `400` codes above are retained (owner-approved, PQ-4).
- **Rationale**: Smallest contract that meets FR-010, FR-011, FR-013 and A-3.

## R-4 Request validation

- **Decision**: One pure function, `validateCreateTaskBody(body: unknown)`, in `src/task.ts`.
  It returns either `{ ok: true, title }` (trimmed) or `{ ok: false, code, message }`. Checks, in
  order, first failure wins:
  1. Body is a plain object (not `null`, an array, a string or a number) → else `INVALID_BODY`.
  2. Every own key is `title` → else `UNSUPPORTED_FIELD`, message naming the unsupported fields.
  3. The body has an own `title` property (`Object.hasOwn`) → else `TITLE_REQUIRED`. A `null`
     title is present, so it reaches check 4 and gets `TITLE_NOT_TEXT` (spec US2-4).
  4. `title` is a string → else `TITLE_NOT_TEXT`.
  5. Trimmed title is non-empty → else `TITLE_REQUIRED`.
  6. Trimmed `title.length` ≤ 200 → else `TITLE_TOO_LONG`.
- **Rationale**: A pure function is unit-testable without a server (Principle V) and gives exact
  spec messages. Fastify route body schemas are not used: Fastify's default Ajv settings coerce
  types (a number `title` would become a string), which would break FR-003.
- **Alternatives**: Fastify JSON schema with `additionalProperties: false`. Rejected for the
  coercion reason and because its messages do not match FR-011.

## R-5 Identifier, timestamp and status

- **Decision**: `crypto.randomUUID()` (FR-006, C-011), `new Date().toISOString()` (FR-007, C-021),
  status literal `"Pending"` (FR-008). No collision re-check: UUID v4 collisions are not a realistic
  concern for this project, and FR-025 rule 6 catches a duplicate `id` at the next startup.

## R-6 Persistence and startup

- **Decision**: `src/task-store.ts` keeps the tasks in memory as an array in creation order and
  writes the whole array to the JSON file with `fs.writeFileSync` on each create. All file calls in
  the store are the plain synchronous ones from `node:fs`: `mkdirSync`, `readFileSync`,
  `writeFileSync`.
  - **Create**: check for a duplicate title, build the task, build the new array, write it, and only
    after the write returns replace the in-memory array and return `201` (FR-018, C-036,
    constitution III). If the write throws, the in-memory array is unchanged and the request gets
    `500 STORAGE_WRITE_FAILED` (FR-013).
  - **Startup**: create the parent folder (`mkdirSync` with `recursive: true`). Read the file. If it
    does not exist (`ENOENT`), write `[]` with flag `wx`, so an existing file is never overwritten
    (FR-023). Any other read error, a JSON parse error, a non-array root, or a failed FR-025 rule
    throws, and startup fails without writing (FR-024).
  - Stored format: UTF-8 JSON array of task objects, pretty-printed with two-space indentation.
- **Rationale**: Ordinary file write, exactly as constitution III and C-036 allow. No temp files,
  `fsync`, rename, recovery or locks. Synchronous calls also give FR-022 for free (R-8).
- **Alternatives**: `fs.promises` (async) calls. Rejected: an `await` between the duplicate check
  and the commit lets another request run in between, which breaks FR-022 (R-8).

## R-7 Saved-file validation (FR-025)

- **Decision**: A pure function `validateStoredTasks(value: unknown)` in `src/task.ts` checks
  root-is-array and rules 1 to 7 of FR-025, and returns the typed array or throws an error naming the
  entry index and the broken rule. Rule 4 uses the pattern
  `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$` plus `!Number.isNaN(Date.parse(value))`.
  Rule 3 reuses the same trim and `.length` rules as request validation.

## R-8 Concurrency within one instance (FR-022, C-017, C-020)

- **Decision** (owner-approved, PQ-2): No queue, lock or other concurrency mechanism. The store's
  `create(title)` is a plain synchronous function with no `await` inside: duplicate check, build,
  `writeFileSync`, commit. Node.js runs JavaScript on one thread, so one request's create finishes completely before
  any other request's code runs. Two concurrent creates with the same title therefore cannot both
  pass the duplicate check, and no successful create can be overwritten by another.
- **Rationale**: This meets FR-022 (US1-7, US1-8) with no extra code. Blocking the event loop for
  one small file write is acceptable for a single-process learning project (C-020). It also keeps
  array order equal to creation order.
- **Alternatives**: Async writes. Rejected: a create could be interrupted between the duplicate
  check and the commit, which breaks FR-022.

## R-9 Ordering (FR-016, C-013)

- **Decision**: The file and memory keep creation order (append). `GET /tasks` returns a reversed
  copy. No sorting by timestamp is done, so equal timestamps cannot reorder tasks, and the order is
  the same after restart because it is the file order.

## R-10 Application shape and testing

- **Decision**:
  - `buildApp(options?)` in `src/app.ts` loads the store, registers the two routes and the error
    handler, and returns a ready Fastify instance without listening. It rejects if startup fails.
    The data file is `options.dataFile` if given, otherwise
    `process.env.TASKFLOW_DATA_FILE || "data/tasks.json"` (FR-032, C-037). `||` treats an empty
    value as unset (owner-approved, PQ-5). Relative paths resolve against the working directory, as `node:fs` does.
  - `src/server.ts` calls `buildApp()` and listens on `127.0.0.1:3000` with Fastify's logger on. On
    a startup error it logs the error and sets exit code 1. `TASKFLOW_DATA_FILE` is the only
    environment variable; there is no configuration file and no `.env` loading.
  - Tests (Vitest, constitution II):
    - **Unit** (`tests/unit/`): `newTask(title)`, `validateCreateTaskBody` and `validateStoredTasks`.
    - **Integration** (`tests/integration/`): HTTP through `app.inject()` on a real file in a fresh
      temporary directory per test, passed as `dataFile`. Restart is simulated by closing the app
      and building a new one on the same file. Write failure is produced with a real file system
      condition: after startup the data file is replaced by a directory of the same name, so
      `writeFileSync` throws. An unreadable stored file is produced the same way before startup.
      The `TASKFLOW_DATA_FILE` override is tested by setting it with Vitest's `vi.stubEnv` and
      calling `buildApp()` with no `dataFile`. No mocks of `fs`, no child processes.
- **Rationale**: In-process `inject()` and real temp files are what Principle II requires, and they
  work the same on Windows and Linux.

## R-11 Source layout

- **Decision**: Five source files, no layers or folders inside `src/`:
  - `src/task.ts`: pure. `Task` type, `MAX_TITLE_LENGTH`, `newTask(title)` (id, timestamp, status),
    `validateCreateTaskBody`, `validateStoredTasks`. No I/O.
  - `src/errors.ts`: the error code list (R-3), a small `ApiError` class (`statusCode`, `code`,
    `message`) and `errorBody(code, message)`, which returns `{ error: { code, message } }`.
  - `src/task-store.ts`: file I/O and in-memory array. `loadTaskStore(file)` (startup rules),
    `list()`, `create(title)`.
  - `src/app.ts`: `buildApp()`. The two routes and the one error handler that turns `ApiError`,
    Fastify's own 4xx errors (code `INVALID_BODY`, Fastify's status kept) and anything else
    (`500 INTERNAL_ERROR`) into `errorBody`.
  - `src/server.ts`: starts the app.
- **Rationale**: Matches the owner's requested layout. Pure rules stay in one module so they can be
  unit-tested without a server or disk (constitution V). `errors.ts` keeps the error shape in one
  place for the store, the routes and the error handler.
