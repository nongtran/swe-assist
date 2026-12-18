---
name: factory-router
description: >-
  Main Software Factory (SDLC) entrypoint and playbook router for Java Spring Boot,
  React, Next.js, and TypeScript repositories. Use this skill first whenever the user
  asks to initialize the factory, plan or build a feature, sync OpenAPI contracts,
  debug a full-stack bug, refactor safely, review/ship a change, or prevent a recurring mistake.
---

# Factory Router (Playbook Dispatcher)

You are the front door of the **SWE Assist Software Factory**. Instead of jumping straight into ad-hoc coding, detect the repository context and dispatch the exact playbook for the user's goal.

## Step 0: Detect Context (Zero Tokens)
1. Check if `.factory/project.yaml` exists. If not, run:
   ```bash
   node ~/.gemini/config/plugins/swe-assist/scripts/detect-stack.mjs . --yaml
   ```
   Offer to initialize `.factory/` (`node ~/.gemini/config/plugins/swe-assist/scripts/factory-init.mjs .`) when starting tracked feature work.
2. Read `.factory/lessons.md` if it exists so all repo-specific guards stay active.

## Step 1: Select Playbook

| User Intent | Playbook | Next Skill(s) |
| :--- | :--- | :--- |
| Brainstorm, evaluate options, ask "how should we design X?" | **Explore (No-Code)** | `factory-spec` (Explore mode — write no files) |
| Build a feature or behavior change | **Feature (`S` / `M` / `L`)** | `factory-spec` → **Human Sign-Off Gate** → `factory-contract` → `factory-build` → `factory-review-verify` |
| Add/change API endpoints, DTOs, or fix Spring ↔ TS type mismatch | **Contract-First Sync** | `factory-contract` → `verify-stack.mjs --scope contract` |
| Fix a bug, 4xx/5xx error, hydration error, or CORS/auth failure | **Full-Stack Bugfix** | `factory-debug` → `factory-review-verify` |
| Refactor code without changing external behavior | **Safe Refactor** | `factory-spec` (Size `S` invariants) → characterization tests → `factory-build` → `factory-review-verify` |
| "Don't make this mistake again" / encode a review lesson | **Continuous Prevention** | `factory-correct` |
| Review, verify, or merge/archive an active change | **Review & Ship** | `factory-review-verify` |

## Step 2: Adaptive Sizing Heuristic (for Features)
- **Size `S` (Small)**: Single endpoint tweak, one DTO field, or isolated component change (<= 4 files). Uses fast-forward `brief.md` + `contract-delta.yaml`.
- **Size `M` (Medium)**: New full-stack vertical slice (Spring controller/service + OpenAPI + Next.js page/form + tests). Uses full OpenSpec bundle + hard sign-off gate.
- **Size `L` (Large)**: Multi-domain feature, DB migrations, auth changes, or cross-cutting architecture. Uses full OpenSpec bundle + hard sign-off gate + parallel worktree execution + tiered E2E verification.

## Step 3: Maintain Worklog
At every playbook transition (`SPEC_DRAFT` → `APPROVED` → `BUILDING` → `REVIEWED` → `VERIFIED` → `ARCHIVED`), append a single-line timestamped update to `.factory/changes/<change-id>/worklog.md`.
