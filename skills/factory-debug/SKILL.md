---
name: factory-debug
description: >-
  Four-phase systematic full-stack debugging skill for React/Next.js/TypeScript and
  Java Spring Boot. Use when investigating 4xx/5xx API errors, serialization/DTO
  mismatches, CORS/auth cookie issues, hydration errors, JPA/transaction bugs, or
  failing tests before guessing fixes.
---

# Factory Debug (4-Phase Full-Stack Root Cause Analysis)

Never guess-and-patch across a full-stack app. Isolate the exact layer first, prove the root cause with a failing regression test, then apply the minimal fix.

## Phase 1: Layer Isolation (Where Does It Actually Break?)
Trace the request/render path across the full-stack boundary and pinpoint the **single** failing layer:
1. **Next.js / React Render**: RSC vs `'use client'` boundary error, hydration mismatch, stale Next.js cache (`revalidateTag` missing), or hook dependency loop.
2. **HTTP / BFF / Auth Boundary**: Wrong URL/base path, CORS preflight, missing `credentials: 'include'` or forwarded cookie in Next.js BFF, CSRF token rejection, or JWT expired/missing scope (`401`/`403`).
3. **Contract / Jackson Serialization**: Field name mismatch (`camelCase` vs `snake_case`), missing `@Valid` constraint, enum value mismatch, date/timezone or `BigDecimal` formatting, or unhandled `ProblemDetail` (`400`/`422`).
4. **Spring Service / Persistence**: `@Transactional` missing or `readOnly = true` on write, lazy initialization (`LazyInitializationException`), N+1/query bug, constraint violation (`409`), or Flyway migration drift.

## Phase 2: Contract & Pattern Compare
1. Run zero-token contract check immediately to rule out route/schema drift:
   ```bash
   node ~/.gemini/config/plugins/swe-assist/scripts/contract-check.mjs .
   ```
2. Compare the failing endpoint/component against a working sibling in the same repository.
3. Check `.factory/lessons.md` to see if this failure pattern has occurred before.

## Phase 3: Single Hypothesis Verification
State **one** falsifiable hypothesis (e.g., *"OrderController returns `LocalDateTime` without timezone, causing Next.js hydration mismatch"*). Verify it with the smallest possible inspection or targeted test run before editing production code.

## Phase 4: Regression Test First -> Minimal Fix -> Fresh Verify
1. **RED**: Write a failing regression test reproducing the exact bug (`@WebMvcTest` / JUnit 5 for Spring, or Vitest / RTL for React/Next.js) and watch it fail.
2. **GREEN**: Apply the minimal fix (updating OpenAPI + TS types too if the contract was wrong).
3. **VERIFY**: Run `node ~/.gemini/config/plugins/swe-assist/scripts/verify-stack.mjs . --scope all` and observe exit code `0`.
4. **PREVENT**: If this bug could recur, invoke `factory-correct` to turn it into a permanent ArchUnit, ESLint, or `.factory/lessons.md` guard.
