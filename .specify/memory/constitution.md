<!--
Sync Impact Report
- Version change: 1.1.0 → 2.0.0 (MAJOR: principles redefined and standards removed; the project is
  re-scoped from a production-grade service to a small learning project)
- Modified principles:
  - I. Specification Before Code → I. Specification Before Code, in Proportion
  - II. Test-First, Requirement-Traced Testing → II. Test-First, Two Layers
    (contract and end-to-end layers removed; injected fault adapters no longer required)
  - III. Data Integrity and Fail-Safe Persistence → III. Honest Persistence
    (durable/atomic writes, crash safety and serialization mandates removed; durability beyond an
    ordinary file write declared out of scope)
  - IV. Explicit API Contracts and Clear Feedback → IV. Clear API Behaviour
    (breaking-change versioning rule and file-format contract requirement removed)
  - V. Simplicity and Minimal Dependencies → V. Simplicity (no DI, extra layers or native code)
- Added sections: none
- Removed sections/standards: Native code exception (and its approved use for 001-task-create-list),
  "Active LTS" runtime rule, CI requirements, security baseline items now covered by Fastify defaults,
  quarterly review cadence
- Templates requiring updates (not changed by this command):
  - ✅ .specify/templates/plan-template.md: Constitution Check reads gates from this file; no change.
  - ⚠ .specify/templates/tasks-template.md: sample tasks show "Contract test" entries under
    tests/contract/. They are generic examples; /speckit-tasks must follow Principle II (unit and
    integration only). No template edit is proposed.
  - ✅ .specify/templates/spec-template.md: no constitution-specific content.
- Affected features: 001-task-create-list. spec.md, plan.md, research.md, data-model.md, contracts,
  quickstart.md and tasks.md were written against v1.1.0 and must be revised. Previous versions are
  archived in docs/archive/001-full-remediation/. No code exists, so no code migration is needed.
- Follow-up TODOs: none.
-->
# GatewayForge Constitution

## Core Principles

### I. Specification Before Code, in Proportion

GatewayForge is a small learning project for understanding Spec Kit and Claude Code workflows. It is
not a production system.

- Every feature follows the Spec Kit flow: specify, clarify where needed, plan, tasks, analyze,
  then implement. No application code is written until the feature's `spec.md` and `plan.md` are
  approved by the project owner.
- Decisions confirmed by the project owner are recorded in the spec as numbered constraints
  (`C-###`). Later artifacts MUST follow them.
- Documents MUST stay short and proportionate to the feature. Existing documents are updated in
  place rather than regenerated, unless they are wholly obsolete.
- No artifact may add a requirement the project owner did not ask for. Open questions are asked,
  not silently assumed.

**Rationale**: The aim is to learn the workflow. Short, traceable documents make each step easy to
follow and review.

### II. Test-First, Two Layers

- Tests for a behaviour are written and seen to fail before the code that makes them pass
  (red, green, refactor).
- There are exactly two test layers:
  - **Unit tests** cover pure rules, such as title and stored-record validation.
  - **Integration tests** cover HTTP behaviour through Fastify's in-process `inject()`, and real
    file I/O in temporary directories.
- Every functional requirement (`FR-###`) is covered by at least one test, and the test name
  references the ID.
- Failure paths (invalid input, invalid stored file, write failure) are tested as deliberately as
  success paths, using real files where possible rather than mocks.
- Contract, end-to-end and CI-matrix test layers are not used.

**Rationale**: Two layers are enough to prove the spec for a two-endpoint API, and they stay easy
to understand.

### III. Honest Persistence

- The system MUST NOT report success for a write until the file write has succeeded.
- In-memory state changes only after the corresponding file write has succeeded.
- A stored file that is unreadable or invalid MUST cause startup to fail. It MUST never be reset,
  repaired, partially loaded or overwritten.
- Durability beyond an ordinary file write (fsync, atomic replacement, crash recovery, power-loss
  guarantees) is out of scope.

**Rationale**: The user must never be told a task was saved when it was not, and existing data must
never be destroyed. Anything stronger costs more than a learning project needs.

### IV. Clear API Behaviour

- Input is validated where it enters the API. Unknown or unsupported fields are rejected, not
  ignored.
- System-owned values (`id`, `createdAt`, `status`) are never accepted from clients.
- Error responses the application produces use one consistent shape with a machine-readable code and
  a human-readable message that names the problem input and the rule it broke.
- Behaviour that Fastify already provides by default (for example 404 for unknown routes and
  methods) is used as-is unless a spec says otherwise.

**Rationale**: Clients can only rely on behaviour that is clear and consistent.

### V. Simplicity

- Build the simplest design that satisfies the spec, with the fewest files and dependencies.
- No dependency injection, extra architectural layers, plugin systems or native code.
- Prefer built-in features of Node.js and Fastify. Fastify is the only runtime dependency; any other
  dependency requires owner approval recorded in `research.md`.
- Pure rules are kept in their own module so they can be unit-tested without a server or a disk.
- Any deviation is recorded in the plan's Complexity Tracking table and approved by the owner.

**Rationale**: Every part of a learning project should be explainable in a sentence or two.

## Technology Standards

- **Runtime**: Node.js 24, the version installed on the development machine
  (`package.json` `engines`: `>=24`). The runtime is not upgraded as part of this project.
- **Language**: TypeScript with `strict` mode and ES modules. `any` is not used without a written
  reason.
- **Web framework**: Fastify 5, exposing a REST API.
- **Testing**: Vitest.
- **Deployment model**: One local application instance. No authentication, multi-instance or
  production deployment.
- **Secrets**: Secrets never appear in the repository; `.env` files are git-ignored.

## Development Workflow and Quality Gates

1. **Branching**: Each feature has its own branch named `###-short-name`, matching its
   `specs/###-short-name/` directory.
2. **Constitution Check**: `/speckit-plan` checks the plan against every principle. An unjustified
   violation blocks the plan.
3. **Analysis gate**: `/speckit-analyze` runs after `/speckit-tasks` and before
   `/speckit-implement`. Critical findings are resolved first.
4. **Merge gate**: A change merges only when type checking passes and all tests pass.
5. **Commits**: Commits follow Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`),
   and are made only when the project owner asks.

## Governance

- **Precedence**: This constitution takes precedence over other practices in this repository. If a
  feature artifact conflicts with it, the constitution wins until it is amended.
- **Amendments**: Amendments are made through `/speckit-constitution`, state their reason and
  version bump, and are approved by the project owner.
- **Versioning**: Semantic versioning. MAJOR: a principle or standard is removed or redefined.
  MINOR: a principle or section is added or materially expanded. PATCH: wording only.
- **Compliance**: Every plan contains a Constitution Check, and every review confirms compliance.

**Version**: 2.0.0 | **Ratified**: 2026-12-21 | **Last Amended**: 2026-12-21
