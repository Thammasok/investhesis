# Domain package (`packages/domain`): feature notes

Moved out of `CLAUDE.md` on 2026-12-15 (PROC-R11) so a session loads only what its task needs. The text of
each section is unchanged. `CLAUDE.md` lists the section titles; read the section before working in that area,
and update it in the same commit as the code it describes.

## Value chains

Value chains (domain): `chains.ts` has `chainKey(name) = foldText(name.trim())` (`fold-text.ts`, `toLocaleLowerCase('en')`; no Unicode normalisation: inner spaces, NFC against NFD and Greek final sigma stay distinct), `CHAIN_AREAS`, `groupChains({ stocks, usdThbRate })` (chains by size then title in code unit order; title = earliest-created spelling, ties by id; the three lanes always, Integrated and NoPosition only when used; THB values at two decimals and lane shares at one, half up, on BigInt; `leftOut`, `noChainIds`, `needsRate`), the strict `ChainInput`, `ChainPatch`, `ChainMove`, `ChainAddStocks`, `StockChains` and `valueAtCost` (extracted from `groupConcentration`). The concentration lens `valueChain` folds like `chainKey` (`foldCase`); every other lens groups by the exact value.

## Stock relations

Stock relations (domain): `relations.ts` has the strict `RelationInput`/`RelationPatch`, `CompanyInput`/`CompanyPatch`, `WatchPointInput`, `RELATION_KINDS`, `CRITICALITIES`, `SEGMENTS`, `groupRelations` (suppliers by criticality then name, customers by segment, competitors, tier-2 behind a supplier), the pair rules (`competes` is stored smaller id first, `supplies` cannot point a stock at itself, tier-2 only `company -> company`) and the backup row schemas; `relations-paste.ts` parses the owner's JSON block (`parsePaste`: suppliers, customers, competitors, `edges_to_watch`, with the line and column of a syntax error, `paste_not_object`, size and entry limits) and matches each entry to a saved stock or an outside company by name and ticker (`nvidia-paste.fixture.ts` is the owner's 22-entry block). `BackupV4` is in `export.ts`.

## Portfolio cash

Portfolio cash (portfolio-cash v1.0, `packages/domain/src/cash.ts`): `CashEntryInput` and `CashPatch({ today, kind })` (amount `^\d{1,14}(\.\d{1,4})?$` and above zero, rate up to 12 + 6 places, clock `HH:MM`, note CRLF-normalised, trimmed, 500 code points, empty is `null`), `conversionReceived(from, amount, rate)` (half up to 4 places; THB to USD divides, USD to THB multiplies), `tradeCash(trade)`, `cashLedger(entries, trades)` (order: date, time with none first, cash before trades on a day (ADR-002), then `seq`; every row carries the running THB and USD balance), `firstNegativeCash(ledger)` (the first shortfall and the deepest `missing` of that run), `availableFrom(ledger, currency, date)` (the lowest balance from the date on, starting from the balance before it, so a deposit made on that same date is not counted: ask from the next day for the cash of the day itself) and `MAX_CASH_ENTRIES` (5,000). `PortfolioSummary` has a required `cash { THB, USD }`; `BackupV12` is `BackupV11` plus `cash`. The web and the API both use `cashLedger` and `firstNegativeCash`, so the live problem on a form equals the server's `409 insufficient_cash`. Tests `cash.test.ts` (TC-U-3200..3229).
