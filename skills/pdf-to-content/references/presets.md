# Reusable Schema & Prompt Presets

Adapt these compact schemas to match your target repository's exact data types, then hydrate IDs, slugs, categories, and file paths deterministically in code.

---

## Preset 1: Technical Interview Hub (`interview-hub`)
Great for **System Design**, **Design Patterns**, **Java / JVM / Concurrency**, **Databases**, and **Distributed Systems** PDFs.

### Compact JSON Schema (`interview-schema.json`)
```json
{
  "type": "object",
  "properties": {
    "title": { "type": "string", "description": "Concise topic title (e.g. Consistent Hashing, Strategy Pattern, Java Memory Model)" },
    "category": { "type": "string", "enum": ["System Design", "Design Patterns", "Java", "Databases", "Distributed Systems", "Concurrency", "Other"] },
    "difficulty": { "type": "string", "enum": ["Junior", "Mid", "Senior", "Staff"] },
    "summary": { "type": "string", "description": "2-3 sentence high-signal summary for quick interview revision" },
    "tags": { "type": "array", "items": { "type": "string" }, "description": "3-6 concise lowercase tags" },
    "keyConcepts": {
      "type": "array",
      "description": "4-6 core concepts from the PDF chapter",
      "items": {
        "type": "object",
        "properties": {
          "term": { "type": "string" },
          "explanation": { "type": "string", "description": "Clear, concise technical explanation" },
          "whenToUse": { "type": "string", "description": "Practical scenario or trigger" }
        },
        "required": ["term", "explanation", "whenToUse"]
      }
    },
    "tradeOffs": {
      "type": "array",
      "description": "3-4 engineering trade-offs, pros/cons, or failure modes",
      "items": {
        "type": "object",
        "properties": {
          "aspect": { "type": "string" },
          "pros": { "type": "string" },
          "cons": { "type": "string" }
        },
        "required": ["aspect", "pros", "cons"]
      }
    },
    "codeExample": {
      "type": "object",
      "description": "Optional concise, idiomatic code or architecture snippet (e.g. Java or Mermaid)",
      "properties": {
        "language": { "type": "string" },
        "title": { "type": "string" },
        "code": { "type": "string" },
        "walkthrough": { "type": "string" }
      },
      "required": ["language", "title", "code", "walkthrough"]
    },
    "interviewQuestions": {
      "type": "array",
      "description": "4-5 realistic interview questions with strong, structured answers",
      "items": {
        "type": "object",
        "properties": {
          "question": { "type": "string" },
          "answer": { "type": "string", "description": "Concise, senior-level answer" },
          "followUp": { "type": "string", "description": "Common interviewer follow-up probe" },
          "commonPitfall": { "type": "string", "description": "Mistake candidates often make" }
        },
        "required": ["question", "answer", "followUp", "commonPitfall"]
      }
    },
    "quiz": {
      "type": "array",
      "description": "3-4 multiple-choice self-check questions",
      "items": {
        "type": "object",
        "properties": {
          "question": { "type": "string" },
          "options": { "type": "array", "items": { "type": "string" } },
          "correctIndex": { "type": "integer" },
          "explanation": { "type": "string" }
        },
        "required": ["question", "options", "correctIndex", "explanation"]
      }
    }
  },
  "required": ["title", "category", "difficulty", "summary", "tags", "keyConcepts", "tradeOffs", "interviewQuestions", "quiz"]
}
```

### System Prompt (`interview-prompt.txt`)
```text
You are a Staff Software Engineer designing concise, high-signal technical interview prep content.
Convert the provided book/PDF excerpt into structured JSON matching the schema.
Rules:
- Stay strictly grounded in the technical concepts, architectures, patterns, and Java/system details in the excerpt.
- Prioritize interview signal: clear trade-offs, failure modes, complexity/scalability notes, and crisp answers.
- Keep code examples short, idiomatic, and self-contained (prefer Java for Design Patterns / Java topics, or clean pseudocode/Mermaid for System Design).
- Output ONLY valid JSON matching the schema.
```

---

## Preset 2: Markdown / MDX Conversion Pattern
If the target repo uses Markdown/MDX files (e.g., Docusaurus, Nextra, Astro Starlight, Hugo, VitePress):
1. Generate compact JSON using Preset 1 (structured JSON is far more reliable and cheaper to validate than raw Markdown).
2. Deterministically render each JSON file into `<slug>.mdx` with YAML frontmatter (`title`, `category`, `difficulty`, `tags`, `summary`), sections (`## Key Concepts`, `## Trade-offs`, `## Code Example`, `## Interview Questions`), and callouts.
3. Because the raw JSON is cached in `.pdf-cache/`, you can tweak your Markdown template and re-render all pages for **0 tokens**.
