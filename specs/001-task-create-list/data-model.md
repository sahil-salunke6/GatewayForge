# Data Model: Create and List Tasks

**Feature**: `001-task-create-list` | **Date**: 2026-12-21, revised 2026-12-22 | Decisions: [research.md](./research.md)

## Entity: Task

| Field | Type | Set by | Rule |
|---|---|---|---|
| `id` | string | system | `crypto.randomUUID()` (FR-006) |
| `title` | string | client | Trimmed; `.length` 1 to 200; unique, case-sensitive (FR-002, FR-004, FR-005) |
| `createdAt` | string | system | `new Date().toISOString()`, e.g. `2026-12-21T10:15:30.123Z` (FR-007) |
| `status` | `"Pending"` | system | Always `"Pending"` in this feature (FR-008) |

A task has exactly these four properties, in memory, in the file and in responses. Tasks are never
changed or deleted in this feature (FR-020), so there are no state transitions.

```ts
type Task = { id: string; title: string; createdAt: string; status: "Pending" };
```

## Create request (input)

The body of `POST /tasks` must be a JSON object whose only property is `title`. Validation order
and error codes are in [research.md R-4](./research.md#r-4-request-validation); the first failing
check decides the response. Client-supplied `id`, `createdAt` or `status` are unsupported fields and
are rejected (FR-009, FR-021).

| # | Check | Failure → `400` `code` | Example message |
|---|---|---|---|
| 1 | Body is a JSON object | `INVALID_BODY` | `request body must be a JSON object` |
| 2 | No property other than `title` | `UNSUPPORTED_FIELD` | `unsupported field(s): priority; only "title" is allowed` |
| 3 | `title` property present (`Object.hasOwn`; `"title": null` counts as present and fails check 4) | `TITLE_REQUIRED` | `title is required` |
| 4 | `title` is a string | `TITLE_NOT_TEXT` | `title must be text` |
| 5 | Trimmed `title` not empty | `TITLE_REQUIRED` | `title is required` |
| 6 | Trimmed `title.length` ≤ 200 | `TITLE_TOO_LONG` | `title must be 200 characters or fewer` |
| 7 | No saved task has the trimmed title | `409 TITLE_ALREADY_EXISTS` | `a task with title "Buy groceries" already exists` |

Checks 1 to 6 are the pure `validateCreateTaskBody` in `src/task.ts`. Check 7 runs in the store's
synchronous `create(title)` step (research R-8), not in the pure validator.

## Task collection and stored file

- One collection, shared by every client (FR-014, C-023).
- Held in memory as an array in creation order. `GET /tasks` returns it reversed: newest first
  (FR-016).
- Saved as a UTF-8 JSON array of tasks in creation order at `./data/tasks.json`, or at the path in
  `TASKFLOW_DATA_FILE` when that is set and non-empty (FR-032):

  ```json
  [
    { "id": "6f1c…", "title": "Buy groceries", "createdAt": "2026-12-21T10:15:30.123Z", "status": "Pending" }
  ]
  ```

- On every successful create the whole array is written; memory changes only after the write
  succeeds (FR-018, constitution III).

### Startup rules (FR-023 to FR-025)

| File state | Result |
|---|---|
| Missing | Parent folder created if needed; file created containing `[]`; startup continues |
| Unreadable, not valid JSON, or root not an array | Startup fails; file untouched |
| Array with any entry breaking FR-025 rules 1–7 | Startup fails; file untouched |
| Valid array | Loaded in file order; startup continues |

FR-025 rules, checked for every entry: exactly the four properties; `id` non-empty string; `title`
a string equal to its trimmed self with `.length` 1 to 200; `createdAt` matching
`YYYY-MM-DDTHH:mm:ss.sssZ` and parseable by `Date.parse`; `status` exactly `"Pending"`; no duplicate
`id`; no duplicate `title`.
