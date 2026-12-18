---
name: factory-correct
description: >-
  Continuous prevention skill inspired by pstack's /correct. Turns recurring agent
  mistakes, review blockers, or production bugs into permanent structural guards:
  Java ArchUnit tests, ESLint/TypeScript rules, OpenAPI contract checks, or
  repo-local .factory/lessons.md entries.
---

# Factory Correct (Permanent Structural Prevention)

When a mistake happens once, fixing the code is not enough — make the mistake **structurally impossible** (or automatically caught at build time) so no agent or engineer repeats it.

Read [guard-templates.md](./references/guard-templates.md) for ready-to-use Java ArchUnit and React/Next.js ESLint/TS guard patterns.

## Step 1: Classify the Mistake
Identify the root pattern (not just the symptom):
- *Spring architecture violation*: e.g., field `@Autowired`, returning JPA `@Entity` from `@RestController`, controller calling `Repository` directly, missing `@Transactional(readOnly = true)`.
- *React / Next.js / TS violation*: e.g., hand-copied backend DTO interface, `any` type, importing server-only code in `'use client'`, raw `fetch` bypassing typed `openapi-fetch` client.
- *OpenAPI contract violation*: e.g., missing `ProblemDetail` error responses, missing `operationId`, raw `PageImpl` serialization.

## Step 2: Pick the Strongest Feasible Guard (Hierarchy of Strength)
Always prefer compiler/test enforcement over prose rules:
1. **Compiler / Type System** (strongest): Stricter `tsconfig.json` flag, `satisfies` check, or Java `record` / sealed interface.
2. **Automated Architecture / Lint Test**:
   - Java Spring: Add an **ArchUnit** test (if `archunit` is in `pom.xml`/`build.gradle`, or suggest adding `archunit-junit5`) or Checkstyle rule.
   - React / Next.js / TS: Add an **ESLint** `no-restricted-imports` / `no-restricted-syntax` rule.
3. **Contract / Regression Test**: Add a `@WebMvcTest` or Vitest assertion verifying the invariant.
4. **Repo Memory (`.factory/lessons.md`)**: Always append a crisp 2-line entry (Rule + Why + Pointer to automated guard) under the matching section in `.factory/lessons.md`.

## Step 3: Verify the Guard Actually Catches the Violation
Confirm the new ArchUnit / ESLint / test guard passes on the fixed codebase via `verify-stack.mjs` and would fail if the bad pattern were reintroduced.
