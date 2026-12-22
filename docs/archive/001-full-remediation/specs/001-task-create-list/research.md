# Research: Create and List Tasks

**Feature**: `001-task-create-list` | **Date**: 2026-12-21 | **Plan**: [plan.md](./plan.md)

The spec already fixes the stack (C-003 Node.js, C-004 TypeScript, C-005 Fastify, C-006 local JSON file) and the behaviour. Spec assumption A-3 leaves several choices open for planning: endpoints, status codes, body shapes, identifier format, and the internal design. This document records each choice. After it, no NEEDS CLARIFICATION items remain.

**Owner confirmations (2026-12-21)**: The project owner has confirmed three planning choices as final. They are recorded in R-2 (D-3: `404` for unknown routes, `405` with an `Allow` header for unsupported methods on a known route), R-4 (D-1: `415` for an unsupported content type) and R-11 (D-2: a UTF-8 BOM makes the saved file invalid). The owner has also accepted three implementation details of D-1 and D-3 (plan.md AD-1 to AD-3), recorded in R-2 and R-4: `HEAD` and `OPTIONS` on `/tasks` return `405` with `Allow: GET, POST`, and `HEAD` gets no body; Fastify's built-in `text/plain` parser is removed; and route and method checks take precedence over content-type and body checks. The owner approved `spec.md` and `plan.md` on 2026-12-21 (plan.md D-4). The approval changes none of the decisions below.

Package versions were checked against the npm registry on 2026-12-21: fastify 5.12.x, typescript 7.1.x, vitest 5.1.x, tsx 4.23.x, @types/node 26.x. The development machine currently has Node.js v24.16.0, which is below the required Node 26 (R-1). It must be upgraded before implementation. Planning installs nothing.

**Remediation round (2026-12-21)**: The first `/speckit-analyze` report found D1, F1, C1, A1, D2, U1, U2, P1, T1, U3, A2 and A3. The remediation review added N1 to N7. The project owner's decisions on them are recorded as spec C-025 to C-033 and plan.md D-5 to D-14. This document was updated as follows:
- Rewritten: R-4 (N1, F1, A2, A3), R-7 (A1), R-10 (D1), R-11 (D2, N3).
- Amended: R-1 (platforms), R-6 (P1), R-9 (fail-stop), R-12 (T1, U3), R-13 (U1, U2, CI), R-14 (native build).
- Added: R-16 (Windows native durability), R-17 (Linux durability and filesystems), R-18 (outcome classification and fail-stop), R-19 (permission and ACL preservation), R-20 (platform and filesystem checks) and R-21 (physical power-loss verification).

Sources checked on 2026-12-21 for this round:
- Microsoft Learn pages: `FlushFileBuffers`, `MoveFileExW`, `ReplaceFileW`, `FILE_RENAME_INFO`, `FILE_RENAME_INFORMATION` (ntifs), `NtFlushBuffersFileEx`, File Caching, the TxF alternatives page, and `CreateFileW`.
- libuv `src/win/fs.c` (v1.x).
- Fastify source at tag v5.12.10.
- secure-json-parse source (`main`).
- Linux man pages: `fsync(2)`, `rename(2)`, `link(2)`.
- The PostgreSQL wiki page "Fsync Errors".
- Node.js v26.x `BUILDING.md` and the Node.js release schedule.

Local API probes ran on Windows 11 NTFS as a non-administrator, with Node v24.16.0. They show that the APIs are **available**. They are **not** evidence of power-loss durability (spec C-031).

---

## R-1 Runtime and language versions

- **Decision**: Node.js 26 LTS (`engines.node: ">=26"`). TypeScript 7.x with `strict: true`. The project uses ES modules: `"type": "module"` and `module`/`moduleResolution: "NodeNext"`. The build target is ES2024.
- **Rationale**: The constitution's runtime standard requires an Active LTS release. According to the official Node.js release information, Node 26 is the Active LTS line in December 2026, and Node 24 has moved to Maintenance LTS. Fastify 5 needs Node 20 or later. Official Node builds ship full ICU, so `Intl.Segmenter` (C-022) is available with real grapheme data. `@types/node` 26.x matches the runtime. TypeScript 7 is the current stable compiler.
- **Platform minimums (remediation, spec C-026)**: Node.js v26.x `BUILDING.md` lists these platforms:
  - GNU/Linux x64: "kernel >= 4.18, glibc >= 2.28", Tier 1.
  - Linux x64 with musl: kernel 6.12 and musl 1.2.5, Tier 2. It is not supported by this feature.
  - Windows x64: ">= Windows 10/Server 2016", Tier 1.

  The release schedule lists v26 as LTS from 2026-10-28. TaskFlow's supported set is narrower and lies within these floors:
  - Linux x64 with glibc ≥ 2.28 and kernel ≥ 4.18.
  - Windows 10 22H2 (build 19045), Windows 11 or Windows Server 2019 (build 17763) and later, x64.
  - macOS is not supported.

  `BUILDING.md` also states that "Node.js does not support a platform version if a vendor has expired support for it". Windows 10 22H2 depends on Microsoft's extended support (plan.md Risks).
- **Alternatives considered**: Node 24 was rejected because it is in Maintenance LTS, not Active LTS, so it does not meet the constitution's runtime standard. It is still installed on the development machine. Node 22 was rejected for the same reason. CommonJS was rejected because Fastify 5 and Vitest are ESM-first and NodeNext resolution catches import mistakes at compile time.

## R-2 HTTP contract shape (A-3)

- **Decision**:
  - `POST /tasks` with body `{"title": string}` returns `201 Created` and the bare task object `{id, title, createdAt, status}`.
  - `GET /tasks` returns `200 OK` and `{"tasks": Task[]}`. With no tasks, that is `{"tasks": []}`.
  - Every error response has the body `{"error": {"code": string, "message": string, "field"?: string}}`.
  - Status codes: `400` for invalid input (validation and malformed body), `409` for a duplicate title, `413` for an oversized body, `415` for an unsupported content type (R-4), `404` for unknown routes, `405` for an unsupported method on a known route, and `500` for a storage write failure or an unexpected error.
  - **Unknown routes vs. unsupported methods** (confirmed by the project owner as plan.md D-3):
    - A path that no route defines returns `404 NOT_FOUND`, whatever the method. Examples are `GET /unknown`, `DELETE /tasks/{id}` and `PUT /tasks/{id}`: no `/tasks/{id}` route exists in this feature.
    - A method that a known path does not support returns `405 METHOD_NOT_ALLOWED` with an `Allow` response header listing the methods that path supports. The only known path is `/tasks`, so every `405` carries `Allow: GET, POST`. Examples are `PUT /tasks`, `PATCH /tasks` and `DELETE /tasks`.
    - Both use the standard error envelope. Neither changes any task, so FR-020 and SC-008 hold.
    - `HEAD` and `OPTIONS` are not supported methods either (accepted by the owner as plan.md AD-1). `HEAD /tasks` and `OPTIONS /tasks` return `405` with `Allow: GET, POST`. A `HEAD` response has the status and headers but no body. Fastify must not expose either method automatically:
      - Fastify adds a `HEAD` route for every `GET` route by default. This is turned off (`exposeHeadRoutes: false`), so `HEAD /tasks` is not answered as a `GET`, and the `Allow` header lists exactly the two operations in the contract.
      - Fastify has no built-in `OPTIONS` handling, and no CORS plugin is registered.
      - `src/http/method-not-allowed.ts` registers one route on `/tasks` for every method Fastify can route (`fastify.supportedMethods`) except `GET` and `POST`, explicitly including `HEAD` and `OPTIONS`.
    - Precedence (accepted by the owner as plan.md AD-3): route match (`404`), then method (`405`), then the content-type and body checks of R-4 and R-3. A request to an unknown route or with an unsupported method gets `404` or `405` regardless of its content type or body. For example, `PUT /tasks` with a `text/plain` body returns `405`. The `405` is sent from the route's `onRequest` hook, which runs before Fastify parses the body.
  - The full definition is in [contracts/openapi.yaml](./contracts/openapi.yaml).
- **Rationale**: `409 Conflict` is the conventional client error for a uniqueness clash, and it lets clients tell a duplicate (FR-005) apart from a validation failure. Wrapping the list in an object guarantees a present, non-null collection (US3-1). It also leaves room for later pagination metadata without a breaking change. A stable machine-readable `code` plus a human-readable `message` that names the field and rule satisfies FR-011. Separating `404` from `405` follows HTTP semantics (RFC 9110 §15.5.5, §15.5.6): a client learns whether the resource exists or only the method is wrong, and the `Allow` header, which RFC 9110 requires on a `405`, tells it which methods it can use.
- **Alternatives considered**:
  - `404 NOT_FOUND` for both unknown routes and unsupported methods (the earlier planning choice) was rejected by the owner's confirmation of D-3. It is simpler, because Fastify's not-found handler covers both by default, but it hides from clients that `/tasks` exists.
  - RFC 9457 `application/problem+json` was rejected: it is heavier than this feature needs and could be adopted later.
  - Returning a bare array from `GET /tasks` was rejected because it cannot be extended.
  - Sending `400` for duplicates was rejected because clients could not tell a conflict from a validation failure.
  - A `Location` header on create was rejected because no `GET /tasks/{id}` exists in this feature.

## R-3 Request validation approach

- **Decision**: A hand-written pure function `parseCreateTaskRequest(body: unknown)` validates the body. It returns either a validated `{title}` or one typed validation error. Checks run in this fixed order, and the first failure is reported:
  1. The body is missing or is not a JSON object → `400 INVALID_BODY`, "request body must be a JSON object".
  2. The body has keys other than `title` → `400 UNSUPPORTED_FIELD`. The message lists every unsupported key, sorted, for example "unsupported field(s): id, priority; only title is allowed".
  3. `title` is absent → `400 TITLE_REQUIRED`, "title is required".
  4. `title` is not a string (number, array, object, boolean or `null`) → `400 TITLE_NOT_TEXT`, "title must be text".
  5. `title.trim()` is empty → `400 TITLE_REQUIRED`, "title is required".
  6. The trimmed title has more than 200 grapheme clusters → `400 TITLE_TOO_LONG`, "title must be 200 characters or fewer".

  Fastify route schemas are still declared for documentation and for **response** serialization. No Ajv body schema is attached, because Ajv's default messages and `maxLength` code-point counting would conflict with FR-011 and C-022.
- **Rationale**: Ajv counts `maxLength` in code points, not grapheme clusters, so it cannot enforce C-022. Its default messages, such as "body must have required property 'title'", do not match the wording the spec asks for. A pure function is simple to unit-test exhaustively. A fixed check order gives the same answer for the same input every time.
- **Alternatives considered**: Ajv with `ajv-errors` and a custom keyword was rejected: it is more configuration for the same result. Zod or TypeBox was rejected as an extra dependency for one field.

## R-4 Malformed body and content-type handling

- **Decision**: Fastify's built-in JSON content-type parser is kept. Fastify's built-in `text/plain` parser is removed (`removeContentTypeParser('text/plain')`), so `application/json` (with or without parameters such as `charset`) is the only accepted request content type. The owner accepted this as plan.md AD-2. Without this step, a `text/plain` body would be parsed as a string and rejected as `400 INVALID_BODY` instead of `415`.

  **Fastify options (A2, F1; spec C-032, C-033)**: `buildApp` sets these explicitly, even though they equal Fastify v5's defaults, so that a change to a default cannot silently change the contract. A unit test asserts each value.
  - `bodyLimit: 1_048_576`
  - `onProtoPoisoning: "error"`
  - `onConstructorPoisoning: "error"`

  **Classification (A3, F1, N1; spec FR-030)**: Verified against the Fastify v5.12.10 source (`lib/content-type-parser.js`, `lib/handle-request.js`, `lib/errors.js`). The custom error handler maps by Fastify error **code**, never by message text:

  | Request | What Fastify v5.12.10 does | TaskFlow response |
  |---|---|---|
  | No `Content-Type`, no `Transfer-Encoding`, `Content-Length` absent or `0` | Calls the handler with `body === undefined` | `400 INVALID_BODY` "request body must be a JSON object" (R-3 step 1) |
  | No `Content-Type`, but a non-zero `Content-Length` or a `Transfer-Encoding` | `contentTypeParser.run('')` finds no parser → `FST_ERR_CTP_INVALID_MEDIA_TYPE` | `415 UNSUPPORTED_MEDIA_TYPE` |
  | A content type other than `application/json`, including `text/plain` | `FST_ERR_CTP_INVALID_MEDIA_TYPE` | `415 UNSUPPORTED_MEDIA_TYPE` "content-type must be application/json" (D-1) |
  | `application/json` with a zero-length body | `FST_ERR_CTP_EMPTY_JSON_BODY` | `400 INVALID_BODY` "request body is malformed: must be valid JSON" |
  | `application/json` with invalid syntax (including whitespace only) **or** a prototype-pollution key | `catch { done(new FST_ERR_CTP_INVALID_JSON_BODY()) }`: the parser discards the original `SyntaxError` | `400 INVALID_BODY` "request body is malformed: must be valid JSON" |
  | Body length different from `Content-Length` | `FST_ERR_CTP_INVALID_CONTENT_LENGTH` | `400 INVALID_BODY` "request body is malformed: must be valid JSON" |
  | Body over 1,048,576 bytes | `FST_ERR_CTP_BODY_TOO_LARGE` | `413 BODY_TOO_LARGE` "request body is too large" |
  | Valid JSON that is not an object (`null`, `[]`, `"x"`, `1`) | Calls the handler | `400 INVALID_BODY` "request body must be a JSON object" (R-3 step 1) |

  **Prototype-pollution keys (F1)**: secure-json-parse is called with `protoAction: "error"` and `constructorAction: "error"`. It rejects:
  - an own `__proto__` key at any depth, including escaped spellings such as `"\u005f_proto__"`;
  - a `constructor` key whose value is an object with its own `prototype` key, at any depth.

  It does **not** reject `{"constructor": 1}` or `{"constructor": {}}`. Those reach R-3 and get `400 UNSUPPORTED_FIELD` (`field: "constructor"`). In Fastify v5 a rejected prototype key is indistinguishable from a syntax error, because both surface as `FST_ERR_CTP_INVALID_JSON_BODY`, and that matches the owner's F1 decision. A body such as `{"title":"x","__proto__":{}}` is therefore `INVALID_BODY`, never `UNSUPPORTED_FIELD`. As defence in depth, `parseCreateTaskRequest` reads only own keys (`Object.keys`, `Object.hasOwn`).

  **N1 correction**: the earlier text mapped `FST_ERR_CTP_INVALID_JSON` and a raw `SyntaxError`. That code does not exist in Fastify v5, and the raw error never reaches the error handler. With that mapping, malformed JSON would have fallen through to `500 INTERNAL_ERROR`.
- **Rationale**: This covers US2-5, US2-9, US2-10 and US2-11 with the spec's required messages. `415` and `413` are the accurate HTTP client errors for those cases and are still client errors, as the spec asks. Keeping Fastify's parser, with its options stated explicitly, keeps its prototype-poisoning protection (constitution security baseline). The contract tests run against real Fastify, so a future Fastify change that alters any row fails a test.
- **Alternatives considered**: Collapsing `415` into `400 INVALID_BODY` was rejected because it is less precise for clients, and the owner's confirmation of D-1 makes `415` final. A custom raw-body parser was rejected because it duplicates hardened framework code.

## R-5 Title normalization and grapheme counting

- **Decision**: Trimming uses `String.prototype.trim()`, which removes ECMAScript WhiteSpace and LineTerminator characters (C-007, FR-002). Length is measured by iterating a module-level `new Intl.Segmenter(undefined, {granularity: "grapheme"})` over the trimmed title and stopping as soon as the count passes 200. The same `countGraphemes` helper is used for request validation and for saved-file validation (FR-025.3).
- **Rationale**: The spec names `Intl.Segmenter` (C-022). Grapheme segmentation follows Unicode UAX #29 and does not depend on the locale in practice, so the default locale is fine. Stopping early bounds the cost for very long titles, which the 1 MiB body limit already caps.
- **Alternatives considered**: `[...str].length` was rejected because it counts code points, so "👍🏽" would count as 2 and US1-9 would fail. The `grapheme-splitter` package was rejected because it is redundant with the built-in segmenter.

## R-6 Identifier format

- **Decision**: Identifiers come from `crypto.randomUUID()`: version 4, lowercase, 36 characters. Before a new identifier is used, it is checked against the in-memory set of saved IDs and regenerated on collision. A collision is astronomically unlikely, but the check makes FR-006 hold by construction.
- **Rationale**: It is built in, cannot be guessed, needs no counter state, and suits the deferred OD-2 (no promise that identifiers are never reused). A sequential integer would need a persisted counter and would raise the reuse question again.
- **Alternatives considered**: UUIDv7 and ULID sort by time, but ordering is already handled (R-8) and both need a dependency or custom code. Auto-increment integers were rejected because they need extra persisted state.
- **Saved-file rule**: Startup validation (FR-025.2) requires only a non-empty string. It does **not** require UUID format, so the spec's saved-task rules stay exactly as written.
- **Injection (P1)**: `TaskService` receives `idGenerator: () => string`, defaulting to `crypto.randomUUID`, through its options object. Tests pass a scripted generator, for example `["dup", "dup", "fresh"]`, to exercise collision regeneration. Tests never mock `node:crypto` (Constitution Principle II: faults and edge cases come from injected adapters).

## R-7 Timestamp format

- **Decision (amended for A1, spec C-021)**:
  - **Generation**: `createdAt = clock().toISOString()`, taken inside the create critical section (R-9). `clock` is injected through the `TaskService` options and defaults to `() => new Date()`.
  - **Canonical check**: one pure function, `isCanonicalTimestamp(s)` in `src/domain/timestamp.ts`, decides whether a value is valid. It is used both for saved files and for newly generated values. It returns true only if all of these hold, in this order:
    1. `s` is a string matching `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$`. This rejects expanded years (`+010000-…`, `-000001-…`), dates without milliseconds, offsets and lowercase `z`.
    2. `Number.isNaN(Date.parse(s))` is false. This must come before step 3, because `new Date("2026-13-01T00:00:00.000Z").toISOString()` throws `RangeError` (N5).
    3. `new Date(s).toISOString() === s`. This rejects impossible dates. V8 parses `2026-02-30T00:00:00.000Z` as 2 March, so only the round trip catches it.
  - **Expanded-year generation**: if the generated value fails the canonical check, the create throws `TimestampOutOfRangeError` **before any write**. The response is `500 INTERNAL_ERROR`, logged at `error`. Memory and file are unchanged, and the service keeps running. This is not fail-stop, because nothing was written.
  - The scratch probe confirmed that `toISOString()` gives `+010000-01-01T00:00:00.000Z` for year 10000 and `-000001-01-01T00:00:00.000Z` for year −1.
  - Year `0000` is accepted, because it is four digits and round-trips.
- **Rationale**: C-021 fixes the producer. C-024 requires "consistent with C-021", and accepting only the exact `toISOString()` form makes stored values canonical. That also means they compare correctly as plain strings, which ordering relies on (R-8).
- **Alternatives considered**: Accepting any `Date.parse`-able string was rejected because it is too loose and engine-dependent. Accepting other ISO 8601 UTC forms, such as no milliseconds or `+00:00`, was rejected because it is not consistent with C-021 and would break string comparison.

## R-8 Deterministic newest-first ordering

- **Decision**: The file keeps tasks in **commit order**: each create appends to the array. `GET /tasks` sorts with primary key `createdAt` descending, compared as strings, and tie-break **array position descending** (the later-saved task first). The array order is persisted, so the order survives restarts and is the same on every request (FR-016, US3-9).
- **Rationale**: Creates are serialized (R-9) and the timestamp is taken inside the critical section, so commit order and `createdAt` agree except when the system clock steps backwards. The tie-break is fully deterministic and needs no extra stored field, which matters because FR-025.1 allows exactly four properties. Sorting by `createdAt` first also orders a hand-edited file sensibly.
- **Alternatives considered**: Pure array-reverse order was rejected because it ignores `createdAt` when a file is hand-edited or the clock moves. Tie-breaking on `id` was rejected because random UUIDs give an order unrelated to creation. A sequence-number field was rejected because FR-025.1 forbids a fifth property.

## R-9 Concurrency control (C-017, C-020, FR-022)

- **Decision**: One in-process async mutex, a small `SerialQueue` built on a promise chain, serializes the whole create critical section: duplicate check → generate ID and timestamp → atomically write the full new array to disk → on success, commit to the in-memory array. Reads (`GET /tasks`) do not take the lock. They read the in-memory array, which changes only by one synchronous assignment after a successful write, so a reader never sees a task that was not persisted.
- **Rationale**: Node runs JavaScript on one thread, but the `await` on file I/O lets other requests run in between. Serializing the critical section makes the duplicate check and the write a single atomic step, so of two same-title creates, at most one succeeds (US1-7). Each write includes every earlier commit, so no task is lost (US1-8). Only one instance is supported (C-020), so no file lock or distributed lock is needed. The queue is about 20 lines of code with no dependency.
- **Fail-stop interaction (spec C-027, FR-026; see R-18)**: `TaskService` has a `state` of `"running"` or `"failed"`.
  - Each job queued in `SerialQueue` checks `state` before touching storage. When `state` is `"failed"`, the job rejects with `ServiceUnavailableError` (`503`).
  - `state` becomes `"failed"` synchronously inside the critical section, before the job that hit the fatal error settles. No queued job can therefore start a write after a fatal outcome.
- **Alternatives considered**: The `async-mutex` package works but adds a dependency for trivial code. `proper-lockfile` (an OS file lock) would only be needed for several instances, which are out of scope. Optimistic re-read-and-retry is more complex and slower.

## R-10 Persistence, atomic writes and failure semantics

- **Decision (rewritten for D1; spec C-025, FR-018)**:
  - **Serialization**: `JSON.stringify(tasks, null, 2) + "\n"`, UTF-8 with no BOM.
  - **Shared steps**: Every save writes the full array to a new temp file `<file>.<pid>.<random>.tmp` in the target's directory. It then makes the temp file's contents durable, reproduces the target's permissions and ACLs on the temp file (R-19), replaces the target with the temp file atomically, and makes the replacement durable. The success response is sent **only after the final durability step resolves**.
  - **Platform protocols**: The protocols differ by platform: Linux in R-17, Windows in R-16. Both sit behind one TypeScript interface, `DurableFs` (`src/storage/durable-fs.ts`). `TaskFileStore` calls only that interface, so every failure can be injected in tests.
  - **Outcome classification** (R-18): every save ends in exactly one of three outcomes.
    - **Success**: the replacement is durable. Memory is committed and the response is 201.
    - **Clean failure** (`StorageWriteError`): the stored file is provably unchanged. The response is `500 STORAGE_WRITE_FAILED`, memory is unchanged, the temp file is removed on a best-effort basis, and the service keeps running.
    - **Fatal** (`FatalPersistenceError`): the replacement may have happened but is not confirmed durable, or the outcome cannot be classified. Fail-stop follows (R-18).
  - **No retries**: no durability step is ever retried after an error. On Linux, a failed `fsync()` can mark dirty pages clean, so "retrying fsync() can falsely report success" (PostgreSQL wiki, "Fsync Errors").
  - **Windows note (superseded)**: Node's `fs.rename` on Windows calls `MoveFileExW(…, MOVEFILE_REPLACE_EXISTING)` without `MOVEFILE_WRITE_THROUGH` (libuv `fs__rename`). It cannot provide the durable rename that C-025 requires, so Windows uses the native module (R-16). With `FILE_RENAME_POSIX_SEMANTICS`, the target can be replaced even while readers hold it open with `FILE_SHARE_DELETE`. A holder that denies delete sharing, such as some antivirus or editors, still causes a clean failure, never a false success.
- **Rationale**: Writing to a temp file and renaming it is the standard way to make a JSON-file update all-or-nothing. A crash or error part-way leaves the previous file intact, so the file can never be left partly written and later fail startup validation. Atomicity alone does not give durability. The `fsync(2)` man page says: "Calling fsync() does not necessarily ensure that the entry in the directory containing the file has also reached disk. For that an explicit fsync() on a file descriptor for the directory is also needed." The original design sent 201 after `rename` resolved, which left exactly that gap (finding D1).
- **Alternatives considered**: Writing directly to the target file was rejected because a crash could leave a truncated, invalid file. An append-only log (JSON Lines) was rejected because C-006 and the spec describe a JSON array file. SQLite or lowdb were rejected because the spec fixes a local JSON file and lowdb adds little.

## R-11 Startup loading and validation (C-018, C-019, C-024)

- **Decision**: `TaskFileStore.open({ path, fs })` runs before the server starts listening. It returns `{ store, tasks, created }` (U3, R-12).
  0. **Platform and filesystem check** (R-20, FR-028). On failure, throw `UnsupportedPlatformError`. Nothing is created or changed.
  1. Read the file with `fs.readFile`.
  2. **ENOENT** → crash-safe initialization (rewritten for D2; spec C-029, FR-023, US3-7, US3-11):
     1. Create missing parent directories, one level at a time. Make each new directory durable by fsyncing it and then its parent; on Windows, through the native `flushPath`.
     2. Write `[]\n` to a unique temp file in the data directory with exclusive create (`O_EXCL` / `CREATE_NEW`), make it durable, and close it.
     3. **Install the file without overwriting**:
        - Linux: `fs.link(tmp, target)`. `link(2)`: "If newpath exists, it will not be overwritten", and it fails with `EEXIST`. Then `fs.unlink(tmp)`. Node does not expose `renameat2(RENAME_NOREPLACE)`.
        - Windows: the native `durableInstallNew`, a handle-based rename without the replace flag. It returns `EEXIST` for `ERROR_ALREADY_EXISTS`.
     4. Make the directory entry durable by fsyncing or flushing the directory. Then continue at step 4 with the content `[]\n`.
     5. On `EEXIST` (the file appeared meanwhile): remove our temp file, then read and validate the existing file from step 1. **It is never overwritten.**
     6. Any other failure in this step: throw `StorageInitError`, and startup fails with exit 1.
     7. Crash windows: a crash before step 3 leaves no target, only an ignored stray temp file. A crash after step 3 leaves a complete `[]\n` target, possibly with a stray temp file. An empty or partial target can never exist. The old design (`wx` on the target, then write) could leave an empty target that would fail every later startup.
  3. Any other read error → throw `StorageUnreadableError`.
  4. Decode the content strictly as UTF-8 with `new TextDecoder("utf-8", {fatal: true, ignoreBOM: true})`. `ignoreBOM: true` is required: the default (`false`) silently removes a leading BOM. With it, a UTF-8 BOM (`EF BB BF`) stays in the decoded text as U+FEFF, which is not JSON whitespace, so `JSON.parse` rejects it. Then `JSON.parse` → on failure, throw `StorageInvalidError("invalid JSON syntax")`. **A UTF-8 BOM makes the saved JSON invalid** (confirmed by the project owner as plan.md D-2): startup fails, and the BOM is never stripped, the file is never repaired, and its contents are never modified.
  5. The root must be an array. Each entry must pass `validateSavedTask`: exactly the four own keys, a non-empty string `id`, a trimmed `title` of 1–200 graphemes, a canonical `createdAt` (R-7), and `status === "Pending"`. Then check that ids are unique and titles are unique (exact match).
  6. Report the **first** violation with its array index, for example "entry 3: status must be \"Pending\"". The checks within an entry run in this order: is an object, exact keys, `id`, `title`, `createdAt`, `status`. Duplicate checks run after every entry has been checked individually.
  7. **Startup flush** (N3; spec C-028, FR-027, US3-13): after validation succeeds and before `listen`, make the file and its directory entry durable.
     - Linux: `open(file, "r")` + `fsync`, then `open(dir, "r")` + `fsync`.
     - Windows: native `flushPath(file)` and `flushPath(dir)`.

     A failure throws `StorageFlushError`, and startup fails. Flushing does not change file contents, so C-019 still holds.
     - **Why**: suppose a previous process crashed after its rename but before its directory fsync. The new content is visible in the page cache but may not be durable. Without this flush, TaskFlow could serve a task it never acknowledged, and a later power loss would make that task disappear.
  8. **Metadata preflight** (N6; R-19, FR-029): check that the target's permissions, ownership and ACLs can be reproduced on a new file in the same directory. On failure, throw `MetadataPreservationError`, and startup fails.

  The entry point (`server.ts`) catches these errors, logs them at `fatal` level, and exits with code 1. The load path never writes the data file, so the file is left unchanged. Initialization (step 2) writes only when the file is absent.
- **Rationale**: This matches US3-8 and US3-10 exactly. The exclusive create closes the race where an existing file could be clobbered. Treating a BOM as invalid keeps the rule simple and literal: the content must be a valid JSON document. The error message tells an operator what to fix by hand.
- **Alternatives considered**:
  - Stripping a BOM before parsing was rejected: it is friendlier, but the spec defines invalidity as "not valid JSON syntax", and silently tolerating it would be a repair the load path must not make (C-019, FR-024). The project owner has confirmed this as final (D-2).
  - Collecting all violations was rejected because the first one is enough to fail startup, and it keeps the code simple.
  - Validating with a JSON Schema library was rejected because the grapheme rule and the uniqueness rules need custom code anyway.

## R-12 Application composition and testability

- **Decision**: `buildApp(options)` is an async factory with one options-object signature (T1), used identically in plan.md, tasks.md and every test:
  ```ts
  type BuildAppOptions = {
    logger?: FastifyServerOptions["logger"];
    onFatal?: (err: FatalPersistenceError) => void;    // R-18; default: no-op in tests, server.ts supplies the real one
    idGenerator?: () => string;                         // R-6 (P1)
    clock?: () => Date;                                 // R-7 (A1)
  } & (
    | { dataFile: string; durableFs?: DurableFs }       // opens TaskFileStore
    | { store: TaskStore; initialTasks: readonly Task[] } // pre-opened or fake store
  );
  function buildApp(options: BuildAppOptions): Promise<FastifyInstance>;
  ```
  The store's `open()` shape (U3) is:
  ```ts
  TaskFileStore.open(o: { path: string; fs: DurableFs }): Promise<{ store: TaskStore; tasks: readonly Task[]; created: boolean }>;
  interface TaskStore { write(tasks: readonly Task[]): Promise<void> } // throws StorageWriteError (clean) or FatalPersistenceError (fatal)
  ```
  `server.ts` exports `startServer(deps)`, which composes `loadConfig`, `buildApp`, `listen` and the real fail-stop handler (R-18). The e2e fail-stop fixture calls it with a fault-injecting `DurableFs`. Otherwise `buildApp` behaves as before: it returns a ready Fastify instance without listening. `server.ts` reads configuration, calls `buildApp`, then `listen`. Configuration comes from environment variables: `TASKFLOW_DATA_FILE` (default `./data/tasks.json`), `HOST` (default `127.0.0.1`) and `PORT` (default `3000`). Fastify's built-in pino logger is on by default and set to `silent` in tests.
- **Rationale**: Tests can use `app.inject()` (no sockets) against temporary data files. To simulate a write failure (SC-006) or a fatal durability failure (SC-011), a test injects a `DurableFs` whose chosen step rejects or returns a chosen outcome (R-18). Running the server as a real child process is reserved for the restart test (US3-5) and the startup-failure tests (US3-8, US3-10).
- **Alternatives considered**: A `dotenv` config file was rejected because three variables do not need a dependency. A DI container was rejected as overkill.

## R-13 Testing stack

- **Decision**: Vitest 5 runs the TypeScript tests directly. Tests are in the four layers that Constitution Principle II requires:
  - `tests/unit`: title rules, request parsing, saved-task validation, ordering comparator, SerialQueue.
  - `tests/integration`: `TaskFileStore` against real temp directories (missing, invalid and valid files, atomic write, write failure via an injected fs) and the service's concurrency behaviour.
  - `tests/contract`: HTTP via `app.inject()`, one test file per user story, asserting status codes and body shapes against [contracts/openapi.yaml](./contracts/openapi.yaml). Concurrency tests fire `Promise.all` batches through `inject`.
  - `tests/e2e`: the compiled server as a real child process (R-12). A restart test runs it twice against the same file (US3-5, US3-9). Startup-failure tests check exit code 1 and an unchanged file (US3-8, US3-10, US3-12). A fail-stop test checks exit code 1 within five seconds and a valid file afterward (US1-10).
  - **Fresh build (U1)**: `vitest.config.ts` defines four projects: `unit`, `integration`, `contract` and `e2e`. The `e2e` project's `globalSetup` (`tests/e2e/global-setup.ts`):
    - deletes `dist/`;
    - runs `tsc`;
    - on Windows, builds the native module;
    - fails the run if any step fails or if `dist/server.js` is older than any file under `src/`.

    e2e tests can therefore never run against a stale build. The setup runs no `npm install`.
  - **Deterministic races (U2)**: the "file appears during initialization" case uses a `DurableFs` wrapper. Its `installNew` hook first writes a competitor file through the real file system and then delegates, so `EEXIST` happens on every run. No test depends on timing.
  - **Platform-specific tests**: real-API tests for Linux run with `describe.runIf(process.platform === "linux")`; those for Windows and the native module run with `describe.runIf(process.platform === "win32")`. Each platform-specific suite must run in CI on its platform (R-13 CI below). A suite skipped on the wrong platform does not count as coverage.
  - **CI (spec C-026)**: `.github/workflows/ci.yml` runs a matrix of `ubuntu-latest` (ext4) and `windows-latest` (NTFS, x64) on Node 26. The steps are `npm ci`, typecheck, build (including the native module on Windows, with the runner's Visual Studio Build Tools) and all four test layers. A further Linux job runs the integration and e2e storage suites on loop-mounted XFS and btrfs filesystems. CI proves protocol behaviour and failure handling. It does **not** prove power-loss durability (R-21).
- **Rationale**: Vitest has first-class TypeScript and ESM support with no separate build step, and good watch mode and coverage (`@vitest/coverage-v8`). Fastify's `inject` is fast and deterministic.
- **Alternatives considered**: `node:test` with tsx is workable but has weaker mocking and reporting. Jest was rejected because its ESM and TypeScript setup is more fragile.

## R-14 Dev tooling

- **Decision**: `tsx` runs the server in development (`npm run dev`, watch mode). `tsc` builds to `dist/` (`npm run build`). `npm start` runs `node dist/server.js`. `npm test` runs `vitest run`. `npm run typecheck` runs `tsc --noEmit`. No linter or formatter is added in this feature.
- **Native build (D-6)**: `npm run build:native` compiles `native/windows-durable/` with `node-gyp`, which npm bundles. It runs only on Windows and needs Visual Studio 2022 Build Tools (C toolchain) and Python. The module is plain C against Node-API (`node_api.h`) with no `node-addon-api` or other dependency (constitution native code exception). It is built in CI and loaded from the build output; no prebuilt binary is committed. `npm run build` runs `tsc`, plus `build:native` on Windows.
- **Rationale**: This is the smallest toolchain that covers dev, build, test and type safety. ESLint and Prettier can be added in their own change without affecting behaviour.
- **Alternatives considered**: `ts-node` was rejected because it is slower and its ESM support is weaker. Bundlers such as esbuild and tsup are not needed for a server.

## R-15 Performance and scale expectations

- **Decision**: The target is a single instance holding up to about 10,000 tasks. Non-binding goals: `GET /tasks` p95 under 50 ms and `POST /tasks` p95 under 100 ms at 1,000 saved tasks on a developer machine. Each create rewrites the whole file (O(n)), and creates are serialized.
- **Rationale**: The spec states no performance requirement, and a local JSON file is inherently small-scale. These numbers set expectations and mark where a storage change would be warranted.
- **Alternatives considered**: Incremental or append-only writes were rejected as premature, and they conflict with the JSON array file format.

## R-16 Windows durable replacement: native Node-API module (D1; spec C-025, C-026, C-031; plan D-6)

- **Why built-ins are insufficient** (constitution native code exception):
  - Node's `fs.rename` calls `MoveFileExW(…, MOVEFILE_REPLACE_EXISTING)` with no write-through flag (libuv `fs__rename`).
  - Node cannot rename a file through an open handle, and cannot open a file with `FILE_FLAG_WRITE_THROUGH` and then rename it on that handle.
  - Node cannot read or apply a Windows security descriptor (R-19).

  Plain Node can flush a directory on Windows (`fs.open(dir, "r+")` then `fsync` succeeded in the probe, while `"r"` gave `EPERM`). That is not enough for C-025.
- **What Microsoft documents** (quoted, Microsoft Learn, read 2026-12-21):
  - `CreateFileW`, `FILE_FLAG_WRITE_THROUGH`: "A write-through request via FILE_FLAG_WRITE_THROUGH also causes NTFS to flush any metadata changes, such as a time stamp update or a rename operation, that result from processing the request." The same page warns: "Not all hard disk hardware supports this write-through capability."
  - File Caching: "File system metadata is always cached. Therefore, to store any metadata changes to disk, the file must either be flushed or be opened with FILE_FLAG_WRITE_THROUGH." It also says unflushed cached data is lost on "a sudden system failure (such as a loss of power to the computer)".
  - `NtFlushBuffersFileEx` with flags 0: "File data and metadata in the file cache will be written, and the underlying storage is synchronized to flush its cache" (NTFS, ReFS, FAT, exFAT). Only `FLUSH_FLAGS_FILE_DATA_SYNC_ONLY` is excluded for directory handles.
  - `FlushFileBuffers`: "writes all the buffered information for a specified file to the device". The handle needs `GENERIC_WRITE`. A volume handle flushes all open files but needs administrative privileges. **There is no statement about directory handles.** The page does not say that `FlushFileBuffers` is implemented with `NtFlushBuffersFileEx` flags 0.
  - `MoveFileExW`, `MOVEFILE_WRITE_THROUGH`: "does not return until the file is actually moved on the disk". The guarantee sentence, however, is scoped to "a move performed as a copy and delete operation". The page says nothing about same-volume atomicity.
  - `FILE_RENAME_INFORMATION` (ntifs): `FILE_RENAME_REPLACE_IF_EXISTS` (0x1); `FILE_RENAME_POSIX_SEMANTICS` (0x2): "allow replacing a file even if there are existing handles to it". The only version marker is the `_WIN32_WINNT_WIN10_RS1` header guard. There is no durability statement.
- **Conclusion**: No Microsoft document guarantees, in terms equivalent to POSIX "fsync the directory", that a same-volume rename is durable when the call returns. The protocol below combines every documented mechanism. The remaining gap is recorded as assumption **WA-1 to WA-4**. Physical power-loss testing is the acceptance evidence (R-21, SC-012). Local API success is not evidence.
- **Decision (protocol, native function `durableReplace`)**:
  1. `CreateFileW(tmp, GENERIC_WRITE | DELETE | WRITE_DAC | WRITE_OWNER, 0, &sa, CREATE_NEW, FILE_ATTRIBUTE_NORMAL | FILE_FLAG_WRITE_THROUGH)`. `sa` carries the target's DACL (R-19), so the temp file is never more permissive than the target, even briefly.
  2. `WriteFile` in a loop until every byte is written.
  3. `FlushFileBuffers(hTmp)`. **This makes the file contents durable**, given WA-2 and WA-3.
  4. Apply and verify the target's security descriptor and attributes on `hTmp` (R-19). A mismatch is a clean failure.
  5. Record the identity of `hTmp`: `GetFileInformationByHandleEx(FileIdInfo)`, which gives the volume serial number and the 128-bit file ID.
  6. `SetFileInformationByHandle(hTmp, FileRenameInfoEx, { Flags: FILE_RENAME_REPLACE_IF_EXISTS | FILE_RENAME_POSIX_SEMANTICS, RootDirectory: NULL, FileName: <full target path> })`. The rename is issued **on the write-through handle**, which is what makes the `CreateFileW` metadata sentence apply (WA-1).
  7. `FlushFileBuffers(hTmp)`. The handle now names the target.
  8. `CreateFileW(dir, GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, NULL, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS)`, then `FlushFileBuffers(hDir)`. This is defensive, because no Win32 document covers it (WA-4).
  9. Close the handles and return `{ outcome: "durable" }`.

  **The replacement metadata becomes durable through steps 6–8.**

  **Error outcomes** (classified in C, reported to TypeScript as `{ outcome, stage, win32Error }`):
  - Steps 1–5 fail → delete the temp file through the handle → `"clean"`.
  - Step 6 fails → identity check (R-18) → `"clean"`, `"replaced"` (continue at step 7) or `"unknown"`.
  - Step 7 or 8 fails → `"fatal"`.

  **D2 variant `durableInstallNew`**: the same steps, with `Flags: 0` in step 6 (no replace) and no step 4. It returns `"exists"` for `ERROR_ALREADY_EXISTS`. Fallback if CI shows `FileRenameInfoEx` without the replace flag is unsuitable: `MoveFileExW(tmp, target, MOVEFILE_WRITE_THROUGH)` on the closed temp file. The probe confirmed this fails with error 183 and leaves the target unchanged.
- **Other exported functions** (small surface; TypeScript wrapper `src/storage/durable-fs-windows.ts` is the only caller):
  - `flushPath(path, isDirectory)`: steps 7 and 8 for a single path. Used by the startup flush and by directory creation.
  - `fileIdentity(path)`.
  - `securityPreflight(target, dir)`: R-19.
  - `volumeInfo(path)`: filesystem name and drive type (R-20).
  - `platformInfo()`: build number and product type (R-20).
- **Alternatives considered**:
  - `ReplaceFileW` was rejected. It has documented partial-failure states; for example, `ERROR_UNABLE_TO_MOVE_REPLACEMENT_2` leaves the replaced file "with a different name". `REPLACEFILE_WRITE_THROUGH` is documented as "not supported". It makes no atomicity statement.
  - TxF was rejected: deprecated, and Microsoft "strongly recommends" alternatives.
  - Volume flush was rejected: it needs administrative privileges (the probe got error 5 as a non-administrator) and flushes the whole volume.
  - `FILE_FLAG_NO_BUFFERING` was rejected: it imposes sector-alignment rules, and step 3 already covers its purpose.
  - Plain Node was rejected: see "Why built-ins are insufficient" above.
  - `MoveFileExW(REPLACE_EXISTING | WRITE_THROUGH)` is kept as a documented fallback for the replace step only if CI shows that `FileRenameInfoEx` is unavailable on a supported build. Its write-through guarantee is scoped to copy-and-delete moves.
- **Probe results** (Windows 11 build 26300, NTFS, non-administrator; availability only, **not durability evidence**):

  | Operation | Result |
  |---|---|
  | `FlushFileBuffers` on the temp file | OK |
  | `FileRenameInfoEx` with REPLACE and POSIX while a reader holds the target | OK |
  | Flush after rename on the same handle | OK |
  | Directory flush with `GENERIC_WRITE` and backup semantics | OK |
  | Directory flush with read-only access | Error 5 |
  | `MoveFileExW` with `WRITE_THROUGH` onto an existing target | Error 183 |
  | Volume flush | Error 5 |
- **Windows durability assumptions (open; verified only by R-21)**:
  - **WA-1**: A rename issued through `SetFileInformationByHandle` on a handle opened with `FILE_FLAG_WRITE_THROUGH` counts as "a rename operation … that result[s] from processing the request" in the `CreateFileW` sentence, so NTFS flushes its metadata before the call returns.
  - **WA-2**: `FlushFileBuffers` on an NTFS file has the semantics documented for `NtFlushBuffersFileEx` with flags 0: data and metadata are written and the storage device is told to flush its cache.
  - **WA-3**: The storage device honours cache-flush commands, and the Windows "write-cache buffer flushing" policy is enabled for the device. This is an operational requirement in quickstart.md. It cannot be checked by documentation.
  - **WA-4**: `FlushFileBuffers` on a directory handle (undocumented in Win32) either flushes the directory's metadata or is harmless. The protocol does not depend on it alone.
  - **WA-5**: `FILE_RENAME_POSIX_SEMANTICS` and `FileRenameInfoEx` are supported on NTFS on every supported build (Windows 10 22H2, Windows Server 2019 and later). CI on `windows-latest` checks only the runner's build. The minimum builds must be checked by the power-loss rig or a dedicated runner (R-21).

## R-17 Linux durable replacement and filesystems (D1; spec C-025, C-026)

- **Decision (protocol, `src/storage/durable-fs-posix.ts`, Node built-ins only)**:
  1. `fs.open(tmp, "wx", 0o600)`, which is `O_CREAT|O_EXCL`, in the target directory.
  2. Apply the target's owner, group and mode (R-19), then verify with `fstat`. A mismatch is a clean failure.
  3. `filehandle.writeFile(bytes)`.
  4. `filehandle.sync()`, which is `fsync`. **This makes the contents durable.**
  5. Record `{dev, ino}`. Close the file.
  6. `fs.rename(tmp, target)`. `rename(2)`: "If newpath already exists, it will be atomically replaced, so that there is no point at which another process attempting to access newpath will find it missing."
  7. `fs.open(dir, "r")`, then `sync()`, then close. **This makes the directory entry durable** (`fsync(2)`, quoted in R-10).

  **Outcomes**:
  - Steps 1–5 fail → unlink the temp file → clean.
  - Step 6 fails → identity check (R-18).
  - Step 7 fails → fatal, never retried.
- **Supported filesystems** (spec C-026; checked at startup, R-20):
  - Local ext4, in any `data=` mode. `writeback` is safe because the file is fsynced before the rename.
  - Local XFS.
  - Local btrfs.
  - For all three, write barriers must be enabled: a mount option `nobarrier` or `barrier=0` fails startup.
  - **Not supported**: NFS, CIFS/SMB, FUSE, tmpfs/ramfs, overlayfs (a container writable layer; mount a volume instead), and ext2/ext3.
- **Linux assumption**:
  - **LA-1**: The storage device honours FLUSH/FUA. Consumer drives without power-loss protection may not, which is why physical verification is a release gate (R-21).

## R-18 Outcome classification and fail-stop (D1; spec C-027, FR-013, FR-026, SC-011)

- **File-identity rule** (owner decision):
  - **Identities**: `TaskFileStore` remembers the identity of the current stored file, as returned by `open()` and by every successful write. On Linux the identity is `{dev, ino}`; on Windows it is `{volumeSerial, fileId128}`.
  - **Trigger**: when the replace step (R-16 step 6, R-17 step 6) returns an error, the store reads the identities of the target path and the temp path:

  | Target identity | Temp path | Classification |
  |---|---|---|
  | Equals the remembered old identity | Exists, with the temp file's identity | **Clean**: the file was not replaced. Remove the temp file, `500 STORAGE_WRITE_FAILED`, keep serving |
  | Equals the temp file's identity | (any) | **Replaced**: continue with the directory fsync or flush. Success only if that step succeeds |
  | Anything else, or the identity read itself fails | (any) | **Fatal**: `STORAGE_OUTCOME_UNKNOWN` |

- **Fatal triggers**: a failed post-replace flush or fsync (R-16 steps 7–8, R-17 step 7), or an unclassifiable replace (the table above).
- **Fail-stop sequence** (spec FR-026):
  1. Inside the critical section the store throws `FatalPersistenceError`. `TaskService` sets `state = "failed"` **synchronously, before the queued job settles**. Memory is **not** committed. `onFatal(err)` is called exactly once.
  2. **Triggering request**: `500 STORAGE_OUTCOME_UNKNOWN`, message "the task may or may not have been saved; the service is stopping", header `Connection: close`.
  3. **Queued creates**: each `SerialQueue` job checks `state` before touching storage. If `state` is `"failed"`, it rejects with `ServiceUnavailableError`, giving `503 SERVICE_UNAVAILABLE` "the service is stopping" with `Connection: close`. No storage access occurs, so "not created" is true for these requests.
  4. **New requests**: the first-registered `onRequest` hook, which runs before the 404 and 405 handling, answers `503 SERVICE_UNAVAILABLE` for any method and path. `HEAD` gets no body.
  5. **GET requests already past the hook** may finish. They read only committed memory, which excludes the uncertain task.
  6. **`server.ts` `onFatal`**:
     - Log at `fatal` with the stage, path and OS error.
     - Start a 5,000 ms deadline timer that calls `process.exit(1)`. The timer is not `unref`'d.
     - Wait for the triggering response to finish.
     - `await app.close()`. This stops listening and drains in-flight requests; idle keep-alive sockets are closed.
     - `process.exit(1)`.
     - An error during close also ends with `process.exit(1)`. The process never exits with any other code after a fatal error.
  7. **No in-process recovery**. A supervisor (systemd, Windows service manager) may restart the process. Startup validation then sees either the old or the new array, both complete and valid.
- **Rationale**:
  - The uncertain task cannot be reported as success, because its durability is not confirmed (C-025).
  - It cannot be reported as a clean failure either, because it may already be in the file and FR-013 promises absence.
  - Continuing to serve would mean writing further versions on top of an unconfirmed state, and retrying a failed fsync is unsafe on Linux.
- **Alternatives considered**:
  - Retrying the flush was rejected: it can falsely succeed (PostgreSQL wiki, "Fsync Errors").
  - Restoring a backup copy was rejected: it adds a second file and its own durability problem.
  - Dropping the connection without a response was rejected by the owner, who chose `STORAGE_OUTCOME_UNKNOWN`.

## R-19 Permission and ACL preservation (N6; spec C-030, FR-029)

- **Problem**: Replacement by rename installs a **new** file. Without explicit work, the replaced file's mode, owner, group and ACLs are lost. On Windows, a new file gets the **parent directory's inheritable ACEs**, which is not the same as a custom ACL on the existing file. Inheritance is therefore never relied on.
- **Windows (native, R-16 steps 1 and 4)**:
  1. Read the target's security descriptor with `GetSecurityInfo(hTarget, SE_FILE_OBJECT, OWNER | GROUP | DACL | LABEL_SECURITY_INFORMATION)`. The target is opened with `READ_CONTROL`.
  2. Create the temp file with that DACL in `SECURITY_ATTRIBUTES`.
  3. Apply owner, group, DACL and the mandatory label with `SetSecurityInfo`. Use `PROTECTED_DACL_SECURITY_INFORMATION` when the target's control flags include `SE_DACL_PROTECTED`; otherwise use `UNPROTECTED_DACL_SECURITY_INFORMATION`.
  4. Copy the attributes `HIDDEN`, `SYSTEM`, `ARCHIVE` and `NOT_CONTENT_INDEXED` (`SetFileInformationByHandle`, `FileBasicInfo`).
  5. **Verify**: read the temp file's descriptor back. Owner, group, DACL control flags, the DACL's ACE list in order, and the label must equal the target's. If they do not, the outcome is clean failure (`500 STORAGE_WRITE_FAILED`, file not replaced).

  The verification compares the resulting DACL, including inherited ACEs. If inheritance would change the result, verification fails rather than silently changing the ACL.

  Setting an owner other than the caller requires `SeRestorePrivilege`. Setting a label requires `WRITE_OWNER` and a label no higher than the caller's integrity level.

  **SACL entries (audit)** require `SeSecurityPrivilege` to read or write, so the service cannot see them. Their handling is proposed in spec **OD-11** and awaits the owner.
- **Linux (`durable-fs-posix.ts`, R-17 step 2)**:
  1. `fstat` the target for `uid`, `gid` and `mode`.
  2. Create the temp file with mode `0o600`.
  3. `filehandle.chown(uid, gid)`, then `filehandle.chmod(mode & 0o7777)`. `chmod` comes after `chown`, because `chown` clears the set-user-ID and set-group-ID bits.
  4. Verify with `fstat`. A mismatch or an `EPERM` is a clean failure.

  A non-root process can keep `uid` only if it already owns the file, and can set `gid` only to a group it belongs to.
- **Linux POSIX ACLs and other extended attributes**: these are **not reachable from Node built-ins**. Node has no xattr API; ACLs are stored in `system.posix_acl_access`, and SELinux labels in `security.selinux`. The approved native code exception covers Windows only, so this part of C-030 cannot yet be met on Linux. It is **plan.md PQ-1**: an owner decision is required, and the tasks that depend on it are blocked. The recommended option is to build the same C module on Linux, with `flistxattr`, `fgetxattr` and `fsetxattr`, to copy every xattr and verify it. That needs a constitution exception update and Linux CI for the module.
- **Startup preflight** (spec FR-029): before listening, create a probe temp file in the data directory, apply the target's metadata as above, verify it, and delete the probe. The probe never touches the data file. If the metadata cannot be reproduced, throw `MetadataPreservationError` and fail startup. On a fresh install, the file created by initialization (R-11 step 2) is the reference.
- **Linked files**: a storage file that is a symbolic link, a junction or other reparse point, or has a link count above 1, cannot keep its metadata or links through a rename. The proposed behaviour is spec **OD-10**: fail startup. It awaits the owner.

## R-20 Platform and filesystem checks at startup (spec C-026, FR-028, US3-12)

- **Linux**: the checks below all use Node built-ins and no shell commands.
  - `process.platform === "linux"`.
  - `process.arch === "x64"`.
  - glibc version from `process.report.getReport().header.glibcVersionRuntime` is ≥ 2.28. If it is absent, the runtime is musl, which is unsupported.
  - Kernel from `os.release()` is ≥ 4.18.
  - Filesystem type comes from `/proc/self/mountinfo`. Take the mount entry with the longest mount point that prefixes `realpath(dataDir)`. Its type must be `ext4`, `xfs` or `btrfs`. Its super options must not include `nobarrier` or `barrier=0`. `statfs` alone cannot tell ext4 from ext2 or ext3, because all three report magic `0xEF53`.
- **Windows**:
  - `process.platform === "win32"` and `process.arch === "x64"`.
  - The native `platformInfo()` returns the build and product type. A workstation build must be ≥ 19045; a server build must be ≥ 17763.
  - The native `volumeInfo(dataDir)` must report the filesystem name `NTFS` and drive type `DRIVE_FIXED`. UNC and network paths are rejected.
- **Any other platform, macOS included**: startup fails with `UnsupportedPlatformError`. There is no weaker fallback.
- **Testing**: the probes are injected (`PlatformProbe`), so unit tests cover every accept and reject branch on any OS. The real probes run in CI on Linux and Windows.

## R-21 Physical power-loss verification (release gate; spec C-031, SC-012)

- **Why separate**:
  - CI and local tests can prove call order, outcome classification and fail-stop.
  - They cannot prove that bytes reach stable media across a power cut, which is the evidence WA-1 to WA-5 and LA-1 need.
- **Plan document**: `specs/001-task-create-list/power-loss-verification.md`, written in implementation task T080. The minimum content is:
  - **Hardware matrix**: per OS, at least one SSD with power-loss protection and one consumer SSD.
    - Linux: ext4, XFS and btrfs.
    - Windows: NTFS on Windows 11, plus Windows 10 22H2 or Windows Server 2019 as the minimum supported build.
  - **Power cut**: mains power is removed by a relay or a smart PDU. OS shutdown, VM reset and kill signals do not count.
  - **Load**: a client on a separate machine sends sequential and concurrent creates with unique titles and records every 201 off-box.
  - **Cycles**: at least 100 cycles per configuration, cut at random times. This includes cycles during first start with a missing file (D2).
  - **Pass criteria (SC-012)**:
    - every startup succeeds;
    - every acknowledged task is present, unchanged;
    - at most the single unacknowledged in-flight create appears in addition, and only complete;
    - the file is never empty or partial.
  - **Negative control**: a build with the post-rename directory fsync or flush removed must show loss on the same rig. This shows the rig can detect it.
  - **Linux pre-check**: block-level crash-consistency replay with `dm-log-writes` before the physical runs.
  - **Report**: results per configuration, with the explicit statement that a pass is evidence for the tested hardware only.
- **Gate**: no release on a platform before its configuration passes. CI passing is necessary but not sufficient.
