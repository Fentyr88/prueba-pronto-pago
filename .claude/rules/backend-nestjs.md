---
paths:
  - "backend/**"
---

# Backend — NestJS + Prisma + PostgreSQL + Jest

`clean-code.md` applies on top. Domain design, contract, and error codes live in
`business-rules.md`.

---

## 1. Architecture: layered modular monolith

```
Controller ──▶ Service ──▶ (Repository) ──▶ PrismaService ──▶ PostgreSQL
```

| Unit | Does | Never does |
|---|---|---|
| Controller | Receives a validated DTO, calls one service method, returns a DTO | Business rules, Prisma, error mapping |
| Service | Business rules, orchestration, transactions | Know about HTTP |
| Repository (optional) | Raw or complex queries | Business decisions |
| Pure functions | Pricing, dates, eligibility, mappers | I/O |

- A feature uses another one only through its **exported service**. `common/` depends on no feature.
- Inject `PrismaService` directly by default. Add a concrete repository for raw SQL, locks, or
  reused queries. Add an interface only for a real boundary: here, only `TreasuryGateway`.
- The service opens the transaction. Everything inside receives `tx: Prisma.TransactionClient`;
  using `this.prisma` inside a transaction is a bug.

```
backend/
├── prisma/            schema.prisma, migrations/, seed.ts
├── src/
│   ├── main.ts, app.setup.ts, app.module.ts
│   ├── config/        env.validation.ts
│   ├── prisma/        prisma.module.ts, prisma.service.ts
│   ├── common/        errors/, filters/, middleware/, clock/, idempotency/
│   ├── auth/  invoices/  pricing/  negotiations/  credit-lines/
│   └── disbursements/  treasury/  health/
└── test/              setup/, <feature>.e2e-spec.ts
```

- Files: `<feature>.module|controller|service|repository|mapper.ts`, `dto/`,
  `<name>.guard|filter|middleware|decorator.ts`. Flat folders, kebab-case.
- Create a folder only with its first file. What one feature uses stays in that feature.

---

## 2. Versions and quality gates

- Node 22.20.0 (`.nvmrc`), NestJS 11, TypeScript 5.9 with `strict`, Prisma **6.19.3 exact** in both
  packages, PostgreSQL 17, Jest, pnpm. Commit `pnpm-lock.yaml`.
- Husky, Prettier, and the shared ESLint rules are in `CLAUDE.md`. `backend/eslint.config.mjs` adds:
  - Node and Jest globals;
  - in `pricing/`, `no-restricted-syntax` against `Number()`, `parseFloat`, and `Math.round`.

---

## 3. Prisma and PostgreSQL

- Models in PascalCase and fields in camelCase, mapped to snake_case with `@@map` and `@map`.
- Money is only `Decimal @db.Decimal(14, 2)`; never `Int` or `Float`. Instants are `timestamptz`;
  due and value dates are `@db.Date`.
- Invariants live in the database: unique, foreign keys, and `CHECK`. Checks, partial indexes, and
  triggers go in SQL inside the migration. Never edit an applied migration.
- The seed is idempotent. Nothing destructive runs on startup.
- Raw SQL only with tagged templates (`$queryRaw`, `Prisma.sql`), never `$queryRawUnsafe`.
- Use `select` for the needed fields and avoid N+1.

**Transactions**

- Always bounded: `$transaction(callback, { maxWait: 2_000, timeout: 5_000 })` as named constants.
- `READ COMMITTED` plus conditional updates, row locks, and constraints. No read-then-write in
  memory and no in-process locks.
- Follow the lock order in `business-rules.md` §5.
- No network call, treasury included, inside a transaction.
- Expected rejections that must be stored are returned, not thrown: throwing rolls back.

**Pool:** one `PrismaClient` per process, with `connection_limit` and `pool_timeout` from validated
configuration. `instances × limit + 10 < max_connections`.

**Lists:** server-side `{ items, page, pageSize, total }`, maximum 50, with `id` as tie-breaker.

---

## 4. HTTP, security, and errors

- `configureApp(app)` is shared by `main.ts` and the e2e tests: `/api` prefix, correlation
  middleware first, `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })`, global
  filter, helmet, CORS with an explicit origin, JSON body limit, shutdown hooks.
- `forbidNonWhitelisted` matters here: a client that sends amounts or states gets `400`.
- Every input goes through a DTO with `class-validator` and an anchored pattern.
- **Guards:** `JwtAuthGuard`, `RateLimitGuard`, and `RolesGuard` are global and run in that order. Only
  `@Public()` opts out of the token, and only health and login use it. Every other route declares
  `@Roles()`; without it, the answer is `403`.
- **JWT:** HS256 with the algorithm pinned, issuer, audience, 30 minutes, secret of at least 32
  characters from configuration. Passwords are hashed with `scrypt` and compared in constant time.
- Unknown user and wrong password answer the same. Rate-limit login.
- **Ownership is part of the query** (`where: { id, supplierId }`), never a later check. A foreign
  resource is a `404`, identical to a missing one.
- Services throw `DomainError(code, details)`. Only `AllExceptionsFilter` maps codes to HTTP.

| Error | Response |
|---|---|
| `DomainError` | Status and code of the catalog |
| Validation, malformed JSON | `400 VALIDATION_FAILED` |
| Body over the size limit | `413 PAYLOAD_TOO_LARGE` |
| Request limit exceeded | `429 TOO_MANY_REQUESTS` with `Retry-After` |
| `P2002` not handled | `409`, without the constraint name |
| Database down, pool or transaction timeout | `503 SERVICE_UNAVAILABLE` with `Retry-After` |
| Anything else | `500 INTERNAL_ERROR` |

- Never expose Prisma messages, SQL, stack traces, or constraint names.
- Document routes with Swagger decorators. The export goes to `docs/openapi.json`.

---

## 5. Configuration, logs, and background work

- One root `.env`, ignored by git, validated at startup. `.env.example` lists every variable
  **without real values** and is updated in the same commit as the variable.
- JSON logs with the Nest logger. Each business line has `correlationId`, ids, outcome, and
  duration. Never log passwords, tokens, or connection strings.
  Each `401`, `403`, and `429` leaves one warning with its code and nothing about the user.
- The correlation id comes from `x-correlation-id` when valid, or is generated. It is returned in
  the response, stored in audit rows and in the outbox message, and reused by the worker.
- Workers poll in short batches, survive a failure of one message, and stop cleanly on shutdown.
- Inject `ClockService` for business time; never call `new Date()` in a feature for it.

---

## 6. Testing

Test business rules and required scenarios, not framework wiring, mappers, or getters.

| Level | Proves | Mocks |
|---|---|---|
| **Unit** (`src/**/*.spec.ts`) | Pricing, dates, eligibility, transitions, service decisions | Outside the unit only |
| **E2E** (`test/*.e2e-spec.ts`) | ES-01 to ES-12, constraints, transactions, concurrency, authorization | None; real PostgreSQL |

- Write the test first. The expected value comes from the statement or a hand calculation, never
  from the code under test.
- Every test follows **Arrange, Act, Assert**, separated by blank lines, without comments.
- Names: `method_scenario_expectedResult`. One behavior per test.
- Compare money as text with `toBe`.
- Database invariants and concurrency are proven only against PostgreSQL.
- Every fixed bug gets a regression test. There is no coverage target.

**Unit**

```ts
it('calculateInvoicePricing_whenDiscountEndsInHalfCent_roundsUp', () => {
    const amount = new Prisma.Decimal('1006.00')
    const annualRate = new Prisma.Decimal('0.0900')

    const pricing = calculateInvoicePricing({ amount, termDays: 30, annualRate })

    expect(pricing.discount.toFixed(2)).toBe('7.55')
})
```

**E2E**

```ts
it('confirm_whenTwoSuppliersExceedTheLimit_confirmsOnlyOne', async () => {
    const [firstQuote, secondQuote] = await createCompetingQuotes(app)

    const responses = await Promise.all([confirm(firstQuote), confirm(secondQuote)])

    expect(responses.map(response => response.status).sort()).toEqual([202, 409])
    const creditLine = await prisma.creditLine.findUniqueOrThrow({ where: { payerId: 'P-001' } })
    expect(creditLine.reservedAmount.toFixed(2)).toBe('30000.00')
})
```

- E2E assert the **response and the stored state**.
- They run in a separate `test` schema of the same database; development data in `public` is never
  touched. The Jest global setup takes `DATABASE_URL`, sets `schema=test`, and runs
  `prisma migrate deploy`, which creates the schema.
- Migrations and raw SQL never name a schema (`public.invoice`), or they would escape the test one.
- Helpers refuse to truncate any schema other than `test`.
- Run with `--runInBand`, `app.listen(0)`, and the real `configureApp`.
- Each test resets, seeds, and builds its own data. No order dependence.
- No sleeps: move `ClockService`, and run the worker step by step by calling it.

```bash
pnpm --filter backend test
pnpm --filter backend test:e2e
pnpm --filter backend test:e2e -t "ExceedTheLimit"
```
