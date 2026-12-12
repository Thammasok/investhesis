import { eq } from 'drizzle-orm'
import { FREQUENCIES, STATEMENTS, canonicalValue, type BackupV11 } from '@investhesis/domain'
import type { DbOrTx } from '../../db/client.ts'
import { financialLineItems, financialPeriods, financialValues } from '../../db/schema/index.ts'

type Financials = BackupV11['financials']

const rank = <T extends string>(list: readonly T[], v: T) => list.indexOf(v)
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * The user's statement trees and periods for the backup: items by stock id, statement, then depth-first
 * tree order; periods by stock id, statement, frequency, then TTM first and `periodEnd` descending.
 */
export async function listFinancialsForUser(tx: DbOrTx, userId: string): Promise<Financials> {
  const [items, periods, values] = await Promise.all([
    tx.select().from(financialLineItems).where(eq(financialLineItems.userId, userId)),
    tx.select().from(financialPeriods).where(eq(financialPeriods.userId, userId)),
    tx.select().from(financialValues).where(eq(financialValues.userId, userId)),
  ])

  const group = new Map<string, typeof items>()
  for (const item of items) {
    const k = `${item.stockId}|${item.statement}`
    group.set(k, [...(group.get(k) ?? []), item])
  }
  const lineItems: Financials['lineItems'] = []
  for (const k of [...group.keys()].sort((a, b) => byText(a.split('|')[0] ?? '', b.split('|')[0] ?? '') || rank(STATEMENTS, (a.split('|')[1] ?? '') as never) - rank(STATEMENTS, (b.split('|')[1] ?? '') as never))) {
    const mine = group.get(k) ?? []
    const byParent = new Map<string | null, typeof mine>()
    for (const item of mine) byParent.set(item.parentKey, [...(byParent.get(item.parentKey) ?? []), item])
    const walk = (parent: string | null) => {
      for (const item of (byParent.get(parent) ?? []).sort((a, b) => a.position - b.position)) {
        lineItems.push({ stockId: item.stockId, statement: item.statement, key: item.key, label: item.label, parentKey: item.parentKey, position: item.position, kind: item.kind })
        walk(item.key)
      }
    }
    walk(null)
  }

  const keyOfItem = new Map(items.map((i) => [i.id, i.key]))
  const valuesByPeriod = new Map<string, Record<string, { value: string; source: (typeof values)[number]['source'] }>>()
  for (const v of values) {
    const key = keyOfItem.get(v.lineItemId)
    if (key === undefined) continue
    const m = valuesByPeriod.get(v.periodId) ?? {}
    m[key] = { value: canonicalValue(v.value), source: v.source }
    valuesByPeriod.set(v.periodId, m)
  }

  const ordered = [...periods].sort(
    (a, b) =>
      byText(a.stockId, b.stockId) ||
      rank(STATEMENTS, a.statement) - rank(STATEMENTS, b.statement) ||
      rank(FREQUENCIES, a.frequency) - rank(FREQUENCIES, b.frequency) ||
      (a.isTtm !== b.isTtm ? (a.isTtm ? -1 : 1) : byText(b.periodEnd ?? '', a.periodEnd ?? '')),
  )
  return {
    lineItems,
    periods: ordered.map((p) => ({
      id: p.id,
      stockId: p.stockId,
      statement: p.statement,
      frequency: p.frequency,
      ttm: p.isTtm,
      periodEnd: p.periodEnd,
      currency: p.currency,
      fiscalLabel: p.fiscalLabel,
      sourceNote: p.sourceNote,
      retrievedAt: p.retrievedAt?.toISOString() ?? null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      values: valuesByPeriod.get(p.id) ?? {},
    })),
  }
}
