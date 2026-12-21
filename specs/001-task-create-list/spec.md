# Feature Specification: Create and List Tasks

**Feature Branch**: `001-task-create-list`

**Created**: 2026-12-21

**Status**: Draft (rewritten 2026-12-21 against the confirmed project decisions; Open Decisions OD-1 to OD-9 reviewed by the project owner on 2026-12-21: eight resolved, one explicitly deferred)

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
5. **Given** the service is running, **When** a consumer submits a create request whose body cannot be read as a valid request (for example malformed or missing content), **Then** the response indicates the request was invalid, the message explains that the request body is malformed, and no task is created.
6. **Given** any rejected create request, **When** the consumer then lists the tasks, **Then** the list is exactly the same as before the rejected request.
7. **Given** the service is running, **When** a consumer submits a create request containing a valid title and any other field (for example `priority`), **Then** the response indicates the request was invalid, the message identifies the unsupported field, and no task is created.
8. **Given** the service is running, **When** a consumer submits a create request whose trimmed title consists of 201 visible characters (grapheme clusters), **Then** the response indicates the request was invalid, the message states that the title must be 200 characters or fewer, and no task is created.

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
10. **Given** the JSON storage file is a valid JSON array in which at least one saved entry violates a saved-task validation rule (C-024, FR-025), for example: an entry with a property other than `id`, `title`, `createdAt` and `status`, or missing one of them; an `id` that is not a string or is an empty string; a `title` that is not text, is empty, has leading or trailing whitespace, or has more than 200 grapheme clusters; a `createdAt` that is not a valid ISO 8601 UTC timestamp; a `status` other than exactly `"Pending"`; or two entries with the same `id` or the same `title`, **When** the service is started, **Then** startup fails, no task from the file is served, and the file is left unchanged: it is not reset, repaired, partially loaded or overwritten.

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

## Requirements *(mandatory)*

### Functional Requirements

**Task creation**

- **FR-001**: The system MUST let an API consumer create a task by submitting a title through the REST API.
- **FR-002**: The system MUST remove leading and trailing whitespace from the title before validating and storing it.
- **FR-003**: The system MUST reject a create request whose title is missing, is not text, is empty, or contains only whitespace.
- **FR-004**: The system MUST accept a title of 1 to 200 characters after trimming, including exactly 200, and MUST reject a title longer than 200 characters after trimming. Characters MUST be counted as visible characters (grapheme clusters), as segmented by JavaScript `Intl.Segmenter`, after trimming (C-022).
- **FR-005**: The system MUST reject a create request whose title, after leading and trailing whitespace has been trimmed, exactly matches the title of an existing saved task. The comparison MUST be exact (not case-insensitive). The rejection MUST be a client-error response whose message states that a task with that title already exists, and a rejected duplicate-title request MUST NOT create or persist a task.
- **FR-006**: The system MUST assign each successfully created task an identifier that is unique among the currently saved tasks. This feature does not guarantee that an identifier is never reused; permanent prevention of identifier reuse is explicitly deferred (OD-2, C-011).
- **FR-007**: The system MUST assign the creation date and time of each task automatically, in ISO 8601 format in UTC, as produced by JavaScript `new Date().toISOString()` (C-021).
- **FR-008**: The system MUST set the status of every newly created task to Pending.
- **FR-009**: Values a consumer supplies for identifier, creation timestamp or status MUST NOT be accepted as the created task's values. A create request containing any of them MUST be rejected as described in FR-021.
- **FR-021**: The system MUST reject a create request that contains any field other than the title, with a client-error response (FR-011). Such a request MUST NOT create or persist a task (C-016).
- **FR-022**: The system MUST handle concurrent create requests safely within the single supported application instance (C-020). Duplicate-title validation (FR-005) and persistence (FR-018) MUST be protected against race conditions: of several concurrent create requests with the same trimmed title, at most one MUST succeed; every create request that returns a success response MUST be saved; and concurrent requests MUST NOT cause a saved task to be lost or two saved tasks to share an identifier (C-017). Multi-instance operation and distributed locking are not required.
- **FR-010**: On successful creation, the system MUST return a success response containing the created task's identifier, title, creation timestamp and status.

**Validation feedback and failures**

- **FR-011**: When a create request is invalid, the system MUST return a client-error response with a message that names the problem input and the rule it broke (for example, "title is required" or "title must be 200 characters or fewer").
- **FR-012**: An invalid create request MUST NOT create or persist a task.
- **FR-013**: If a task cannot be saved to the local JSON file, the system MUST return an error response and MUST NOT return a success response. The unsaved task MUST NOT appear in later list results.

**Task listing**

- **FR-014**: The system MUST let an API consumer retrieve the list of saved tasks through the REST API. All API consumers share one task collection; the list returns every saved task regardless of which consumer created it (C-023).
- **FR-015**: Each task in the list MUST include its identifier, title, creation timestamp and status.
- **FR-016**: The list MUST be ordered newest first: the most recently created task MUST appear first, and the earliest created task MUST appear last. The ordering MUST be deterministic, including for tasks created concurrently and for tasks whose creation timestamps are identical: for the same saved tasks, every list request, including after a restart, MUST return them in the same order (C-013).
- **FR-017**: When no tasks have been created, the system MUST return a success response containing an empty collection.

**Persistence**

- **FR-018**: The system MUST save every successfully created task to a local JSON file before returning the success response.
- **FR-019**: Saved tasks MUST remain available, with unchanged details, after the service restarts.
- **FR-023**: If the JSON storage file does not exist when the application starts, the system MUST create it during application startup and initialize it with an empty array (`[]`) (C-018).
- **FR-024**: If the JSON storage file exists but is unreadable, or is invalid, application startup MUST fail. The file is invalid when its content is not valid JSON syntax, its root value is not an array, or the array violates any saved-task validation rule in FR-025. In every such case the original file MUST remain unchanged: the system MUST NOT reset, repair, partially load or overwrite it (C-019).
- **FR-025**: At startup, every entry in the saved task collection MUST satisfy all of the following saved-task validation rules; if any entry, or the collection as a whole, violates any of them, the file is invalid and FR-024 applies (C-024):
  1. The entry MUST have exactly four properties: `id`, `title`, `createdAt` and `status`. Any additional property makes the entry invalid.
  2. `id` MUST be a non-empty string.
  3. `title` MUST be non-empty text that is already trimmed (no leading or trailing whitespace) and contains 1-200 grapheme clusters as counted by JavaScript `Intl.Segmenter` (C-022).
  4. `createdAt` MUST be a valid ISO 8601 UTC timestamp, consistent with the timestamp format established in C-021.
  5. `status` MUST be exactly `"Pending"`.
  6. `id` values MUST be unique across the collection.
  7. `title` values MUST be unique across the collection, using the exact, case-sensitive comparison after trimming defined in C-015 and FR-005.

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
- **C-021** (OD-7): Creation timestamps are generated in ISO 8601 format in UTC, as produced by JavaScript `new Date().toISOString()`.
- **C-022** (OD-8): Title length is counted in visible characters (grapheme clusters) using JavaScript `Intl.Segmenter`, after trimming leading and trailing whitespace. The 1-200 character limit (C-009) is unchanged.
- **C-023** (OD-9): All API consumers share one task collection. No consumer identity, authentication, task ownership or separate collections are introduced.
- **C-024** (OD-5 clarification, approved by the project owner on 2026-12-21): Strict saved-task validation. Every saved task entry must have exactly four properties, `id`, `title`, `createdAt` and `status`, with no additional properties; `id` must be a non-empty string; `title` must be non-empty text, already trimmed, containing 1-200 grapheme clusters counted with `Intl.Segmenter`; `createdAt` must be a valid ISO 8601 UTC timestamp consistent with C-021; `status` must be exactly `"Pending"`; `id` values must be unique across the collection; and `title` values must be unique across the collection using the exact, case-sensitive comparison after trimming (C-015). A violation makes the storage file invalid under C-019.

### Key Entities

- **Task**: One item of work recorded through the API. In the storage file, each task is saved as an entry with exactly four properties, `id`, `title`, `createdAt` and `status`, and every saved entry must satisfy the saved-task validation rules (C-024, FR-025).
  - **Identifier** (`id`): A non-empty string, unique among the currently saved tasks; assigned by the system. Permanent prevention of reuse is deferred (OD-2). No further identifier format is defined by this specification.
  - **Title** (`title`): Text supplied by the consumer and saved in trimmed form. It must contain 1-200 visible characters (grapheme clusters, C-022) after trimming. It must be unique among saved tasks; uniqueness uses exact, case-sensitive comparison after trimming (C-015).
  - **Creation timestamp** (`createdAt`): Date and time the task was created; assigned by the system in ISO 8601 UTC format (C-021).
  - **Status** (`status`): Lifecycle state. Every task created by this feature has the status Pending, saved as exactly `"Pending"`. Other statuses are left for future features.
  - Identifier, creation timestamp and status are never accepted from the consumer (C-016).
- **Task collection**: The saved tasks, kept in a single local JSON file. One collection is shared by all API consumers, with no ownership (C-023). It is what the list operation returns and what survives a restart. If the file is missing at startup it is created during startup containing `[]` (C-018); if it is unreadable or invalid (invalid JSON syntax, non-array root, or any violation of the saved-task validation rules), startup fails, no task is partially loaded, and the file remains unchanged (C-019, C-024).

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

## Assumptions

Only items that follow from the feature description or confirmed decisions are listed. Project-owner decisions on the former open questions are recorded under Open Decisions and in C-016 to C-024.

- **A-1 Title is the only consumer input**: The feature description says a task is created "by providing a title". Descriptions, due dates, priorities, tags, search, filtering and pagination are out of scope.
- **A-2 Out of scope**: Updating, completing and deleting tasks (feature description), authentication and user management.
- **A-3 API contract details**: Endpoint paths, exact HTTP status codes, response body structure and identifier format are defined in the planning phase, following the behaviour in this specification.

## Open Decisions / Deferred Technical Decisions

All nine Open Decisions were reviewed by the project owner on 2026-12-21. OD-1 and OD-3 to OD-9 are **Resolved** and recorded as constraints C-016 to C-023 and in the requirements listed below. C-024 records the project owner's approved clarification of OD-5 (strict saved-task validation); it is not a new Open Decision. OD-2 is **Deferred**: it is not a requirement of this feature, and no answer is assumed beyond what is stated in its row.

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

Decision notes:

- **OD-2 (Deferred)**: Because this feature offers no deletion (FR-020), every task created through the API stays saved, so SC-004 remains valid. Whether an identifier may be reused after a task is removed is left for a future decision.
- **OD-4**: The "no tasks have been created" state in US3-1 and SC-007 is represented by a storage file containing `[]`.
- **OD-8**: SC-003 still uses ASCII titles; grapheme-cluster counting is covered by US1-9 and US2-8.
- **OD-9**: The feature description's "all tasks they have created" is read as all tasks in the one shared collection.
