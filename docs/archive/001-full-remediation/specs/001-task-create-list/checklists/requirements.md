# Specification Quality Checklist: Create and List Tasks

**Purpose**: Validate the completeness, correctness and quality of the specification before planning
**Created**: 2026-12-21 (rewritten 2026-12-21 against the final spec.md; updated 2026-12-21 to record the project owner's decisions on OD-1 to OD-9; re-checked 2026-12-21 after the remediation amendment, which added C-025 to C-033, FR-026 to FR-031, US1-10, US1-11, US2-9 to US2-11, US3-11 to US3-13, SC-011, SC-012 and the proposed OD-10 and OD-11)
**Feature**: [spec.md](../spec.md)

**Marker Semantics**: `[x]` means the criterion was checked against the current spec.md and is satisfied, not merely mentioned. `[ ]` means it is not satisfied, cannot be confirmed yet, or needs a decision from the project owner. A checked item does not mean any implementation work is done.

## Content Quality

- [x] CHK001 No leftover template placeholders (`[FEATURE NAME]`, `[DATE]`, `$ARGUMENTS`, `ACTION REQUIRED`, template comments).
- [x] CHK002 Each section heading appears once, and FR-001 to FR-031, SC-001 to SC-012, C-001 to C-033, A-1 to A-3 and OD-1 to OD-11 are each defined once.
- [x] CHK003 No template example requirements (such as authentication method or data retention period) remain.
- [x] CHK004 Implementation detail is limited to the confirmed constraints (C-001 to C-006) and the owner-approved JavaScript built-ins named in C-021 (`new Date().toISOString()`) and C-022 (`Intl.Segmenter`, also used by C-024), plus the owner-approved saved-entry property names `id`, `title`, `createdAt` and `status` (C-024). No source-code structure, internal classes, libraries or algorithms are prescribed. The remediation constraints also name owner-decided observable values: the error codes `STORAGE_OUTCOME_UNKNOWN` and `SERVICE_UNAVAILABLE` with statuses 500 and 503, exit code 1, the five-second deadline, the 1,048,576-byte limit, and the supported platforms and filesystems (C-026, C-027, C-033). They name no mechanism. Durability APIs and the native module are in plan.md only. See Note 1 and Note 4.
- [x] CHK005 Terminology suits the audience. Technical API terms are acceptable for this specification, as stated by the project owner. See Note 2.
- [x] CHK006 All mandatory sections are completed: User Scenarios & Testing, Requirements, Success Criteria and Assumptions.

## API Orientation

- [x] CHK007 All three user stories are written from the point of view of an API consumer.
- [x] CHK008 Acceptance scenarios describe requests and responses only, with no screens, forms, clicks or browser actions.
- [x] CHK009 The spec states that there is no frontend, browser interface or CLI (intro paragraph and C-002).

## Confirmed Decisions

- [x] CHK010 Technology stack is stated once and consistently: TaskFlow (C-001), REST API (C-002), Node.js (C-003), TypeScript (C-004), Fastify (C-005), local JSON file (C-006, FR-013, FR-018).
- [x] CHK011 Title rules match the confirmed decisions without weakening: trim before validation (C-007, FR-002); reject missing, non-text, blank and whitespace-only (C-008, FR-003); accept up to 200 after trimming and reject over 200 (C-009, FR-004, SC-003); reject duplicate titles, compared exactly and case-sensitively after trimming, without creating or persisting a task (C-015, FR-005, US1-3, SC-010); count length in grapheme clusters after trimming (C-022, FR-004, US1-9, US2-8).
- [x] CHK012 Pending status on creation (C-010, FR-008, SC-001), system-assigned identifier unique among currently saved tasks, with identical wording in C-011 and FR-006 and reuse prevention deferred to OD-2 (C-011, FR-006, SC-004) and system-assigned creation timestamp in ISO 8601 UTC (C-012, C-021, FR-007, US1-1) are specified.
- [x] CHK013 Newest-first ordering is stated consistently in the US3 description, US3-3, US3-4, US3-5, US3-9, FR-016, SC-009 and C-013. No other ordering appears. Ordering is deterministic for concurrently created tasks and identical creation timestamps (C-013, FR-016, US3-9), without prescribing a tie-breaking mechanism.
- [x] CHK014 Persistence across restarts is specified (C-014, FR-018, FR-019, US3-5, SC-005), including handling of a storage file missing at startup, created during startup with `[]` (C-018, FR-023, US3-7), and an unreadable or invalid one: invalid JSON syntax, non-array root, or any violation of the strict saved-task validation rules (C-019, C-024, FR-024, FR-025, US3-8, US3-10).

## Requirement Completeness

- [x] CHK015 No [NEEDS CLARIFICATION] markers remain. Every former open question is recorded under Open Decisions as Resolved or Deferred.
- [x] CHK016 Successful creation returns the created task's details (FR-010).
- [x] CHK017 Invalid requests, including requests with unsupported fields, produce a client-error response naming the input and rule, and do not create or persist a task (FR-011, FR-012, FR-021, US1-5, US2-1 to US2-8, SC-002).
- [x] CHK018 A storage write failure is never reported as a success (FR-013, US1-6, SC-006). Success requires confirmed durability (C-025, FR-018). An undeterminable outcome is a distinct, documented error and triggers fail-stop (C-027, FR-026, US1-10, SC-011). That is the only exception to FR-013's absence guarantee.
- [x] CHK019 An empty task list is a success response with an empty collection (FR-017, US3-1, SC-007).
- [x] CHK020 Every FR names an observable outcome (response category, response content, list contents or list order) and is testable.
- [x] CHK021 Edge cases are identified: boundary lengths, trimming, duplicate titles (rejected per C-015; exact, case-sensitive comparison after trimming; no task created or persisted), non-ASCII characters (grapheme counting, C-022), unsupported fields including consumer-supplied system fields (C-016), storage write failure, concurrent creates (C-017, C-020), missing storage file at startup (C-018), unreadable or invalid storage file (C-019), invalid saved task entries under strict validation (C-024, FR-025), identical creation timestamps (C-013, FR-016), identifier reuse (deferred, OD-2), update/delete requests. Also, from the remediation amendment:
  - undeterminable save outcome (C-027);
  - prototype-pollution keys (C-032);
  - the 1 MiB boundary (C-033);
  - a crash during first-start initialization (C-029);
  - operator-set permissions and ACLs (C-030);
  - unsupported platforms and filesystems (C-026);
  - a clock outside years 0000–9999 (C-021);
  - a linked storage file (OD-10, proposed);
  - Windows SACL entries (OD-11, proposed).
- [x] CHK022 Assumptions A-1 to A-3 follow from the feature description, confirmed decisions, or explicit deferral of API contract details to planning. None contradicts a recorded Open Decision; A-2 (authentication and user management out of scope) agrees with OD-9.

## Scope Control

- [x] CHK023 Scope is limited to creating tasks, validating input and listing tasks. Update, complete and delete are excluded (FR-020, SC-008, A-2).
- [x] CHK024 No scope expansion: authentication, user management, descriptions, due dates, priorities, tags, search, filtering and pagination are absent from the requirements (A-1, A-2).
- [x] CHK025 Every FR, SC and constraint that depends on an Open Decision states exactly the owner's decision and no more: FR-004, FR-007, FR-009, FR-014, FR-021 to FR-025 and C-016 to C-024. No requirement answers the deferred OD-2 beyond its recorded scope (FR-006).

## Open Decisions (Project-Owner Decisions Recorded 2026-12-21)

- [x] CHK026 OD-1: Unexpected consumer-supplied fields. **Resolved**: create requests containing unsupported fields are rejected with a client-error response; consumer-supplied identifier, creation timestamp and status are never accepted as task values (C-016, FR-009, FR-021, US1-5, US2-7, SC-002).
- [x] CHK027 OD-2: Identifier reuse. **Deferred**: permanent prevention of identifier reuse is explicitly deferred; this feature guarantees only uniqueness among currently saved tasks, and task deletion is out of scope (C-011, FR-006, FR-020, Key Entities).
- [x] CHK028 OD-3: Concurrent create requests. **Resolved**: handled safely within the single supported instance; duplicate-title validation and persistence protected against race conditions; no multi-instance or distributed locking (C-017, FR-022, US1-7, US1-8).
- [x] CHK029 OD-4: Missing JSON file. **Resolved**: created during application startup and initialized with an empty array `[]` (C-018, FR-023, US3-7).
- [x] CHK030 OD-5: Corrupted or unreadable JSON file. **Resolved**: application startup fails and the original file remains unchanged (never reset, repaired, partially loaded or overwritten) when the file is unreadable or invalid. Invalid means invalid JSON syntax, a non-array root value, or any violation of the strict saved-task validation rules approved as a clarification on 2026-12-21: exactly the four properties `id`, `title`, `createdAt`, `status`; non-empty string `id`; non-empty, already-trimmed `title` of 1-200 grapheme clusters (`Intl.Segmenter`); valid ISO 8601 UTC `createdAt` consistent with C-021; `status` exactly `"Pending"`; unique `id` values; unique `title` values (exact, case-sensitive, after trimming). No new Open Decision was created (C-019, C-024, FR-024, FR-025, US3-8, US3-10).
- [x] CHK031 OD-6: Application instances. **Resolved**: one running TaskFlow instance supported; concurrent HTTP requests within it are allowed (C-020, FR-022).
- [x] CHK032 OD-7: Timestamp format. **Resolved**: ISO 8601 in UTC, as produced by `new Date().toISOString()` (C-021, FR-007, US1-1).
- [x] CHK033 OD-8: Unicode title length. **Resolved**: visible characters (grapheme clusters) counted with `Intl.Segmenter` after trimming; 1-200 limit unchanged (C-022, FR-004, US1-9, US2-8).
- [x] CHK034 OD-9: Shared task collection. **Resolved**: all consumers share one collection; no consumer identity, authentication, ownership or separate collections (C-023, FR-014, US3-6).

## Success Criteria Quality

- [x] CHK035 Each success criterion states a measurable pass condition (100%, 0%, zero lost, identical values, a stated order, or no operation offered).
- [x] CHK036 Success criteria are testable through observable API behaviour. SC-005 (restart) and SC-006 (simulated write failure) also need control of the test environment, not knowledge of internal design.
- [x] CHK037 No unsupported performance targets. The only numbers are the confirmed 200-character limit and pass rates.
- [x] CHK038 No success criterion depends on the deferred OD-2 or contradicts a resolved decision. SC-003 remains limited to ASCII titles; grapheme-cluster counting (OD-8) is covered by US1-9 and US2-8. SC-002 includes unsupported fields (OD-1).

## Consistency and Traceability

- [x] CHK039 Every FR traces to a confirmed need or decision and to at least one acceptance scenario or success criterion. "Description" means the feature description in the spec's Input line.

  | FR | Source | Acceptance scenario | Success criterion |
  |--------|--------|--------|--------|
  | FR-001 | Description; C-002 | US1-1 | SC-001 |
  | FR-002 | C-007 | US1-2 | SC-001 |
  | FR-003 | C-008 | US2-1, US2-2, US2-4 | SC-002 |
  | FR-004 | C-009, C-022 | US1-4, US1-9, US2-3, US2-8 | SC-003 |
  | FR-005 | C-015; C-007 (trim first) | US1-3, US1-7, US2-6 | SC-010 |
  | FR-006 | C-011; OD-2 (deferred) | US1-1, US1-8 | SC-001, SC-004 |
  | FR-007 | C-012, C-021 | US1-1 | SC-001 |
  | FR-008 | C-010 | US1-1 | SC-001 |
  | FR-009 | C-011, C-012, C-010, C-016 | US1-5 | SC-002 |
  | FR-010 | Description (clear feedback on success) | US1-1 | SC-001 |
  | FR-011 | Description (clear feedback on invalid input) | US2-1 to US2-5 | SC-002 |
  | FR-012 | Description; basic safe error handling | US2-6 | SC-002 |
  | FR-013 | C-006; basic safe error handling | US1-6 | SC-006 |
  | FR-014 | Description ("view a list"); C-002, C-023 | US3-2, US3-6 | SC-005, SC-007, SC-009 |
  | FR-015 | Description (task fields) | US3-2 | SC-005 |
  | FR-016 | C-013 | US3-3, US3-4, US3-5, US3-9 | SC-009 |
  | FR-017 | Description ("view a list"), empty case | US3-1, US3-7 | SC-007 |
  | FR-018 | C-006 | US1-6, US1-8, US3-5 | SC-005, SC-006 |
  | FR-019 | C-014 | US3-5 | SC-005 |
  | FR-020 | Description (update, complete, delete out of scope) | (edge case only) | SC-008 |
  | FR-021 | C-016 | US1-5, US2-7 | SC-002 |
  | FR-022 | C-017, C-020 | US1-7, US1-8 | (scenario only) |
  | FR-023 | C-018 | US3-7 | (scenario only) |
  | FR-024 | C-019, C-024 | US3-8, US3-10 | (scenario only) |
  | FR-025 | C-024; C-015, C-021, C-022 | US3-10 | (scenario only) |
  | FR-026 | C-027; D1 | US1-10 | SC-011 |
  | FR-027 | C-028; N3 | US3-13 | SC-012 |
  | FR-028 | C-026 | US3-12 | (scenario only) |
  | FR-029 | C-030; N6 | US1-11 | (scenario only) |
  | FR-030 | C-032; F1, A3 | US2-5, US2-9, US2-11 | SC-002 |
  | FR-031 | C-033; A2 | US2-10 | SC-002 |

  Amended rows (remediation): FR-007 adds C-021 (A1) and US3-10. FR-013 adds the FR-026 exception and US1-10. FR-018 adds C-025, US1-10 and SC-012. FR-023 adds C-029, US3-11 and SC-012. FR-025 adds rule 4 (A1) and the entry-not-object rule (C1).

- [x] CHK040 Every success criterion traces to at least one FR:

  | SC | Functional requirements |
  |--------|--------|
  | SC-001 | FR-001, FR-002, FR-006, FR-007, FR-008, FR-010 |
  | SC-002 | FR-003, FR-009, FR-011, FR-012, FR-021 |
  | SC-003 | FR-004 |
  | SC-004 | FR-006 |
  | SC-005 | FR-014, FR-015, FR-018, FR-019 |
  | SC-006 | FR-013, FR-018 |
  | SC-007 | FR-014, FR-017 |
  | SC-008 | FR-020 |
  | SC-009 | FR-014, FR-016 |
  | SC-010 | FR-002, FR-005 |
  | SC-011 | FR-013, FR-018, FR-026 |
  | SC-012 | FR-018, FR-019, FR-023, FR-027 |

- [x] CHK041 User stories, requirements, constraints, success criteria and assumptions do not contradict one another or the confirmed decisions (re-checked on 2026-12-21 after recording OD-1 to OD-9, again after the OD-4, OD-5, C-011/FR-006 and ordering corrections, and again after adding strict saved-task validation (C-024, FR-025), by full read and term search of spec.md). Re-checked after the remediation amendment:
  - FR-013 and FR-026 are reconciled by the explicit exception.
  - C-021, C-024 and FR-025.4 now state the same canonical form.
  - US2-5 is split into the cases of FR-030.
- [x] CHK042 Story priorities are justified, and each story can be tested independently.

## Feature Readiness

- [x] CHK043 User scenarios cover the primary flows: create, rejected create, list (empty, populated, newest-first order, deterministic order for identical timestamps, after restart), and the recorded decisions: unsupported fields, concurrent creates, grapheme counting, shared collection, missing and corrupted storage file, invalid saved task entries (US3-10).
- [ ] CHK044 All Open Decisions are resolved or explicitly deferred by the project owner. OD-1 and OD-3 to OD-9 are resolved and OD-2 is explicitly deferred (see CHK026 to CHK034). **Not yet complete**: OD-10 (linked storage file) and OD-11 (Windows SACL entries) were added in the remediation review and are **Proposed**, awaiting the owner's confirmation.
- [ ] CHK045 The implementation meets the Success Criteria. **Cannot be confirmed** until implementation and acceptance testing exist.
- [ ] CHK046 The amended spec (remediation round, 2026-12-21) has been re-approved by the project owner. **Pending**: Constitution Principle I requires an approved spec before production code.
- [x] CHK047 Remediation decisions are recorded once each and traced. D1 → C-025, C-026, C-027, C-031; F1 and A3 → C-032; A1 → C-021, C-024; D2 → C-029; A2 → C-033; N3 → C-028; N6 → C-030. The mapping table under Open Decisions lists every affected FR, scenario and SC.
- [x] CHK048 The physical power-loss release gate is a measurable success criterion with a negative control (SC-012, C-031). It does not claim that passing proves durability on all hardware.

## Notes

1. **Technology in the spec (CHK004)**: The generic `/speckit-specify` check forbids naming languages and frameworks. The project owner has confirmed TaskFlow as a REST API on Node.js, TypeScript and Fastify with local JSON storage. These are recorded once, in Constraints. This is an approved deviation. The project owner also approved naming two JavaScript built-ins as the reference behaviour for resolved decisions: `new Date().toISOString()` for timestamps (C-021, OD-7) and `Intl.Segmenter` for title length (C-022, OD-8). Neither changes the technology stack.
2. **Audience (CHK005)**: The project owner stated that technical terminology is acceptable and the spec should not be rewritten as a non-technical document.
3. **Unchecked items**:
   - CHK044 is unchecked until the owner decides the proposed OD-10 and OD-11.
   - CHK045 depends on implementation, which has not started.
   - CHK046 is unchecked until the amended spec is re-approved.

   CHK026 to CHK034 were checked on 2026-12-21 after the project owner resolved OD-1 and OD-3 to OD-9 and explicitly deferred OD-2.
4. **Remediation constraints (CHK004)**: The owner decided C-025 to C-033 on 2026-12-21. Values that clients and operators observe are recorded in the spec because they are contract decisions. The mechanisms are left to plan.md and research.md. Those mechanisms are: fsync and rename on Linux; the native Windows module with `FILE_FLAG_WRITE_THROUGH`, handle-based rename and flushes; file-identity classification; and security-descriptor copying.
