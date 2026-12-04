import { linesOfEveryYear, type Line } from './model'

/*
 * A product's price year by year («Mallar», owner 2026-11-26): its average unit price in each year it was bought —
 * amount ÷ quantity over that year's paid lines, so a big order weighs more than a small one — never an average of
 * prices. Free internal supply (Qala Baza, price 0) is left out of the price and counted in the lines. A year whose paid
 * lines use more than one unit has no price: quantities in different units are never added.
 */

const round2 = (value: number) => Math.round(value * 100) / 100

export interface YearPrice {
  year: number
  /** The order lines of the year, free ones included. */
  lines: number
  /** Every line's amount. */
  amount: number
  /** The paid lines' one unit; null when they use more than one, or none is paid. */
  unit: string | null
  /** Over the paid lines, in `unit`; null without one unit. */
  qty: number | null
  /** amount ÷ quantity of the paid lines; null without one unit. */
  price: number | null
}

/** The change of a product's average price against the year before, in the same unit. */
export interface PriceChange {
  previous: YearPrice
  current: YearPrice
  pct: number
}

function yearOf(year: number, lines: readonly Line[]): YearPrice {
  const paid = lines.filter((line) => line.price > 0)
  const units = [...new Set(paid.map((line) => line.unit))]
  const unit = units.length === 1 ? units[0] : null
  const qty = unit ? round2(paid.reduce((total, line) => total + line.qty, 0)) : null
  const paidAmount = paid.reduce((total, line) => total + line.amount, 0)
  return {
    year,
    lines: lines.length,
    amount: round2(lines.reduce((total, line) => total + line.amount, 0)),
    unit,
    qty,
    price: unit && qty ? round2(paidAmount / qty) : null,
  }
}

/** Every product's years, oldest first — only the years it was bought in. */
export function priceHistory(lines: readonly Line[] = linesOfEveryYear): Map<string, YearPrice[]> {
  const byProduct = new Map<string, Map<number, Line[]>>()
  for (const line of lines) {
    let years = byProduct.get(line.productId)
    if (!years) byProduct.set(line.productId, (years = new Map()))
    const list = years.get(line.year)
    if (list) list.push(line)
    else years.set(line.year, [line])
  }
  const history = new Map<string, YearPrice[]>()
  for (const [productId, years] of byProduct) {
    history.set(productId, [...years].sort(([left], [right]) => left - right).map(([year, list]) => yearOf(year, list)))
  }
  return history
}

/** The year's average price against the year just before, when both have one in the same unit; null otherwise. */
export function priceChange(years: readonly YearPrice[] | undefined, year: number): PriceChange | null {
  const current = years?.find((item) => item.year === year)
  const previous = years?.find((item) => item.year === year - 1)
  if (!current || !previous || current.price === null || previous.price === null || current.unit !== previous.unit || !previous.price) return null
  return { previous, current, pct: (current.price - previous.price) / previous.price }
}

/** A product's name as two spellings of one name compare: case and spaces only. */
export const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('az')
