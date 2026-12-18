# SWE Assist (Antigravity Plugin)

A global **Multi-Agent Software Factory (SDLC)** and SWE utility plugin for Antigravity, purpose-built for **Java 21 / Spring Boot 3.x** and **React / Next.js / TypeScript** repositories (both full-stack monorepos and single-stack repos), plus token-saving **PDF → Structured Content** conversion.

## Architecture Overview

`swe-assist` combines proven SDLC patterns from **OpenSpec** (delta specs & living repo memory), **Superpowers** (hard human gates, Git Worktree isolation, Pragmatic Slice TDD, 4-phase debugging, fresh verification), and **`pstack`** (playbook router, multi-angle review panel, `/unslop`, worklogs, `/correct` permanent prevention, tiered model routing):

- **Always-On Protocol** (`rules/AGENTS.md`): Compact `< 3 KB` invariants enforcing OpenAPI-first sync, Pragmatic Slice TDD, fresh verification, and unslop diff hygiene.
- **Lifecycle Hooks** (`hooks.json`):
  - `SessionStart` (`hooks/session-detect.mjs`): Zero-token `< 50ms` stack & `.factory/` detector (silent no-op on unrelated repos).
  - `PreToolUse` (`hooks/safety-guard.mjs`): Blocks force-pushing to `main`/`master` and prompts before `-DskipTests`, `-x test`, or `--no-verify`.
- **Specialized Agents** (`agents/`):
  - `factory-architect` — Adaptive `S`/`M`/`L` OpenSpec & Wave-DAG planning
  - `contract-steward` — Adaptive Dual-Mode OpenAPI 3.1 (`spec-first` & `springdoc-code-first`) ↔ TypeScript/Zod sync
  - `spring-engineer` — Java 21 + Spring Boot 3.x MVC (`record` DTOs, `jakarta.validation`, RFC 9457 `ProblemDetail`, JUnit 5 / `@WebMvcTest`)
  - `frontend-engineer` — React / Next.js / strict TypeScript (`openapi-typescript` + `openapi-fetch` + Zod + TanStack Query + Vitest/RTL)
  - `factory-reviewer` — Strictly read-only 2-stage specialist auditor
- **SDLC Skills** (`skills/`):
  - `factory-router` — Single front-door playbook dispatcher
  - `factory-spec` — No-code `explore` mode + Adaptive `S`/`M`/`L` OpenSpec authoring + hard sign-off gate
  - `factory-contract` — OpenAPI-first contract sync & drift audit
  - `factory-build` — Git Worktree parallel build + Pragmatic Slice TDD
  - `factory-review-verify` — 4-angle parallel review panel, Tiered Fresh Verification, & OpenSpec delta archive
  - `factory-debug` — 4-phase full-stack root-cause analysis (Next.js ↔ HTTP/Auth ↔ Spring ↔ DB)
  - `factory-correct` — Converts recurring mistakes into permanent Java **ArchUnit**, **ESLint/TS**, or `.factory/lessons.md` guards
  - `pdf-to-content` — Token-saving PDF → Structured Content pipeline
- **Multi-Agent Python Workflows** (`workflows/`):
  - `parallel_build.py` — Wave 0 Contract Lock → Parallel Git Worktree BE/FE Execution → Clean Merge & Contract Check
  - `review_panel.py` — 4-angle parallel review with tiered model routing (`pro` / `inherit` / `flash`)
  - `contract_drift_audit.py` — `flash` surface scan + `pro` semantic contract synthesis

## Quick CLI Usage (Zero-Token Factory Helpers)

```bash
SCRIPTS="$HOME/.gemini/config/plugins/swe-assist/scripts"

# 1. Inspect detected Spring Boot / React / Next.js stack & contract mode
node "$SCRIPTS/detect-stack.mjs" . --yaml

# 2. Initialize .factory/ and scaffold a Medium (or Small/Large) change
node "$SCRIPTS/factory-init.mjs" . --change feat-order-checkout --size M

# 3. Run zero-token OpenAPI <-> Spring <-> Frontend drift check
node "$SCRIPTS/contract-check.mjs" .

# 4. Run fresh verification gate and append receipt to worklog.md
node "$SCRIPTS/verify-stack.mjs" . --scope all --change feat-order-checkout
```

## Included Utility Skill: `pdf-to-content`

A reusable, token-saving **PDF → Structured Content** pipeline for any repository:
```bash
SCRIPT="$HOME/.gemini/config/plugins/swe-assist/skills/pdf-to-content/scripts/pdf-convert.mjs"

node "$SCRIPT" ./pdfs --dry-run
node "$SCRIPT" ./pdfs/scanned-book.pdf --ocr --dry-run
node "$SCRIPT" ./pdfs/system-design.pdf \
  --schema ./pdf-schema.json \
  --prompt ./pdf-prompt.txt \
  --out ./src/data/generated \
  --model gemini-3.5-flash-lite \
  --fallback-model gemini-3.1-flash-lite
```

## Install / Share Across Machines

```bash
git clone git@github.com:nongtran/swe-assist.git ~/Documents/Working/swe-assist
cd ~/Documents/Working/swe-assist/skills/pdf-to-content && npm install
ln -s ~/Documents/Working/swe-assist ~/.gemini/config/plugins/swe-assist
```

## Run Plugin Self-Tests

```bash
node --test tests/factory-scripts.test.mjs
```
