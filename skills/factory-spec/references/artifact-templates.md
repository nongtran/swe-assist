# OpenSpec Artifact Templates (`.factory/changes/<id>/`)

## 1. Delta Spec Format (`specs/<domain>/delta.md`)
Keep deltas minimal and atomic so they merge cleanly into `.factory/specs/<domain>/spec.md` on archive:

```markdown
# Delta for <Domain>

## ADDED Requirements
### Requirement: <Short Title>
- The system MUST <observable behavior>.
- When <edge case>, the API MUST return HTTP <status> with RFC 9457 `ProblemDetail`.

## MODIFIED Requirements
### Requirement: <Existing Requirement Title>
- Previous: <concise prior rule>
- Updated: <new rule>

## REMOVED Requirements
### Requirement: <Deprecated Requirement Title>
- Reason: <why removed and migration impact>
```

## 2. OpenAPI Contract Delta (`contract-delta.yaml`)
Always specify `operationId`, explicit `required` fields, and `ProblemDetail` errors:

```yaml
openapi: 3.1.0
info:
  title: Delta - <change-id>
  version: 0.1.0
paths:
  /api/v1/orders:
    post:
      operationId: createOrder
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/CreateOrderRequest'
      responses:
        '201':
          description: Order created
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/OrderResponse'
        '400':
          description: Validation failed
          content:
            application/problem+json:
              schema:
                $ref: '#/components/schemas/ProblemDetail'
components:
  schemas:
    CreateOrderRequest:
      type: object
      required: [customerId, items]
      properties:
        customerId:
          type: string
          format: uuid
        items:
          type: array
          minItems: 1
          items:
            type: string
```

## 3. Wave-Ordered Task DAG (`tasks.md`)
Tag every task so `parallel_build.py` and engineers know exact ownership:
- `[CONTRACT]` — Wave 0 (`contract-steward`): OpenAPI merge + TS client/Zod regen.
- `[BE-SPRING]` — Wave 1 Backend (`spring-engineer`): Spring MVC slices + JUnit/`@WebMvcTest`.
- `[FE-NEXT]` — Wave 1 Frontend (`frontend-engineer`): Typed hooks/Zod + React/Next.js UI + Vitest/RTL.
- `[INTEGRATION]` — Wave 2: Worktree merge + `contract-check.mjs` + cross-stack wiring.
- `[VERIFY]` — Wave 2: `review_panel.py` + `verify-stack.mjs` + optional `M/L` Playwright E2E.
