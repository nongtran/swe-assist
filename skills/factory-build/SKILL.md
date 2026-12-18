---
name: factory-build
description: >-
  Hybrid execution skill for approved Software Factory changes. Runs Wave 0 (OpenAPI
  contract lock), Wave 1 (parallel Git Worktrees via workflows/parallel_build.py on
  monorepos, or single-track Pragmatic Slice TDD on single-stack repos), and Wave 2
  (merge & contract verification).
---

# Factory Build (Worktree Parallel Execution + Pragmatic Slice TDD)

Execute an **approved** change from `.factory/changes/<change-id>/` cleanly and deterministically.

## Preconditions
1. Confirm the change spec (`brief.md` or `proposal.md` + `tasks.md`) has been approved by the user.
2. Read `.factory/project.yaml` and `.factory/lessons.md`.
3. Ensure the working tree is on a feature branch (`feat/<change-id>`), never committing feature work directly onto `main`/`master`.

## Execution Paths by Topology

### Path A: Full-Stack Monorepo (`[BE-SPRING]` + `[FE-NEXT]` tasks)
Launch the programmatic multi-agent workflow `parallel_build.py` via `run_workflow`:
```text
run_workflow(
  ScriptPath="<HOME>/.gemini/config/plugins/swe-assist/workflows/parallel_build.py",
  Description="Build change <change-id> with parallel Spring + React/Next.js worktrees",
  Args={
    "change_id": "<change-id>",
    "topology": "monorepo",
    "contract_mode": "<spec-first|springdoc-code-first>"
  }
)
```
What `parallel_build.py` orchestrates:
1. **Wave 0**: Runs `contract-steward` on `feat/<change-id>` to lock the OpenAPI spec & generated TypeScript types (or DTO contract notes in `springdoc-code-first` mode).
2. **Wave 1**: Calls `scripts/worktree-manage.mjs create` to spin up isolated git worktrees (`.factory/.worktrees/<id>-be` and `.factory/.worktrees/<id>-fe`), then runs `spring-engineer` and `frontend-engineer` concurrently via `parallel(...)`, each executing Pragmatic Slice TDD and committing inside its own worktree.
3. **Wave 2**: Calls `scripts/worktree-manage.mjs merge` to merge both tracks into `feat/<change-id>` with `--no-ff`, prunes worktrees, and runs `scripts/contract-check.mjs`.

> If a monorepo change is strictly sequential (`springdoc-code-first` where frontend cannot generate types until Spring exports `/v3/api-docs`), `parallel_build.py` automatically runs Backend first → Contract Export/TS Regen → Frontend.

### Path B: Single-Stack Repo (`spring-only` or `frontend-only`)
Execute directly on `feat/<change-id>`:
1. **Wave 0**: Sync `contract-delta.yaml` via `contract-steward` (or `factory-contract`).
2. **Wave 1**: Delegate to `spring-engineer` or `frontend-engineer` (fresh subagent per major vertical slice) following **Pragmatic Slice TDD**:
   - Spring slices & bugfixes: RED (failing JUnit 5 / `@WebMvcTest`) -> GREEN -> REFACTOR.
   - Frontend logic/hooks/Zod: RED (failing Vitest) -> GREEN -> REFACTOR; UI components: `tsc --noEmit` + RTL interaction tests.

## Post-Build Housekeeping
1. Check off completed boxes in `.factory/changes/<change-id>/tasks.md` (or `brief.md`).
2. Update `.factory/changes/<change-id>/worklog.md` with commits and status `BUILT`.
3. Proceed to `factory-review-verify`.
