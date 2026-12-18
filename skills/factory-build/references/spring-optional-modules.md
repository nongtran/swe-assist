# Progressive Spring Boot Optional Module Checklists

Load only the sections matching modules detected in `.factory/project.yaml` (`backend.modules`).

## When `jpa` / `flyway` / `liquibase` Detected
- **Entity Isolation**: Never return `@Entity` classes from `@RestController`; map explicitly to Java `record` DTOs in the service/mapper layer.
- **N+1 Prevention**: For collection/association reads, use `@EntityGraph`, explicit `JOIN FETCH`, or Spring Data projections. Avoid `FetchType.EAGER` on `@OneToMany` / `@ManyToMany`.
- **Transaction Boundaries**: Put `@Transactional` on the application service layer (never controllers). Use `@Transactional(readOnly = true)` for query methods.
- **Pagination**: Never return unbounded `findAll()` lists from public endpoints; accept `Pageable` with bounded max page size and map `Page<T>` to a stable `PageResponse<D>` DTO.
- **Schema Migrations**: Every schema change requires a versioned Flyway (`V{n}__{desc}.sql`) or Liquibase changelog. Never rely on `spring.jpa.hibernate.ddl-auto=update` in production.
- **Slice Testing**: Use `@DataJpaTest` (+ `@AutoConfigureTestDatabase(replace = NONE)` with Testcontainers when `testcontainers` is present) for custom queries and constraints.

## When `security` Detected
- **Deny-by-Default**: Configure `SecurityFilterChain` explicitly; never leave endpoints unintentionally `permitAll()`.
- **Method-Level Authz**: Enforce object/role authorization with `@PreAuthorize` (or domain-level ownership checks) on mutating and tenant-scoped endpoints.
- **CORS & CSRF**: Configure explicit allowed origins for Next.js/React dev & prod hosts; never use `*` with `allowCredentials(true)`. Keep CSRF enabled for cookie-based sessions; disable only for stateless Bearer JWT APIs.
- **Security Slice Tests**: Verify `401 Unauthorized` (unauthenticated) and `403 Forbidden` (wrong role/tenant) in `@WebMvcTest` using `@WithMockUser` / `SecurityMockMvcRequestPostProcessors.jwt()`.
