# Quickstart & Validation Guide: Create and List Tasks

**Feature**: `001-task-create-list` | Contracts: [openapi.yaml](./contracts/openapi.yaml), [storage-file.md](./contracts/storage-file.md) | Model: [data-model.md](./data-model.md)

This guide shows how to prove the feature works end to end. It is not an implementation guide.

## Prerequisites

- Node.js 26, the Active LTS line (`node --version` shows `v26.x`; `package.json` sets `engines.node: ">=26"`, R-1). Official builds include full ICU, which `Intl.Segmenter` needs. If the machine has an older Node.js, the owner must upgrade it first. This guide does not install anything.
- npm 10 or later.
- `curl` (Git Bash on Windows, or any POSIX shell). PowerShell users can use `Invoke-RestMethod` instead.
- **A supported platform** (spec C-026; contracts/storage-file.md):
  - **Linux x64**: glibc ≥ 2.28, kernel ≥ 4.18, data directory on local ext4, XFS or btrfs.
  - **Windows x64**: Windows 10 22H2, Windows 11 or Windows Server 2019 and later, data directory on a local NTFS volume.

  macOS is not supported, and TaskFlow refuses to start there or on any other unsupported platform or filesystem.
- **Windows only**: Visual Studio 2022 Build Tools with the "Desktop development with C++" workload, and Python 3. `node-gyp`, bundled with npm, needs both to build the native durability module (`native/windows-durable/`, research.md R-14 and R-16). The device's Windows "write-cache buffer flushing" must stay **enabled** (assumption WA-3).

## Setup

```bash
npm install
npm run typecheck
npm run build       # tsc → dist/, plus the native module on Windows
npm test            # unit + integration + contract + e2e suites (Vitest, R-13)
npm run test:e2e    # e2e only
```

The e2e project's global setup deletes `dist/` and rebuilds it before any e2e test runs, and fails if the build is stale or fails (U1). Linux-only and Windows-only suites run only on their own OS. Both platforms are covered in CI (`.github/workflows/ci.yml`).

## Run

```bash
# Dev (watch):           npm run dev
# Built:                 npm start
# Custom file and port:  TASKFLOW_DATA_FILE=./tmp/tasks.json PORT=3001 npm start
```

The server listens on `http://127.0.0.1:3000` by default. The examples below use `BASE=http://127.0.0.1:3000`.

## Validation scenarios

Start each block from a fresh data file unless it says otherwise: stop the server, delete `./data/tasks.json`, and start it again.

### 1. Empty list on first start (US3-1, US3-7, SC-007)

1. Delete `./data/tasks.json` and start the server.
2. Check that the file now exists and contains `[]`.
3. Run `curl -s $BASE/tasks`.

**Expected**: `200` and `{"tasks":[]}`.

### 2. Create, trim, list newest first (US1-1, US1-2, US3-2–US3-4, SC-001, SC-009)

```bash
curl -s -X POST $BASE/tasks -H 'content-type: application/json' -d '{"title":"A"}'
curl -s -X POST $BASE/tasks -H 'content-type: application/json' -d '{"title":"B"}'
curl -s -X POST $BASE/tasks -H 'content-type: application/json' -d '{"title":"  C  "}'
curl -s $BASE/tasks
```

**Expected**:
- Each POST returns `201` with `{id, title, createdAt, status:"Pending"}`. `createdAt` matches `YYYY-MM-DDTHH:mm:ss.sssZ`.
- The third task's title is `"C"`.
- The list returns C, B, A in that order.

### 3. Validation feedback (US2-1–US2-11, US1-5, SC-002, SC-003)

Send each request with `POST /tasks`. For every row, confirm that the response matches and that `GET /tasks` is unchanged afterward.

| Body / request | Expected status | `error.code` |
|---|---|---|
| `{}` | 400 | `TITLE_REQUIRED` |
| `{"title":""}` and `{"title":"   "}` | 400 | `TITLE_REQUIRED` |
| `{"title":123}`, `{"title":null}`, `{"title":["x"]}` | 400 | `TITLE_NOT_TEXT` |
| title of 200 × `a` (with surrounding spaces) | 201 | - |
| title of 201 × `a` | 400 | `TITLE_TOO_LONG` |
| title of 200 × `👍🏽` | 201 | - |
| title of 201 × `é` (written as `e` + U+0301) | 400 | `TITLE_TOO_LONG` |
| `{"title":"x","priority":1}` | 400 | `UNSUPPORTED_FIELD` (message names `priority`) |
| `{"title":"x","id":"1"}` / `status` / `createdAt` | 400 | `UNSUPPORTED_FIELD` |
| `{bad json` | 400 | `INVALID_BODY` |
| `[]` or `"x"` | 400 | `INVALID_BODY` |
| no body, no content-type | 400 | `INVALID_BODY` ("request body must be a JSON object") |
| `-H 'content-type: application/json'` with an empty body | 400 | `INVALID_BODY` ("…malformed…") |
| `{"title":"x","__proto__":{}}`, `{"a":{"__proto__":{}}}`, `{"constructor":{"prototype":{}}}` | 400 | `INVALID_BODY` ("…malformed…"; F1, US2-9) |
| `{"title":"x","constructor":1}` | 400 | `UNSUPPORTED_FIELD` (message names `constructor`) |
| a body with no `content-type` header (raw HTTP with `Content-Length: 2` and body `{}`) | 415 | `UNSUPPORTED_MEDIA_TYPE` (US2-11) |
| a JSON body of exactly 1,048,576 bytes, made of a title of padding characters | 400 | `TITLE_TOO_LONG`, **not** 413 (US2-10) |
| a JSON body of 1,048,577 bytes | 413 | `BODY_TOO_LARGE` (US2-10) |
| `-H 'content-type: text/plain' -d 'x'` | 415 | `UNSUPPORTED_MEDIA_TYPE` |
| `-H 'content-type: application/x-www-form-urlencoded' -d 'title=x'` | 415 | `UNSUPPORTED_MEDIA_TYPE` |

Any request content type other than `application/json` returns `415` (R-4, confirmed decision D-1). For `text/plain`, this depends on Fastify's built-in `text/plain` parser being removed (accepted detail AD-2). Otherwise the body would be parsed and rejected as `400`. For example:

```bash
curl -s -i -X POST $BASE/tasks -H 'content-type: text/plain' -d 'x'
```

**Expected**: `HTTP/1.1 415` and `{"error":{"code":"UNSUPPORTED_MEDIA_TYPE","message":"content-type must be application/json"}}`.

### 4. Duplicate titles (US1-3, SC-010)

1. Create `"Buy groceries"`.
2. POST `"Buy groceries"` again, then POST `"  Buy groceries  "`. **Expected**: both return `409 TITLE_ALREADY_EXISTS`, and the list is unchanged.
3. POST `"buy groceries"`. **Expected**: `201`, because the comparison is case-sensitive.

### 5. Concurrency (US1-7, US1-8)

This is covered by the automated contract tests (`npm test`). They fire 20 concurrent same-title creates and expect exactly 1 × `201` and 19 × `409`. They also fire 50 concurrent distinct-title creates and expect all `201`, 50 distinct ids, and 50 tasks in the list.

To check by hand:

```bash
for i in $(seq 1 20); do curl -s -o /dev/null -w '%{http_code}\n' -X POST $BASE/tasks \
  -H 'content-type: application/json' -d '{"title":"Write report"}' & done; wait
```

**Expected**: exactly one `201` and the rest `409`.

### 6. Persistence across restart (US3-5, US3-9, SC-005)

The automated end-to-end tests (`tests/e2e/`) cover this. To check by hand:

1. Create several tasks and save the output of `GET /tasks`.
2. Restart the server.
3. Run `GET /tasks` again.

**Expected**: the output is byte-for-byte identical to the saved output: same ids, titles, timestamps, status and order.

### 7. Startup failure leaves the file unchanged (US3-8, US3-10, US3-12)

The automated end-to-end tests (`tests/e2e/`) cover this. To check by hand, do the following for each content below:
1. Write it to the data file and record its hash with `sha256sum data/tasks.json`.
2. Start the server.

**Expected**: the process exits with a non-zero code, the log names the problem, and the hash is unchanged.

- `{not json`
- `{"tasks":[]}` (root is not an array)
- `[{"id":"1","title":"x","createdAt":"2026-12-21T10:15:30.123Z","status":"Done"}]`
- `[{"id":"1","title":" x","createdAt":"2026-12-21T10:15:30.123Z","status":"Pending"}]`
- `[{"id":"1","title":"x","createdAt":"2026-12-21","status":"Pending"}]`
- `[{"id":"1","title":"x","createdAt":"2026-12-21T10:15:30.123Z","status":"Pending","extra":1}]`
- two entries with the same `id`, or with the same `title`
- `[]` preceded by a UTF-8 BOM (bytes `EF BB BF`), written with `printf '\xEF\xBB\xBF[]\n' > data/tasks.json`
- `[null]`, `[1]`, `[[]]` (entry is not an object)
- `[{"id":"1","title":"x","createdAt":"+010000-01-01T00:00:00.000Z","status":"Pending"}]` (expanded year, A1)
- `[{"id":"1","title":"x","createdAt":"2026-13-01T00:00:00.000Z","status":"Pending"}]` (invalid date; must fail validation, not crash)

The expected exit code for every startup failure is **1**.

A BOM makes the file invalid JSON (R-11, confirmed decision D-2). Startup fails with `invalid JSON syntax`. The BOM is not stripped, and the file is not repaired or modified: its hash and its first three bytes (`head -c 3 data/tasks.json | od -An -tx1` shows `ef bb bf`) are the same after the failed start.

### 8. Write failure and fail-stop (US1-6, US1-10, SC-006, SC-011)

Covered by the automated tests, which inject a failing `DurableFs` (research.md R-18). They are not run by hand.

**Expected, clean failure** (the stored file is provably unchanged): `500 STORAGE_WRITE_FAILED`. The task is absent from the next `GET /tasks`, and the service keeps running.

**Expected, fatal** (the post-replace flush fails, or the replace outcome cannot be classified):
- The triggering request gets `500 STORAGE_OUTCOME_UNKNOWN`.
- Queued and new requests get `503 SERVICE_UNAVAILABLE` with `Connection: close`.
- The process exits with code **1** within five seconds.
- On restart, the file is valid and contains every confirmed task, with or without the uncertain one.

### 9. No update or delete operations: unknown routes and unsupported methods (FR-020, SC-008)

This follows R-2 and confirmed decision D-3. Save the output of `GET /tasks` first.

**Unknown routes → 404**

```bash
curl -s -i -X DELETE $BASE/tasks/anything
curl -s -i -X PUT    $BASE/tasks/anything -H 'content-type: application/json' -d '{"title":"x"}'
curl -s -i -X PATCH  $BASE/tasks/anything
curl -s -i           $BASE/unknown
```

**Expected**: each returns `404` with `{"error":{"code":"NOT_FOUND",...}}`. `/tasks/{id}` is not a route in this feature.

**Unsupported methods on `/tasks` → 405 with `Allow`**

```bash
curl -s -i -X PUT     $BASE/tasks -H 'content-type: application/json' -d '{"title":"x"}'
curl -s -i -X PATCH   $BASE/tasks
curl -s -i -X DELETE  $BASE/tasks
curl -s -i -X OPTIONS $BASE/tasks
curl -s -I            $BASE/tasks          # HEAD
curl -s -i -X PUT     $BASE/tasks -H 'content-type: text/plain' -d 'x'
```

**Expected**: each returns `405` with the header `Allow: GET, POST`. Every response except `HEAD` also has the body `{"error":{"code":"METHOD_NOT_ALLOWED",...}}`, because a `HEAD` response carries no body (accepted detail AD-1). The last request returns `405`, not `415`, because route and method are checked before content type and body (accepted detail AD-3).

Afterward, `GET /tasks` is identical to the saved output: no task changed.

### 10. Platform, initialization, permissions and durability (US1-11, US3-11 to US3-13)

These checks are automated (integration, e2e and CI). By hand you can confirm:
- **Unsupported filesystem**: point `TASKFLOW_DATA_FILE` at a tmpfs path on Linux (for example under `/dev/shm`), or at a FAT/exFAT USB drive on Windows. Startup fails with exit code 1 and a message naming the filesystem, and no file is created (US3-12).
- **Permissions preserved (Linux)**: `chmod 640 data/tasks.json`, create a task, and run `stat -c %a data/tasks.json`. It still shows `640`.
- **Permissions preserved (Windows)**: add an explicit ACE with `icacls data\tasks.json /grant "<user>:(R)"`, create a task, and run `icacls data\tasks.json`. It shows the same ACL as before (US1-11).
- **Crash-safe initialization** and the **startup flush** cannot be shown by hand. They are covered by deterministic tests (U2) and by physical power-loss verification.

### 11. Physical power-loss verification (release gate, SC-012)

This is not part of this guide or CI. Before release on each platform, the procedure in `power-loss-verification.md`, written by implementation task T080 (research.md R-21), must pass on that platform's hardware matrix, including its negative control. Passing the API probes or CI is **not** evidence of power-loss durability.
