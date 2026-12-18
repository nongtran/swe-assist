# SWE Assist — Software Factory Protocol

These invariants apply whenever working in a Java Spring Boot, React, Next.js, or TypeScript repository, or any workspace containing a `.factory/` directory.

1. **Repository Memory Is Authoritative**: When `.factory/` exists, treat `.factory/project.yaml`, `.factory/specs/`, `.factory/contracts/`, and `.factory/lessons.md` as authoritative project truth. Always read `.factory/lessons.md` before modifying code in that repo.
2. **Route Before Coding**: For non-trivial features, API contract updates, full-stack bugfixes, or refactors, invoke the `factory-router` skill first to select the right playbook (`explore`, `S/M/L feature`, `contract-sync`, `debug`, `correct`). Do not jump straight into editing production code on `M/L` changes without an approved spec.
3. **OpenAPI-First Invariant**: Never add, rename, or alter a Spring REST endpoint, request/response DTO field, or error shape without updating the OpenAPI contract and syncing React/Next.js TypeScript types in the same change. Never hand-copy backend DTO interfaces in TypeScript when generated OpenAPI types are configured.
4. **Pragmatic Slice TDD**: Write a failing test first (`RED -> GREEN -> REFACTOR`) for Spring Boot Domain/Service/Controller slices (`@WebMvcTest` / JUnit 5), bugfix regressions, and TypeScript business logic/hooks/Zod schemas. Use `tsc --noEmit` + React Testing Library / Playwright interaction tests for UI components.
5. **Fresh Verification Gate**: Never claim a task is done, fixed, or passing without running fresh verification commands against the current workspace state and observing exit code `0`.
6. **Unslop Diff Hygiene**: Keep diffs strictly scoped to the approved change. No speculative abstractions, no unrequested refactors of untouched files, and no redundant narration comments.
