<!--
Sync Impact Report
- Version change: 1.0.0 → 1.1.0 (MINOR: a narrowly scoped standard was added; no principle removed or redefined)
- Modified sections: Technology and Platform Standards (Language bullet cross-references the new
  exception; new "Native code exception" bullet)
- Added sections: none (one bullet added to an existing section)
- Removed sections: none
- Principles I–V: unchanged. Test-first (II) and data integrity (III) are not weakened; the exception
  requires native code to meet both.
- Affected features: 001-task-create-list (Windows durable file replacement, plan.md D-6 and
  Complexity Tracking). Migration: none; no code exists yet.
- Templates requiring updates: none (✅ plan-template.md Constitution Check and Complexity Tracking
  already cover recorded exceptions).
- Follow-up TODOs: none.
-->
# GatewayForge Constitution

**Version**: 1.1.0 | **Ratified**: 2026-12-21 | **Last Amended**: 2026-12-21

## Core Principles

### I. Specification Before Code

Every feature follows the Spec Kit flow. The flow runs: specify, clarify where needed, plan, tasks,
then implement. No production code is written for a feature until it has an approved `spec.md`
and `plan.md`.

- Specifications describe observable behaviour and measurable success criteria. They contain no
  implementation detail.
- Decisions confirmed by the project owner are recorded in the spec as numbered constraints
  (`C-###`). A constraint binds every later artifact and can only be changed by amending the
  spec.
- An open question is either resolved by the project owner or explicitly marked **Deferred**
  with its consequences stated. It is never silently assumed.
- Choices that a spec leaves to planning are recorded in `research.md` with the decision, the
  rationale and the alternatives considered.

**Rationale**: Ambiguity that survives into code becomes rework. Recording decisions where they
are made keeps intent traceable.

### II. Test-First, Requirement-Traced Testing (NON-NEGOTIABLE)

- Tests for a behaviour are written and seen to fail before the code that makes them pass
  (red, green, refactor).
- Every functional requirement (`FR-###`) and every acceptance scenario is covered by at least
  one automated test. Test names or descriptions MUST reference the IDs they cover.
- Tests are organized in layers:
  - **Unit tests** cover pure rules.
  - **Integration tests** cover real I/O such as the file system, using temporary locations.
  - **Contract tests** cover the public interface (HTTP status codes and body shapes).
  - **End-to-end tests** cover behaviour that only a real process shows, such as restart and
    startup failure.
- Failure paths (invalid input, storage failure, concurrency) are tested as deliberately as
  success paths. Faults are simulated through injected adapters, never by relying on the host
  environment.
- A change does not merge while any test fails or the type check reports an error.

**Rationale**: Tests traced to requirements prove a spec has been met. Testing failure paths
first is what makes the integrity guarantees in Principle III credible.

### III. Data Integrity and Fail-Safe Persistence (NON-NEGOTIABLE)

- The system MUST NOT report success for a write that has not been durably persisted.
- Writes to persistent storage MUST be all-or-nothing. A failure or crash part-way through MUST
  leave the previously stored data intact and readable.
- Stored data is validated strictly when it is loaded. Invalid or unreadable data MUST cause a
  visible failure. It MUST never be silently reset, repaired, partially loaded or overwritten.
- In-memory state changes only after the corresponding persistent write has succeeded.
- Any read-check-write sequence that can run concurrently, such as a uniqueness check followed
  by a save, MUST be serialized or otherwise made atomic. Concurrent requests MUST NOT lose data
  or break an invariant.

**Rationale**: Users trust a task manager to keep what they gave it. Losing data, or silently
"fixing" it, costs more than refusing to start.

### IV. Explicit API Contracts and Clear Feedback

- Every externally visible interface is documented in a machine-readable or precise contract
  before it is implemented. That means OpenAPI for HTTP endpoints, and a format contract for
  persisted files that operators may read or edit.
- Error responses use one consistent envelope with a stable machine-readable code and a
  human-readable message. The message names the offending input and the rule it broke.
- Inputs are validated at the boundary. Unknown or unsupported input is rejected, not ignored.
- System-owned values (identifiers, timestamps, status) are never accepted from clients.
- A breaking change to a published contract requires a spec amendment and an explicit
  versioning decision.

**Rationale**: API consumers can only rely on behaviour that is written down. Precise errors
turn a rejected request into a quick fix instead of a support ticket.

### V. Simplicity and Minimal Dependencies

- Build the simplest design that satisfies the spec (YAGNI). Do not add abstraction layers,
  configuration options or extension points for needs no spec states.
- Each runtime dependency MUST be justified in `research.md`, with the alternative of using the
  platform's built-ins or a small amount of in-house code considered. Built-in platform features
  are preferred.
- Pure domain logic is kept separate from I/O and transport, so each rule can be tested without
  a server or a disk.
- Any deviation from these principles is recorded in the plan's Complexity Tracking table, with
  the reason and the simpler alternative that was rejected.

**Rationale**: A small codebase with few dependencies is easier to verify, secure and change.
That matters most while the product is young.

## Technology and Platform Standards

- **Runtime**: Node.js on an Active LTS release. The minimum supported version is stated in
  `package.json` `engines`.
- **Language**: TypeScript with `strict` mode enabled and ES modules. `any` is not used in
  production code without a written justification. The only exception is the native code
  exception below.
- **Native code exception**: Native code is permitted only when all of the following hold:
  - A spec constraint requires an operating-system capability that the Node.js runtime does not
    expose. Convenience or performance is not a reason.
  - It is a small C module using Node-API only, with no third-party native dependencies.
  - It is wrapped by a TypeScript module that is the only caller, so that its failures can be
    injected at the TypeScript boundary (Principle II).
  - It is built and tested in CI on every operating system it targets, and the feature's
    quickstart states the toolchain it needs.
  - The feature's `research.md` records why built-ins cannot meet the constraint and which
    alternatives were rejected. The plan's Complexity Tracking table records the exception, and
    the project owner approves it.

  Principles II and III apply to native code without exception. Each approved use is listed
  here:
  - Feature `001-task-create-list`: durable, metadata-preserving replacement of the task file on
    Windows (spec C-025 and C-030; plan D-6). Approved by the project owner on 2026-12-21.
- **Web framework**: Fastify for HTTP services. Services expose a REST API unless a spec states
  otherwise.
- **Testing**: Vitest. HTTP contract tests use the framework's in-process request injection.
- **Deployment model**: A single application instance unless a spec explicitly requires more.
  Multi-instance coordination is out of scope until specified.
- **Security baseline**:
  - Secrets never appear in the repository. `.env` files are git-ignored.
  - Request bodies have a size limit.
  - Parsers keep their prototype-pollution protections enabled.
- **Changing standards**: Changing any standard in this section requires a constitution
  amendment. A feature spec may narrow a standard, for example by fixing a specific storage
  format, but may not contradict one.

## Development Workflow and Quality Gates

1. **Branching**: Each feature is developed on its own branch named `###-short-name`, matching
   its `specs/###-short-name/` directory. `main` stays releasable.
2. **Constitution Check**: `/speckit-plan` evaluates every principle before research and again
   after design. An unjustified violation blocks the plan.
3. **Analysis gate**: `/speckit-analyze` is run after `/speckit-tasks` and before
   `/speckit-implement`. Critical findings are resolved before implementation starts.
4. **Merge gate**: A change merges only when all of the following hold:
   - Type checking passes.
   - All test layers pass.
   - Every FR in scope is traced to a test.
   - The quickstart validation scenarios still hold.
5. **Commits**: Commits follow Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`,
   `chore:`). Each commit leaves the build and tests green.
6. **Review**: Every pull request is reviewed against this constitution. Reviewers check for
   data-integrity regressions (Principle III) and contract changes (Principle IV) in particular.

## Governance

- **Precedence**: This constitution takes precedence over all other development practices in
  this repository. If a feature artifact conflicts with it, the constitution wins until it is
  amended.
- **Amendments**: An amendment is proposed as a change to `.specify/memory/constitution.md`,
  made through `/speckit-constitution`. The change states its rationale and the version bump,
  and it is approved by the project owner before merging. An amendment that invalidates existing
  plans lists the affected features and the migration steps.
- **Versioning**: This constitution follows semantic versioning.
  - **MAJOR**: A principle or standard is removed, or redefined in a backward-incompatible way.
  - **MINOR**: A principle or section is added, or guidance is materially expanded.
  - **PATCH**: Clarifications, wording or typo fixes that do not change meaning.
- **Compliance**: Every plan contains a Constitution Check. Every pull request review confirms
  compliance. Exceptions are allowed only when recorded in a plan's Complexity Tracking table
  and approved by the project owner.
- **Review cadence**: The constitution is reviewed when a new feature introduces a technology or
  deployment model it does not cover, and at least once per quarter.
