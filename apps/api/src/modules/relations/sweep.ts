import type { DbOrTx } from '../../db/client.ts'
import * as repo from './relations.repository.ts'

export type SweepResult = { companies: repo.CompanyRow[]; relations: repo.RelationRow[] }

/**
 * Deletes the investor's outside companies that have no relation to a saved stock (FR-307) and returns what went, with
 * every relation that went with them, so Undo can bring it all back. Callers hold `lockRelations`.
 */
export async function sweepOrphanCompanies(tx: DbOrTx, userId: string): Promise<SweepResult> {
  const orphanIds = await repo.listOrphanCompanyIds(tx, userId)
  if (orphanIds.length === 0) return { companies: [], relations: [] }
  const companies = await repo.listCompaniesByIds(tx, userId, orphanIds)
  const relations = await repo.listRelationsTouching(tx, userId, orphanIds)
  await repo.deleteCompanies(tx, userId, orphanIds)
  return { companies, relations }
}
