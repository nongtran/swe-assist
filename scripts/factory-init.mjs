#!/usr/bin/env node
/**
 * Idempotent initializer for the .factory/ workspace directory in any target repo.
 *
 * Usage:
 *   node scripts/factory-init.mjs [repo-path] [--change <id>] [--size S|M|L]
 *                                 [--contract-mode spec-first|springdoc-code-first] [--force]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectStack, toYaml } from './detect-stack.mjs';

const OPENAPI_SKELETON = `openapi: 3.1.0
info:
  title: Service API
  version: 0.1.0
  description: Canonical OpenAPI 3.1 contract shared between Spring Boot and React/Next.js.
paths: {}
components:
  schemas:
    ProblemDetail:
      type: object
      description: RFC 9457 Problem Details for HTTP APIs (Spring Boot 3+ ProblemDetail)
      properties:
        type:
          type: string
          format: uri
        title:
          type: string
        status:
          type: integer
        detail:
          type: string
        instance:
          type: string
      required:
        - title
        - status
`;

const LESSONS_TEMPLATE = `# Factory Lessons & Structural Guards

Permanent repo-specific rules captured by \`factory-correct\`.
Every agent MUST read this file before modifying code in this repository.

## Java / Spring Boot
<!-- Add permanent backend lessons & ArchUnit pointers here -->

## React / Next.js / TypeScript
<!-- Add permanent frontend lessons & ESLint/TS rule pointers here -->

## OpenAPI Contract
<!-- Add permanent API contract lessons here -->
`;

function writeIfMissing(filePath, content, force = false) {
  if (!force && fs.existsSync(filePath)) return false;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  return true;
}

function ensureGitignore(repoRoot) {
  const giPath = path.join(repoRoot, '.gitignore');
  const entry = '.factory/.worktrees/';
  if (!fs.existsSync(giPath)) {
    fs.writeFileSync(giPath, `# swe-assist ephemeral parallel worktrees\n${entry}\n`, 'utf8');
    return true;
  }
  const current = fs.readFileSync(giPath, 'utf8');
  if (current.includes(entry)) return false;
  const suffix = current.endsWith('\n') ? '' : '\n';
  fs.writeFileSync(giPath, `${current}${suffix}\n# swe-assist ephemeral parallel worktrees\n${entry}\n`, 'utf8');
  return true;
}

function scaffoldChange(repoRoot, changeId, size = 'M') {
  const changeDir = path.join(repoRoot, '.factory', 'changes', changeId);
  const created = [];
  const today = new Date().toISOString().slice(0, 10);

  const contractDelta = `# OpenAPI 3.1 delta for change: ${changeId}
# Describe only ADDED, MODIFIED, or REMOVED endpoints and schemas.
openapi: 3.1.0
info:
  title: Delta - ${changeId}
  version: 0.1.0
paths: {}
components:
  schemas: {}
`;

  const worklog = `# Worklog: ${changeId}

- **Created**: ${today}
- **Size**: ${size}
- **Status**: SPEC_DRAFT

## Timeline
- ${today}: Scaffolded change workspace via \`factory-init.mjs\`.

## Verification Receipts
<!-- Appended automatically by verify-stack.mjs -->
`;

  if (size === 'S') {
    const brief = `# Change Brief (Small): ${changeId}

## Goal
<!-- One-paragraph description of why and what changes -->

## Delta Requirements
### ADDED
- ...

### MODIFIED
- ...

## Acceptance Criteria
- [ ] Contract synced (OpenAPI + Spring DTO + TypeScript types)
- [ ] Tests added & passing
- [ ] Fresh verification passed (exit 0)

## Tasks
- [ ] \`[CONTRACT]\` Update \`contract-delta.yaml\` & sync types
- [ ] \`[BE-SPRING]\` Implement Spring slice + tests
- [ ] \`[FE-NEXT]\` Implement React/Next.js slice + tests
- [ ] \`[VERIFY]\` Run \`verify-stack.mjs\`
`;
    if (writeIfMissing(path.join(changeDir, 'brief.md'), brief)) created.push('brief.md');
  } else {
    const proposal = `# Proposal: ${changeId}

## Why
<!-- Problem statement & business context -->

## Scope
- In scope:
- Out of scope (non-goals):

## Acceptance Criteria
- [ ] ...
`;
    const delta = `# Delta Spec: ${changeId}

## ADDED Requirements
### Requirement: <Name>
- The system MUST ...

## MODIFIED Requirements
<!-- Existing requirement changes -->

## REMOVED Requirements
<!-- Deprecated or removed behavior -->
`;
    const design = `# Technical Design: ${changeId}

## Backend (Java 21 / Spring Boot 3.x)
- Controller / Endpoints:
- Request / Response \`record\` DTOs & \`jakarta.validation\`:
- Service / Domain Logic:
- Persistence / Migrations (if applicable):
- Error Handling (RFC 9457 \`ProblemDetail\`):

## Frontend (React / Next.js / TypeScript)
- Routes & RSC vs \`'use client'\` Boundaries:
- Data Fetching & OpenAPI Client / Cache Invalidation:
- Forms & Zod Validation:
- Loading / Error / Empty States:

## Testing Strategy (Pragmatic Slice TDD)
- Spring: JUnit 5 + \`@WebMvcTest\` (+ \`@DataJpaTest\` if JPA)
- Frontend: \`tsc --noEmit\` + Vitest / RTL (+ Playwright E2E if UI flow)
`;
    const tasks = `# Task DAG: ${changeId}

## Wave 0 — Contract Lock
- [ ] \`[CONTRACT]\` Finalize \`contract-delta.yaml\`, merge into canonical OpenAPI, and sync generated TypeScript types

## Wave 1 — Parallel Implementation
### Backend Track
- [ ] \`[BE-SPRING]\` Write failing \`@WebMvcTest\` / unit tests and implement Spring MVC slice

### Frontend Track
- [ ] \`[FE-NEXT]\` Implement typed hooks/Zod schemas (TDD) and React/Next.js UI slice

## Wave 2 — Integration, Review & Verification
- [ ] \`[INTEGRATION]\` Merge track worktrees and run \`contract-check.mjs\`
- [ ] \`[VERIFY]\` Run \`review_panel.py\` and \`verify-stack.mjs --change ${changeId}\`
`;
    if (writeIfMissing(path.join(changeDir, 'proposal.md'), proposal)) created.push('proposal.md');
    if (writeIfMissing(path.join(changeDir, 'specs', 'core', 'delta.md'), delta)) created.push('specs/core/delta.md');
    if (writeIfMissing(path.join(changeDir, 'design.md'), design)) created.push('design.md');
    if (writeIfMissing(path.join(changeDir, 'tasks.md'), tasks)) created.push('tasks.md');
  }

  if (writeIfMissing(path.join(changeDir, 'contract-delta.yaml'), contractDelta)) created.push('contract-delta.yaml');
  if (writeIfMissing(path.join(changeDir, 'worklog.md'), worklog)) created.push('worklog.md');

  return { changeDir, created };
}

export function initFactory(repoRoot, options = {}) {
  const absRoot = path.resolve(repoRoot || process.cwd());
  const profile = detectStack(absRoot);
  if (options.contractMode) {
    profile.contract.mode = options.contractMode;
  }

  const factoryDir = path.join(absRoot, '.factory');
  fs.mkdirSync(path.join(factoryDir, 'specs'), { recursive: true });
  fs.mkdirSync(path.join(factoryDir, 'contracts'), { recursive: true });
  fs.mkdirSync(path.join(factoryDir, 'changes', 'archive'), { recursive: true });

  const created = [];
  if (writeIfMissing(path.join(factoryDir, 'project.yaml'), toYaml(profile) + '\n', Boolean(options.force))) {
    created.push('.factory/project.yaml');
  }
  if (writeIfMissing(path.join(factoryDir, 'lessons.md'), LESSONS_TEMPLATE, false)) {
    created.push('.factory/lessons.md');
  }
  if (profile.contract.specPath === '.factory/contracts/openapi.yaml') {
    if (writeIfMissing(path.join(factoryDir, 'contracts', 'openapi.yaml'), OPENAPI_SKELETON, false)) {
      created.push('.factory/contracts/openapi.yaml');
    }
  }
  if (ensureGitignore(absRoot)) {
    created.push('.gitignore (added .factory/.worktrees/)');
  }

  let changeResult = null;
  if (options.change) {
    changeResult = scaffoldChange(absRoot, options.change, (options.size || 'M').toUpperCase());
  }

  return { absRoot, profile, created, changeResult };
}

function parseArgs(argv) {
  const opts = { repo: process.cwd(), change: null, size: 'M', contractMode: null, force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--change') opts.change = argv[++i];
    else if (a === '--size') opts.size = argv[++i];
    else if (a === '--contract-mode') opts.contractMode = argv[++i];
    else if (a === '--force') opts.force = true;
    else if (!a.startsWith('--')) opts.repo = a;
  }
  return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  const res = initFactory(opts.repo, opts);
  process.stdout.write(JSON.stringify({
    topology: res.profile.topology,
    contractMode: res.profile.contract.mode,
    specPath: res.profile.contract.specPath,
    created: res.created,
    change: res.changeResult ? { dir: path.relative(res.absRoot, res.changeResult.changeDir), created: res.changeResult.created } : null,
  }, null, 2) + '\n');
}
