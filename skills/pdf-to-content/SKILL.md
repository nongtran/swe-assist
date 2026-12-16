---
name: pdf-to-content
description: Convert PDF files (textbooks, System Design books, Design Patterns guides, Java docs, worksheets, or scanned PDFs) into structured website content (JSON, TypeScript, or Markdown/MDX) while minimizing LLM token usage. Use whenever a user wants to import or convert PDFs into lessons, articles, flashcards, interview Q&A, or knowledge-base entries in any repository.
---

# PDF to Content (Token-Saving 2-Stage Pipeline)

Use this skill to convert PDFs into structured content for **any** repository (`learn-english`, `interview-hub`, documentation sites, quiz/flashcard apps) with minimal token usage.

## Core Principles (Why This Saves 70–90% Tokens)
1. **Never send raw PDFs or page images to an LLM** when text can be extracted locally.
2. **Extract, clean, OCR, and chunk locally for 0 tokens** using the bundled CLI:
   `~/.gemini/config/plugins/swe-assist/skills/pdf-to-content/scripts/pdf-convert.mjs`
3. **Use a compact LLM schema + deterministic hydration**: only ask the LLM for high-value content (summaries, concepts, Q&A, code examples, trade-offs, flashcards). Fill IDs, slugs, timestamps, ordering, metadata, and file wiring deterministically in code.
4. **Always dry-run first (`--dry-run`)** to inspect detected chapters/units, scanned-PDF warnings, and exact token estimates before spending any API tokens.
5. **Always hash-cache** extracted text and raw LLM outputs in `.pdf-cache/` (gitignored) so retries, formatting tweaks, and incremental imports cost **0 tokens**.

---

## Step-by-Step Workflow for Any Target Repo

### Step 1: Inspect the Target Repo's Schema
Before generating anything, explore the target repo to understand:
- Where content lives (e.g., `src/data/`, `content/docs/`, `data/topics/*.json`, `posts/*.mdx`).
- The exact TypeScript interface, JSON schema, or Markdown frontmatter fields required.
- How new entries are registered (e.g., auto-imported `generated/index.ts`, directory glob, or sidebar config).
- Ensure `.pdf-cache/`, `.env*.local`, and raw PDF folders (e.g., `/context/` or `/pdfs/`) are in `.gitignore`.

### Step 2: Dry-Run Local Extraction (0 Tokens)
Run the bundled script from the target repo root:
```bash
SCRIPT="$HOME/.gemini/config/plugins/swe-assist/skills/pdf-to-content/scripts/pdf-convert.mjs"
node "$SCRIPT" ./path/to/pdfs --dry-run
```
Check the output:
- **Multi-chapter books** (e.g. System Design, Design Patterns, Java coursebooks): auto-splits on `Chapter` / `Unit` / `Lesson` / `Module` / `Part` / `Topic` headings. Use `--pages 10-45` or `--unit 1,2,3` to select specific chapters.
- **Single-topic PDFs** (cheatsheets, short guides): pass `--single --min-chars 300`.
- **Scanned / image-only PDFs** (`~0 chars/page` warning): pass `--ocr` to run local `ocrmypdf` into `.pdf-cache/ocr/` first (requires `brew install ocrmypdf` on macOS, 0 API tokens).

### Step 3: Define a Compact Schema & Prompt for the Target Repo
Create a repo-specific compact JSON Schema (`schema.json`) and concise system prompt (`prompt.txt`), or adapt one of the ready-made blueprints in [references/presets.md](./references/presets.md):
- **Technical Interview Hub** (`interview-hub`): System Design, Design Patterns, Java — generates topic overview, core concepts, architecture/trade-offs, concise code snippet, interview Q&A, and flashcards.
- **Language Learning**: Journeys, Vocab, Listening, Sentence Builder, Quizzes.

Keep the LLM schema minimal (omit IDs, slugs, order, XP, file paths — compute those deterministically in a tiny hydrator script).

### Step 4: Generate, Hydrate, Deduplicate & Verify
1. Ensure `GEMINI_API_KEY` is set in the shell or the target repo's `.env.local` (auto-loaded by `pdf-convert.mjs`).
2. Run a **1-unit test** first (`--limit 1`) to verify output quality:
   ```bash
   node "$SCRIPT" ./path/to/file.pdf \
     --schema ./scripts/pdf-schema.json \
     --prompt ./scripts/pdf-prompt.txt \
     --out ./.pdf-cache/raw-output \
     --model gemini-3.5-flash-lite \
     --fallback-model gemini-3.1-flash-lite \
     --limit 1
   ```
3. Run a small repo-specific hydrator script to transform the compact JSON into the repo's exact target files (JSON/TS/MDX), deduplicate IDs/slugs/terms against existing content, and update any registry index.
4. Run the repo's build/type-check command (e.g. `npm run build`) to confirm zero errors.

---

## Bundled Script Flags Reference (`pdf-convert.mjs`)
- `--dry-run` / `--extract-only`: Extract, clean, detect chapters/units, save `.txt` to `.pdf-cache/`, print token estimates (0 API calls).
- `--ocr`: Auto-OCR scanned PDFs locally with `ocrmypdf` into `.pdf-cache/ocr/` before extracting.
- `--pages <ranges>`: 1-indexed page ranges, e.g. `--pages 12-40,55-70`.
- `--single`: Treat entire extracted range as 1 unit (disable chapter/unit splitting).
- `--unit <indices>`: Only process specific detected unit numbers, e.g. `--unit 1,2,3`.
- `--max-chars <n>`: Cap cleaned chars per unit sent to LLM (default: `12000` ≈ ~3,000 input tokens).
- `--min-chars <n>`: Skip tiny stub sections below `<n>` chars (default: `1200`; use `300` for short cheatsheets).
- `--schema <path>`: Path to JSON Schema file for Gemini structured JSON output.
- `--prompt <path>`: Path to system prompt text file.
- `--out <dir>`: Output directory for generated JSON files (default: `./.pdf-cache/generated`).
- `--model <name>`: Primary Gemini model (default: `gemini-3.5-flash-lite`).
- `--fallback-model <name>`: Automatic fallback model on 503 demand spikes (default: `gemini-3.1-flash-lite`).
- `--limit <n>`: Max new units to generate in this run.
- `--delay <ms>`: Delay between API calls (default: `1200`).
- `--force`: Bypass local LLM cache and regenerate.
