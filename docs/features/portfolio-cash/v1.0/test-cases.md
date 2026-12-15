---
version: 1.0
status: active
date: 2026-12-15
requires: dev-plan.md
---

# Test Cases: Portfolio Cash

Designed for T-007 and automated in T-008. Sources: [requirements.md](requirements.md) (FR-001..FR-015, NFR-001..NFR-007),
[design.md](design.md), [ux-design.md](ux-design.md) and [dev-plan.md](dev-plan.md). The unit contracts `TC-U-3200..3209`
(domain), `TC-U-3210..3215` (database), `TC-U-3220..3228` (cash API), `TC-U-3230..3237` (trades, stocks, portfolios, backup) and
`TC-U-3240..3247`, `TC-U-3250..3255` (web) are the TDD contracts inside the dev plan (T-001..T-006). They are **not repeated
here**; the first table of "Traceability" maps them. This file adds `TC-A-3200..3302` (API and script level), `TC-C-3200..3257`
(component) and `TC-E-3200..3244` (E2E). It adds no `TC-U`: the plan's domain contracts leave no gap that the API cases do not
reach. Ids stay in the 3200 range; the 30xx range is AI Providers v1.1's. Priority: P1 smoke or a stated requirement, P2
regression, P3 edge. A case marked **blocked by R-n** needs an owner answer (see "Open questions for the owner") and is not
automated until `design.md` records it.

Note on levels: `TC-A` is anything that calls the API (`buildTestApp` with `app.inject` on the real database, or the
`scripts/portfolio-cash-integration.test.ts` script for the migration); `TC-C` is anything rendered in jsdom with `StubApi`;
`TC-E` is the real stack in a browser.

Today in every case is **2026-12-13** (the test clock, `deps.now`), unless a row says otherwise.

## Step 0: System under test

| Part | What it is | Boundary and oracle |
|---|---|---|
| Domain | `packages/domain/src/cash.ts` (`CashEntryInput`, `CashPatch`, `conversionReceived`, `tradeCash`, `cashLedger`, `firstNegativeCash`, `availableFrom`), `BackupV12` | pure; covered by `TC-U-3200..3209`; here only through the API and the web |
| Database | `app.cash_entries`, its checks and composite FKs, the order index, RLS on and no policy, the opening-deposit insert in `*_portfolio_cash.sql` | SQL as the owner role; `TC-U-3210..3215` for constraints; `TC-A-3296..3301` for the migration on populated data |
| Cash API | `modules/cash` (`GET`, `POST`, `PATCH`, `DELETE`, `POST /restore` under `/portfolios/{id}/cash`), `cash-check.ts` `assertCash`, `lockPortfolios` | `buildTestApp` on the real database; `appFor(other)` for a second user; supabase-mode tokens for auth cases |
| Changed routes | trade `POST/PATCH/DELETE/restore`, `POST /stocks` (`firstBuy.deposit`), `DELETE /stocks/{id}`, `POST /portfolios/{id}/move`, `DELETE /portfolios/{id}`, `GET /portfolios`, `GET /exports/backup.json` | same; the 409 `insufficient_cash` check and its codes |
| Logger | `lib/logger.ts` `REDACT_PATHS` (`amount`, `amountReceived`, `rate`, `deposit`, `balances`) | the quiet `logStream` captured and scanned |
| Cash tab | `features/cash/` (`CashPanel`, `CashBalances`, `CashTable`, `CashEntryDialog`, `CashDeleteDialog`, Undo, `cash-data.ts`) and the `/portfolios/:id` loader | `renderApp(path, StubApi)` |
| Trade surfaces | `TransactionDialog` cash line, shortfall, **Add cash** nested dialog, first-buy card **Deposit**, Delete stock and Delete portfolio texts | same |
| Portfolio cards | the Cash line on `/portfolios` | same |
| Catalogue | namespace `cash` (en, th), literal scan, bundle and catalogue budgets | Vitest |
| Whole app | the same through a browser, the API and the database | Playwright, Chromium, supabase-mode pair, `apiAs` to seed and read back |

Out of the SUT: exchange rates and base-currency conversion, cash in Weights or any value total (checked only as "unchanged"),
interest, transfers between portfolios, broker import, the CSV export of stocks (checked only as "unchanged"), Radix and
`DataTable` internals.

**Inputs:** a cash entry (`kind`, `date`, `time`, `currency` or `from`, `amount`, `rate`, `stockId`, `note`), a trade, a
`firstBuy` with `deposit`, a move, a delete, a restore snapshot, the clock, the address (`?tab=cash`, `cpage`), keyboard and
pointer events, the viewport. **Outputs:** rows and balances (four places, strings), 409 problems `{ portfolioId, currency, date,
missing }`, shown text (two places through `formatMoney`), requests sent, focus, announcements, toasts, files (backup), log
lines. **Invariants:** no balance below zero at any point of the merged log (FR-006); trade cash is derived, never stored
(ADR-001); a refused write changes nothing; every row belongs to one user; exact decimals, half up at 4 places; cash is not
in any value total; no amount, rate, note or balance reaches a log line.

## Step 1: Business flow

1. **Fund** (UC-001): Cash tab, Deposit THB, Deposit USD; Withdraw.
2. **Convert** (UC-002): THB to USD at 35.20, "You receive $2,840.91"; back, USD to THB.
3. **Buy within cash** (UC-003): trade dialog shows cash and after-balance; a short buy is refused with the amount; Add cash
   nested; the buy saves.
4. **Sell and get money back** (UC-004): sell proceeds less fee appear in the log as a read-only row.
5. **Dividend** (UC-005): pick a stock the portfolio traded, amount after tax, balance grows.
6. **See the cash** (UC-006): card balances, tab balances, dated log newest first with running balances.
7. Exceptions: withdrawal past the balance, deleting or editing the cash a later buy needs, restore (Undo) after the cash
   was spent, backdated buy, same-day order, a stock delete that removes funding sells, a move of trades, delete of a
   portfolio with cash, 5,000 entries, two tabs at once, the cash read fails, a dividend for a stock the portfolio never
   traded, the portfolio has no currency.

### Decision table 1: the cash balance rule for cash entries (oracle for `TC-A-3230..3247`)

Fixture **F1** (portfolio Dime, USD, stock ADBE): deposit USD 1,000.0000 on 2026-12-01, buy ADBE 1 x 800 on 2026-12-10. The
balance after the buy is 200.0000. A *supplier* adds cash (deposit, opening, dividend, the receiving leg of a conversion); a
*consumer* takes it out (withdrawal, the paying leg of a conversion). "Before" and "after" are relative to the dependent trade
(the buy on 2026-12-10).

| Rule | Entry kind | Operation | Position against the dependent trade | Change | Result |
|---|---|---|---|---|---|
| D1 | deposit | delete | before | removes 1,000 | 409 USD, 2026-12-10, missing 800.0000 |
| D2 | deposit | delete | after (a second deposit 500 on 2026-12-11) | removes 500 | 200 |
| D3 | deposit | edit amount down | before | 1,000 to 700 | 409 USD, 2026-12-10, missing 100.0000 |
| D4 | deposit | edit amount up | before | 1,000 to 1,500 | 200 |
| D5 | deposit | edit date past the buy | before to after | 2026-12-01 to 2026-12-11 | 409 USD, 2026-12-10, missing 800.0000 |
| D6 | deposit | edit date, stays before | before | 2026-12-01 to 2026-12-09 | 200 |
| D7 | deposit | add (backdated or not) | any | adds cash | 201 |
| D8 | withdrawal | add 300 | before | takes 300 on 2026-12-05 | 409 USD, 2026-12-10, missing 100.0000 |
| D9 | withdrawal | add 200 | before | takes 200 on 2026-12-05 | 201, balance 0.0000 after the buy |
| D9b | withdrawal | add 200.0001 | before | one unit past | 409 USD, 2026-12-10, missing 0.0001 |
| D10 | withdrawal | add 200 / 200.0001 | after (2026-12-11) | takes the whole balance / one unit past | 201 / 409 USD, 2026-12-11, missing 0.0001 |
| D11 | withdrawal | edit amount up past / down | any | +0.0001 / -50 | 409 / 200 |
| D12 | withdrawal | delete, then restore after a later buy spent it | before | see `TC-A-3237` | delete 200; restore 409 USD, 2026-12-12, missing 200.0000 |
| D13 | conversion (pays THB) | add | any | THB 35,201 against THB 35,200 / exactly 35,200 | 409 THB, missing 1.0000 / 201, THB 0.0000, USD +1,000.0000 |
| D14 | conversion (pays USD) | add 300 at 35 / 200 at 35 | before | USD 1,000 less 300 | 409 USD, 2026-12-10, missing 100.0000 / 201, THB +7,000.0000 |
| D15 | conversion (receives USD) | delete | before | removes USD 1,000 (fixture F2) | 409 USD, 2026-12-10, missing 800.0000 |
| D16 | conversion | edit rate 35.2 to 45 / 44 / 30 | before | received 782.2222 / 800.0000 / 1,173.3333 | 409 missing 17.7778 / 200 / 200 |
| D17 | conversion | edit amount past THB, edit `from` | any | THB 35,300 / `from` USD | 409 THB missing 100.0000 / 409 USD |
| D18 | dividend | delete / edit down | before a later buy | removes 200 (fixture F3) / 200 to 150 | 409 missing 200.0000 / 409 missing 50.0000 |
| D18b | dividend | delete / edit | after the last outflow | fixture F3b | 200 / 200 |
| D19 | opening | delete / edit down / edit date later / edit up / note only | before the first buy (fixture F4) | see `TC-A-3245`, `3246` | 409 missing 800.0000 / 409 missing 0.0001 / 409 missing 800.0000 / 200 / 200 |
| D20 | deposit, dividend, conversion | restore | any | puts supply back | 201; a second restore 409 `cash_entry_exists` |

### Decision table 2: the cash balance rule for trades, stocks and portfolios (oracle for `TC-A-3250..3273`)

| Rule | Change | Cash effect | Checked portfolio | Result with F1-like data |
|---|---|---|---|---|
| T1 | buy add, cost equals balance / one unit more | -cost | the trade's | 201, balance 0.0000 / 409 missing 0.0001 |
| T2 | buy add, backdated before a later buy | -cost earlier | the trade's | 409 at the later buy's date when it loses its cash |
| T3 | buy edit: shares up / price down / date before the deposit | cost changes | the trade's | 409 / 200 / 409 at the new date |
| T4 | buy edit: fee 200 / 200.0001 | cost changes | the trade's | 200 / 409 missing 0.0001 |
| T5 | sell add (fee 0 / fee above proceeds) | +proceeds / negative inflow | the trade's | 201 always / 409 when balance cannot take it |
| T6 | sell edit price down below a later withdrawal's need | -inflow | the trade's | 409 at the withdrawal's date |
| T7 | buy edit or sell edit that changes `portfolioId` | out of A, into B | **both** | 409 naming the portfolio that fails |
| T8 | buy delete | +cost | the trade's | 200 always |
| T9 | sell delete | -proceeds | the trade's | 409 when a later outflow needed them |
| T10 | restore of a deleted buy / of a deleted sell | -cost / +proceeds | the trade's | 409 when the cash was spent since / 201 |
| T11 | first buy with `firstBuy.deposit` (also creates Main) | deposit then buy | the new or chosen portfolio | 201 / 409 with no stock, no Main, no deposit written |
| T12 | stock delete (buys only / with sells that fund a withdrawal / in two portfolios) | removes its trades | every portfolio its trades were in | 200 / 409 / 409 naming the failing portfolio |
| T13 | move all trades of A to B | out of A, into B | both | 409 naming B (no cash) or A (a sell funded a withdrawal) |
| T14 | `negative_position` and `insufficient_cash` both apply | | | `negative_position` first |
| T15 | portfolio delete with entries / after deleting them | | | 409 `portfolio_not_empty` with `cashEntries` / 200 |

### State transition of the Cash entry dialog (oracle for `TC-C-3212..3232`)

| From | Event | To | Effect |
|---|---|---|---|
| closed | Deposit, Withdraw, Convert or Dividend | add, that kind | kind radio preselected |
| add | pick another kind | add, other kind | per-kind fields swap; typed date, time and note stay |
| add or edit | type, problem found by the domain ledger | same | FieldError on Amount (Rate, Stock) live, polite announcement |
| add or edit | Submit with a problem | same | focus on the first invalid field, no request |
| add | Submit valid | closed | request, log re-read, page of the new row shown, focus on its `[⋯]` |
| edit | Submit, nothing changed | closed or same | "No changes to save", no request |
| add or edit | server 409 `insufficient_cash` | same | same text on Amount (on Date when the date moved), dialog stays |
| add or edit | Cancel, Esc, X | closed | nothing sent |
| trade dialog, shortfall | Add cash | nested add (deposit) | typed trade kept, focus trapped; Esc closes only the nested one |
| nested | save ok | trade dialog | cash re-read, problem cleared, focus on Shares |

## Step 2: Field specification (boundaries)

| Field | Rule (source) | Boundary values used |
|---|---|---|
| kind | `deposit`, `withdrawal`, `conversion`, `dividend`; `opening` not accepted on POST (design) | the four, `"opening"`, `"interest"`, `""` |
| date | real date, not after today (FR-001, design) | 2026-12-13, 2026-12-12, 2026-12-14, 2026-02-30, `"13/12/2026"`, `""` |
| time | optional; none sorts first (FR-001) | omitted, `null`, `"00:00"`, `"09:30"`, `"23:59"`, `"24:00"`, `"9:30"` |
| currency (deposit, withdrawal) | `THB` or `USD` (FR-002) | `"THB"`, `"USD"`, `"EUR"`, `"thb"`, missing |
| from (conversion) | `THB` or `USD` (FR-003) | same |
| amount | positive decimal string, at most 4 places (FR-001, NFR-005) | `"0"`, `"0.0000"`, `"0.0001"`, `"1.00001"`, `"-1"`, `"50000"`, `"50000.5000"`, `" 50"`, `"5e3"`, `"1,000"`, `""`, `null`, number `50` |
| rate | positive decimal string, at most 6 places, THB per 1 USD (FR-003) | `"0"`, `"0.000001"`, `"0.0000001"`, `"35.2"`, `"35.123456"`, `"35.1234567"`, `"-35"`, number `35.2` |
| received (computed) | exact, half up at 4 places (FR-003) | 100000 at 35.2 = 2840.9091; 2 at 3 = 0.6667; 5 at 32 = 0.1563; USD 2840.9091 x 35.2 = 100000.0003 |
| stockId (dividend) | a stock the portfolio holds or has held (FR-004) | traded here, never traded here, another investor's, unknown uuid, missing |
| note | optional, at most 500 characters (FR-001) | omitted, 1, 500, 501 (code points), 500 Thai characters |
| entries per portfolio | 5,000 (design) | 4,999, 5,000 |
| undo window | 5,000 ms (FR-007) | 4,999, 5,000 |
| rows per page | 50 (ux) | 49, 50, 51, 132 |
| viewport | 360 px, `lg` breakpoint (ux) | 360, 1023, 1024 |
| debounce of live lines | 300 ms (ux) | 299, 300 |
| firstBuy.deposit | positive decimal, at most 4 places (design) | `"1201"`, `"1200"`, `"0"`, `"-1"`, `"1.00001"`, number |

## Step 3: Scenarios and test cases

Mocks: `TC-A` the real database through `buildTestApp` (a fixed clock `deps.now` = 2026-12-13T10:00:00Z; the quiet `logStream`
where a row names the log); `TC-C` `StubApi` scripted per route (`"GET /portfolios/:id/cash"`, `"POST /portfolios/:id/cash"`,
`"POST /stocks/:id/transactions"`...), fake timers where a row names a time, `mediaAt(width)` for a viewport; `TC-E` the real
stack, `route.fulfill` or `route.abort` only where a row says so. Fixtures F1..F4 are in decision table 1. "Seeded" means
inserted by SQL or `apiAs` helpers (`fundFor`) so the case does not depend on the rule it is not testing. Money in cells is
the four-place string unless a row shows a display value.

### API: entries, arithmetic and list (`TC-A-3200..3209`)

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-a-3200"></a>TC-A-3200 | API | deposit then list (THB in a USD portfolio) | USD portfolio Dime, no entries | `POST /portfolios/Dime/cash { kind: "deposit", date: "2026-12-01", currency: "THB", amount: "50000" }`, then `GET` | 201 `{ entry, balances: { THB: "50000.0000", USD: "0.0000" } }`; list has one `source: "cash"` row, `thb "50000.0000"`, `usd` null, `balanceThb "50000.0000"` | real DB | FR-001, FR-002, FR-008 | P1 |
| <a id="tc-a-3201"></a>TC-A-3201 | API | withdrawal takes cash out | Dime with USD 500.0000 on 2026-12-01 | `{ kind: "withdrawal", date: "2026-12-02", currency: "USD", amount: "120.5" }` | 201; balances USD `"379.5000"`; row `usd "-120.5000"`, `balanceUsd "379.5000"` | real DB | FR-002 | P1 |
| <a id="tc-a-3202"></a>TC-A-3202 | API | conversion THB to USD stores both amounts | Dime with THB 100,000.0000 | `{ kind: "conversion", date: "2026-12-02", from: "THB", amount: "100000", rate: "35.2" }` | 201; `amountReceived "2840.9091"`, `rate "35.200000"`; balances THB `"0.0000"`, USD `"2840.9091"`; row `thb "-100000.0000"`, `usd "2840.9091"` | real DB | FR-003, UC-002 | P1 |
| <a id="tc-a-3203"></a>TC-A-3203 | API | conversion USD to THB multiplies | Dime with USD 3,000.0000 | `from: "USD", amount: "1000", rate: "35.2"`; then `from: "USD", amount: "2840.9091", rate: "35.2"` | `amountReceived "35200.0000"`; second `"100000.0003"` (100000.00032 half up); each takes the USD paid and adds the THB received | real DB | FR-003 | P1 |
| <a id="tc-a-3204"></a>TC-A-3204 | API | received amount rounds half up at 4 places | Dime with THB 10 and USD 10 | `from THB amount 1 rate 3`; `amount 2 rate 3`; `amount 5 rate 32`; `from USD amount 0.0001 rate 35` | `"0.3333"`; `"0.6667"`; `"0.1563"` (0.15625 exactly, half up); `"0.0035"` | real DB | FR-003, NFR-005 | P1 |
| <a id="tc-a-3205"></a>TC-A-3205 | API | dividend in the portfolio's currency | USD portfolio Dime with a buy of ADBE; THB portfolio SetP with a buy of PTT | `{ kind: "dividend", date: "2026-12-05", stockId: ADBE, amount: "12.4" }` into Dime; `PTT, amount "355.5"` into SetP | 201 each; entry currency `USD` (Dime) and `THB` (SetP) though the body has no currency; balances +12.4000 USD and +355.5000 THB; row carries `stock { ticker }` | real DB | FR-004, UC-005 | P1 |
| <a id="tc-a-3206"></a>TC-A-3206 | API | list shape, newest first, running balances, trade rows | Dime: deposit THB 112,500 on 2026-11-28 (id d); conversion THB 100,000 at 35.2 on 2026-11-30; buy ADBE 5 x 506 on 2026-12-01 | `GET /portfolios/Dime/cash` | rows in this order: buy (`source "trade"`, `kind "buy"`, `usd "-2530.0000"`, `stock.ticker "ADBE"`), conversion, deposit; each row's balances equal the sum of all rows up to it; top-level `balances` equals the newest row's balances (THB 12,500.0000, USD 310.9091) | real DB | FR-001, FR-005, FR-009 | P1 |
| <a id="tc-a-3207"></a>TC-A-3207 | API | empty portfolio | new portfolio, no trades, no entries | `GET /portfolios/{id}/cash` | 200 `{ balances: { THB: "0.0000", USD: "0.0000" }, entries: [] }` | real DB | FR-008, FR-009 | P2 |
| <a id="tc-a-3208"></a>TC-A-3208 | API | trade cash uses the stored 4-place rounding | Dime USD 100, buy 3 x 10.12345 fee 1; sell 3 x 10.12345 fee 1 | list | buy row `usd "-31.3704"`; sell row `usd "29.3704"`; balance after both `"98.0000"`; no value has more than 4 places | real DB | FR-005, NFR-005 | P1 |
| <a id="tc-a-3209"></a>TC-A-3209 | API | a sell whose fee exceeds its proceeds is a negative inflow | Dime USD 0 after a funded buy of ADBE 1 x 100 (balance 0.0000) | sell 1 x 0.5 fee 1 on 2026-12-05 | 409 `insufficient_cash { currency: "USD", date: "2026-12-05", missing: "0.5000" }`; with USD 1 deposited first the sell saves and the balance is `"0.5000"` | real DB | FR-005, FR-006 | P2 |

### API: validation and boundaries (`TC-A-3210..3225`)

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-a-3210"></a>TC-A-3210 | API | amount boundaries (BVA) | Dime, no entries | deposit THB with `amount` `"0"`, `"0.0000"`, `"-1"`, `"0.0001"`, `"1.00001"`, `"50000.5000"` | 400 `validation_failed` at path `amount` for `0`, `0.0000`, `-1`, `1.00001`; 201 for `0.0001` (balance `"0.0001"`) and `50000.5000` | real DB | FR-001, NFR-005 | P1 |
| <a id="tc-a-3211"></a>TC-A-3211 | API | amount types and formats | same | `amount`: number `50`, `" 50"`, `"5e3"`, `"1,000"`, `""`, `null`, missing | 400 at `amount` for each; no row written | real DB | FR-001, NFR-005 | P2 |
| <a id="tc-a-3212"></a>TC-A-3212 | API | rate boundaries (BVA) | Dime with THB 100 | conversion THB 10 with `rate` `"0"`, `"-35"`, `"0.0000001"`, `"35.1234567"`, number `35.2`, `"0.000001"`, `"35.123456"` | 400 at `rate` for the first five; 201 for `0.000001` (received `"10000000.0000"`) and `35.123456` (received `"0.2847"`) | real DB | FR-003, NFR-005 | P1 |
| <a id="tc-a-3213"></a>TC-A-3213 | API | date boundaries with a fixed clock | Dime, clock 2026-12-13 | deposit THB 10 dated `"2026-12-13"`, `"2026-12-12"`, `"2026-12-14"`, `"2026-02-30"`, `"13/12/2026"`, `""` | 201 for the first two; 400 at `date` for the rest (the future date is rejected by the clock rule) | real DB | FR-001 | P1 |
| <a id="tc-a-3214"></a>TC-A-3214 | API | time boundaries | Dime | deposit with `time` omitted, `null`, `"00:00"`, `"23:59"`, `"24:00"`, `"9:30"`, `"09:30:00"` | omitted, `null`, `00:00`, `23:59` saved (the response `time` is `null` or the typed value); `24:00` and `9:30` 400 at `time` | real DB | FR-001 | P2 |
| <a id="tc-a-3215"></a>TC-A-3215 | API | note boundaries | Dime | deposit with `note` of 1, 500 and 501 characters; 500 Thai characters (`"ก"` x 500) | 201, 201, 400 at `note`, 201 (code points, not bytes) | real DB | FR-001 | P2 |
| <a id="tc-a-3216"></a>TC-A-3216 | API | each kind accepts only its own keys | Dime, stock ADBE | deposit with `rate`; deposit with `from`; conversion with `currency` and with `fee`; dividend with `currency`; any kind with `foo` | 400 with the key as the path (`rate`, `from`, `currency`, `fee`, `currency`, `foo`); nothing written | real DB | FR-002, FR-003, FR-004 | P1 |
| <a id="tc-a-3217"></a>TC-A-3217 | API | required fields per kind | Dime | deposit without `currency`; conversion without `from`, without `rate`, without `amount`; dividend without `stockId`; any without `date` | 400 at the missing path each | real DB | FR-002..FR-004 | P1 |
| <a id="tc-a-3218"></a>TC-A-3218 | API | enumerations | Dime | `currency "EUR"`, `"thb"`; `from "EUR"`; `kind "interest"`; `kind "opening"` on POST | 400 at `currency`, `currency`, `from`, `kind`, `kind`; `opening` is refused on POST | real DB | FR-001, FR-002 | P1 |
| <a id="tc-a-3219"></a>TC-A-3219 | API | PATCH validation | Dime with deposit E (USD 100) and opening O | `PATCH E { kind: "withdrawal" }`; `PATCH E { rate: "35" }`; `PATCH O { currency: "THB" }`; `PATCH E { amount: "1.00001" }`; `PATCH E { time: null, note: null }` | 400 at `kind`, `rate`, `currency`, `amount`; the last is 200 and clears both | real DB | FR-007 | P1 |
| <a id="tc-a-3220"></a>TC-A-3220 | API | unknown portfolio and mismatched path | user's portfolios Dime and Main, entry E in Dime | `GET /portfolios/{random uuid}/cash`; `PATCH /portfolios/Main/cash/E`; `DELETE /portfolios/Main/cash/E`; `POST /portfolios/{random uuid}/cash` | 404 `not_found` each (an entry is only found under its own portfolio) | real DB | NFR-003 | P1 |
| <a id="tc-a-3221"></a>TC-A-3221 | API | upper bound of an amount | Dime | deposit of `"99999999999999.9999"` and of `"100000000000000"` | **blocked by R-3** (what is the largest amount, and what does the API answer past `numeric(18,4)`) | real DB | FR-001 | P2 |
| <a id="tc-a-3222"></a>TC-A-3222 | API | a conversion whose received amount rounds to zero | Dime with THB 10 | conversion THB `"0.0001"` at rate `"35"` (received 0.0000029, below 0.00005) | **blocked by R-2** (the database refuses `amount_received = 0`; the answer is not stated) | real DB | FR-003 | P2 |
| <a id="tc-a-3223"></a>TC-A-3223 | API | empty or blank note | Dime | deposit with `note: ""` and `note: "   "` | **blocked by R-4** (400, saved as no note, or trimmed) | real DB | FR-001 | P3 |
| <a id="tc-a-3224"></a>TC-A-3224 | API | dividend dated before the stock's first trade in the portfolio | Dime, ADBE first bought 2026-12-10 | dividend ADBE USD 5 dated 2026-12-01 | **blocked by R-5** | real DB | FR-004 | P2 |
| <a id="tc-a-3225"></a>TC-A-3225 | API | editing a dividend whose stock was deleted | dividend with `stock_id` null after the stock was deleted | `PATCH { amount: "10" }`; `PATCH { stockId: ADBE }` | **blocked by R-10** | real DB | FR-004, FR-007 | P3 |

### API: same-day order, ADR-002 (`TC-A-3226..3229`)

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-a-3226"></a>TC-A-3226 | API | a deposit created after a same-day buy still comes first | Dime USD, buy ADBE 1 x 100 on 2026-12-01 seeded by SQL with no time (seq 1) | `POST deposit USD 100 on 2026-12-01`, no time | 201 (cash is ordered before trades on the same day); list oldest to newest: deposit, buy; balances 100.0000 then 0.0000 | real DB | FR-001, FR-006, ADR-002 | P1 |
| <a id="tc-a-3227"></a>TC-A-3227 | API | a withdrawal against a same-day sell needs a later time | Dime: deposit USD 500 on 2026-12-04; buy ADBE 5 x 100 on 2026-12-04 (balance 0); sell 5 x 100 at `"12:00"` on 2026-12-05 | withdrawal USD 500 on 2026-12-05 with no time; the same with `time "13:00"`; the same with `time "11:59"` | 409 (`missing "500.0000"`, date 2026-12-05); 201; 409 | real DB | FR-001, FR-006, ADR-002 | P1 |
| <a id="tc-a-3228"></a>TC-A-3228 | API | equal times: cash entry comes first | same fixture, sell at `"12:00"` | withdrawal USD 500 at `time "12:00"` | 409 (at the same time the cash entry is ordered before the trade) | real DB | FR-001, ADR-002 | P2 |
| <a id="tc-a-3229"></a>TC-A-3229 | API | a trade with no time precedes a trade with time, cash precedes both | Dime: deposit USD 300 no time; buy ADBE 1 x 100 no time; sell ADBE 1 x 120 at `"09:00"`, all on 2026-12-06 | `GET` | rows oldest first: deposit, buy (no time first), sell (09:00); running USD balances `"300.0000"`, `"200.0000"`, `"320.0000"` | real DB | FR-001, ADR-002 | P2 |

### API: decision table 1, cash entries (`TC-A-3230..3248`)

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-a-3230"></a>TC-A-3230 | API | D1 delete the deposit a later buy needs | F1 | `DELETE` the deposit | 409 `insufficient_cash { portfolioId: Dime, currency: "USD", date: "2026-12-10", missing: "800.0000" }`; deposit and balances unchanged | real DB | FR-006, FR-007 | P1 |
| <a id="tc-a-3231"></a>TC-A-3231 | API | D2 delete a deposit after the buy | F1 plus deposit USD 500 on 2026-12-11 | `DELETE` it | 200 `{ snapshot, balances: { USD: "200.0000" } }` | real DB | FR-006, FR-007 | P1 |
| <a id="tc-a-3232"></a>TC-A-3232 | API | D3, D4 edit amount | F1 | `PATCH { amount: "700" }`; then `{ amount: "1500" }` | 409 `date 2026-12-10`, `missing "100.0000"`; 200 with balance after the buy `"700.0000"` | real DB | FR-006, FR-007 | P1 |
| <a id="tc-a-3233"></a>TC-A-3233 | API | D5, D6 edit date | F1 | `PATCH { date: "2026-12-11" }`; `{ date: "2026-12-09" }` | 409 `date 2026-12-10`, `missing "800.0000"`; 200 | real DB | FR-006, FR-007 | P1 |
| <a id="tc-a-3234"></a>TC-A-3234 | API | D8, D9, D9b withdrawal before the buy | F1 | withdrawal USD `"300"`, `"200.0001"`, `"200"` on 2026-12-05 | 409 `date 2026-12-10`, `missing "100.0000"`; 409 `missing "0.0001"`; 201 and the balance after the buy is `"0.0000"` | real DB | FR-006 | P1 |
| <a id="tc-a-3235"></a>TC-A-3235 | API | D10 withdrawal after the buy | F1 | withdrawal USD `"200.0001"`, then `"200"`, on 2026-12-11 | 409 `date 2026-12-11`, `missing "0.0001"`; 201, balance `"0.0000"` | real DB | FR-006 | P1 |
| <a id="tc-a-3236"></a>TC-A-3236 | API | D11 edit a withdrawal | F1 plus withdrawal USD 150 on 2026-12-11 (balance 50) | `PATCH { amount: "200.0001" }`; `{ amount: "100" }` | 409 `missing "0.0001"` (200.0001 against 200); 200 with balance `"100.0000"` | real DB | FR-006, FR-007 | P1 |
| <a id="tc-a-3237"></a>TC-A-3237 | API | D12 delete then restore a withdrawal after the cash was spent | deposit USD 1,000 on 2026-12-01; withdrawal W USD 200 on 2026-12-05; buy 1 x 800 on 2026-12-10 | `DELETE W` (200); `POST buy ADBE 1 x 200 on 2026-12-12` (201); `POST /restore { entry: snapshot of W }` | restore 409 `date 2026-12-12`, `missing "200.0000"`; W stays deleted | real DB | FR-006, FR-007 | P1 |
| <a id="tc-a-3238"></a>TC-A-3238 | API | D13 conversion that pays THB | deposit THB 35,200 | conversion THB `"35201"` at 35.2; then `"35200"` | 409 `currency "THB"`, `missing "1.0000"`; 201 with THB `"0.0000"`, USD `"1000.0000"` | real DB | FR-003, FR-006 | P1 |
| <a id="tc-a-3239"></a>TC-A-3239 | API | D14 conversion that pays USD before a buy | F1 | `from USD amount 300 rate 35 date 2026-12-05`; then `amount 200` | 409 `currency "USD"`, `date 2026-12-10`, `missing "100.0000"`; 201 with THB `"7000.0000"` and USD 0.0000 after the buy | real DB | FR-003, FR-006 | P1 |
| <a id="tc-a-3240"></a>TC-A-3240 | API | D15 delete the conversion that funded a buy | F2: THB deposit 35,200 on 2026-11-28; conversion THB 35,200 at 35.2 on 2026-12-01; buy USD 800 on 2026-12-10 | `DELETE` the conversion | 409 `currency "USD"`, `date 2026-12-10`, `missing "800.0000"` | real DB | FR-006, FR-007 | P1 |
| <a id="tc-a-3241"></a>TC-A-3241 | API | D16 edit the rate | F2 | `PATCH { rate: "45" }`, `{ rate: "44" }`, `{ rate: "30" }` | 409 `missing "17.7778"` (received 782.2222); 200 with `amountReceived "800.0000"`; 200 with `amountReceived "1173.3333"` | real DB | FR-003, FR-006, FR-007 | P1 |
| <a id="tc-a-3242"></a>TC-A-3242 | API | D17 edit the amount and direction of a conversion | F2 | `PATCH { amount: "35300" }`; `PATCH { from: "USD" }` | 409 `currency "THB"`, `missing "100.0000"`; 409 `currency "USD"` (USD 0 at 2026-12-01) | real DB | FR-003, FR-006 | P2 |
| <a id="tc-a-3243"></a>TC-A-3243 | API | D18 dividend that funded a later buy | F3: deposit USD 800 on 2026-12-01; buy ADBE 1 x 800 on 2026-12-02; dividend USD 200 on 2026-12-05; buy ADBE 1 x 200 on 2026-12-10 | `DELETE` the dividend; `PATCH { amount: "150" }`; `PATCH { amount: "250" }` | 409 `missing "200.0000"`; 409 `missing "50.0000"`; 200 | real DB | FR-004, FR-006, FR-007 | P1 |
| <a id="tc-a-3244"></a>TC-A-3244 | API | D18b dividend after the last outflow | F3b: deposit USD 1,000 on 2026-12-01; buy ADBE 1 x 800 on 2026-12-02; dividend USD 50 on 2026-12-11 | `PATCH { amount: "10" }`; `DELETE` | 200; 200 with balance `"200.0000"` | real DB | FR-007 | P2 |
| <a id="tc-a-3245"></a>TC-A-3245 | API | D19 delete and edit the opening deposit | F4 (SQL): opening USD 800 on 2026-12-10 and buy ADBE 1 x 800 on 2026-12-10, no times | `DELETE` it; `PATCH { amount: "799.9999" }`; `PATCH { date: "2026-12-11" }` | 409 `missing "800.0000"`; 409 `missing "0.0001"`; 409 `date 2026-12-10`, `missing "800.0000"` | real DB | FR-007, FR-012 | P1 |
| <a id="tc-a-3246"></a>TC-A-3246 | API | D19 edit up and note only | F4 | `PATCH { amount: "900" }`; `{ note: "Starting cash" }`; `{ currency: "THB" }` | 200; 200; 400 at `currency` | real DB | FR-007 | P2 |
| <a id="tc-a-3247"></a>TC-A-3247 | API | D20 restore of suppliers and duplicates | F1 plus extra deposit USD 500 on 2026-12-11 | `DELETE` it, `POST /restore { entry: snapshot }`, restore again | 200; 201 with the same `id`, `seq` and `createdAt`; 409 `cash_entry_exists` | real DB | FR-007 | P1 |
| <a id="tc-a-3248"></a>TC-A-3248 | API | an unchanged PATCH writes nothing | deposit USD 1,000, `updatedAt` t0 | `PATCH { amount: "1000.0000" }`; `{ note: null }` when the note is already null | 200 with `updatedAt` equal to t0 both times | real DB | FR-007 | P2 |

### API: decision table 2, trades, stocks, portfolios (`TC-A-3250..3273`)

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-a-3250"></a>TC-A-3250 | API | T1 buy equal to the balance, then one unit more | Dime with USD 1,000 on 2026-12-01 | buy ADBE 1 x `"1000"`; (fresh) buy 1 x `"1000.0001"`; (fresh) buy 2 x 500 fee `"0.0001"` | 201 with balance `"0.0000"`; 409 `missing "0.0001"`; 409 `missing "0.0001"` | real DB | FR-005, FR-006, NFR-005 | P1 |
| <a id="tc-a-3251"></a>TC-A-3251 | API | T2 backdated buy loses a later buy its cash | F1 | buy 1 x 300 on 2026-12-05; then buy 1 x 200 on 2026-12-05 | 409 `date 2026-12-10`, `missing "100.0000"`; 201 | real DB | FR-006 | P1 |
| <a id="tc-a-3252"></a>TC-A-3252 | API | T3 edit a buy | F1 | `PATCH` the buy `{ shares: "2" }`; `{ price: "500" }`; `{ date: "2026-11-30" }` | 409 `date 2026-12-10`, `missing "600.0000"`; 200 balance `"500.0000"`; 409 `date 2026-11-30`, `missing "800.0000"` | real DB | FR-006 | P1 |
| <a id="tc-a-3253"></a>TC-A-3253 | API | T4 edit the fee at the boundary | deposit USD 1,000; buy 1 x 800 | `PATCH { fee: "200" }`; `{ fee: "200.0001" }` | 200 balance `"0.0000"`; 409 `missing "0.0001"` | real DB | FR-005, FR-006 | P1 |
| <a id="tc-a-3254"></a>TC-A-3254 | API | T6 edit a sell that funded a withdrawal | deposit USD 800 (12-01); buy 1 x 800 (12-02); sell 1 x 500 (12-05); withdrawal USD 500 (12-06) | `PATCH` the sell `{ price: "400" }` | 409 `date 2026-12-06`, `missing "100.0000"` | real DB | FR-006 | P1 |
| <a id="tc-a-3255"></a>TC-A-3255 | API | T7 move checks both portfolios | USD portfolios A (USD 1,000, buy 800) and B (USD 100) with the sell S funding A's withdrawal in a second scenario | `PATCH` the buy `{ portfolioId: B }`; `PATCH S { portfolioId: B }` (A holds the withdrawal S funded); `PATCH` the buy into B funded with USD 800 | 409 `portfolioId B`, `missing "700.0000"`; 409 `portfolioId A`; 200 with balances A `"1000.0000"`, B `"0.0000"` | real DB | FR-006 | P1 |
| <a id="tc-a-3256"></a>TC-A-3256 | API | T5 a sell adds its proceeds less the fee | Dime holding ADBE 1 (cost funded), balance 0 | sell 1 x 500 fee 1 | 201; balance `"499.0000"`; row `usd "499.0000"` | real DB | FR-005, UC-004 | P1 |
| <a id="tc-a-3257"></a>TC-A-3257 | API | T8 delete a buy returns its cash | F1 | `DELETE` the buy | 200; balance `"1000.0000"`; the list has no trade row | real DB | FR-005, FR-006 | P2 |
| <a id="tc-a-3258"></a>TC-A-3258 | API | T9 delete a sell that a withdrawal needed | buy funded; sell adds 500; withdrawal 500 | `DELETE` the sell | 409 `insufficient_cash missing "500.0000"`; the sell stays | real DB | FR-006 | P1 |
| <a id="tc-a-3259"></a>TC-A-3259 | API | T10 restore a buy after its cash was spent; restore a sell | F1; delete the buy (balance 1,000); withdrawal USD 1,000 on 2026-12-11; separately a deleted sell | `POST .../transactions/restore` for the buy; for the sell | 409 `date 2026-12-11`, `missing "800.0000"`; 201 | real DB | FR-006 | P1 |
| <a id="tc-a-3260"></a>TC-A-3260 | API | T14 `negative_position` wins over `insufficient_cash` | Dime holding ADBE 1 share, USD 0 | sell 5 x 100 on a date | 409 `negative_position` (not `insufficient_cash`) | real DB | FR-006 | P2 |
| <a id="tc-a-3261"></a>TC-A-3261 | API | T11 first buy with an exact deposit creates Main | user with no portfolios | `POST /stocks` (US stock ADBE) with `firstBuy { type buy, date 2026-12-13, shares 10, price 120, fee 1, deposit "1201" }` | 201; Main (USD) with a deposit `"1201.0000"` dated 2026-12-13 ordered before the buy; balance `"0.0000"` | real DB | FR-011, FR-010 | P1 |
| <a id="tc-a-3262"></a>TC-A-3262 | API | T11 first buy without cash writes nothing | user with no portfolios; another with an empty Dime | `firstBuy` with no `deposit`; the same into Dime | 409 `insufficient_cash` with field path `firstBuy`; no stock, no Main, no deposit; Dime untouched | real DB | FR-011 | P1 |
| <a id="tc-a-3263"></a>TC-A-3263 | API | T11 deposit one unit short | user with no portfolios | the same `firstBuy` with `deposit "1200"` | 409 `missing "1.0000"`; no stock, no Main | real DB | FR-006, FR-011 | P1 |
| <a id="tc-a-3264"></a>TC-A-3264 | API | firstBuy into an existing portfolio with some cash | Dime with USD 500 | `firstBuy` 10 x 120 fee 1 with `deposit "701"`; without `deposit` | 201, a deposit of `"701.0000"` added to Dime, balance `"0.0000"`; (fresh) 409 `missing "701.0000"` | real DB | FR-010, FR-011 | P1 |
| <a id="tc-a-3265"></a>TC-A-3265 | API | firstBuy.deposit validation | user with no portfolios | `deposit` `"0"`, `"-1"`, `"1.00001"`, number `1201`, `""` | 400 at `firstBuy.deposit` each; nothing written | real DB | FR-011, NFR-005 | P2 |
| <a id="tc-a-3266"></a>TC-A-3266 | API | firstBuy of a Thai stock | user with no portfolios | stock PTT (TH, SET) `firstBuy` buy 100 x 35.5 fee 10 with `deposit "3560"` | 201; Main in THB; deposit THB `"3560.0000"`; balances THB `"0.0000"`, USD `"0.0000"` | real DB | FR-011, FR-005 | P1 |
| <a id="tc-a-3267"></a>TC-A-3267 | API | T12 delete a stock with buys only | deposit USD 1,000; buy ADBE 1 x 800 | `DELETE /stocks/ADBE` | 200; balance `"1000.0000"` | real DB | FR-006 | P1 |
| <a id="tc-a-3268"></a>TC-A-3268 | API | T12 delete a stock whose sells fund a withdrawal | deposit USD 800 (12-01); buy 1 x 800 (12-02); sell 1 x 1,200 (12-05); withdrawal USD 1,200 (12-06) | `DELETE /stocks/ADBE` | 409 `insufficient_cash { portfolioId, currency: "USD", date: "2026-12-06", missing: "400.0000" }`; stock and trades remain | real DB | FR-006, ADR-005 | P1 |
| <a id="tc-a-3269"></a>TC-A-3269 | API | T12 stock traded in two portfolios; dividends survive | ADBE in Dime (deletable) and in Growth (a withdrawal depends on a sell); a dividend of USD 12.4 in Dime | `DELETE /stocks/ADBE`; then after fixing Growth, `DELETE` again | 409 `portfolioId Growth`; 200; the dividend row remains with `stock null`, `amount "12.4000"`, balance unchanged | real DB | FR-004, ADR-005, ADR-006 | P1 |
| <a id="tc-a-3270"></a>TC-A-3270 | API | T13 move all trades | A (USD 1,000, buy ADBE 800), B (USD 0) | `POST /portfolios/A/move { to: B }`; deposit USD 800 in B, then move again | 409 `portfolioId B`, `missing "800.0000"`; 200 with A `"1000.0000"`, B `"0.0000"` | real DB | FR-006 | P1 |
| <a id="tc-a-3271"></a>TC-A-3271 | API | T13 move a sell that funds a withdrawal | A: funded buy, sell adds 500, withdrawal 500; B with USD 0 | move all of A to B | 409 `portfolioId A` or `B` (the first portfolio that goes negative; the problem names it) with the amount missing | real DB | FR-006 | P2 |
| <a id="tc-a-3272"></a>TC-A-3272 | API | T15 portfolio delete with cash | portfolio E with only a deposit; portfolio G with 42 trades and 6 cash entries | `DELETE E`; `DELETE G`; delete E's entry then `DELETE E` | 409 `portfolio_not_empty { transactions: 0, cashEntries: 1 }`; 409 with `transactions 42`, `cashEntries 6`; 200 | real DB | FR-013 | P1 |
| <a id="tc-a-3273"></a>TC-A-3273 | API | list carries balances, deletion with a zero balance | portfolio Dime: USD 200 after the buy; portfolio Z: deposit 10 then withdrawal 10 (balance 0) | `GET /portfolios`; `DELETE Z` | each summary has `cash { THB, USD }` (Dime USD `"200.0000"`, Z `"0.0000"`); `DELETE Z` 409 (it still has entries) | real DB | FR-008, FR-013 | P1 |

### API: concurrency and limit (`TC-A-3275..3284`)

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-a-3275"></a>TC-A-3275 | API | two withdrawals race | P with THB 100 | two parallel withdrawals of THB 60 (`Promise.all`) | exactly one 201 and one 409 `insufficient_cash`; balance `"40.0000"`; repeat 20 times, same outcome | real DB | NFR-002, FR-006 | P1 |
| <a id="tc-a-3276"></a>TC-A-3276 | API | a buy races a withdrawal | P with USD 1,000 | parallel: buy 1 x 700, withdrawal USD 700 | one 201, one 409; balance never below zero in the list | real DB | NFR-002 | P1 |
| <a id="tc-a-3277"></a>TC-A-3277 | API | deleting a deposit races a buy | P with deposits 500 and 500 | parallel: `DELETE` deposit A, `DELETE` deposit B, with a seeded buy of 600 | exactly one delete 200 and one 409 | real DB | NFR-002 | P1 |
| <a id="tc-a-3278"></a>TC-A-3278 | API | trade delete takes the lock (ADR-003) | P: funded buy, sell +500, withdrawal 500 | parallel: `DELETE` the sell, `POST` a deposit | both answer; the final log has no negative balance (the sell delete is 409) | real DB | NFR-002 | P2 |
| <a id="tc-a-3279"></a>TC-A-3279 | API | writes to two portfolios of one user and two users | A, B of one user; C of another | parallel withdrawals, each fitting alone | every one that fits alone is 201 | real DB | NFR-002 | P3 |
| <a id="tc-a-3280"></a>TC-A-3280 | API | limit: the 5,001st entry | P with 5,000 entries (SQL) | `POST` a deposit to P | 409 `cash_entry_limit { limit: 5000 }`; count stays 5,000 | real DB | design limit | P1 |
| <a id="tc-a-3281"></a>TC-A-3281 | API | limit boundary: the 5,000th is allowed | P with 4,999 entries (SQL) | `POST` a deposit; `POST` another | 201; 409 `cash_entry_limit` | real DB | design limit | P2 |
| <a id="tc-a-3282"></a>TC-A-3282 | API | restore at the limit | P at 5,000 entries after a delete and a new add | `POST /restore` | **blocked by R-1** | real DB | FR-007 | P3 |
| <a id="tc-a-3283"></a>TC-A-3283 | API | is the limit per portfolio or per investor; does `opening` count | two portfolios, 5,000 entries in the first | `POST` to the second | **blocked by R-1** | real DB | design limit | P3 |
| <a id="tc-a-3284"></a>TC-A-3284 | API | `firstBuy.deposit` at the limit | portfolio at 5,000 entries, `firstBuy` with `deposit` into it | `POST /stocks` | **blocked by R-1** | real DB | FR-011 | P3 |

### API: isolation, auth, privacy, contract (`TC-A-3285..3289`)

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-a-3285"></a>TC-A-3285 | API | two-user isolation on every route | user A's Dime, entry E, stock ADBE; user B with own portfolio Bp and stock | as B: `GET /portfolios/Dime/cash`; `POST` to Dime; `PATCH` and `DELETE` E under Dime; `POST /restore` into Dime; `PATCH /portfolios/Bp/cash/E`; dividend into Bp naming ADBE; `GET /portfolios` and `GET /exports/backup.json` | `404 not_found` for every call on A's ids; B's `GET /portfolios` shows only B's balances; B's backup holds none of A's cash; A's data unchanged afterward | real DB, `appFor(B)` | NFR-003 | P1 |
| <a id="tc-a-3286"></a>TC-A-3286 | API | unauthenticated and bad tokens | supabase-mode app | each of the five cash routes with no `Authorization`, with a malformed token, with an expired token | `401 unauthenticated` with `WWW-Authenticate: Bearer`, problem body carries `requestId`; nothing written | real DB, `signTestToken` | NFR-003 | P1 |
| <a id="tc-a-3287"></a>TC-A-3287 | API | OpenAPI contract | app built | `GET /openapi.json` | the five routes are listed with `bearerAuth`; the 409 codes `insufficient_cash`, `cash_entry_limit`, `cash_entry_exists`, `portfolio_currency_unset`, `dividend_stock_not_in_portfolio` appear; the body schemas are strict | real DB | NFR-003, design | P2 |
| <a id="tc-a-3288"></a>TC-A-3288 | API | no amount, rate, note or balance reaches a log line | quiet `logStream` captured; sentinels amount `"7777.7777"`, rate `"35.123456"`, note `"SENTINEL-NOTE-3288"`, deposit `"4242.4242"` | `POST` deposit, conversion, dividend; `PATCH`; `DELETE`; `POST /restore`; a refused withdrawal (409 with `missing`); `POST /stocks` with `firstBuy.deposit`; `GET` list | every response is correct; the joined log contains none of the sentinels, nor any `missing`, `balances` or `amountReceived` value of these calls | captured `logStream` | NFR-004 | P1 |
| <a id="tc-a-3289"></a>TC-A-3289 | API | a 409 `insufficient_cash` body is the same on every route | one case per route that raises it (cash POST, PATCH, DELETE, restore, trade POST, PATCH, restore, `POST /stocks`, `DELETE /stocks`, move) | provoke each | each answers `application/problem+json`, `code insufficient_cash`, `portfolioId`, `currency`, `date` (YYYY-MM-DD), `missing` (4-place string), `requestId` | real DB | FR-006 | P1 |

### API: backup, performance and unchanged exports (`TC-A-3290..3295`)

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-a-3290"></a>TC-A-3290 | API | backup v12 carries cash, not trades | user with deposit, conversion, dividend, opening and 3 trades | `GET /exports/backup.json` | `formatVersion` 12; `cash` has 4 rows (no trade rows); parses with `BackupV12`; the trades appear only in the trades list | real DB | FR-014 | P1 |
| <a id="tc-a-3291"></a>TC-A-3291 | API | cash order in the backup | entries in two portfolios, dates and times mixed, two with the same date | export | ordered by portfolio, date, time (none first), `seq` | real DB | FR-014 | P2 |
| <a id="tc-a-3292"></a>TC-A-3292 | API | empty cash and a dividend whose stock was deleted | user with no cash; second user with a dividend after the stock delete | export both | `cash: []` for the first; the second parses with `BackupV12` and holds the dividend | real DB | FR-014 | P2 |
| <a id="tc-a-3293"></a>TC-A-3293 | API | the CSV export is unchanged | same stocks before and after cash exists | `GET` the CSV export | byte-identical to the export of the same stocks without cash | real DB | FR-014 | P1 |
| <a id="tc-a-3294"></a>TC-A-3294 | API | p95 of saves with 1,000 trades and 1,000 entries (`cash.timing.test.ts`) | one portfolio with 1,000 trades and 1,000 cash entries by SQL, local Supabase | 40 sequential `POST` deposits, 40 `POST` buys, 40 `PATCH` of an entry; p95 each | each p95 under 500 ms; the figures are logged | real DB | NFR-001 | P1 |
| <a id="tc-a-3295"></a>TC-A-3295 | API | cash arithmetic never uses a float | a deposit `"0.1"` three times, a withdrawal `"0.3"`; a conversion with rate `"0.000003"` | list | balance `"0.0000"` exactly (floats would leave 5.5e-17); conversion received exact | real DB | NFR-005 | P1 |

### Migration on populated data (`TC-A-3296..3302`)

These run in `scripts/portfolio-cash-integration.test.ts` (under `pnpm test:supabase`): the legacy trades are inserted by SQL
into a schema where the opening-deposit statement has not yet run (the statement is re-run from its migration text), then read
back through the API.

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-a-3296"></a>TC-A-3296 | API (script) | opening deposits on populated data | P1 (USD): buy 10 x 50 fee 1 on 2026-11-01, sell 4 x 60 on 2026-11-05, buy 2 x 100 on 2026-11-06; P2 only a sell; P3 no trades; P4 (THB) buy 100 x 35.5 fee 10 on 2026-11-02 | run the insert | P1 one `opening` USD `"501.0000"` dated 2026-11-01 (balances -501, -261, -461; deepest -501); P2 none; P3 none; P4 one `opening` THB `"3560.0000"` dated 2026-11-02 | real DB | FR-012 | P1 |
| <a id="tc-a-3297"></a>TC-A-3297 | API (script) | idempotent, and a portfolio with an opening is skipped | the result of `TC-A-3296`; a portfolio P5 that already has an `opening` entry | run the insert again | no row added; P5 unchanged | real DB | FR-012 | P1 |
| <a id="tc-a-3298"></a>TC-A-3298 | API (script) | exactness: 4-place trade rounding, and the smallest amount | P6: buy 3 x 10.12345 fee 1 on 2026-11-03 | run, then `PATCH` the opening to `"31.3703"` | opening `"31.3704"`; the patch is 409 `missing "0.0001"` (so the amount was the smallest that works) | real DB | FR-012, NFR-005 | P1 |
| <a id="tc-a-3299"></a>TC-A-3299 | API (script) | no past trade breaks, ordering, and same-day trades | P7: buy 1 x 100 at `"08:00"`, sell 1 x 90 at `"09:00"`, buy 1 x 200 at `"12:00"`, all on 2026-11-10 | run, then `GET /portfolios/P7/cash` for every portfolio above | each log has balances at or above zero from its first row; the opening row is the oldest row; for P7 the opening is `"210.0000"` (balances -100, -10, -210) | real DB | FR-012, ADR-002 | P1 |
| <a id="tc-a-3300"></a>TC-A-3300 | API (script) | a later edit of an old trade is refused | P1 after the migration | `PATCH` the first buy `{ shares: "11" }` | 409 `insufficient_cash` with `missing "50.0000"` at 2026-11-01 (the Risks section) | real DB | FR-006, FR-012 | P2 |
| <a id="tc-a-3301"></a>TC-A-3301 | API (script) | two investors and a portfolio with a fee larger than its proceeds | user U2 with a portfolio holding buy 1 x 100, sell 1 x 0.5 fee 1 | run | U2's opening is `"100.5000"` (balances -100.0000, then -100.5000: the deepest point); U1's rows untouched | real DB | FR-012 | P2 |
| <a id="tc-a-3302"></a>TC-A-3302 | API | which time zone is "today" near midnight | clock at 2026-12-13T18:30:00Z (already 2026-12-14 in Bangkok) | deposit dated `"2026-12-14"` | **blocked by R-9** | real DB | FR-001 | P3 |

### Component: Cash tab and table (`TC-C-3200..3211`)

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-c-3200"></a>TC-C-3200 | Component | three tabs on a portfolio that holds no stock | `GET /portfolios/P` for portfolio Dime with no trades | render `/portfolios/P` | tabs Stocks, Weights, Cash are present; Weights shows its empty card; Cash is selectable | StubApi | FR-009, ADR-010 | P1 |
| <a id="tc-c-3201"></a>TC-C-3201 | Component | tab address, `replace`, and no request on a switch | cash answer stubbed | open `/portfolios/P`, press Cash, Weights, Stocks, back; reload at `?tab=cash`; `?tab=nonsense` | Cash puts `?tab=cash` with `replace` (history length unchanged); Stocks leaves it off; a switch sends no request; reload keeps the Cash tab; a bad tab shows Stocks | StubApi | FR-009 | P1 |
| <a id="tc-c-3202"></a>TC-C-3202 | Component | balances in a `dl`, zero and two decimals | cash `{ THB "12500.0000", USD "310.2500" }`; then both `"0.0000"` | render | `dt` "THB" `dd` "฿12,500.00" and `dt` "USD" `dd` "$310.25"; then "฿0.00" and "$0.00"; `dd` uses `tabular-nums` | StubApi | FR-008, NFR-005 | P1 |
| <a id="tc-c-3203"></a>TC-C-3203 | Component | columns, pinned Date, balances hidden below `lg` | answer with 3 rows; `mediaAt(1023)` and `mediaAt(1024)` | render; open Columns | headers Date (pinned), Kind, Details, THB, USD, THB balance, USD balance, menu; at 1023 the balance columns are hidden and the Columns menu lists them; at 1024 they show; Kind hidden below `sm` | StubApi | FR-009, NFR-007 | P1 |
| <a id="tc-c-3204"></a>TC-C-3204 | Component | paging of 132 rows | 132 rows | render; go to page 3; set rows per page 100; change page | page 1 shows rows 1-50 and "1-50 of 132"; page 3 shows 32 rows; `cpage=3` in the address; no request on a page change; changing the size returns to page 1 | StubApi | FR-009 | P1 |
| <a id="tc-c-3205"></a>TC-C-3205 | Component | trade rows link and have no menu | a buy row ADBE 5 @ $506 | render | Details is a link to `/stocks/{id}?tab=transactions#transactions` with the screen-reader text "Edit the trade on the stock page"; no `[⋯]` button in that row | StubApi | FR-005, FR-009 | P1 |
| <a id="tc-c-3206"></a>TC-C-3206 | Component | kind labels, opening, deleted stock | rows of kinds deposit, withdrawal, conversion, dividend (stock null), opening, buy, sell | render | each Kind badge reads its label; Opening is italic; the dividend row reads "Deleted stock"; a conversion's Details reads "฿100,000.00 @ <rate>" | StubApi | FR-004, FR-009 | P2 |
| <a id="tc-c-3207"></a>TC-C-3207 | Component | signs never depend on colour | rows with in and out amounts | render | in amounts start with "+", out with U+2212 "−", an empty side is "—"; no `text-red`/`text-green` class carries the meaning | StubApi | NFR-006 | P1 |
| <a id="tc-c-3208"></a>TC-C-3208 | Component | rate display in the table and the dialog | conversion rate `"35.200000"` | render the row and the edit dialog | **blocked by R-6** (the wireframe shows "35.2000", the Money pattern says "typed decimals") | StubApi | FR-003, FR-015 | P3 |
| <a id="tc-c-3209"></a>TC-C-3209 | Component | loading skeleton | cash read pending | render | balances skeleton and 5 skeleton rows; `aria-busy` only on the card, not on the page; after resolve the rows show | StubApi (deferred) | FR-009, NFR-006 | P2 |
| <a id="tc-c-3210"></a>TC-C-3210 | Component | read failure is local; Try again re-reads only cash | cash read rejects once with 500, then succeeds | render; press Try again | Alert "Cash couldn't be loaded." with Try again, the Stocks tab still works, `RouteError` not shown; Try again re-sends only `GET /portfolios/P/cash` | StubApi | FR-009, design (Web) | P1 |
| <a id="tc-c-3211"></a>TC-C-3211 | Component | empty state | cash answer empty, no trades | render; Tab to Withdraw | text "No cash yet. Deposit money to start buying in this portfolio."; Withdraw, Convert, Dividend are `aria-disabled` with `aria-describedby` hint and are focusable; Deposit is enabled; pressing a disabled one opens nothing | StubApi | FR-009, NFR-006 | P1 |

### Component: Cash entry dialog (`TC-C-3212..3232`)

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-c-3212"></a>TC-C-3212 | Component | kinds and per-kind fields | Dime (USD) with a stock ADBE | open Deposit; pick Withdraw, Convert, Dividend | Kind radios (Deposit, Withdraw, Convert, Dividend) in a fieldset with legend "Kind"; Deposit and Withdraw show Date, Time, Currency, Amount, Note; Convert shows Pay (THB to USD, USD to THB), Amount paid, Rate, "You receive"; Dividend shows Stock, Amount received, no Currency row; typed date and note stay across kinds | StubApi | FR-002..FR-004 | P1 |
| <a id="tc-c-3213"></a>TC-C-3213 | Component | amount addon and preview line | balances THB 12,500 and USD 310.25 | Deposit, Currency THB, Amount 50000; switch to USD | addon "฿" then "$"; preview "After this: THB ฿62,500.00 · USD $310.25" then with USD 50,310.25; the preview is `aria-live="polite"` | StubApi | FR-002, FR-015 | P1 |
| <a id="tc-c-3214"></a>TC-C-3214 | Component | amount problems | Deposit dialog | amounts `"0"`, `"-1"`, `"1.00001"`, `"abc"`, `""`, `"0.0001"` | Submit shows FieldError (`id cash-amount-error`, `aria-invalid`) for the first five; `0.0001` is accepted | StubApi | FR-001, NFR-005 | P1 |
| <a id="tc-c-3215"></a>TC-C-3215 | Component | rate problems | Convert dialog, THB, amount 1000 | rates `"0"`, `"35.1234567"`, `"0.000001"`, `"35.123456"` | the first two show a problem on Rate; the others are accepted; THB 1000 at 35.123456 shows "You receive $28.47" | StubApi | FR-003 | P1 |
| <a id="tc-c-3216"></a>TC-C-3216 | Component | date and time controls | clock 2026-12-13 | open DatePicker; set time `"09:30"` | days after 13 Dec 2026 cannot be picked; today is the default; Time accepts `09:30` and is optional | StubApi | FR-001 | P2 |
| <a id="tc-c-3217"></a>TC-C-3217 | Component | note counter | Deposit dialog | type 500, then 501 characters | counter "500/500" with no problem; "501/500" with a problem on Note; 501 is refused on submit | StubApi | FR-001 | P2 |
| <a id="tc-c-3218"></a>TC-C-3218 | Component | live withdrawal problem and the same-day hint | balance THB 50,000; second scenario with a sell at 12:00 on today and the withdrawal with no time | type 20000 (fits); 60000; then in the second scenario 500 USD | no problem; FieldError "Not enough THB on 13 Dec 2026: 10,000.00 short." on Amount, live; in the second scenario the second line "A same-day sell counts only if it has an earlier time." is shown, and is absent in the first | StubApi | FR-006, ADR-002 | P1 |
| <a id="tc-c-3219"></a>TC-C-3219 | Component | boundary: exact balance, one cent short | balance USD 310.25 | withdraw `"310.25"`, `"310.26"` | no problem and the preview "USD $0.00"; problem "Not enough USD on 13 Dec 2026: 0.01 short." | StubApi | FR-006, NFR-005 | P1 |
| <a id="tc-c-3220"></a>TC-C-3220 | Component | "You receive" in both directions | Convert | THB 100000 at 35.2; then USD 2840.9091 at 35.2; then USD 1000 at 35.2 | "You receive $2,840.91"; "You receive ฿100,000.00"; "You receive ฿35,200.00"; the request sends the typed strings and never the computed value | StubApi | FR-003, UC-002 | P1 |
| <a id="tc-c-3221"></a>TC-C-3221 | Component | conversion problem on the paying side | THB 50,000 | pay THB 60000 at 35.2 | FieldError on Amount paid, naming THB 10,000.00 short; Rate not flagged | StubApi | FR-006 | P2 |
| <a id="tc-c-3222"></a>TC-C-3222 | Component | dividend picker, empty list, currency unset | Dime traded ADBE and KO; another portfolio with no stock; a portfolio with no currency | open Dividend in each | combobox lists only ADBE and KO; empty list text for the second; the third shows "Portfolio has no currency" with Set currency and Submit blocked; no Currency row | StubApi | FR-004 | P1 |
| <a id="tc-c-3223"></a>TC-C-3223 | Component | edit a dividend whose stock was deleted | dividend row with stock null | open Edit | **blocked by R-10** | StubApi | FR-004, FR-007 | P3 |
| <a id="tc-c-3224"></a>TC-C-3224 | Component | edit titles and fields | rows: deposit, conversion, opening | open Edit on each | titles "Edit deposit", "Edit conversion", "Edit opening cash"; no Kind row; the opening shows Date, Amount, Note only | StubApi | FR-007 | P1 |
| <a id="tc-c-3225"></a>TC-C-3225 | Component | edit with no change | deposit THB 50,000 | open Edit, press Save | "No changes to save"; no request | StubApi | FR-007 | P2 |
| <a id="tc-c-3226"></a>TC-C-3226 | Component | edit that removes needed cash names the later date | F1 loaded in the stub; edit deposit amount to 700 | type 700 | FieldError "Removing this leaves USD short on 10 Dec 2026" naming the date and 100.00; before any request | StubApi | FR-006, FR-007 | P1 |
| <a id="tc-c-3227"></a>TC-C-3227 | Component | server 409 maps to Amount or Date | stub answers 409 `insufficient_cash { currency THB, date 2026-12-02, missing "100" }` | submit an amount that looked fine; edit a deposit's date and submit | the same text on Amount; on Date when only the date was changed; the dialog stays open and keeps the typed values | StubApi | FR-006 | P1 |
| <a id="tc-c-3228"></a>TC-C-3228 | Component | invalid submit moves focus and sends nothing | amount empty, rate 0 | press Add deposit; Convert with two problems | focus on the first invalid field; zero requests | StubApi | NFR-006 | P1 |
| <a id="tc-c-3229"></a>TC-C-3229 | Component | Ctrl/Cmd+Enter and a double submit | valid deposit | press Ctrl+Enter; press Add twice quickly while the request is pending | one request; the submit button is `aria-disabled` while busy and does not lose focus | StubApi (deferred) | NFR-006 | P2 |
| <a id="tc-c-3230"></a>TC-C-3230 | Component | focus after save and edit | log with 3 rows | save a deposit; edit a row | the log re-reads, the page that holds the new row is shown, focus is on that row's `[⋯]` (`data-cash-menu`) | StubApi | NFR-006 | P1 |
| <a id="tc-c-3231"></a>TC-C-3231 | Component | delete dialog text and a refused delete | deposit THB 50,000 on 28 Nov 2026; second case stub answers 409 | open Delete; confirm | text "฿50,000.00 on 28 Nov 2026. Balances change from the date on." with Delete solid destructive; refused: Alert "Deleting it leaves USD short by 2,219.75 on 1 Dec 2026." with only Close, the entry stays | StubApi | FR-007 | P1 |
| <a id="tc-c-3232"></a>TC-C-3232 | Component | Undo window | fake timers; deleted deposit | press Undo at 4,999 ms; (fresh) wait 5,000 ms | at 4,999 ms Undo sends `POST .../restore` with the snapshot; at 5,000 ms the toast has gone and no restore can be sent | StubApi, fake timers | FR-007 | P1 |

### Component: trade dialog, first-buy card, other dialogs (`TC-C-3233..3249`)

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-c-3233"></a>TC-C-3233 | Component | cash line states | Dime (USD) with USD 310.25 on 1 Dec 2026; cash read pending, then resolved | open Add trade, Buy | loading "Cash: …"; then "Cash on 1 Dec 2026: $310.25 · after: $310.25" with no shares; the line is a polite live region | StubApi | FR-010 | P1 |
| <a id="tc-c-3234"></a>TC-C-3234 | Component | boundary: after-balance zero, one cent short | USD 310.25 | buy 1 share at 310.25; at 310.26 | "after: $0.00" with no problem; "after: −$0.01" with FieldError "Not enough USD: 0.01 short." and Add cash | StubApi | FR-006, FR-010 | P1 |
| <a id="tc-c-3235"></a>TC-C-3235 | Component | changing the date re-reads the line | deposit USD 1,000 on 2026-12-01, buy 800 on 2026-12-10 | new buy 1 x 300 dated 2026-12-05; then date 2026-11-30; then 1 x 150 dated 2026-12-05 | "Cash on 5 Dec 2026: $200.00 · after: −$100.00" with the problem (the lowest balance from that date on, after the 10 Dec buy); at 30 Nov "Cash on 30 Nov 2026: $0.00 · after: −$300.00"; 1 x 150 at 5 Dec "after: $50.00" with no problem | StubApi | FR-010 | P1 |
| <a id="tc-c-3236"></a>TC-C-3236 | Component | picking another portfolio loads its cash once | portfolios Dime (USD 310.25) and Growth (USD 5,000) | change the Portfolio select back and forth | one `GET /portfolios/:id/cash` per portfolio (cached for the dialog); the line follows the selection | StubApi | FR-010 | P2 |
| <a id="tc-c-3237"></a>TC-C-3237 | Component | edit that moves a trade shows both portfolios | buy in Dime moved to Growth (USD 100) | open Edit trade, change Portfolio | the line shows both portfolios' results; the problem names Growth and the missing amount | StubApi | FR-010 | P1 |
| <a id="tc-c-3238"></a>TC-C-3238 | Component | Add cash target when the edit moves a trade | as above | press Add cash | **blocked by R-7** (which portfolio the deposit goes to) | StubApi | FR-010 | P3 |
| <a id="tc-c-3239"></a>TC-C-3239 | Component | nested dialog: prefill, focus, Escape | shortfall 2,219.75 | press Add cash; Tab around; press Escape | nested "Add cash entry" opens with Deposit, USD, 2,219.75, date 1 Dec 2026, all editable; Tab cycles inside it; Escape closes only the nested dialog and the trade dialog stays with shares 5 and price 506 | StubApi | FR-010 | P1 |
| <a id="tc-c-3240"></a>TC-C-3240 | Component | nested save fails; nested edit of the amount | stub answers 500 on the deposit; then a deposit of a different amount | save in the nested dialog; (fresh) change the amount to 3000 and save | alert in the nested dialog, trade values kept, nested dialog open; with 3000 the line then reads "after: $780.25" and the problem is gone | StubApi | FR-010, NFR-006 | P2 |
| <a id="tc-c-3241"></a>TC-C-3241 | Component | a sell never shows a problem; a server 409 on the trade | USD 0; stub answers 409 on a buy | Sell 1 at 500 fee 600 (`TC-U-3252` covers the plain sell); (fresh) submit a buy that looked funded | the inflow is negative: "after: −$100.00" and the problem shows; the 409 shows `tx-cash-error`, linked from Shares and Price by `aria-describedby` | StubApi | FR-005, FR-010 | P2 |
| <a id="tc-c-3242"></a>TC-C-3242 | Component | first-buy Deposit visibility | portfolios: none; Dime with USD 5,000; Dime with USD 100 | tick "I bought this stock" with 10 x 120 fee 1 in each | no portfolios: Deposit shown ($1,201.00, "Cash added to Main before this buy."); Dime with 5,000: Deposit hidden; Dime with 100: Deposit shows $1,101.00 | StubApi | FR-011, FR-010 | P1 |
| <a id="tc-c-3243"></a>TC-C-3243 | Component | first-buy Deposit follows the trade until edited | Main (new) | type shares 10, price 120, fee 1; edit shares to 20; set Deposit 2000; edit shares to 5 | Deposit follows ($1,201.00, then $2,401.00); after the edit it stays 2000 and sends `"2000"` | StubApi | FR-011 | P1 |
| <a id="tc-c-3244"></a>TC-C-3244 | Component | first-buy Deposit smaller than the cost | Main (new), cost 1,201 | Deposit 1000 | the cash line shows "after: −$201.00" and the problem before submit; submit sends nothing | StubApi | FR-006, FR-011 | P2 |
| <a id="tc-c-3245"></a>TC-C-3245 | Component | server 409 on `firstBuy` | stub answers 409 `insufficient_cash` at `firstBuy` | submit | **blocked by R-8** (where the problem shows on the card) | StubApi | FR-011 | P3 |
| <a id="tc-c-3246"></a>TC-C-3246 | Component | first-buy of a Thai stock uses THB | Main (new), PTT 100 x 35.5 fee 10 | tick and fill | Deposit shows "฿3,560.00" with the "฿" addon; sends `"3560"` | StubApi | FR-011, FR-015 | P2 |
| <a id="tc-c-3247"></a>TC-C-3247 | Component | Delete stock refused: stays on the page, keyboard | 409 as in `TC-U-3255`; second case two portfolios fail | confirm Delete stock; Tab to Open Dime cash; Enter | refused alert names ADBE, Dime, USD, 1,000.00, 5 Dec 2026; focus goes to the alert; the link goes to `/portfolios/{Dime}?tab=cash`; Close returns focus to the Delete button; the stock page stays | StubApi | ADR-005, NFR-006 | P1 |
| <a id="tc-c-3248"></a>TC-C-3248 | Component | Delete portfolio dialog counts cash entries | 409 `portfolio_not_empty { transactions: 42, cashEntries: 6 }`; second `{ transactions: 0, cashEntries: 1 }` | confirm Delete portfolio | "This portfolio still has 42 trades and 6 cash entries. Move or delete them first."; singular for 1 cash entry and 0 trades | StubApi | FR-013 | P1 |
| <a id="tc-c-3249"></a>TC-C-3249 | Component | portfolio cards: Cash line | `cash { THB "12500", USD "310.25" }`, and zero; 360 px | render `/portfolios` | "Cash ฿12,500.00 · $310.25" under the at-cost line; zero shows "฿0.00 · $0.00"; at 360 px the line wraps after the "·" without a horizontal scroll | StubApi | FR-008, NFR-007 | P1 |

### Component: accessibility, Thai, catalogue (`TC-C-3250..3257`)

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-c-3250"></a>TC-C-3250 | Component | Thai on the tab and every dialog | `renderInThai`; each dialog kind, delete, trade dialog with shortfall, first-buy card | inspect visible and aria text | `expectNoEnglish` passes (USD, THB, tickers allowlisted); tab "เงินสด", Deposit "ฝากเงิน", Withdraw "ถอนเงิน", Convert "แลกเงิน", Dividend "เงินปันผล", Opening "เงินสดตั้งต้น", rate unit "บาทต่อ 1 USD", "ได้รับ", Add cash "เพิ่มเงินสด"; the problem reads `{{currency}} ไม่พอ ขาด {{amount}}` pattern (final wording through the translator pass: assert currency and amount, not the whole sentence); dates use the Thai month table | StubApi | FR-015 | P1 |
| <a id="tc-c-3251"></a>TC-C-3251 | Component | catalogue parity, literal scan, budgets | the built catalogue | run the existing scans | every `cash` key exists in en and th with the same placeholders; `literal-scan` finds no literal outside `t()`; entry chunk at or under 136,000 B; catalogue at or under 72 kB; the sizes are logged | none | FR-015 | P1 |
| <a id="tc-c-3252"></a>TC-C-3252 | Component | `formatMoney` in both languages | amounts `"12500.0000"`, `"-2219.7500"`, `"0.0000"`, `"0.0049"`, `"0.0050"` | render in en and th | same digits and grouping in both; two places; 0.0049 shows "0.00", 0.0050 shows "0.01" (half up); a THB amount uses "฿", USD "$" | none | FR-015, NFR-005 | P1 |
| <a id="tc-c-3253"></a>TC-C-3253 | Component | live lines speak once per change | fake timers | type "5", "50", "500" within 100 ms each, then wait | the polite region is updated once, 300 ms after the last key (not at 299 ms) | StubApi | NFR-006, ux | P2 |
| <a id="tc-c-3254"></a>TC-C-3254 | Component | names and relations | tab, dialog, table | query by role | table caption "Cash entries of Dime"; row menu named "Actions for deposit 28 Nov 2026"; Amount has `aria-invalid` and `aria-describedby="cash-amount-error"` when wrong; the disabled actions keep focus; the `dl` has the two figures | StubApi | NFR-006 | P1 |
| <a id="tc-c-3255"></a>TC-C-3255 | Component | saved and error results are announced | save ok; save fails with 500; delete | act | a toast with `role="status"` ("Deposit deleted" with Undo); a failure shows `role="alert"` text; the live preview is not repeated | StubApi | NFR-006 | P1 |
| <a id="tc-c-3256"></a>TC-C-3256 | Component | keyboard order of the tab and the dialog | Cash tab filled | press Tab from the tab list; open a dialog | order: tab list, panel, Deposit, Withdraw, Convert, Dividend, Columns, table, row menus, pagination; in the dialog: Kind, Date, Time, Currency or Pay, Amount, Rate, Stock, Note, Cancel, Submit; Esc closes and returns focus to the button that opened it | StubApi | NFR-006 | P1 |
| <a id="tc-c-3257"></a>TC-C-3257 | Component | Set currency for a dividend into a portfolio with no currency | portfolio currency unset | Dividend, press Set currency | the nested "Set currency" dialog opens, typed values stay, focus returns to the field that opened it | StubApi | FR-004 | P2 |

### E2E (`TC-E-3200..3244`)

Seeds: `seedCashA` (Dime USD and Dime THB with deposits, a conversion, a dividend and trades) and `seedCashB` (SQL, 1,000
trades and 1,000 entries); a fresh admin-created user per test; `apiAs` helpers (`cash`, `addCash`, `patchCash`, `deleteCash`,
`restoreCash`, `fundFor`). Tests that reach the mock pair carry `@serial`.

| ID | Level | Scenario | Preconditions | Input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|---|
| <a id="tc-e-3200"></a>TC-E-3200 | E2E | smoke: fund, convert, buy, sell, dividend, see the log | new user, portfolio Dime (USD) | Cash tab; Deposit THB 112,500 on 28 Nov; Convert THB 100,000 at 35.2 on 30 Nov; add buy ADBE 5 x 506 on 1 Dec; Sell 1 x 520 fee 1; Dividend ADBE 12.40 | log newest first with the five rows; balances THB ฿12,500.00 and USD show the computed sum; the portfolio card on `/portfolios` shows the same Cash line | none | UC-001..UC-006, FR-001..FR-009 | P1 |
| <a id="tc-e-3201"></a>TC-E-3201 | E2E | Cash tab address, reload, paging | `seedCashA`; 132 entries by `apiAs` | open `?tab=cash`, go to page 3, reload; a bad `tab` | the tab and page stay (`cpage=3`); a tab or page change sends no network request; a bad tab shows Stocks | none | FR-009 | P1 |
| <a id="tc-e-3202"></a>TC-E-3202 | E2E | a portfolio with no stock still has the Cash tab | new portfolio, no trades | open the portfolio | three tabs; Weights shows its empty card; the empty Cash state with Deposit only enabled; after a Deposit the others are usable | none | FR-009, ADR-010 | P1 |
| <a id="tc-e-3203"></a>TC-E-3203 | E2E | deposit add, edit, delete, Undo | Dime with no cash | add a deposit THB 50,000 with note "Salary"; edit the amount to 55,000; delete; press Undo within 5 s | each re-reads the log; focus lands on the row's menu; after Undo the row is back with the same id (verified by `apiAs`) | none | FR-002, FR-007 | P1 |
| <a id="tc-e-3204"></a>TC-E-3204 | E2E | convert in both directions | Dime with THB 100,000 | Convert THB 100,000 at 35.2; then Convert USD 1,000 at 35.4 | "You receive $2,840.91" shown while typing; log rows `฿100,000.00 @ <rate>` and the USD to THB row; balances USD $1,840.91 (2,840.9091 − 1,000) and THB ฿35,400.00 | none | FR-003, UC-002 | P1 |
| <a id="tc-e-3205"></a>TC-E-3205 | E2E | dividend and a deleted stock | Dime with ADBE held | Dividend ADBE USD 12.40; then delete the stock after selling out | the dividend adds cash; after the stock is deleted the row reads "Deleted stock" and the balance is unchanged | none | FR-004, ADR-006 | P1 |
| <a id="tc-e-3206"></a>TC-E-3206 | E2E | a withdrawal past the balance, live and from the server | Dime with THB 50,000 | type 60000 in Withdraw; submit; open the dialog in a second tab, withdraw 40,000 in the first, submit 20,000 in the second | live FieldError "10,000.00 short"; no request on submit; in the second tab the server 409 shows the same text on Amount and the dialog stays | none | FR-006 | P1 |
| <a id="tc-e-3207"></a>TC-E-3207 | E2E | same-day order and the hint (ADR-002) | Dime: deposit and a sell of USD 500 at 12:00 on today | withdraw USD 500 with no time; set 13:00 | refused with the second line about an earlier time; with 13:00 it saves | none | FR-001, ADR-002 | P1 |
| <a id="tc-e-3208"></a>TC-E-3208 | E2E | a short buy, Add cash, then the buy saves | Dime USD 310.25, ADBE | Add trade 5 x 506; press Add cash; save the prefilled deposit; Add trade | cash line "−$2,219.75" and the problem; after the deposit the problem clears, focus is on Shares, typed values stay; the buy saves; balance $0.00 | none | FR-010, UC-003 | P1 |
| <a id="tc-e-3209"></a>TC-E-3209 | E2E | editing a buy to a bigger one is refused | Dime with a funded buy | edit the trade to 2 shares | the problem names the amount and date; nothing saved; typed values stay | none | FR-006 | P1 |
| <a id="tc-e-3210"></a>TC-E-3210 | E2E | sell proceeds appear | Dime holding ADBE | Sell 1 x 500 fee 1 | the log gets a Sell row `+499.00`, linked to the stock's Transactions tab; the row has no menu | none | FR-005, UC-004 | P1 |
| <a id="tc-e-3211"></a>TC-E-3211 | E2E | first buy creates Main with its deposit | new user, no portfolios | Add stock ADBE, tick "I bought this stock", 10 x 120 fee 1 | Deposit prefilled $1,201.00; save; `/portfolios` has Main with Cash "฿0.00 · $0.00"; the log shows Deposit then Buy | none | FR-011 | P1 |
| <a id="tc-e-3212"></a>TC-E-3212 | E2E | first-buy deposit edited | new user | same, set Deposit 2000 | Main holds USD $799.00 after the buy | none | FR-011 | P2 |
| <a id="tc-e-3213"></a>TC-E-3213 | E2E | deleting a deposit a buy needs is refused | F1 through `apiAs` | delete the deposit in the UI | alert "Deleting it leaves USD short by 800.00 on 10 Dec 2026." with only Close; the entry stays | none | FR-006, FR-007 | P1 |
| <a id="tc-e-3214"></a>TC-E-3214 | E2E | delete portfolio with cash | portfolio with a deposit only | Delete portfolio; delete the deposit; Delete portfolio again | refused with the count text, then deleted | none | FR-013 | P1 |
| <a id="tc-e-3215"></a>TC-E-3215 | E2E | delete a stock refused | sells funded a withdrawal | Delete stock | refused text naming the stock, portfolio and amount; Open Dime cash goes to the Cash tab | none | ADR-005 | P1 |
| <a id="tc-e-3216"></a>TC-E-3216 | E2E | two browser tabs race | Dime with THB 100 | each tab opens Withdraw 60; both submit together | exactly one saved; the other shows the refusal; the log never shows a negative balance | none | NFR-002 | P1 |
| <a id="tc-e-3217"></a>TC-E-3217 | E2E | two-user isolation in the UI | user A with cash; user B signed in | B opens A's `/portfolios/{id}?tab=cash`; B's `/portfolios` | the not-found state; B's cards show only B's cash | none | NFR-003 | P1 |
| <a id="tc-e-3218"></a>TC-E-3218 | E2E | privacy: sentinels never reach a log | specs run with sentinels (note "SENTINEL-NOTE-E3218", amount 7777.7777, rate 35.123456) | enter them through the UI | the whole-log scan `zz-api-logs` (final) finds none of them, and none of the computed received amount | none | NFR-004 | P1 |
| <a id="tc-e-3219"></a>TC-E-3219 | E2E | backup v12 and CSV | `seedCashA` | download the JSON backup and the CSV from Import/Export | JSON `formatVersion 12` with `cash` entries only (no trade rows) and parses with `BackupV12`; the CSV is unchanged | none | FR-014 | P1 |
| <a id="tc-e-3220"></a>TC-E-3220 | E2E | opening deposit on populated data | legacy trades seeded by SQL (as `TC-A-3296` P1 and P7), then the migration insert run by `psql`, twice | open each Cash tab | the oldest row is Opening (italic) dated the first trade; no balance below zero; the second run added nothing | none | FR-012 | P1 |
| <a id="tc-e-3221"></a>TC-E-3221 | E2E | cash is not in Weights or concentration | Dime with trades and cash | note Weights and `/concentration`; add a deposit of THB 1,000,000 | both unchanged | none | decision "balances only" | P2 |
| <a id="tc-e-3222"></a>TC-E-3222 | E2E | the 5,000-entry limit message | portfolio at 5,000 entries by SQL | add a deposit | **blocked by R-1** (the text shown for `cash_entry_limit` is not stated) | none | design limit | P3 |
| <a id="tc-e-3223"></a>TC-E-3223 | E2E | keyboard only: fund, convert, buy | new user | no mouse: reach Cash tab, Deposit, Convert, close with Escape, trade dialog with a shortfall, Add cash, save, buy | every step reachable and operable; Ctrl/Cmd+Enter submits; the nested dialog traps focus and Escape closes only it; focus returns to Shares | none | NFR-006 | P1 |
| <a id="tc-e-3224"></a>TC-E-3224 | E2E | keyboard only: row menu, delete, Undo | `seedCashA` | open `[⋯]` by keyboard; Edit; Delete; Undo | focus goes to the neighbour's menu after delete and back to the restored row after Undo | none | NFR-006, FR-007 | P1 |
| <a id="tc-e-3225"></a>TC-E-3225 | E2E | 360 px: the Cash tab | viewport 360 x 740; `seedCashA` | open the tab | balances stack (THB over USD); actions wrap to two rows; the page does not scroll sideways (`scrollWidth <= innerWidth`); the table scrolls inside its own box with Date pinned; balance columns hidden until shown in Columns | none | NFR-007 | P1 |
| <a id="tc-e-3226"></a>TC-E-3226 | E2E | 360 px: dialogs, trade dialog, cards | same viewport | open each dialog kind, the trade dialog with a shortfall, the nested dialog, `/portfolios` | radios wrap; the rate addon wraps below the input; no sideways page scroll; the Cash line wraps after "·" | none | NFR-007 | P1 |
| <a id="tc-e-3227"></a>TC-E-3227 | E2E | the Thai path | language Thai | the smoke flow of `TC-E-3200` | `expectNoEnglish` on every screen; Thai dates; canonical data in the requests and the backup the same as in English | none | FR-015 | P1 |
| <a id="tc-e-3228"></a>TC-E-3228 | E2E | Thai errors and Add cash | language Thai | provoke the live problem, the server refusal, the delete refusal, the nested Add cash | each text is Thai and names the currency and amount | none | FR-015, NFR-006 | P2 |
| <a id="tc-e-3229"></a>TC-E-3229 | E2E | performance (`cash-perf`, final) | `seedCashB` (1,000 trades and 1,000 entries); machine quiet | open the Cash tab; save a deposit and a trade through the UI | the first page shows within 300 ms once its data is loaded; the save answers within 500 ms p95; the log notes `machine quiet` | none | NFR-001 | P1 |
| <a id="tc-e-3230"></a>TC-E-3230 | E2E | axe: Cash tab filled | `seedCashA` | open `?tab=cash` | no axe violation (WCAG 2.1 AA), contrast measured, in light, dark, Thai light, Thai dark | none | NFR-006 | P1 |
| <a id="tc-e-3231"></a>TC-E-3231 | E2E | axe: Cash tab empty | new portfolio | open it | same, four variants (the aria-disabled actions and hint) | none | NFR-006 | P1 |
| <a id="tc-e-3232"></a>TC-E-3232 | E2E | axe: Cash tab error | cash read aborted with `route.abort` | open it | same, four variants (Alert and Try again) | route.abort | NFR-006 | P1 |
| <a id="tc-e-3233"></a>TC-E-3233 | E2E | axe: Deposit dialog with an error | `fresh: true` | submit an empty amount | same, four variants | none | NFR-006 | P1 |
| <a id="tc-e-3234"></a>TC-E-3234 | E2E | axe: Withdraw dialog with the live problem | same | type more than the balance | same, four variants | none | NFR-006 | P1 |
| <a id="tc-e-3235"></a>TC-E-3235 | E2E | axe: Convert dialog with an error | same | rate 0 | same, four variants | none | NFR-006 | P1 |
| <a id="tc-e-3236"></a>TC-E-3236 | E2E | axe: Dividend dialog with an error | same | no stock chosen, submit | same, four variants | none | NFR-006 | P1 |
| <a id="tc-e-3237"></a>TC-E-3237 | E2E | axe: delete confirm | `fresh: true` | open Delete | same, four variants | none | NFR-006 | P1 |
| <a id="tc-e-3238"></a>TC-E-3238 | E2E | axe: delete refused | F1 | confirm Delete of the needed deposit | same, four variants | none | NFR-006 | P1 |
| <a id="tc-e-3239"></a>TC-E-3239 | E2E | axe: trade dialog with the cash problem | Dime with USD 310.25 | 5 x 506 | same, four variants | none | NFR-006 | P1 |
| <a id="tc-e-3240"></a>TC-E-3240 | E2E | axe: nested Add cash | same | press Add cash | same, four variants | none | NFR-006 | P1 |
| <a id="tc-e-3241"></a>TC-E-3241 | E2E | axe: first-buy card with Deposit | new user | tick the box and fill | same, four variants | none | NFR-006 | P1 |
| <a id="tc-e-3242"></a>TC-E-3242 | E2E | axe: portfolio card with balances | `seedCashA` | open `/portfolios` | same, four variants | none | NFR-006 | P1 |
| <a id="tc-e-3243"></a>TC-E-3243 | E2E | axe: Delete stock refused | sells funded a withdrawal | confirm Delete stock | same, four variants | none | NFR-006 | P1 |
| <a id="tc-e-3244"></a>TC-E-3244 | E2E | states at 360 px | the 14 states above | the responsive walker visits each | no sideways page scroll in any state (the 14 states of `CASH_STATES`) | none | NFR-007 | P1 |

## Traceability

### Plan contracts (not repeated in this file)

| Contract | Covers |
|---|---|
| TC-U-3200..3209 | FR-001, FR-003, FR-004, FR-005, FR-006, FR-014, NFR-005 (domain) |
| TC-U-3210..3215 | FR-001, FR-012, FR-013, NFR-003 (database) |
| TC-U-3220..3228 | FR-001..FR-007, NFR-001..NFR-004 (cash API) |
| TC-U-3230..3237 | FR-005, FR-006, FR-008, FR-011, FR-013, FR-014 (trade, stock, portfolio routes, backup) |
| TC-U-3240..3247 | FR-002..FR-004, FR-007..FR-009, FR-015, NFR-006, NFR-007 (web tab and dialogs) |
| TC-U-3250..3255 | FR-010, FR-011, FR-013, ADR-005 (web trade dialog and first-buy card) |

### Requirement to test case

| Requirement | Test cases |
|---|---|
| FR-001 cash log, ordering, limits of fields | TC-A-3200, 3206, 3210..3215, 3226..3229, 3291; TC-C-3214, 3216, 3217; TC-E-3207; TC-U-3200, 3201, 3204 |
| FR-002 deposit, withdrawal | TC-A-3200, 3201, 3216..3218, 3230..3236; TC-C-3212, 3213; TC-E-3203 |
| FR-003 conversion | TC-A-3202..3204, 3212, 3238..3242; TC-C-3215, 3220, 3221; TC-E-3204; blocked: TC-A-3222 (R-2), TC-C-3208 (R-6) |
| FR-004 dividend | TC-A-3205, 3243, 3244, 3269; TC-C-3222, 3257; TC-E-3205; blocked: TC-A-3224 (R-5), TC-A-3225, TC-C-3223 (R-10) |
| FR-005 trades move cash | TC-A-3206, 3208, 3209, 3256, 3257; TC-C-3205; TC-E-3210 |
| FR-006 no balance below zero | TC-A-3209, 3226..3289 (all of decision tables 1 and 2), 3300; TC-C-3218, 3219, 3226, 3227, 3234, 3235, 3237, 3244; TC-E-3206, 3207, 3209, 3213, 3216 |
| FR-007 edit, delete, Undo | TC-A-3219, 3230..3248, 3247; TC-C-3224, 3225, 3230..3232; TC-E-3203, 3213, 3224 |
| FR-008 balances on card and page | TC-A-3200, 3207, 3273; TC-C-3202, 3249; TC-E-3200 |
| FR-009 Cash tab and log | TC-A-3206, 3207; TC-C-3200, 3201, 3203..3207, 3209..3211; TC-E-3200..3202 |
| FR-010 trade dialog cash line, Add cash | TC-A-3261, 3264; TC-C-3233..3241, 3247; TC-E-3208; blocked: TC-C-3238 (R-7) |
| FR-011 first buy with deposit | TC-A-3261..3266; TC-C-3242..3246; TC-E-3211, 3212; blocked: TC-C-3245 (R-8), TC-A-3284 (R-1) |
| FR-012 opening deposit migration | TC-A-3245, 3246, 3296..3301; TC-E-3220 |
| FR-013 portfolio with cash is not empty | TC-A-3272, 3273; TC-C-3248; TC-E-3214 |
| FR-014 backup v12 | TC-A-3290..3293; TC-E-3219 |
| FR-015 Thai and English, `formatMoney` | TC-C-3208 (blocked R-6), 3213, 3246, 3250..3252; TC-E-3227, 3228 |
| NFR-001 performance | TC-A-3294; TC-E-3229 |
| NFR-002 consistency under concurrency | TC-A-3275..3279; TC-E-3216 |
| NFR-003 security | TC-A-3220, 3285..3287; TC-E-3217 |
| NFR-004 privacy | TC-A-3288; TC-E-3218 |
| NFR-005 accuracy | TC-A-3204, 3208, 3210..3212, 3250, 3253, 3265, 3295, 3298; TC-C-3214, 3219, 3252 |
| NFR-006 accessibility | TC-C-3207, 3209, 3211, 3228..3230, 3250, 3253..3256; TC-E-3223, 3224, 3230..3243 |
| NFR-007 360 px | TC-C-3203, 3249; TC-E-3225, 3226, 3244 |

Design items outside the FR and NFR list: ADR-001 (derived trade cash) `TC-A-3257`, `3206`; ADR-002 (order) `TC-A-3226..3229`;
ADR-003 (locking) `TC-A-3278`; ADR-005 (stock delete) `TC-A-3268`, `3269`; ADR-006 (dividend link) `TC-A-3269`, `TC-E-3205`;
ADR-010 (always three tabs) `TC-C-3200`, `TC-E-3202`; 5,000 limit `TC-A-3280`, `3281`.

### Coverage matrix

| Test area | API | Component | E2E | Covered? |
|---|---|---|---|---|
| Happy path | 3200..3206 | 3212, 3213, 3220 | 3200..3205 | yes |
| Validation and boundaries | 3210..3219 | 3214..3217, 3219 | 3206 | yes (R-2, R-3, R-4 open) |
| Business rule (decision tables) | 3226..3273 | 3218, 3226, 3234, 3235 | 3206..3209, 3213, 3215 | yes |
| State transitions (dialog, Undo) | 3247, 3248 | 3228..3232, 3239..3241 | 3203, 3224 | yes |
| Auth and isolation | 3220, 3285, 3286 | none (server rule) | 3217 | yes |
| Privacy | 3288 | none | 3218 | yes |
| Concurrency | 3275..3279 | none | 3216 | yes |
| Migration on populated data | 3296..3301 | none | 3220 | yes |
| Performance | 3294 | none | 3229 | yes |
| Accessibility, keyboard | none | 3254..3256 | 3223, 3224, 3230..3243 | yes |
| Responsive 360 px | none | 3203, 3249 | 3225, 3226, 3244 | yes |
| Thai | none | 3250, 3252 | 3227, 3228 | yes |
| Backup | 3290..3293 | none | 3219 | yes |

## Open questions for the owner

Each question blocks the cases named. None is guessed; the cases are written but not automated until `design.md` records
the answer.

1. **R-1: the 5,000-entry limit.** Is it per portfolio or per investor? Does the `opening` entry count? Does Restore (Undo)
   and `firstBuy.deposit` obey it? What text does the web show for `409 cash_entry_limit`? Blocks `TC-A-3282`, `3283`,
   `3284`, `TC-E-3222`.
2. **R-2: a conversion whose received amount rounds to 0.0000** (for example THB 0.0001 at 35). The table forbids a zero
   `amount_received`; does the API answer 400 `validation_failed` (at which path), or is it allowed? Blocks `TC-A-3222`.
3. **R-3: the largest amount** the API accepts (the column is `numeric(18,4)`), and the answer past it. Blocks `TC-A-3221`.
4. **R-4: an empty or whitespace note.** 400, saved as no note, or trimmed? Blocks `TC-A-3223`.
5. **R-5: a dividend dated before the stock's first trade in that portfolio.** Allowed or refused (and with which code)?
   FR-004 says "holds or has held" but states no date rule. Blocks `TC-A-3224`.
6. **R-6: how the rate shows** in the log row and the edit dialog: as stored (35.200000), as typed (35.2) or four places
   (35.2000, as the wireframe)? Blocks `TC-C-3208`.
7. **R-7: Add cash when an edit moves a trade** to another portfolio and the line shows both: which portfolio does the nested
   deposit go to (the one short)? Blocks `TC-C-3238`.
8. **R-8: where a server `insufficient_cash` at `firstBuy` shows** on the first-buy card (Deposit, Shares, form-level)?
   Blocks `TC-C-3245`.
9. **R-9: which time zone defines "today"** for the future-date rule (UTC or the investor's, Bangkok)? Blocks `TC-A-3302`.
10. **R-10: editing a dividend whose stock was deleted** (`stock_id` null): can it be edited, and is the stock picker shown
    or locked? Blocks `TC-A-3225`, `TC-C-3223`.

## Gaps and risks

- No requirement or NFR is left uncovered. Two NFR measurements depend on a quiet machine (`TC-A-3294`, `TC-E-3229`).
- Domain exactness is owned by `TC-U-3200..3209`; this file reaches it through the API (`TC-A-3204`, `3295`, `3298`).
- Axe states run in four variants each (light, dark, Thai light, Thai dark), as `CASH_STATES`; a state that writes data is
  `fresh: true`.
- Final specs (`cash-perf`) and the whole-log scan (`zz-api-logs`) run after the parallel and serial projects; `TC-E-3218`
  therefore only fails in that final scan, never in its own run.
