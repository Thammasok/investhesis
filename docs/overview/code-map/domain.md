# Domain package (`packages/domain`): feature notes

Moved out of `CLAUDE.md` on 2026-12-15 (PROC-R11) so a session loads only what its task needs. The text of
each section is unchanged. `CLAUDE.md` lists the section titles; read the section before working in that area,
and update it in the same commit as the code it describes.

## Value chains

Value chains (domain): `chains.ts` has `chainKey(name) = foldText(name.trim())` (`fold-text.ts`, `toLocaleLowerCase('en')`; no Unicode normalisation: inner spaces, NFC against NFD and Greek final sigma stay distinct), `CHAIN_AREAS`, `groupChains({ stocks, usdThbRate })` (chains by size then title in code unit order; title = earliest-created spelling, ties by id; the three lanes always, Integrated and NoPosition only when used; THB values at two decimals and lane shares at one, half up, on BigInt; `leftOut`, `noChainIds`, `needsRate`), the strict `ChainInput`, `ChainPatch`, `ChainMove`, `ChainAddStocks`, `StockChains` and `valueAtCost` (extracted from `groupConcentration`). The concentration lens `valueChain` folds like `chainKey` (`foldCase`); every other lens groups by the exact value.

## Stock relations

Stock relations (domain): `relations.ts` has the strict `RelationInput`/`RelationPatch`, `CompanyInput`/`CompanyPatch`, `WatchPointInput`, `RELATION_KINDS`, `CRITICALITIES`, `SEGMENTS`, `groupRelations` (suppliers by criticality then name, customers by segment, competitors, tier-2 behind a supplier), the pair rules (`competes` is stored smaller id first, `supplies` cannot point a stock at itself, tier-2 only `company -> company`) and the backup row schemas; `relations-paste.ts` parses the owner's JSON block (`parsePaste`: suppliers, customers, competitors, `edges_to_watch`, with the line and column of a syntax error, `paste_not_object`, size and entry limits) and matches each entry to a saved stock or an outside company by name and ticker (`nvidia-paste.fixture.ts` is the owner's 22-entry block). `BackupV4` is in `export.ts`.
