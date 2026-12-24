# Feature Specification: Cordial Email Integration

**Feature Branch**: `002-cordial-email-integration`

**Created**: 2026-12-24

**Status**: **APPROVED** by the project owner on 2026-12-24.

**Input**: Owner's feature brief of 2026-12-24: "Implement a simple Cordial integration API that demonstrates the first V1 Email Gateway pass-through flow."

**Revision note (2026-12-24)**: Records the owner's decisions on the Cordial contract, validation, response mapping, failures, configuration and logging, and the approved Principle V exception. Assumptions A-1 to A-4 were accepted and moved into FR-013, FR-012, FR-004 and FR-005; A-5 was replaced by SEC-007. C-009, C-011 and C-012 were merged into FR-002 and FR-004. Removed IDs are not reused. After `/speckit-analyze`, the owner approved SEC-008 and changes to FR-003, FR-005, FR-006, SEC-007 and CC-5. During Phase 5, the owner approved the 407 and malformed content type exceptions to FR-005, and redaction of the content type (SEC-003). Only OQ-7 remains open.

## Business Objective

Prove the first V1 Email Gateway flow end to end: accept an SFCC-style email request, validate it, send it to Cordial with the gateway's own credentials, and return what Cordial actually answered. Requests are submitted by hand through Swagger UI, standing in for SFCC. This is a proof of concept (POC).

## User Scenarios & Testing *(mandatory)*

The user is a developer submitting requests through Swagger UI.

### User Story 1 - Send an Email Request Through the Gateway (Priority: P1)

The developer submits a valid request in Swagger UI and sees Cordial's actual response.

**Why this priority**: This is the flow the POC exists to demonstrate.

**Independent Test**: Submit a valid request against a local stand-in for Cordial. Check what the stand-in received and what the caller got back.

**Acceptance Scenarios**:

1. **Given** the gateway is configured, **When** a valid request is submitted, **Then** Cordial is called exactly once, with Basic authentication built from the configured API key and an empty password.
2. **Given** a valid request, **When** Cordial receives it, **Then** every field and value matches what the caller submitted, and `identifyBy` is still the array `["email"]`.
3. **Given** Cordial accepts the request, **When** the gateway replies, **Then** the caller receives Cordial's status, content type and response body unchanged.
4. **Given** the application is running, **When** the developer opens `/docs`, **Then** the send endpoint is listed alongside the task endpoints and can be run with "Try it out", without entering or seeing a Cordial credential.

---

### User Story 2 - Reject Invalid Requests Before Calling Cordial (Priority: P1)

The developer submits an invalid request and is told what is wrong. Cordial is not contacted.

**Why this priority**: Bad data must never reach a live email provider.

**Independent Test**: Submit invalid requests and confirm that the Cordial stand-in received none.

**Acceptance Scenarios** (in each case Cordial is not called):

1. **Given** a request with a required field missing, **When** it is submitted, **Then** the caller gets a 400 error naming the field and the rule.
2. **Given** a request with an unknown field at any level, **When** it is submitted, **Then** the caller gets a 400 error naming that field; the field is not silently removed.
3. **Given** a request with a wrong type, such as a number for `fn` or the string `"email"` for `identifyBy`, **When** it is submitted, **Then** the caller gets a 400 error; the value is not silently converted.
4. **Given** a request whose `to.contact.email` is not a valid email address, **When** it is submitted, **Then** the caller gets a 400 error naming the field.
5. **Given** a body that is empty or not valid JSON, **When** it is submitted, **Then** the caller gets a 400 error.
6. **Given** an unsupported content type such as `application/xml`, or a body larger than 1 MiB, **When** it is submitted, **Then** the caller gets a 415 or 413 error.

---

### User Story 3 - Understand Failures (Priority: P2)

When Cordial rejects the request, fails or cannot be reached, or the gateway is not configured, the developer can tell which of these happened.

**Why this priority**: The integration cannot be diagnosed without this, but the main flow can be shown first.

**Independent Test**: Make the Cordial stand-in return each kind of failure, refuse the connection and respond too slowly. Remove the Cordial settings and try again.

**Acceptance Scenarios**:

1. **Given** Cordial returns a 4xx other than 401 and 407 (including 403), or a 5xx, **When** the gateway replies, **Then** the caller receives Cordial's status and response body unchanged.
2. **Given** Cordial returns a 401, **When** the gateway replies, **Then** the caller gets a 502 gateway error with its own code, containing no credential.
3. **Given** Cordial cannot be reached, **When** a valid request is submitted, **Then** the caller gets a 502 gateway error with a code different from the authentication failure's.
4. **Given** Cordial has not fully answered after 10 seconds, **When** the limit passes, **Then** the caller gets a 504 gateway error.
5. **Given** any failure above, **When** it occurs, **Then** the gateway does not retry, and the application still answers the next request.
6. **Given** the Cordial URL or API key is missing, **When** the application starts, **Then** it starts normally, the task endpoints work, and a valid email request gets a 500 gateway error without Cordial being called.
7. **Given** any successful, rejected or failed request, **When** the logs are inspected, **Then** they show the request and its result, and, if Cordial was called, the outcome, downstream status when available and duration. They contain no caller IP address, host, query string, recipient, body or credential.

### Error Scenarios

"Gateway error" means the application's existing error shape, with a machine-readable code. Each kind of failure has its own code.

| Scenario | Cordial called? | Caller receives |
|----------|-----------------|-----------------|
| Invalid incoming request | No | 400 gateway error |
| Unsupported content type, or body over 1 MiB | No | 415 or 413 gateway error, with the same code as a 400 |
| Cordial URL or API key missing | No | 500 gateway error |
| Cordial 401 (authentication failure) | Once | 502 gateway error |
| Cordial 407 (exception to FR-005) | Once | 502 gateway error, the same as a connection failure |
| Other Cordial 4xx, including 403 | Once | Cordial's status and body, unchanged |
| Cordial 5xx | Once | Cordial's status and body, unchanged |
| Connection failure, including a drop mid-response or an unreadable compressed body | Attempted once | 502 gateway error |
| No complete answer within 10 seconds | Once | 504 gateway error |

### Edge Cases

- Cordial's response body is empty or not JSON: it is relayed as received, without crashing or being wrapped in JSON.
- Cordial answers with a redirect: it is relayed, not followed. Following it would be a second call and could send the credentials elsewhere.
- Cordial's response body or content type contains the API key or authentication header: SEC-003 takes precedence over FR-005, and the credential is not returned.
- Cordial's content type is present but malformed, such as `garbage`: Fastify may label the response `application/octet-stream` instead. The status and body are still relayed. This is separate from Cordial sending no content type.
- The Cordial URL or API key is blank, or the URL is malformed or breaks SEC-008: treated as missing.
- Cordial sends compressed data that is cut short, in a response that is otherwise complete: this cannot be detected, so the readable part is relayed. Invalid compressed data and dropped connections are detected.
- An invalid request arrives while configuration is missing: the caller gets the 400 validation error.
- The Swagger example is run without replacing `[RECIPIENT_EMAIL]`: it is rejected with a 400, because the placeholder is not a valid email address. Nothing is sent.
- A timeout does not prove that the email was not sent. Resubmitting may send a duplicate, and this POC does not prevent that.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST accept email requests at `POST /api/v1/email/send`.
- **FR-002**: The system MUST validate each request against exactly the rules below. No other business rule or field may be added without owner approval.

  | Field | Rule |
  |-------|------|
  | `to` | Required object |
  | `to.contact` | Required object |
  | `to.contact.email` | Required; valid email address |
  | `to.extVars` | Required object |
  | `to.extVars.fn`, `.ln`, `.version` | Each required; string (an empty string is allowed) |
  | `identifyBy` | Required; exactly the array `["email"]` |
  | Any other field, at any level | Rejected |

- **FR-003**: An invalid request MUST be rejected before any call to Cordial, with a 400 error naming the field and the rule it broke. Wrong types MUST be rejected, not converted. Unknown fields MUST be rejected, not removed. Two exceptions keep the statuses the application already uses: 415 for an unsupported content type and 413 for a body over 1 MiB.
- **FR-004**: For each valid request, the system MUST make exactly one call to Cordial, as defined in the Cordial Contract, and MUST forward the payload unchanged: the same JSON fields, values and structure, with nothing added, removed, renamed or converted. Differences in whitespace and serialization are acceptable.
- **FR-005**: The system MUST return Cordial's HTTP status, content type and response body to the caller unchanged, including 4xx and 5xx responses in Cordial's own format. Other Cordial response headers are not relayed. If Cordial sends no content type, the response is labelled `application/octet-stream`. The only other exceptions are FR-012, any credential withheld under SEC-003, a malformed content type, which Fastify may replace with `application/octet-stream`, and a 407: the built-in `fetch` discards it, so the caller gets the FR-006 connection failure (502 `CORDIAL_UNREACHABLE`) and Cordial's status is not available to log. The owner approved the malformed content type and 407 exceptions as limitations of this POC (2026-12-24, research R-3).
- **FR-006**: A connection failure, including a connection dropped mid-response or a compressed body that cannot be read, MUST return a 502 gateway error and a timeout MUST return a 504 gateway error. The application MUST keep running after either.
- **FR-007**: The system MUST stop waiting if Cordial's complete response has not arrived within 10 seconds.
- **FR-008**: The system MUST NOT retry a Cordial call.
- **FR-009**: For each email operation that passes validation, the system MUST log its outcome, Cordial's HTTP status when available, the duration, and diagnostic error information that contains no sensitive values.
- **FR-010**: The endpoint MUST be documented in the existing Swagger UI at `/docs`, alongside the task endpoints, and usable from there. Its example MUST be the sample payload with the `[RECIPIENT_EMAIL]` placeholder.
- **FR-011**: `POST /tasks`, `GET /tasks`, and TaskFlow's storage, validation, error handling and Swagger documentation MUST behave as they do today. The only permitted effect on TaskFlow is on its log lines and startup error output, under SEC-007.
- **FR-012**: If Cordial returns a 401, the system MUST treat it as a failure of the gateway's credentials and return a 502 gateway error with its own code instead of Cordial's response. A 403 is relayed under FR-005.
- **FR-013**: The application MUST start without Cordial configuration. If the Cordial URL or API key is missing, only the email endpoint is affected: it MUST return a 500 gateway error with its own code, without calling Cordial.

### Cordial Contract (Confirmed by the Owner)

| Item | Value |
|------|-------|
| Method | `POST` |
| Endpoint | `https://<cordial-host>/v2/automationtemplates/<template>/send` |
| Authentication | HTTP Basic: the username is the Cordial API key and the password is empty |
| Content type | `application/json` |

The endpoint is a configured value (C-010), recorded here for reference. The payload below is the confirmed working format and the source of truth for both the incoming request and the call to Cordial:

```json
{
  "to": {
    "contact": {
      "email": "[RECIPIENT_EMAIL]"
    },
    "extVars": {
      "fn": "first-name",
      "ln": "last-name",
      "version": "test"
    }
  },
  "identifyBy": ["email"]
}
```

### Security Constraints

- **SEC-001**: Credentials MUST NOT appear in source code, specifications, tests or Swagger. During development the API key is held only in a local `.env` file.
- **SEC-002**: `.env` MUST stay git-ignored. A committed `.env.example` MUST list both variables with placeholder values only.
- **SEC-003**: The API key and the Basic Authorization header MUST NOT appear in logs, Swagger or responses to the caller. The encoded header can be decoded back to the key, so it is equally secret.
- **SEC-004**: Logs MUST NOT contain recipient email addresses, request bodies, downstream response bodies or other unnecessary personal data. Gateway errors MUST NOT repeat submitted values.
- **SEC-005**: The Basic Authorization header MUST be generated from the configured API key at runtime. The encoded header MUST NOT be stored in configuration or source code.
- **SEC-006**: Specifications, tests and Swagger examples MUST NOT contain a real recipient. Tests that need a valid address use a reserved one, such as `recipient@example.com`.
- **SEC-007**: Logs MUST NOT contain the caller's IP address or port, the request host, or any query string. This applies to every route and to route-not-found and error lines, because all routes share one logger. Request logs MUST keep the request ID, method, path, response status and duration. An exception MUST be logged only by its type and code, and only if each is on a fixed list of known values. Any log line containing an exception MUST use a fixed message, even if another message was supplied. Its own message, stack trace, cause and other properties MUST NOT be logged. The only other fields allowed on such a line are the request ID, method, path, status, duration and gateway error code; all others MUST be dropped. A startup failure MUST print only the failed step and the exception's type and code (owner decisions, 2026-12-24).
- **SEC-008**: The Cordial URL MUST use HTTPS. Plain HTTP is accepted only for `localhost` and `127.0.0.1`, to support local stub testing. Any other URL counts as missing configuration (FR-013).

### Non-Functional Requirements

- **NFR-001**: Automated tests MUST run without a real Cordial account, live credentials or calls to Cordial.
- **NFR-002**: Tests MUST use the existing Vitest setup and two layers: unit tests for validation and pure rules, and integration tests through Fastify `inject()`, with a local HTTP stub server standing in for Cordial.
- **NFR-003**: Tests MUST cover successful forwarding, exact payload preservation, the authentication header, every row of the Error Scenarios table, unknown fields, wrong types, the absence of retries, and the absence of sensitive data and caller IP addresses in logs.
- **NFR-004**: Existing TaskFlow tests MUST keep passing without being changed.

### Constraints (Confirmed Project Decisions)

- **C-001**: Use the existing stack: Node.js 24, strict TypeScript, ES modules, Fastify 5, Vitest and Swagger UI.
- **C-002**: Structure this feature as Router → Controller → Service → Repository, with separate schema, constants and configuration. The repository may be named `cordial.repository.ts`. The owner approved this exception for Feature 002 only (CC-1).
- **C-003**: Use Fastify JSON Schema for request validation.
- **C-004**: Do not add full Clean Architecture, dependency injection frameworks, unnecessary abstractions or further architectural patterns.
- **C-005**: Keep fixed constants (HTTP status codes, error codes, routes) separate from environment-specific configuration. Avoid duplication and giant shared constants files.
- **C-006**: Do not unnecessarily refactor or replace TaskFlow code.
- **C-007**: Cordial's request fields, HTTP method and authentication details come from the owner and are never guessed.
- **C-008**: The Cordial settings are exactly two environment variables: `CORDIAL_URL` and `CORDIAL_API_KEY`.
- **C-010**: `CORDIAL_URL` holds the complete endpoint URL, including the template name. The URL is not hardcoded in application source, and the template name is not a separate variable.

### Key Entities

- **Email request**: The payload submitted by the caller: a recipient email (`to.contact.email`), template variables (`to.extVars`) and the contact identifier type (`identifyBy`).
- **Downstream response**: The HTTP status and body returned by Cordial.
- **Gateway error**: An error produced by the gateway itself, with a machine-readable code and a readable message.

## Scope Boundaries

**In scope**: the single send endpoint, validation, one authenticated Cordial call, response and error handling, safe logging, Swagger documentation and automated tests.

**Out of scope**: actual SFCC integration; V2 Responsys-compatible API; AWS deployment, Secrets Manager, KMS and IAM; Cognito authentication; DynamoDB; SQS and EventBridge; campaign mapping engine; feature toggles; multiple email providers; production monitoring and Splunk; production infrastructure; retries.

## Constitution Conflicts and Repository Findings

Checked against constitution v2.0.0 and the current code. This spec does not amend the constitution.

- **CC-1 (exception approved by the owner, 2026-12-24)**: Principle V prohibits "extra architectural layers" and requires the fewest files, which C-002 conflicts with. The owner approved the four layers and separate schema, constants and configuration, for Feature 002 only. TaskFlow is not restructured and the constitution is not amended. The plan MUST record this exception in its Complexity Tracking table and MUST NOT widen it.
- **CC-2 (risk)**: By default, Fastify's JSON Schema validation silently removes fields a schema disallows and converts some wrong types (for example, the string `"email"` to `["email"]`). That would break FR-003 and FR-004. The plan MUST prevent both without changing TaskFlow behaviour.
- **CC-3 (confirmed 2026-12-24)**: Principle IV requires one consistent shape for errors "the application produces". This covers gateway errors, but not error bodies relayed from Cordial.
- **CC-4 (existing files affected)**: Small changes to existing wiring are unavoidable, and the plan MUST list each one:
  - **Swagger**: `/docs` serves only feature 001's fixed OpenAPI file, so a new route does not appear by itself. The smallest change found is to add the email endpoint to that document as it is loaded, using an option the installed Swagger package already provides. Feature 001's file, the task routes and `/docs` itself stay as they are.
  - **Application setup**: the new route must be registered in `src/app.ts`.
  - **Configuration**: nothing currently loads `.env`, so startup must load it when present and carry on when it is absent.
  - **Logging**: with the current logger setting (`logger: true`), Fastify adds the caller's IP address to every "incoming request" line, including for the task routes and unknown URLs. It also logs the host and the full URL with its query string, and repeats the URL in route-not-found lines. SEC-007 can be met in the existing logger setup. Task routes and their responses are unaffected, including the default 404 response.
  - **Error codes**: the existing error code list needs the new gateway codes if the shared error shape is reused.
- **CC-5 (closed 2026-12-24)**: Principle V requires recorded approval for runtime dependencies other than Fastify. The two Swagger packages had none. The owner has approved both, as recorded in [research.md](./research.md) R-9.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A developer can submit a request from Swagger UI and see Cordial's actual response, without using another tool.
- **SC-002**: In testing, 100% of valid requests cause exactly one downstream call with an unchanged payload, and 100% of invalid requests cause none.
- **SC-003**: In testing, every row of the Error Scenarios table gives its defined response, and the application still answers the next request.
- **SC-004**: In testing, the API key and authentication header appear in no log line, response or Swagger content, and no log line contains a caller IP address, host, query string, recipient address, request body or response body.
- **SC-005**: With no Cordial configuration, the application starts and all existing TaskFlow tests pass unchanged.

## Assumptions

- **A-6**: The endpoint has no caller authentication. The application remains a single local instance, as the constitution describes.

## Open Questions

- **OQ-7 Live testing** (open; does not block planning, but MUST be answered before the first live test): Does the configured template (`<template>`) send real emails, and which recipient is safe to use? Until this is answered, no live request is sent, and the sample recipient is never used automatically. In addition, no real Cordial call is made until User Story 3 and every security and failure-handling task is complete.

**Resolved by the owner on 2026-12-24**

| Question | Recorded in |
|----------|-------------|
| OQ-1 Request validation | FR-002, FR-003 |
| OQ-2 Cordial contract | Cordial Contract, FR-004 |
| OQ-3 Response mapping | FR-005, FR-012, CC-3 |
| OQ-4 Connection failure and timeout | FR-006 to FR-008 |
| OQ-5 Missing configuration | FR-013, SEC-008 |
| OQ-6 Logging | FR-009, SEC-003, SEC-004, SEC-007 |
| OQ-8 `identifyBy` format | FR-002 (array, exactly as supplied) |
