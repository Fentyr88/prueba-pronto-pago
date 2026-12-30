# Business Rules — Early Invoice Payment

Design derived from `technical-test.md`, which always wins. Rule ids (`RN`, `RF`, `ES`) are the
ones in the statement; this file does not repeat them, it says **how** this project meets them.

---

## 1. Critical rules (breaking one can invalidate the delivery)

1. **One payment at most per negotiation**, under retries, duplicated messages, lost responses, and
   restarts.
2. **Available credit is never negative**, with any number of concurrent requests or instances.
3. **A supplier never sees or infers another supplier's data.** Foreign and missing resources give
   the same answer.
4. **The backend decides everything**: amounts, rates, states, eligibility, authorization. The
   client sends invoice ids only.
5. **Money is exact decimal**, rounded half up once per invoice.
6. **Audit rows are never updated or deleted.**
7. **No secrets** in code, logs, prompts, or git history.

---

## 2. Pricing (RN-01 to RN-07)

- `Prisma.Decimal` end to end. `Number()`, `parseFloat`, `Math.round`, and `toBeCloseTo` are
  forbidden for money. JSON carries money and rates as strings (`"9818.75"`, `"0.1050"`).
- Order: `discount = round(amount × rate × termDays / 360)`, `fee = max(2.00, round(amount × 0.005))`,
  `net = amount − discount − fee`. Nothing else is rounded. Totals add rounded values.
- Terms use calendar dates (`YYYY-MM-DD`), never timestamps.
- Business time zone: `America/Bogota` (UTC-5, no daylight saving).

Vectors, all with value date `2026-03-02`:

| Invoice | Amount | Term | Rate | Discount | Fee | Net | Source |
|---|---|---|---|---|---|---|---|
| INV-001 | 10000.00 | 45 | 10.5 % | 131.25 | 50.00 | 9818.75 | Annex B |
| INV-002 | 2500.50 | 30 | 9 % | 18.75 | 12.50 | 2469.25 | Annex B |
| INV-004 | 200.00 | 10 | 9 % | 0.50 | 2.00 | 197.50 | Annex B |
| INV-003 | 1006.00 | 30 | 9 % | 7.55 | 5.03 | 993.42 | By hand; fails with half even |
| INV-010 | 7500.00 | 49 | 10.5 % | 107.19 | 37.50 | 7355.31 | By hand |
| INV-009 | 12000.00 | 100 | 13.5 % | 450.00 | 60.00 | 11490.00 | By hand |

Boundaries to test:

| Rule | Input | Expected |
|---|---|---|
| Fee | `400.00` / `401.00` | `2.00` / `2.01` |
| Rate tier | 30/31, 60/61, 90/91 days | 9/10.5, 10.5/12, 12/13.5 % |
| Term | 9/10 and 120/121 days | no/yes and yes/no |
| Amount | `99.99` / `100.00` | no/yes |
| Value date | Sat `2026-03-07` | Tue `2026-03-10` (Monday is a holiday) |
| Value date | Fri `2026-05-01` (holiday) | Mon `2026-05-04` |

---

## 3. Eligibility (RN-08, RN-09)

One reason per invoice: the first that applies, in this order.

| Reason | When |
|---|---|
| `INVOICE_NOT_FOUND` | It does not exist **or belongs to another supplier** |
| `INVOICE_BLOCKED` | Status `BLOCKED` |
| `INVOICE_ALREADY_NEGOTIATED` | Status `NEGOTIATED` |
| `INVOICE_IN_ACTIVE_NEGOTIATION` | Reserved by a negotiation in `CONFIRMED`, `DISBURSING`, or `DISBURSEMENT_FAILED` |
| `AMOUNT_BELOW_MINIMUM` | Below `100.00` |
| `TERM_TOO_SHORT` / `TERM_TOO_LONG` | Under 10 / over 120 days |
| `NET_NOT_POSITIVE` | Net is not greater than 0 |
| `MIXED_PAYERS` | Only when quoting, and only if every invoice is eligible by itself: the batch has more than one payer. Every invoice gets it |

- A `QUOTED` negotiation reserves nothing, so it is not active.
- An empty list, more than 50 ids, or repeated ids is `400 VALIDATION_FAILED`.
- Quoting does not check credit; confirming does.

---

## 4. Quote and clock (RN-10, RN-11, ES-12)

- `expiresAt = min(quotedAt + 15 minutes, end of the value date)`. Valid while `now < expiresAt`.
  A quote made at 23:59 on its value date expires at midnight. One made on a Saturday, whose value
  date is later, keeps its 15 minutes.
- Confirming uses the stored amounts even if the rate table changed, and revalidates eligibility
  against the stored value date.
- Confirming an expired quote returns `QUOTE_EXPIRED` and writes nothing. A periodic job moves
  overdue quotes to `EXPIRED`; confirming never waits for it.
- Responses include `remainingSeconds`. A replay returns the original value; the detail gives the
  current one, which is `0` when the quote expired or is no longer `QUOTED`. The browser never compares `expiresAt` with its own clock.
- `ClockService` is the only source of business time. `BUSINESS_CLOCK_START` is **required** and has
  no default: the application does not start without it. With a date and time that includes its time
  zone, the clock starts there and **advances**; with the word `real`, it is real time. It is never
  frozen.
- JWT expiry, retry delays, leases, and idempotency expiry use **real** time.

---

## 5. States (RN-13, RN-14)

Every transition is a conditional update on the current status, in the same transaction as its
credit movement and its audit row.

| From → to | Credit | Invoices |
|---|---|---|
| `QUOTED → CONFIRMED` | reserved + amount | reserved |
| `QUOTED → EXPIRED` | — | — |
| `CONFIRMED → DISBURSING` | — | — |
| `CONFIRMED → CANCELLED` | reserved − amount | released |
| `DISBURSING → DISBURSED` | reserved − amount, used + amount | `NEGOTIATED` |
| `DISBURSING → DISBURSEMENT_FAILED` | — | — |
| `DISBURSEMENT_FAILED → DISBURSING` | — | — |
| `DISBURSEMENT_FAILED → CLOSED` | reserved − amount | released |

- `amount` is the sum of invoice values, not the net.
- **Lock order in every transaction:** idempotency record → outbox message → negotiation →
  invoices by ascending id → credit line. Confirming inserts its message last: nobody can wait for it,
  because it is not visible until the commit. Rows are locked with `FOR NO KEY UPDATE`, which does not block the foreign keys of a
  new quote, and their data is read in a **separate, later** query.
- `DISBURSEMENT_DELAY_SECONDS` separates confirming from paying, so cancelling is possible. The delay
  and the leases use real time; only the value date and the business day use the business clock.
- Payment never starts before the value date: the worker claims a message only when the stored value
  date is today or earlier in business time. Until then the negotiation stays `CONFIRMED`.
- Every payment request, retries included, is sent only on a business day; otherwise it waits for the
  next one without using an attempt. Lookups run any day. The value date and the quoted amounts never
  change.

---

## 6. Data model

Money is `numeric(14,2)`, rates `numeric(6,4)`, instants `timestamptz`, due and value dates `date`.

| Table | Key columns and constraints |
|---|---|
| `user_account` | email unique, password hash, role, `supplier_id` (required only for `SUPPLIER`) |
| `supplier`, `payer` | natural id (`S-001`, `P-001`), name |
| `credit_line` | `payer_id` PK, limit, reserved, used. `CHECK`: each ≥ 0 and `reserved + used <= limit` |
| `credit_movement` | append-only: negotiation, type `RESERVE`/`RELEASE`/`USE`, amount, balances after, actor, correlation, `occurred_at` (business), `recorded_at` (real) |
| `rate_tier`, `holiday` | Annex A |
| `invoice` | natural id (`INV-001`), supplier, payer, amount, due date, status |
| `negotiation` | uuid, supplier, payer, status, value date, totals, quoted and expiry instants, `payment_reference` **unique**, `treasury_payment_id` (null until paid) |
| `negotiation_invoice` | negotiation, invoice, stored pricing, `reserved_at`, `released_at`. **Partial unique index** on `invoice_id WHERE reserved_at IS NOT NULL AND released_at IS NULL` |
| `negotiation_event` | append-only timeline: type, from, to, actor, correlation, `occurred_at` (business), `recorded_at` (real) |
| `idempotency_record` | PK `(actor_id, idempotency_key)`, request hash, response status and body, expiry |
| `outbox_message` | negotiation, available at, processed at, lease expiry, correlation, `pay_on` (business date from which it may pay, null if any) |
| `disbursement_attempt` | negotiation, cycle, number, outcome, lease expiry, unanswered lookups. Unique `(negotiation, cycle, number)` and one open attempt per negotiation |
| `treasury_payment` | owned by the simulator: payment id, reference **unique**, amount, executed at |

- Triggers reject `UPDATE`, `DELETE`, and `TRUNCATE` on `credit_movement` and `negotiation_event`,
  also when `TRUNCATE` arrives by `CASCADE`. Only the test cleanup, and only in the `test` schema, may
  disable the `TRUNCATE` trigger, inside the transaction that cleans and enables it again.
- `pnpm db:reset` recreates the local database, applies the migrations, and loads the seed, so every
  scenario starts from Annex A. It never deletes rows, because the audit triggers reject it. It is a
  local command, never an HTTP route.
- `INV-007` is seeded `NEGOTIATED` while used credit is `0.00`; the seed is respected as given.

---

## 7. Idempotency (RN-18, ES-03, ES-04)

Applies to quote, confirm, cancel, retry, and close. Key: a UUID in `Idempotency-Key`.

1. Authenticate, authorize, validate the input and the key, check ownership.
2. In **one** transaction: insert the record with `ON CONFLICT DO NOTHING`.
3. Inserted: run the operation, store status and body, commit everything together.
4. Not inserted: same hash returns the stored response; another hash is `IDEMPOTENCY_KEY_REUSED`.

- The hash is SHA-256 of method, path with ids, and normalized body (invoice ids sorted).
- The key is unique per actor, **across operations**: reusing it elsewhere is an error.
- Parallel duplicates wait for the insert. `lock_timeout` covers **only that statement** and is
  reset afterwards; when it fires, answer `REQUEST_IN_PROGRESS`.
- Business rejections (`409`, `422`) are stored, so they are returned from the transaction, never
  thrown. `400`, `401`, `403`, `404`, `413`, `429`, and `5xx` are not
  stored, so after a `429` the client retries with the same key.
- Records live 24 hours in real time, the minimum of RN-18; a periodic job deletes only expired ones. A second key for the
  same quote is still stopped by the state condition.

---

## 8. Credit concurrency (RN-12, ES-05)

- Reserve with one conditional update: `reserved = reserved + amount WHERE limit - reserved - used
  >= amount`. Zero rows means `INSUFFICIENT_CREDIT`, with nothing written before it.
- The `CHECK` is the last barrier. No in-memory locks: it must hold with several instances.

---

## 9. Disbursement (RN-15 to RN-17, ES-06 to ES-09)

- Confirming writes the outbox message in its own transaction. Delivery is **at least once**.
- The worker claims messages with `FOR UPDATE SKIP LOCKED` plus a lease, commits, and only then
  calls treasury. **Never call treasury inside a transaction.**
- The payment reference is fixed per negotiation, never per attempt.
- The attempt row is committed **before** the call. After a crash, the lease expires and the message
  is delivered again.
- **Look up before paying** whenever the negotiation already has any attempt.

| Treasury answer | Result |
|---|---|
| Paid, or lookup says executed | `DISBURSED` |
| Transient error, lookup says not executed | Retry with exponential delay, up to 3 attempts per cycle |
| Permanent rejection | `DISBURSEMENT_FAILED`, no retry |
| Timeout or unexpected error | Record the unknown result, wait, look up, then decide |
| Lookup not answered | Never pay. Wait and look up again; the third one in the same attempt is `DISBURSEMENT_FAILED` |
| Attempts used up | One last lookup; not executed or still unknown is `DISBURSEMENT_FAILED` |

- Every treasury call has a time limit, `TREASURY_TIMEOUT_SECONDS`. A lookup and a payment fit in one
  lease.
- The wait starts at `DISBURSEMENT_RETRY_SECONDS` and doubles. Repeating a message does not shorten it.
- Only the holder of the current lease of the attempt records a result. A lookup takes the lease too.
- On a non-business day, a lookup that finds no payment stores the next business day in `pay_on` and
  opens no attempt.
- A delivery that finds an open attempt with an expired lease takes over that same attempt, so a
  restart does not use one of the 3 attempts.
- A message that finds an open attempt with a valid lease stays pending until that lease expires.
- A message for a negotiation that is not `CONFIRMED` or `DISBURSING`, or that has an open attempt
  with a valid lease, changes nothing.
- A periodic job logs `negotiation_stuck` every minute for each `DISBURSING` negotiation with no event
  in the last `STUCK_NEGOTIATION_MINUTES` of real time, unless its message is due later, became due
  within that time, or waits for `pay_on`. It only reads: it never changes a state or pays.
- An operator retry opens a new cycle with the same reference, and starts with a lookup. It leaves
  attempt 1 of that cycle open without a lease, so the worker treats it as an interrupted attempt.
- **Closing looks up first, outside the transaction.** Executed: `PAYMENT_ALREADY_EXECUTED`
  (the operator retries and reaches `DISBURSED` without paying again). No answer:
  `TREASURY_STATUS_UNKNOWN`. Only *not executed* closes, and only if no other cycle started during
  the lookup; otherwise the answer is also `TREASURY_STATUS_UNKNOWN`.
- A stored response of a close is returned before looking up.
- The payment id returned by treasury, by paying or by looking up, is stored in the negotiation and
  shown in the timeline.
- Treasury rejects a repeated reference: same amount returns the original payment; another amount is
  an error and pays nothing.
- `pnpm payments:list` prints the executed payments per negotiation and exits with an error if any
  negotiation has more than one.
- `pnpm outbox:redeliver <negotiationId>` marks an existing message as pending again, to reproduce
  ES-09. It is a local command, never an HTTP route, and changes nothing else.
- Simulator: `TREASURY_MODE` and `TREASURY_TRANSIENT_FAILURES`. A rejection stores no payment, so
  a later cycle can pay if the mode changes.

---

## 10. HTTP contract

Prefix `/api`. Every route needs a JWT except health and login. Writes need `Idempotency-Key`,
except login, which changes no business data.

| Method and route | Role | Success | Covers |
|---|---|---|---|
| `GET /health` | public | 200 | RN-19 |
| `POST /auth/login` | public | 200 | RF-F1 |
| `GET /invoices` | SUPPLIER | 200, paged | RF-01 |
| `GET /credit-lines/:payerId` | both | 200 | RF-07 |
| `POST /negotiations` `{ invoiceIds }` | SUPPLIER | 201 | RF-02 |
| `POST /negotiations/:id/confirm` | SUPPLIER | 202 | RF-03 |
| `POST /negotiations/:id/cancel` | SUPPLIER | 200 | RF-06 |
| `GET /negotiations?status&page&pageSize` | both | 200 | RF-05, RF-08 |
| `GET /negotiations/:id` | both | 200, with timeline | RF-04 |
| `POST /negotiations/:id/retry` | OPERATOR | 202 | RF-09 |
| `POST /negotiations/:id/close` | OPERATOR | 200 | RF-09 |

- Login returns `{ accessToken, expiresInSeconds, user: { email, role, supplierId } }`. The token holds
  the user, the role, and the supplier, so a role change applies when it expires, in 30 minutes.
- Requests per minute, added across all routes: `RATE_LIMIT_READS_PER_MINUTE` (`GET`) and
  `RATE_LIMIT_WRITES_PER_MINUTE` (the rest) per user, and `RATE_LIMIT_LOGIN_PER_MINUTE` per IP, which
  counts every attempt. Health is not limited. An invalid token gets `401` and is not counted.
- `TRUST_PROXY_HOPS` is the number of proxies in front. With `0`, `X-Forwarded-For` is ignored.
- A supplier lists only its own negotiations; an operator lists all.
- A supplier reads a credit line only for payers of its own invoices; otherwise `404`.
- OpenAPI is generated to `docs/openapi.json`. No documentation route is served, because only
  health and login may skip the JWT.

---

## 11. Error codes

Shape: `{ statusCode, code, message, details[], correlationId, timestamp, path }`. Each detail is
`{ field, messages }` or `{ invoiceId, reason, message }`.

| Status | Codes |
|---|---|
| 400 | `VALIDATION_FAILED`, `IDEMPOTENCY_KEY_REQUIRED` |
| 401 | `UNAUTHENTICATED` (missing, expired, or altered token, or a write whose user no longer exists), `INVALID_CREDENTIALS` |
| 403 | `FORBIDDEN` (wrong role, checked before looking up the resource) |
| 404 | `NEGOTIATION_NOT_FOUND`, `CREDIT_LINE_NOT_FOUND`, `ROUTE_NOT_FOUND` |
| 409 | `INSUFFICIENT_CREDIT`, `QUOTE_EXPIRED`, `NEGOTIATION_NOT_CONFIRMABLE`, `NEGOTIATION_NOT_CANCELLABLE`, `NEGOTIATION_NOT_RETRYABLE`, `NEGOTIATION_NOT_CLOSABLE`, `PAYMENT_ALREADY_EXECUTED`, `REQUEST_IN_PROGRESS`, `CONFLICT` (duplicate not handled by a more specific code) |
| 413 | `PAYLOAD_TOO_LARGE` |
| 422 | `INVOICES_NOT_ELIGIBLE`, `IDEMPOTENCY_KEY_REUSED` |
| 429 | `TOO_MANY_REQUESTS`, with `Retry-After` |
| 500 | `INTERNAL_ERROR` |
| 503 | `SERVICE_UNAVAILABLE`, `TREASURY_STATUS_UNKNOWN` |

---

## 12. Acceptance tests

E2E against real PostgreSQL. Each asserts the response **and** the stored state.

| Id | Data | Must prove |
|---|---|---|
| ES-01 | INV-001, INV-002 | `DISBURSED`; used `12500.50`, reserved `0.00`; one treasury payment |
| ES-02 | INV-005, INV-010, INV-013 as S-001 | 422 with `TERM_TOO_SHORT`, `INVOICE_NOT_FOUND`, `INVOICE_BLOCKED`; no negotiation, no reservation |
| ES-03 | Same confirm twice, then 20 in parallel | Identical responses; one `RESERVE` movement |
| ES-04 | Same key, other invoices | `IDEMPOTENCY_KEY_REUSED`; row counts unchanged |
| ES-05 | INV-012 (S-001) and INV-011 (S-002) together | One 202, one `INSUFFICIENT_CREDIT`; available `20000.00` |
| ES-06 | `TRANSIENT_ERROR`, 2 failures | `DISBURSED` on attempt 3; one payment |
| ES-07 | `TIMEOUT_AFTER_SUCCESS` | `DISBURSED`; one payment; timeline shows the unknown result and the lookup |
| ES-08 | `PERMANENT_REJECTION`, then close | One attempt; credit still reserved; close releases credit and invoices |
| ES-09 | Same message delivered twice, also in parallel | One payment; no extra events |
| ES-10 | Cancel a `DISBURSED`; retry one that did not fail; supplier calls retry | `NEGOTIATION_NOT_CANCELLABLE`, `NEGOTIATION_NOT_RETRYABLE`, `FORBIDDEN`; nothing changes |
| ES-11 | Foreign negotiation; expired and altered tokens | 404 identical to a missing id; 401 |
| ES-12 | Advance the clock 15 minutes, confirm | `QUOTE_EXPIRED`; nothing written |

Also required: two different keys confirming the same quote make one reservation; a failure before
commit leaves neither key nor reservation; a restart in the middle of a disbursement pays once;
closing after a payment that timed out is rejected; a negotiation confirmed on Saturday `2026-03-07`
stays `CONFIRMED` and is paid on Tuesday `2026-03-10`; an operator retry on Saturday `2026-03-14`
looks up that day and pays on Monday `2026-03-16`.
