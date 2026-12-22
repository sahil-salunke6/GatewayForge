# Implementation Plan: Create and List Tasks

**Branch**: `001-task-create-list` | **Date**: 2026-12-21, revised 2026-12-22 | **Spec**: [spec.md](./spec.md) | **Constitution**: v2.0.0

**Status**: **APPROVED** by the project owner on 2026-12-22. Replaces the v1.1.0 plan, which is
archived at `docs/archive/001-full-remediation/specs/001-task-create-list/plan.md`.

**Approval history (2026-12-22)**: Implementation (tasks T001–T032) began at the owner's instruction
before approval of this plan was recorded, so the constitution Principle I gate was not met at the
time. The owner approved the plan retrospectively on 2026-12-22, after implementation and
verification, and accepted the implementation deviations listed under "Accepted Implementation
Deviations" below. No overall plan approval existed before implementation began.

**Revision (2026-12-22)**: Source layout set to `task.ts`, `task-store.ts`, `errors.ts`,
`app.ts`, `server.ts` (R-11). Persistence uses synchronous file writes with no concurrency mechanism
(R-8). Added the `TASKFLOW_DATA_FILE` override (spec FR-032, C-037).

**Revision (2026-12-22, owner decisions)**: The project owner approved PQ-1 to PQ-5. They are recorded
under "Owner-Approved Planning Decisions" below. No functional requirement changed.

## Summary

TaskFlow is a small REST API with two endpoints:

- `POST /tasks` trims and validates a title, rejects duplicates with `409`, assigns a UUID, an ISO
  timestamp and status `Pending`, writes the whole task list to a local JSON file and, only after the
  write succeeds, returns `201` with the task.
- `GET /tasks` returns `{ "tasks": [...] }`, newest first.

Tasks live in memory as an array in creation order and are saved to `./data/tasks.json` (or the path
in `TASKFLOW_DATA_FILE`) with an ordinary synchronous file write. Because each create runs from
duplicate check to commit without an `await`, concurrent requests cannot interleave, so no queue or
lock is needed. At startup a missing file is created as `[]`, and an unreadable or invalid file stops
startup without being touched. Validation rules are pure functions. Decisions are in
[research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript (`strict`, ES modules, `NodeNext`) on Node.js 24 (R-1)

**Primary Dependencies**: Fastify 5 (only runtime dependency). Dev: `typescript`, `vitest`, `@types/node` (R-2; `@types/node` approved by the owner, PQ-1)

**Storage**: One local JSON file, default `./data/tasks.json`, overridable with `TASKFLOW_DATA_FILE`; written with `fs.writeFileSync` (R-6, R-10). No database.

**Testing**: Vitest; unit tests for pure rules, integration tests through `app.inject()` on real temp files (R-10)

**Target Platform**: Local development machine (Windows or Linux) with Node.js 24; one process (C-020)

**Project Type**: Web service, backend REST API only (C-002)

**Performance Goals**: None set by the spec

**Constraints**: One process; no authentication; ordinary file writes only, no durability guarantees beyond that (C-036); no queues, locks or atomic writes

**Scale/Scope**: Two endpoints, one entity, five source files, a handful of test files

No NEEDS CLARIFICATION items remain. PQ-1 to PQ-5 are owner-approved (see below), and the plan as a whole was approved retrospectively on 2026-12-22.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.* Checked against v2.0.0.

| Principle / standard | How the plan complies | Pre | Post |
|---|---|---|---|
| I. Specification before code, in proportion | Plan follows the spec's FR-### and C-###, including FR-032. No requirement added by the plan. Documents kept short. No code until the owner approves spec and plan. (In practice code was written before approval was recorded; approval was granted retrospectively on 2026-12-22. See Approval history.) | FAIL: spec.md and plan.md approval was not recorded before implementation began | ACCEPTED DEVIATION: the owner approved both documents retrospectively on 2026-12-22 |
| II. Test-first, two layers | Unit tests for `task.ts`; integration tests via `inject()` and real temp files. Every FR named in a test. Failure paths (invalid input, invalid file, write failure) use real files, no `fs` mocks. No contract, e2e, child-process or CI layer. Tasks put tests before code. | PASS | PASS |
| III. Honest persistence | `201` only after `writeFileSync` returns; memory updated after the write; invalid or unreadable file fails startup and is never written; missing file created with flag `wx` (R-6). No fsync or atomic rename. | PASS | PASS |
| IV. Clear API behaviour | Validation at the boundary; unknown fields rejected; `id`, `createdAt`, `status` never accepted; one error shape `{error:{code,message}}` from `errors.ts`; Fastify default 404 kept (R-3, R-4). | PASS | PASS |
| V. Simplicity | Five flat source files; no DI, layers, plugins, queues or native code. Fastify the only runtime dependency. Pure rules in their own module (`task.ts`). | PASS | PASS |
| Technology standards | Node 24, TS strict + ESM, Fastify 5, Vitest, one local instance, `.env` git-ignored. | PASS | PASS |

**Result**: Principles II–V and Technology standards pass. Principle I was not met before implementation; the owner accepted this process deviation retrospectively on 2026-12-22. No design-complexity deviations. The one extra dependency,
`@types/node`, is owner-approved (PQ-1) and recorded in research.md R-2 as Principle V requires.

## Project Structure

### Documentation (this feature)

```text
specs/001-task-create-list/
├── spec.md
├── plan.md              # this file
├── research.md          # R-1 … R-11
├── data-model.md        # Task, request checks, stored file, startup rules
├── quickstart.md        # how to check the feature
├── contracts/
│   └── openapi.yaml     # POST/GET /tasks, error shape
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks output (regenerated 2026-12-22 after PQ-1 to PQ-5)
```

### Source Code (repository root)

```text
package.json        # type: module; engines node >=24; scripts build, start, test, typecheck
tsconfig.json       # strict, NodeNext, include src + tests, outDir dist
.gitignore          # node_modules/, dist/, data/, .env

src/
├── task.ts         # pure: Task type, newTask(title), validateCreateTaskBody, validateStoredTasks (R-4, R-5, R-7)
├── task-store.ts   # loadTaskStore(file): startup rules; list(); create(title), sync write then commit (R-6, R-8, R-9)
├── errors.ts       # error codes, ApiError, errorBody(code, message) (R-3, R-11)
├── app.ts          # buildApp({ dataFile?, logger? }): store + routes + error handler, no listen; default file from env (R-10)
└── server.ts       # buildApp({ logger: true }), listen 127.0.0.1:3000; startup error → log, exit code 1

tests/
├── unit/
│   └── task.test.ts         # validateCreateTaskBody, validateStoredTasks, newTask
└── integration/
    ├── helpers.ts           # fresh temp directory per test
    ├── create-task.test.ts  # US1 through inject()
    ├── validation.test.ts   # US2 through inject()
    ├── list-tasks.test.ts   # US3-1 … US3-6, FR-020
    └── startup.test.ts      # US3-7 … US3-10 (incl. TASKFLOW_DATA_FILE)
```

**Structure Decision**: One project at the repository root, the five files requested by the owner.
`task.ts` holds the pure rules so they can be unit-tested without a server or disk (Principle V).
File handling and the create sequence are in `task-store.ts`; the error shape is in `errors.ts`;
HTTP is in `app.ts`; `server.ts` only starts the app. Vitest's defaults are used, so no
`vitest.config.ts` is needed. No structural adjustment to the requested layout is recommended.

## Owner-Approved Planning Decisions

Approved by the project owner on 2026-12-22. These are decisions, not open questions. They apply the
existing requirements and add none.

| ID | Decision | Status | Applies | Recorded in |
|---|---|---|---|---|
| PQ-1 | Use `@types/node` as a development dependency. | **APPROVED** | Principle V | R-2 |
| PQ-2 | Use synchronous file operations (`writeFileSync`) for persistence. No queue, lock or other concurrency mechanism. | **APPROVED** | FR-018, FR-022 | R-6, R-8 |
| PQ-3 | Normalize Fastify's own 4xx errors (including malformed JSON, unsupported media type `415` and oversized body `413`) into the error shape `{ error: { code, message } }` with code `INVALID_BODY`, keeping Fastify's original status code. Unknown-route `404` keeps Fastify's default body (C-035). | **APPROVED** | FR-011, C-035 | R-3, R-11 |
| PQ-4 | Retain the five specific `400` codes: `INVALID_BODY`, `UNSUPPORTED_FIELD`, `TITLE_REQUIRED`, `TITLE_NOT_TEXT`, `TITLE_TOO_LONG`. | **APPROVED** | FR-003, FR-004, FR-011, FR-021 | R-3, R-4, contracts/openapi.yaml |
| PQ-5 | Treat an empty `TASKFLOW_DATA_FILE` as unset and use the default `./data/tasks.json`. | **APPROVED** | FR-032, C-037 | R-10, spec edge cases |

**Overall approval**: The project owner approved this plan and spec.md as a whole on 2026-12-22,
retrospectively, after implementation (see Approval history above). Approving PQ-1 to PQ-5 earlier
on 2026-12-22 did not by itself approve the plan.

## Accepted Implementation Deviations

Accepted by the project owner on 2026-12-22. They change no functional requirement.

| # | Deviation | Plan / tasks.md text | As built | Reason |
|---|---|---|---|---|
| 1 | `"types": ["node"]` in `tsconfig.json` | Not listed | Added to `compilerOptions` | TypeScript 6+ no longer loads installed `@types/*` packages automatically; without it Node.js APIs fail to typecheck (T003) |
| 2 | TypeScript `include` globs | `include` `["src", "tests"]` | `["src/**/*.ts", "tests/**/*.ts"]` | The owner's approved T003 settings; same files covered |
| 3 | Root-anchored `.gitignore` entries | `data/` | `/data/`, plus `/tmp/` | `/data/` ignores only the root data folder, not any folder named `data` (T004); `/tmp/` keeps the quickstart's `TASKFLOW_DATA_FILE` example out of git (D001) |

## Complexity Tracking

None. The design has no constitution deviations.
