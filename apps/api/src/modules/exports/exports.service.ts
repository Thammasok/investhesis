import { BACKUP_FORMAT, EXPORT_COLUMNS, exportRow, orderTransactions, toDelimited, type BackupV12, type Thesis } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { toThesis } from '../theses/theses.service.ts'
import { listFinancialsForUser } from './exports.financials.ts'
import { listNotesForUser } from '../notes/notes.repository.ts'
import { listCeoYearsForUser } from '../ceo/ceo.repository.ts'
import { toCeoYear } from '../ceo/ceo.service.ts'
import { listThesesForUser } from '../theses/theses.repository.ts'
import { toEntry } from '../cash/cash-check.ts'
import { listEntriesForUser as listCashForUser } from '../cash/cash.repository.ts'
import { toTransaction } from '../transactions/transactions.service.ts'
import { listEntriesForUser } from '../transactions/transactions.repository.ts'
import { listLists, listMembershipsForUser } from '../lists/lists.repository.ts'
import { getSettings } from '../settings/settings.service.ts'
import { listPortfolioRows } from '../portfolios/portfolios.repository.ts'
import { listAllMemberships, listChains } from '../chains/chains.repository.ts'
import { listAllRelations, listAllWatchPoints, listCompanies } from '../relations/relations.repository.ts'
import { listOwnedStocks } from '../stocks/stocks.repository.ts'
import { view, type StockView } from '../stocks/stocks.service.ts'

const BOM = '﻿'

/** Market, then ticker, by code unit (the repository's "C" order), so `TH` comes before `US`. */
const byMarketThenTicker = (a: StockView, b: StockView) =>
  a.market === b.market ? (a.ticker < b.ticker ? -1 : a.ticker > b.ticker ? 1 : 0) : a.market < b.market ? -1 : 1

type Snapshot = {
  stocks: StockView[]
  lists: BackupV12['lists']
  settings: BackupV12['settings']
  chains: BackupV12['chains']
  chainMembers: Map<string, BackupV12['stocks'][number]['chains']>
  theses: Thesis[]
  transactions: BackupV12['transactions']
  portfolios: BackupV12['portfolios']
  outsideCompanies: BackupV12['outsideCompanies']
  relations: BackupV12['relations']
  watchPoints: BackupV12['watchPoints']
  ceoYears: BackupV12['ceoYears']
  financials: BackupV12['financials']
  notes: BackupV12['notes']
  cash: BackupV12['cash']
  listNames: Map<string, string>
}

/**
 * Everything the user owns, read in one repeatable-read, read-only transaction so a write that lands
 * mid-export cannot leave a list pointing at a stock the export lacks (ADR-005).
 */
async function snapshot(db: Db, userId: string): Promise<Snapshot> {
  return db.transaction(
    async (tx) => {
      const stocks = (await listOwnedStocks(tx, userId)).map(view).sort(byMarketThenTicker)
      const lists = await listLists(tx, userId)
      const memberships = await listMembershipsForUser(tx, userId)
      // Language and theme are UI preferences, not part of the backup (settings are threshold and rate).
      const { language: _language, theme: _theme, ...settings } = await getSettings(tx, userId)
      const theses = (await listThesesForUser(tx, userId)).map(toThesis)
      const entries = (await listEntriesForUser(tx, userId)).map((row) => ({ stockId: row.stockId, ...toTransaction(row) }))
      const transactions = [...new Set(entries.map((e) => e.stockId))].sort().flatMap((stockId) =>
        orderTransactions(entries.filter((e) => e.stockId === stockId)).map(({ seq: _seq, ...e }) => e),
      )
      const cash = (await listCashForUser(tx, userId)).map((row) => {
        const { seq: _seq, stock: _stock, ...entry } = { ...toEntry(row), stock: null }
        return entry
      })
      const portfolios = (await listPortfolioRows(tx, userId)).map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        currency: p.currency,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      }))
      const chains = (await listChains(tx, userId)).map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        order: c.order,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      }))
      const chainMembers = new Map<string, BackupV12['stocks'][number]['chains']>()
      for (const m of await listAllMemberships(tx, userId)) {
        chainMembers.set(m.stockId, [...(chainMembers.get(m.stockId) ?? []), { chainId: m.chainId, position: m.position, addedAt: m.addedAt }])
      }
      const outsideCompanies = (await listCompanies(tx, userId)).map((c) => ({
        id: c.id,
        name: c.name,
        tickerText: c.tickerText,
        note: c.note,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      }))
      const relations = (await listAllRelations(tx, userId)).map(({ fromStock: _f, toStock: _t, ...r }) => r)
      const watchPoints = (await listAllWatchPoints(tx, userId)).map((w) => ({
        id: w.id,
        stockId: w.stockId,
        text: w.text,
        order: w.order,
        createdAt: w.createdAt,
        updatedAt: w.updatedAt,
      }))
      const ceoYears = (await listCeoYearsForUser(tx, userId)).map(({ ...row }) => ({ ...toCeoYear(row) }))
      const financials = await listFinancialsForUser(tx, userId)
      const notes = (await listNotesForUser(tx, userId)).map((n) => ({ ...n, createdAt: n.createdAt.toISOString(), updatedAt: n.updatedAt.toISOString() }))
      const stockIdsByList = new Map<string, string[]>()
      for (const m of memberships) {
        const ids = stockIdsByList.get(m.listId) ?? []
        ids.push(m.stockId)
        stockIdsByList.set(m.listId, ids)
      }
      return {
        stocks,
        lists: lists.map((l) => ({
          id: l.id,
          name: l.name,
          createdAt: l.createdAt.toISOString(),
          updatedAt: l.updatedAt.toISOString(),
          stockIds: stockIdsByList.get(l.id) ?? [],
        })),
        settings,
        theses,
        transactions,
        portfolios,
        chains,
        chainMembers,
        outsideCompanies,
        relations,
        watchPoints,
        ceoYears,
        financials,
        notes,
        cash,
        listNames: new Map(lists.map((l) => [l.id, l.name])),
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}

/**
 * FR-016, thesis-log FR-010, value-chains FR-216: the JSON backup (format version 11: version 10 plus the notes; version 10: version 9 plus the financial statements; version 9: version 8 plus the CEO years; version 8: version 7 plus the currency of each portfolio; version 7: version 6 plus the portfolios and a `portfolioId` on every transaction; version 6 was version 5 plus the share transactions; version 5 was version 4 plus `favorite` on every stock; version 4 was version 3 plus outside companies, relations and watch points; version 3 was version 2 with the managed chains; a stock
 * carries its memberships and not the two old chain fields). A stock carries no `listIds`; membership is stated once, on the list.
 */
export async function buildBackup(db: Db, userId: string, now: Date): Promise<BackupV12> {
  const { stocks, lists, settings, theses, transactions, portfolios, chains, chainMembers, outsideCompanies, relations, watchPoints, ceoYears, financials, notes, cash } = await snapshot(db, userId)
  return {
    format: BACKUP_FORMAT,
    formatVersion: 12,
    exportedAt: now.toISOString(),
    chains,
    stocks: stocks.map(({ listIds: _listIds, chains: _chains, portfolios: _portfolios, ceoStyle: _ceoStyle, ...stock }) => ({
      ...stock,
      chains: chainMembers.get(stock.id) ?? [],
    })),
    lists,
    settings,
    // Spread: the schema's loose entry type has an index signature that the Thesis interface lacks.
    theses: theses.map((e) => ({ ...e })),
    outsideCompanies,
    relations,
    watchPoints,
    transactions,
    portfolios,
    ceoYears,
    financials,
    notes,
    cash,
  }
}

/** FR-015: the CSV backup, BOM first, one row per stock, header only when there are none. */
export async function backupCsv(db: Db, userId: string): Promise<string> {
  const { stocks, listNames } = await snapshot(db, userId)
  return BOM + toDelimited([EXPORT_COLUMNS, ...stocks.map((s) => exportRow(s, listNames))], ',')
}

/** `investhesis-backup-YYYY-MM-DD.<ext>` with the UTC date; the web names the saved file by local date. */
export const backupFileName = (now: Date, ext: 'json' | 'csv') =>
  `investhesis-backup-${now.toISOString().slice(0, 10)}.${ext}`
