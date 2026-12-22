---

description: "Task list for feature 001-task-create-list (Create and List Tasks)"
---

# Tasks: Create and List Tasks

**Input**: Design documents from `/specs/001-task-create-list/`. `spec.md` and `plan.md` were approved by the project owner on 2026-12-21 (plan.md D-4) and amended on 2026-12-21 in the remediation round (spec C-025 to C-033; plan D-5 to D-14). **Re-approval of the amended spec, plan and this task list is required before any task starts** (Constitution Principle I).

**Prerequisites**: plan.md, spec.md, research.md (R-1 to R-21), data-model.md, contracts/openapi.yaml, contracts/storage-file.md, quickstart.md, `.specify/memory/constitution.md` v1.1.0

**Tests**: Required. Constitution Principle II (non-negotiable) requires:
- test-first work (red, green, refactor);
- four test layers: unit, integration, contract and e2e;
- test names that cite the FR, acceptance-scenario (`US#-#`), SC or decision IDs they cover.

In every phase, a test task comes before the implementation task it drives. Run the test and see it fail before you implement. Storage, platform, ID and clock faults are injected through `DurableFs`, `PlatformProbe`, `idGenerator` and `clock`, never by relying on the host environment and never by mocking `node:crypto`.

**Platform-specific suites**: Suites that exercise real Linux or Windows APIs use `describe.runIf(...)`. A suite skipped on the wrong OS does **not** count as coverage. Each must run on its own OS in CI (T074).

**Blocked tasks**: Some tasks are marked **[BLOCKED: …]**. They wait for a pending owner decision (plan.md § Decisions Requiring Owner Confirmation) and must not start until it is made.

**Organization**: Tasks are grouped by phase and user story so that each story can be implemented and tested as its own increment. Cross-cutting durability work sits in the Foundational phase because every story depends on it.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: The user story the task belongs to (US1, US2, US3)
- Each description gives the exact file path

## Path Conventions

Single project at the repository root: `src/`, `tests/` and `native/windows-durable/` (plan.md § Source Code). Decision references:
- `R-#` is a research.md decision.
- `D-#` and `AD-#` are plan.md Confirmed Decisions.
- `WA-#` and `LA-#` are the durability assumptions in research.md R-16 and R-17.
- D1, F1, C1, A1, D2, U1, U2, P1, T1, U3, A2 and A3 are the first `/speckit-analyze` findings. N1 to N7 come from the remediation review.

Field citations point to `data-model.md` as `Entity.field`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization, tooling and CI (R-1, R-13, R-14, D-7)

- [ ] T001 Confirm the development machine:
  - Node.js 26.x (`node --version` shows `v26.`) and npm 10 or later.
  - A supported platform: Linux x64 with glibc ≥ 2.28 and kernel ≥ 4.18; or Windows x64, Windows 10 22H2 (build 19045), Windows 11 or Windows Server 2019 (build 17763) and later.
  - On Windows: Visual Studio 2022 Build Tools (C toolchain) and Python 3 for `node-gyp`.

  Stop and ask the owner if any check fails (R-1, R-14; the machine had v24.16.0 at planning time).
- [ ] T002 Create `package.json` at the repository root:
  - name `taskflow`, `"type": "module"`, `engines.node: ">=26"`;
  - scripts:
    - `dev` (`tsx watch src/server.ts`)
    - `build` (`tsc`)
    - `build:native` (`node-gyp rebuild --directory native/windows-durable`, Windows only)
    - `start` (`node dist/server.js`)
    - `test` (`vitest run`)
    - `test:e2e` (`vitest run --project e2e`)
    - `typecheck` (`tsc --noEmit`)
  - runtime dependency `fastify` ^5.12;
  - dev dependencies `typescript` ^7.1, `tsx` ^4.23, `vitest` ^5.1, `@vitest/coverage-v8` and `@types/node` ^26.

  No native npm package is added. Then run `npm install` (R-13, R-14; Principle V)
- [ ] T003 [P] Create `tsconfig.json`: `strict: true`, `module`/`moduleResolution: "NodeNext"`, `target: "ES2024"`, `rootDir: "src"`, `outDir: "dist"`, include `src/**/*.ts` (R-1)
- [ ] T004 [P] Create `vitest.config.ts` with four projects: `unit`, `integration`, `contract` and `e2e`. Use the Node environment and v8 coverage. The `e2e` project gets a longer timeout and `globalSetup: tests/e2e/global-setup.ts` (R-13, U1)
- [ ] T005 [P] Create `.gitignore` covering `node_modules/`, `dist/`, `coverage/`, `data/`, `.env` and `native/windows-durable/build/` (constitution security baseline)
- [ ] T006 Create the directory skeleton (plan.md § Source Code):
  - `src/domain/`, `src/storage/`, `src/services/`, `src/http/routes/`
  - `native/windows-durable/`
  - `tests/unit/`, `tests/integration/`, `tests/contract/`, `tests/e2e/`, `tests/e2e/helpers/`, `tests/e2e/fixtures/`, `tests/helpers/`
- [ ] T007 [P] Create `.github/workflows/ci.yml`:
  - **Matrix job**: `ubuntu-latest` (ext4) and `windows-latest` (NTFS, x64) on Node 26. Steps: `npm ci`, `npm run typecheck`, `npm run build`, `npm run build:native` (Windows only) and `npm test` with all four projects.
  - **Second Linux job**: create loop-mounted XFS and btrfs filesystems, then run the `integration` and `e2e` storage suites with `TASKFLOW_TEST_DIR` on each.
  - Log the OS build and filesystem in every job (R-13, D-7)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared domain rules, the platform check, the durable storage protocols for both platforms (including the native Windows module), crash-safe startup, the HTTP skeleton with 404/405, and the server entry point. All three user stories depend on this phase.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Shared domain

- [ ] T008 [P] Create test helpers in `tests/helpers/temp-data.ts`: make a temp directory (`fs.mkdtemp`, or under `TASKFLOW_TEST_DIR` when set), write raw bytes to a data file, compute its SHA-256, read its identity and metadata, and clean up
- [ ] T009 [P] Create `Task` and `TaskStatus` types in `src/domain/task.ts`, per data-model.md `Task.id`, `Task.title`, `Task.createdAt` and `Task.status` (all `readonly`; `TaskStatus = "Pending"`)
- [ ] T010 [P] Create the error classes in `src/domain/errors.ts`: `ValidationError` (code, message, optional field), `TitleAlreadyExistsError`, `TimestampOutOfRangeError`, `StorageWriteError`, `FatalPersistenceError` (stage, cause), `ServiceUnavailableError`, `StorageInvalidError`, `StorageUnreadableError`, `StorageInitError`, `StorageFlushError`, `MetadataPreservationError` and `UnsupportedPlatformError` (plan.md § Source Code)
- [ ] T011 [P] Write failing unit tests in `tests/unit/title.test.ts`:
  - `normalizeTitle` trims spaces, tabs and newlines (FR-002, C-007).
  - `countGraphemes`: "👍🏽" counts 1; "e" + U+0301 counts 1; ASCII counts per character; counting stops just past 200 (FR-004, C-022, R-5).
  - `MAX_TITLE === 200`.
- [ ] T012 Implement `normalizeTitle`, `countGraphemes` (a module-level `Intl.Segmenter` with grapheme granularity, early exit) and `MAX_TITLE` in `src/domain/title.ts` (R-5). This makes T011 pass
- [ ] T013 [P] Write failing unit tests in `tests/unit/timestamp.test.ts` for `isCanonicalTimestamp` (A1, N5; FR-007, FR-025.4, C-021, R-7):
  - **Accepted**: `2026-12-21T10:15:30.123Z` and `0000-01-01T00:00:00.000Z`.
  - **Rejected**:
    - non-strings;
    - `2026-12-21`;
    - no milliseconds;
    - `+00:00`;
    - lowercase `z`;
    - `+010000-01-01T00:00:00.000Z` and `-000001-01-01T00:00:00.000Z` (expanded years);
    - `2026-02-30T00:00:00.000Z` (impossible; the round trip catches it);
    - `2026-13-01T00:00:00.000Z` (an invalid date: it must return `false` and **must not throw** `RangeError`).
  - `toISOString()` of `Date.UTC(10000, 0, 1)` is rejected.
- [ ] T014 Implement `isCanonicalTimestamp` in `src/domain/timestamp.ts`, in this order: pattern, then not-NaN, then round trip (R-7). This makes T013 pass

### Concurrency primitive

- [ ] T015 [P] Write failing unit tests in `tests/unit/serial-queue.test.ts`: jobs run one at a time in FIFO order, each caller gets its own job's result, and a rejected job does not break later jobs (R-9, FR-022)
- [ ] T016 Implement the promise-chain `SerialQueue` (`run<T>(job: () => Promise<T>): Promise<T>`) in `src/services/serial-queue.ts` (R-9). This makes T015 pass

### Strict saved-file validation (C1)

- [ ] T017 [P] Write failing unit tests in `tests/unit/saved-task-validation.test.ts`. Give each case its own named test, citing FR-025.x, US3-10 and C-024:
  - **Root**: not an array (object, `null`, string). `[]` is accepted.
  - **Entry is not an object**: `null`, number, string, boolean, array.
  - **Keys**: each of `id`, `title`, `createdAt` and `status` missing on its own; an extra key; an own `"__proto__"` key, which counts as an extra key.
  - **`id`**: number, `""`.
  - **`title`**: number, `""`, `"   "`, leading space, trailing space, leading or trailing tab or newline, 201 graphemes. 200 graphemes made of "👍🏽" and of "e" + U+0301 are accepted.
  - **`createdAt`**: every rejection case from T013, including expanded years and `2026-13-01…`, which must produce `StorageInvalidError` and never `RangeError`.
  - **`status`**: `"pending"`, `"Done"`, a non-string.
  - **Duplicates**: a duplicate `id`; a duplicate `title` (exact). `"A"` and `"a"` are both accepted.
  - **Reporting**: only the first violation is reported, as `entry <i>: <rule>`. The order within an entry is: object, keys, `id`, `title`, `createdAt`, `status`. Duplicate checks run after all entries (R-11 step 6).
- [ ] T018 Implement `validateSavedCollection(value: unknown): Task[]`, which throws `StorageInvalidError`, in `src/domain/saved-task-validation.ts`, using `countGraphemes` and `isCanonicalTimestamp` (R-7, R-11). This makes T017 pass

### Platform and filesystem check (D-7)

- [ ] T019 [P] Write failing unit tests in `tests/unit/platform-check.test.ts` with an injected `PlatformProbe` (FR-028, US3-12, C-026, R-20):
  - **Linux accepts**: ext4, XFS and btrfs mounts (found by longest-prefix match in mountinfo); glibc 2.28; kernel 4.18.
  - **Linux rejects**:
    - filesystems ext2, ext3, tmpfs, nfs, cifs, fuse and overlay;
    - mount options `nobarrier` and `barrier=0`;
    - musl (no `glibcVersionRuntime`), glibc 2.27, kernel 4.17;
    - arch `arm64`.
  - **Windows accepts**: workstation build 19045, server build 17763, NTFS on a fixed drive.
  - **Windows rejects**: workstation build 19044; server build 17762; ReFS, FAT32 and exFAT; a network drive; a UNC path.
  - **Other platforms**: `darwin` and any other platform are rejected.
  - Each rejection names the platform or filesystem.
- [ ] T020 Implement `src/storage/platform-check.ts`, which this makes T019 pass:
  - the `PlatformProbe` interface;
  - the real Linux probe: `process.report` glibc version, `os.release()`, and `/proc/self/mountinfo` parsed for the data directory's `realpath`;
  - the real Windows probe, through the native wrapper from T027 and wired after it;
  - `checkPlatform(probe, dataDir)`, which throws `UnsupportedPlatformError`.

### Durable storage protocols (D1, D-5, D-6, D-11, D-13)

- [ ] T021 [P] Define the `DurableFs` interface and outcome types in `src/storage/durable-fs.ts`, types only:
  - `replace(tmp, target, bytes, expectedTargetId)` returns `durable | clean | fatal`, with stage and OS error;
  - `installNew(tmp, target, bytes)` returns `installed | exists`, or throws;
  - `flush(path, kind)`;
  - `identity(path)`;
  - `metadataPreflight(target, dir)`.

  (R-10, R-18)
- [ ] T022 [P] Create `tests/helpers/fake-durable-fs.ts`:
  - a scriptable fake whose every step can resolve, reject or return a chosen outcome;
  - a spy wrapper that records call order around a real implementation;
  - an `installNew` hook that writes a competitor file before delegating (U2).
- [ ] T023 [P] Write failing integration tests in `tests/integration/durable-fs-posix.test.ts` (`runIf linux`; real temp directories; R-17, R-18, R-19; FR-018, FR-029, C-025, C-030):
  - **Call order**: `open(wx)` → chown/chmod → write → `sync` → close → `rename` → directory `open` + `sync` → close.
  - **201 gating**: `replace` resolves only after the directory `sync` resolves. Test this with a deferred promise in a spy.
  - **Clean failures**: an injected failure at open, chown/chmod, write, sync or close gives `clean`. The temp file is removed, the target is byte-identical, and nothing is retried.
  - **Fatal**: a directory `sync` failure gives `fatal`, with no retry.
  - **Rename-error classification** (identity rule, three cases):
    - target still old and temp present → `clean`;
    - target has the temp file's identity → the directory sync continues;
    - anything else, or an identity read error → `fatal`.
  - **Install without overwrite**: `installNew` onto an existing target gives `exists`, leaves the target byte-identical and removes the temp file; success leaves `[]\n` and syncs the directory.
  - **Flush**: `flush` of a file and of a directory both succeed.
  - **Metadata**: a mode of `640` and a group the test user belongs to are preserved after `replace` (US1-11). A metadata mismatch or `EPERM` gives `clean` (FR-029).
- [ ] T024 Implement `src/storage/durable-fs-posix.ts` (R-17, R-19 Linux part except xattrs). This makes T023 pass
- [ ] T025 [P] Write failing tests for the Windows module (R-16, R-19, R-20; C-025, C-030; D-6):
  - **Real-module tests** in `tests/integration/durable-fs-windows.test.ts` (`runIf win32`):
    - `replace` succeeds and the content matches.
    - `replace` succeeds while another handle holds the target with `FILE_SHARE_DELETE`.
    - `replace` gives `clean` while a handle holds the target **without** delete sharing, and the target is unchanged.
    - `installNew` onto an existing target gives `exists` and the target is unchanged.
    - `flush` of a file and of a directory succeeds.
    - `identity` is stable across the rename and equals the temp file's identity afterward.
    - An explicit ACE added to the target with `icacls`, a protected DACL and the attributes `HIDDEN` and `NOT_CONTENT_INDEXED` are preserved exactly after `replace` (US1-11). The DACL, owner, group and label are compared.
    - `volumeInfo` reports `NTFS` and `DRIVE_FIXED`, and `platformInfo` reports the build and product type.
    - The runner build is logged. If `FileRenameInfoEx` with `FILE_RENAME_POSIX_SEMANTICS` is unsupported, the test fails with a message that names WA-5.
  - **Unit tests** in `tests/unit/durable-fs-windows-mapping.test.ts`, on any OS, with a fake native module. Every native result (`durable`, `clean`, `replaced` then flush failure, `unknown`, `exists`, and each stage's error) maps to the correct `DurableFs` outcome.
- [ ] T026 Implement the native module in `native/windows-durable/binding.gyp` and `native/windows-durable/durable.c` (plain C, Node-API only, no dependencies). It exports `durableReplace`, `durableInstallNew`, `flushPath`, `fileIdentity`, `securityPreflight`, `volumeInfo` and `platformInfo`, exactly as in R-16 steps 1–9, with security-descriptor copying and read-back verification (R-19). **Technical verification checkpoint**: if Windows CI shows that an R-16 step is not supported on the runner build, stop and report to the owner with the observed error before using any documented fallback (D-6, WA-5)
- [ ] T027 Implement `src/storage/durable-fs-windows.ts`. It is the only importer of the native module. It maps native results to `DurableFs` outcomes, and it also supplies the real Windows `PlatformProbe` for T020. This makes T025 pass

### Linux ACL and xattr preservation, and the linked-file check (blocked)

- [ ] T028 [P] **[BLOCKED: PQ-1]** Write failing tests in `tests/integration/durable-fs-posix-xattr.test.ts` (`runIf linux`). The test sets a POSIX ACL entry (`setfacl -m u:<test user>:r`) and a `user.*` xattr on the target. Both must be preserved exactly after `replace`, and a mismatch must give `clean` (C-030, FR-029). The mechanism depends on the PQ-1 decision
- [ ] T029 **[BLOCKED: PQ-1]** Implement Linux xattr and ACL copying and verification according to the PQ-1 decision. If the native module is extended, the constitution exception must be updated first. This makes T028 pass
- [ ] T030 [P] **[BLOCKED: OD-10]** Write failing integration tests in `tests/integration/task-file-store-links.test.ts`. A data file that is a symbolic link (Linux), a junction or symbolic link (Windows), or has a link count above 1 makes startup fail, and the file is unchanged (OD-10, if confirmed)
- [ ] T031 **[BLOCKED: OD-10]** Implement the linked-file check in `src/storage/task-file-store.ts` according to the OD-10 decision. This makes T030 pass

### Task file store (D2, U2, U3, N3)

- [ ] T032 Write failing integration tests in `tests/integration/task-file-store.test.ts`. Use the fake `DurableFs` for fault injection, and the real platform `DurableFs` where noted (`runIf` per OS).

  **`open()`**:
  - **Return shape** (U3): `{ store, tasks, created }`, with `created` true only on initialization.
  - **Platform check first**: an unsupported `PlatformProbe` throws `UnsupportedPlatformError`, and no file or directory is created (FR-028, US3-12).
  - **Missing file** (real `DurableFs`): missing parent directories are created and flushed; the target contains exactly `[]\n`; the call order is temp write, durable flush, `installNew`, directory flush (FR-023, US3-7, US3-11, C-029).
  - **Simulated crash points** (fake `DurableFs`, US3-11):
    - A fault after the temp write but before `installNew` leaves no target, and the next `open()` succeeds.
    - A fault after `installNew` but before the directory flush throws `StorageInitError`. The target is then the complete `[]\n`, and the next `open()` loads it.
  - **Deterministic `EEXIST`** (U2, hook from T022): with a valid competitor, `open()` loads it; with an invalid competitor, it throws `StorageInvalidError`. Either way the competitor's SHA-256 is unchanged, our temp file is removed, and no `replace` is called.
  - **Invalid files** (each throws `StorageInvalidError` and leaves the SHA-256 unchanged; FR-024, US3-8, US3-10): bad JSON syntax; invalid UTF-8; a leading BOM, whose first three bytes `ef bb bf` must remain (D-2); a non-array root; `[null]`; an expanded-year `createdAt`; `2026-13-01T00:00:00.000Z`; an entry that breaks a rule.
  - **Unreadable path** (a directory): throws `StorageUnreadableError`.
  - **No writes on the load path**: a valid file causes no replace, install or remove calls (spy; C-019).
  - **Metadata preflight** fails → `MetadataPreservationError`, and the file is unchanged (FR-029).
  - **Startup flush**: the file and directory are flushed after validation and before `open()` resolves. A flush failure throws `StorageFlushError` and leaves the file unchanged. No flush happens for an invalid file (FR-027, US3-13, C-028).

  **`write(tasks)`**:
  - The output is `JSON.stringify(tasks, null, 2) + "\n"` with no BOM.
  - `durable` → resolves.
  - `clean` → `StorageWriteError`, the original is byte-identical and no temp file is left (FR-013, SC-006).
  - `fatal` → `FatalPersistenceError` (FR-026).
  - The remembered identity is updated after each durable write and passed as `expectedTargetId` (R-18).
- [ ] T033 Implement `TaskFileStore` in `src/storage/task-file-store.ts` according to R-10, R-11 (steps 0–8), R-18 and contracts/storage-file.md, using `DurableFs` and `checkPlatform`. This makes T032 pass

### HTTP skeleton and composition (T1, A2, F1)

- [ ] T034 [P] Implement configuration loading in `src/config.ts`: `TASKFLOW_DATA_FILE` (default `./data/tasks.json`), `HOST` (default `127.0.0.1`), `PORT` (default `3000`) (R-12)
- [ ] T035 Write failing contract tests in `tests/contract/routing.test.ts`, using `buildApp({ dataFile, durableFs })` (the T1 options object) and `app.inject()` against a temp data file (FR-020, SC-008, D-3, AD-1, AD-3):
  - `404 NOT_FOUND` envelope for `GET /unknown`, and for `DELETE`, `PUT` and `PATCH` on `/tasks/anything`.
  - `405 METHOD_NOT_ALLOWED` with header `Allow: GET, POST` for `PUT`, `PATCH`, `DELETE`, `OPTIONS` and `HEAD` on `/tasks`.
  - `HEAD /tasks` returns an empty body.
  - `PUT /tasks` with a `text/plain` body returns `405`, and so does `PUT /tasks` with a body over 1,048,576 bytes.
  - Error bodies match `ErrorResponse` in contracts/openapi.yaml.
  - The data file's SHA-256 is unchanged after every request.
- [ ] T036 [P] Write failing unit tests in `tests/unit/app-options.test.ts` (A2, F1; C-032, C-033; R-4):
  - `buildApp` produces `bodyLimit === 1048576`, `onProtoPoisoning === "error"`, `onConstructorPoisoning === "error"` and `exposeHeadRoutes === false`.
  - `buildApp` accepts exactly the `BuildAppOptions` shape from R-12. Type-level tests reject a positional `logger` argument (T1).
- [ ] T037 Implement the global error handler in `src/http/error-handler.ts`: every error becomes `{ error: { code, message, field? } }`. `ValidationError` maps to `400` with its own code and field. Anything unrecognized maps to `500 INTERNAL_ERROR` with a generic message, and the error is logged (R-2)
- [ ] T038 [P] Implement the not-found handler in `src/http/not-found.ts`: unknown routes return `404 NOT_FOUND` with a message naming the method and path (R-2)
- [ ] T039 [P] Implement the method-not-allowed route in `src/http/method-not-allowed.ts`, per plan.md § HTTP error handling and AD-1/AD-3:
  - export `ALLOWED_TASK_METHODS = ["GET", "POST"]`;
  - register one route on `/tasks` for `fastify.supportedMethods` minus GET and POST, including `HEAD` and `OPTIONS`;
  - reply from an `onRequest` hook with `405` and `Allow: GET, POST`;
  - send no body for `HEAD`.
- [ ] T040 Implement `buildApp(options: BuildAppOptions)` in `src/app.ts`:
  - create Fastify with `exposeHeadRoutes: false`, `bodyLimit: 1_048_576`, `onProtoPoisoning: "error"`, `onConstructorPoisoning: "error"` and the given logger options (`silent` in tests);
  - open `TaskFileStore` through `DurableFs`, or use the injected `store` and `initialTasks`;
  - set the error handler and the not-found handler, and register the method-not-allowed route;
  - return a ready instance without listening (R-12, T1, U3, AD-1).

  This makes T035 and T036 pass

### E2E infrastructure and server entry point (U1)

- [ ] T041 Implement `tests/e2e/global-setup.ts`:
  - delete `dist/`;
  - run `tsc`;
  - on Windows, run `node-gyp rebuild --directory native/windows-durable`;
  - fail the run if any step fails or if `dist/server.js` is older than any file under `src/`.

  It runs no `npm install` (U1, R-13)
- [ ] T042 [P] Create the child-process helper in `tests/e2e/helpers/server-process.ts`:
  - spawn `node dist/server.js`, or a given fixture, with `TASKFLOW_DATA_FILE`, `HOST=127.0.0.1` and `PORT=0`;
  - wait for the listening log line and return the base URL, or wait for exit and return the exit code, stdout and stderr;
  - measure the time from a marker log line to exit;
  - stop the process cleanly (R-12, R-13).
- [ ] T043 Write failing e2e tests in `tests/e2e/startup-failure.test.ts`. Each case must exit with code **exactly 1**, log a fatal message naming the problem, and leave the SHA-256 unchanged. The cases are:
  - `{not json`
  - a root value that is not an array
  - `status` `"Done"`
  - an untrimmed title
  - a non-canonical `createdAt`
  - an expanded-year `createdAt`
  - `2026-13-01T00:00:00.000Z`
  - `[null]`
  - an extra property
  - a duplicate id
  - a duplicate title
  - `[]` preceded by a UTF-8 BOM (D-2)
  - an unreadable path, using a directory
  - on Linux CI only (`runIf linux`), a data file under `/dev/shm`, which is tmpfs: exit 1, the message names the filesystem, and no file is created (US3-12)

  Also add a missing-file case: the process starts and `[]\n` exists before any request (US3-7, FR-023). These cover US3-8, US3-10, US3-12, FR-024, FR-025, FR-028 and C-019.
- [ ] T044 Implement `startServer(deps)` in `src/server.ts` and run it from the module entry point. It calls `loadConfig()` and then `buildApp()`, where the platform check, initialization, validation, preflight and flush run inside `TaskFileStore.open`. Then it calls `listen({ host, port })`. On any startup error it logs at `fatal` and calls `process.exit(1)` (R-11, R-12, R-20). This makes T043 pass

**Checkpoint**: The foundation is ready:
- the platform check, durable replacement on both platforms, crash-safe initialization and the startup flush are tested and green on Linux and Windows CI;
- strict validation, the error envelope, `404`/`405` and the startup-failure behaviour are tested and green.

User story work can start. T028 to T031 stay blocked until PQ-1 and OD-10 are decided.

---

## Phase 3: User Story 1 - Create a Task (Priority: P1) 🎯 MVP (with US2)

**Goal**: `POST /tasks` creates a task with a trimmed, unique title, an injected-generator ID, a canonical UTC timestamp and the status `Pending`. The task is persisted **durably**, with the file's metadata preserved, before `201` is sent. Creates are safe under concurrency. An outcome that cannot be determined fails stop.

**Independent Test**: `POST /tasks {"title":"  Call the bank  "}` returns `201` with `{id, title:"Call the bank", createdAt, status:"Pending"}`, and the temp data file contains that task. A repeat of the same title returns `409`, and the file is unchanged. `GET /tasks` does not exist yet, so in this phase "list unchanged" is checked through the data file. Phase 5 adds list-based checks.

### Tests for User Story 1 (write first, confirm they fail) ⚠️

- [ ] T045 [P] [US1] Write failing unit tests in `tests/unit/create-task-request.test.ts` for the accept path and the body and field rules of `parseCreateTaskRequest`:
  - A valid title is returned trimmed (US1-1, US1-2, FR-002).
  - A 200-character ASCII title is accepted (US1-4, SC-003).
  - Titles of 200 × "👍🏽" and 200 × ("e" + U+0301) are accepted (US1-9, C-022).
  - Bodies that are missing (`undefined`), `null`, an array, a string, a number or a boolean return `INVALID_BODY` "request body must be a JSON object" (R-3 step 1, FR-030.1).
  - Keys `id`, `createdAt`, `status`, `priority` and `constructor` return `UNSUPPORTED_FIELD`. The message lists every offending key, sorted, and `field` is the first sorted key (US1-5, FR-009, FR-021, C-016).
  - An object whose prototype carries a `title` does **not** count as having a title, because only own keys are read (F1 defence in depth).
- [ ] T046 [P] [US1] Write failing integration tests in `tests/integration/task-service.test.ts` for `TaskService.create()`, using a real `TaskFileStore` in a temp directory and the options object `{ store, initialTasks, idGenerator, clock, onFatal }`:
  - The task gets the generated id, `clock().toISOString()` as `createdAt`, and the status `Pending` (FR-006, FR-007, FR-008).
  - The default `idGenerator` produces a v4 UUID.
  - A scripted `idGenerator` returning `["dup", "dup", "fresh"]` with an existing id `"dup"` gives a task with id `"fresh"`. No `node:crypto` mock is used (R-6, P1).
  - A `clock` set to `Date.UTC(10000, 0, 1)` throws `TimestampOutOfRangeError`. No write is attempted (spy), memory and file are unchanged, and the service stays `running` (A1, FR-007).
  - An exact duplicate title, including after trimming, throws `TitleAlreadyExistsError`. A case variant is accepted (FR-005, SC-010).
  - A clean write failure leaves the in-memory tasks and the file unchanged (FR-013).
  - 20 concurrent same-title creates give exactly 1 success, and 50 concurrent distinct creates give 50 unique IDs and 50 saved tasks (US1-7, US1-8, FR-022).
- [ ] T047 [P] [US1] Write failing contract tests in `tests/contract/create-task.test.ts` through `app.inject()`:
  - `201` with the body shape of `Task` (US1-1, FR-010, SC-001).
  - The returned title is trimmed (US1-2).
  - A 200-character title is accepted (US1-4).
  - 200-grapheme emoji and combining-accent titles are accepted (US1-9).
  - `"Buy groceries"` and `"  Buy groceries  "` after a first create return `409 TITLE_ALREADY_EXISTS` with message `a task with title "Buy groceries" already exists`; `"buy groceries"` returns `201` (US1-3, FR-005, SC-010).
  - `id`, `createdAt` or `status` return `400 UNSUPPORTED_FIELD` (US1-5, FR-009, FR-021).
  - With a spy `DurableFs`, the response is sent only after `replace` resolves `durable` (FR-018, C-025).
  - The data file is unchanged after every rejection.
- [ ] T048 [P] [US1] Write failing contract tests in `tests/contract/write-failure.test.ts` with a fake `DurableFs` returning `clean` at each stage: temp write, temp flush, metadata mismatch (US1-11 failure branch) and replace classified as not performed. Each gives `500 STORAGE_WRITE_FAILED` "the task could not be saved; please retry", no `201`, and a byte-identical data file. A later create with the same title succeeds once the fake succeeds, which proves memory was not committed. The service keeps running (US1-6, US1-11, FR-013, FR-029, SC-006)
- [ ] T049 [P] [US1] Write failing contract tests in `tests/contract/concurrency.test.ts`. Run `Promise.all` batches through `app.inject()`:
  - 20 concurrent `"Write report"` creates give exactly one `201` and nineteen `409`s, and the file holds exactly one such task (US1-7).
  - 50 concurrent distinct titles all return `201` with 50 distinct IDs, and all 50 are in the file (US1-8, FR-022, SC-004).
- [ ] T050 [P] [US1] Write failing unit tests in `tests/unit/task-service-fail-stop.test.ts` with a fake store (FR-026, C-027, R-18):
  - When `store.write` throws `FatalPersistenceError`, `state` is `"failed"` **before** the job's promise settles.
  - `onFatal` is called exactly once with the error.
  - Memory is not committed.
  - Jobs already queued reject with `ServiceUnavailableError` without calling `store.write`, so it was called exactly once.
  - Later `create()` calls reject the same way.
  - `list()` still returns only committed tasks.
- [ ] T051 [P] [US1] Write failing contract tests in `tests/contract/fail-stop.test.ts`, with a fake `DurableFs` whose `replace` returns `fatal` and an injected `onFatal` spy (US1-10, FR-026, SC-011):
  - The triggering `POST` gets `500 STORAGE_OUTCOME_UNKNOWN` "the task may or may not have been saved; the service is stopping" with `Connection: close`.
  - 20 creates queued behind it each get `503 SERVICE_UNAVAILABLE` with `Connection: close`, and `replace` was called once.
  - After the failure, `GET /tasks`, `POST /tasks`, `GET /unknown` and `PUT /tasks` all get `503`, which takes precedence over 404 and 405. `HEAD /tasks` gets `503` with no body.
  - A `GET /tasks` that started before the failure completes with only committed tasks.
  - `onFatal` is called once.
  - Bodies match `ErrorResponse`.
- [ ] T052 [P] [US1] Write failing e2e tests in `tests/e2e/fail-stop.test.ts` with the fixture `tests/e2e/fixtures/fail-stop-server.mjs`. The fixture calls the compiled `startServer()` with a `DurableFs` that wraps the real platform implementation and fails the post-replace flush. The tests check that (US1-10, FR-026, SC-011):
  - the triggering request gets `500 STORAGE_OUTCOME_UNKNOWN`;
  - the process exits with code **exactly 1** within 5,000 ms;
  - the port is closed;
  - a normal restart on the same data file starts successfully;
  - the list holds every previously confirmed task, with or without the uncertain one.

### Implementation for User Story 1

- [ ] T053 [US1] Implement `parseCreateTaskRequest(body: unknown): Result<{ title }, ValidationError>` in `src/domain/create-task-request.ts`, reading own keys only (`Object.keys`, `Object.hasOwn`). It runs R-3 steps 1–2 in order, then trims a string title with `normalizeTitle`. Steps 3–6 are added in T061. This makes T045 pass
- [ ] T054 [US1] Implement `TaskService` in `src/services/task-service.ts`, per data-model.md § Create critical section and § Service state. It takes the options object `{ store, initialTasks, idGenerator = randomUUID, clock = () => new Date(), onFatal }` and has `state` `running | failed`. `create(title)` runs entirely inside `SerialQueue.run`:
  1. check `state`;
  2. duplicate check;
  3. generate the id, with collision regeneration;
  4. `clock().toISOString()` plus `isCanonicalTimestamp`;
  5. `store.write`;
  6. on `FatalPersistenceError`, set `state = "failed"` synchronously and call `onFatal` once;
  7. on success, commit the array and both `Set`s synchronously.

  This makes T046 and T050 pass (R-6, R-7, R-9, R-18)
- [ ] T055 [US1] Extend `src/http/error-handler.ts` (contracts/openapi.yaml POST `409`, `500` and `503`):
  - `TitleAlreadyExistsError` → `409 TITLE_ALREADY_EXISTS`, `field: "title"`.
  - `StorageWriteError` → `500 STORAGE_WRITE_FAILED`.
  - `TimestampOutOfRangeError` → `500 INTERNAL_ERROR`, logged.
  - `FatalPersistenceError` → `500 STORAGE_OUTCOME_UNKNOWN` plus `Connection: close`.
  - `ServiceUnavailableError` → `503 SERVICE_UNAVAILABLE` plus `Connection: close`.
- [ ] T056 [US1] Implement `src/http/fail-stop-hook.ts`: an `onRequest` hook, registered first in `buildApp`, that replies `503 SERVICE_UNAVAILABLE` with `Connection: close` for any method and path once `TaskService.state === "failed"`. It sends no body for `HEAD` (R-18, FR-026)
- [ ] T057 [US1] Implement `POST /tasks` in `src/http/routes/tasks.ts`, registering it with the `ALLOWED_TASK_METHODS` constant. It has no Ajv body schema (R-3) and a `201` response schema matching `Task`. The handler calls `parseCreateTaskRequest`, then `taskService.create`, then replies `201`
- [ ] T058 [US1] Wire `TaskService` (built from the opened store's tasks, `idGenerator`, `clock` and `onFatal` from `BuildAppOptions`), the fail-stop hook (first) and the tasks routes into `buildApp` in `src/app.ts`. This makes T047, T048, T049 and T051 pass
- [ ] T059 [US1] Implement the real `onFatal` handler in `src/server.ts`, per R-18 step 6:
  1. log at `fatal` with the stage, path and OS error;
  2. start a 5,000 ms deadline timer, not `unref`'d, that calls `process.exit(1)`;
  3. wait for the triggering response to finish;
  4. `await app.close()`;
  5. call `process.exit(1)`.

  An error during close also exits with 1. This makes T052 pass
- [ ] T060 [P] [US1] Add a success-path metadata check to `tests/contract/create-task.test.ts` (US1-11, FR-029). On the real platform `DurableFs` (`runIf` per OS), a created task leaves the data file's mode, owner and group (Linux) or its DACL, owner and attributes (Windows) unchanged. Must pass after T058

**Checkpoint**: Valid creates, duplicates, unsupported system fields, clean write failure, fail-stop with exit 1, metadata preservation and concurrency all work and are tested on both platforms. Title-rule rejections (US2) are not complete yet, so do not release before Phase 4.

---

## Phase 4: User Story 2 - Receive Clear Validation Feedback (Priority: P1) 🎯 MVP (with US1)

**Goal**: Every invalid create request gets a precise client error (`400`, `413` or `415`) with a stable `code`, a message naming the input and rule, and `field` where one applies. No task is created. Prototype-pollution inputs are malformed JSON (F1), the 1 MiB boundary is exact (A2), and missing and malformed bodies are classified as in FR-030 (A3).

**Independent Test**: Send each row of quickstart.md § 3. Each returns the listed status and `error.code`, and the data file is unchanged.

### Tests for User Story 2 (write first, confirm they fail) ⚠️

- [ ] T061 [P] [US2] Add failing unit tests to `tests/unit/create-task-request.test.ts` for R-3 steps 3–6 and their fixed order. Check exact messages and `field: "title"` (FR-011, FR-012):
  - A missing title gives `TITLE_REQUIRED` (US2-1).
  - `""` and `"   "` give `TITLE_REQUIRED` (US2-2, FR-003).
  - `123`, `null`, `["x"]`, `{}` and `true` give `TITLE_NOT_TEXT` (US2-4).
  - 201 ASCII characters give `TITLE_TOO_LONG` (US2-3, SC-003).
  - 201 graphemes give `TITLE_TOO_LONG` (US2-8, C-022).
  - An unsupported field together with a missing title reports `UNSUPPORTED_FIELD` first.
- [ ] T062 [P] [US2] Write failing contract tests in `tests/contract/validation.test.ts`, covering every row of quickstart.md § 3 through `app.inject()` (US2-1 to US2-11, SC-002, FR-030, FR-031):
  - **Title rules** (US2-1 to US2-4, US2-7, US2-8): `{}`, blank and non-text titles, 201 characters and 201 graphemes, and `priority`, whose message names `priority`.
  - **Malformed JSON** (US2-5, N1): `{bad json` and whitespace only give `400 INVALID_BODY` "request body is malformed: must be valid JSON".
  - **Empty or mismatched JSON body**: an empty body with the JSON content type, and a `Content-Length` larger than the body, give `400 INVALID_BODY` (malformed).
  - **Prototype pollution** (US2-9, F1): `{"__proto__":{}}`, `{"title":"x","__proto__":{}}`, `{"a":{"__proto__":{"p":1}}}`, `{"\u005f_proto__":{}}`, `{"constructor":{"prototype":{}}}` and `{"a":[{"constructor":{"prototype":{}}}]}` each give `400 INVALID_BODY` (malformed). After each, `({}).p === undefined` and `Object.prototype` has no new own keys.
  - **Not pollution**: `{"title":"x","constructor":1}` and `{"title":"x","constructor":{}}` give `400 UNSUPPORTED_FIELD` with `field: "constructor"`.
  - **Not an object** (US2-5): bodies `[]`, `"x"`, `null` and `1` give `400 INVALID_BODY` "request body must be a JSON object".
  - **Missing body** (A3): no body and no content type gives `400 INVALID_BODY` "request body must be a JSON object".
  - **Body without a content type** (US2-11, A3): a body with `Content-Length` but no content type gives `415 UNSUPPORTED_MEDIA_TYPE`.
  - **Content types**: `text/plain` gives `415` "content-type must be application/json" (D-1, AD-2); `application/x-www-form-urlencoded` gives `415`; `application/json; charset=utf-8` is accepted.
  - **Size boundary** (US2-10, A2): a JSON body of exactly 1,048,576 bytes, a padded over-long title, gives `400 TITLE_TOO_LONG`, **not** `413`; 1,048,577 bytes gives `413 BODY_TOO_LARGE` "request body is too large".

  Each body must match `ErrorResponse`, and the data file must be unchanged after each request (FR-012, US2-6).

### Implementation for User Story 2

- [ ] T063 [US2] Extend `parseCreateTaskRequest` in `src/domain/create-task-request.ts` with R-3 steps 3–6, in order (data-model.md validation table rows 3–6). This makes T061 pass
- [ ] T064 [US2] Extend `src/http/error-handler.ts` to map Fastify v5 parser errors **by code** (R-4, N1; data-model.md validation table row 0):
  - `FST_ERR_CTP_INVALID_JSON_BODY`, `FST_ERR_CTP_EMPTY_JSON_BODY` and `FST_ERR_CTP_INVALID_CONTENT_LENGTH` → `400 INVALID_BODY` "request body is malformed: must be valid JSON".
  - `FST_ERR_CTP_INVALID_MEDIA_TYPE` → `415 UNSUPPORTED_MEDIA_TYPE`.
  - `FST_ERR_CTP_BODY_TOO_LARGE` → `413 BODY_TOO_LARGE`.

  No mapping depends on message text or on `SyntaxError`.
- [ ] T065 [US2] In `buildApp` in `src/app.ts`, call `app.removeContentTypeParser("text/plain")` (AD-2, R-4). This makes T062 pass

**Checkpoint**: US1 and US2 together form the MVP: a safe, durable create endpoint with full validation feedback.

---

## Phase 5: User Story 3 - List Tasks (Priority: P2)

**Goal**: `GET /tasks` returns `{"tasks": [...]}` for every saved task, newest first, with a deterministic tie-break. The order survives restarts.

**Independent Test**: List on a fresh file and get `{"tasks":[]}`. Create A, B and C, and the list returns C, B, A. Restart the child process, and the list output is byte-identical.

### Tests for User Story 3 (write first, confirm they fail) ⚠️

- [ ] T066 [P] [US3] Write failing unit tests in `tests/unit/ordering.test.ts` for `newestFirst`. It sorts by `createdAt` descending, ties go to the higher array index first, repeated calls give the same order, and the input array is not mutated (FR-016, US3-3, US3-9, C-013, R-8)
- [ ] T067 [P] [US3] Add failing integration tests for `TaskService.list()` to `tests/integration/task-service.test.ts`:
  - It returns a sorted copy, and changing the returned array does not affect the service.
  - It includes a task right after its create resolves (US3-4).
  - It never returns a task whose write failed cleanly or fatally (FR-013, FR-026).
- [ ] T068 [P] [US3] Write failing contract tests in `tests/contract/list.test.ts`:
  - A fresh file returns `200 {"tasks":[]}` (US3-1, US3-7, FR-017, SC-007).
  - Three created tasks are returned with all four fields, and the body matches `TaskList` (US3-2, FR-015).
  - A, B and C created one after another return C, B, A (US3-3, SC-009).
  - The newest task comes first right after its create (US3-4).
  - Different `user-agent` values see the same collection (US3-6, FR-014, C-023).
  - A seeded file with identical `createdAt` values returns the same order on repeated requests (US3-9, FR-016).
- [ ] T069 [P] [US3] Write failing e2e tests in `tests/e2e/restart.test.ts`. Create several tasks, including a seeded tie on `createdAt`, and capture the raw `GET /tasks` body. Restart on the same file and assert the body is byte-identical (US3-5, US3-9, FR-019, SC-005)
- [ ] T070 [US3] Add `GET /tasks`-based "list unchanged" and "task absent" checks next to the existing data-file checks in:
  - `tests/contract/create-task.test.ts` (US1-3, US1-5);
  - `tests/contract/validation.test.ts` (US2-6, FR-012);
  - `tests/contract/write-failure.test.ts` (US1-6, FR-013, SC-006).

### Implementation for User Story 3

- [ ] T071 [US3] Implement `newestFirst(tasks)` in `src/domain/ordering.ts` (data-model.md § Ordering; R-7, R-8). This makes T066 pass
- [ ] T072 [US3] Add `list(): Task[]` to `src/services/task-service.ts`. It returns `newestFirst` applied to a copy of the committed array, takes no lock and reads only committed state (R-9). This makes T067 pass
- [ ] T073 [US3] Implement `GET /tasks` in `src/http/routes/tasks.ts`. It returns `200 { tasks }` with a `TaskList` response schema (R-2). This makes T068, T069 and T070 pass

**Checkpoint**: All three user stories work and each is tested on its own.

---

## Phase 6: Cross-Platform CI (Linux and Windows)

**Purpose**: Prove that every platform-specific suite actually runs on its platform, and that both platforms pass all layers (D-7, R-13).

- [ ] T074 Add a guard test, `tests/unit/platform-suites-ran.test.ts`. When `CI=true`, it reads the Vitest results reporter output and fails if any `runIf linux` suite was skipped on the Linux job, or any `runIf win32` suite was skipped on the Windows job. This covers T023, T025, T032, T043, T052 and T060. Extend `.github/workflows/ci.yml` from T007 to run it after the main test step
- [ ] T075 Run the CI workflow and make it green on `ubuntu-latest`, `windows-latest`, and the XFS and btrfs job:
  - typecheck, build and the native build pass;
  - all four layers pass;
  - the guard passes.

  Record the Windows runner build and whether `FileRenameInfoEx` with POSIX semantics worked (WA-5). A failure on the Windows runner at an R-16 step is reported to the owner (T026 checkpoint).

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: The constitution's merge gates and final validation.

- [ ] T076 [P] Audit traceability across `tests/` by searching test names for every ID: FR-001 to FR-031 (including FR-025.1 to FR-025.7 and FR-026.1 to FR-026.5), US1-1 to US1-11, US2-1 to US2-11, US3-1 to US3-13, SC-001 to SC-011, C-025 to C-033, D-1 to D-3, D-5 to D-13 and AD-1 to AD-3. SC-012 and D-14 are traced to T080 to T085, not to automated tests. Add a test for any missing ID. Report IDs that depend on blocked tasks (C-030 Linux xattrs → T028; OD-10 → T030) as blocked, not as covered (Principle II; merge gate)
- [ ] T077 [P] Check `package.json` and `.gitignore`:
  - `fastify` is the only runtime dependency, and no native npm package is present;
  - `engines.node` is `">=26"`;
  - `data/`, `.env` and `native/windows-durable/build/` are ignored.

  Also confirm that `native/windows-durable/durable.c` is the only C file and is imported only by `src/storage/durable-fs-windows.ts` (Principle V; constitution native code exception)
- [ ] T078 On both a Linux and a Windows machine, run `npm run typecheck`, `npm run build` (plus `npm run build:native` on Windows) and `npm test -- --coverage`. All four layers must pass with zero type errors (merge gate). Fix any failures before continuing
- [ ] T079 Run quickstart.md scenarios 1–10 by hand against `npm start` on a fresh `./data/tasks.json`, on Linux and on Windows, and record any deviation (merge gate "quickstart validation scenarios still hold"). The R-15 performance figures are non-binding and are not checked here

---

## Phase 8: Release Gate — Physical Power-Loss Verification (C-031, SC-012, D-14, R-21)

**Purpose**: Provide the evidence that CI cannot provide: acknowledged tasks survive real power loss. This phase does not block merging. It **blocks release** on each platform. Local API probes and CI results are not durability evidence.

- [ ] T080 Write `specs/001-task-create-list/power-loss-verification.md` per R-21. It covers:
  - the hardware matrix (per OS, at least one SSD with power-loss protection and one consumer SSD; Linux ext4, XFS and btrfs; Windows NTFS on Windows 11 plus Windows 10 22H2 or Windows Server 2019 as the minimum build);
  - the power-cut method (relay or smart PDU only);
  - the off-box client and its acknowledgement log;
  - the number of cycles (≥ 100 per configuration, including first-start initialization cycles);
  - the pass criteria from SC-012;
  - the negative-control procedure;
  - the report template.

  The document must state that a pass is evidence for the tested hardware only, and must list WA-1 to WA-5 and LA-1 as the assumptions being tested.
- [ ] T081 Build the test rig and the negative control:
  - an off-box load generator that records every `201`;
  - a verifier that starts TaskFlow after power returns and compares the acknowledgement log with `GET /tasks`;
  - a negative-control fixture that wraps the real `DurableFs` and skips the post-replace directory flush. It lives under `tests/power-loss/`, is never part of `src/`, and is never shipped.
- [ ] T082 [P] On Linux, run a block-level crash-consistency pre-check with `dm-log-writes` replay on ext4, XFS and btrfs. Every replay point after an acknowledged write must contain that write, and the negative control must fail
- [ ] T083 Run the physical cycles on the Linux matrix, negative control included, and record the results
- [ ] T084 Run the physical cycles on the Windows matrix, negative control included, and record the results. Include the minimum supported build, which also verifies WA-5 there
- [ ] T085 Write the verification report in `specs/001-task-create-list/power-loss-verification.md` (results section) with:
  - pass or fail per configuration;
  - the negative-control outcome;
  - any loss observed.

  The project owner decides the release per platform. A failure on Windows invalidates WA-1 to WA-4 for that configuration and returns D-6 to design.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Gate before any task**: the owner re-approves the amended spec.md, plan.md and this file (Principle I). Constitution workflow gate 3 requires `/speckit-analyze` to have no unresolved Critical findings.
- **Setup (Phase 1)**: T001 blocks T002, and T002 blocks T003 to T007.
- **Foundational (Phase 2)**: depends on Setup and blocks every user story. T028 to T031 are **blocked** on PQ-1 and OD-10 and do not block the user stories.
- **US1 (Phase 3)**: depends on Phase 2.
- **US2 (Phase 4)**: depends on Phase 2 and, in practice, on US1 (shared files; its contract tests need `POST /tasks`).
- **US3 (Phase 5)**: depends on Phase 2. T066 to T069 and T071 to T072 need only Phase 2 plus `TaskService` from T054. T070 and T073 need the US1 and US2 test files and `routes/tasks.ts`.
- **CI (Phase 6)**: depends on Phases 2 to 5.
- **Polish (Phase 7)**: depends on Phase 6.
- **Release gate (Phase 8)**: T080 can start after Phase 2. T081 to T085 need the finished feature (Phase 7). Release on Linux also needs the PQ-1 decision and T028 to T029, or an approved amendment of C-030.

### Key task dependencies (within phases)

- T011 → T012; T013 → T014; T015 → T016; T017 → T018 (needs T012, T014)
- T019 → T020 (Windows probe wired after T027); T021, T022 → T023 → T024; T021, T022 → T025 → T026 → T027
- T032 → T033 (needs T018, T020, T024 and T027)
- T035, T036 → T037, T038, T039 → T040 (needs T033); T041, T042, T043 → T044 (needs T034, T040)
- T045 → T053; T046, T050 → T054 (needs T016, T033); T047 to T049, T051 → T055 to T058; T052 → T059; T060 after T058
- T061 → T063; T062 → T064, T065
- T066 → T071; T067 → T072; T068 to T070 → T073
- T074 → T075 → T076 to T079 → T081 → T082 to T084 → T085

### Within each user story

- Tests are written and seen to **fail** before implementation (Principle II)
- Domain (pure) → service → HTTP route → composition (`app.ts`) → entry point (`server.ts`)
- Tasks that touch the same file run in order. The shared files are `create-task-request.ts`, `task-service.ts`, `error-handler.ts`, `routes/tasks.ts`, `app.ts`, `server.ts` and `task-file-store.ts`

### Parallel Opportunities

- Setup: T003 to T005 and T007 after T002
- Foundational:
  - T008 to T011, T013, T015, T017, T019, T021 and T022 in parallel;
  - then T023 (Linux) and T025 (Windows) in parallel on their respective machines;
  - T034, T036, T038, T039 and T042 in parallel once their inputs exist.
- US1: the test tasks T045 to T052 in parallel
- US2: T061 and T062 in parallel
- US3: T066 to T069 in parallel
- Polish: T076 and T077 in parallel
- Release gate: T082 in parallel with the Windows preparation for T084

---

## Implementation Strategy

### MVP first (User Stories 1 and 2)

1. Phase 1: Setup, including CI.
2. Phase 2: Foundational. Durable storage on both platforms comes first, because every story depends on it.
3. Phase 3: US1, then Phase 4: US2.
4. **Stop and validate**: `npm test` is green on Linux and Windows CI, and quickstart.md §§ 2–5, 8 and 9 hold (checking the data file instead of `GET /tasks`).

### Incremental delivery

1. Setup and Foundational: platform check, durable replacement, crash-safe initialization, startup flush, strict validation, `404`/`405` and startup failure are proven on both operating systems.
2. Add US1 and US2: the MVP, a safe and durable create with full feedback and fail-stop.
3. Add US3: listing, ordering and restart persistence; the whole quickstart holds.
4. Cross-platform CI and Polish: the merge gates.
5. Release gate: physical power-loss verification per platform.

### Parallel team strategy

After T021 and T022, one developer takes the Linux protocol (T023 and T024) and another the Windows module (T025 to T027) on a Windows machine. After Phase 2, one developer takes US1 and then US2. Another writes the US3 tests (T066 to T069) and implements `ordering.ts` (T071).

---

## Remediation Traceability (first `/speckit-analyze` IDs preserved)

| Finding | Addressed by |
|---|---|
| **D1** (Critical): durability gap after rename | spec C-025 to C-027, C-031, FR-018, FR-026; research R-10 and R-16 to R-18, R-21; tasks T021 to T027, T032, T033, T047, T050 to T052, T059, T075, T080 to T085 |
| **F1** (High): secure JSON parser and prototype keys | spec C-032, FR-030, US2-9; R-4; tasks T036, T040, T045, T062, T064 |
| **C1** (High): missing saved-entry validation cases | spec FR-025.1, US3-10; tasks T017, T032, T043 |
| **A1** (Medium): timestamp format | spec C-021, C-024, FR-007, FR-025.4; R-7; tasks T013, T014, T017, T046 |
| **D2** (Medium): crash-safe missing-file initialization | spec C-029, FR-023, US3-11; R-11 step 2; tasks T023, T025, T032, T033 |
| **U1** (Medium): fresh build before E2E | R-13; tasks T004, T041 |
| **U2** (Medium): deterministic `EEXIST` race | R-13; tasks T022, T032 |
| **P1** (Medium): inject `idGenerator` | R-6; tasks T046, T054 |
| **T1** (Low): `buildApp` options object | R-12; tasks T035, T036, T040 |
| **U3** (Low): `open()` return shape | R-12; tasks T032, T033 |
| **A2** (Low): explicit 1 MiB limit | spec C-033, FR-031, US2-10; R-4; tasks T036, T040, T062 |
| **A3** (Low): missing and malformed bodies | spec C-032, FR-030, US2-5, US2-11; R-4; tasks T045, T062, T064 |
| N1: wrong Fastify error code | R-4; task T064 |
| N2: FR-013 versus fail-stop | spec FR-013, FR-026; tasks T050, T051 |
| N3: startup flush | spec C-028, FR-027, US3-13; tasks T032, T033 |
| N4: native code versus the constitution | constitution v1.1.0; plan Complexity Tracking; task T077 |
| N5: `RangeError` on an invalid date | R-7; tasks T013, T017, T043 |
| N6: permissions and ACLs | spec C-030, FR-029, US1-11; R-19; tasks T023, T025, T032, T048, T060; T028 and T029 (blocked, PQ-1) |
| N7: quickstart rows | quickstart.md § 3, § 7 |

---

## Notes

- `[P]` means a different file and no dependency on an incomplete task
- Name every test with the IDs it covers, for example `it("US1-10 FR-026: queued creates get 503 after a fatal save")`
- Simulate faults only through injected adapters (`DurableFs`, `PlatformProbe`, `idGenerator`, `clock`), never through the host environment (Principle II)
- Commit after each green task or logical group using Conventional Commits (`test:`, `feat:`, `chore:`, `ci:`). Each commit must leave the build and tests green, so commit a failing test together with its implementation
- Never describe Windows durability as proven by CI or local API success. Only Phase 8 provides that evidence (C-031)
- Out of scope: OD-2 (identifier reuse, deferred), update/complete/delete (FR-020), authentication (C-023), performance gating (R-15 is non-binding), macOS (C-026)
