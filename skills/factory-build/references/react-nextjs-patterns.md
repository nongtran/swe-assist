# Progressive React / Next.js / TypeScript Integration Patterns

Match the pattern configured in `.factory/project.yaml` (`frontend.integrationStyle`).

## Pattern 1: Next.js App Router BFF (`bff` / `hybrid`)
Use when Next.js Server Components, Route Handlers (`app/api/**`), or Server Actions proxy authenticated calls to Spring Boot:
- **Server-First Data Fetching**: Fetch read data directly inside async Server Components using `openapi-fetch` with server-side `SPRING_API_URL` and forwarded auth headers/cookies (`cookies()`).
- **Client Boundaries**: Keep `'use client'` only on leaf interactive components (forms, modals, optimistic lists). Never pass server secrets or raw tokens to client props.
- **Mutations & Revalidation**: Perform mutations through Server Actions or Route Handlers, validate inputs with Zod, call Spring Boot via the typed OpenAPI client, handle `ProblemDetail` cleanly, and call `revalidateTag(...)` / `revalidatePath(...)` on success.
- **Waterfall Prevention**: Launch independent Spring requests concurrently with `Promise.all(...)` and stream slow panels via `<Suspense>`.

## Pattern 2: Direct React / Next.js Client + TanStack Query (`direct`)
Use for Vite/React SPAs or client-heavy dashboards calling Spring Boot directly:
- **Typed Query Hooks**: Wrap `openapi-fetch` calls inside TanStack Query (`useQuery` / `useMutation`) with centralized query key factories (`orderKeys.detail(id)`).
- **Cache Invalidation**: Always call `queryClient.invalidateQueries({ queryKey: ... })` inside `onSuccess` of mutations.
- **Error Handling**: Parse `application/problem+json` responses into a typed `ApiProblemError` so forms can map field errors and display `detail` cleanly.

## Shared TypeScript & Testing Standards
- **No Duplicate DTOs**: Always import types from the generated OpenAPI schema (`components['schemas'][...]`).
- **Zod Alignment**: Validate form payloads with Zod and assert assignability to the generated OpenAPI request type (`satisfies components['schemas']['Create...Request']`).
- **Testing**: Unit-test hooks, mappers, and Zod schemas with Vitest (RED-GREEN TDD); test interactive UI components with React Testing Library mocking the typed API client.
