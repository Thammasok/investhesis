import { BACKUP_FORMAT, EXPORT_COLUMNS, exportRow, toDelimited, type BackupV3, type Thesis } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { toThesis } from '../theses/theses.service.ts'
import { listThesesForUser } from '../theses/theses.repository.ts'
import { listLists, listMembershipsForUser } from '../lists/lists.repository.ts'
import { getSettings } from '../settings/settings.service.ts'
import { listAllMemberships, listChains } from '../chains/chains.repository.ts'
import { listOwnedStocks } from '../stocks/stocks.repository.ts'
import { view, type StockView } from '../stocks/stocks.service.ts'

const BOM = '﻿'

/** Market, then ticker, by code unit (the repository's "C" order), so `TH` comes before `US`. */
const byMarketThenTicker = (a: StockView, b: StockView) =>
  a.market === b.market ? (a.ticker < b.ticker ? -1 : a.ticker > b.ticker ? 1 : 0) : a.market < b.market ? -1 : 1

type Snapshot = {
  stocks: StockView[]
  lists: BackupV3['lists']
  settings: BackupV3['settings']
  chains: BackupV3['chains']
  chainMembers: Map<string, BackupV3['stocks'][number]['chains']>
  theses: Thesis[]; listNames: Map<string, string> }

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
      // The language is a UI preference, not part of the backup (BackupV3 settings are threshold and rate).
      const { language: _language, ...settings } = await getSettings(tx, userId)
      const theses = (await listThesesForUser(tx, userId)).map(toThesis)
      const chains = (await listChains(tx, userId)).map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        order: c.order,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      }))
      const chainMembers = new Map<string, BackupV3['stocks'][number]['chains']>()
      for (const m of await listAllMemberships(tx, userId)) {
        chainMembers.set(m.stockId, [...(chainMembers.get(m.stockId) ?? []), { chainId: m.chainId, position: m.position, addedAt: m.addedAt }])
      }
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
        chains,
        chainMembers,
        listNames: new Map(lists.map((l) => [l.id, l.name])),
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}

/**
 * FR-016, thesis-log FR-010, value-chains FR-216: the JSON backup (format version 3: version 2 with the managed chains; a stock
 * carries its memberships and not the two old chain fields). A stock carries no `listIds`; membership is stated once, on the list.
 */
export async function buildBackup(db: Db, userId: string, now: Date): Promise<BackupV3> {
  const { stocks, lists, settings, theses, chains, chainMembers } = await snapshot(db, userId)
  return {
    format: BACKUP_FORMAT,
    formatVersion: 3,
    exportedAt: now.toISOString(),
    chains,
    stocks: stocks.map(({ listIds: _listIds, chains: _chains, valueChain: _v, valueChainPosition: _p, ...stock }) => ({
      ...stock,
      chains: chainMembers.get(stock.id) ?? [],
    })),
    lists,
    settings,
    // Spread: the schema's loose entry type has an index signature that the Thesis interface lacks.
    theses: theses.map((e) => ({ ...e })),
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
