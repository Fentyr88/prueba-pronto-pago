---
paths:
  - "frontend/**"
---

# Frontend — Angular + Signals + RxJS + Tailwind

`clean-code.md` applies on top. The API contract lives in `business-rules.md` §10 and §11.

---

## 1. Architecture

```
Page (smart) ──▶ (Store) ──▶ Feature service ──▶ HttpClient
     └──▶ Presentational components: input() / output()
```

| Unit | Does | Never does |
|---|---|---|
| Page | Injects, orchestrates, owns forms | Call `HttpClient` |
| Component | Renders inputs, emits outputs | Inject feature services |
| Service | Typed HTTP calls | Hold UI state |
| Store (optional) | Signals plus transitions, when the page grows | Know HTTP details |

```
frontend/src/app/
├── app.config.ts, app.routes.ts      lazy routes with loadComponent
├── core/      auth, interceptors, guards, ApiError, idempotency key storage
├── shared/ui/ button, form-field, badge, pagination, async-state
└── features/  auth/  invoices/  negotiations/  operator/ (optional)
               <feature>.page|service|store|models.ts, components/
```

- `shared/` never imports from `features/`. Create a folder only with its first file.
- Angular 21, TypeScript 5.9 strict, Vitest 4, Tailwind 4, pnpm.

---

## 2. State and HTTP

- **Signals** for state, **RxJS** for async streams, joined with `toSignal` and `toObservable`.
  State is exposed read-only and replaced, never mutated.
- One union for async views: `idle | loading | success(value) | error(ApiError)`.
- Interceptors: one adds the JWT and correlation id; another turns every failure into `ApiError`
  (`code`, `message`, `details`, `correlationId`), with `NETWORK_ERROR` for status 0 or a timeout.
- `switchMap` for the latest read, `exhaustMap` for submits, `timeout` on every request,
  `takeUntilDestroyed` on manual subscriptions. `catchError` goes inside the inner stream.
- Only `GET` retries automatically: 2 times, with backoff, on network failures, `503`, or `429`.
- A `401` clears the session and returns to login. Route guards are only for convenience; the
  backend authorizes.

---

## 3. Money and time

- Amounts arrive as strings and are only formatted. **Never add, multiply, or round money in the
  browser**, not even for a selection total: ask the backend for a quote.
- The countdown starts from `remainingSeconds`. Never compare `expiresAt` with the browser clock:
  the business clock may be on another date.
- Eligibility and reasons come from the API; the browser only maps codes to Spanish text.

---

## 4. Safe confirmation (RF-F4)

1. Create the key with `crypto.randomUUID()` and save it with the operation in `sessionStorage`
   **before** sending.
2. Disable the action while it is pending, and use `exhaustMap`.
3. After a reload or a network failure, show "unknown result" and offer to check the status or
   retry **with the same key**.
4. Delete the key only after a definitive response. A new intention gets a new key.
5. `REQUEST_IN_PROGRESS`, `429`, and `503` keep the key. Business rejections end the intention.

Quote, cancel, retry, and close use the same mechanism.

---

## 5. Live state (RF-F5)

Poll the detail every 2 seconds while the status is `CONFIRMED` or `DISBURSING`; stop on any other
status, on leaving the page, and while the tab is hidden. Announce changes with `aria-live`.

---

## 6. Components, forms, and style

- Standalone, `OnPush`, `input()` / `output()`, `inject()`, `@if` / `@for` with `track`.
- Inline template up to about 40 lines; otherwise an `.html` file. No logic in templates.
- Typed reactive forms. Errors next to the field, linked with `aria-describedby`; backend `details`
  are shown on their field or invoice.
- Tailwind with semantic tokens in `@theme`. No hex or arbitrary values in templates. Mobile first.
- UI text in Spanish, identifiers in English, USD and dates with Angular pipes and an explicit
  locale.

---

## 7. Accessibility and security

- Every async view has loading, empty, error with retry, and result.
- Semantic HTML, labels, full keyboard use, visible focus, AA contrast, 44 px targets. Never color
  alone. `aria-live="polite"` for status, `role="alert"` for errors.
- No page scroll at 320 px. Tables with their own scroll are focusable and labelled.
- The JWT is kept in `sessionStorage`, so a reload keeps the session. The accepted risk is XSS;
  short expiry, CSP (`autoCsp`), and no `innerHTML` or `bypassSecurityTrust*` reduce it.
- No secrets in the bundle. Never log tokens.

---

## 8. Testing

- **Unit** (Vitest, `*.spec.ts`): stores and services with rules, such as key reuse, polling stop,
  countdown, and error mapping. Use `HttpTestingController`. Arrange, Act, Assert, and
  `method_scenario_expectedResult`.
- **Browser** (Playwright, `frontend/e2e/`): the main journey, double click, reload, network
  failure, keyboard, and axe with WCAG 2.2 AA, in Chrome and a mobile viewport.
- Locators by role or label. Mock the API with `page.route`, plus one smoke run against the real
  backend.
- Husky, Prettier, and the shared ESLint rules are in `CLAUDE.md`. `frontend/eslint.config.mjs` adds
  `angular-eslint` 21: recommended TypeScript and template rules, `templateAccessibility`, `OnPush`
  required, and the `app-` selector prefix.
- No visual regression or tests of presentational components.
