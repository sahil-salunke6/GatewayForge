# Quickstart: Create and List Tasks

How to check the feature once it is implemented. HTTP details are in
[contracts/openapi.yaml](./contracts/openapi.yaml); rules are in [data-model.md](./data-model.md).

## Prerequisites

- Node.js 24 (`node --version` shows `v24.x`) and npm.
- Run from the repository root.

## 1. Install, type-check and test

```sh
npm install
npm run typecheck   # tsc --noEmit, strict mode; must pass
npm test            # vitest run: unit + integration; must pass
```

Expected: no type errors; every test passes. Test names cite the FR or scenario they cover, for
example `FR-005 US1-3 SC-010 rejects 'Buy groceries' and '  Buy groceries  ' with 409 TITLE_ALREADY_EXISTS and leaves the file unchanged; 'buy groceries' is accepted`.

## 2. Run the service

```sh
npm run build
npm start           # listens on http://127.0.0.1:3000, data in data/tasks.json
```

On first start `data/tasks.json` is created containing `[]` (FR-023).

To use a different file, set `TASKFLOW_DATA_FILE` before starting (FR-032):

```sh
TASKFLOW_DATA_FILE=./tmp/my-tasks.json npm start           # bash
$env:TASKFLOW_DATA_FILE = "./tmp/my-tasks.json"; npm start  # PowerShell
```

The folder is created if missing, and the file is created containing `[]`. The `tmp/` folder is
listed in `.gitignore`.

In bash the variable applies only to that one `npm start`. In PowerShell, `$env:TASKFLOW_DATA_FILE`
stays set for the rest of the terminal session, so every later `npm start` in that window also uses
`./tmp/my-tasks.json`. When you have finished with the other file, and before starting the service
on the default `data/tasks.json` again, clear it:

```powershell
Remove-Item Env:TASKFLOW_DATA_FILE
```

## 3. Manual checks (curl)

Run these in order against a new, empty data file, in bash (on Windows, Git Bash works). Each
command prints the response body, then the HTTP status on its own line (`-w '\nHTTP %{http_code}\n'`).

```sh
# 1
curl -s -w '\nHTTP %{http_code}\n' localhost:3000/tasks
# 2
curl -s -w '\nHTTP %{http_code}\n' -X POST localhost:3000/tasks -H "content-type: application/json" -d '{"title":"  Buy groceries  "}'
# 3 (same as 2)
curl -s -w '\nHTTP %{http_code}\n' -X POST localhost:3000/tasks -H "content-type: application/json" -d '{"title":"  Buy groceries  "}'
# 4
curl -s -w '\nHTTP %{http_code}\n' -X POST localhost:3000/tasks -H "content-type: application/json" -d '{"title":"Call the bank"}'
curl -s -w '\nHTTP %{http_code}\n' localhost:3000/tasks
# 5
curl -s -w '\nHTTP %{http_code}\n' -X POST localhost:3000/tasks -H "content-type: application/json" -d '{"title":"x","priority":1}'
# 6
curl -s -w '\nHTTP %{http_code}\n' -X POST localhost:3000/tasks -H "content-type: application/json" -d '{"title":"   "}'
# 7
curl -s -w '\nHTTP %{http_code}\n' -X POST localhost:3000/tasks -H "content-type: application/json" -d '{"title":42}'
# 8
curl -s -w '\nHTTP %{http_code}\n' -X POST localhost:3000/tasks -H "content-type: application/json" -d '{bad'
# 9
curl -s -w '\nHTTP %{http_code}\n' -X DELETE localhost:3000/tasks
```

| # | Request | Expected |
|---|---|---|
| 1 | `GET /tasks` | `HTTP 200`, body `{"tasks":[]}` |
| 2 | `POST /tasks` with title `"  Buy groceries  "` | `HTTP 201`, task with title `Buy groceries`, status `Pending` |
| 3 | The same request again | `HTTP 409`, code `TITLE_ALREADY_EXISTS` |
| 4 | `POST /tasks` with title `"Call the bank"`, then `GET /tasks` | `HTTP 201`, then `HTTP 200` with `Call the bank` listed first |
| 5 | `POST /tasks` with an extra `priority` field | `HTTP 400`, code `UNSUPPORTED_FIELD` |
| 6 | `POST /tasks` with a whitespace-only title | `HTTP 400`, code `TITLE_REQUIRED` |
| 7 | `POST /tasks` with a number as the title | `HTTP 400`, code `TITLE_NOT_TEXT` |
| 8 | `POST /tasks` with malformed JSON `{bad` | `HTTP 400`, code `INVALID_BODY` |
| 9 | `DELETE /tasks` | `HTTP 404`, Fastify's default body `{"message":"Route DELETE:/tasks not found","error":"Not Found","statusCode":404}` |

### Windows PowerShell 5.1

Use `Invoke-RestMethod` and build the JSON body with `ConvertTo-Json`. Do not use `curl.exe` with
escaped inner quotes: Windows PowerShell 5.1 breaks the body when the title contains spaces, and
the request fails with `400 INVALID_BODY`.

```powershell
# Request 2: create a task (prints the created task)
$body = @{ title = "  Buy groceries  " } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://localhost:3000/tasks -ContentType "application/json" -Body $body

# Request 1 or 4: list tasks
(Invoke-RestMethod -Uri http://localhost:3000/tasks).tasks
```

`Invoke-RestMethod` shows only the body. To see the status code, use `Invoke-WebRequest`. Windows
PowerShell 5.1 throws on a 4xx or 5xx response instead of returning it, so read the status and body
from the error:

```powershell
$body = @{ title = "  Buy groceries  " } | ConvertTo-Json
try {
  $response = Invoke-WebRequest -UseBasicParsing -Method Post -Uri http://localhost:3000/tasks -ContentType "application/json" -Body $body
  "HTTP $($response.StatusCode) $($response.Content)"
} catch {
  "HTTP $([int]$_.Exception.Response.StatusCode) $($_.ErrorDetails.Message)"
}
```

The first run prints `HTTP 201` and the task; a second run prints `HTTP 409` and the
`TITLE_ALREADY_EXISTS` error.

## 4. Restart and startup failure

1. Stop the service (Ctrl+C) and start it again: `GET /tasks` returns the same tasks, newest first
   (FR-019).
2. Stop it, change `data/tasks.json` to `{}` and start: startup fails with exit code 1 and the file
   still contains `{}` (FR-024). Restore the file afterwards.
