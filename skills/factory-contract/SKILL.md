---
name: factory-contract
description: >-
  Adaptive Dual-Mode OpenAPI 3.1 contract synchronization skill for Java Spring Boot
  and React/Next.js/TypeScript. Supports both Spec-First and Springdoc Code-First
  workflows, deterministic zero-token drift checks, and deep multi-agent semantic audits.
---

# Factory Contract (Adaptive Dual-Mode OpenAPI Sync)

Keep the HTTP/JSON contract between **Java Spring Boot** and **React / Next.js / TypeScript** 100% aligned with zero manual DTO duplication.

Read [openapi-conventions.md](./references/openapi-conventions.md) for Java 21 / Spring Boot 3.x <-> OpenAPI 3.1 <-> TypeScript/Zod mapping rules.

## Step 1: Check Contract Mode
Inspect `contract.mode`, `contract.specPath`, and `frontend.commands.codegen` in `.factory/project.yaml`.

### Mode A: `spec-first` (Default)
1. Merge `.factory/changes/<id>/contract-delta.yaml` into the canonical OpenAPI spec (`contract.specPath`).
2. Run the frontend TypeScript generator (e.g., `openapi-typescript`, `orval`, or `frontend.commands.codegen`):
   ```bash
   # Typical openapi-typescript command if no package.json script is defined:
   npx openapi-typescript .factory/contracts/openapi.yaml -o <tsOutputPath>
   ```
3. If `openapi-generator` is configured in Spring (`pom.xml`/`build.gradle`), run code generation; otherwise hand the locked OpenAPI spec to `spring-engineer` so Java `record` DTOs and `@RestController` routes match it 1:1.

### Mode B: `springdoc-code-first`
1. Confirm `contract-delta.yaml` matches the planned Java `record` DTOs, `jakarta.validation` annotations, and `@RestController` routes.
2. After `spring-engineer` updates Spring endpoints, export the live OpenAPI JSON/YAML from Springdoc (via Springdoc Maven/Gradle plugin or test slice exporting `/v3/api-docs.yaml`) into `contract.specPath`.
3. Regenerate the frontend TypeScript types/client from the exported OpenAPI spec.

## Step 2: Zero-Token Static Drift Check
Always run the deterministic checker first:
```bash
node ~/.gemini/config/plugins/swe-assist/scripts/contract-check.mjs .
```
Fix any missing routes, duplicate `operationId`s, or invalid OpenAPI 3.x structure before moving on.

## Step 3: Deep Semantic Drift Audit (When Requested or Before Major Releases)
When checking subtle type/semantic mismatches (nullability, enum sets, `BigDecimal` precision, ISO date formats, `ProblemDetail` fields), run the multi-agent workflow:
```text
run_workflow(
  ScriptPath="/Users/nongtran/.gemini/config/plugins/swe-assist/workflows/contract_drift_audit.py",
  Description="Audit semantic OpenAPI drift across Spring Boot and React/Next.js",
  Args={"repo_root": "<workspace-root>"}
)
```
(Replace `/Users/nongtran` with the current user's `$HOME` if different.)
