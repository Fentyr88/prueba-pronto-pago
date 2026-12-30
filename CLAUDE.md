# Early Invoice Payment — Project Guide

Technical test: a supplier collects approved invoices early, using the payer's credit limit.

Stack: NestJS, Prisma, PostgreSQL, Angular, pnpm monorepo. All data is fictitious.

## Rules

`.claude/rules/technical-test.md` is the literal statement, in Spanish, and **always wins**. If
another file contradicts it, say so and follow the statement.

| File | Scope |
|---|---|
| `technical-test.md` | Source of truth |
| `business-rules.md` | Design: pricing, states, data model, idempotency, payment, HTTP, errors, tests |
| `workflow.md` | Phases, checkpoints, final checklist |
| `backend-nestjs.md` | Backend conventions and tests. Loads with `backend/`; read it before planning backend work |
| `frontend-angular.md` | Frontend conventions and tests. Loads with `frontend/`; read it before planning frontend work |
| `clean-code.md` | Clean code, security, resilience |

## Working rules

- One phase at a time. At the end: report in 15 lines at most, stop, and wait for approval.
- Do not advance work from other phases or add anything the statement does not ask for.
- Plans: 60 lines at most, no code, no repeated rules.
- Tests are written in the same phase, before the code.
- Never skip or weaken a check to make something pass.
- An ambiguity is decided, not asked: record it as an assumption in `README.md`.
- No secrets or real data anywhere, including prompts and examples.

## Language

Code, commits, and `.claude/rules/` in English, except the statement. `README.md`,
`ARCHITECTURE.md`, `AI_USAGE.md`, `BUSINESS_SUMMARY.md`, `docs/requests/`, and UI text in Spanish.


## Quality gates

One git repository has one set of hooks, so **Husky lives only at the root**. Each package keeps its
own ESLint configuration.

| File | Holds |
|---|---|
| `.husky/`, `commitlint.config.mjs`, `.prettierrc` | Shared by the whole repository |
| `eslint.shared.mjs` | Complexity and TypeScript rules common to both packages |
| `backend/eslint.config.mjs` | Shared rules plus Node, Jest, and exact money in `pricing/` |
| `frontend/eslint.config.mjs` | Shared rules plus Angular, templates, and accessibility |
| `backend/.lintstagedrc.json`, `frontend/.lintstagedrc.json` | Each lints only its own staged files |

- `pre-commit`: **gitleaks** on staged changes, then lint-staged. `commit-msg`: commitlint. `pre-push`: build and unit
  tests of every package. E2E run by hand at the end of each phase.
- gitleaks is a separate program, not an npm package. If it is missing, the hook fails and says how
  to install it; it never skips the scan. A false positive goes in `.gitleaks.toml`, with its reason.
- lint-staged stays on version 16; 17 needs a newer Node.
- Prettier: 4 spaces, single quotes, no semicolons, trailing commas, width 100,
  `arrowParens: avoid`.
- Never use `--no-verify` or `eslint-disable`: fix the code.

Shared ESLint rules, with type information:

```js
complexity: ['error', 10],
'max-depth': ['error', 3],
'max-params': ['error', 4],
'max-lines-per-function': ['error', { max: 40, skipBlankLines: true }],
'sonarjs/cognitive-complexity': ['error', 15],
'no-console': 'error',
eqeqeq: 'error',
'@typescript-eslint/no-explicit-any': 'error',
'@typescript-eslint/no-floating-promises': 'error',
```

`max-lines-per-function` is off in tests.
