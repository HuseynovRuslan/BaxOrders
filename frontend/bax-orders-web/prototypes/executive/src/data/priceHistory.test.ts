import { describe, expect, it } from 'vitest'
import { nameKey, priceChange, priceHistory } from './priceHistory'
import type { Line } from './model'

/*
 * A product's price year by year, on lines written by hand: «Qayçı» 2 pieces at 5 ₼ and 1 at 8 ₼ in 2025 (18 ₼ for 3,
 * so 6 ₼ on average — never (5 + 8) / 2), 2 at 6,30 ₼ in 2026; a free line from Qala Baza; «Şlanq» in metres one year
 * and in pieces the next.
 */

let id = 0
const line = (productId: string, year: number, qty: number, price: number, unit = 'ədəd'): Line => ({
  id: `l${++id}`, type: 'monthly', orderId: '', year, month: 5, siteId: 'alfa', productId, qty, unit, price, amount: qty * price,
  supplierId: '', supplier: price ? 'Cleanfix' : 'Qala Baza',
}) as unknown as Line

const lines = [
  line('qayci', 2025, 2, 5), line('qayci', 2025, 1, 8), line('qayci', 2026, 2, 6.3), line('qayci', 2026, 4, 0),
  line('slanq', 2025, 10, 2, 'm'), line('slanq', 2026, 3, 9),
]

describe('a product’s price year by year', () => {
  it('weighs each line by its quantity, leaves free supply out of the price and counts it in the lines', () => {
    const [y2025, y2026] = priceHistory(lines).get('qayci')!
    expect(y2025).toMatchObject({ year: 2025, lines: 2, amount: 18, unit: 'ədəd', qty: 3, price: 6 })
    expect(y2026).toMatchObject({ year: 2026, lines: 2, amount: 12.6, unit: 'ədəd', qty: 2, price: 6.3 })
    expect(priceChange(priceHistory(lines).get('qayci'), 2026)?.pct).toBeCloseTo(0.05)
  })

  it('compares only the same unit, and only with the year just before', () => {
    expect(priceChange(priceHistory(lines).get('slanq'), 2026)).toBeNull()
    expect(priceChange(priceHistory(lines).get('qayci'), 2027)).toBeNull()
    expect(priceChange(undefined, 2026)).toBeNull()
  })

  it('reads two spellings of one name as one', () => {
    expect(nameKey('  Zibil  paketi 20 KQ ')).toBe(nameKey('Zibil paketi 20 kq'))
  })
})
