import { describe, expect, it } from 'vitest'
import { backupDiff } from './backup-diff.ts'

describe('backupDiff', () => {
  it('TC-U-1201: the backup diff ignores a timestamp-only change', () => {
    // Arrange
    const before = { stocks: [{ id: 's1', ticker: 'NVDA', updatedAt: 'T1' }] }
    const after = { stocks: [{ id: 's1', ticker: 'NVDA', updatedAt: 'T2' }] }

    // Act
    const changes = backupDiff(before, after)

    // Assert
    expect(changes).toEqual([])
  })

  it('TC-U-1202: the backup diff reports a changed setting', () => {
    // Arrange
    const before = { settings: { concentrationThreshold: 40, usdThbRate: null } }
    const after = { settings: { concentrationThreshold: 40, usdThbRate: '36.25' } }

    // Act
    const changes = backupDiff(before, after)

    // Assert
    expect(changes).toEqual(['settings.usdThbRate'])
  })

  it('TC-U-1203: the backup diff reports a removed thesis entry', () => {
    // Arrange
    const t1 = { id: 't1', stockId: 's1', type: 'review', note: 'Short-lived entry' }
    const t2 = { id: 't2', stockId: 's1', type: 'buy', note: 'Capex keeps rising.' }

    // Act
    const changes = backupDiff({ theses: [t1, t2] }, { theses: [t2] })

    // Assert
    expect(changes).toEqual(['theses[id=t1]'])
  })
})
