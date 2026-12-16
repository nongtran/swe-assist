# SWE Assist (Antigravity Plugin)

A global Software Engineering (SWE) assistance plugin bundling reusable skills for coding, system design, SWE learning, interview prep, debugging, and content workflows across any repository.

## Included Skills

### 1. `pdf-to-content`
A reusable, token-saving **PDF → Structured Content** pipeline for any repository — e.g.:
- **Technical interview hubs** (`interview-hub`: System Design chapters, Design Patterns, Java guides, Q&A flashcards, Markdown/MDX or JSON)
- **Language learning apps** (`learn-english`: Journeys, Vocab, Listening, Quizzes)
- **Documentation & study websites** (any JSON, TypeScript, or Markdown schema)

#### Quick CLI Usage (from any repo)
```bash
SCRIPT="$HOME/.gemini/config/plugins/swe-assist/skills/pdf-to-content/scripts/pdf-convert.mjs"

# 1. Inspect chapters/units & token estimates (0 tokens)
node "$SCRIPT" ./pdfs --dry-run

# 2. OCR scanned PDFs locally first, then extract (0 tokens)
node "$SCRIPT" ./pdfs/scanned-book.pdf --ocr --dry-run

# 3. Convert using a custom JSON schema + prompt into ./src/data/generated
node "$SCRIPT" ./pdfs/system-design.pdf \
  --schema ./pdf-schema.json \
  --prompt ./pdf-prompt.txt \
  --out ./src/data/generated \
  --model gemini-3.5-flash-lite \
  --fallback-model gemini-3.1-flash-lite
```

## Planned SWE Skill Areas
Add more skills under `skills/<skill-name>/SKILL.md` as you grow this bundle:
- Coding & refactoring workflows
- System design templates & trade-off reviews
- SWE interview prep (LeetCode patterns, system design, behavioral)
- Debugging & root-cause analysis runbooks

## Install / Share Across Machines
Clone the repository, install script dependencies, and symlink it into Antigravity's global plugins directory:
```bash
git clone git@github.com:nongtran/swe-assist.git ~/Documents/Working/swe-assist
cd ~/Documents/Working/swe-assist/skills/pdf-to-content && npm install
ln -s ~/Documents/Working/swe-assist ~/.gemini/config/plugins/swe-assist
```
