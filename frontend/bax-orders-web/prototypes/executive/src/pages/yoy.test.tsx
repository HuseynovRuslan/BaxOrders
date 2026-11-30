import { afterAll, describe, expect, it, vi } from 'vitest'
import { useFixture } from '../test/fixture'

/*
 * «Ötən ilin eyni ayı» on the year screens (owner, 2026-11-26), on the fixture: every month of 2026 against the same
 * month of 2025. November 2026: Alfa 120 + Beta 50 = 170 ₼; November 2025: Alfa 100 + Beta 50 = 150 ₼ — +20 ₼, +13,3 %.
 * 2025 has no year before it: nothing to compare, said so, never a year without figures named.
 */

useFixture()
const { resolvePeriod, figure } = await import('../data/analysis')
const { computePivot, readAnalysis } = await import('../lib/pivot')

afterAll(() => vi.useRealTimers())

describe('the same month a year before', () => {
  it('reads the month twelve before, never the month before', () => {
    const period = resolvePeriod(11, 'yoy')
    expect(period).toMatchObject({ basis: 'yoy', months: [-1], isAverage: false, unavailable: false, label: 'Noyabr 2025' })
    expect(figure(11, period, { kind: 'monthly' })).toMatchObject({ current: 170, comparison: 150, delta: 20 })
    // January against January, not against December.
    expect(resolvePeriod(1, 'yoy').months).toEqual([-11])
  })

  it('compares the analysis table’s latest month with the year before, whatever range is chosen', () => {
    const pivot = computePivot(readAnalysis(new URLSearchParams()), 'monthly', 'yoy')
    expect(pivot.comparisonMonths).toEqual([-1])
    expect(pivot.comparisonAmount).toBe(150)
  })
})
