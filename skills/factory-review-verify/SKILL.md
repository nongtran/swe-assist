---
name: factory-review-verify
description: >-
  Two-stage multi-agent review panel, Tiered Fresh Verification gate, and OpenSpec
  delta archive/ship workflow. Use after building a feature or bugfix to run
  workflows/review_panel.py, verify with scripts/verify-stack.mjs (+ conditional E2E),
  merge delta specs into .factory/specs/, and finalize the git branch.
---

# Factory Review, Verify & Ship

Never claim a change is complete until it passes **two-stage multi-agent review** AND **fresh exit-code `0` verification**.

## Step 1: Multi-Agent Review Panel (Parallel Fan-Out)
Launch `workflows/review_panel.py` via `run_workflow`:
```text
run_workflow(
  ScriptPath="<HOME>/.gemini/config/plugins/swe-assist/workflows/review_panel.py",
  Description="Run 4-angle parallel review panel for <change-id>",
  Args={
    "change_id": "<change-id>",
    "topology": "<monorepo|spring-only|frontend-only>"
  }
)
```
- Write the aggregated output into `.factory/changes/<change-id>/review.md`.
- If any angle reports a **BLOCKER** (`CHANGES_REQUESTED`):
  1. Dispatch targeted fixes to `spring-engineer`, `frontend-engineer`, or `contract-steward`.
  2. Re-run the affected review check until `PASS`.

## Step 2: Tiered Fresh Verification Gate
Run `verify-stack.mjs` against the **current, final** workspace state:
```bash
# Always mandatory CLI checks (Contract + Spring Tests + TS Typecheck/Lint/Unit/Build):
node ~/.gemini/config/plugins/swe-assist/scripts/verify-stack.mjs . --scope all --change <change-id>
```
- **Tiered E2E Rule**: If the change size is **`M` or `L`**, touches UI routes, AND `.factory/project.yaml` has `frontend.commands.e2e` configured (Playwright), run with `--e2e`:
  ```bash
  node ~/.gemini/config/plugins/swe-assist/scripts/verify-stack.mjs . --scope all --change <change-id> --e2e
  ```
  (If Playwright is not configured but dev servers are running and the user requested visual verification, delegate a focused UI smoke check to the `browser` subagent.)
- Every executed gate MUST exit `0`. The verification receipt is appended automatically to `.factory/changes/<change-id>/worklog.md`.

## Step 3: Ship & OpenSpec Archive
Once review and verification both pass:
1. **Merge Delta Specs**: Fold `.factory/changes/<change-id>/specs/<domain>/delta.md` (`ADDED / MODIFIED / REMOVED`) into living `.factory/specs/<domain>/spec.md`.
2. **Archive Change**: Move `.factory/changes/<change-id>/` to `.factory/changes/archive/YYYY-MM-DD-<change-id>/`.
3. **Finish Branch** (Superpowers-style clean closeout): Present the user with clear options:
   - Open a Pull Request (`gh pr create`) with the summary from `proposal.md` + `worklog.md` verification receipt,
   - Merge `feat/<change-id>` locally into base branch, or
   - Keep `feat/<change-id>` as-is for further work.
4. If the review uncovered any recurring pattern worth preventing permanently, suggest running `factory-correct`.
