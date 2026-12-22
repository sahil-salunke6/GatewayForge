# Data Model: Create and List Tasks

**Feature**: `001-task-create-list` | **Date**: 2026-12-21 | **Plan**: [plan.md](./plan.md) | **Research**: [research.md](./research.md)

## Entity: Task

A single item of work. It is stored in the JSON file and returned by the API in the same shape.

| Field | Type | Source | Rules | Spec refs |
|---|---|---|---|---|
| `id` | string | System: injected `idGenerator`, default `crypto.randomUUID()` (P1) | Non-empty; unique among saved tasks; a UUID v4 when created by TaskFlow (saved files only need a non-empty string) | FR-006, FR-025.2, FR-025.6, C-011, R-6 |
| `title` | string | Consumer, trimmed | Trimmed with `String.prototype.trim()`; 1–200 grapheme clusters (`Intl.Segmenter`); unique among saved tasks by exact, case-sensitive comparison | FR-002–FR-005, FR-025.3, FR-025.7, C-015, C-022 |
| `createdAt` | string | System: injected `clock().toISOString()`, default `new Date()` | Canonical four-digit-year form `YYYY-MM-DDTHH:mm:ss.sssZ`: it matches the pattern, is not NaN, and survives a `Date` round trip unchanged (`isCanonicalTimestamp`). Expanded years (`±YYYYYY-…`) are rejected, both when generated and when saved (A1) | FR-007, FR-025.4, C-021, R-7 |
| `status` | `"Pending"` | System | Always exactly `"Pending"` in this feature | FR-008, FR-025.5, C-010 |

**TypeScript shape** (shown for reference; it is not implementation code):

```ts
type TaskStatus = "Pending";
interface Task { readonly id: string; readonly title: string; readonly createdAt: string; readonly status: TaskStatus; }
```

Consumers can never set `id`, `createdAt` or `status`. A create request that includes any of them is rejected (FR-009, FR-021, C-016).

## Entity: Task collection

| Aspect | Definition |
|---|---|
| Physical form | One UTF-8 JSON file (default `./data/tasks.json`, overridden by `TASKFLOW_DATA_FILE`). Its root is an array of Task objects, written with 2-space indentation and a trailing newline. |
| Array order | **Commit order**: oldest first, and each successful create appends. The order is persisted and used as the ordering tie-break (R-8). |
| In-memory form | One `Task[]` loaded at startup and replaced only after a successful atomic write. There is also a `Set<string>` of ids and a `Set<string>` of titles for O(1) duplicate checks. |
| Ownership | One shared collection, with no per-consumer separation (C-023, FR-014). |
| Empty state | `[]`: created during startup if the file is missing (C-018, FR-023), through crash-safe, durable installation that never overwrites (C-029, research.md R-11). |
| Durability | Every save is durable before it is acknowledged (C-025). The loaded file is flushed before the service listens (C-028). |
| Identity | `TaskFileStore` remembers the stored file's identity: `{dev, ino}` on Linux, `{volumeSerial, fileId}` on Windows. It is used to classify a failed replace (research.md R-18). |

### Collection invariants (checked at startup; FR-025, C-024)

1. The file decodes as strict UTF-8 and parses as JSON. A leading BOM counts as invalid.
2. The root value is an array.
3. Every entry is a plain object (not `null`, an array or a primitive) with **exactly** the own keys `id`, `title`, `createdAt` and `status`. An own `"__proto__"` key, which `JSON.parse` creates as an own property, counts as an extra key.
4. `id` is a non-empty string.
5. `title` is a string, `title === title.trim()`, and it has 1–200 grapheme clusters.
6. `createdAt` satisfies `isCanonicalTimestamp` (R-7): a four-digit year, not NaN (checked before the round trip, so an invalid date never throws `RangeError`), and round-trip equal.
7. `status === "Pending"`.
8. No two entries share an `id`.
9. No two entries share a `title` (exact, case-sensitive).

If any invariant fails, startup fails with a message naming the first failing entry's index and the rule it broke. Rules 3 to 7 are checked per entry in that order. Rules 8 and 9 are checked after all entries. The file is never written by the load path (C-019, FR-024).

## Value object: CreateTaskRequest (input)

| Field | Required | Rules |
|---|---|---|
| `title` | yes | Must be a JSON string. After trimming, it must be non-empty and have no more than 200 graphemes. |
| *(any other key)* | n/a | Forbidden. The request is rejected with `UNSUPPORTED_FIELD` (FR-021, C-016). |

The checks run in this fixed order, and the first failure is reported (R-3):

| # | Condition | HTTP | `error.code` | `error.field` | `error.message` |
|---|---|---|---|---|---|
| 0 | Service has failed stop (FR-026); applies to every route and method | 503 | `SERVICE_UNAVAILABLE` | - | `the service is stopping` |
| 0 | Content type is not JSON, or a body is sent with no content type (non-zero `Content-Length` or a `Transfer-Encoding`) | 415 | `UNSUPPORTED_MEDIA_TYPE` | - | `content-type must be application/json` |
| 0 | Body is over 1,048,576 bytes (`bodyLimit`, C-033) | 413 | `BODY_TOO_LARGE` | - | `request body is too large` |
| 0 | JSON body is empty, has invalid syntax (including whitespace only), does not match `Content-Length`, or contains a prototype-pollution key: `__proto__`, or `constructor` with its own `prototype`, at any depth or escaping (F1). Fastify v5 codes: `FST_ERR_CTP_EMPTY_JSON_BODY`, `FST_ERR_CTP_INVALID_JSON_BODY`, `FST_ERR_CTP_INVALID_CONTENT_LENGTH` | 400 | `INVALID_BODY` | - | `request body is malformed: must be valid JSON` |
| 1 | No body (no content type, no `Transfer-Encoding`, `Content-Length` absent or `0`), or valid JSON that is not an object (`null`, array, string, number, boolean) | 400 | `INVALID_BODY` | - | `request body must be a JSON object` |
| 2 | Body has keys other than `title` | 400 | `UNSUPPORTED_FIELD` | first sorted offending key | `unsupported field(s): <k1>, <k2>; only title is allowed` |
| 3 | `title` key is absent | 400 | `TITLE_REQUIRED` | `title` | `title is required` |
| 4 | `title` is not a string (number, boolean, array, object or `null`) | 400 | `TITLE_NOT_TEXT` | `title` | `title must be text` |
| 5 | `title.trim()` is empty | 400 | `TITLE_REQUIRED` | `title` | `title is required` |
| 6 | Trimmed title is longer than 200 graphemes | 400 | `TITLE_TOO_LONG` | `title` | `title must be 200 characters or fewer` |
| 7 | Trimmed title equals a saved title (checked inside the lock) | 409 | `TITLE_ALREADY_EXISTS` | `title` | `a task with title "<title>" already exists` |
| 7a | The generated `createdAt` is not canonical: the clock is outside years 0000–9999, so `toISOString()` gives an expanded year (A1) | 500 | `INTERNAL_ERROR` | - | `an internal error occurred` |
| 8 | The save fails and the stored file is provably unchanged (clean failure, research.md R-18), including a failure to reproduce permissions or ACLs (C-030) | 500 | `STORAGE_WRITE_FAILED` | - | `the task could not be saved; please retry` |
| 9 | The save outcome or its durability cannot be determined (fatal; FR-026). Fail-stop follows | 500 | `STORAGE_OUTCOME_UNKNOWN` | - | `the task may or may not have been saved; the service is stopping` |
| 10 | A create was queued behind a fatal save (FR-026) | 503 | `SERVICE_UNAVAILABLE` | - | `the service is stopping` |

Ordering of checks:
- The fail-stop `503` (row 0, first line) is sent from the first `onRequest` hook, so it takes precedence over everything, including `404` and `405`.
- Otherwise the request must match the route (`404` otherwise) and use `POST` (`405` otherwise, plan.md AD-3).
- The remaining row-0 lines are handled by Fastify's parser together with the error handler, before the route handler runs, in the order shown: `415`, `413`, `400`. The error handler maps by Fastify error **code** (research.md R-4).
- Rows 1–6 are handled by the pure `parseCreateTaskRequest`, which reads own keys only. `{"constructor": 1}` is not a prototype-pollution key, so it reaches row 2 (`UNSUPPORTED_FIELD`).
- Rows 7–10 are handled inside the `TaskService` critical section.

Responses for rows 9 and 10, and for the row-0 `503`, carry `Connection: close`.

## State transitions

```text
                 POST /tasks (valid, unique, write OK)
   (none) ─────────────────────────────────────────────▶ Pending
```

`Pending` is the only state in this feature. No transitions out of it exist: update, complete and delete are out of scope (FR-020).

## Create critical section (sequence)

```text
request ─▶ parse/validate (no lock) ─▶ SerialQueue.run(async () => {
              if state === "failed"          → throw ServiceUnavailable   (503)   // FR-026, no storage access
              if titles.has(title)           → throw TitleAlreadyExists   (409)
              id  = idGenerator() (regen while ids.has(id))                      // R-6, P1
              createdAt = clock().toISOString()
              if !isCanonicalTimestamp(createdAt) → throw TimestampOutOfRange (500 INTERNAL_ERROR), nothing written  // A1
              next = [...tasks, task]
              try { await store.write(next) }   // durable protocol, research.md R-16/R-17
              catch StorageWriteError     → (500 STORAGE_WRITE_FAILED), memory untouched, keep serving
              catch FatalPersistenceError → state = "failed" (synchronously); onFatal(err);
                                            (500 STORAGE_OUTCOME_UNKNOWN), memory untouched
              tasks = next; ids.add(id); titles.add(title)   // synchronous commit, only after durable success
              return task
           }) ─▶ 201 task
```

`store.write` resolves only after the replacement is durable (C-025). It reports exactly one of three outcomes: durable success; `StorageWriteError`, where the file is provably unchanged; or `FatalPersistenceError`, where the outcome or durability is unknown (research.md R-18).

## Service state (fail-stop, FR-026)

```text
   running ──(FatalPersistenceError in critical section)──▶ failed ──(≤ 5 s)──▶ process exit 1
```

- **`running`**: normal behaviour.
- **`failed`** is terminal:
  - New requests get `503 SERVICE_UNAVAILABLE`.
  - Queued creates get `503` without touching storage.
  - List requests already past the `onRequest` hook finish from committed memory, which excludes the uncertain task.
  - `server.ts` closes the listener and calls `process.exit(1)` within five seconds. A 5,000 ms deadline timer guarantees the exit.

## Stored-file metadata (C-030, FR-029)

The stored file's permissions are part of its persisted state.

- **What is preserved on every replacement:**
  - **Linux:** owner `uid`, group `gid` and mode bits (`mode & 0o7777`). POSIX ACLs and other extended attributes are covered by plan.md **PQ-1**, which awaits the owner.
  - **Windows:** owner, group, DACL including its protected or auto-inherit flags, the mandatory integrity label, and the attributes `HIDDEN`, `SYSTEM`, `ARCHIVE` and `NOT_CONTENT_INDEXED`. SACL audit entries are covered by spec OD-11 (proposed).
- **Verification:** the metadata is verified on the temp file before replacement, and a mismatch is a clean failure.
- **Startup:** a preflight check verifies the metadata can be reproduced before the service listens (research.md R-19).

## Ordering (list)

`sorted = tasks.map((t, i) => [t, i]).sort((a, b) => cmp(b.createdAt, a.createdAt) || b.index - a.index)`

The comparator sorts by `createdAt` descending (string comparison, valid because the form is canonical), with ties broken by persisted array position descending. The result is deterministic and the same across restarts (FR-016, C-013, US3-9).
