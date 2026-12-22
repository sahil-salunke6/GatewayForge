# Feature Specification: Create and List Tasks

**Feature Branch**: `001-task-create-list`

**Created**: 2026-12-21

**Status**: Approved by the project owner on 2026-12-21 as the final requirements baseline (plan.md D-4). Rewritten 2026-12-21 against the confirmed project decisions; Open Decisions OD-1 to OD-9 reviewed by the project owner on 2026-12-21: eight resolved, one explicitly deferred.

**Amendment (2026-12-21, remediation round)**: The spec was amended to record the project owner's remediation decisions on the `/speckit-analyze` findings D1, F1, C1, A1, D2, A2 and A3 and the additional findings N2, N3 and N6. These are constraints C-025 to C-033, requirements FR-026 to FR-031, amended FR-007, FR-013, FR-018, FR-023 and FR-025.4, acceptance scenarios US1-10, US1-11, US2-9 to US2-11 and US3-11 to US3-13, and success criteria SC-011 and SC-012. The project owner must approve the amended spec again before implementation starts (Constitution Principle I). OD-10 and OD-11 are **Proposed** and await the owner's confirmation.

**Input**: User description: "Create a simple task management application. Users should be able to create a task by providing a title and view a list of all tasks they have created. Each task should have a unique identifier, a title, a creation date and a status. Newly created tasks should have a Pending status. The application should provide clear feedback when a task is created successfully or when invalid input is provided. For this initial feature, focus only on creating and listing tasks. Updating, completing and deleting tasks are outside the scope of this feature."

## User Scenarios & Testing *(mandatory)*

TaskFlow is a backend REST API. It has no graphical interface and no command-line interface. Its consumers are client applications and other calling systems that send HTTP requests and read the responses.

### User Story 1 - Create a Task (Priority: P1)

An API consumer submits a request to create a task, sending a title. TaskFlow trims the title, validates it, checks that no saved task already has the same title, assigns a unique identifier, records the creation date and time, sets the status to Pending, saves the task to the local JSON file, and returns a success response containing the full details of the created task.

**Why this priority**: Creating tasks is the core capability. Without it there is nothing to list or persist.

**Independent Test**: Send a create request with a valid title and check that the response indicates success and contains an identifier, the trimmed title, a creation timestamp and the status Pending.

**Acceptance Scenarios**:

1. **Given** the service is running, **When** a consumer submits a create request with the title "Buy groceries", **Then** the response indicates the task was created and contains a system-assigned identifier, the title "Buy groceries", a system-assigned creation timestamp in ISO 8601 UTC format (for example `2026-12-21T10:15:30.123Z`), and the status Pending.
2. **Given** the service is running, **When** a consumer submits a create request with the title "  Call the bank  ", **Then** the task is created and stored with the title "Call the bank", and the response shows the trimmed title.
3. **Given** a task titled "Buy groceries" already exists, **When** a consumer submits another create request with the title "Buy groceries" or "  Buy groceries  ", **Then** the request is rejected with a client-error response whose message states that a task with that title already exists, no task is created or persisted, and the task list is exactly the same as before the request.
4. **Given** the service is running, **When** a consumer submits a create request whose trimmed title is exactly 200 characters long, **Then** the task is created.
5. **Given** the service is running, **When** a consumer submits a create request that also includes its own identifier, creation timestamp or status, **Then** the request is rejected with a client-error response, no task is created or persisted, and the task list is exactly the same as before the request.
6. **Given** the local JSON file cannot be written, **When** a consumer submits a valid create request, **Then** the response is an error response, not a success response, and the task does not appear in later list results.
7. **Given** no task titled "Write report" exists, **When** two consumers submit create requests titled "Write report" concurrently, **Then** exactly one request succeeds, the other is rejected with a client-error response stating that a task with that title already exists, and the task list contains exactly one task titled "Write report".
8. **Given** the service is running, **When** several create requests with different titles are submitted concurrently, **Then** every request that returns a success response is saved and appears in later list results, no saved task is lost, and no two saved tasks share an identifier.
9. **Given** the service is running, **When** a consumer submits a create request whose trimmed title consists of exactly 200 visible characters (grapheme clusters), some of which are made of more than one code point (for example "👍🏽", or "e" followed by a combining acute accent), **Then** the task is created.
10. **Given** the service is running, **When** a consumer submits a valid create request and the service cannot determine whether the task was durably saved (for example, the stored file was replaced but confirming that the replacement is durable failed), **Then**:
    - the response is an error response with code `STORAGE_OUTCOME_UNKNOWN` stating that the task may or may not have been saved, and never a success response;
    - the service stops accepting requests, and every create request waiting behind it and every new request receives a service-unavailable error (`SERVICE_UNAVAILABLE`);
    - list requests that were already running may finish, returning only tasks whose saves were confirmed;
    - the process exits with code 1 within five seconds;
    - after a restart, the storage file is valid and contains every previously confirmed task, either with or without the uncertain task (C-027, FR-026).
11. **Given** the storage file has permissions, ownership or access-control entries set by an operator, **When** a task is created successfully, **Then** the storage file has the same permissions, ownership and access-control entries afterward. **Given** those cannot be reproduced, **When** a task is created, **Then** the request fails with an error response, the stored file is not replaced, and no success response is sent (C-030, FR-029).

---

### User Story 2 - Receive Clear Validation Feedback (Priority: P1)

An API consumer submits a create request with an invalid title. TaskFlow rejects the request without creating or saving a task. It returns an error response that tells the consumer which input was wrong and which rule it broke.

**Why this priority**: Validation protects stored data, and the feature description requires clear feedback on invalid input.

**Independent Test**: Send each kind of invalid create request listed below, then check that each returns an error response naming the problem and that the task list is unchanged afterward.

**Acceptance Scenarios**:

1. **Given** the service is running, **When** a consumer submits a create request with no title, **Then** the response indicates the request was invalid, the message states that a title is required, and no task is created.
2. **Given** the service is running, **When** a consumer submits a create request with an empty title or a title made only of whitespace, **Then** the response indicates the request was invalid, the message states that a title is required, and no task is created.
3. **Given** the service is running, **When** a consumer submits a create request whose trimmed title is 201 characters long, **Then** the response indicates the request was invalid, the message states that the title must be 200 characters or fewer, and no task is created.
4. **Given** the service is running, **When** a consumer submits a create request in which the title is not text (for example a number, a list, or null), **Then** the response indicates the request was invalid, the message states that the title must be text, and no task is created.
5. **Given** the service is running, **When** a consumer submits a create request whose body cannot be read as a valid request, **Then** the response indicates the request was invalid and no task is created. The message depends on the case (C-032, FR-030):
   - The request has no body at all, or its body is valid JSON that is not an object (for example `null`, `[]` or `"x"`): the message states that the request body must be a JSON object.
   - The request declares JSON content but its body is empty, is not valid JSON syntax, or has a declared length that does not match the body: the message explains that the request body is malformed.
6. **Given** any rejected create request, **When** the consumer then lists the tasks, **Then** the list is exactly the same as before the rejected request.
7. **Given** the service is running, **When** a consumer submits a create request containing a valid title and any other field (for example `priority`), **Then** the response indicates the request was invalid, the message identifies the unsupported field, and no task is created.
8. **Given** the service is running, **When** a consumer submits a create request whose trimmed title consists of 201 visible characters (grapheme clusters), **Then** the response indicates the request was invalid, the message states that the title must be 200 characters or fewer, and no task is created.
9. **Given** the service is running, **When** a consumer submits a JSON create request body containing a prototype-pollution key, **Then** the request is treated as malformed JSON: the response indicates the request was invalid, the message explains that the request body is malformed, no task is created, and no shared object state is changed. This applies at any nesting depth and however the key is escaped, and even when the body also contains a valid title. A prototype-pollution key is either a `__proto__` key, or a `constructor` key whose value is an object with its own `prototype` key (C-032, FR-030).
10. **Given** the service is running, **When** a consumer submits a create request whose body is larger than 1 MiB (1,048,576 bytes), **Then** the response indicates the body is too large and no task is created. A body of exactly 1,048,576 bytes is not rejected for its size (C-033, FR-031).
11. **Given** the service is running, **When** a consumer submits a create request that carries a body but declares no content type, or declares a content type other than JSON, **Then** the response indicates an unsupported content type and no task is created (C-032, FR-030).

---

### User Story 3 - List Tasks (Priority: P2)

An API consumer requests the list of tasks. TaskFlow returns the saved tasks, each with its identifier, title, creation timestamp and status, with the most recently created task first. Tasks created before the service restarted are included.

**Why this priority**: Listing is how consumers read stored data. It depends on tasks existing, so it ranks after creation and validation.

**Independent Test**: Send a list request when no tasks have been created, then create several tasks one after another, restart the service, and list again. The first response is an empty collection; the second contains every created task with unchanged details, most recently created first.

**Acceptance Scenarios**:

1. **Given** no tasks have been created, **When** a consumer requests the task list, **Then** the response indicates success and contains an empty collection, not an error and not a missing value.
2. **Given** three tasks have been created, **When** a consumer requests the task list, **Then** the response contains exactly those three tasks, each with its identifier, title, creation timestamp and status.
3. **Given** tasks "A", "B" and "C" were created in that order, each create request completing before the next was sent, **When** a consumer requests the task list, **Then** the tasks are listed newest first: "C", then "B", then "A".
4. **Given** a task has just been created successfully, **When** a consumer requests the task list, **Then** the new task is included and appears first.
5. **Given** tasks were created and the service was then stopped and restarted, **When** a consumer requests the task list, **Then** every previously created task is returned with the same identifier, title, creation timestamp and status, still ordered newest first.
6. **Given** one client application has created a task, **When** a different client application requests the task list, **Then** that task is included. All consumers see the same, single task collection.
7. **Given** the JSON storage file does not exist, **When** the service is started, **Then** startup completes, the storage file exists and contains an empty array (`[]`) before any request is made, and a subsequent list request returns a success response with an empty collection.
8. **Given** the JSON storage file exists but is unreadable, or is invalid in any of these ways: (a) its content is not valid JSON syntax, (b) its root value is not an array, or (c) the array contains an entry, or entries, that violate the saved-task validation rules (C-024, FR-025), **When** the service is started, **Then** startup fails, and the file is left unchanged: it is not reset, repaired, partially loaded or overwritten.
9. **Given** two or more saved tasks have identical creation timestamps (for example because they were created concurrently), **When** a consumer requests the task list repeatedly, including after a restart, **Then** those tasks appear in the same relative order in every response, and all other tasks remain ordered newest first.
10. **Given** the JSON storage file is a valid JSON array in which at least one saved entry violates a saved-task validation rule (C-024, FR-025), for example: an entry with a property other than `id`, `title`, `createdAt` and `status`, or missing one of them; an `id` that is not a string or is an empty string; a `title` that is not text, is empty, has leading or trailing whitespace, or has more than 200 grapheme clusters; a `createdAt` that is not in the canonical four-digit-year UTC form of C-021 (for example a date only, no milliseconds, a `+00:00` offset, an impossible date such as `2026-02-30T00:00:00.000Z` or `2026-13-01T00:00:00.000Z`, or an expanded-year form such as `+010000-01-01T00:00:00.000Z`); a `status` other than exactly `"Pending"`; an entry that is not an object (for example `null`, a number, a string or an array); or two entries with the same `id` or the same `title`, **When** the service is started, **Then** startup fails, no task from the file is served, and the file is left unchanged: it is not reset, repaired, partially loaded or overwritten.
11. **Given** the JSON storage file does not exist, **When** the service is started and is interrupted at any point during startup (for example by a crash or power loss), **Then** on the next start the storage file either does not exist, in which case it is created as in US3-7, or contains exactly an empty array (`[]`). It is never empty or partly written. **Given** a storage file appears while the service is creating one, **When** startup continues, **Then** the existing file is never overwritten; it is validated as in US3-8 and US3-10 (C-029, FR-023).
12. **Given** the service is started on an unsupported platform, or with the storage file on an unsupported filesystem (C-026), **When** startup runs, **Then** startup fails with a message naming the unsupported platform or filesystem, no request is accepted, and the storage file is left unchanged (FR-028).
13. **Given** a valid storage file exists, **When** the service is started, **Then** the file's contents and its directory entry are made durable before the service accepts any request. If that cannot be done, startup fails and the file is left unchanged (C-028, FR-027).

---

### Edge Cases

- **Title of exactly 200 characters after trimming**: Accepted.
- **Title of 201 or more characters after trimming**: Rejected. Length is always measured after trimming.
- **Untrimmed length over 200, trimmed length 200 or fewer**: Accepted, because only the trimmed title is validated.
- **Duplicate titles**: Rejected. A create request whose title, after leading and trailing whitespace is trimmed, exactly matches the title of an existing saved task is rejected with a client-error response, and no task is created or persisted. The comparison is exact and is not case-insensitive, so titles that differ only in letter case are not duplicates.
- **Non-ASCII text, symbols and emoji in titles**: No confirmed rule rejects them. Each visible character (grapheme cluster), as segmented by JavaScript `Intl.Segmenter`, counts as one character toward the 200-character limit, measured after trimming (C-022). An emoji with a skin-tone modifier, or a letter followed by a combining accent, counts as one character.
- **Unsupported fields in a create request** (any field other than the title, including a consumer-supplied identifier, creation timestamp or status): The request is rejected with a client-error response and no task is created (C-016).
- **Storage write failure during creation**: The response is an error response, not success, and the task does not appear in later list results.
- **Concurrent create requests**: Handled safely within the single supported application instance. Of several concurrent create requests with the same trimmed title, at most one succeeds; every successful create is saved (C-017, C-020).
- **Missing storage file**: Created and initialized with an empty array (`[]`) during application startup (C-018).
- **Unreadable or invalid storage file**: The file is invalid: its content is not valid JSON syntax, its root value is not an array, or the array violates the saved-task validation rules (C-024, FR-025). Application startup fails, and the original file remains unchanged: it is not reset, repaired, partially loaded or overwritten (C-019).
- **Invalid saved task entries**: A single saved entry that breaks any saved-task validation rule (extra or missing property, empty or non-string `id`, untrimmed, empty or over-length `title`, invalid `createdAt`, `status` other than `"Pending"`), or two entries sharing an `id` or a `title`, makes the whole file invalid. Startup fails; valid entries are not loaded on their own (C-024, FR-025).
- **Tasks with identical creation timestamps**: Listed in a deterministic order: the same relative order on every list request (C-013, FR-016).
- **Identifier reuse after a task is removed**: Not covered. Permanent prevention of identifier reuse is deferred (OD-2), and task deletion is outside this feature's scope.
- **Requests to update, complete or delete a task**: Not supported. No such operation is offered.
- **Save outcome cannot be determined** (for example, the stored file was replaced but confirming its durability failed): The request receives `STORAGE_OUTCOME_UNKNOWN`, not success. The service stops, and every queued or new request receives `SERVICE_UNAVAILABLE`. The process exits with code 1 within five seconds. After a restart the file holds the previously confirmed tasks, with or without the uncertain task (C-027, FR-026). This is the only case in which an error response does not guarantee that the task is absent from later list results (FR-013).
- **Prototype-pollution keys in a request body**: Treated as malformed JSON (C-032, FR-030). `{"constructor": 1}` is not a prototype-pollution key. It is an ordinary unsupported field (FR-021).
- **Request body exactly 1 MiB or larger**: A body of 1,048,576 bytes is accepted for size and then validated normally. A larger body is rejected as too large (C-033, FR-031).
- **Missing storage file and a crash during first start**: The file is either absent or a complete `[]` afterward, never partial (C-029).
- **Operator-set permissions or access-control entries on the storage file**: Preserved on every save. If they cannot be preserved, the save fails without replacing the file (C-030, FR-029).
- **Unsupported platform or filesystem** (for example macOS, a network share, tmpfs, ReFS or exFAT): Startup fails, and no weaker storage mode is used (C-026, FR-028).
- **Clock outside years 0000–9999** (for example a clock set to year 10000): `toISOString()` would produce an expanded-year form, so the create fails with an error response before anything is saved (C-021).

## Requirements *(mandatory)*

### Functional Requirements

**Task creation**

- **FR-001**: The system MUST let an API consumer create a task by submitting a title through the REST API.
- **FR-002**: The system MUST remove leading and trailing whitespace from the title before validating and storing it.
- **FR-003**: The system MUST reject a create request whose title is missing, is not text, is empty, or contains only whitespace.
- **FR-004**: The system MUST accept a title of 1 to 200 characters after trimming, including exactly 200, and MUST reject a title longer than 200 characters after trimming. Characters MUST be counted as visible characters (grapheme clusters), as segmented by JavaScript `Intl.Segmenter`, after trimming (C-022).
- **FR-005**: The system MUST reject a create request whose title, after leading and trailing whitespace has been trimmed, exactly matches the title of an existing saved task. The comparison MUST be exact (not case-insensitive). The rejection MUST be a client-error response whose message states that a task with that title already exists, and a rejected duplicate-title request MUST NOT create or persist a task.
- **FR-006**: The system MUST assign each successfully created task an identifier that is unique among the currently saved tasks. This feature does not guarantee that an identifier is never reused; permanent prevention of identifier reuse is explicitly deferred (OD-2, C-011).
- **FR-007**: The system MUST assign the creation date and time of each task automatically, in the canonical four-digit-year ISO 8601 UTC form `YYYY-MM-DDTHH:mm:ss.sssZ` produced by JavaScript `new Date().toISOString()` (C-021). If the generated value is not in that form (an expanded-year value), the create MUST fail with an error response before anything is saved, and the task MUST NOT be created.
- **FR-008**: The system MUST set the status of every newly created task to Pending.
- **FR-009**: Values a consumer supplies for identifier, creation timestamp or status MUST NOT be accepted as the created task's values. A create request containing any of them MUST be rejected as described in FR-021.
- **FR-021**: The system MUST reject a create request that contains any field other than the title, with a client-error response (FR-011). Such a request MUST NOT create or persist a task (C-016).
- **FR-022**: The system MUST handle concurrent create requests safely within the single supported application instance (C-020). Duplicate-title validation (FR-005) and persistence (FR-018) MUST be protected against race conditions: of several concurrent create requests with the same trimmed title, at most one MUST succeed; every create request that returns a success response MUST be saved; and concurrent requests MUST NOT cause a saved task to be lost or two saved tasks to share an identifier (C-017). Multi-instance operation and distributed locking are not required.
- **FR-010**: On successful creation, the system MUST return a success response containing the created task's identifier, title, creation timestamp and status.

**Validation feedback and failures**

- **FR-011**: When a create request is invalid, the system MUST return a client-error response with a message that names the problem input and the rule it broke (for example, "title is required" or "title must be 200 characters or fewer").
- **FR-012**: An invalid create request MUST NOT create or persist a task.
- **FR-013**: If a task cannot be saved to the local JSON file, the system MUST return an error response and MUST NOT return a success response. The unsaved task MUST NOT appear in later list results. The only exception is FR-026: when the save outcome cannot be determined, the response is `STORAGE_OUTCOME_UNKNOWN`, and the task may or may not appear after a restart.

**Task listing**

- **FR-014**: The system MUST let an API consumer retrieve the list of saved tasks through the REST API. All API consumers share one task collection; the list returns every saved task regardless of which consumer created it (C-023).
- **FR-015**: Each task in the list MUST include its identifier, title, creation timestamp and status.
- **FR-016**: The list MUST be ordered newest first: the most recently created task MUST appear first, and the earliest created task MUST appear last. The ordering MUST be deterministic, including for tasks created concurrently and for tasks whose creation timestamps are identical: for the same saved tasks, every list request, including after a restart, MUST return them in the same order (C-013).
- **FR-017**: When no tasks have been created, the system MUST return a success response containing an empty collection.

**Persistence**

- **FR-018**: The system MUST save every successfully created task to a local JSON file, and MUST make both the new file contents and the replacement of the stored file durable, before returning the success response. The system MUST NOT return a success response for a save whose durability has not been confirmed (C-025).
- **FR-019**: Saved tasks MUST remain available, with unchanged details, after the service restarts.
- **FR-023**: If the JSON storage file does not exist when the application starts, the system MUST create it during application startup and initialize it with an empty array (`[]`) (C-018). The creation MUST be crash-safe and durable: an interruption at any point leaves the file either absent or containing exactly `[]`, and a file that exists or appears during startup MUST NOT be overwritten (C-029).
- **FR-024**: If the JSON storage file exists but is unreadable, or is invalid, application startup MUST fail. The file is invalid when its content is not valid JSON syntax, its root value is not an array, or the array violates any saved-task validation rule in FR-025. In every such case the original file MUST remain unchanged: the system MUST NOT reset, repair, partially load or overwrite it (C-019).
- **FR-025**: At startup, every entry in the saved task collection MUST satisfy all of the following saved-task validation rules; if any entry, or the collection as a whole, violates any of them, the file is invalid and FR-024 applies (C-024):
  1. The entry MUST be a JSON object (not `null`, a number, a string, a boolean or an array) with exactly four properties: `id`, `title`, `createdAt` and `status`. Any additional property makes the entry invalid, including a property named `__proto__`.
  2. `id` MUST be a non-empty string.
  3. `title` MUST be non-empty text that is already trimmed (no leading or trailing whitespace) and contains 1-200 grapheme clusters as counted by JavaScript `Intl.Segmenter` (C-022).
  4. `createdAt` MUST be a string in the canonical four-digit-year UTC form `YYYY-MM-DDTHH:mm:ss.sssZ` that `toISOString()` produces (C-021). It MUST denote a real instant, and converting it to a date and back with `toISOString()` MUST give the identical string. Expanded-year forms (`+YYYYYY-…` or `-YYYYYY-…`) are invalid.
  5. `status` MUST be exactly `"Pending"`.
  6. `id` values MUST be unique across the collection.
  7. `title` values MUST be unique across the collection, using the exact, case-sensitive comparison after trimming defined in C-015 and FR-005.

**Durability, failure handling and platform** (remediation round, 2026-12-21)

- **FR-026**: If the system cannot determine whether a create request's save was durably completed, because the stored file may already have been replaced but durability could not be confirmed, or because the outcome of the replacement cannot be classified, the system MUST fail stop (C-027):
  1. It MUST answer the triggering request with an error response whose code is `STORAGE_OUTCOME_UNKNOWN` and whose message states that the task may or may not have been saved. It MUST NOT send a success response.
  2. It MUST NOT add the uncertain task to the tasks it serves.
  3. It MUST stop accepting requests. Every create request queued behind the triggering request, and every request that arrives afterward, MUST receive an error response with code `SERVICE_UNAVAILABLE` and MUST NOT touch storage.
  4. List requests that were already executing MAY finish, returning only tasks whose saves were confirmed.
  5. The process MUST exit with code 1 no later than five seconds after the failure is detected.
- **FR-027**: At startup, after the storage file has been validated (FR-024, FR-025) and before any request is accepted, the system MUST make the file's contents and its directory entry durable. If this fails, startup MUST fail. The file's contents MUST NOT be changed (C-028).
- **FR-028**: At startup, before reading or creating the storage file, the system MUST verify that it runs on a supported platform and that the storage file's directory is on a supported filesystem (C-026). Otherwise startup MUST fail with a message naming the unsupported platform or filesystem, and the storage file MUST NOT be created or changed.
- **FR-029**: When the system replaces the storage file to save a task, the new file MUST have the same permissions, ownership and access-control entries as the file it replaces. If they cannot be reproduced, the save MUST fail as a storage write failure (FR-013) before the stored file is replaced. At startup the system MUST check that it can reproduce them. If it cannot, startup MUST fail and the file MUST be left unchanged (C-030).
- **FR-030**: Create request bodies MUST be classified as follows (C-032):
  1. No body at all, or a body that is valid JSON but not an object: a client error stating that the request body must be a JSON object.
  2. A declared JSON body that is empty, is not valid JSON syntax, does not match its declared length, or contains a prototype-pollution key at any depth: a client error stating that the request body is malformed.
  3. A body without a declared content type, or with a content type other than JSON: an unsupported-content-type client error.

  The JSON parser's prototype-pollution protections MUST remain enabled.
- **FR-031**: The system MUST reject a create request body larger than 1,048,576 bytes (1 MiB) with a body-too-large client error, without creating a task. A body of 1,048,576 bytes or fewer MUST NOT be rejected for its size (C-033).

**Scope boundary**

- **FR-020**: This feature MUST NOT provide operations to update, complete or delete tasks.

### Constraints (Confirmed Project Decisions)

Confirmed by the project owner. Fixed for this feature. How they are applied (code structure, libraries, file layout, internal design) is decided in the planning phase.

- **C-001**: Application name: TaskFlow.
- **C-002**: Interface: REST API. No frontend, browser-based interface or CLI.
- **C-003**: Runtime: Node.js.
- **C-004**: Language: TypeScript.
- **C-005**: Web framework: Fastify.
- **C-006**: Storage: a local JSON file.
- **C-007**: Titles are trimmed before validation.
- **C-008**: Missing, non-text, blank and whitespace-only titles are rejected.
- **C-009**: Titles of up to 200 characters after trimming are accepted; titles exceeding 200 characters after trimming are rejected.
- **C-010**: New tasks have the status Pending.
- **C-011**: Each task receives a system-assigned identifier that is unique among the currently saved tasks. Permanent prevention of identifier reuse is explicitly deferred (OD-2).
- **C-012**: The creation timestamp is assigned by the system.
- **C-013**: Task ordering: newest first. The most recently created task appears first in the list. The ordering is deterministic, including for tasks created concurrently and tasks with identical creation timestamps.
- **C-014**: Saved tasks persist across service restarts.
- **C-015**: Task titles must be unique among saved tasks. A new task must be rejected if its trimmed title exactly matches the trimmed title of an existing saved task. Comparison is case-sensitive.

The following constraints record the project owner's decisions on OD-1 and OD-3 to OD-9 (2026-12-21), and the approved clarification of OD-5 (C-024). OD-2 was explicitly deferred and has no constraint.

- **C-016** (OD-1): Create requests containing unsupported fields (any field other than the title) are rejected with a client-error response. Consumer-supplied identifier, creation timestamp and status are never accepted as task values.
- **C-017** (OD-3): Concurrent create requests are handled safely within the single supported application instance. Duplicate-title validation and persistence are protected against race conditions. No multi-instance or distributed locking is required.
- **C-018** (OD-4): If the JSON storage file does not exist, TaskFlow creates it during application startup and initializes it with an empty array (`[]`).
- **C-019** (OD-5): If the existing JSON storage file is unreadable or invalid, application startup fails and the original file remains unchanged; it is never silently reset, repaired, partially loaded or overwritten. Invalid means: (a) invalid JSON syntax, (b) a root value that is not an array, or (c) an array that violates the saved-task validation rules in C-024.
- **C-020** (OD-6): Exactly one running TaskFlow application instance is supported. Multiple HTTP requests may execute concurrently within that instance.
- **C-021** (OD-7; refined by remediation decision A1, 2026-12-21): Creation timestamps are generated in ISO 8601 format in UTC, as produced by JavaScript `new Date().toISOString()`. Only the canonical four-digit-year form `YYYY-MM-DDTHH:mm:ss.sssZ` (years 0000–9999) is valid, whether generated or saved. Expanded-year forms (`+YYYYYY-…`, `-YYYYYY-…`), which `toISOString()` produces outside that range, are rejected.
- **C-022** (OD-8): Title length is counted in visible characters (grapheme clusters) using JavaScript `Intl.Segmenter`, after trimming leading and trailing whitespace. The 1-200 character limit (C-009) is unchanged.
- **C-023** (OD-9): All API consumers share one task collection. No consumer identity, authentication, task ownership or separate collections are introduced.
- **C-024** (OD-5 clarification, approved by the project owner on 2026-12-21): Strict saved-task validation. Every saved task entry must have exactly four properties, `id`, `title`, `createdAt` and `status`, with no additional properties; `id` must be a non-empty string; `title` must be non-empty text, already trimmed, containing 1-200 grapheme clusters counted with `Intl.Segmenter`; `createdAt` must be a valid ISO 8601 UTC timestamp in the canonical four-digit-year form of C-021 (expanded years rejected); `status` must be exactly `"Pending"`; `id` values must be unique across the collection; and `title` values must be unique across the collection using the exact, case-sensitive comparison after trimming (C-015). A violation makes the storage file invalid under C-019.

The following constraints record the project owner's remediation decisions of 2026-12-21, made on the `/speckit-analyze` findings (D1, F1, A1, D2, A2, A3, N2, N3, N6). How each is implemented is decided in `plan.md` and `research.md`.

- **C-025** (D1): **Strict durability.** A create is reported as successful only after the new task file contents, and the replacement of the stored file by them, have been made durable using the platform's documented durability mechanisms. Success is never reported for a save whose durability has not been confirmed.
- **C-026** (platforms):
  - **Supported:**
    - Linux x64 with glibc, at or above the Node.js 26 minimums (kernel 4.18, glibc 2.28), with the storage file on a local ext4, XFS or btrfs filesystem.
    - Windows x64: Windows 10 22H2, Windows 11 or Windows Server 2019 and later, with the storage file on a local NTFS volume.
  - **Not supported:** macOS, every other platform, and every other filesystem, including network filesystems, tmpfs, overlay container layers, FAT/exFAT and ReFS.
  - On an unsupported platform or filesystem, startup fails. No weaker storage mode is offered.
- **C-027** (D1 fail-stop): When the outcome or durability of a save cannot be determined:
  - the triggering request receives `500 STORAGE_OUTCOME_UNKNOWN`;
  - the service stops accepting requests, and queued and new requests receive `503 SERVICE_UNAVAILABLE`;
  - list requests already running may finish from confirmed state;
  - the process exits with code 1 within five seconds.
  
  The uncertain task may or may not be present after a restart. A replacement whose outcome cannot be classified by file identity is treated as uncertain.
- **C-028** (N3): **Startup flush.** Before accepting requests, the service makes the validated storage file and its directory entry durable.
- **C-029** (D2): **Crash-safe initialization.** A missing storage file is created atomically and durably. An interruption leaves it absent or containing exactly `[]`. An existing file is never overwritten.
- **C-030** (N6): **Permission preservation.** Replacing the storage file preserves its existing permissions, ownership and access-control entries (POSIX mode, owner and group, and ACLs on Linux; owner, group and DACL on Windows). If these cannot be reproduced exactly, the save fails before the file is replaced, and startup fails if this is known at startup. Inheriting permissions from the parent directory is not a substitute.
- **C-031** (physical verification): Physical power-loss verification on each supported platform is a release gate (SC-012). Success of the platform APIs in local tests is not evidence of durability.
- **C-032** (F1, A3): **Request body classification** is as in FR-030. Bodies containing prototype-pollution keys rejected by the secure JSON parser are malformed JSON. The parser's protections stay enabled.
- **C-033** (A2): The request body limit is exactly 1,048,576 bytes (1 MiB).

### Key Entities

- **Task**: One item of work recorded through the API. In the storage file, each task is saved as an entry with exactly four properties, `id`, `title`, `createdAt` and `status`, and every saved entry must satisfy the saved-task validation rules (C-024, FR-025).
  - **Identifier** (`id`): A non-empty string, unique among the currently saved tasks; assigned by the system. Permanent prevention of reuse is deferred (OD-2). No further identifier format is defined by this specification.
  - **Title** (`title`): Text supplied by the consumer and saved in trimmed form. It must contain 1-200 visible characters (grapheme clusters, C-022) after trimming. It must be unique among saved tasks; uniqueness uses exact, case-sensitive comparison after trimming (C-015).
  - **Creation timestamp** (`createdAt`): Date and time the task was created; assigned by the system in ISO 8601 UTC format (C-021).
  - **Status** (`status`): Lifecycle state. Every task created by this feature has the status Pending, saved as exactly `"Pending"`. Other statuses are left for future features.
  - Identifier, creation timestamp and status are never accepted from the consumer (C-016).
- **Task collection**: The saved tasks, kept in a single local JSON file. One collection is shared by all API consumers, with no ownership (C-023). It is what the list operation returns and what survives a restart. If the file is missing at startup it is created during startup containing `[]` (C-018); if it is unreadable or invalid (invalid JSON syntax, non-array root, or any violation of the saved-task validation rules), startup fails, no task is partially loaded, and the file remains unchanged (C-019, C-024). Every save is durable before it is acknowledged (C-025) and preserves the file's permissions and access-control entries (C-030). The file must be on a supported local filesystem (C-026).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In acceptance testing, 100% of valid create requests return a success response containing an identifier, the trimmed title, a creation timestamp and the status Pending.
- **SC-002**: In acceptance testing, 100% of invalid create requests (missing, non-text, empty, whitespace-only, over 200 characters, malformed body, unsupported fields) return a client-error response whose message names the problem input and the rule it broke. The number of saved tasks is the same before and after each such request.
- **SC-003**: Using titles made of ASCII characters, a title of exactly 200 characters after trimming is accepted, and a title of 201 characters after trimming is rejected, in 100% of test runs.
- **SC-004**: Across every task created during acceptance testing, no two tasks share an identifier.
- **SC-005**: After tasks are created and the service is restarted, the list returns exactly the same tasks with identical identifiers, titles, creation timestamps and statuses. Zero tasks are lost.
- **SC-006**: When a storage write failure is simulated during creation, 0% of affected requests return a success response, and the affected task is absent from the next list response.
- **SC-007**: When no tasks have been created, the list request returns a success response with an empty collection in 100% of test runs.
- **SC-008**: The API offers no operation to update, complete or delete a task.
- **SC-009**: In acceptance testing, with tasks created one after another, the list response shows the most recently created task first and the earliest created task last, in 100% of test runs.
- **SC-010**: In acceptance testing, after a task titled "Buy groceries" has been created and its create request has completed, 100% of create requests titled "Buy groceries" or "  Buy groceries  " return a client-error response whose message states that a task with that title already exists, and the task list is identical before and after each such request. A create request titled "buy groceries" (differing only in letter case) is not rejected as a duplicate.
- **SC-011**: In fault-injection testing on each supported platform, 100% of injected failures to confirm a save's durability, and 100% of replacement outcomes that cannot be classified, produce:
  - `STORAGE_OUTCOME_UNKNOWN` for the triggering request and zero success responses;
  - `SERVICE_UNAVAILABLE` for every queued or later request, with no further storage access;
  - process exit code 1 within five seconds;
  - a storage file that is valid at the next start (C-027, FR-026).
- **SC-012** (release gate, C-031): In the physical power-loss verification plan, power is cut at random points during create traffic and during first-start initialization, on each supported platform and storage configuration in the plan. Across all cycles:
  - zero tasks that received a success response are lost;
  - startup succeeds after every cycle;
  - no storage file is ever empty, partly written or invalid;
  - a deliberately weakened negative-control build loses acknowledged tasks, which shows the test can detect loss.

  Passing is evidence for the hardware tested, not a proof for all hardware.

## Assumptions

Only items that follow from the feature description or confirmed decisions are listed. Project-owner decisions on the former open questions are recorded under Open Decisions and in C-016 to C-024. Remediation decisions are recorded in C-025 to C-033.

- **A-1 Title is the only consumer input**: The feature description says a task is created "by providing a title". Descriptions, due dates, priorities, tags, search, filtering and pagination are out of scope.
- **A-2 Out of scope**: Updating, completing and deleting tasks (feature description), authentication and user management.
- **A-3 API contract details**: Endpoint paths, exact HTTP status codes, response body structure and identifier format are defined in the planning phase, following the behaviour in this specification.

## Open Decisions / Deferred Technical Decisions

All nine Open Decisions were reviewed by the project owner on 2026-12-21. OD-1 and OD-3 to OD-9 are **Resolved** and recorded as constraints C-016 to C-023 and in the requirements listed below. C-024 records the project owner's approved clarification of OD-5 (strict saved-task validation); it is not a new Open Decision. OD-2 is **Deferred**: it is not a requirement of this feature, and no answer is assumed beyond what is stated in its row. OD-10 and OD-11 came out of the 2026-12-21 remediation review. Each is **Proposed**: its proposed answer applies only once the project owner confirms it, and implementation of the affected behaviour waits for that confirmation.

| ID | Question | Owner decision | Recorded in | Status |
|------|------|------|------|------|
| OD-1 | Are unexpected consumer-supplied fields (including identifier, creation timestamp and status) ignored or rejected? | Rejected. A create request containing unsupported fields receives a client-error response. Consumer-supplied identifier, creation timestamp and status are never accepted as task values. | C-016, FR-009, FR-021, US1-5, US2-7, SC-002 | Resolved |
| OD-2 | Can a task identifier ever be reused? | Permanent prevention of identifier reuse is explicitly deferred. This feature guarantees only that identifiers are unique among the currently saved tasks. Task deletion is outside this feature's scope. | C-011, FR-006, FR-020, Key Entities | Deferred |
| OD-3 | How are concurrent create requests handled? | Safely, within the single supported application instance. Duplicate-title validation and persistence are protected against race conditions. No multi-instance or distributed locking. | C-017, FR-022, US1-7, US1-8 | Resolved |
| OD-4 | How is a missing JSON file handled (for example at first start)? | The file is created during application startup and initialized with an empty array (`[]`). | C-018, FR-023, US3-7 | Resolved |
| OD-5 | How is a corrupted or unreadable JSON file handled? | Application startup fails and the original file remains unchanged; it is never silently reset. This applies when the file is unreadable or invalid. Invalid means: invalid JSON syntax, a root value that is not an array, or an array that violates the strict saved-task validation rules approved as a clarification of this decision (C-024). The file is never reset, repaired, partially loaded or overwritten. | C-019, C-024, FR-024, FR-025, US3-8, US3-10 | Resolved |
| OD-6 | Does the application run as a single service instance? | Yes. One running TaskFlow instance is supported. Multiple HTTP requests may execute concurrently within it. | C-020, FR-022 | Resolved |
| OD-7 | Must creation timestamps use ISO 8601 in UTC? | Yes, as produced by JavaScript `new Date().toISOString()`. | C-021, FR-007, US1-1 | Resolved |
| OD-8 | How are Unicode characters counted against the 200-character title limit? | As visible characters (grapheme clusters) using JavaScript `Intl.Segmenter`, counted after trimming. The 1-200 limit is unchanged. | C-022, FR-004, US1-9, US2-8 | Resolved |
| OD-9 | Do all consumers share one task collection, without individual identity or authentication? | Yes. One shared collection. No consumer identity, authentication, task ownership or separate collections. | C-023, FR-014, US3-6, A-2 | Resolved |
| OD-10 | The storage file is a symbolic link, junction or other reparse point, or it has more than one hard link. Replacing it would replace the link itself or break the other links, so its metadata could not be preserved (C-030). | **Proposed**: startup fails with a message naming the condition, and the file is left unchanged. The operator must point `TASKFLOW_DATA_FILE` at the real file. | C-030, FR-029 | **Proposed — awaiting owner confirmation** |
| OD-11 | On Windows, a file's audit entries (SACL) can be read and written only with the `SeSecurityPrivilege` privilege, which a service account normally lacks. The service therefore cannot detect or preserve them. | **Proposed**: C-030 covers owner, group, DACL (including its protection and inheritance flags) and the mandatory integrity label. SACL audit entries are explicitly out of scope; the operator guide states this, and the limitation is recorded in plan.md. | C-030, FR-029 | **Proposed — awaiting owner confirmation** |

Remediation decisions of 2026-12-21. Finding IDs are those of the first `/speckit-analyze` report; N# are additional findings from the remediation review:

| Finding | Owner decision | Recorded in |
|---|---|---|
| D1 | Strict durability; native Windows implementation; Linux and Windows production platforms; fail-stop with exit 1 | C-025, C-026, C-027, C-031, FR-018, FR-026, FR-028, US1-10, US3-12, SC-011, SC-012 |
| F1 | Prototype-pollution inputs rejected by the secure JSON parser are malformed JSON; parser security preserved | C-032, FR-030, US2-9 |
| A1 | Canonical four-digit-year `toISOString()` timestamps; expanded years rejected | C-021, C-024, FR-007, FR-025.4, US3-10 |
| D2 | Crash-safe, atomic, durable initialization that never overwrites | C-029, FR-023, US3-11 |
| A2 | Explicit 1 MiB body limit | C-033, FR-031, US2-10 |
| A3 | Missing and malformed body classification | C-032, FR-030, US2-5, US2-11 |
| N2 | FR-013 exception for an unknown outcome | FR-013, FR-026 |
| N3 | Startup flush before listening | C-028, FR-027, US3-13 |
| N6 | Preserve permissions and ACLs | C-030, FR-029, US1-11 |

C1, U1, U2, P1, T1 and U3 concern tests and design only. They are addressed in `research.md`, `plan.md` and `tasks.md`, and change no requirement here.

Decision notes:

- **OD-2 (Deferred)**: Because this feature offers no deletion (FR-020), every task created through the API stays saved, so SC-004 remains valid. Whether an identifier may be reused after a task is removed is left for a future decision.
- **OD-4**: The "no tasks have been created" state in US3-1 and SC-007 is represented by a storage file containing `[]`.
- **OD-8**: SC-003 still uses ASCII titles; grapheme-cluster counting is covered by US1-9 and US2-8.
- **OD-9**: The feature description's "all tasks they have created" is read as all tasks in the one shared collection.
