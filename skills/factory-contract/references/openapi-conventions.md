# OpenAPI 3.1 Conventions (Spring Boot 3.x <-> React / Next.js / TypeScript)

## 1. Type Mapping Matrix

| Java 21 / Spring Boot 3.x | OpenAPI 3.1 | TypeScript (`openapi-typescript`) | Notes |
| :--- | :--- | :--- | :--- |
| `UUID` | `type: string, format: uuid` | `string` | Validate format in Zod with `z.string().uuid()` |
| `Instant` / `OffsetDateTime` | `type: string, format: date-time` | `string` | Always serialize as UTC ISO-8601 |
| `LocalDate` | `type: string, format: date` | `string` | `YYYY-MM-DD` |
| `BigDecimal` (money/rates) | `type: string, pattern: "^-?\\d+(\\.\\d{1,4})?$"` | `string` | Avoid JS `number` IEEE-754 rounding bugs |
| `enum Status { ... }` | `type: string, enum: [...]` | `'OPEN' \| 'CLOSED'` | Keep `UPPER_SNAKE_CASE` consistent across stacks |
| `Page<T>` / `Slice<T>` | Explicit `PageResponse` wrapper schema | `components['schemas']['PageResponse']` | Never return raw Spring `PageImpl` JSON directly; map to a stable DTO (`items`, `page`, `size`, `totalElements`, `totalPages`) |
| `ProblemDetail` (RFC 9457) | `$ref: '#/components/schemas/ProblemDetail'` | `components['schemas']['ProblemDetail']` | Content-Type `application/problem+json` |

## 2. Recommended Frontend Client Setup (`openapi-typescript` + `openapi-fetch`)
```ts
import createClient from 'openapi-fetch';
import type { paths } from './schema.d.ts';

export const apiClient = createClient<paths>({
  baseUrl: process.env.NEXT_PUBLIC_API_URL ?? process.env.SPRING_API_URL,
});
```
- Zero runtime bloat, works identically in **Next.js Server Components**, **Route Handlers / Server Actions (BFF)**, and **Client Components / TanStack Query**.
- For runtime form validation, derive or mirror OpenAPI constraints in Zod (`z.object(...)`) and keep `z.infer<typeof FormSchema>` assignable to `components['schemas']['Create...Request']` via `satisfies`.

## 3. Spring Boot 3.x Controller & `ProblemDetail` Pattern
```java
@RestController
@RequestMapping("/api/v1/orders")
public class OrderController {
    private final OrderService orderService;

    public OrderController(OrderService orderService) {
        this.orderService = orderService;
    }

    @PostMapping
    public ResponseEntity<OrderResponse> createOrder(@Valid @RequestBody CreateOrderRequest request) {
        OrderResponse created = orderService.create(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }
}
```
Enable RFC 9457 globally in `application.yml`:
```yaml
spring:
  mvc:
    problemdetails:
      enabled: true
```
