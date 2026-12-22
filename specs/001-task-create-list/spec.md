# Feature Specification: Create and List Tasks

**Feature Branch**: `001-task-create-list`

**Created**: 2026-12-21

**Status**: **APPROVED** by the project owner on 2026-12-22. Revised 2026-12-21 for the learning-project scope (constitution v2.0.0).

**Approval history (2026-12-22)**: Implementation (tasks T001–T032) went ahead at the owner's instruction before this approval was recorded, so the constitution Principle I gate ("no application code until spec.md and plan.md are approved") was not met at the time. The owner approved this specification retrospectively on 2026-12-22, after implementation and verification. No approval existed before implementation began.

**Revision note (2026-12-21, simplification)**: The project owner narrowed TaskFlow to a small learning project for understanding Spec Kit and Claude Code. Durability, fail-stop, platform, permission, request-body and grapheme-counting requirements from the remediation round were removed, and several requirements were simplified. Retained IDs keep their numbers; removed IDs are not reused. The previous version is archived at `docs/archive/001-full-remediation/specs/001-task-create-list/spec.md`.

**Revision note (2026-12-22, scope reconciliation)**: Added C-037 and FR-032 (the storage file path is `./data/tasks.json` by default and can be overridden with the `TASKFLOW_DATA_FILE` environment variable), acceptance scenario US3-10 and a matching edge case. Named a database, Docker/cloud deployment, file locks and queues as out of scope in A-2 and C-006. No requirement was removed or weakened.

**Input**: User description: "Create a simple task management application. Users should be able to create a task by providing a title and view a list of all tasks they have created. Each task should have a unique identifier, a title, a creation date and a status. Newly created tasks should have a Pending status. The application should provide clear feedback when a task is created successfully or when invalid input is provided. For this initial feature, focus only on creating and listing tasks. Updating, completing and deleting tasks are outside the scope of this feature."

## User Scenarios & Testing *(mandatory)*

TaskFlow is a backend REST API. It has no graphical interface and no command-line interface. Its consumers are client applications that send HTTP requests and read the responses.

### User Story 1 - Create a Task (Priority: P1)

An API consumer submits a request to create a task, sending a title. TaskFlow trims the title, validates it, checks that no saved task already has the same title, assigns an identifier, records the creation time, sets the status to Pending, saves the task to the local JSON file, and returns the created task.

**Why this priority**: Creating tasks is the core capability. Without it there is nothing to list or persist.

**Independent Test**: Send a create request with a valid title and check that the response indicates success and contains an identifier, the trimmed title, a creation timestamp and the status Pending.

**Acceptance Scenarios**:

1. **Given** the service is running, **When** a consumer submits a create request with the title "Buy groceries", **Then** the response indicates the task was created and contains a system-assigned identifier, the title "Buy groceries", a system-assigned creation timestamp in ISO 8601 UTC format (for example `2026-12-21T10:15:30.123Z`), and the status Pending.
2. **Given** the service is running, **When** a consumer submits a create request with the title "  Call the bank  ", **Then** the task is created and stored with the title "Call the bank", and the response shows the trimmed title.
3. **Given** a task titled "Buy groceries" already exists, **When** a consumer submits another create request with the title "Buy groceries" or "  Buy groceries  ", **Then** the request is rejected with a 409 Conflict response whose message states that a task with that title already exists, no task is created or persisted, and the task list is unchanged.
4. **Given** the service is running, **When** a consumer submits a create request whose trimmed title is exactly 200 characters long, **Then** the task is created.
5. **Given** the service is running, **When** a consumer submits a create request that also includes its own identifier, creation timestamp or status, **Then** the request is rejected with a client-error response, no task is created or persisted, and the task list is unchanged.
6. **Given** the local JSON file cannot be written, **When** a consumer submits a valid create request, **Then** the response is an error response, not a success response, and the task does not appear in later list results.
7. **Given** no task titled "Write report" exists, **When** two consumers submit create requests titled "Write report" concurrently, **Then** exactly one request succeeds, the other is rejected with a 409 Conflict response, and the task list contains exactly one task titled "Write report".
8. **Given** the service is running, **When** several create requests with different titles are submitted concurrently, **Then** every request that returns a success response is saved and appears in later list results, and no two saved tasks share an identifier.

---

### User Story 2 - Receive Clear Validation Feedback (Priority: P1)

An API consumer submits a create request with invalid input. TaskFlow rejects the request without creating or saving a task, and returns an error response that says which input was wrong and which rule it broke.

**Why this priority**: Validation protects stored data, and the feature description requires clear feedback on invalid input.

**Independent Test**: Send each kind of invalid create request listed below, then check that each returns an error response naming the problem and that the task list is unchanged afterward.

**Acceptance Scenarios**:

1. **Given** the service is running, **When** a consumer submits a create request with no title, **Then** the response indicates the request was invalid, the message states that a title is required, and no task is created.
2. **Given** the service is running, **When** a consumer submits a create request with an empty title or a title made only of whitespace, **Then** the response indicates the request was invalid, the message states that a title is required, and no task is created.
3. **Given** the service is running, **When** a consumer submits a create request whose trimmed title is 201 characters long, **Then** the response indicates the request was invalid, the message states that the title must be 200 characters or fewer, and no task is created.
4. **Given** the service is running, **When** a consumer submits a create request in which the title is not text (for example a number, a list, or null), **Then** the response indicates the request was invalid, the message states that the title must be text, and no task is created.
5. **Given** the service is running, **When** a consumer submits a create request whose body is not valid JSON, or is valid JSON but not an object (for example `null`, `[]` or `"x"`), **Then** the response indicates the request was invalid and no task is created.
6. **Given** any rejected create request, **When** the consumer then lists the tasks, **Then** the list is exactly the same as before the rejected request.
7. **Given** the service is running, **When** a consumer submits a create request containing a valid title and any other field (for example `priority`), **Then** the response indicates the request was invalid, the message identifies the unsupported field, and no task is created.

---

### User Story 3 - List Tasks (Priority: P2)

An API consumer requests the list of tasks. TaskFlow returns the saved tasks, each with its identifier, title, creation timestamp and status, newest first. Tasks created before the service restarted are included.

**Why this priority**: Listing is how consumers read stored data. It depends on tasks existing, so it ranks after creation and validation.

**Independent Test**: Send a list request when no tasks have been created, then create several tasks one after another, restart the service, and list again. The first response is an empty collection; the second contains every created task with unchanged details, newest first.

**Acceptance Scenarios**:

1. **Given** no tasks have been created, **When** a consumer requests the task list, **Then** the response indicates success and contains an empty collection, not an error and not a missing value.
2. **Given** three tasks have been created, **When** a consumer requests the task list, **Then** the response contains exactly those three tasks, each with its identifier, title, creation timestamp and status.
3. **Given** tasks "A", "B" and "C" were created in that order, **When** a consumer requests the task list, **Then** the tasks are listed newest first: "C", then "B", then "A".
4. **Given** a task has just been created successfully, **When** a consumer requests the task list, **Then** the new task is included and appears first.
5. **Given** tasks were created and the service was then stopped and restarted, **When** a consumer requests the task list, **Then** every previously created task is returned with the same identifier, title, creation timestamp and status, still newest first.
6. **Given** one client application has created a task, **When** a different client application requests the task list, **Then** that task is included. All consumers see the same task collection.
7. **Given** the JSON storage file does not exist, **When** the service is started, **Then** startup completes, the storage file exists and contains an empty array (`[]`), and a list request returns an empty collection.
8. **Given** the JSON storage file exists but is unreadable, or its content is not valid JSON, or its root value is not an array, **When** the service is started, **Then** startup fails and the file is left unchanged: it is not reset, repaired, partially loaded or overwritten.
9. **Given** the JSON storage file is a valid JSON array in which at least one entry breaks a saved-task rule in FR-025 (for example a missing or extra property, an empty `id`, an untrimmed or over-long `title`, a `createdAt` that is not a basic ISO timestamp, a `status` other than `"Pending"`, an entry that is not an object, or two entries with the same `id` or `title`), **When** the service is started, **Then** startup fails and the file is left unchanged.
10. **Given** the environment variable `TASKFLOW_DATA_FILE` is set to a file path, **When** the service is started and tasks are created, **Then** tasks are read from and saved to that file instead of `./data/tasks.json`, and the startup rules in scenarios 7 to 9 apply to that file.

---

### Edge Cases

- **Title of exactly 200 characters after trimming**: Accepted.
- **Title of 201 or more characters after trimming**: Rejected. Length is always measured after trimming.
- **Untrimmed length over 200, trimmed length 200 or fewer**: Accepted, because only the trimmed title is validated.
- **Duplicate titles**: A title that, after trimming, exactly matches an existing saved title is rejected with 409. The comparison is case-sensitive, so titles that differ only in letter case are not duplicates.
- **Non-ASCII text, symbols and emoji**: Allowed. Length is JavaScript's `.length`, which counts UTF-16 code units, not visible characters. An emoji such as "😀" counts as 2, and "👍🏽" counts as 4 (C-022). Counting visible characters (grapheme clusters) is out of scope.
- **Unsupported fields** (any field other than the title, including a client-supplied identifier, creation timestamp or status): Rejected with a client-error response (C-016).
- **Storage write failure during creation**: Error response, not success; the task does not appear in later list results.
- **Concurrent create requests**: Within the single instance, at most one of several concurrent requests with the same trimmed title succeeds, and every successful create is saved (C-017, C-020).
- **Missing storage file**: Created with `[]` during startup (C-018).
- **Storage file location**: `./data/tasks.json`, resolved against the working directory the service is started from. If `TASKFLOW_DATA_FILE` is unset or empty, that default is used; otherwise its value is used, and a relative value is also resolved against the working directory (C-037).
- **Unreadable or invalid storage file**: Startup fails; the file is left unchanged (C-019, C-024).
- **Unknown routes and unsupported methods** (for example `DELETE /tasks` or `PUT /tasks/123`): Fastify's default 404 response. No custom 405 handling (C-035).
- **Crash or power loss during a write**: Not handled beyond an ordinary file write (C-036). If the file is left invalid, the next startup fails under C-019 rather than losing data silently.

## Requirements *(mandatory)*

### Functional Requirements

**Task creation**

- **FR-001**: The system MUST let an API consumer create a task by submitting a title through the REST API.
- **FR-002**: The system MUST remove leading and trailing whitespace from the title before validating and storing it.
- **FR-003**: The system MUST reject a create request whose title is missing, is not text, is empty, or contains only whitespace.
- **FR-004**: The system MUST accept a title of 1 to 200 characters after trimming, and MUST reject a longer one. Length is measured with JavaScript's `.length` property, which counts UTF-16 code units (C-022).
- **FR-005**: The system MUST reject a create request whose trimmed title exactly matches the title of an existing saved task (case-sensitive comparison). The rejection MUST be a 409 Conflict response whose message states that a task with that title already exists, and it MUST NOT create or persist a task.
- **FR-006**: The system MUST assign each created task an identifier generated with `crypto.randomUUID()` (C-011).
- **FR-007**: The system MUST assign each task's creation time automatically, as produced by `new Date().toISOString()` (C-021).
- **FR-008**: The system MUST set the status of every newly created task to Pending.
- **FR-009**: Values a consumer supplies for identifier, creation timestamp or status MUST NOT be accepted. A create request containing any of them MUST be rejected as described in FR-021.
- **FR-021**: The system MUST reject a create request that contains any field other than the title, with a client-error response (FR-011), and MUST NOT create or persist a task (C-016).
- **FR-022**: Within the single application instance, concurrent create requests MUST NOT break the rules above: of several concurrent requests with the same trimmed title at most one succeeds, and every request that returns success is saved (C-017).
- **FR-010**: On successful creation, the system MUST return a success response containing the created task's identifier, title, creation timestamp and status.

**Validation feedback and failures**

- **FR-011**: When a create request is invalid, the system MUST return a client-error response with a message that names the problem input and the rule it broke (for example, "title is required" or "title must be 200 characters or fewer").
- **FR-012**: An invalid create request MUST NOT create or persist a task.
- **FR-013**: If a task cannot be saved to the local JSON file, the system MUST return an error response and MUST NOT return a success response. The unsaved task MUST NOT appear in later list results.

**Task listing**

- **FR-014**: The system MUST let an API consumer retrieve the list of saved tasks through the REST API. All consumers share one task collection (C-023).
- **FR-015**: Each task in the list MUST include its identifier, title, creation timestamp and status.
- **FR-016**: The list MUST be ordered newest first, meaning the reverse of the order in which the tasks were created. The order MUST be the same on every request, including after a restart (C-013).
- **FR-017**: When no tasks have been created, the system MUST return a success response containing an empty collection.

**Persistence**

- **FR-018**: The system MUST save every created task to the local JSON file, and MUST return a success response only after the file write has succeeded. In-memory state changes only after the write succeeds (C-036).
- **FR-019**: Saved tasks MUST remain available, with unchanged details, after the service restarts.
- **FR-023**: If the JSON storage file does not exist when the application starts, the system MUST create it during startup with an empty array (`[]`), creating its parent folder if that is missing (C-018).
- **FR-024**: If the JSON storage file exists but is unreadable, is not valid JSON, has a root value that is not an array, or breaks any rule in FR-025, application startup MUST fail, and the file MUST NOT be reset, repaired, partially loaded or overwritten (C-019).
- **FR-025**: At startup, every saved entry MUST satisfy all of these rules, or the file is invalid and FR-024 applies (C-024):
  1. The entry is a JSON object with exactly four properties: `id`, `title`, `createdAt` and `status`.
  2. `id` is a non-empty string.
  3. `title` is a string with no leading or trailing whitespace and a `.length` of 1 to 200.
  4. `createdAt` passes basic ISO timestamp validation: it is a string in the form `YYYY-MM-DDTHH:mm:ss.sssZ` that JavaScript can parse as a date. No further calendar checks are made.
  5. `status` is exactly `"Pending"`.
  6. No two entries share an `id`.
  7. No two entries share a `title` (exact, case-sensitive comparison).
- **FR-032**: The JSON storage file MUST be `./data/tasks.json` by default. If the environment variable `TASKFLOW_DATA_FILE` is set to a non-empty value, the system MUST use that path instead. FR-018, FR-019 and FR-023 to FR-025 apply to whichever path is used (C-037).

**Scope boundary**

- **FR-020**: This feature MUST NOT provide operations to update, complete or delete tasks. Requests to unknown routes, or with unsupported methods, receive Fastify's default 404 response (C-035).

### Constraints (Confirmed Project Decisions)

Confirmed by the project owner. How they are applied is decided in the planning phase.

- **C-001**: Application name: TaskFlow.
- **C-002**: Interface: REST API. No frontend, browser-based interface or CLI.
- **C-003**: Runtime: Node.js, using the installed Node.js 24 (C-034).
- **C-004**: Language: TypeScript.
- **C-005**: Web framework: Fastify.
- **C-006**: Storage: a local JSON file. No database.
- **C-007**: Titles are trimmed before validation.
- **C-008**: Missing, non-text, blank and whitespace-only titles are rejected.
- **C-009**: Titles of up to 200 characters after trimming are accepted; longer titles are rejected.
- **C-010**: New tasks have the status Pending.
- **C-011**: Identifiers are generated with `crypto.randomUUID()`.
- **C-012**: The creation timestamp is assigned by the system.
- **C-013**: Task ordering: newest first, as the reverse of creation order, and the same on every request.
- **C-014**: Saved tasks persist across service restarts.
- **C-015**: Task titles must be unique among saved tasks, using exact, case-sensitive comparison after trimming. Duplicates receive 409 Conflict.
- **C-016** (OD-1): Create requests containing any field other than the title are rejected with a client-error response.
- **C-017** (OD-3): Concurrent create requests within the single instance cannot create duplicate titles or lose a successful create.
- **C-018** (OD-4): A missing storage file is created at startup with an empty array (`[]`).
- **C-019** (OD-5): An unreadable or invalid storage file makes startup fail; the file is never reset, repaired, partially loaded or overwritten.
- **C-020** (OD-6): Exactly one running TaskFlow instance is supported.
- **C-021** (OD-7): Creation timestamps are produced by `new Date().toISOString()` (ISO 8601, UTC).
- **C-022** (OD-8, revised 2026-12-21): Title length is JavaScript's `.length` after trimming, which counts UTF-16 code units. Grapheme-cluster counting is out of scope.
- **C-023** (OD-9): All API consumers share one task collection. No identity, authentication or ownership.
- **C-024** (OD-5 clarification, revised 2026-12-21): Saved entries are validated with the rules in FR-025. Timestamps get basic ISO format validation only.

The following constraints record the project owner's simplification decisions of 2026-12-21:

- **C-034**: Use the installed Node.js 24. Node is not upgraded.
- **C-035**: Unknown routes and unsupported HTTP methods use Fastify's default 404 behaviour. No custom 405 handling.
- **C-036**: Persistence is an ordinary file write. Success is reported only after the write succeeds, but fsync, atomic replacement, crash recovery and power-loss guarantees are out of scope.

The following constraint records the project owner's decision of 2026-12-22:

- **C-037**: The storage file is `./data/tasks.json` by default and can be overridden with the `TASKFLOW_DATA_FILE` environment variable.

### Key Entities

- **Task**: One item of work recorded through the API, saved with exactly four properties:
  - **Identifier** (`id`): generated with `crypto.randomUUID()`.
  - **Title** (`title`): supplied by the consumer, saved trimmed, 1-200 characters by `.length`, unique (case-sensitive).
  - **Creation timestamp** (`createdAt`): assigned with `toISOString()`.
  - **Status** (`status`): always `"Pending"` in this feature.
- **Task collection**: All saved tasks, kept in one local JSON file (`./data/tasks.json` or `TASKFLOW_DATA_FILE`) as an array in creation order and shared by all consumers. A missing file is created with `[]` at startup; an invalid file makes startup fail and is left unchanged.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In testing, 100% of valid create requests return a success response containing an identifier, the trimmed title, a creation timestamp and the status Pending.
- **SC-002**: In testing, 100% of invalid create requests (missing, non-text, empty, whitespace-only or over-long title, malformed body, unsupported fields) return a client-error response whose message names the problem, and the number of saved tasks is unchanged.
- **SC-003**: Using ASCII titles, a title of exactly 200 characters after trimming is accepted and one of 201 characters is rejected.
- **SC-004**: Across every task created during testing, no two tasks share an identifier.
- **SC-005**: After tasks are created and the service is restarted, the list returns exactly the same tasks with identical details. Zero tasks are lost.
- **SC-006**: When a storage write failure is simulated during creation, no affected request returns success, and the task is absent from the next list response.
- **SC-007**: When no tasks have been created, the list request returns a success response with an empty collection.
- **SC-008**: The API offers no operation to update, complete or delete a task.
- **SC-009**: With tasks created one after another, the list shows the most recently created task first and the earliest last.
- **SC-010**: After "Buy groceries" has been created, create requests titled "Buy groceries" or "  Buy groceries  " return 409 and leave the list unchanged, while "buy groceries" (different case) is accepted.

## Assumptions

- **A-1 Title is the only consumer input**: Descriptions, due dates, priorities, tags, search, filtering and pagination are out of scope.
- **A-2 Out of scope**: Updating, completing and deleting tasks; authentication, authorization and user management; any UI, CLI or frontend; databases; Docker, cloud or production deployment; file locks, queues or other explicit concurrency mechanisms (FR-022 is met within the single Node.js process); native modules or platform-specific filesystem code; fsync, directory synchronization, power-loss guarantees, fail-stop or custom recovery; platform/filesystem compatibility rules; custom 405 handling.
- **A-3 API contract details**: Endpoint paths, response body shapes and error codes are defined in the planning phase. The owner has approved `POST /tasks` (201 with the task), `GET /tasks` (200 with `{"tasks": [...]}`), and error responses shaped `{"error": {"code", "message"}}`.

## Open Decisions

All decisions are resolved or deferred.

| ID | Question | Owner decision | Recorded in | Status |
|------|------|------|------|------|
| OD-1 | Are unexpected client-supplied fields ignored or rejected? | Rejected. | C-016, FR-009, FR-021 | Resolved |
| OD-2 | Can a task identifier ever be reused? | Deferred. No deletion exists in this feature, so every saved task keeps its identifier. | C-011, FR-006 | Deferred |
| OD-3 | How are concurrent create requests handled? | Safely, within the single instance. | C-017, FR-022 | Resolved |
| OD-4 | How is a missing JSON file handled? | Created at startup with `[]`. | C-018, FR-023 | Resolved |
| OD-5 | How is a corrupted or invalid JSON file handled? | Startup fails; file left unchanged. Entries validated by FR-025. | C-019, C-024, FR-024, FR-025 | Resolved |
| OD-6 | Single service instance? | Yes. | C-020 | Resolved |
| OD-7 | Timestamp format? | `toISOString()`, ISO 8601 UTC. | C-021, FR-007 | Resolved |
| OD-8 | How are characters counted for the 200 limit? | JavaScript `.length` (UTF-16 code units), after trimming. Revised 2026-12-21. | C-022, FR-004 | Resolved |
| OD-9 | One shared collection, no authentication? | Yes. | C-023, FR-014 | Resolved |
