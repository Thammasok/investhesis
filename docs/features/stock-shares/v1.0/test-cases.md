---
version: 1.0
status: active
date: 2026-12-07
requires: requirements.md, design.md, ux-design.md
---

# Test Cases: Stock Shares (transaction log)

Designed for T-008 and automated in T-009. The `TC-U-1600..1684` cases are the TDD contracts inside
[dev-plan.md](dev-plan.md) (T-001..T-007); they are already implemented and are not repeated. This
file adds the `TC-A-` (API and database), `TC-C-` (web component) and `TC-E-` (end-to-end) cases of
the 1600 range, the decision tables behind the position arithmetic, a traceability table and the
table of Holdings v1.0 ids this slice retires. Every test title starts with its id. Ids with the
same number but a different letter are different cases. Series: `TC-A-1600..1659`,
`TC-C-1600..1649`, `TC-E-1600..1659`.

## Step 0: System under test

| Part | What it is | Boundary |
|---|---|---|
| Domain | `transactionInput/Patch({today})`, `orderTransactions`, `positionOf`, `firstNegative`, `logCurrency`, `holdingOfPosition`, `rational.ts`, `BackupV5` | pure functions, no I/O (cases `TC-U-1600..1612`) |
| Database | `app.share_transactions`, the migration of `app.holdings` into opening buys, `app.holdings` as the position cache | RLS on, no policy; composite FK with cascade; Data API refuses |
| API | `/stocks/{id}/transactions` (GET, POST, PATCH, DELETE, `restore`), `POST /stocks` with `firstBuy`, `PATCH /stocks` with `holding` `{}` or `null`, `GET /stocks` and `GET /stocks/{id}`, both backups | Fastify `app.inject` on the real local database; the fixed mock user and signed Supabase tokens; `AppDeps.transactionsRepo` as the fault seam |
| Web | `PositionCard`, `TransactionsSection`, `TransactionsPanel`, `TransactionDialog`, `TransactionDeleteDialog`, the First buy card of `StockForm`, `Held` column, concentration | Vitest + Testing Library with `StubApi`; no network |
| E2E | the same through a real browser, API and database | Playwright, Chromium, supabase-mode pair, `apiAs` to seed and read back, mock-mode pair for the smoke test |

Out of the SUT: Supabase Auth itself, Radix and sonner internals, the concentration arithmetic
(Holdings v1.0 cases keep covering it; this slice only proves its inputs are unchanged), the
Thesis log, and anything listed under Out of Scope in `requirements.md`.

## Step 1: Business flow

1. Investor opens a stock, presses **Add trade**, picks Buy, types date, shares and price. The
   dialog shows "After this buy" from the domain calculator; Save adds the row, the Position card
   updates, focus lands on the new row's menu, a toast names the type.
2. Investor sells part of the position (average does not move), then sells the rest: the card
   says **Sold out**, the stock leaves the held view, concentration drops it.
3. Investor edits an old buy (date later than a sell, shares below a later sell, type to sell):
   refused, the dialog stays open with the date of the first negative day on the shares field.
4. Investor deletes a buy that a later sell needs: refused with the date. Deletes any other entry:
   a toast with Undo for 5 s; Undo puts the entry back in its old place.
5. Investor adds a stock and ticks "I already hold this stock" with a first buy, or "Amount not
   recorded". The stock page then shows the Position card (or the held-unknown state).
6. After the upgrade, a stock held before shows one **Opening balance** buy dated on the migration
   day; concentration figures equal their pre-upgrade values.
7. Investor exports the JSON backup (version 6, with `transactions`) and the CSV (26 columns, the
   derived `shares`, `average_cost`, `cost_currency`).

### State transition of a stock's holding

| From | Event | To | Effect |
|---|---|---|---|
| not held (no row) | Mark held (amount unknown), log empty | held, unknown | `PATCH holding {}`; holdings row with null amounts |
| held, unknown | Clear mark | not held | `PATCH holding null`; row deleted |
| held, unknown | add a buy | held | the mark is replaced; row gets the position |
| not held | add a buy | held | row created from the position; currency set |
| held | add a buy or a smaller sell | held | row updated from the position |
| held | sell exactly the total | sold out | row deleted; page says Sold out; count and min/max kept |
| sold out | add a buy | held | new average starts; min/max cover every buy ever |
| held or sold out | delete the last entry | not held | row deleted; the currency lock is released |
| held (has entries) | Mark held / `PATCH holding {}` | held | refused: `409 has_transactions` |
| held, unknown | `POST /stocks` re-sent as `firstBuy` | n/a | create only |
| held | delete the stock | gone | log and holdings row cascade |

### Decision table: the position arithmetic (the oracle for `TC-A-1605`, `TC-C-1604`, `TC-E-1604`)

Prices are 4 dp, `average` is rounded half up to 4 dp, `basis` to 2 dp, only at output.

| # | Log in chronological order | Shares | Average | Cost basis | Lowest / highest buy | Notes |
|---|---|---|---|---|---|---|
| P1 | buy 10 @ 100 | 10 | 100 | 1000.00 | 100 / 100 | simplest |
| P2 | P1, buy 5 @ 110 fee 5 | 15 | 103.6667 | 1555.00 | 100 / 110 | fee goes into the basis: 1000 + 555 |
| P3 | P2, sell 5 @ 120 fee 1.5 | 10 | 103.6667 | 1036.67 | 100 / 110 | a sell keeps the average; exact basis 1036.6666...; the sell fee is ignored |
| P4 | P3, sell 10 @ 90 | 0 | null | null | 100 / 110 | sold out: `soldOut` true, count 4 |
| P5 | P4, buy 4 @ 90 | 4 | 90 | 360.00 | 90 / 110 | a new average starts; history kept |
| P6 | buy 10 @ 0 | 10 | 0 | 0.00 | 0 / 0 | zero price is allowed |
| P7 | P6, buy 10 @ 100 | 20 | 50 | 1000.00 | 0 / 100 | |
| P8 | buy 1 @ 0 fee 5 | 1 | 5 | 5.00 | 0 / 0 | fee only |
| P9 | buy 1 @ 100, buy 2 @ 100.01 | 3 | 100.0067 | 300.02 | 100 / 100.01 | non-terminating 100.006666... |
| P10 | buy 3 @ 10 fee 0.01, sell 1 | 2 | 10.0033 | 20.01 | 10 / 10 | exact basis 20.006666..., shown 20.01 |
| P11 | buy 1 @ 0.0001, buy 1 @ 0 | 2 | 0.0001 | 0.00 | 0 / 0.0001 | average 0.00005 rounds half up to 0.0001 |
| P12 | buy 7351.2468 @ 9182.7364 USD (opening) | 7351.2468 | 9182.7364 | 67504561.58 (exact 67504561.57574352) | 9182.7364 / 9182.7364 | the Holdings v1.0 HC-F value; average equals the old one exactly |
| P13 | buy 99999999999999.9999 @ 99999999999999.9999 | the same | the same | 9999999999999999980000000000.00 | the same | the BigInt ceiling of the field; exact product 9999999999999999980000000000.00000001 |
| P14 | sell first (no buy) | n/a | n/a | n/a | n/a | refused, date of the sell |
| P15 | buy 10 on day D untimed, sell 10 on D at 09:00 | 0 | null | null | | untimed before timed: allowed |
| P16 | buy 10 on D at 10:00, sell 10 on D at 09:00 | n/a | | | | refused: negative on D |
| P17 | two untimed buys on D, then a sell on D | by `seq` | | | | the sell is last by `seq`, so it passes |
| P18 | a sell created first on D (untimed) then a buy created later on D (untimed) | n/a | | | | refused: `seq` makes the sell first |

### Decision table: the negative-position rule

| Operation | Log before | Change | Outcome | Date named |
|---|---|---|---|---|
| add sell | buy 10 on 06-01 | sell 11 on 06-02 | 409 | 06-02 |
| add sell | buy 10 on 06-01 | sell 10 on 06-02 | 201, sold out | |
| add sell | buy 10 on 06-01 | sell 5 on 05-01 | 409 | 05-01 |
| add buy | buy 10 06-01, sell 10 06-05 | buy 3 on 06-03 | 201 | |
| edit buy date | buy 10 06-01, sell 5 06-05 | buy moved to 06-10 | 409 | 06-05 |
| edit buy shares | buy 10 06-01, sell 5 06-05 | buy shares 4 | 409 | 06-05 |
| edit buy shares | same | buy shares 5 | 200 | |
| edit buy type | buy 10 06-01, sell 5 06-05 | buy becomes sell | 409 | 06-01 |
| edit sell shares | buy 10, sell 5 | sell shares 11 | 409 | sell's date |
| edit sell date | buy 10 on 06-05, sell 5 on 06-07 | sell moved to 06-01 | 409 | 06-01 |
| edit sell type | buy 10, sell 5 | sell becomes buy | 200 | |
| delete buy | buy 10 06-01, sell 5 06-05 | delete the buy | 409 | 06-05 |
| delete buy | buys 6 + 6, sell 5 | delete one buy | 200 | |
| delete sell | any | delete | 200 | |
| restore | log changed so the entry no longer fits | restore | 409 | the date that goes negative |

## Step 2: Field specification

| Field | Type | Rule | Valid | Invalid |
|---|---|---|---|---|
| `type` | text | `buy` or `sell` | `buy`, `sell` | `Buy`, `""`, missing, `1`, `null` |
| `date` | `YYYY-MM-DD` | a real date, not after the investor's today (server: UTC date of now + 14 h) | today, `2000-01-01`, `2024-02-29` | `2026-02-30`, `2025-02-29`, tomorrow, `26-01-01`, `""`, a number |
| `time` | `HH:mm` or null | `^([01]\d\|2[0-3]):[0-5]\d$` | `00:00`, `23:59`, null, omitted | `24:00`, `12:60`, `9:30`, `12:30:15`, `""` |
| `shares` | decimal string | above 0, 14 integer digits, up to 4 dp, string only | `0.0001`, `1`, `99999999999999.9999` | `0`, `0.0000`, `-1`, `1.00001`, `100000000000000`, `1e2`, `10` (number), `""`, `" 5 "` |
| `price` | decimal string | 0 or more, same shape | `0`, `0.0001`, `99999999999999.9999` | `-0.01`, `1.00001`, `abc`, `5` (number) |
| `fee` | decimal string or null | 0 or more, same shape | `0`, `1.5`, null, omitted | `-1`, `1.00001` |
| `currency` | `USD` or `THB` | defaults to the log's, or the stock's trading currency | `USD`, `THB` | `usd`, `EUR`, `""`; a value that differs from the log's |
| `note` | text or null | trimmed, CRLF normalised, 1 to 500 code points, empty means none | 500 code points, 500 emoji, `"  "` (becomes none) | 501 code points, NUL |
| unknown key | | strict object, the key is the path | | `userId`, `stockId`, `openingBalance`, `seq` on POST and PATCH |
| `firstBuy` | object | a buy only; not with `holding` | a buy | a sell, with `holding`, with `userId` |
| `holding` | `{}` or null | only with an empty log | `{}`, `null` | `{ shares: "1" }`, any amount key |
| path `stockId`, `id` | uuid | the caller's own | own | random uuid (404), `abc` (400), another user's (404) |

Boundaries worth a case of their own: 0, 1, 999, 1,000 and 1,001 entries; the 1,000th entry added by
`restore`; a log of one entry deleted; shares at `0.0001`; shares and price at the 14-digit limit
(`P13`); 500 and 501 code-point notes with Thai text and emoji; a Thai or long stock name in an
accessible name; 360 px width.

### Datasets

| Id | Content | Used by |
|---|---|---|
| SS-A | US `AAPL` (USD) with P3's log (3 entries, 2026-01-10 buy, 2026-06-15 buy with fee, 2026-11-02 sell with note), US `MSFT` not held, TH `PTTEP` (THB) held-unknown, a list holding all three | most cases |
| SS-B | `SOLD` sold out (P4) and `AGAIN` rebought (P5) | state cases |
| SS-C | `OLD1..OLD3`: the pre-upgrade holdings (7351.2468 x 9182.7364 USD, `120.5 x 412.33` USD, `{}`), seeded through the previous migration, then upgraded | migration cases |
| SS-D | one stock with 1,000 entries; and 200 stocks of 100 entries | limit and timing |
| SS-E | HC-A (the Holdings v1.0 dataset) migrated, concentration figures recorded before | `TC-A-1631`, `TC-E-1623` |
| SS-F | users U and V, each with a stock and a log | isolation |
| SS-G | sentinels: ticker `QZXSEN`, shares `7351.2468`, price `9182.7364`, fee `3.1415`, note `SENTINEL-NOTE-ß`, probe value `7777.7777` | privacy |

## Step 3 and 4: Cases

Notation: **Level**, **Pre** (preconditions), **Input**, **Expected**, **Mock** (what is faked).
`P1`..`P18` refer to the decision table above.

### API and database (`TC-A`)

| Id | Level | Scenario | Pre | Input | Expected | Mock |
|---|---|---|---|---|---|---|
| TC-A-1600 | API | every transaction route needs an identity | app in `supabase` mode, local key set | no `Authorization`, a wrong-signature token, an expired token, a wrong audience, an anonymous-role token, on `GET`, `POST`, `PATCH`, `DELETE` and `POST …/restore` | each is `401 unauthenticated` with `WWW-Authenticate: Bearer` and `application/problem+json`; the table is unchanged after the writes; a valid token gets 200/201 | signed test tokens |
| TC-A-1601 | API | field validation table on POST | SS-A | one request per row of the field table (type, date, time, shares, price, fee, currency, note, unknown keys, numbers instead of strings) | valid rows 201; each invalid row 400 `validation_failed` with the field as `errors[].path`; the log is unchanged after every 400 | none |
| TC-A-1602 | API | the date bound follows the clock | `deps.now` fixed at 2026-12-07T20:00Z (Bangkok already 12-08) | POST dated 12-08, 12-09 | 12-08 is 201 (UTC + 14 h), 12-09 is 400 on `date` | `deps.now` |
| TC-A-1603 | API | the owner comes from the token | users U and V | U posts with `userId`, `stockId`, `seq` and `openingBalance` in the body; U posts to V's stock id | unknown keys are 400 with the key as path; V's stock is 404; V has no rows | none |
| TC-A-1604 | API | two-user proof on every route | users U and V (SS-F) | V calls `GET`, `POST`, `PATCH`, `DELETE`, `restore` on U's stock and U's entry id | all `404 not_found`; U's log and holdings row are unchanged byte for byte; V's own stock with the same ticker is untouched | none |
| TC-A-1605 | API | position oracle, every row of P1..P13 | a fresh stock per row | post each row's entries in order | `position` equals the table (shares, average, basis, lowest, highest, count, first and last date, currency, `soldOut`); the answer of `GET` equals the answer of the last write; the holdings row (`GET /stocks/{id}`) equals `holdingOfPosition` | none |
| TC-A-1606 | API | chronological order and ties (P15..P18) | a stock | the entries of P15, P16, P17 and P18 posted in that creation order | P15 and P17 succeed; P16 and P18 are 409 `negative_position` naming the date; `GET` lists newest first, with `seq` as the last tie-break | none |
| TC-A-1607 | API | negative position on add, edit, delete and restore | the decision table of the rule | every row of the table | the outcome and the named date of each row; on every 409 the log, the position and the holdings row are unchanged and `updated_at` did not move | none |
| TC-A-1608 | API | decimals are exact strings end to end | `7351.2468 x 9182.7364`, `0.0001`, `99999999999999.9999` (P12, P13) | post, read back through `GET /transactions`, `GET /stocks`, `GET /stocks/{id}`, the backup | every figure is the same string; no float, no exponent, no trailing-zero change except `averageCost` at 4 dp and `costBasis` at 2 dp | none |
| TC-A-1609 | API | currency defaults and the lock | a US stock (USD) and a TH stock (THB) | first buy without `currency`; second buy `THB` on the US stock; second buy with `USD` | defaults USD and THB; the mismatch is `409 currency_mismatch` with `extensions.currency = "USD"`; an explicit equal currency is 201 | none |
| TC-A-1610 | API | the currency can change only for a single entry | a stock with one USD entry; then with two | `PATCH currency: THB` on the lone entry; on one of two | 200 for the lone entry (the holdings row follows, `costCurrency THB`); 409 `currency_mismatch` for one of two | none |
| TC-A-1611 | API | a log's currency is released when it empties | a stock with one USD entry | delete it, then add a THB buy | 200 on delete, 201 on the THB buy; holdings row is THB | none |
| TC-A-1612 | API | the cache invariant over random sequences | 5 seeds, 40 random add, edit, delete and restore steps each, valid and invalid mixed | after every step compare the holdings row with `holdingOfPosition(positionOf(log))` read from the table | always equal; for an empty log the row is absent; a refused step changes neither | seeded random |
| TC-A-1613 | API | concurrent sells: exactly one passes | a stock with 10 shares | 5 parallel `POST` sells of 6 | exactly one 201 and four 409 `negative_position`; position 4 shares; no 500, no deadlock | none |
| TC-A-1614 | API | concurrent mixed writes leave a consistent log | a stock with a buy of 100 | 20 parallel adds, edits and deletes of different entries | every answer 2xx or 409; the final position equals `positionOf` of the stored log; the cache invariant holds | none |
| TC-A-1615 | API | concurrent writes to two stocks do not block each other | two stocks, one write held in a transaction by a test hook | a write to the other stock | answers within 500 ms while the first is still open (row lock per stock, ADR-005) | repository hook |
| TC-A-1616 | API | the limit of 1,000 entries | SS-D, a stock with 999, then 1,000 entries | add the 1,000th; add the 1,001st; delete one then add; `restore` at 1,000 | 201; 409 `transaction_limit` with `extensions.limit = 1000`; 201; 409 | none |
| TC-A-1617 | API | PATCH writes only a real change | an entry with a known `updated_at` | `PATCH {}`, `PATCH` with the same values, `PATCH` with a new note, `PATCH { note: null }` | the first two answer 200 and leave `updated_at` and `seq`; the others move `updated_at`; `null` clears time, fee and note; no `seq` change ever | `deps.now` |
| TC-A-1618 | API | PATCH merges and re-parses | an entry buy 10 @ 100 | `{ shares: "0" }`, `{ date: tomorrow }`, `{ type: "sell" }` with no shares before | 400 on `shares`; 400 on `date`; 409 `negative_position` with the date | none |
| TC-A-1619 | API | delete answers the whole snapshot, restore puts it back in place | SS-A | delete the 2026-06-15 buy of a log that allows it, then `restore { entry }` | snapshot has `id`, `seq`, `createdAt`, `updatedAt`, `openingBalance`; after restore the list and the position equal the state before the delete, `seq` unchanged | none |
| TC-A-1620 | API | restore validation and conflicts | SS-A | `restore` of a live entry; with a bad field; with `entry.userId`; after the log changed so the entry no longer fits; with a different currency; for a deleted stock | 409 `transaction_exists`; 400 with the path prefixed `entry.`; 400; 409 `negative_position`; 409 `currency_mismatch`; 404 | none |
| TC-A-1621 | API | `POST /stocks` with `firstBuy` | markets US and TH | `firstBuy` with and without `currency`; with a sell; with `holding`; with a bad price; with a 1,001st-style repeat | 201 with `holding` filled; the stock, the lists, the chains, the entry and the holdings row are in one transaction; the sell and the pair are 400 on `firstBuy`; a bad price leaves no stock, no list link, no chain | none |
| TC-A-1622 | API | `POST /stocks` with `holding` after the change | | `holding: {}`, `holding: null`, absent, `holding: { shares: "1" }`, `holding: { averageCost: "1" }` | the first three 201 (held-unknown row only for `{}`); the amounts are 400 on `holding` | none |
| TC-A-1623 | API | PATCH `holding` only on an empty log | one stock with a log, one without, one held-unknown | `{}` and `null` on each; `{ shares: "1" }` on each; `PATCH` of other fields alone on the stock with a log | with a log: 409 `has_transactions`; without: 200 and the row set or removed; any amount key 400; other fields 200 and the log untouched | none |
| TC-A-1624 | API | atomicity of every write | `AppDeps.transactionsRepo` throwing at each step (insert, update, holdings upsert, holdings delete) | POST, PATCH, DELETE, restore, `POST /stocks` with `firstBuy` | 500 problem body with the request id and no SQL or stack; the log, the holdings row and the stock list equal their snapshot | repository fault seam |
| TC-A-1625 | API + DB | deleting a stock removes its log; a re-added stock starts empty | SS-A | `DELETE /stocks/{AAPL}`, then `POST /stocks` the same ticker | no row remains in `share_transactions` or `holdings` for the old id; the new stock has `holding null` and an empty log | none |
| TC-A-1626 | API | holdings and lists stay independent | SS-A | add and remove AAPL from lists, delete a list | log and position unchanged | none |
| TC-A-1627 | API | the answers of `GET /stocks` keep their shape (NFR-008) | SS-A + a stock with no holding | `GET /stocks`, `GET /stocks/{id}` | `holding` is `null` or exactly `{ shares, averageCost, costCurrency }` (same keys, strings); no extra key inside `holding`; stocks sorted as before | none |
| TC-A-1628 | API | the stock list needs no read of the log | SS-A | `GET /stocks` with the query log on | no query touches `share_transactions` (the cache is read) | query spy |
| TC-A-1629 | API | imports never touch the log or the cache | SS-A | import a CSV with `shares`, `average_cost`, `cost_currency`, `held` columns, with `skip` and with `update` | `ignoredColumns` lists them; log, position and holdings rows unchanged | none |
| TC-A-1630 | DB | the migration on populated data | SS-C: the database at the previous migration with 6 stocks: held with both amounts (two currencies), held with shares only, held with cost only, held `{}`, not held, and a held stock in two lists and a chain | apply `share_transactions.sql` | one buy per stock with both amounts, `opening_balance true`, no fee, no time, dated the migration day, same shares, price and currency; shares-only, cost-only and `{}` stocks stay held-unknown with no entry; the not-held stock has nothing; every other column of every table equals its snapshot | none |
| TC-A-1631 | DB | concentration figures unchanged (FR-011, FR-012) | SS-E: HC-A migrated, with `usdThbRate` saved | read `groupConcentration` over `GET /stocks` before and after the migration, for count and value, every lens and scope | every figure, flag and left-out list is equal; the holdings rows equal their pre-migration values byte for byte | none |
| TC-A-1632 | DB | the migration is idempotent | SS-C migrated | run the insert part again, then a third time | zero rows added; the first run's rows are the same (`id`, `seq`) | none |
| TC-A-1633 | DB | the migration with a log already present | a stock that has holdings amounts and one entry (a partial earlier run) | run the migration | no second opening entry for that stock; others still convert | none |
| TC-A-1634 | DB | the table's constraints through SQL | the migrated database | insert shares 0, price -0.01, fee -1, a 501-char note, an empty note, type `hold`, currency `EUR`, a stock of another user, a NUL in the note; delete the stock | each bad insert fails with its check or FK (23514, 23503, 22021); the delete cascades the entries | none |
| TC-A-1635 | DB | the Data API refuses the table | local stack | `GET /rest/v1/share_transactions` with the anon key and with a user token; `rpc` | no row and no column exposed, as for the other tables; RLS enabled with no policy; no role privilege for `anon` and `authenticated` | none |
| TC-A-1636 | DB | Drizzle typing matches the database | migrated database | `schema.drift.test.ts` | name, type and nullability equal (`time` for `trade_time`) | none |
| TC-A-1637 | DB | the ordering index serves the read | SS-D | `explain` of the log read for one stock | an index scan on `share_transactions_order`, no sort node | none |
| TC-A-1638 | API | JSON backup is version 6 and re-parses | SS-A + a thesis, a chain, a relation | `GET /exports/backup.json` | `formatVersion` 6; `transactions` carry every field including `openingBalance`, ordered by stock id then chronologically; stocks keep `holding`; `Backup.parse` accepts it; no user id anywhere; unknown key rejected | none |
| TC-A-1639 | API | backup with no log is the previous content | an account with held-unknown and not-held stocks only | the backup | `transactions` is `[]`; everything else equals the version 4 content for the same data | none |
| TC-A-1640 | API | CSV backup keeps 26 columns | SS-A | `GET /exports/backup.csv` | 26 columns in the old order; `shares`, `average_cost`, `cost_currency` come from the cache (`10`, `103.6667`, `USD`); BOM and CRLF as before; a sold-out stock has empty cells | none |
| TC-A-1641 | API | the export reads one snapshot | an entry added by a hook mid-export | the backup | the entry is in neither or both of `stocks.holding` and `transactions` (repeatable read) | repository hook |
| TC-A-1642 | API | a stock can be restored from its backup figures | the backup of SS-A | read each stock's derived position from the backup log with the domain, compare with its `holding` | equal for every stock | none |
| TC-A-1643 | API | OpenAPI describes the contract | app built | `GET /openapi.json` | the five transaction routes with `bearerAuth`, 400/401/404/409; `firstBuy` on `POST /stocks`; `holding` limited to `{}` or `null`; `position` and `transaction` schemas | none |
| TC-A-1644 | API | the problem bodies | each 409 | read `code`, `extensions` and `detail` | codes `negative_position` (date), `currency_mismatch` (currency), `transaction_limit` (limit), `transaction_exists`, `has_transactions`; `detail` names no amount, price or note; `requestId` present | none |
| TC-A-1645 | API | no third party is contacted | outbound HTTP blocked | every route above with SS-A | no outbound call; no fetch to a provider | network block |
| TC-A-1646 | API | no transaction value reaches a log line | log capture at `trace`, SS-G sentinels | accepted POST, PATCH, DELETE, restore and `POST /stocks` with `firstBuy`; rejected 400 and 409 requests | no sentinel (shares, price, fee, note, ticker) in any line; the request id is; no request body is logged | log sink |
| TC-A-1647 | API | a logged database error carries no row values | log capture, a constraint probe that fails an insert with `7777.7777` | POST | the log has no probe value; `detail` and `where` are dropped by the serializer | log sink, fault seam |
| TC-A-1648 | Integration | redaction covers the wire names | `lib/logger.ts` | log objects with `price`, `fee`, `firstBuy`, `transaction`, `shares`, `note` at depth | each is `[Redacted]`; `SECRET_KEYS` contains the new names | none |
| TC-A-1649 | API | auth with a signed Supabase token on the new routes | `supabaseIdentityResolver` | a valid, an expired and a wrong-audience token on `POST` | 201, 401, 401 | signed test tokens |
| TC-A-1650 | API (timing) | NFR-001: writes within 500 ms at 1,000 entries | SS-D, quiet pass, warm connection | 100 adds, edits, deletes (alternating) on a 1,000-entry log (deletes of sells only, so each passes) | p95 under 500 ms, logged | none |
| TC-A-1651 | API (timing) | NFR-002: `GET /stocks` with 200 x 100 entries | SS-D | 50 reads | p95 under 500 ms, logged | none |
| TC-A-1652 | API (timing) | the 1,000-entry `GET /transactions` | SS-D | 50 reads | p95 under 500 ms, logged (not a requirement; a regression guard) | none |
| TC-A-1653 | API | a failed `restore` at the limit does not eat the snapshot | a log at 1,000 | delete, add one, then `restore` | 409 `transaction_limit`; the client still holds the snapshot; the log has 1,000 | none |
| TC-A-1654 | API | the opening balance entry behaves like any other | SS-C migrated | edit its date and shares, delete it and restore it | all allowed; `openingBalance` stays true after edit and restore; the backup carries it | none |
| TC-A-1655 | API | `time` handling | a stock | post `00:00`, `23:59`, null, `24:00` and `09:30:15`; read | `HH:mm` back; the stored `time(0)` never shows seconds; invalid ones are 400 on `time` | none |
| TC-A-1656 | API | notes keep their text | a stock | a note with `<script>`, CRLF, leading spaces, emoji, Thai, 500 code points, and `"   "` | stored trimmed with LF; the HTML text is unchanged; blank becomes `null`; 501 is 400 | none |

### Web component (`TC-C`)

Fixtures: `features/transactions/test-helpers.tsx` (`stock`, `route`, `entry`, `answer`, `api`,
`position`, `section`, `open`, `TWO_BUYS`). In jsdom both Position card copies render, so queries use
`getAllBy…` and `[0]`. Radio keyboard tests wait for focus and confirm with Space.

| Id | Level | Scenario | Pre | Input | Expected | Mock |
|---|---|---|---|---|---|---|
| TC-C-1600 | component | Position card figures from P1..P13 | `/stocks/:id` with the log of each row | read the card | shares, average (symbol, 4 dp), cost basis (symbol, 2 dp), lowest and highest buy, count, in the money pattern of `number-format`; THB uses `฿`; no float artefacts (`0.1 + 0.2` case: buy 1 @ 0.1, buy 1 @ 0.2 shows `0.15`) | `StubApi` |
| TC-C-1601 | component | the four states of the card | not held, held-unknown, held, sold out | render each | not held: empty text and Add buy; held-unknown: the mark text, Clear mark and Add buy; held: figures and the line "Fees are included in the average."; sold out: an alert "Sold out" with lowest and highest still shown and `count` kept | `StubApi` |
| TC-C-1602 | component | the card streams in and fails alone | loader promise pending, then rejected | render, reject the read | five skeletons with `aria-busy`; then an alert with Retry that re-reads; the rest of the stock page, the Thesis and the Relations sections stay; `RouteError` never shows | `StubApi` |
| TC-C-1603 | component | no skeleton flash on a re-read | list shown, then an action re-reads | submit an add | the previous list stays until the new one resolves; no skeleton | `StubApi` |
| TC-C-1604 | component | list rows: order, labels, values | P3's log and `TWO_BUYS` | read the rows | newest first (reverse of FR-003); type badge text Buy or Sell with an icon `aria-hidden`; date as `formatDay`, time as stored; value = shares x price exact; fee; note as text; `Opening balance` badge only on that entry; a caption "Trades for AAPL, newest first" | `StubApi` |
| TC-C-1605 | component | table from `sm`, stacked rows below | `matchMedia` for 640 and 639 | render both widths | a `table` with `scope="col"` headers at 640; a `ul` with one `li` per entry and an `aria-label` that sums the row below it; the same row menu in both | `matchMedia` stub |
| TC-C-1606 | component | buy and sell are told apart by text | any log | read the badges without colour (strip classes) | the words Buy and Sell, plus distinct icons; no destructive tint on Sell | `StubApi` |
| TC-C-1607 | component | the empty list and the limit | no entries; a log of 1,000 | render | empty: "No trades yet" with Add buy; at 1,000: Add trade is `aria-disabled` and a note names the limit (1,000), the click does nothing | `StubApi` |
| TC-C-1608 | component | note rendering is text only | note `<img src=x onerror=alert(1)>`, 500 emoji, 500 Thai code points, a long word | render | shown literally; wraps (`wrap-anywhere`), no horizontal scroll; no element created | `StubApi` |
| TC-C-1609 | component | dialog opens on add and edit, with focus rules | stock page | open Add trade; open Edit from a row menu; Esc; Cancel | add: Type radios focused, today as the date; edit: prefilled, Shares focused; focus returns to the opener (found again by `data-transaction-menu` after a re-read, or the Add button) | `StubApi` |
| TC-C-1610 | component | field validation in the dialog, table-driven | dialog open | each row of the field table (client side) | the domain message under the field, `aria-invalid` and `aria-describedby`; focus goes to the first invalid field on submit; nothing is sent while invalid | `StubApi` |
| TC-C-1611 | component | live preview "After this trade" | log P2 | type a sell of 5; of 20; clear shares; a buy of 3 @ 90 | "After this sell: 10 shares" and the average; an oversell shows no preview and the message with the date; invalid input hides the preview (`role="status"`); the preview equals the server's answer for the same input | `StubApi` |
| TC-C-1612 | component | oversell caught before sending | log buy 10 on 06-01 | sell 11 on 06-02; sell 10 on 05-01 | message with the date on Shares; no request; the preview matches the decision table | `StubApi` |
| TC-C-1613 | component | edit checks against the log without the entry | log buy 10, sell 5 | edit the buy to 4 shares; date after the sell; type to sell; the sell to 11 | each refused client side with the date; 5 shares is accepted | `StubApi` |
| TC-C-1614 | component | the currency control | an empty log of a US stock; a TH stock; a log with entries | open the dialog | empty log: radios, default the market's currency, changeable; with entries: read-only text with the reason; a lone entry on edit is changeable | `StubApi` |
| TC-C-1615 | component | submit sends the right body | dialog | add with time and fee; add without time, fee and note; edit one field | `payload` has only the typed fields (`time`, `fee`, `note` absent when empty); the edit sends only the changed field and `null` for a cleared one; with no change it sends nothing and toasts "No changes to save" | `StubApi` |
| TC-C-1616 | component | busy state and double submit | `POST` held | press Save twice, press Enter twice | one request; Save is `aria-disabled` with "Saving…"; the spinner has `motion-reduce:animate-none`; the dialog stays open | `StubApi` |
| TC-C-1617 | component | server problems land on the right field | answers 409 `negative_position` (date), 409 `currency_mismatch`, 409 `transaction_limit`, 400 with paths, 404, 500, network | submit each | negative: on Shares with the date; currency: on Currency; limit: form alert; 400: on each field; 404: "stock no longer exists"; 500 and network: form alert, values kept, dialog open; wording in the active language; a 401 raises nothing | `StubApi` |
| TC-C-1618 | component | success path: toast, focus and re-read | add, edit | save | dialog closes; a toast names the type; the list re-reads; focus lands on the saved row's menu once it is on screen; the Position card shows the new figures | `StubApi`, `vi.mock('sonner')` |
| TC-C-1619 | component | delete confirm and Undo | a deletable entry | Delete…, confirm; wait; press Undo | the confirm names the entry and, for an opening balance, adds "Created from your earlier holding"; Delete uses the solid destructive classes; the toast has Undo for 5000 ms; Undo submits `restore-transaction` with the returned snapshot; the row is back in place; focus returns to its menu | `StubApi`, fake timers |
| TC-C-1620 | component | the Undo window and its failure | delete answered | advance to 5000 ms, then 5001 ms; a restore answered 409 | the action is present until 5000 ms and gone after; a failed restore raises `toast.error` with the reason | fake timers |
| TC-C-1621 | component | delete refused | answer 409 `negative_position` 06-05 | confirm | the dialog stays with an alert naming 06-05; the entry stays; Delete is `aria-disabled` until the dialog is reopened | `StubApi` |
| TC-C-1622 | component | focus after a delete | middle, last and only entry | delete each | focus goes to the neighbour's menu, to the previous one, then to the Transactions heading | `StubApi` |
| TC-C-1623 | component | mark held-unknown and clear | stock with an empty log; with a log | press Mark held, Clear mark; on a stock with entries the buttons are absent | one `PATCH holding {}` or `null`; busy state `aria-disabled` with a spinner; a 409 `has_transactions` shows "has trades" text; a 404 shows the stock-gone text | `StubApi` |
| TC-C-1624 | component | Add stock: the First buy card | `/stocks/new` | tick "I already hold this stock"; choose "I know the trade"; choose "Amount not recorded"; untick | the buy fields appear (date default today and `max` today, time, shares, price, fee, currency default of the market, note); the radio change keeps focus; unticking clears their errors; focus stays on the checkbox | `StubApi` |
| TC-C-1625 | component | the three submit shapes | the form | create with a first buy; as held-unknown; unticked | body has `firstBuy` and no `holding`; `holding: {}` and no `firstBuy`; neither key | `StubApi` |
| TC-C-1626 | component | first buy validation and server errors | the form | each row of the field table; server `firstBuy.price` and `firstBuy.date` | messages under the buy fields; focus on the first invalid one; `firstBuy.*` maps to the matching field | `StubApi` |
| TC-C-1627 | component | currency follows the market until chosen | `/stocks/new` | US then TH; pick USD by hand; switch market; arrow keys on the radios | default follows US/TH until the investor picks one; then stays; the amount hint uses the symbol of the choice | `StubApi` |
| TC-C-1628 | component | Edit stock: no holding fields | `/stocks/:id/edit` | open; save an unrelated change | a note "Shares are now tracked as trades." with a link to `/stocks/:id#position`; the PATCH has no `holding` key; "No changes" when nothing changed | `StubApi` |
| TC-C-1629 | component | the `#position` link lands on the heading | real layout is not available in jsdom, so the heading ref and the effect | follow the link with the heading visible | the Position heading takes focus (`headingRef`); with the card hidden by CSS it does not throw | `StubApi`, layout stub |
| TC-C-1630 | component | Held column and sorting read the cache | table with held, held-unknown, sold-out and not-held stocks | read the column; sort | sold-out and not-held show no shares; order: held first, shares descending (exact BigInt), then ticker; `99999999999999.9999` beats `99999999999999.9998` | `StubApi` |
| TC-C-1631 | component | concentration is unchanged | HC-A as migrated stocks | regroup every lens, count and value | figures equal the Holdings v1.0 expectations; held-unknown stays in the left-out list; a sold-out stock is not held | `StubApi` |
| TC-C-1632 | component | Held marker on the list page and the stock page | list and stock page | read | marker follows `holding`; a sold-out stock shows no held marker but the page says Sold out | `StubApi` |
| TC-C-1633 | component | Thai: every new string | `renderInThai` of the card (4 states), the list, both dialogs, the delete confirm, the First buy card, the toasts, the problems | read names and text | ซื้อ, ขาย, ยอดยกมา, Thai problems; dates in Thai months with CE years; numbers Arabic and `en-US`; `englishLeaks` is empty | `renderInThai` |
| TC-C-1634 | component | a language switch re-words open dialogs | dialog open with an error | switch to Thai | the error, labels and preview change in place; the typed values stay; the request body is identical in both languages | `withLanguage` |
| TC-C-1635 | component | literal scan and catalogues | repository | `literal-scan`, `bundles.test`, `typed-keys` | no new allowlist entry; `shares` en and th have the same keys; plural keys follow `_one/_other` (th `_other`); catalogues within the size cap | none |
| TC-C-1636 | component | every spinner has `motion-reduce:animate-none` | the new components | the existing spinner scan | passes; no other animation without a reduced-motion variant | none |
| TC-C-1637 | component | static scans | `features/transactions/`, `packages/domain/src/share-transactions.ts`, `rational.ts` | scan sources | no `dangerouslySetInnerHTML`, `innerHTML` or markdown library; no `parseFloat`, `Number(` on money, `toFixed`, `Math.round` on shares or prices; no `@xyflow` import | none |
| TC-C-1638 | component | the privacy of the browser | the dialog and the page with SS-G sentinels | use every control; read `location`, `localStorage`, `sessionStorage`, `document.title` | no sentinel anywhere but the DOM of the page and the request body; the address stays `/stocks/:id` | `StubApi` |
| TC-C-1639 | component | `payload` fields and intents | the stock detail action | `add-transaction`, `edit-transaction`, `delete-transaction`, `restore-transaction`, `set-held-unknown`, and an unknown intent | each routes to its API call with the stock id encoded; an unknown intent is 400 `Response`; JSON is parsed once | `StubApi` |
| TC-C-1640 | component | the old holding UI is gone | repository and the stock page | scan routes, intents and catalogues | no `set-holding`, `clear-holding`, `HoldingCard`, `HoldingDialog`, `holdingCard.*`, `holdingDialog.*` keys; the stock page has no "Stop holding" or "Mark as held" button | none |
| TC-C-1641 | component | the model computes what the server does | `transaction-form-model` | the domain `positionOf` over the rows P1..P13 and the preview helper | the same strings as the decision table; the preview uses no float | none |
| TC-C-1642 | component | state survives a re-read and a reload | the page after save | submit, revalidate, history back and forward | no duplicate row; the list matches the server; a second tab's change is shown after Retry or re-read | `StubApi` |
| TC-C-1643 | component | add during a pending delete (F-6 style hazard) | the delete submission pending | open Add and save while the delete is in flight | both answers are honoured; the final list matches the server; no navigation cancelled the re-read | `StubApi` |
| TC-C-1644 | component | 1,000-row render stays usable | a log of 1,000 | render, open a menu, scroll | renders in a single pass with no long task above 200 ms in jsdom (logged); the row menu opens | `StubApi` |
| TC-C-1645 | component | timing of a regroup (NFR-002 browser half) | HC-E (200 stocks, multi-value lenses) | a concentration regroup | under 200 ms and no request, logged (in `TIMING_FILES`) | `StubApi` |

### End to end (`TC-E`)

Specs: `ss-trades`, `ss-position`, `ss-forms`, `ss-migration`, `ss-privacy`, `ss-a11y`,
`ss-responsive`, `ss-keyboard` with `e2e/lib/ss.ts` (`seedSsA`, `seedSsB`, `seedBigLog`, dialog and
card locators; `apiAs` gains `transactions`, `addTransaction`, `patchTransaction`,
`deleteTransaction`, `restoreTransaction`). Each test signs in a fresh user. The export specs run
with `timezoneId: 'Asia/Bangkok'`. After a click, wait for the real signal (the row, the toast, the
dialog leaving), never just the click.

| Id | Level | Scenario | Pre | Input | Expected | Mock |
|---|---|---|---|---|---|---|
| TC-E-1600 | E2E | add a buy from the stock page | SS-A `MSFT` not held | Add trade, Buy, date, shares 10, price 100, Save | the Position card shows 10, `$100.0000`, `$1,000.00`; a toast says buy added; focus on the new row's menu; reload shows the same; `apiAs.getStock` has `holding` 10 x 100 USD | none |
| TC-E-1601 | E2E | the walk of P1..P5 through the UI | a fresh stock | add the entries of P2, P3, P4, P5 in turn | after each save the card equals the decision table; after P4 it says Sold out and the stock leaves `/stocks?held=yes`; after P5 it is held again with `$90.0000` | none |
| TC-E-1602 | E2E | live preview agrees with the saved result | SS-A `AAPL` | type a sell of 4 and read the preview; Save | the preview text equals the card after the save | none |
| TC-E-1603 | E2E | refused oversell, client and server | SS-A `AAPL` (10 shares) | sell 11 in the dialog (client message); then the same through `apiAs` while the dialog is open (server 409 after another tab sold) | the Shares field shows the message with the date in both cases; the dialog stays open; the log is unchanged | `page.route` for the server variant |
| TC-E-1604 | E2E | edit rules (date move, shares change, type change) | log buy 10 06-01, sell 5 06-05 | edit the buy date to 06-10; shares to 4; type to sell; shares to 5 | the first three are refused with 06-05, 06-05 and 06-01; the fourth saves; `apiAs` log matches | none |
| TC-E-1605 | E2E | delete, refusal, Undo and the window | log buy 6, buy 6, sell 5 | delete a buy; Undo; delete the sell; wait 6 s | Undo returns the row in its old place and the figures return; after 6 s the Undo is gone and the delete stays; a delete that would go negative is refused | none |
| TC-E-1606 | E2E | currency lock | SS-A `AAPL` | open Add trade; open Edit on one of three entries; delete down to one entry and edit its currency | currency is read-only with the reason; after deleting to one entry it is changeable; after deleting all, a THB buy is accepted | none |
| TC-E-1607 | E2E | held-unknown mark and its replacement | SS-A `PTTEP` held-unknown | Clear mark; Mark held; add a buy | the mark is replaced by figures; Mark held is gone while entries exist; `apiAs` shows no null-amount row | none |
| TC-E-1608 | E2E | the 1,000-entry limit | `seedBigLog` with 999 entries | add the 1,000th; try the 1,001st | the 1,000th saves; Add trade becomes `aria-disabled` with the limit note; a direct POST answers 409 | none |
| TC-E-1609 | E2E | add stock with a first buy | fresh user | `/stocks/new`, tick the box, enter a buy, Save | lands on the stock page; the Position card equals the entry; the Held column shows the shares; one entry exists in `apiAs` | none |
| TC-E-1610 | E2E | add stock held-unknown, and unticked | fresh user | create one stock as "Amount not recorded", another unticked | held-unknown card; the other has no holding and no entry | none |
| TC-E-1611 | E2E | first buy errors and the server's field error | fresh user | a future date; an empty shares; then a server error through a stubbed `400 firstBuy.price` | messages on the fields, focus on the first; the server error lands on Price; no stock is created in any failure | `page.route` |
| TC-E-1612 | E2E | edit stock has no holding; the link works | SS-A | open `/stocks/:id/edit`; follow the link | the note replaces the card; the link opens the stock page and focuses the Position heading; saving a name leaves the log untouched | none |
| TC-E-1613 | E2E | deleting a stock removes its log; re-adding starts empty | SS-A | delete `AAPL`, add `AAPL` again | the new stock is not held; `apiAs` shows no entry for it; the concentration scope held no longer counts the old one | none |
| TC-E-1620 | E2E | the migration: an opening balance appears | `psql` inserts holdings rows (amounts, `{}`, shares only) for three stocks of a fresh user and no log, then runs the migration's insert statement | open the stocks | the amount stock shows one entry labelled Opening balance dated today with the same shares, price, currency and no fee; the other two are held-unknown; no entry for a not-held stock | `psql` helper |
| TC-E-1621 | E2E | the migration is idempotent in the browser | after TC-E-1620's setup | run the insert statement twice more, reload | still one opening entry per stock | `psql` helper |
| TC-E-1622 | E2E | an opening balance can be edited, deleted and restored | the same user | edit its date to a past day and its note; delete and Undo | allowed; the label stays; the delete dialog mentions "Created from your earlier holding" | `psql` helper |
| TC-E-1623 | E2E | concentration figures equal the pre-upgrade numbers | HC-A as holdings rows (`psql`), figures read from `/concentration` before the insert statement | run the insert; read `/concentration` for every lens, scope held, count and value with a rate | every group, share, flag and left-out list equals the earlier reading | `psql` helper |
| TC-E-1630 | E2E | the Held column, sort and reload | SS-A + SS-B | open `/stocks` and `/lists/:id`; sort Held both ways; reload | held first, then shares descending, then ticker; sold-out and not-held at the end; the address keeps `sort` and `dir` | none |
| TC-E-1631 | E2E | held marker and filter agree with the log | SS-A + SS-B | `/stocks?held=yes`, then sell out `AAPL` in the page and go back | the stock leaves the held view after the sale; counts in the Filters sheet follow | none |
| TC-E-1632 | E2E | concentration reacts to a trade | HC-A-like data | add a buy on the stock page; open `/concentration` | value and count groups include the new shares x average; the Over N% flags follow; no stale figure after Back | none |
| TC-E-1633 | E2E | JSON and CSV backups | SS-A + SS-B | download both | JSON `formatVersion` 6 with all entries and `openingBalance`; the CSV has 26 columns with the derived shares, average cost and currency; a sold-out stock has empty cells | download capture |
| TC-E-1634 | E2E | import leaves the log alone | SS-A | import a CSV with the five held-related columns using `update` | the preview names them in `ignoredColumns`; entries and position unchanged | file upload |
| TC-E-1640 | E2E | two users | users U and V (SS-F) | U adds entries; V opens `/stocks`, the stock URL of U and the Held column | V sees none of U's data; U's stock URL is the not-found page; V's direct calls to U's transaction routes are 404; `rest/v1/share_transactions` refuses both users | none |
| TC-E-1641 | E2E | privacy of the page | SS-G sentinels | use the dialogs, the form, an export; read the address, storage, the console and every request URL | no sentinel in a URL, storage, `document.title` or the console; no request to a host other than the app and the API | none |
| TC-E-1642 | E2E | log privacy (whole-run scan) | `zz-api-logs` after the `ss-*` specs | scan `api.log` and `dev-server.log` without `[vite]` lines | no shares, price, fee, note or ticker sentinel of the privacy test | none |
| TC-E-1643 | E2E | resilience | SS-A | go offline and Save; come back and Save; abort the transactions read; fail the delete; fail the Undo | values kept and an alert while offline; success afterwards; the section shows its alert with Retry and the stock page stays; failures leave the log as it was | `context.setOffline`, `page.route` |
| TC-E-1644 | E2E | session expiry on a save | token removed server side | Save a trade | the session-ended path opens the sign-in page; the dialog values are not stored anywhere | `page.route` 401 |
| TC-E-1645 | E2E | two tabs, one log | one user, two pages | tab 1 adds a buy; tab 2 (not reloaded) sells all it knew and then Retry | tab 2's sell is refused with the date when it no longer fits and succeeds when it does; neither tab shows a stale row after the re-read | none |
| TC-E-1646 | E2E | the date and clock | `timezoneId Asia/Bangkok`, clock set just after local midnight | add a buy dated today | accepted by the dialog and the server (the +14 h rule); a tomorrow date is refused in both | clock |
| TC-E-1647 | E2E | the mock-mode smoke | mock pair :5273/:3100 (`@serial`) | open a stock, add and delete a trade | works against the fixed mock user; the trade is removed again at the end | none |
| TC-E-1648 | E2E (timing) | NFR-001 in the browser, 1,000 entries | `seedBigLog`, `final` project | add, edit, delete 20 times each | the median save-to-row time is under 500 ms, logged | none |
| TC-E-1649 | E2E (timing) | the stock page with 1,000 entries | `seedBigLog` | open the page, open a menu, scroll | no long task over 200 ms after load; the page is usable; logged | none |

#### Accessibility, contrast, 360 px, keyboard and Thai

`SS_STATES` (in `e2e/lib/states.ts`) run in four variants: light, dark, Thai light, Thai dark. A state
that writes data is `fresh: true`; modal states disable axe's `aria-hidden-focus`, as `sfe-a11y` does.

| State | What is open |
|---|---|
| position-held | stock page, held, four figures |
| position-sold-out | Sold out alert |
| position-unknown | held-unknown with Clear mark |
| position-empty | not held, empty states |
| position-error | the Position read failed (alert with Retry) |
| list-table | transactions at `sm` and up, including the Opening balance badge |
| row-menu | a row's action menu open |
| dialog-add | Add trade, empty |
| dialog-error | Add trade with a negative-position error on Shares |
| dialog-edit-locked | Edit with the locked currency note |
| dialog-preview | a valid sell with the preview |
| delete-confirm | the delete alert dialog |
| delete-refused | the delete refused |
| undo-toast | the Undo toast after a delete |
| first-buy | Add stock with the First buy card open |
| edit-note | Edit stock with the note and link |
| limit | the 1,000-entry note, Add disabled |

| Id | Level | Scenario | Pre | Input | Expected | Mock |
|---|---|---|---|---|---|---|
| TC-E-1650 | E2E | axe on every state and variant | the table above, 17 states x 4 variants | `stateTests` walkers | no violation; an `incomplete` colour result is settled by TC-E-1651, not accepted silently | none |
| TC-E-1651 | E2E | contrast points left to E2E | SS-A + SS-B, `applyTheme` before each measure | measure the Buy badge, the Sell badge, the Opening balance badge (text and its border), the Sold out alert, the muted figures label, the destructive Delete confirm, the form alert text, the Undo action, and the preview text in the muted block | text at least 4.5:1, borders at least 3:1, in light, dark, Thai light and Thai dark; the Delete confirm uses the solid destructive classes and measures at least 4.5:1 in light; the row menu's destructive item is the known tinted-destructive finding of the stock-lists report and is recorded there, not newly pinned | none |
| TC-E-1652 | E2E | 360 px, no horizontal page scroll | SS-A + SS-B + a 1,000-entry log | phone viewport on the stock page, the Add trade dialog, the delete confirm, the First buy card, `/stocks` | `scrollWidth <= clientWidth` everywhere; stacked rows below `sm`; the dialogs fit and scroll inside; targets at least 24 x 24 CSS px | none |
| TC-E-1653 | E2E | 640 to 1023 px and 1024 px layouts | SS-A | 800 and 1280 px | one column with a table scrolling inside the card at 800; two columns with Position top right at 1280; the Classification and Relations cards keep their order | none |
| TC-E-1654 | E2E | keyboard only, add to delete | pointer tracker, no mouse | Tab to Add trade; type a buy; Enter; Tab to a row menu; Edit; Save; Delete; Enter; Undo from the toast | every step is reachable; a visible focus ring of at least 3:1; focus lands on the saved row's menu, then on the neighbour; Esc closes menus and returns focus to their button; no pointer event | none |
| TC-E-1655 | E2E | radios by arrow keys and Space | the dialog | arrows on Type and currency (empty log), wait for focus, Space | the checked radio follows; the preview updates; the focus is not lost | none |
| TC-E-1656 | E2E | keyboard on Add stock | pointer tracker | tick with Space, choose the mode with arrows, fill, Enter | the stock is created with the first buy; focus order is the visual order | none |
| TC-E-1657 | E2E | the `#position` link by keyboard | SS-A | Edit stock, Tab to the link, Enter | the stock page opens and the Position heading holds focus | none |
| TC-E-1658 | E2E | Thai path | SS-A, Thai language | add, edit, refuse, delete, Undo, the First buy card, the export | every new text is Thai (`englishLeaks` empty); badges are not clipped (`:lang(th)` height); canonical values stay in requests, files and the address | none |
| TC-E-1659 | E2E | reduced motion and dark mode | `prefers-reduced-motion` and dark | open and close the dialog and the toast | no animation longer than 0 ms beyond the opacity swap; no layout jump | none |

## Traceability

The `TC-U` ids are the TDD contracts of the dev plan (T-001..T-007). NFR-005 is also covered by the
property test of T-001 (500 seeded random logs and their permutations against a slow reference),
which has no id of its own.

| Requirement | Cases |
|---|---|
| FR-001 | TC-U-1600, 1601, 1602, 1670, TC-A-1601, 1602, 1655, 1656, TC-C-1610, TC-E-1600, 1646 |
| FR-002 | TC-U-1635, 1636, 1674, 1675, TC-A-1617, 1619, TC-C-1615, 1619, 1620, 1639, 1642, 1643, TC-E-1604, 1605 |
| FR-003 | TC-U-1603, TC-A-1606, TC-C-1604, TC-E-1601 |
| FR-004 | TC-U-1608, 1632, 1633, 1671, 1672, 1676, TC-A-1607, 1613, 1614, 1615, 1618, 1620, TC-C-1612, 1613, 1617, 1621, TC-E-1603, 1604, 1645 |
| FR-005 | TC-U-1604, 1605, 1606, 1607, 1609, TC-A-1605, 1608, TC-C-1600, 1611, 1641, TC-E-1601, 1602 |
| FR-006 | TC-U-1631, 1673, TC-A-1609, 1610, 1611, TC-C-1614, 1627, TC-E-1606 |
| FR-007 | TC-U-1607, 1634, 1653, 1661, 1664, TC-A-1611, 1623, TC-C-1601, 1623, 1632, TC-E-1601, 1607, 1631 |
| FR-008 | TC-U-1660, 1661, 1662, 1663, TC-C-1600..1608, 1618, 1644, TC-E-1600, 1649, 1650 |
| FR-009 | TC-C-1630, 1632, TC-E-1630, 1631 |
| FR-010 | TC-U-1650, 1651, 1652, 1680..1684, TC-A-1621, 1622, TC-C-1624..1629, 1640, TC-E-1609..1612, 1656, 1657 |
| FR-011 | TC-U-1611, TC-A-1631, TC-C-1631, TC-E-1623, 1632 |
| FR-012 | TC-U-1624, TC-A-1630, 1632, 1633, 1654, TC-E-1620, 1621, 1622 |
| FR-013 | TC-U-1612, 1655, 1656, TC-A-1629, 1638, 1639, 1640, 1641, 1642, TC-E-1633, 1634 |
| FR-014 | TC-U-1665, TC-C-1633, 1634, 1635, TC-E-1658 |
| FR-015 | TC-U-1640, 1677, TC-A-1616, 1653, TC-C-1607, TC-E-1608 |
| NFR-001 | TC-A-1650, 1652, TC-E-1648 |
| NFR-002 | TC-A-1628, 1651, TC-C-1645 |
| NFR-003 | TC-U-1620, 1621, 1637, TC-A-1600, 1603, 1604, 1625, 1634, 1635, 1636, 1649, TC-E-1640 |
| NFR-004 | TC-A-1644, 1645, 1646, 1647, 1648, TC-C-1638, TC-E-1641, 1642 |
| NFR-005 | TC-U-1606, TC-A-1605, 1608, 1612, TC-C-1637, 1641 |
| NFR-006 | TC-C-1606, 1609, 1619, TC-E-1650, 1651, 1654, 1655, 1659 |
| NFR-007 | TC-C-1605, 1608, TC-E-1652, 1653 |
| NFR-008 | TC-A-1627, 1628, TC-C-1630, 1631 |

## Retired Holdings v1.0 ids

The holding write path (`PATCH /stocks` `holding` amounts), the Holding card and dialog and their
intents are gone, so these Holdings and Concentration v1.0 cases ([test-cases.md](../../holdings-concentration/v1.0/test-cases.md))
no longer describe the product. None is dropped silently: each maps to the case that now covers it.
The ids stay valid in the files that already carry them, where a comment names the replacement
(`held-marker`, `holdings-motion`, the i18n case files).

| Retired id | What it covered | Replaced by |
|---|---|---|
| TC-A-403 | owner from the token on `POST` / `PATCH` with `holding` | TC-A-1603, 1622 |
| TC-A-405 (write side) | decimals exact on holding writes | TC-A-1608 (the read side of `GET /stocks` stays) |
| TC-A-406 | cost currency defaults to the market's | TC-A-1609 |
| TC-A-407 | holding validation table on create | TC-A-1601, 1622 |
| TC-A-408 | `POST` with `holding` omitted, `null`, `{}` | TC-A-1622 |
| TC-A-409 | a create with a holding is atomic | TC-A-1621, 1624 |
| TC-A-410 | `PATCH holding` replace / `null` / `{}` | TC-A-1623 |
| TC-A-411 | `PATCH` atomicity and shape rules | TC-A-1623, 1624 |
| TC-A-412 | holdings and lists independent; delete cascades | TC-A-1625, 1626 |
| TC-A-420 | concurrent holding writes | TC-A-1613, 1614 |
| TC-A-421 | holding writes within 500 ms | TC-A-1650 |
| TC-A-422 | no holding value reaches a log line | TC-A-1646 |
| TC-A-423 | a logged database error has no row values | TC-A-1647 |
| TC-A-424 | redaction covers the wire names | TC-A-1648 |
| TC-A-425 | no third party is contacted | TC-A-1645 |
| TC-A-426 | OpenAPI describes the contract | TC-A-1643 |
| TC-A-427 | the Data API cannot reach the new tables | TC-A-1635 (the holdings tables stay in `scripts/holdings-integration.test.ts`) |
| TC-C-401 | the Holding card reveals its fields on tick | TC-C-1624 |
| TC-C-402 | decimal inputs and client validation | TC-C-1610, 1626 |
| TC-C-403 | cost currency radio and prefix | TC-C-1614, 1627 |
| TC-C-404 | edit form: prefill, no change, untick | TC-C-1628 |
| TC-C-405 | saving state and server errors in the form | TC-C-1616, 1617, 1626 |
| TC-C-406 | the Holding card in each state | TC-C-1601 |
| TC-C-407 | card cost is exact | TC-C-1600 |
| TC-C-408 | dialog keyboard and focus rules | TC-C-1609, 1622, TC-E-1654 |
| TC-C-409 | Stop holding, Undo and the Undo window | TC-C-1619, 1620 |
| TC-C-410 | dialog save failures keep the dialog | TC-C-1617 |
| TC-C-412 | held marker on the list and stock page | TC-C-1632 |
| TC-C-436 | motion preferences on the new animations | TC-C-1636 |
| TC-E-400 | mark a US stock as held while adding it | TC-E-1609 |
| TC-E-401 | TH stock held with unknown amount; currency follows the market | TC-E-1610, TC-C-1627 |
| TC-E-402 | edit the holding in the form | TC-E-1612 |
| TC-E-403 | stock page dialog: mark, edit, stop, Undo | TC-E-1600, 1605, 1607, 1654 |
| TC-E-405 | deleting a stock removes its holding | TC-E-1613 |
| TC-E-414 | privacy: no leak to URLs or logs | TC-E-1641, 1642 |
| TC-E-415 | axe on every new screen state | TC-E-1650 |
| TC-E-416 | contrast points left open | TC-E-1651 |
| TC-E-417 | 360 px | TC-E-1652 |
| TC-E-418 | keyboard-only journeys | TC-E-1654, 1655, 1656 |
| TC-E-421 | resilience: save fails offline and recovers | TC-E-1643 |

Kept unchanged (their subject did not move): TC-A-400, 401, 402, 404, 413, 414, 415..419, 428;
TC-C-400, 411 (extended by TC-C-1630), 413..435; TC-E-404 (extended by TC-E-1630), 406..413, 419,
420 (extended by TC-E-1634), 422; the domain cases TC-U-400..427. The E2E specs `hc-holdings`,
`hc-keyboard`, `hc-privacy`, `hc-responsive`, `sl-lists`, `vc-chains`, `tl-resilience`, `lib/hc.ts`
and `lib/states.ts` still drive the old Holding UI and are migrated in T-009 under the ids above.

## Notes for T-009

- Findings are pinned with `test.fail` and a finding id only with the owner's agreement. The known
  tinted-destructive menu item (F-4 of the stock-lists report) is recorded, not new.
- TC-E-1620..1623 need holdings rows without a log. They go in through `psql`
  (`scripts/lib/stack.ts`), and the migration's insert statement is then run, which is safe because
  it is idempotent.
- TC-A-1650..1652, TC-C-1645 and TC-E-1648, 1649 are timing cases: the API ones in
  `*.timing.test.ts` (quiet pass), the web one in `TIMING_FILES`, the E2E ones in `FINAL_SPECS`.
- TC-C-1629 cannot prove the real focus in jsdom (no layout); TC-E-1612 and TC-E-1657 prove it in a
  browser.
- Counts: 57 `TC-A`, 46 `TC-C` and 43 `TC-E` new cases, plus the 57 `TC-U` of the dev plan.
