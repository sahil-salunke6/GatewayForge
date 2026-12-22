# Specification Quality Checklist: Create and List Tasks

**Purpose**: Validate the completeness, correctness and quality of the specification before implementation
**Created**: 2026-12-21. **Rewritten 2026-12-22** against the simplified spec (constitution v2.0.0). The previous checklist, which covered the remediation round (FR-026 to FR-031, C-025 to C-033, OD-10, OD-11), is archived at `docs/archive/001-full-remediation/specs/001-task-create-list/checklists/requirements.md`.
**Feature**: [spec.md](../spec.md)

**Marker semantics**: `[x]` means checked against the current spec.md and satisfied. `[ ]` means not satisfied, not yet confirmable, or waiting on the project owner. A checked item says nothing about implementation progress.

## Content Quality

- [x] CHK001 No template placeholders or template comments remain.
- [x] CHK002 FR-001 to FR-025, FR-032, SC-001 to SC-010, C-001 to C-024, C-034 to C-037, A-1 to A-3 and OD-1 to OD-9 are each defined once. Removed IDs (FR-026 to FR-031, C-025 to C-033, SC-011, SC-012, OD-10, OD-11) are not reused or referenced.
- [x] CHK003 Implementation detail is limited to owner-confirmed constraints: the stack (C-002 to C-006), `crypto.randomUUID()` (C-011), `toISOString()` (C-021), `.length` (C-022), the stored property names (FR-025), and the approved endpoint and response shapes (A-3). See Note 1.
- [x] CHK004 Technical API terminology is acceptable to the owner. See Note 2.
- [x] CHK005 Mandatory sections are complete: User Scenarios & Testing, Requirements, Success Criteria, Assumptions.

## Scope and Simplification

- [x] CHK006 The spec matches the learning-project scope of constitution v2.0.0: no fsync, atomic replacement, crash recovery, fail-stop, platform checks, permission handling, request-body-size rules, custom 405 or grapheme counting (A-2, C-035, C-036).
- [x] CHK007 Scope is create and list only. Update, complete and delete are excluded (FR-020, SC-008, A-2).
- [x] CHK008 No scope expansion: authentication, descriptions, due dates, priorities, tags, search, filtering and pagination are absent (A-1, A-2).
- [x] CHK009 The API is the only interface; no UI or CLI (intro, C-002).

## Requirement Completeness

- [x] CHK010 No `[NEEDS CLARIFICATION]` markers. OD-1 and OD-3 to OD-9 are resolved; OD-2 is explicitly deferred.
- [x] CHK011 Title rules: trimmed before validation (FR-002); missing, non-text, empty and whitespace-only rejected (FR-003); 1–200 by `.length` after trimming (FR-004, C-022); duplicates rejected with 409, case-sensitive (FR-005, C-015).
- [x] CHK012 System-owned values: `randomUUID()` identifier (FR-006), `toISOString()` timestamp (FR-007), status Pending (FR-008); client-supplied values rejected (FR-009, FR-021).
- [x] CHK013 Feedback: success returns the task (FR-010); invalid input returns a client error naming the input and rule (FR-011) and saves nothing (FR-012).
- [x] CHK014 Persistence: success only after the file write (FR-018, C-036); a failed write is never a success (FR-013); data survives restart (FR-019).
- [x] CHK015 Startup: a missing file is created with `[]` (FR-023); an unreadable or invalid file, including any FR-025 rule violation, fails startup and is left unchanged (FR-024, FR-025). The file path defaults to `./data/tasks.json` and can be overridden with `TASKFLOW_DATA_FILE` (FR-032, C-037).
- [x] CHK016 Listing: shared collection (FR-014, C-023), four fields per task (FR-015), newest first by creation order and stable across restarts (FR-016, C-013), empty collection when empty (FR-017).
- [x] CHK017 Concurrency within the single instance: no duplicate titles and no lost successful creates (FR-022, C-017, C-020).
- [x] CHK018 Edge cases are listed: 200/201 boundaries, untrimmed over-long titles, case-sensitive duplicates, emoji and `.length`, unsupported fields, write failure, concurrency, missing and invalid files, unknown routes, crash during write.

## Testability and Success Criteria

- [x] CHK019 Every FR has an observable outcome and can be tested with unit or integration tests (constitution II).
- [x] CHK020 Each success criterion states a measurable pass condition; none sets a performance target.
- [x] CHK021 SC-006 (simulated write failure) and SC-005 (restart) need only control of the test environment, not knowledge of internals.

## Traceability

- [x] CHK022 Every FR traces to a source and to at least one acceptance scenario or success criterion:

  | FR | Source | Scenario | SC |
  |---|---|---|---|
  | FR-001 | Description; C-002 | US1-1 | SC-001 |
  | FR-002 | C-007 | US1-2 | SC-001 |
  | FR-003 | C-008 | US2-1, US2-2, US2-4 | SC-002 |
  | FR-004 | C-009, C-022 | US1-4, US2-3 | SC-003 |
  | FR-005 | C-015 | US1-3, US1-7 | SC-010 |
  | FR-006 | C-011 | US1-1, US1-8 | SC-001, SC-004 |
  | FR-007 | C-012, C-021 | US1-1 | SC-001 |
  | FR-008 | C-010 | US1-1 | SC-001 |
  | FR-009 | C-016 | US1-5 | SC-002 |
  | FR-010 | Description | US1-1 | SC-001 |
  | FR-011 | Description | US2-1 to US2-5, US2-7 | SC-002 |
  | FR-012 | Description | US2-6 | SC-002 |
  | FR-013 | C-006, C-036 | US1-6 | SC-006 |
  | FR-014 | Description; C-023 | US3-2, US3-6 | SC-005, SC-007, SC-009 |
  | FR-015 | Description | US3-2 | SC-005 |
  | FR-016 | C-013 | US3-3, US3-4, US3-5 | SC-009 |
  | FR-017 | Description | US3-1, US3-7 | SC-007 |
  | FR-018 | C-006, C-036 | US1-6, US1-8, US3-5 | SC-005, SC-006 |
  | FR-019 | C-014 | US3-5 | SC-005 |
  | FR-020 | Description; C-035 | (edge case) | SC-008 |
  | FR-021 | C-016 | US1-5, US2-7 | SC-002 |
  | FR-022 | C-017, C-020 | US1-7, US1-8 | SC-004 |
  | FR-023 | C-018 | US3-7 | (scenario only) |
  | FR-024 | C-019 | US3-8, US3-9 | (scenario only) |
  | FR-025 | C-024 | US3-9 | (scenario only) |
  | FR-032 | C-037 | US3-10 | (scenario only) |

- [x] CHK023 Every SC traces to at least one FR (SC-001: FR-001/002/006/007/008/010; SC-002: FR-003/009/011/012/021; SC-003: FR-004; SC-004: FR-006, FR-022; SC-005: FR-018/019; SC-006: FR-013/018; SC-007: FR-017; SC-008: FR-020; SC-009: FR-016; SC-010: FR-005).
- [x] CHK024 User stories, requirements, constraints, success criteria and assumptions do not contradict each other or constitution v2.0.0 (full read, 2026-12-22, after adding FR-032 and C-037).
- [x] CHK025 Every task in tasks.md traces to an FR, a scenario, or a plan/constitution item; every FR has at least one task. tasks.md was regenerated on 2026-12-22 after the owner approved PQ-1 to PQ-5 (T001–T032, five-file layout, FR-032 covered by T006/T010) and checked with `/speckit-analyze` (all 26 FRs have test coverage; all except FR-020 have implementation tasks; FR-020 is a regression test only because Fastify's default 404 provides the behaviour; no critical findings).

## Readiness

- [x] CHK026 The spec's Status line records the owner's approval. **Done 2026-12-22**: it reads "**APPROVED** by the project owner on 2026-12-22", followed by an approval-history note that the approval was retrospective (see Note 3). Before that, it read "Planning is complete; this specification and plan.md are awaiting the project owner's approval."
- [x] CHK027 The plan is approved by the owner, including PQ-1 to PQ-5. **Done 2026-12-22**: PQ-1 to PQ-5 were approved on 2026-12-22 (plan.md "Owner-Approved Planning Decisions" and research.md), and the plan as a whole was approved retrospectively on 2026-12-22, together with three accepted implementation deviations (plan.md "Approval history" and "Accepted Implementation Deviations").
- [x] CHK028 The implementation meets the success criteria. **Done 2026-12-22**: T001–T033 are complete, 110 tests pass and the typecheck passes. All success criteria (SC-001 to SC-010) have been verified, including SC-002: follow-up task T033 strengthened the tests to assert that each client-error message names the problem, and corrected the 415 message.

## Notes

1. **Technology in the spec (CHK003)**: The generic Spec Kit rule forbids naming technologies in a spec. The owner confirmed the stack and the named built-ins as project decisions, recorded once in Constraints. This is an approved deviation.
2. **Audience (CHK004)**: The owner said technical terms are fine and the spec should not be rewritten for a non-technical reader.
3. **Approval history (CHK026, CHK027)**: The owner accepted the Stage 1 cleanup on 2026-12-21 and approved PQ-1 to PQ-5 on 2026-12-22, but neither spec.md nor plan.md recorded overall approval before implementation (T001–T032) went ahead at the owner's instruction, so the constitution Principle I gate was not met at the time. On 2026-12-22, after implementation and verification, the owner approved spec.md and plan.md retrospectively; both files now record that approval and its timing.
