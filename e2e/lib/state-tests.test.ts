import { describe, expect, it } from 'vitest'
import { planStateTests, stateTestTitle } from './state-tests.ts'

const named = (...names: string[]) => names.map((name) => ({ name }))

describe('planStateTests', () => {
  it('TC-U-1208: one test per state and variant, states in list order, variants in their order per state', () => {
    // Arrange
    const states = named('a', 'b', 'c')

    // Act
    const plan = planStateTests(states, ['light', 'dark'])

    // Assert
    expect(plan.map((p) => p.label)).toEqual(['a (light)', 'a (dark)', 'b (light)', 'b (dark)', 'c (light)', 'c (dark)'])
    expect(plan.map((p) => [p.state.name, p.variant])).toEqual([
      ['a', 'light'], ['a', 'dark'], ['b', 'light'], ['b', 'dark'], ['c', 'light'], ['c', 'dark'],
    ])
  })

  it('TC-U-1209: the title starts with the TC id, then the title, the state and the variant', () => {
    // Arrange
    const entry = planStateTests(named('concentration-expanded'), ['light', 'dark']).find((p) => p.variant === 'dark')

    // Act
    const title = stateTestTitle('TC-E-415', 'no axe violations', entry!)

    // Assert
    expect(title).toBe('TC-E-415: no axe violations — concentration-expanded (dark)')
    expect(title.startsWith('TC-E-415:')).toBe(true)
  })

  it('TC-U-1210: without variants the title ends with the state name', () => {
    // Arrange
    const states = named('page-filled')

    // Act
    const plan = planStateTests(states, undefined)

    // Assert
    expect(plan).toHaveLength(1)
    expect(plan[0]!.variant).toBeUndefined()
    expect(stateTestTitle('TC-E-920', 'nothing scrolls sideways at 360 px', plan[0]!)).toBe('TC-E-920: nothing scrolls sideways at 360 px — page-filled')
  })

  it('TC-U-1210: a single variant also leaves out the brackets, and is still passed on', () => {
    // Arrange
    const states = named('page-filled')

    // Act
    const plan = planStateTests(states, ['light'])

    // Assert
    expect(plan.map((p) => [p.label, p.variant])).toEqual([['page-filled', 'light']])
  })

  it('TC-U-1211: the fresh flag is carried to every variant of its state, and is false elsewhere', () => {
    // Arrange
    const states = [{ name: 'a' }, { name: 'b', fresh: true }]

    // Act
    const plan = planStateTests(states, ['light', 'dark'])

    // Assert
    expect(plan.map((p) => p.fresh)).toEqual([false, false, true, true])
  })

  it('TC-U-1212: duplicate state names are refused, naming the duplicate', () => {
    // Arrange
    const states = named('stocks-data', 'stocks-empty', 'stocks-data')

    // Act
    const plan = () => planStateTests(states, undefined)

    // Assert
    expect(plan).toThrow(/stocks-data/)
  })

  it('TC-U-1212: duplicate variants are refused too, since they would give duplicate titles', () => {
    // Arrange
    const states = named('a')

    // Act
    const plan = () => planStateTests(states, ['dark', 'dark'])

    // Assert
    expect(plan).toThrow(/dark/)
  })
})
