# Implementation Plan: Create and List Tasks

**Branch**: `001-task-create-list` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md) | **Constitution**: v1.1.0 (ratified 2026-12-21, amended 2026-12-21: native code exception)

**Status**: Approved by the project owner on 2026-12-21 as the final implementation-planning baseline, together with `spec.md` (D-4). **Amended 2026-12-21 (remediation round, D-5 to D-14). Re-approval of the amended spec, plan and tasks is pending.** PQ-1, OD-10 and OD-11 await owner decisions (see Decisions Requiring Owner Confirmation).

**Note**: This plan was produced by the `/speckit-plan` command.

## Summary

TaskFlow is a small TypeScript REST API built on Fastify 5 and Node.js 26 (Active LTS). It offers two endpoints:

- `POST /tasks` creates a task from a title. The title is trimmed, must be 1–200 grapheme clusters, and must be unique (exact, case-sensitive). The system assigns a UUID, an ISO 8601 UTC timestamp and the status `Pending`.
- `GET /tasks` lists every task, newest first, with a deterministic tie-break.

Tasks are kept in memory and persisted to a single local JSON file. Each successful create rewrites the whole file atomically and **durably** before the response is sent (strict durability, C-025). The steps are:
1. Write a temp file and make its contents durable.
2. Reproduce the stored file's permissions and ACLs on it (C-030).
3. Replace the stored file atomically.
4. Make the replacement durable.

On Linux this uses Node built-ins: `fsync`, `rename` and a directory `fsync`. On Windows it uses a small C Node-API module: a write-through handle, `FlushFileBuffers`, a handle-based rename with POSIX semantics, and file and directory flushes. This is the constitution's native code exception (D-6).

Every save ends in one of three outcomes: durable success; clean failure (`500 STORAGE_WRITE_FAILED`, the service keeps running); or fatal. A fatal outcome, where the outcome or durability is unknown, triggers **fail-stop**:
- the triggering request gets `500 STORAGE_OUTCOME_UNKNOWN`;
- queued and new requests get `503 SERVICE_UNAVAILABLE`;
- the process exits with code 1 within five seconds.

An in-process async mutex serializes the duplicate check and the write, which makes concurrent creates safe within one instance.

At startup the service checks that the platform and filesystem are supported (Linux x64 on ext4, XFS or btrfs; Windows x64 on NTFS). If the file is missing, it is created as `[]` through crash-safe, no-overwrite installation. The file is validated strictly against the saved-task rules, and the service checks that its metadata can be reproduced. Finally the file is flushed before the service listens. If the file is unreadable or invalid, or any check fails, the process exits with code 1 without touching the file.

Windows durability rests on documented APIs plus stated assumptions (research.md R-16, WA-1 to WA-5). Physical power-loss verification is a **release gate** (C-031, SC-012). Local API probes are not evidence of durability.

Request validation is a pure function, so error messages and grapheme counting exactly match the spec. Errors use one envelope, `{"error": {code, message, field?}}`, with 400, 404, 405, 409, 413, 415, 500 and 503 status codes. Unknown routes return `404`. Unsupported methods on `/tasks` return `405` with an `Allow: GET, POST` header. Unsupported request content types return `415`. All decisions are recorded in [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 7.x (`strict`, ESM, `NodeNext`) on Node.js 26, the Active LTS line (R-1)

**Primary Dependencies**: Fastify 5.x (runtime; its pino logger is built in). Dev dependencies: typescript, tsx, vitest, @vitest/coverage-v8, @types/node (R-13, R-14). Windows native module: plain C against Node-API, built with npm's bundled `node-gyp`; no npm package is added (R-14, R-16, D-6)

**Storage**: Local JSON file, default `./data/tasks.json`, configurable with `TASKFLOW_DATA_FILE`. It is held in memory, written atomically, and strictly validated at startup (R-10, R-11, [contracts/storage-file.md](./contracts/storage-file.md))

**Testing**: Vitest (R-13) in the four layers required by Constitution Principle II: unit (pure rules), integration (file store on real temp directories, plus the service), contract (HTTP through `fastify.inject()`), and end-to-end (child-process restart and startup-failure tests, R-12).

**Target Platform**: Production and development on exactly these two platforms (C-026; R-1, R-20):
- Linux x64 with glibc ≥ 2.28 and kernel ≥ 4.18, on local ext4, XFS or btrfs.
- Windows x64: Windows 10 22H2, Windows 11 or Windows Server 2019 and later, on local NTFS.

macOS and every other platform or filesystem fail at startup. TaskFlow runs as a single process (C-020).

**Project Type**: Web service (backend REST API only; no frontend or CLI, C-002)

**Performance Goals**: **Non-binding**: `GET /tasks` p95 under 50 ms and `POST /tasks` p95 under 100 ms at 1,000 saved tasks on a developer machine (R-15). These figures set expectations only; they are not acceptance criteria and no test gates on them.

**Constraints**:
- One instance only. Creates are serialized, and the whole file is rewritten on each create.
- No authentication.
- Request body limit is 1,048,576 bytes, set explicitly (C-033, R-4).
- Prototype-poisoning protection is set explicitly to `error` (C-032).
- Strict durability with fail-stop (C-025, C-027).
- Permissions and ACLs are preserved (C-030).
- No runtime dependencies other than Fastify. The only native code is the Windows module (D-6).

**Scale/Scope**: Up to about 10,000 tasks (R-15). Two endpoints, one entity, 22 TypeScript source modules and one C source file (see Source Code below)

No NEEDS CLARIFICATION items remain in the design. Every open choice left to planning by spec A-3 is resolved in research.md R-1 to R-21. Three owner decisions are pending, and the tasks that depend on them are blocked: PQ-1 (Linux ACL and xattr preservation), and spec OD-10 and OD-11.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Checked against `.specify/memory/constitution.md` **version 1.1.0** (ratified 2026-12-21; amended 2026-12-21 to add the native code exception), which defines five core principles, Technology and Platform Standards, and Development Workflow gates. Principles II and III are marked NON-NEGOTIABLE. Re-checked after the remediation round (D-5 to D-14).

### Core principles

| Principle | How the plan complies | Pre-design | Post-design |
|---|---|---|---|
| **I. Specification Before Code** | `spec.md` records the owner's decisions as C-001 to C-033; OD-2 is explicitly **Deferred** with its consequence stated (FR-006, C-011). OD-10 and OD-11 are **Proposed** and await the owner; no requirement assumes them. Every choice left to planning by A-3 is recorded in research.md R-1 to R-21 with decision, rationale and alternatives. No production code exists yet. The owner approved the original spec and plan on 2026-12-21 (D-4). **The remediation amendment needs re-approval before implementation starts.** | PASS (re-approval pending) | PASS (re-approval pending) |
| **II. Test-First, Requirement-Traced Testing** *(non-negotiable)* | Four test layers are planned under `tests/` (unit, integration, contract, e2e). Every FR and acceptance scenario is to be covered by at least one test whose name cites its IDs (for example `US1-7`, `FR-022`). Failure paths are planned explicitly: validation errors, invalid startup files, concurrency batches, and storage faults. Storage faults are injected through `DurableFs` (`src/storage/durable-fs.ts`): clean write failure (SC-006), fatal durability failure and fail-stop (SC-011), deterministic `EEXIST` during initialization (U2), metadata mismatch, and an unsupported platform (injected `PlatformProbe`). IDs and clocks are injected, not mocked (P1). The native module is reached only through its TypeScript wrapper, so its failures are injected at that boundary (constitution native code exception). Real-API suites run on both operating systems in CI. Physical power-loss verification is a separate release gate (R-21). Tests are written to fail first during implementation (red, green, refactor). | PASS | PASS |
| **III. Data Integrity and Fail-Safe Persistence** *(non-negotiable)* | `201` is sent only after the replacement is **durable**: on Linux after the directory `fsync`, on Windows after the write-through rename and the file and directory flushes (R-10, R-16, R-17, FR-018, C-025). This closes finding D1. An outcome that cannot be confirmed is never reported as success. It triggers fail-stop with `STORAGE_OUTCOME_UNKNOWN` (R-18, FR-026), and durability steps are never retried. Writes go through a temp file, a durable flush and an atomic replace, so a failure leaves the previous file intact (R-10). Missing-file initialization is crash-safe and never overwrites (R-11, C-029). The loaded file is flushed before listening (C-028). Permissions and ACLs are preserved, never weakened by inheritance (R-19, C-030). Startup validation is strict, read-only and fails visibly with exit 1; the file is never reset, repaired, partially loaded or overwritten (R-11, C-019, C-024). In-memory state is committed only after a successful write (data-model.md § Create critical section). The duplicate check, ID generation and write run inside one `SerialQueue` critical section (R-9, FR-022). | PASS | PASS |
| **IV. Explicit API Contracts and Clear Feedback** | HTTP contract in [contracts/openapi.yaml](./contracts/openapi.yaml) and file-format contract in [contracts/storage-file.md](./contracts/storage-file.md), both written before implementation. One error envelope with a stable `code` and a message naming the field and rule (R-2, R-3). Unknown routes (`404`), unsupported methods with an `Allow` header (`405`) and unsupported content types (`415`) are distinct, documented responses (R-2, R-4). Input is validated at the boundary; unknown fields are rejected with `UNSUPPORTED_FIELD` (R-3 step 2, C-016). `id`, `createdAt` and `status` are never accepted from clients. | PASS | PASS |
| **V. Simplicity and Minimal Dependencies** | Fastify is the only runtime dependency and is mandated by C-005 and the constitution's standards. Every other candidate dependency was considered and rejected in favour of built-ins or small in-house code: Ajv extensions, Zod/TypeBox (R-3), `grapheme-splitter` (R-5), `async-mutex`, `proper-lockfile` (R-9), lowdb/SQLite (R-10), `dotenv` and DI containers (R-12). Pure domain rules in `src/domain/` are separated from I/O (`src/storage/`), orchestration (`src/services/`) and transport (`src/http/`). Configuration is limited to the three variables in R-12. The Windows native C module is a deviation and is recorded in Complexity Tracking. It adds no npm dependency: it uses plain Node-API and the `node-gyp` that npm bundles. R-16 records why built-ins cannot meet C-025 and C-030 on Windows. | PASS (with recorded exception) | PASS (with recorded exception) |

### Technology and Platform Standards

| Standard | How the plan complies | Result |
|---|---|---|
| Runtime: Node.js Active LTS, minimum in `engines` | Node 26, the Active LTS line as of 2026-12-21; `engines.node: ">=26"` (R-1) | PASS |
| Language: TypeScript `strict`, ES modules, no unjustified `any` | `strict: true`, `"type": "module"`, NodeNext (R-1) | PASS |
| Native code exception (v1.1.0) | Windows only, plain C against Node-API, no third-party native dependencies, a single TypeScript wrapper as the only caller, built and tested in Windows CI, toolchain stated in quickstart.md, justified in R-16, recorded in Complexity Tracking, approved by the owner (D-6). Extending it to Linux for xattr and ACL copying (PQ-1) would need a further constitution update | PASS |
| Web framework: Fastify, REST API | Fastify 5, REST only (C-002, C-005) | PASS |
| Testing: Vitest, in-process injection for HTTP contract tests | Vitest 5; contract tests use `app.inject()` (R-13) | PASS |
| Deployment: single instance | Single process; no distributed locking (C-020, R-9) | PASS |
| Security baseline | Body limit set explicitly to 1,048,576 bytes (R-4, C-033). `onProtoPoisoning` and `onConstructorPoisoning` set explicitly to `"error"`, so prototype-pollution inputs are malformed JSON (R-4, C-032). `.env` and `data/` git-ignored (see Structure Decision) | PASS |

**Result**: **PASS** before design and **PASS** after design, including the remediation re-check. All five principles are met and no standard is contradicted. One recorded and approved exception is listed in Complexity Tracking: the Windows native module, under the constitution v1.1.0 native code exception. This result reports constitutional compliance only. The approval that Principle I requires before production code is a separate decision:
- The project owner approved the original `spec.md` and this plan on 2026-12-21 (D-4).
- D-1 to D-4, the implementation details AD-1 to AD-3, and the remediation decisions D-5 to D-14 have been confirmed by the project owner (see Confirmed Decisions below).
- Re-approval of the amended artifacts is pending.

None of these decisions is a principle violation.

### Spec constraint compliance

The spec's confirmed project decisions (Principle I: binding on every later artifact) are also met:

| Constraint | Plan compliance | Pre-design | Post-design |
|---|---|---|---|
| C-001 Name TaskFlow / C-002 REST only | The service is called TaskFlow. It is HTTP JSON only, with no UI or CLI | PASS | PASS |
| C-003 Node / C-004 TS / C-005 Fastify / C-006 JSON file | Node 26, TypeScript 7, Fastify 5, one JSON file | PASS | PASS |
| C-007–C-009 trim; reject missing, non-text and blank; 1–200 | R-3 check order; data-model validation table | PASS | PASS |
| C-010 Pending / C-012 system timestamp / C-021 ISO UTC | Set inside the critical section from the injected `clock` with `toISOString()`. `isCanonicalTimestamp` rejects expanded years, both when generated (500, nothing written) and when saved (R-7, A1) | PASS | PASS |
| C-011 id unique among saved (OD-2 deferred) | Injected `idGenerator` (default `randomUUID()`) plus a collision re-check (R-6, P1) | PASS | PASS |
| C-013 newest first, deterministic | `createdAt` descending, then persisted position descending (R-8) | PASS | PASS |
| C-014 persists across restarts | Atomic write before 201; load at startup | PASS | PASS |
| C-015 unique title, case-sensitive | Title `Set` checked inside the lock → 409 | PASS | PASS |
| C-016 unsupported fields rejected | `UNSUPPORTED_FIELD` 400 (R-3 step 2) | PASS | PASS |
| C-017 / C-020 concurrency in one instance | `SerialQueue` mutex; no distributed lock (R-9) | PASS | PASS |
| C-018 / C-029 missing file → `[]` at startup, crash-safe | Durable temp file plus a no-overwrite install (Linux `link`; Windows handle rename without replace), then a directory flush; `EEXIST` → validate the existing file (R-11 step 2, D2) | PASS | PASS |
| C-019 / C-024 invalid file → fail, untouched | Read-only load path; strict validator; exit 1 (R-11) | PASS | PASS |
| C-022 graphemes via `Intl.Segmenter` | Shared `countGraphemes` used for requests and saved files (R-5) | PASS | PASS |
| C-023 one shared collection, no auth | One in-memory collection; no identity | PASS | PASS |
| C-025 strict durability | Platform protocols in R-16 (Windows, native) and R-17 (Linux); 201 only after the final durability step | PASS | PASS |
| C-026 platforms and filesystems | Startup checks in R-20; no fallback | PASS | PASS |
| C-027 fail-stop | File-identity classification and the fail-stop sequence in R-18; `onRequest` 503 hook; 5 s deadline, exit 1 | PASS | PASS |
| C-028 startup flush | R-11 step 7, before `listen` | PASS | PASS |
| C-030 permissions and ACLs | R-19: copied, verified, checked at startup. **Linux xattr and ACL part blocked on PQ-1**; Windows SACL handling depends on OD-11 | PARTIAL (PQ-1, OD-11 pending) | PARTIAL (PQ-1, OD-11 pending) |
| C-031 power-loss release gate | R-21; tasks T080 to T085 | PASS | PASS |
| C-032 / C-033 body classification and limit | R-4 table; explicit Fastify options | PASS | PASS |
| FR-020 no update, complete or delete | Only GET and POST `/tasks` are registered. Unknown routes such as `/tasks/{id}` return `404`; other methods on `/tasks` return `405` with `Allow: GET, POST`. Neither changes a task (R-2, D-3) | PASS | PASS |

## Project Structure

### Documentation (this feature)

```text
specs/001-task-create-list/
├── spec.md              # Feature specification (approved 2026-12-21, D-4; amended 2026-12-21, remediation round, re-approval pending)
├── plan.md              # This file
├── research.md          # Phase 0: decisions R-1 … R-21
├── power-loss-verification.md  # Release-gate procedure (R-21). Not yet written: created by implementation task T080
├── data-model.md        # Phase 1: Task, collection invariants, validation table, ordering
├── quickstart.md        # Phase 1: validation/run guide
├── contracts/
│   ├── openapi.yaml     # Phase 1: HTTP contract (POST/GET /tasks, error envelope)
│   └── storage-file.md  # Phase 1: JSON file format, startup acceptance, write protocol
├── checklists/
│   └── requirements.md  # From /speckit-specify
└── tasks.md             # Phase 2 (/speckit-tasks — not created here)
```

### Source Code (repository root)

```text
package.json             # type: module; scripts: dev, build, build:native, start, test, test:e2e, typecheck; engines node >=26 (R-1, R-14)
tsconfig.json            # strict, NodeNext, ES2024, outDir dist, rootDir src (R-1)
vitest.config.ts         # projects unit / integration / contract / e2e; e2e globalSetup = fresh build (R-13, U1)
data/                    # runtime data dir (git-ignored); tasks.json created at startup (R-11)
.github/workflows/ci.yml # matrix ubuntu-latest (ext4) + windows-latest (NTFS), Node 26; extra Linux job on XFS and btrfs loop mounts (R-13)

native/
└── windows-durable/     # constitution v1.1.0 native code exception (D-6); Windows only
    ├── binding.gyp              # node-gyp target, plain C, Node-API only, no dependencies (R-14)
    └── durable.c                # durableReplace, durableInstallNew, flushPath, fileIdentity, securityPreflight, volumeInfo, platformInfo (R-16, R-19, R-20)

src/
├── server.ts            # startServer(deps): config → platform check → buildApp → listen; startup error → fatal log + exit(1); onFatal → fail-stop sequence, 5 s deadline, exit(1) (R-11, R-12, R-18)
├── app.ts               # buildApp(options: BuildAppOptions) → ready Fastify instance, no listen; exposeHeadRoutes: false; text/plain parser removed; bodyLimit 1_048_576; onProtoPoisoning/onConstructorPoisoning "error" (R-2, R-4, R-12, T1)
├── config.ts            # TASKFLOW_DATA_FILE, HOST, PORT with defaults (R-12)
├── domain/              # domain models and validation — pure, no I/O
│   ├── task.ts                  # Task, TaskStatus types
│   ├── title.ts                 # normalizeTitle (trim), countGraphemes (Intl.Segmenter, early exit), MAX_TITLE = 200 (R-5)
│   ├── timestamp.ts             # isCanonicalTimestamp (pattern → not NaN → round trip; rejects expanded years) (R-7, A1)
│   ├── create-task-request.ts   # parseCreateTaskRequest(body: unknown) → Result<{title}, ValidationError>; own keys only (R-3)
│   ├── saved-task-validation.ts # validateSavedCollection(value: unknown) → Task[] | throws StorageInvalidError (R-11, C1)
│   ├── ordering.ts              # newestFirst(tasks) comparator: createdAt desc, index desc (R-8)
│   └── errors.ts                # ValidationError, TitleAlreadyExistsError, TimestampOutOfRangeError, StorageWriteError, FatalPersistenceError, ServiceUnavailableError, StorageInvalidError, StorageUnreadableError, StorageInitError, StorageFlushError, MetadataPreservationError, UnsupportedPlatformError
├── storage/             # JSON file persistence
│   ├── durable-fs.ts            # DurableFs interface (replace, installNew, flush, identity, metadata preflight) + outcome types; injection point for every storage fault (R-10, R-18)
│   ├── durable-fs-posix.ts      # Linux protocol with Node built-ins: fsync, rename, directory fsync, link, chown/chmod (R-17, R-19)
│   ├── durable-fs-windows.ts    # Windows wrapper; the only caller of native/windows-durable (R-16, R-19)
│   ├── platform-check.ts        # PlatformProbe (injectable) + checkPlatform: Linux glibc/kernel/mountinfo, Windows build/NTFS (R-20)
│   └── task-file-store.ts       # open({ path, fs }) → { store, tasks, created }: platform check, crash-safe init, read/validate, metadata preflight, startup flush; write(tasks) via DurableFs with identity classification (R-10, R-11, R-18, U3)
├── services/            # task orchestration and concurrency control
│   ├── serial-queue.ts          # promise-chain async mutex (R-9)
│   └── task-service.ts          # options { store, initialTasks, idGenerator, clock, onFatal }; state running|failed; create() inside SerialQueue; list() sorted copy (R-6, R-7, R-8, R-9, R-18, P1)
└── http/                # Fastify routes and error handling
    ├── routes/
    │   └── tasks.ts             # POST /tasks, GET /tasks; response schemas for serialization (R-2, R-3)
    ├── fail-stop-hook.ts        # first onRequest hook: 503 SERVICE_UNAVAILABLE + Connection: close once the service has failed (R-18, FR-026)
    ├── error-handler.ts         # maps domain + Fastify v5 errors by code (FST_ERR_CTP_INVALID_JSON_BODY, _EMPTY_JSON_BODY, _INVALID_CONTENT_LENGTH, _INVALID_MEDIA_TYPE, _BODY_TOO_LARGE) → { error: { code, message, field? } }; 500 STORAGE_OUTCOME_UNKNOWN, 503 (R-2, R-4, N1)
    ├── not-found.ts             # unknown routes only → 404 NOT_FOUND envelope (R-2, FR-020)
    └── method-not-allowed.ts    # known path /tasks, any method other than GET/POST → 405 METHOD_NOT_ALLOWED + Allow: GET, POST, replied in onRequest before body parsing (R-2, FR-020)

tests/
├── helpers/             # temp-data, fake/spy DurableFs, fake PlatformProbe
├── unit/                # title, timestamp, create-task-request, saved-task-validation, ordering, serial-queue, platform-check, task-service state machine, app options
├── integration/         # durable-fs-posix (Linux), durable-fs-windows + native module (Windows), task-file-store (init, EEXIST race, invalid files, startup flush, metadata, outcome classification), task-service
├── contract/            # app.inject(): routing, create, validation (F1/A2/A3), list, concurrency, write failure, fail-stop
└── e2e/                 # global-setup (fresh build); child process: restart, startup failure (incl. unsupported filesystem), fail-stop exit 1; fixtures/fail-stop-server.mjs
```

**Structure Decision**: A single project at the repository root, because there is only one backend service and no frontend. The layers follow Constitution Principle V and research R-12/R-13:

- `src/domain/` holds the domain model and all validation rules as pure functions, so each spec rule is unit-tested without HTTP or the disk.
- `src/storage/` holds JSON file persistence. Its `DurableFs` interface (`durable-fs.ts`) is the injection point for every simulated storage fault: write failure (SC-006), fatal outcome (SC-011), `EEXIST` (U2) and metadata mismatch (Principle II). `platform-check.ts` takes an injectable `PlatformProbe`. The platform implementations are `durable-fs-posix.ts` (Node built-ins) and `durable-fs-windows.ts`. The latter is the only caller of `native/windows-durable/`.
- `src/services/` holds task orchestration and concurrency control: the `SerialQueue` mutex and the create critical section from data-model.md.
- `src/http/` holds the Fastify routes, the fail-stop hook (`503` after a fatal outcome), the error handler, the not-found handler (unknown routes, `404`) and the method-not-allowed handler (unsupported methods on `/tasks`, `405` with `Allow`).
- `native/windows-durable/` holds the single C file allowed by the constitution's native code exception (D-6).
- `src/server.ts`, `src/app.ts` and `src/config.ts` are composition only (R-12).
- `tests/` holds the four layers required by Principle II.

Dependencies point inward only: `http → services → storage → domain`, and `services → domain`. `domain` imports nothing from the other layers. During implementation, `data/` and `.env` must be added to `.gitignore` (constitution security baseline).

## Key Design Points (cross-reference)

| Concern | Where decided | Where specified |
|---|---|---|
| Endpoints, status codes, error codes | R-2, R-4 | [contracts/openapi.yaml](./contracts/openapi.yaml) |
| Unknown routes (404), unsupported methods (405 + `Allow`), unsupported content type (415) | R-2, R-4 (D-1, D-3, AD-1 to AD-3) | [contracts/openapi.yaml](./contracts/openapi.yaml), § HTTP error handling below |
| BOM in the saved file | R-11 (D-2) | [contracts/storage-file.md](./contracts/storage-file.md), [data-model.md § Collection invariants](./data-model.md#collection-invariants-checked-at-startup-fr-025-c-024) |
| Validation order and messages | R-3, R-5 | [data-model.md § CreateTaskRequest](./data-model.md#value-object-createtaskrequest-input) |
| Duplicate check, concurrency | R-9 | [data-model.md § Create critical section](./data-model.md#create-critical-section-sequence) |
| Ordering | R-8 | [data-model.md § Ordering](./data-model.md#ordering-list) |
| File format, startup, atomic writes | R-10, R-11 | [contracts/storage-file.md](./contracts/storage-file.md) |
| Durable replacement (Windows native, Linux) | R-16, R-17 (D-5, D-6) | [contracts/storage-file.md § Write protocol](./contracts/storage-file.md) |
| Outcome classification, fail-stop | R-18 (D-8, D-11) | [data-model.md § Service state](./data-model.md), [contracts/openapi.yaml](./contracts/openapi.yaml) `ServiceUnavailable` |
| Permissions and ACLs | R-19 (D-13; PQ-1, OD-10, OD-11 pending) | [data-model.md § Stored-file metadata](./data-model.md) |
| Platform and filesystem checks | R-20 (D-7) | [contracts/storage-file.md § Supported platforms](./contracts/storage-file.md) |
| Physical power-loss verification | R-21 (D-14) | `power-loss-verification.md` (written by T080) |
| How to validate end to end | n/a | [quickstart.md](./quickstart.md) |

### HTTP error handling

Every error response uses the envelope `{"error": {code, message, field?}}`. Responsibility is split so that each status has one owner:

| Situation | Handled by | Response |
|---|---|---|
| Any request after a fatal persistence outcome (fail-stop, FR-026) | `src/http/fail-stop-hook.ts`, the first `onRequest` hook | `503 SERVICE_UNAVAILABLE` + `Connection: close` (no body for `HEAD`) |
| Path not defined by any route (for example `/unknown`, `/tasks/{id}`) | `src/http/not-found.ts` (Fastify not-found handler) | `404 NOT_FOUND` |
| Known path `/tasks` with a method other than `GET` or `POST` (for example `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`) | `src/http/method-not-allowed.ts`: one route on `/tasks` for every method Fastify can route (`fastify.supportedMethods`) except `GET` and `POST`, explicitly including `HEAD` and `OPTIONS`. It replies from an `onRequest` hook, before any body parsing, and builds the `Allow` header from the same constant as the registered routes. For `HEAD` it sends the status and headers only, with no body | `405 METHOD_NOT_ALLOWED` with `Allow: GET, POST` (no body for `HEAD`) |
| `POST /tasks` with any content type other than `application/json` | Fastify content-type parsing, mapped by `src/http/error-handler.ts`. `app.ts` removes Fastify's built-in `text/plain` parser, so the JSON parser is the only one left | `415 UNSUPPORTED_MEDIA_TYPE` |
| `POST /tasks` with a body but no content type | Fastify `run('')` finds no parser (`FST_ERR_CTP_INVALID_MEDIA_TYPE`) | `415 UNSUPPORTED_MEDIA_TYPE` |
| `POST /tasks` body over 1,048,576 bytes, or malformed JSON (empty, bad syntax, length mismatch, prototype-pollution key) | Fastify parser, mapped by error **code** in `src/http/error-handler.ts` (`FST_ERR_CTP_BODY_TOO_LARGE`, `FST_ERR_CTP_EMPTY_JSON_BODY`, `FST_ERR_CTP_INVALID_JSON_BODY`, `FST_ERR_CTP_INVALID_CONTENT_LENGTH`; R-4, N1) | `413 BODY_TOO_LARGE` / `400 INVALID_BODY` |
| Validation, duplicate, clean write failure, unexpected error | Route handler, domain and service errors, mapped by `src/http/error-handler.ts` | `400` / `409` / `500 STORAGE_WRITE_FAILED` / `500 INTERNAL_ERROR` |
| Save outcome unknown (fatal) | `TaskService` → `FatalPersistenceError`, mapped by `src/http/error-handler.ts`; `onFatal` starts fail-stop | `500 STORAGE_OUTCOME_UNKNOWN` + `Connection: close` |
| Create queued behind a fatal save | `TaskService` → `ServiceUnavailableError` | `503 SERVICE_UNAVAILABLE` + `Connection: close` |

Precedence follows the table order: fail-stop (`503`), then route (`404`), then method (`405`), then content type (`415`), body size (`413`) and body syntax and validation (`400`). A `404` or `405` therefore never depends on the request body. The contract tests cover every row, including `PUT /tasks` with a `text/plain` body (expect `405`), `HEAD /tasks` and `OPTIONS /tasks` (expect `405`, `Allow: GET, POST`, and an empty body for `HEAD`), `POST /tasks` with `text/plain` (expect `415`), and the `Allow` header on every `405`. Under D-3, an unsupported method on a known path is never answered with `404`.

**Why HEAD and OPTIONS reach the 405 route**: Fastify adds a `HEAD` route for every `GET` route by default. `app.ts` turns this off with `exposeHeadRoutes: false`, so `HEAD /tasks` is not answered as a `GET` and does not conflict with the explicit `HEAD` in the method-not-allowed route. Fastify has no built-in `OPTIONS` handling, and this feature registers no CORS plugin, so `OPTIONS /tasks` also reaches that route. Neither method is exposed automatically.

The three behaviours in this section that the project owner accepted on 2026-12-21 (AD-1 to AD-3) are listed under [Confirmed Decisions](#confirmed-decisions).

## Risks & Notes

- **Windows `rename` contention**: the POSIX-semantics rename (R-16) replaces the file even while readers hold it open with `FILE_SHARE_DELETE`. A holder that denies delete sharing, such as some antivirus or an editor, still makes the replace fail. The file-identity check classifies this as a clean failure, which surfaces as `500 STORAGE_WRITE_FAILED`, never as a false success. Durability steps are never retried (R-18).
- **Windows durability is assumed, not proven** (WA-1 to WA-5, R-16): Microsoft documents no guarantee, equivalent to POSIX directory fsync, that a same-volume rename is durable. The protocol relies on the documented `FILE_FLAG_WRITE_THROUGH` metadata behaviour, read as covering a handle-based rename, plus file and directory flushes. Local API probes show only that the APIs are available. Release on Windows is gated on physical power-loss verification (C-031, SC-012, R-21).
- **Storage hardware** (WA-3, LA-1): drives that ignore cache-flush commands defeat any software protocol on both platforms. The power-loss matrix includes a consumer SSD and an SSD with power-loss protection. Operators must keep Windows "write-cache buffer flushing" enabled.
- **Windows 10 22H2 support lifetime**: Node.js `BUILDING.md` states that "Node.js does not support a platform version if a vendor has expired support for it". Mainstream support for Windows 10 22H2 has ended, and TaskFlow's support depends on the deployment's extended-support status. The owner chose this target. This note records the dependency.
- **Linux ACLs and extended attributes (PQ-1)**: Node has no xattr API, so POSIX ACLs and SELinux labels on the data file cannot yet be preserved. C-030 is therefore only partially met on Linux until PQ-1 is decided.
- **Fastify upgrades**: the error mapping relies on the v5.12.x parser behaviour (R-4). Contract tests against real Fastify detect drift.
- **Clock stepping backwards**: ordering stays deterministic, but a task created after the step sorts by its earlier `createdAt`. This is accepted because the spec defines "newest" by creation timestamp.
- **BOM in a hand-edited file**: some Windows editors save UTF-8 with a BOM. Such a file is invalid JSON, so startup fails and the file is left byte-for-byte unchanged. The operator must remove the BOM by hand (R-11, confirmed D-2). The decoder must use `ignoreBOM: true`. Otherwise `TextDecoder` silently strips the BOM and the file would load. A unit or integration test must cover this.
- **Identifier reuse (OD-2)**: deferred, and has no impact here because there is no delete operation.

## Confirmed Decisions

`spec.md` does not settle D-1 to D-3. Spec A-3 leaves status codes to planning, and the spec does not mention BOM handling. The project owner has confirmed all three as final (2026-12-21). They change no functional requirement and do not modify `spec.md`. D-4, the approval of `spec.md` and this plan, was given on the same date.

| ID | Decision | Confirmed behaviour | Where it applies |
|---|---|---|---|
| **D-1** | Response to a request with an unsupported content type | `415 UNSUPPORTED_MEDIA_TYPE`. `application/json` is the only accepted request content type. | R-4; openapi.yaml; data-model.md validation table (row 0); quickstart § 3 |
| **D-2** | A UTF-8 BOM at the start of the saved JSON file | The file is invalid. Startup fails (exit 1), and the original file remains untouched: the BOM is not stripped and the file is not repaired or modified. | R-11 step 4; storage-file.md; data-model.md invariant 1; quickstart § 7 |
| **D-3** | Unknown routes and unsupported methods | `404 NOT_FOUND` for unknown routes (for example `DELETE /tasks/{id}`). `405 METHOD_NOT_ALLOWED` with an `Allow: GET, POST` header for unsupported methods on the known path `/tasks` (for example `PUT /tasks`). | R-2; § HTTP error handling; `src/http/not-found.ts`, `src/http/method-not-allowed.ts`; openapi.yaml; quickstart § 9 |
| **D-4** | Approval of `spec.md` and this plan | **Approved** by the project owner on 2026-12-21 as the final requirements and implementation-planning baseline. Requirements and technical decisions are unchanged by the approval. Constitution Principle I's gate before production code is met. **Superseded for the 2026-12-21 remediation amendment: re-approval of the amended spec, plan and tasks is pending.** | `spec.md` Status; this plan's Status; Constitution Check |

### Accepted implementation details

The project owner accepted these three details of D-1 and D-3 on 2026-12-21. Like D-1 to D-3, they are final, add no functional requirement and do not modify `spec.md`.

| ID | Detail | Accepted behaviour | Where it applies |
|---|---|---|---|
| **AD-1** | `HEAD` and `OPTIONS` on `/tasks` (D-3) | Both return `405 METHOD_NOT_ALLOWED` with `Allow: GET, POST`. A `HEAD` response has no body. Fastify must not expose either method automatically (`exposeHeadRoutes: false`; no CORS plugin). | R-2; § HTTP error handling; `src/app.ts`, `src/http/method-not-allowed.ts`; openapi.yaml `MethodNotAllowed`; quickstart § 9 |
| **AD-2** | Removing Fastify's built-in `text/plain` parser (D-1) | `app.ts` calls `removeContentTypeParser('text/plain')`, so every content type other than `application/json` returns `415 UNSUPPORTED_MEDIA_TYPE`. Without this, a `text/plain` body would be parsed and rejected as `400 INVALID_BODY`. | R-4; § HTTP error handling; `src/app.ts`; openapi.yaml `UnsupportedMediaType`; quickstart § 3 |
| **AD-3** | Route and method checks before content-type and body checks (D-1, D-3) | `404`, then `405`, then `415`, `413` and `400`. For example, `PUT /tasks` with a `text/plain` body returns `405`, not `415`. This works because the `405` is sent from an `onRequest` hook, before body parsing. The fail-stop `503` (D-8) precedes all of them. | R-2; § HTTP error handling; data-model.md validation table; openapi.yaml `info.description`; quickstart § 9 |

### Remediation decisions (2026-12-21)

The project owner confirmed these decisions on 2026-12-21, after the first `/speckit-analyze` report and the remediation review. Finding IDs (D1, F1, C1, A1, D2, U1, U2, P1, T1, U3, A2, A3) are those of the first report. N1 to N7 are additional findings. The plan decisions are numbered D-5 onward to avoid colliding with D-1 to D-4.

| ID | Finding(s) | Decision | Where it applies |
|---|---|---|---|
| **D-5** | D1 | Strict durability: 201 only after contents **and** replacement are durable. No durability step is retried | spec C-025, FR-018; R-10, R-16, R-17 |
| **D-6** | D1, N4 | Windows uses a small C Node-API module (`native/windows-durable/`), subject to technical verification in Windows CI and physical verification. Recorded under the constitution v1.1.0 native code exception | R-14, R-16; Complexity Tracking |
| **D-7** | D1 | Production platforms: Linux x64 (glibc ≥ 2.28, kernel ≥ 4.18; ext4, XFS, btrfs) and Windows x64 (Windows 10 22H2, Windows 11, Windows Server 2019+; NTFS). macOS is not supported. An unsupported platform or filesystem fails startup, with no fallback | spec C-026, FR-028; R-1, R-20 |
| **D-8** | D1, N2 | Fail-stop: the triggering request gets `500 STORAGE_OUTCOME_UNKNOWN`; queued and new requests get `503 SERVICE_UNAVAILABLE`; running GET requests may finish from committed memory; deadline 5 s; exit code 1 | spec C-027, FR-013, FR-026; R-18 |
| **D-9** | F1, N1, A3, A2 | Prototype-pollution inputs are malformed JSON (`400 INVALID_BODY`). Parser options and `bodyLimit: 1_048_576` are set explicitly. Errors are mapped by Fastify v5 code | spec C-032, C-033, FR-030, FR-031; R-4 |
| **D-10** | A1, N5 | Canonical four-digit-year timestamps only. Expanded years are rejected when generated (500, nothing written) and when saved (startup fails) | spec C-021, FR-007, FR-025.4; R-7 |
| **D-11** | D1 | Replace errors are classified by file identity. An ambiguous outcome is fatal | R-18 |
| **D-12** | N3 | Startup flush of the file and its directory before listening | spec C-028, FR-027; R-11 step 7 |
| **D-13** | N6 | Preserve permissions and ACLs exactly. Verify before replacing. Never rely on inheritance. Preflight at startup | spec C-030, FR-029; R-19 |
| **D-14** | D1 | Physical power-loss verification, with a negative control, is a release gate per platform | spec C-031, SC-012; R-21 |
| (design) | D2 | Crash-safe, no-overwrite, durable initialization | spec C-029, FR-023; R-11 step 2 |
| (design) | C1, U1, U2, P1, T1, U3 | Saved-entry test cases; fresh build before e2e; deterministic `EEXIST`; injected `idGenerator` and `clock`; a single `buildApp` options object; `open()` returns `{ store, tasks, created }` | R-6, R-7, R-11, R-12, R-13; tasks.md |

## Planning Adjustments (history)

During planning, two corrections were made so that the plan matches constitution v1.0.0. The owner authorized both. They change no requirement and are not open decisions:

- **R-1** now selects Node.js 26 (Active LTS) instead of Node.js 24, which is in Maintenance LTS as of December 2026.
- **R-13** now describes the four test layers Principle II requires. The child-process restart and startup-failure tests are in `tests/e2e/`. Test scope and behaviour are unchanged.

- **Remediation round (2026-12-21)**: the constitution was amended to v1.1.0 (native code exception). R-4, R-7, R-10 and R-11 were rewritten. R-16 to R-21 were added. The source tree gained `timestamp.ts`, `durable-fs*.ts`, `platform-check.ts`, `fail-stop-hook.ts` and `native/windows-durable/`, and `fs-adapter.ts` was replaced by `durable-fs.ts`.

## Decisions Requiring Owner Confirmation

D-1 to D-14 are confirmed (see [Confirmed Decisions](#confirmed-decisions)). OD-2 remains **Deferred** in `spec.md` by the owner's decision. Pending:

| ID | Question | Recommendation | Blocks |
|---|---|---|---|
| **PQ-1** | How should Linux POSIX ACLs and other extended attributes on the data file be preserved (C-030)? Node has no xattr API (R-19) | Build the same C module on Linux, with `flistxattr`, `fgetxattr` and `fsetxattr` to copy and verify all xattrs. This needs a constitution update (the native code exception lists Windows only) and Linux CI for the module. Alternative: amend C-030 to exclude Linux ACLs and xattrs and document the limitation | T028 and T029 (Linux xattr part only); release on Linux |
| **OD-10** (spec) | Data file that is a symbolic link, a reparse point or hard-linked | Fail startup | T030 and T031 (the link check only) |
| **OD-11** (spec) | Windows SACL audit entries | Out of scope and documented | Windows release notes; no code task |
| **Re-approval** | Approve the amended `spec.md`, this plan and `tasks.md` (Principle I) | n/a | All implementation tasks |

## Complexity Tracking

| Deviation | Why it is needed | Simpler alternative rejected, and why |
|---|---|---|
| Native C Node-API module for Windows (`native/windows-durable/`): about 7 exported functions, Windows only, no third-party native dependency. Requires Visual Studio Build Tools and Python in dev and CI (D-6, constitution v1.1.0 native code exception) | C-025 needs a rename issued on a `FILE_FLAG_WRITE_THROUGH` handle, followed by file and directory flushes. C-030 needs a security descriptor read, written and verified. Node's `fs.rename` uses `MoveFileExW(REPLACE_EXISTING)` without write-through, and Node cannot rename through a handle or touch security descriptors (R-16, R-19) | Plain Node `fs`: no write-through rename and no ACL access. `ReplaceFileW`: documented partial-failure states, and `REPLACEFILE_WRITE_THROUGH` "is not supported". TxF: deprecated. Volume flush: needs administrator rights. A third-party native npm package: adds a dependency, and none is justified over about 300 lines of in-house C |
