# Tasks: Cordial Email Integration

**Input**: Design documents from `specs/002-cordial-email-integration/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/openapi.yaml](./contracts/openapi.yaml), [quickstart.md](./quickstart.md)

**Gate**: No task may start until the project owner has reviewed this list and approved implementation.

**No real Cordial calls**: Prohibited until US3 and every security and failure-handling task (T001 to T034) is complete, and the owner has answered OQ-7. Until then, use only the local stub or an address where nothing listens.

**Tests**: Required by constitution Principle II, unit and integration only. Write each test task first and see it fail before starting the implementation tasks that follow it. *Existing behaviour* marks test cases that pass as soon as they are written, because they guard something that already works. Every test name cites the requirement it covers, for example `FR-004 US1-2`.

**Rules for every task**:

- Only the seven files in `src/email/` may be added under `src/`. No new dependency.
- Do not edit existing test files, `src/task.ts`, `src/task-store.ts`, anything in `specs/001-task-create-list/`, or the constitution.
- Tests use a fake key and `recipient@example.com`, set `CORDIAL_URL` and `CORDIAL_API_KEY` with `vi.stubEnv`, and contact only the local stub.
- Do not commit unless the owner asks.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no unfinished dependency)
- **[Story]**: US1, US2 or US3 from spec.md

---

## Phase 1: Setup

**Purpose**: A passing baseline and shared test support

- [x] T001 In `package.json`, change the `test` script to `vitest run --dir tests` (PQ-2). Run `npm test`: only the 2 `FR-032 PQ-5` default data file tests should fail
- [x] T002 In `src/app.ts`, read `process.cwd()` once into a module-level constant and use it for the Swagger `path` and `baseDir` (PQ-1, research R-8). Run `npm test`: all 110 existing tests must pass before continuing
- [x] T003 [P] Create `.env.example` with `CORDIAL_URL` and `CORDIAL_API_KEY`, placeholder values only, and confirm with `git check-ignore` that `.env` is ignored and `.env.example` is not (SEC-002)
- [x] T004 [P] Create the stub in `tests/integration/cordial-stub.ts`: a `node:http` server on `127.0.0.1` with a free port that records each request's method, URL, headers and raw body. Each test chooses the reply: status, headers and body bytes, drop the connection before replying or partway through the body, or never finish

---

## Phase 2: Foundational (blocks all stories)

**Purpose**: Constants, error codes, configuration and safe request logs

### Tests

- [x] T005 [P] In `tests/unit/email.test.ts`, test `loadCordialConfig`: valid values are returned, and each invalid case for `Cordial configuration.url` and `Cordial configuration.apiKey` in data-model.md (missing, blank, malformed URL, wrong protocol, URL containing credentials, and HTTP to any host other than `localhost` or `127.0.0.1`, including `http://localhost.example.com`) throws 500 `CORDIAL_CONFIG_MISSING` with a message that names the variables but not their values. HTTPS URLs and HTTP to those two hosts are accepted (FR-013, SEC-003, SEC-008)
- [x] T006 [P] In `tests/integration/email-failures.test.ts`, build the app with `logger: true` and a `logStream`, then call `/tasks`, an unknown URL, and two test-only routes, one that replies twice and one that sends raw headers before replying, each with `?email=recipient@example.com`. Check that the logs keep the request ID, method, path, response status and duration, and contain no query string, caller IP, port or host in any line, including route-not-found and error lines. This covers all three messages overridden in T010. Check that the 404 response is still Fastify's default (SEC-004, SEC-007, SC-004)

### Implementation

- [x] T007 Create `src/email/email.constants.ts` with separate constants for the route path, the HTTP statuses used, the four new error codes in data-model.md "Gateway errors", and the 10-second limit. No environment values (C-005)
- [x] T008 In `src/errors.ts`, add the four codes to `ErrorCode` through a type import from `src/email/email.constants.ts`. Change nothing else
- [x] T009 Create `src/email/cordial.config.ts` with `loadCordialConfig()`, which reads both variables from `process.env` each time it is called and applies the rules for `Cordial configuration.url` and `Cordial configuration.apiKey` in data-model.md, checking the parsed hostname rather than the text (C-008, C-010, SEC-008). Makes T005 pass
- [x] T010 In `src/app.ts`, add the optional `logStream` build option and a request serializer that writes only the method and the path without its query string, and a `LogController` subclass that does the same for the `routeNotFound`, `replyAlreadySent` and `headersAlreadySent` messages (research R-6, SEC-007). Do not add a 404 handler. Standard request logs MUST still show the request ID, method, path, response status and duration for every request, including invalid ones. The one exception is a malformed URL such as `/%zz`, which Fastify rejects without logging (research R-6). An invalid request gets only these standard lines, never the email-specific entry added in T031. Logging stays off by default. Makes T006 pass
- [x] T011 In `src/server.ts`, call `process.loadEnvFile()` before building the app, ignore only a missing file (`ENOENT`), and correct the comment that says no `.env` file is read (research R-4). Startup failures are tested in `tests/integration/email-failures.test.ts`; T032 checks loading a real `.env`

**Checkpoint**: `npm test` and `npm run typecheck` pass. TaskFlow behaves as before, without caller IPs in its logs.

---

## Phase 3: User Story 1 - Send an Email Request Through the Gateway (P1)

**Goal**: A valid request reaches Cordial once, unchanged, and Cordial's answer comes back.

**Independent test**: Submit a valid request with the stub as Cordial; compare what the stub received and what the caller got.

### Tests

- [x] T012 [P] [US1] In `tests/unit/email.test.ts`, test `basicAuthHeader`: the username is the key and the password is empty, so the encoded text is `<key>:` (SEC-005)
- [x] T013 [P] [US1] In `tests/integration/send-email.test.ts`, test forwarding: exactly one `POST` to the configured URL, with the Basic header and `application/json`; a received payload that deep-equals the submitted one, including an empty `ln`, accented characters, surrounding spaces and `identifyBy: ["email"]`; and a success status, content type and body relayed unchanged (FR-001, FR-004, FR-005, US1-1 to US1-3)
- [x] T014 [US1] In `tests/integration/send-email.test.ts`, test `/docs/json`: it lists the email endpoint and both task operations, its example is the sample payload with `[RECIPIENT_EMAIL]`, it has no security scheme, and it contains neither the key nor the configured URL (FR-010, FR-011, SEC-001, SEC-003, US1-4)

### Implementation

- [x] T015 [P] [US1] Create `src/email/email.schema.ts` with the request JSON Schema, applying the rules for `Email request.to.contact.email`, `Email request.to.extVars.fn`, `Email request.to.extVars.ln`, `Email request.to.extVars.version` and `Email request.identifyBy` in data-model.md, as laid out in `contracts/openapi.yaml`. Every object forbids other fields (FR-002)
- [x] T016 [P] [US1] Create `src/email/cordial.repository.ts` with `basicAuthHeader()` and one `fetch` call that sends `JSON.stringify(payload)` and returns `Downstream response.status`, `Downstream response.contentType` and `Downstream response.body` as defined in data-model.md, reading the body as bytes (research R-3). Makes T012 pass
- [x] T017 [US1] Create `src/email/email.service.ts`: load the configuration, call the repository, return the result
- [x] T018 [US1] Create `src/email/email.controller.ts`: pass the body to the service, then send its status, content type (when present) and body. Copy no other Cordial header
- [x] T019 [US1] Create `src/email/email.router.ts`, registering the route with the schema and controller, and register the router in `src/app.ts`. Makes T013 pass
- [x] T020 [US1] Add the Swagger entry to `src/email/email.schema.ts`, reusing the request schema and following `contracts/openapi.yaml`, and add it to the loaded document with `postProcessor` in `src/app.ts` (research R-5). Makes T014 pass

**Checkpoint**: Valid requests work against the stub. Not ready for real use: validation is not yet strict and failures are not yet mapped.

---

## Phase 4: User Story 2 - Reject Invalid Requests Before Calling Cordial (P1)

**Goal**: Every invalid request gets a clear 400 (or 413 or 415, see FR-003) and never reaches Cordial.

**Independent test**: Submit invalid requests and check that the stub recorded none.

### Tests (each integration test also checks that the stub received zero calls)

- [x] T021 [P] [US2] In `tests/unit/email.test.ts`, test the validation message formatter: a missing field, unknown field, wrong type, bad email and bad `identifyBy` each give a message naming the full field path and the rule, and never the submitted value (FR-003, SEC-004)
- [x] T022 [P] [US2] In `tests/integration/send-email.test.ts`, test that these return 400 `INVALID_BODY` with the exact message that names the field and the rule: each required field missing; an unknown field at the root and in `to`, `to.contact` and `to.extVars`; a number for `fn`; `"email"`, `[]`, `["phone"]` and `["email","email"]` for `identifyBy`; a bad email; and the unedited Swagger example. Also test that an invalid request with no configuration gets this 400, not the 500 (FR-002, FR-003, US2-1 to US2-4). *Every case must fail first: some of these requests are already rejected after US1, but not with the exact message*
- [x] T023 [US2] In `tests/integration/send-email.test.ts`, test that malformed JSON and an empty body return 400 `INVALID_BODY` in the application's error shape, without repeating the submitted text, that `application/xml` returns 415 and a body over 1 MiB returns 413, both `INVALID_BODY`, and that Cordial is not called in any case (FR-003, US2-5, US2-6). *Existing behaviour: all cases (research R-2)*

### Implementation

- [x] T024 [US2] In `src/app.ts`, set `ajv.customOptions` to `removeAdditional: false` and `coerceTypes: false` (research R-1)
- [x] T025 [US2] Add the message formatter to `src/email/email.schema.ts` and set it as the route's `schemaErrorFormatter` in `src/email/email.router.ts` (research R-2). With T024, makes T021 and T022 pass

**Checkpoint**: Both P1 stories work. All TaskFlow tests still pass with the new validation options.

---

## Phase 5: User Story 3 - Understand Failures (P2)

**Goal**: The developer can tell each kind of failure apart, and nothing sensitive leaks.

**Independent test**: Make the stub fail in each way, refuse connections, stall, and remove the configuration.

### Tests

- [x] T026 [P] [US3] In `tests/unit/email.test.ts`, test:
  - **Timeout classification**: `TimeoutError`, `UND_ERR_CONNECT_TIMEOUT` and `ETIMEDOUT` are timeouts; `ECONNREFUSED`, `ENOTFOUND` and `UND_ERR_SOCKET` are not (FR-006)
  - **Byte redaction**: every occurrence of the key and the encoded credential is replaced; all other bytes are identical, including invalid UTF-8; a body with no match is returned as the same buffer (SEC-003)
- [x] T027 [US3] In `tests/integration/email-failures.test.ts`, test relayed responses: 400, 403, 404, 500 and 503 keep Cordial's status, content type and body; a redirect is relayed and not followed; and empty and non-JSON bodies work. For a gzip response, the caller receives exactly the decompressed bytes. For a body containing the credential, plain or gzip, only the credential is replaced and every other byte is identical, including bytes that are not valid UTF-8. In both cases the content type is kept, `Content-Length` matches the bytes sent, and no `Content-Encoding` or `ETag` is passed on. A credential in the content type is replaced too, and any other valid content type is unchanged; a malformed one is an approved exception (research R-3). A response without a content type arrives as `application/octet-stream` (FR-005, FR-008, SEC-003, US3-1). *Existing behaviour after US1: the plain relay, empty, non-JSON, gzip and missing content type cases. The redirect and credential cases, including the content type, must fail first*
- [x] T028 [US3] In `tests/integration/email-failures.test.ts`, test gateway errors: 401 gives 502 `CORDIAL_AUTH_FAILED`; a 407 gives 502 `CORDIAL_UNREACHABLE` after exactly one call (approved exception to FR-005, research R-3); a refused connection, a connection dropped before replying, one dropped partway through the body, and invalid gzip data each give 502 `CORDIAL_UNREACHABLE`; a stalled body gives 504 `CORDIAL_TIMEOUT`, checking that the limit requested is 10,000 ms before substituting a short one; missing configuration gives 500 `CORDIAL_CONFIG_MISSING` with zero calls while `/tasks` still works. After each, check that no retry happened and the next request succeeds (FR-006 to FR-008, FR-012, FR-013, US3-2 to US3-6). *Existing behaviour after T009: the missing-configuration case. The 407 case was added after T030, to record the approved exception, so it passed when written. All others must fail first*
- [x] T029 [US3] In `tests/integration/email-failures.test.ts`, capture the logs for a success, an invalid request, a relayed error and every gateway error. Check that each validated request adds exactly one entry matching data-model.md "Email log entry", and that an invalid one adds none but still has its standard request lines with the request ID, method, path, response status and duration. No log line contains the key, encoded credential, recipient, request or response body, query string, host or caller IP (FR-009, SEC-003, SEC-004, SEC-007, US3-7)

### Implementation

- [x] T030 [US3] In `src/email/cordial.repository.ts`, add the 10-second `AbortSignal.timeout`, `redirect: "manual"` and the timeout classifier, and turn failures into `CORDIAL_TIMEOUT` or `CORDIAL_UNREACHABLE` errors, covering both the call and reading the body, including invalid compressed data (research R-3)
- [x] T031 [US3] In `src/email/email.service.ts`, map a 401 to `CORDIAL_AUTH_FAILED`, redact the body bytes and the content type (research R-7), and write one log entry per request with `Email log entry.outcome`, `Email log entry.downstreamStatus`, `Email log entry.durationMs` and `Email log entry.errorCode` as defined in data-model.md. Pass the request's logger in from `src/email/email.controller.ts`, and never log the raw error. With T030, makes T026 to T029 pass

**Checkpoint**: Every row of the spec's Error Scenarios table gives its defined response.

---

## Phase 6: Final Checks

- [x] T032 Run sections 1 to 3 of `specs/002-cordial-email-integration/quickstart.md`, including starting without Cordial settings and then with fake ones. Never overwrite an existing `.env`. **Skip section 4 (live test): blocked by OQ-7**
- [x] T033 Run `npm run typecheck` and `npm test`, and confirm that every FR and SEC requirement that code can test is named by at least one test in `tests/unit/email.test.ts`, `tests/integration/send-email.test.ts` or `tests/integration/email-failures.test.ts`
- [x] T034 Review `git status` and `git diff` against "Changes to Existing Files" in `specs/002-cordial-email-integration/plan.md`: every approved change to `src/app.ts`, `src/errors.ts`, `src/server.ts` and `package.json` is present, and no other existing file changed. Confirm that TaskFlow's functionality, responses, persistence and validation are unchanged: `src/task.ts`, `src/task-store.ts` and the existing test files have no diff, and all 110 existing tests pass. Also confirm that no dependency was added, and no credential, real recipient or hardcoded Cordial URL appears in `src/`, `tests/` or `.env.example` (FR-011, NFR-004, SEC-001, SEC-006, C-010)

---

## Dependencies

- **Phase order**: Setup → Foundational → US1 → US2 → US3 → Final Checks
- **US2 and US3** both need the US1 endpoint, but not each other. Do them in order, because they edit some of the same files.
- **Within a phase**: tests first, then implementation in number order.

## Parallel Opportunities

| Phase | Can run together |
|-------|------------------|
| Setup | T003 and T004 |
| Foundational | T005 and T006 |
| US1 | T012 and T013; then T015 and T016 |
| US2 | T021 and T022 |
| US3 | T026 alongside T027 |

## Implementation Strategy

1. **Baseline**: finish Setup and confirm that all 110 TaskFlow tests pass.
2. **MVP, against the stub only**: Foundational, US1 and US2. It must not call the real Cordial, because the time limit, redirect blocking, redaction and safe failure handling arrive in US3.
3. **Complete**: US3, then the final checks.
4. **Live test**: not a task. It needs every task complete and the owner's answer to OQ-7.
