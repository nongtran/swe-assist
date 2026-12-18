---
name: factory-spec
description: >-
  OpenSpec-inspired brainstorming and delta-specification workflow with Adaptive S/M/L
  sizing and a hard human approval gate before coding. Use for Explore mode (no-code
  architecture discussion) or authoring .factory/changes/<id>/ specs, OpenAPI contract
  deltas, technical designs, and Wave-ordered task DAGs.
---

# Factory Spec (Explore + Adaptive OpenSpec)

Prevent premature coding by aligning on requirements, delta specs, and the OpenAPI contract boundary before touching production source files.

## Mode 1: Explore (No-Code Thinking Partner)
Use when the user wants to brainstorm, compare trade-offs, or investigate architecture before committing to a change.
- Inspect the codebase, `.factory/specs/`, and OpenAPI contracts.
- Discuss options and trade-offs concisely.
- **Hard Rule**: Write zero files in Explore mode.

## Mode 2: Author Change Specification (`S` / `M` / `L`)

### Step 1: Clarify Ambiguities First
Before writing spec files, resolve any genuine ambiguity (business rules, authz scope, error codes, Next.js BFF vs direct fetch, breaking vs additive API change) using `ask_question` or concise direct questions.

### Step 2: Scaffold the Change Workspace
Run the zero-token initializer with the chosen size (`S`, `M`, or `L`):
```bash
node ~/.gemini/config/plugins/swe-assist/scripts/factory-init.mjs . --change <change-id> --size <S|M|L>
```

### Step 3: Author Artifacts (Delegate to `factory-architect` for `M` / `L`)
Reference [artifact-templates.md](./references/artifact-templates.md) for exact formatting.
- **Size `S` (Fast-Forward)**:
  - Fill `.factory/changes/<id>/brief.md` (Goal, `ADDED/MODIFIED` deltas, Acceptance Criteria, Tasks).
  - Fill `.factory/changes/<id>/contract-delta.yaml` if any HTTP endpoint or DTO changes.
- **Size `M` / `L` (Full OpenSpec Bundle)**:
  - Invoke subagent `factory-architect` (or author directly if context is already loaded) to populate:
    1. `proposal.md` — why, scope, non-goals, acceptance criteria.
    2. `specs/<domain>/delta.md` — **strictly deltas** (`ADDED`, `MODIFIED`, `REMOVED` requirements).
    3. `contract-delta.yaml` — OpenAPI 3.1 diff (endpoints, `operationId`, `record` DTO schemas, RFC 9457 `ProblemDetail` errors).
    4. `design.md` — Spring MVC layer plan, DB migrations (if JPA/Flyway), Next.js RSC vs `'use client'` boundaries, cache invalidation, and Pragmatic Slice TDD plan.
    5. `tasks.md` — Wave-ordered task DAG tagged `[CONTRACT]`, `[BE-SPRING]`, `[FE-NEXT]`, `[INTEGRATION]`, `[VERIFY]`.

### Step 4: Hard Human Sign-Off Gate
Present a concise summary of the spec, contract delta, and task waves to the user and **STOP**.
- Do **not** start `factory-build` or edit production code until the user explicitly approves the spec.
- Once approved, update `worklog.md` status to `APPROVED` and proceed to `factory-contract` / `factory-build`.
