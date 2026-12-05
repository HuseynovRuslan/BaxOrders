import { afterAll, describe, expect, it, vi } from 'vitest'
import { buildFixture, useFixture } from '../test/fixture'

/*
 * «Hesabat» on the fixture (see test/fixture.ts), its objects under ids the groups know — Alfa is Balaxanı (Qəsəbələr),
 * Beta Azərsu (Quliyev Rəhman), Delta F.M (Azimzadə Vasif), Gamma Qala baza (no group, never orders) — and one plant product added
 * under «Yaşıllıq › Bitkilər»: F.M orders plants outside the monthly package, 70 ₼ in May 2026 and 25 ₼ in May 2025.
 *
 * 2026 has figures January–November but July. Monthly orders: Balaxanı 120 a month, 200 in April (1.280 ₼); Azərsu 50
 * a month but none in March (450 ₼); 1.730 ₼ in all. Outside-monthly without plants: F.M 20 ₼ in January, Balaxanı 40 ₼
 * in May. 2025 is whole: Balaxanı 100 and Azərsu 50 a month, Balaxanı 30 ₼ outside in May.
 */

useFixture()
const data = buildFixture()
data.categories.push(
  { id: 'yasilliq--bitkiler', name: 'Bitkilər', level: 2, parentId: 'r2', path: ['r2', 'yasilliq--bitkiler'] },
  { id: 'yasilliq--bitkiler--movsumi-guller', name: 'Mövsümi güllər', level: 3, parentId: 'yasilliq--bitkiler', path: ['r2', 'yasilliq--bitkiler', 'yasilliq--bitkiler--movsumi-guller'] },
)
data.products.push({ id: 'p3', name: 'Qızılgül', unit: 'ədəd', leafId: 'yasilliq--bitkiler--movsumi-guller', midId: 'yasilliq--bitkiler', rootId: 'r2' })
for (const [year, amount] of [[2026, 70], [2025, 25]]) {
  data.lines.push({ id: `plant-${year}`, type: 'outside', orderId: `kenar-delta-${year}-5`, year, month: 5, siteId: 'delta', productId: 'p3', qty: amount / 5, unit: 'ədəd', price: 5, amount, supplier: 'Bağ' })
}
let text = JSON.stringify(data)
for (const [from, to] of Object.entries({ alfa: 'balaxani', beta: 'azersu', delta: 'f-m', gamma: 'qala-baza', Alfa: 'Balaxanı', Beta: 'Azərsu', Delta: 'F.M', Gamma: 'Qala baza' })) {
  text = text.replace(new RegExp(`\\b${from}\\b`, 'g'), to)
}
;(globalThis as { __BAX_DATA__?: unknown }).__BAX_DATA__ = JSON.parse(text)

const { buildReport, compareTable, explainMonths, readReportTable, tableMonthPairs } = await import('./report')

afterAll(() => vi.useRealTimers())

const shape = (report: ReturnType<typeof buildReport>) => report.groups.map((group) => [group.name, group.total, group.rows.map((row) => [row.name, row.total])])

describe('the report: monthly orders', () => {
  const report = buildReport(2026, 'ayliq')

  it('lists every object that ordered, by group, each group with its subtotal', () => {
    expect(shape(report)).toEqual([['Qəsəbələr', 1280, [['Balaxanı', 1280]]], ['Quliyev Rəhman', 450, [['Azərsu', 450]]]])
    expect(report.objectCount).toBe(2)
    expect(report.total).toBe(1730)
  })

  it('keeps a month without figures empty and a month without an order at zero', () => {
    expect(report.values).toEqual([170, 170, 120, 250, 170, 170, null, 170, 170, 170, 170, null])
    const azersu = report.groups[1].rows[0]
    expect(azersu.values[2]).toBe(0)
    expect(azersu.values[6]).toBeNull()
    expect(report.reportingMonths).toEqual([1, 2, 3, 4, 5, 6, 8, 9, 10, 11])
    expect(report.months[6]).toMatchObject({ month: 7, hasData: false, status: null })
    expect(report.months.slice(8, 11).map((month) => month.status)).toEqual(['approved', 'pending', 'pending'])
    expect(report.months[10].inProgress).toBe(true)
  })

  it('closes with ƏDV at 18% of each month and Yekun, as Titul does', () => {
    expect(report.vat).toEqual([30.6, 30.6, 21.6, 45, 30.6, 30.6, null, 30.6, 30.6, 30.6, 30.6, null])
    expect(report.vatTotal).toBe(311.4)
    expect(report.gross[3]).toBe(295)
    expect(report.grossTotal).toBe(2041.4)
  })

  it('narrows to one group', () => {
    const group = buildReport(2026, 'ayliq', ['qesebeler'])
    expect(shape(group)).toEqual([['Qəsəbələr', 1280, [['Balaxanı', 1280]]]])
    expect(group.total).toBe(1280)
  })

  it('compares with the year before over the months both have', () => {
    expect(compareTable(2026, 'ayliq')).toEqual({ previousYear: 2025, aligned: [1, 2, 3, 4, 5, 6, 8, 9, 10, 11], current: 1730, previous: 1500, delta: 230, pct: 230 / 1500 })
    expect(compareTable(2025, 'ayliq')).toMatchObject({ previousYear: null, previous: null, delta: null, pct: null })
    const pairs = tableMonthPairs(2026, 'ayliq')
    expect(pairs.map((pair) => pair.month)).toEqual([1, 2, 3, 4, 5, 6, 8, 9, 10, 11])
    expect(pairs[3]).toMatchObject({ month: 4, current: 250, previous: 150, delta: 100 })
  })
})

describe('the report: outside-monthly orders, plants apart', () => {
  it('leaves plants out of «Aylıqdan kənar» and puts them in their own table', () => {
    const outside = buildReport(2026, 'kenar')
    expect(shape(outside)).toEqual([['Qəsəbələr', 40, [['Balaxanı', 40]]], ['Azimzadə Vasif', 20, [['F.M', 20]]]])
    const plants = buildReport(2026, 'bitki')
    expect(shape(plants)).toEqual([['Azimzadə Vasif', 70, [['F.M', 70]]]])
    expect(plants.values[4]).toBe(70)
    expect(plants.values[0]).toBe(0)
  })

  it('adds the three tables up to «Hamısı»', () => {
    const tables = (['ayliq', 'kenar', 'bitki'] as const).map((id) => buildReport(2026, id).total)
    expect(tables).toEqual([1730, 60, 70])
    expect(buildReport(2026, 'hamisi').total).toBe(1860)
  })

  it('compares plants with plants a year before, and says what each month went on', () => {
    expect(compareTable(2026, 'bitki')).toMatchObject({ previous: 25, current: 70, delta: 45 })
    expect(compareTable(2026, 'kenar')).toMatchObject({ previous: 30, current: 60, delta: 30, pct: 1 })
    expect(explainMonths(2026, 'kenar')).toEqual([
      { month: 1, total: 20, parts: [{ id: 'r1--m', name: 'Ləvazimat', root: 'Təmizlik', amount: 20, share: 1 }], rest: { amount: 0, count: 0 } },
      { month: 5, total: 40, parts: [{ id: 'r1--m', name: 'Ləvazimat', root: 'Təmizlik', amount: 40, share: 1 }], rest: { amount: 0, count: 0 } },
    ])
    expect(explainMonths(2026, 'bitki')).toEqual([
      { month: 5, total: 70, parts: [{ id: 'yasilliq--bitkiler--movsumi-guller', name: 'Mövsümi güllər', root: null, amount: 70, share: 1 }], rest: { amount: 0, count: 0 } },
    ])
  })

  it('reads several groups at once, each with its subtotal, and adds them up to the chosen whole', () => {
    const chosen = buildReport(2026, 'hamisi', ['qesebeler', 'vasif'])
    expect(shape(chosen)).toEqual([['Qəsəbələr', 1320, [['Balaxanı', 1320]]], ['Azimzadə Vasif', 90, [['F.M', 90]]]])
    expect(chosen.total).toBe(1410)
    expect(chosen.vatTotal).toBe(253.8)
    // Against the year before, both sides over the same groups: the sum of each group's own comparison.
    const both = compareTable(2026, 'hamisi', ['qesebeler', 'vasif'])
    const each = (['qesebeler', 'vasif'] as const).map((id) => compareTable(2026, 'hamisi', [id]))
    expect(both.current).toBe(1410)
    expect(both.previous).toBe(each[0].previous! + each[1].previous!)
    expect(both.previous).toBe(1055)
    // Every group chosen is the whole table.
    expect(buildReport(2026, 'hamisi', ['qesebeler', 'quliyev-rehman', 'vasif', 'diger']).total).toBe(buildReport(2026, 'hamisi').total)
  })

  it('reads the table from the address, the monthly orders by default', () => {
    expect([null, 'kenar', 'bitki', 'hamisi', 'nese'].map(readReportTable)).toEqual(['ayliq', 'kenar', 'bitki', 'hamisi', 'ayliq'])
  })
})
