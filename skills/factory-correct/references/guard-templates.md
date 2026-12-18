# Permanent Structural Guard Templates (`factory-correct`)

## 1. Java Spring Boot — ArchUnit Guards (`src/test/java/.../ArchitectureTest.java`)

```java
@AnalyzeClasses(packages = "com.example.app", importOptions = ImportOption.DoNotIncludeTests.class)
class ArchitectureTest {

    @ArchTest
    static final ArchRule no_field_injection =
        GeneralCodingRules.NO_CLASSES_SHOULD_USE_FIELD_INJECTION;

    @ArchTest
    static final ArchRule controllers_must_not_depend_on_repositories =
        noClasses()
            .that().areAnnotatedWith(RestController.class)
            .should().dependOnClassesThat().resideInAPackage("..repository..");

    @ArchTest
    static final ArchRule controllers_must_not_expose_jpa_entities =
        methods()
            .that().areDeclaredInClassesThat().areAnnotatedWith(RestController.class)
            .and().arePublic()
            .should().notHaveRawReturnType(annotatedWith(jakarta.persistence.Entity.class));
}
```

## 2. React / Next.js / TypeScript — ESLint Guards (`eslint.config.mjs`)

Prevent client components from importing server-only modules and enforce using the typed OpenAPI client instead of raw `fetch('/api/...')`:

```js
{
  rules: {
    'no-restricted-imports': ['error', {
      paths: [
        { name: 'server-only', message: 'Do not import server-only modules in client code.' }
      ],
    }],
    'no-restricted-syntax': ['error', {
      selector: "CallExpression[callee.name='fetch'][arguments.0.value=/^\\/api\\//]",
      message: 'Use the typed OpenAPI client (src/lib/api/client.ts) instead of raw fetch("/api/...").',
    }],
  },
}
```

## 3. `.factory/lessons.md` Entry Format
Keep every entry ultra-concise (max 3 lines) so it stays low-token when loaded by every agent:
```markdown
- **No JPA entities in `@RestController` returns**: Always map to Java `record` DTOs matching `openapi.yaml`. Enforced by `ArchitectureTest#controllers_must_not_expose_jpa_entities`.
```
