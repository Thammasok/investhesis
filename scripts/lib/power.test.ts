import { describe, expect, it } from 'vitest'
import { caffeinateArgs, lowPowerWarning, parseLowPowerMode, parsePowerSource, powerWarning } from './power.ts'

const ON_BATTERY = "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=22872163)\t70%; discharging; 4:19 remaining present: true\n"
const ON_AC = "Now drawing from 'AC Power'\n -InternalBattery-0 (id=22872163)\t100%; charged; 0:00 remaining present: true\n"

describe('parsePowerSource', () => {
  it('TC-U-1224: reads battery and AC from the first line of pmset -g batt', () => {
    // Act
    const sources = [parsePowerSource(ON_BATTERY), parsePowerSource(ON_AC)]

    // Assert
    expect(sources).toEqual(['battery', 'ac'])
  })

  it.each([
    ['no output (not macOS, or pmset failed)', null],
    ['an empty answer', ''],
    ['a source this script does not know', "Now drawing from 'UPS Power'\n"],
  ])('TC-U-1225: %s is unknown, never battery', (_name, text) => {
    // Act
    const source = parsePowerSource(text)

    // Assert
    expect(source).toBe('unknown')
  })
})

describe('powerWarning', () => {
  it('TC-U-1226: on battery the warning names the tool, the closed lid and the charger', () => {
    // Act
    const warning = powerWarning('test:e2e', 'battery')

    // Assert
    expect(warning).toContain('test:e2e: the machine is on battery')
    expect(warning).toContain('closing the lid')
    expect(warning).toContain('charger')
  })

  it('TC-U-1227: on AC or an unknown source there is no warning', () => {
    // Act
    const warnings = [powerWarning('test:e2e', 'ac'), powerWarning('test:e2e', 'unknown')]

    // Assert
    expect(warnings).toEqual([null, null])
  })
})

describe('low power mode', () => {
  it('TC-U-1229: reads lowpowermode 1 and 0 from pmset -g, and anything else as off', () => {
    // Arrange
    const on = ' hibernatemode        3\n lowpowermode         1\n sleep                1\n'
    const off = ' lowpowermode         0\n'

    // Act
    const modes = [parseLowPowerMode(on), parseLowPowerMode(off), parseLowPowerMode(' sleep 1\n'), parseLowPowerMode(null)]

    // Assert
    expect(modes).toEqual([true, false, false, false])
  })

  it('TC-U-1230: with Low Power Mode on the warning names the tool and the timing checks; off, there is none', () => {
    // Act
    const warnings = [lowPowerWarning('test:e2e', true), lowPowerWarning('test:e2e', false)]

    // Assert
    expect(warnings[0]).toContain('test:e2e: Low Power Mode is on')
    expect(warnings[0]).toContain('timing')
    expect(warnings[1]).toBeNull()
  })
})

describe('caffeinateArgs', () => {
  it('TC-U-1228: keeps the system awake for as long as the given process lives', () => {
    // Act
    const args = caffeinateArgs(4242)

    // Assert
    expect(args).toEqual(['-i', '-s', '-w', '4242'])
  })
})
