---

description: "Task list for 001-task-create-list (simplified scope, constitution v2.0.0, owner decisions PQ-1 to PQ-5)"
---

# Tasks: Create and List Tasks

**Input**: Design documents from `specs/001-task-create-list/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/openapi.yaml](./contracts/openapi.yaml), [quickstart.md](./quickstart.md)

**Generated**: 2026-12-22 by `/speckit-tasks`, after the owner approved plan.md PQ-1 to PQ-5. Replaces the earlier simplified list, which predated the 2026-12-22 plan revision, and the v1.1.0 list archived at `docs/archive/001-full-remediation/specs/001-task-create-list/tasks.md`.

**Gate**: No task below may start until the owner approves spec.md and plan.md (constitution Principle I).

**Gate record (2026-12-22)**: T001–T032 were carried out at the owner's instruction before approval was recorded, so this gate was not met at the time. The owner approved spec.md and plan.md retrospectively on 2026-12-22 and accepted the implementation deviations recorded in plan.md "Accepted Implementation Deviations" (which affect T003 and T004 as written below). T033 was added after approval.

**Tests**: Required by constitution Principle II: **unit and integration only**, written first and seen to fail before the code that makes them pass. Every test name cites the FR (and scenario, e.g. `US1-3`, or plan decision, e.g. `PQ-3`) it covers. Failure paths use real files in temporary directories, never `fs` mocks or child processes.

**Fixed boundaries** (plan.md, research.md R-11): exactly five source files (`src/task.ts`, `src/task-store.ts`, `src/errors.ts`, `src/app.ts`, `src/server.ts`); runtime dependency `fastify` only; dev dependencies `typescript`, `vitest`, `@types/node` (PQ-1); synchronous `node:fs` calls only, no queue or lock (PQ-2).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1, US2 or US3 from spec.md

---

## Phase 1: Setup

**Purpose**: Project files and tooling (research.md R-1, R-2)

- [x] T001 Create `package.json` at the repository root: `"name": "taskflow"`, `"private": true`, `"type": "module"`, `"engines": { "node": ">=24" }`, scripts `build` (`tsc`), `start` (`node dist/src/server.js`), `test` (`vitest run`), `typecheck` (`tsc --noEmit`)
- [x] T002 Install dependencies into `package.json` / `package-lock.json`: runtime `fastify@5`; dev `typescript`, `vitest`, `@types/node` (PQ-1, approved). No other package
- [x] T003 [P] Create `tsconfig.json`: `strict: true`, `module` and `moduleResolution` `NodeNext`, `target` `ES2023`, `include` `["src", "tests"]`, `outDir` `dist`
- [x] T004 [P] Add `data/` to `.gitignore` (`node_modules/`, `dist/` and `.env` are already listed)
- [x] T005 [P] Create `tests/integration/helpers.ts`: `tempDataFile()` returns `{ dir, file }` where `file` is `tasks.json` inside a fresh `fs.mkdtempSync(os.tmpdir() …)` directory, and `cleanup(dir)` removes it with `rmSync(dir, { recursive: true, force: true })`; `readBytes(path)` returns the file's bytes for unchanged-file assertions

---

## Phase 2: Foundational (blocks all stories)

**Purpose**: Task type, error module, store loading with the startup rules, data-file selection, app skeleton and server entry point

### Tests (write first, see them fail)

- [x] T006 Write failing integration tests in `tests/integration/startup.test.ts` (each in a fresh temp directory; `vi.unstubAllEnvs()` in `afterEach`):
  - `FR-023 US3-7` `buildApp({ dataFile })` on a path whose parent folder does not exist resolves, and the file then contains exactly `[]`
  - `FR-024 US3-8` when the data-file path is a directory (unreadable), or the file contains `{bad`, or `{}` (root not an array), `buildApp` rejects and the file (or directory) is unchanged byte for byte
  - `FR-032 US3-10` with `vi.stubEnv("TASKFLOW_DATA_FILE", <temp path>)` and no `dataFile` option, `buildApp()` creates that file with `[]`; with that file containing `{}`, `buildApp()` rejects and the file is unchanged
  - `FR-032 PQ-5` with `TASKFLOW_DATA_FILE` unset, and again with it set to `""`, after `process.chdir(<temp dir>)` (restored in `afterEach`; Vitest's default `forks` pool allows `chdir`), `buildApp()` creates `data/tasks.json` under that directory containing `[]`

### Implementation

- [x] T007 [P] Create `src/errors.ts` (research.md R-3, R-11): `ErrorCode` union of the eight codes in contracts/openapi.yaml `Error.error.code`; class `ApiError extends Error` with `statusCode` and `code`; `errorBody(code, message)` returning `{ error: { code, message } }`
- [x] T008 [P] Create `src/task.ts` with the `Task` type and `MAX_TITLE_LENGTH = 200`, per data-model.md `Task.id`, `Task.title`, `Task.createdAt`, `Task.status`. Pure module: no imports from `node:fs` or Fastify
- [x] T009 Implement `loadTaskStore(dataFile)` in `src/task-store.ts` (research.md R-6), using only synchronous `node:fs` calls: `mkdirSync(dirname(dataFile), { recursive: true })`; `readFileSync`; on `ENOENT` `writeFileSync(dataFile, "[]", { flag: "wx" })`; rethrow any other read error; `JSON.parse`; throw if the root is not an array; keep the array in memory in file order
- [x] T010 Implement `buildApp(options?: { dataFile?: string; logger?: boolean })` in `src/app.ts` (research.md R-10): data file is `options.dataFile ?? (process.env.TASKFLOW_DATA_FILE || "data/tasks.json")` (FR-032, PQ-5); call `loadTaskStore`; create Fastify with `logger: options.logger ?? false`; return the app without listening; an `async` function, so a startup error rejects. T006 passes
- [x] T011 Implement `src/server.ts`: `buildApp({ logger: true })`, then `listen({ host: "127.0.0.1", port: 3000 })`; on any startup error, log it with `console.error` and set `process.exitCode = 1`. `TASKFLOW_DATA_FILE` is the only environment variable read (in `app.ts`); no `.env` loading

**Checkpoint**: The app builds on a missing or empty file, at the default or overridden path; an unreadable or non-array file stops startup. No routes yet.

---

## Phase 3: User Story 1 - Create a Task (P1) 🎯 MVP

**Goal**: `POST /tasks` creates, saves and returns a task.

**Independent Test**: `POST /tasks` with `{"title":"  Call the bank  "}` returns `201` with a UUID `id`, title `Call the bank`, ISO `createdAt`, status `Pending`, and the task is in the data file.

### Tests (write first, see them fail)

- [x] T012 [P] [US1] Unit tests in `tests/unit/task.test.ts`:
  - `FR-006 FR-007 FR-008` `newTask("x")` returns exactly the four properties, a UUID `id`, `createdAt` matching `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$`, status `"Pending"`; two calls give different `id`s
  - `FR-002` `validateCreateTaskBody({ title: "  a  " })` returns `{ ok: true, title: "a" }`
  - `FR-004 US1-4` accepts a 200-character title, and an untrimmed string longer than 200 that trims to 200
  - `FR-009 FR-021 US1-5` `id`, `createdAt` and `status` (each next to a valid title) give `UNSUPPORTED_FIELD` with a message naming the field
- [x] T013 [P] [US1] Integration tests in `tests/integration/create-task.test.ts`, each on a fresh temp file passed as `dataFile`:
  - `FR-001 FR-006 FR-007 FR-008 FR-010 US1-1 SC-001` returns 201 with UUID `id`, title, `createdAt` in `toISOString()` form, status `Pending`, and no other property
  - `FR-002 US1-2` stores and returns `Call the bank` for `  Call the bank  `
  - `FR-005 US1-3 SC-010` after `Buy groceries`, both `Buy groceries` and `  Buy groceries  ` return 409 `{ error: { code: "TITLE_ALREADY_EXISTS", message } }` with the message stating the title already exists, file unchanged; `buy groceries` returns 201
  - `FR-004 US1-4 SC-003` accepts a 200-character title
  - `FR-009 FR-021 US1-5` a body with `id`, `createdAt` or `status` returns 400 `UNSUPPORTED_FIELD` and the file still contains `[]`
  - `FR-018` after 201, the data file parses to an array containing the returned task
  - `FR-013 US1-6 SC-006` after startup, delete the data file and create a directory with the same name; a valid POST returns 500 `STORAGE_WRITE_FAILED`, never 201 (absence from later lists is tested in T024)
  - `FR-022 US1-7` two concurrent (`Promise.all`) `Write report` creates: exactly one 201 and one 409; file has one such task
  - `FR-022 FR-006 US1-8 SC-004` ten concurrent creates with different titles: all 201; file has ten tasks with distinct `id`s

### Implementation

- [x] T014 [US1] Implement `newTask(title)` in `src/task.ts` (research.md R-5): `Task.id` = `crypto.randomUUID()`, `Task.createdAt` = `new Date().toISOString()`, `Task.status` = `"Pending"`, per data-model.md
- [x] T015 [US1] Implement `validateCreateTaskBody(body: unknown)` in `src/task.ts`, returning `{ ok: true, title }` or `{ ok: false, code, message }`, with only check 2 of data-model.md § Create request (unsupported fields → `UNSUPPORTED_FIELD`, naming them) and trimming that produces `Task.title` (data-model.md). Checks 1 and 3–6 are added test-first in US2 (T021). T012 passes
- [x] T016 [US1] Implement `create(title)` in `src/task-store.ts` (research.md R-6, R-8, PQ-2) as a plain synchronous function with no `await`: if a saved task has the same title, throw `ApiError(409, "TITLE_ALREADY_EXISTS", …)` (data-model.md check 7); build the task with `newTask`; build the new array; `writeFileSync` it as two-space JSON, and if that throws, throw `ApiError(500, "STORAGE_WRITE_FAILED", …)` with memory unchanged; only then replace the in-memory array and return the task. No queue or lock
- [x] T017 [US1] Register the error handler in `src/app.ts` (research.md R-11): an `ApiError` is sent with its `statusCode` and `errorBody(code, message)`; any other error is sent as 500 `errorBody("INTERNAL_ERROR", …)`. Fastify 4xx handling is added test-first in US2 (T022)
- [x] T018 [US1] Register `POST /tasks` in `src/app.ts`: run `validateCreateTaskBody(request.body)`; on failure throw `ApiError(400, code, message)`; otherwise call `store.create(title)` and reply 201 with the task. T013 passes

**Checkpoint**: US1 complete and testable alone (MVP).

---

## Phase 4: User Story 2 - Clear Validation Feedback (P1)

**Goal**: Every invalid create returns a client error naming the input and rule, and saves nothing.

**Independent Test**: Each invalid body below returns the expected status and `code` in the shape `{ error: { code, message } }`, and the data file still contains `[]`.

### Tests (write first, see them fail)

- [x] T019 [P] [US2] Unit tests for the remaining `validateCreateTaskBody` checks in `tests/unit/task.test.ts`:
  - `FR-003 FR-011 US2-1` no `title` property → `TITLE_REQUIRED`, `title is required`
  - `FR-003 US2-2` `""` and `"   "` → `TITLE_REQUIRED`
  - `FR-004 FR-011 US2-3 SC-003` 201 characters after trimming → `TITLE_TOO_LONG`, `title must be 200 characters or fewer`
  - `FR-004` length is `.length`: 100 `😀` (`.length` 200) accepted; 101 rejected
  - `FR-003 US2-4` number, array and `null` titles → `TITLE_NOT_TEXT`, `title must be text`
  - `FR-011 US2-5` body `null`, `[]`, `"x"`, `42`, `undefined` → `INVALID_BODY`
  - `FR-021 US2-7` `{ title: "ok", priority: 1 }` → `UNSUPPORTED_FIELD` naming `priority`
  - `FR-021` check order (R-4): `{ priority: 1 }` → `UNSUPPORTED_FIELD`, not `TITLE_REQUIRED`
- [x] T020 [P] [US2] Integration tests in `tests/integration/validation.test.ts`, each asserting status, the shape `{ error: { code, message } }`, the expected `code`, and `FR-012 US2-6` that the data file still contains `[]` afterward:
  - `SC-002` each case in T019 sent through `POST /tasks` → 400
  - `FR-011 US2-5 PQ-3` malformed JSON `{bad` with `content-type: application/json` → 400 `INVALID_BODY`; empty body with `content-type: application/json` → 400 `INVALID_BODY`
  - `FR-011 PQ-3` `content-type: application/xml` → 415 `INVALID_BODY` (Fastify's status kept)
  - `FR-011 PQ-3` JSON body over Fastify's default 1 MiB limit → 413 `INVALID_BODY`

### Implementation

- [x] T021 [US2] Add checks 1 and 3–6 of data-model.md § Create request to `validateCreateTaskBody` in `src/task.ts`, in the order given there (research.md R-4), using `MAX_TITLE_LENGTH` for `Task.title` (data-model.md). T019 passes
- [x] T022 [US2] In the error handler in `src/app.ts`, send any non-`ApiError` error with a 4xx `statusCode` as `errorBody("INVALID_BODY", error.message)` with Fastify's status code kept (research.md R-3, PQ-3). The default unknown-route 404 is untouched (C-035). T020 passes

**Checkpoint**: US1 and US2 complete.

---

## Phase 5: User Story 3 - List Tasks (P2)

**Goal**: `GET /tasks` returns all saved tasks newest first, across restarts; a stored file with an invalid entry stops startup.

**Independent Test**: Empty list returns `{"tasks":[]}`; after creating A, B, C and rebuilding the app on the same file, the list is C, B, A with unchanged fields.

### Tests (write first, see them fail)

- [x] T023 [P] [US3] Unit tests for `validateStoredTasks` in `tests/unit/task.test.ts`, one test per FR-025 rule: `FR-025` rejects a non-object entry, a missing or extra property, empty or non-string `id`, untrimmed / empty / 201-character `title`, `createdAt` not matching `YYYY-MM-DDTHH:mm:ss.sssZ` or not parseable (`2026-13-45T99:99:99.999Z`), `status` other than `"Pending"`, duplicate `id`, duplicate `title`; rejects a non-array root; accepts `[]` and a valid array; the error message names the entry index
- [x] T024 [P] [US3] Integration tests in `tests/integration/list-tasks.test.ts`:
  - `FR-017 US3-1 SC-007` empty → 200 `{ tasks: [] }`
  - `FR-014 FR-015 US3-2` three tasks, each with exactly `id`, `title`, `createdAt`, `status`
  - `FR-016 US3-3 SC-009` created A, B, C → listed C, B, A
  - `FR-016 US3-4` a just-created task is listed first
  - `FR-019 FR-016 US3-5 SC-005` close the app, `buildApp` again on the same file: same tasks, same fields, same order
  - `FR-014 US3-6` a task created by one request is returned to a separate request
  - `FR-012 US2-6` after a rejected create, the list equals the list before it
  - `FR-013 US1-6 SC-006` after a failed write (data file replaced by a directory), the task is not in the list
- [x] T025 [P] [US3] Integration tests added to `tests/integration/startup.test.ts`: `FR-024 FR-025 US3-9` a valid JSON array with one invalid entry (e.g. `status: "Done"`), one with two entries sharing a `title`, and one with two entries sharing an `id` each make `buildApp` reject, and the file bytes are identical before and after

### Implementation

- [x] T026 [US3] Implement `validateStoredTasks(value: unknown)` in `src/task.ts` (research.md R-7): root array and FR-025 rules 1–7 for `Task.id`, `Task.title`, `Task.createdAt`, `Task.status` as in data-model.md § Startup rules; return the typed array or throw an error naming the entry index and rule. T023 passes
- [x] T027 [US3] In `src/task-store.ts`, call `validateStoredTasks` in `loadTaskStore` (replacing the bare array check from T009) and add `list()` returning a reversed copy of the in-memory array (research.md R-9). T025 passes
- [x] T028 [US3] Register `GET /tasks` in `src/app.ts`, replying 200 `{ tasks: store.list() }`. T024 passes

**Checkpoint**: All three stories complete.

---

## Phase 6: Polish

- [x] T029 Add integration test `FR-020 SC-008` in `tests/integration/list-tasks.test.ts`: `DELETE /tasks`, `PUT /tasks/123` and `PATCH /tasks` return Fastify's default 404 and the list is unchanged. Regression guard only: no code is written, because the behaviour is Fastify's default (C-035)
- [x] T030 Run `npm run typecheck` and `npm test`; both pass. Confirm: `src/` holds exactly the five files of plan.md; `package.json` lists only `fastify` (runtime) and `typescript`, `vitest`, `@types/node` (dev); no `any` without a written reason; no async `fs` call in `src/task-store.ts`
- [x] T031 Check traceability in `tests/`: each of FR-001 to FR-025 and FR-032 appears in at least one test name (search for each ID)
- [x] T032 Run the manual checks in [quickstart.md](./quickstart.md) §§ 2–4
  - **Qualification (2026-12-22)**: §4's restart check was done by terminating the server process, not with Ctrl+C. Persistence held across that restart (same tasks, fields and order), but Ctrl+C itself was not directly tested. The documentation issues T032 found were corrected in D001.
- [x] T033 [US2] SC-002 error-message verification (added 2026-12-22, after approval; blocks checklist CHK028). Strengthen the automated tests for SC-002's requirement that an invalid create request returns "a client-error response whose message names the problem" (spec.md SC-002; FR-011: a message naming the problem input and the rule it broke):
  - Review every `INVALID_BODY` scenario: non-object JSON bodies (`null`, `[]`, `"x"`, `42`), a request with no body, and Fastify's own parser errors (malformed JSON `{bad`, empty body with `content-type: application/json`, `content-type: application/xml` → 415, body over 1 MiB → 413)
  - Identify which existing tests assert only that a message exists (e.g. `message: expect.any(String)` in `tests/integration/validation.test.ts`)
  - Add or strengthen integration tests so each of those cases asserts a meaningful, specific message that identifies the invalid input or request problem and the rule it broke
  - Keep every existing HTTP status code and error code unchanged
  - Avoid production changes unless a message does not meet SC-002; report any implementation change separately from test-only changes
  - Run the affected test files, `npm test` and `npm run typecheck`
  - **Completed (2026-12-22)**: Error-message assertions were strengthened in `tests/integration/validation.test.ts`, `tests/integration/create-task.test.ts` and `tests/unit/task.test.ts`. The only production change was in `src/app.ts`: the 415 message is now `content-type must be application/json` (it was `Unsupported Media Type`), with the status and code unchanged. 110/110 tests pass and `npm run typecheck` passes. Reviewed and approved by the project owner.

---

## Dependencies & Execution Order

- **Setup (T001–T005)** → **Foundational (T006–T011)** → stories.
- **Foundational**: T006 (tests) first; T007 and T008 in parallel; T009 needs T008; T010 needs T009; T011 needs T010.
- **US1 (T012–T018)** depends only on Foundational. T014–T015 need T012 failing; T016 needs T007, T014; T017 needs T007; T018 needs T015–T017 and T013 failing.
- **US2 (T019–T022)** depends on US1: it extends the validator from T015 and the error handler from T017, and sends requests to `POST /tasks` from T018.
- **US3 (T023–T028)** depends on Foundational; T024 also needs `POST /tasks` (T018) to create tasks and T017 for the failed-write case.
- **Polish (T029–T032)** after all stories; T029 needs T028.
- **T033** (follow-up) needs T020 and T022; it must pass before checklist CHK028 can be checked.
- Within each story: tests first and seen failing, then `task.ts`, then `task-store.ts`, then `app.ts`.
- Files touched by several tasks run in ID order: `src/task.ts` (T008, T014, T015, T021, T026), `src/task-store.ts` (T009, T016, T027), `src/app.ts` (T010, T017, T018, T022, T028), `tests/unit/task.test.ts` (T012, T019, T023), `tests/integration/startup.test.ts` (T006, T025), `tests/integration/list-tasks.test.ts` (T024, T029).

## Test-First Order

| Tests (red) | Then implementation (green) |
|---|---|
| T006 | T007–T010 (T011 has no automated test; checked by quickstart in T032) |
| T012, T013 | T014–T018 |
| T019, T020 | T021, T022 |
| T023, T024, T025 | T026–T028 |
| T029 | none (Fastify default) |

## Parallel Examples

```text
Setup:        T003, T004, T005 together after T001.
Foundational: T007 and T008 together after T006.
US1:          T012 (unit) and T013 (integration) together.
US2:          T019 and T020 together.
US3:          T023, T024 and T025 together (three different files).
```

## Implementation Strategy

1. Owner approves spec.md and plan.md (Principle I gate).
2. Setup and Foundational.
3. US1 → validate with its independent test: **MVP**.
4. US2, then US3, validating each checkpoint.
5. Polish: regression guard, full test and type check, traceability, quickstart.

## Requirement Coverage

- **Tests**: all 26 functional requirements (FR-001 to FR-025 and FR-032) are covered by at least one test task.
- **Implementation**: FR-001 to FR-019, FR-021 to FR-025 and FR-032 each have implementation tasks.
- **FR-020**: covered by the regression test in T029 only. Fastify's default 404 already gives the required behaviour (C-035), so no implementation task is needed or planned.

| Requirement | Tests | Implementation |
|---|---|---|
| FR-001, FR-010 | T013 | T018 |
| FR-002 | T012, T013 | T015 |
| FR-003 | T019, T020 | T021 |
| FR-004 | T012, T013, T019, T020 | T015, T021 |
| FR-005 | T013 | T016 |
| FR-006, FR-007, FR-008 | T012, T013 | T014, T016 |
| FR-009, FR-021 | T012, T013, T019, T020 | T015 |
| FR-011 | T019, T020 | T017, T018, T021, T022 |
| FR-012 | T020, T024 | T018, T021 |
| FR-013 | T013, T024 | T016, T017 |
| FR-014, FR-015 | T024 | T027, T028 |
| FR-016 | T024 | T027, T028 |
| FR-017 | T024 | T028 |
| FR-018 | T013 | T016 |
| FR-019 | T024 | T009, T027 |
| FR-020 | T029 (regression test) | None required: Fastify default 404 (C-035) |
| FR-022 | T013 | T016 |
| FR-023 | T006 | T009 |
| FR-024 | T006, T025 | T009, T027 |
| FR-025 | T023, T025 | T026, T027 |
| FR-032 | T006 | T010, T011 |

Plan decisions: PQ-1 → T002, T030; PQ-2 → T009, T016, T030; PQ-3 → T020, T022; PQ-4 → T012, T019, T020 (exact codes), T007; PQ-5 → T006, T010.
