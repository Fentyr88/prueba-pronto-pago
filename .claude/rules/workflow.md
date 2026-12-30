# Workflow — Phases and Checkpoints

One phase at a time. Each phase ends at a checkpoint: report, stop, and wait for approval.

---

## Phases

| # | Phase | Done when |
|---|---|---|
| 0 | Rules, documents, and base files |
| 1 | Workspace, quality gates, PostgreSQL, data model, migrations, seed | One command loads Annex A; `db:reset` returns to it after data changes; a bad commit is rejected |
| 2 | NestJS base: configuration, errors, correlation, clock, health, OpenAPI, Postman collection | Health answers; errors have the stable shape |
| 3 | Pricing | Annex B, hand vectors, and boundaries are exact |
| 4 | Authentication and roles | ES-11 (tokens); role checks; request limit with `429 TOO_MANY_REQUESTS` and `Retry-After` |
| 5 | Invoices with eligibility, credit line | RF-01, RF-07; one reason per invoice |
| 6 | Idempotency module | Replay, reused key, 20 in parallel, rollback |
| 7 | Quote | ES-02, ES-04 |
| 8 | Atomic confirmation | ES-03, ES-05, ES-12 |
| 9 | Detail, list, timeline, cancel, quote expiry job | ES-11 (foreign resource); RF-04 to RF-06 |
| 10 | Treasury simulator, outbox, worker | ES-01, ES-09; cancel a `DISBURSED` (ES-10); `outbox:redeliver` and `payments:list` still show one payment each; no payment before the value date or on a non-business day |
| 11 | Retries and unknown result | ES-06, ES-07; `DISBURSEMENT_FAILED` (ES-08); restart mid-payment |
| 12 | Operator: list, retry, close | ES-08 and ES-10 complete; a retry on a non-business day pays on the next business day |
| 13 | Frontend base, login, invoices, credit | RF-F1, RF-F2, RF-F6 |
| 14 | Frontend quote and safe confirmation | RF-F3, RF-F4 with double click, reload, network failure |
| 15 | Frontend negotiations and timeline | RF-F5, supplier cancel |
| 16 | Docker for the whole application (optional) | One command starts everything on a clean machine |
| 17 | Critical review: correctness, security, accessibility | Accepted findings fixed, with regression tests |
| 18 | Final documentation and clean-clone check | Every item of the final checklist |

---

## Every phase

1. Read the statement and the rules for the phase.
2. Write the tests of its scenarios first, then the code. Tests are never left for later.
3. Run lint, build, unit, and e2e tests.
4. Update what the phase changed: `README.md`, `ARCHITECTURE.md`, `BUSINESS_SUMMARY.md`,
   `.env.example`, `docs/requests/`.
   The Postman collection is `docs/requests/early-payment.postman_collection.json`: one folder per
   scenario, added when its phase implements it, with no passwords or tokens stored.
5. Report and stop.

**Report, 15 lines at most, in Spanish:** what was built, how to verify it (exact commands), what
ran and its result, what is pending or uncertain.

---
