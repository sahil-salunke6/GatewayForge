# Implementation Plan: Cordial Email Integration

**Branch**: `002-cordial-email-integration` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md) (approved 2026-12-24)

**Status**: PQ-1 to PQ-3 approved by the project owner on 2026-12-24, and the owner's later clarifications and `/speckit-analyze` corrections are included. No application code is written until the owner has reviewed tasks.md and approved implementation.

## Summary

Add `POST /api/v1/email/send`. It validates the confirmed payload strictly, makes one authenticated call to Cordial, and relays the answer. The feature lives in `src/email/` and uses built-in Node.js and Fastify features only, with no new dependency. Existing TaskFlow code gets a few small wiring changes. Decisions and rejected alternatives are in [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript (strict, ES modules) on Node.js 24

**Primary Dependencies**: Fastify 5 and the existing `@fastify/swagger` and `@fastify/swagger-ui`. No additions.

**Storage**: None for this feature. Task storage is unchanged.

**Testing**: Vitest: unit tests, plus integration tests through `inject()` with a local HTTP stub

**Target Platform**: One local instance on `127.0.0.1:3000`

**Project Type**: Web service

**Performance Goals**: None specified

**Constraints**: 10-second limit for Cordial's complete response; exactly one call per valid request

**Scale/Scope**: One endpoint; proof of concept

## Constitution Check

*GATE: checked before Phase 0 and again after Phase 1, against v2.0.0.*

| Principle | Result | Notes |
|-----------|--------|-------|
| I. Specification before code | Pass | Spec approved. Implementation waits for the owner's go-ahead after the tasks review. |
| II. Test-first, two layers | Pass | Unit and integration only. Tests for new behaviour are seen to fail first. Tests that guard behaviour which already exists pass when written, and tasks.md marks each one. Every test names its requirement ID. |
| III. Honest persistence | Not affected | This feature stores nothing. |
| IV. Clear API behaviour | Pass | Unknown fields are rejected. Gateway errors use the existing shape; relayed Cordial errors keep their own (CC-3, confirmed). |
| V. Simplicity | **Approved exception** | Four layers and supporting files, for this feature only. See Complexity Tracking. No new dependency. |
| Merge gate: all tests pass | **Fails today** | 2 TaskFlow tests already fail on this branch, before any Feature 002 work. PQ-1 (approved) fixes the cause and is done first. |

## Project Structure

### Documentation (this feature)

```text
specs/002-cordial-email-integration/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── tasks.md
├── contracts/openapi.yaml
└── checklists/requirements.md
```

### Source Code

```text
src/
├── app.ts                      # changed
├── errors.ts                   # changed
├── server.ts                   # changed
├── task.ts, task-store.ts      # unchanged
└── email/                      # new
    ├── email.router.ts         # registers the route with its schema
    ├── email.controller.ts     # HTTP request in, HTTP response out
    ├── email.service.ts        # config check, call, response mapping, redaction, log entry
    ├── cordial.repository.ts   # the one fetch call to Cordial
    ├── email.schema.ts         # JSON Schema, validation messages, Swagger entry
    ├── email.constants.ts      # route, HTTP statuses, error codes, time limit
    └── cordial.config.ts       # reads CORDIAL_URL and CORDIAL_API_KEY
.env.example                    # new, placeholders only
tests/
├── unit/email.test.ts          # new
└── integration/
    ├── cordial-stub.ts         # new, local HTTP stub
    ├── send-email.test.ts      # new, forwarding, validation, Swagger
    └── email-failures.test.ts  # new, failures, configuration, logs
```

**Structure Decision**: Seven files in one folder, matching the responsibilities the owner approved. They are plain functions that import each other directly: no classes, interfaces or injection.

## Request Flow

1. **Router**: Fastify validates the body against the schema. An invalid request gets a 400 and goes no further.
2. **Controller**: passes the body and the request's logger to the service, then sends back the status, content type and body it returns.
3. **Service**: reads the configuration, calls the repository, maps the result and writes one log entry.
4. **Repository**: builds the Basic header and makes one `fetch` call.

## Changes to Existing Files

| File | Change | Effect on TaskFlow |
|------|--------|--------------------|
| `src/app.ts` | Register the email router | None |
| | Turn off type conversion and field removal in Fastify's schema validation | None: the task routes have no Fastify schema and validate in `task.ts` |
| | Add the email entry to the Swagger document as it loads | Task documentation unchanged |
| | Make logs safe: request and response serializers, a log hook for exceptions, and a small `LogController` subclass | Logs keep the request ID, method, path, response status and duration. They no longer contain the caller's IP and port, the host, query strings, or exception messages and stack traces. Responses are unchanged |
| | Add an optional `logStream` build option so tests can read the logs | None |
| | Fix the Swagger file lookup (PQ-1) | Repairs 2 failing tests |
| `src/errors.ts` | Add the four new codes to the known error codes, from which the `ErrorCode` type is now derived. Add the fixed lists of exception types and codes that may be logged, and the two functions that apply them: `isErrorCode` and `safeError` (SEC-007, research R-6) | Existing codes and responses unchanged. Log lines and startup errors show only an exception's known type and code |
| `src/server.ts` | Load `.env` if present; update the comment that says no `.env` is read; print a controlled startup error | None unless `.env` sets `TASKFLOW_DATA_FILE` |
| `package.json` | Test script only (PQ-2) | None |

Existing test files, feature 001's OpenAPI file, `.gitignore` and the constitution are not changed. `.gitignore` already ignores `.env` and allows `.env.example`.

## Design by Topic

### Configuration (SEC-001, SEC-002, SEC-005, SEC-008, FR-013)

- `server.ts` loads `.env` with Node's built-in `process.loadEnvFile()` and continues if the file does not exist. Tests use `buildApp()`, or run `server.ts` from a temporary folder, so they never read a developer's real `.env`.
- `cordial.config.ts` reads both variables when an email request arrives, so nothing about Cordial is needed at startup.
- The URL must be HTTPS. HTTP is accepted only when the parsed host is exactly `localhost` or `127.0.0.1`, so `http://localhost.example.com` is rejected.
- A value that is missing or blank, or a URL that is malformed, breaks the HTTPS rule or contains credentials, returns 500 `CORDIAL_CONFIG_MISSING`. The message names the variables, never their values.
- The Basic header is built in memory for each call and never stored.

### Validation and forwarding (FR-002 to FR-004)

- The schema marks every field required and forbids others at every level. `identifyBy` must be exactly `["email"]`.
- By default, Fastify would change the payload (CC-2). Turning off type conversion and field removal fixes this, and was confirmed by experiment.
- Fastify's default message for an unknown field does not name the field. A small formatter gives messages such as `to.contact.phone is not allowed` and `to.extVars.fn must be text`. Submitted values are never repeated.
- All validation errors use the existing code `INVALID_BODY`.
- **Malformed JSON takes a different path**, because parsing happens before validation and the formatter never runs. Fastify's JSON parser fails with its own 400 error, and the existing error handler in `app.ts` turns any Fastify 4xx error into the application's shape. The result is 400 `INVALID_BODY` with the message "Body is not valid JSON but content-type is set to 'application/json'", which repeats none of the body. An empty body takes the same path. `/tasks` already works this way, so no new code is needed.
- **413 and 415** take the same path: a body over 1 MiB and an unsupported content type keep Fastify's status, with code `INVALID_BODY`. This is also existing behaviour.
- In all of these paths the controller never runs, so Cordial cannot be called. Integration tests confirm this.
- The validated body is sent on with `JSON.stringify`, with nothing in between that edits it.

### Response and error mapping (FR-005 to FR-008, FR-012)

| Outcome | Status | Code or body |
|---------|--------|--------------|
| Any Cordial response except 401 and 407 | Cordial's | Cordial's content type and body |
| Cordial 401 | 502 | `CORDIAL_AUTH_FAILED` |
| Cordial 407, which `fetch` discards (approved exception, research R-3) | 502 | `CORDIAL_UNREACHABLE` |
| Any other connection failure: refused, DNS, TLS, dropped mid-response, or invalid compressed data | 502 | `CORDIAL_UNREACHABLE` |
| No complete response in 10 seconds, or a Node connection timeout | 504 | `CORDIAL_TIMEOUT` |
| Missing configuration | 500 | `CORDIAL_CONFIG_MISSING` |

- Bodies are relayed as bytes, so empty and non-JSON responses work. Redirects are not followed.
- The time limit covers connecting and reading the whole body. Node's own connection timeout is also about 10 seconds, so either can fire first. One small function decides: `TimeoutError`, `UND_ERR_CONNECT_TIMEOUT` and `ETIMEDOUT` are timeouts (504); every other `fetch` failure is a connection failure (502).
- **Redaction works on bytes.** The body is never decoded to text. Each occurrence of the encoded credential or the API key is replaced with `[REDACTED]`, and every other byte is kept, including bytes that are not valid text. A body with no match is relayed as the same buffer. The content type gets the same treatment, with `REDACTED` as the replacement because brackets are not valid there (research R-7).
- **Headers stay consistent.** Only Cordial's content type is copied. `Content-Length`, `Content-Encoding`, `ETag` and checksums are not, because they would be wrong after decompression or redaction. Fastify calculates `Content-Length` from the final bytes.
- If Cordial sends a body without a content type, Fastify labels it `application/octet-stream`. Separately, if Cordial sends a malformed content type, Fastify may replace it with the same label (approved exception, research R-3).
- Gateway errors go through the existing error handler, which needs no change.

### Logging (FR-009, SEC-003, SEC-004, SEC-007)

- Request logs keep the request ID, method, path, status and duration, on every route and for invalid requests too.
- A request serializer drops the IP, port, host and query string from request lines. It is not enough alone, because Fastify also writes the full URL into its route-not-found and "reply already sent" messages. A `LogController` subclass in `app.ts`, Fastify's documented extension point, overrides those three messages to use the path only. It changes log lines, never responses.
- Exceptions are logged as `{ type, code }` with a fixed message, on every route. A log hook drops the rest, and replaces the message of any line containing an exception, including one supplied separately. Beside the exception it keeps only `req`, `res`, `responseTime`, `statusCode` and `errorCode`, and drops every other field. The serializers reduce any `req` or `res` to a real method, a path without scheme, host, query string or fragment, and a real status; `errorCode` must be a known code. New code must log an exception as `err`, never nested in another field. Startup failures print one line with the failed step, type and code.
- Each validated email request adds one entry with the outcome, downstream status if any, duration, and an error code on failure. It never contains the raw error, because that can include network addresses. An invalid request adds no such entry.
- Bodies, recipients, keys and headers are never passed to the logger.

### Swagger (FR-010, FR-011)

- `@fastify/swagger` has a `postProcessor` option that can edit the document as it loads. It adds the email path to feature 001's document in memory.
- The Swagger entry reuses the validation schema, so the two cannot drift apart. It declares no security scheme, so there is no field to enter a credential.
- [contracts/openapi.yaml](./contracts/openapi.yaml) is the design contract. It is not loaded at runtime.

## Testing Strategy

| Layer | Covers |
|-------|--------|
| Unit | Validation messages, configuration rules, Basic header, byte redaction, timeout classification |
| Integration | Everything else, through `inject()` and a real local HTTP stub that records what it receives |

- **Forwarding**: one call, identical payload, correct header, and relayed status, content type and body.
- **Validation**: each field missing, unknown fields at every level, wrong types, bad email, bad `identifyBy`, malformed JSON, empty body, 413 and 415. The stub must record zero calls.
- **Failures**: 401, 403, other 4xx, 5xx, redirect, empty and non-JSON bodies, gzip-compressed bodies, a body containing the credential, invalid gzip data, refused connections, connections dropped before and during the response, timeout, and missing configuration. Each checks the call count, and that the next request still works.
- **Logs**: capture the full log output and check that it contains no key, header, recipient, body, caller IP, host or query value, including for `/tasks`, an unknown URL and invalid requests, and that the standard fields are present.
- **Timeout**: the test checks that the limit requested is 10 seconds, then substitutes a short one so the suite stays fast.
- **TaskFlow**: existing tests run unchanged.

Tests use a fake key and `recipient@example.com`, and never contact Cordial. No real Cordial call is made until US3 and all security and failure-handling tasks are complete, and OQ-7 is answered.

## Dependencies

No dependency is added. `fetch`, `AbortSignal.timeout` and `process.loadEnvFile` are built into Node.js 24, and JSON Schema validation, including the email format, is built into Fastify. Axios, dotenv, Ajv as a direct dependency, and HTTP mocking libraries were rejected as unnecessary (research R-9).

## Owner Decisions (all approved 2026-12-24)

- **PQ-1 Repair the 2 failing TaskFlow tests**: the earlier Swagger commit looks for its file relative to the current directory each time the app is built. Two startup tests change that directory, so they fail. **Approved**: work out the project folder once, when `app.ts` loads, and leave all TaskFlow behaviour as it is. All 110 existing tests passed with this in a throwaway copy.
- **PQ-2 Stop running compiled copies of tests**: `npm test` also runs old compiled tests in `dist/`, so tests run twice and stale copies can fail. **Approved**: change the script to `vitest run --dir tests`.
- **PQ-3 Record approval of the two Swagger packages** (CC-5): Principle V requires it, and Feature 002 relies on them. **Approved**: recorded in research R-9.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|--------------------------------------|
| Principle V: "no extra architectural layers". Router, controller, service and repository. **Approved by the owner on 2026-12-24 for Feature 002 only.** | The owner wants the POC to show the layering planned for the Email Gateway (C-002). | One route file with a helper would work, but would not show that structure. |
| Principle V: "fewest files". Separate schema, constants and configuration files. **Approved with the above.** | The owner requires fixed values, environment settings and validation to be kept apart (C-005). | Merging them into the layers would mix environment settings with constants. |

**Limits of the exception**: only the seven files in `src/email/`. No dependency injection, base classes, interfaces or generic HTTP client. TaskFlow is not restructured, and the constitution is not amended.
