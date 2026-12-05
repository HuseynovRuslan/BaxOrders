import { categories, products, sites, type ApprovalState, type Line } from '../data/model'
import type { Kind } from '../data/analysis'
import { groupName, groupOfSite, SITE_GROUPS, type SiteGroupId } from '../data/siteGroups'
import { hasMonth, isInProgress, linesIn, previousYearOf, statusOf } from './metrics'

/*
 * «Hesabat»: the order workbook's «Titul» sheet on the site (owner, 2026-12-04, «rəhbərlik istəyir site-da görsün»).
 * Titul is the year's report by object and month in three tables — monthly orders, outside-monthly orders without plants,
 * and plant orders — each closed by «Cəmi», «ƏDV» and «Yekun». Here every table is worked out from the order lines, so
 * it follows every upload and needs no second hand-kept sheet. Checked against Titul of v16 (2026): monthly orders equal it
 * object by object from April to November; the plant table equals it every month but September (Parlament 4.195 ₼ there,
 * 4.035 ₼ in the lines). The owner chose (2026-12-04):
 *
 * - every object, grouped by «Obyekt qrupu» with each group's subtotal (Titul has 25 of them; the site's other totals
 *   have all, and the report must agree with them);
 * - H.Ə.M in one row and Nurəli's electrical orders under their own objects, as the main sheet has them: Titul's two
 *   H.Ə.M rows and its «Elektrik sifarişləri (Nurəli)» row come from the workbook's «Cavabdeh şəxs», which the import
 *   does not keep.
 *
 * The figures follow the prototype's rules (the baxorders-analytics skill): sums of line amounts; a year's reporting
 * months are those with a monthly package, and outside-monthly orders are read within them; a month without figures is
 * null, never 0; two years are compared over the months both have.
 */

/** Titul's «Bitki sifarişləri»: outside-monthly lines whose product is under «Yaşıllıq › Bitkilər». */
export const PLANT_CATEGORY_ID = 'yasilliq--bitkiler'

/** Titul's «ƏDV»: 18% of «Cəmi» in every month of all three of its tables (v16). The order lines are without it. */
export const VAT_RATE = 0.18

export type ReportTableId = 'ayliq' | 'kenar' | 'bitki' | 'hamisi'

export interface ReportTable {
  id: ReportTableId
  /** In the address (`cedvel`); the monthly orders, the default, add nothing. */
  param: string
  label: string
  /** Titul's own heading for the table. */
  title: string
  /** What else is said of it on its card. */
  hint: string
  /** The order kind the year screens open it in. */
  kind: Kind
  matches: (line: Line) => boolean
}

const isPlant = (line: Line) => products.get(line.productId)?.midId === PLANT_CATEGORY_ID

export const REPORT_TABLES: readonly ReportTable[] = [
  { id: 'ayliq', param: '', label: 'Aylıq sifarişlər', title: 'Aylıq sifarişlərin hesabatı', hint: 'Aylıq paket', kind: 'monthly', matches: (line) => line.type === 'monthly' },
  {
    id: 'kenar', param: 'kenar', label: 'Aylıqdan kənar', title: 'Aylıqdan kənar sifarişlərin hesabatı', hint: 'Bitkilər ayrıca cədvəldədir', kind: 'outside',
    matches: (line) => line.type === 'outside' && !isPlant(line),
  },
  {
    id: 'bitki', param: 'bitki', label: 'Bitki sifarişləri', title: 'Bitki sifarişlərinin hesabatı', hint: 'Yaşıllıq › Bitkilər', kind: 'outside',
    matches: (line) => line.type === 'outside' && isPlant(line),
  },
  { id: 'hamisi', param: 'hamisi', label: 'Hamısı', title: 'Bütün sifarişlərin hesabatı', hint: 'Üç cədvəl birlikdə', kind: 'all', matches: () => true },
]

export const reportTable = (id: ReportTableId): ReportTable => REPORT_TABLES.find((table) => table.id === id)!

/** A table from the address: a known one, or the monthly orders. */
export const readReportTable = (value: string | null): ReportTableId => REPORT_TABLES.find((table) => table.param && table.param === value)?.id ?? 'ayliq'

const round2 = (value: number) => Math.round(value * 100) / 100
const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1)

/**
 * Groups of objects to read: none is every object. The owner may choose several at once (2026-12-05); a group's objects
 * are an explicit list (`siteGroups.ts`), so the chosen groups never share an object and their sum is the table's.
 */
export type GroupChoice = readonly SiteGroupId[]

const inGroups = (siteId: string, groupIds: GroupChoice) => groupIds.length === 0 || groupIds.includes(groupOfSite(siteId))

/** The month's lines of one table, narrowed to the chosen groups of objects. */
function tableLines(year: number, month: number, table: ReportTable, groupIds: GroupChoice): Line[] {
  if (!hasMonth(year, month)) return []
  return linesIn(year, month, { kind: 'all' }).filter((line) => table.matches(line) && inGroups(line.siteId, groupIds))
}

const sumOf = (lines: readonly Line[]) => round2(lines.reduce((total, line) => total + line.amount, 0))

/** One table over some months of a year. */
export function tableAmount(year: number, months: readonly number[], tableId: ReportTableId, groupIds: GroupChoice = []): number {
  const table = reportTable(tableId)
  return round2(months.reduce((total, month) => total + sumOf(tableLines(year, month, table, groupIds)), 0))
}

/* ---- The table ------------------------------------------------------------------------------------------------------ */

export interface ReportMonth {
  month: number
  /** The year has a monthly package for it; without one the column is «məlumat yoxdur», never zeros. */
  hasData: boolean
  /** The monthly package's approval; null without figures. */
  status: ApprovalState | null
  inProgress: boolean
}

/** Twelve months, January first: null where the year has no figures for the month. */
export type MonthValues = (number | null)[]

export interface ReportRow {
  id: string
  name: string
  values: MonthValues
  total: number
}

export interface ReportGroup {
  id: SiteGroupId
  name: string
  rows: ReportRow[]
  values: MonthValues
  total: number
}

export interface Report {
  year: number
  table: ReportTable
  months: ReportMonth[]
  /** The groups with an object in the table, in the order of «Obyekt qrupu»; each one's objects largest first. */
  groups: ReportGroup[]
  /** «Cəmi»: the table's months. */
  values: MonthValues
  total: number
  /** «ƏDV»: `VAT_RATE` of each month's «Cəmi»; its total adds the months, as Titul's does. */
  vat: MonthValues
  vatTotal: number
  /** «Yekun»: «Cəmi» and «ƏDV». */
  gross: MonthValues
  grossTotal: number
  /** The months the year has figures for. */
  reportingMonths: number[]
  objectCount: number
}

const add = (values: readonly (number | null)[]) => round2(values.reduce<number>((total, value) => total + (value ?? 0), 0))

/**
 * The year's table, object by month. An object is in it when it has a line of the table in the year — a free line from
 * the internal store as well; in a month with figures and no line of its own it shows a real 0.
 */
export function buildReport(year: number, tableId: ReportTableId, groupIds: GroupChoice = []): Report {
  const table = reportTable(tableId)
  const months: ReportMonth[] = MONTHS.map((month) => {
    const hasData = hasMonth(year, month)
    return { month, hasData, status: hasData ? statusOf(year, month) : null, inProgress: hasData && isInProgress(year, month) }
  })
  const bySite = new Map<string, number[]>()
  for (const month of MONTHS) {
    for (const line of tableLines(year, month, table, groupIds)) {
      let values = bySite.get(line.siteId)
      if (!values) bySite.set(line.siteId, (values = MONTHS.map(() => 0)))
      values[month - 1] += line.amount
    }
  }
  const shape = (values: readonly number[]): MonthValues => values.map((value, index) => (months[index].hasData ? round2(value) : null))

  const groups: ReportGroup[] = []
  for (const group of SITE_GROUPS) {
    if (groupIds.length > 0 && !groupIds.includes(group.id)) continue
    const rows = [...bySite]
      .filter(([siteId]) => groupOfSite(siteId) === group.id)
      .map(([siteId, values]): ReportRow => {
        const shaped = shape(values)
        return { id: siteId, name: sites.get(siteId)?.name ?? siteId, values: shaped, total: add(shaped) }
      })
      .sort((left, right) => right.total - left.total || left.name.localeCompare(right.name, 'az'))
    if (rows.length === 0) continue
    const values = shape(MONTHS.map((_, index) => rows.reduce((total, row) => total + (row.values[index] ?? 0), 0)))
    groups.push({ id: group.id, name: groupName(group.id), rows, values, total: add(values) })
  }

  const values = shape(MONTHS.map((_, index) => groups.reduce((total, group) => total + (group.values[index] ?? 0), 0)))
  const vat = values.map((value) => (value === null ? null : round2(value * VAT_RATE)))
  const gross = values.map((value, index) => (value === null ? null : round2(value + vat[index]!)))
  const total = add(values)
  const vatTotal = add(vat)
  return {
    year,
    table,
    months,
    groups,
    values,
    total,
    vat,
    vatTotal,
    gross,
    grossTotal: round2(total + vatTotal),
    reportingMonths: months.filter((month) => month.hasData).map((month) => month.month),
    objectCount: groups.reduce((count, group) => count + group.rows.length, 0),
  }
}

/* ---- Against the year before ---------------------------------------------------------------------------------------- */

export interface TableComparison {
  previousYear: number | null
  /** The focus year's months both years have: the only ones compared. */
  aligned: number[]
  /** The focus year over `aligned`. */
  current: number
  /** The year before over `aligned`; null without it. */
  previous: number | null
  delta: number | null
  /** Null where `previous` is 0 or missing. */
  pct: number | null
}

export function compareTable(year: number, tableId: ReportTableId, groupIds: GroupChoice = []): TableComparison {
  const previousYear = previousYearOf(year)
  const months = MONTHS.filter((month) => hasMonth(year, month))
  const aligned = previousYear === null ? [] : months.filter((month) => hasMonth(previousYear, month))
  const current = tableAmount(year, aligned, tableId, groupIds)
  const previous = previousYear === null || aligned.length === 0 ? null : tableAmount(previousYear, aligned, tableId, groupIds)
  const delta = previous === null ? null : round2(current - previous)
  return { previousYear, aligned, current, previous, delta, pct: previous ? (current - previous) / previous : null }
}

/** Each reporting month of the table against the same month of the year before: the chart's pairs (`MonthPair`). */
export function tableMonthPairs(year: number, tableId: ReportTableId, groupIds: GroupChoice = []) {
  const previousYear = previousYearOf(year)
  return MONTHS.filter((month) => hasMonth(year, month)).map((month) => {
    const current = tableAmount(year, [month], tableId, groupIds)
    const previous = previousYear !== null && hasMonth(previousYear, month) ? tableAmount(previousYear, [month], tableId, groupIds) : null
    const delta = previous === null ? null : round2(current - previous)
    return {
      month,
      current,
      previous,
      delta,
      pct: delta !== null && previous ? delta / previous : null,
      currentStatus: statusOf(year, month),
      previousStatus: previousYear === null ? null : statusOf(previousYear, month),
      inProgress: isInProgress(year, month),
    }
  })
}

/* ---- What each month went on ---------------------------------------------------------------------------------------- */

export interface MonthPart {
  id: string
  name: string
  /** The root category it sits under, for a sub-category's name. */
  root: string | null
  amount: number
  /** Of the month's table. */
  share: number
}

export interface MonthExplanation {
  month: number
  total: number
  parts: MonthPart[]
  /** What the rest of the month's categories add, and how many they are. */
  rest: { amount: number; count: number }
}

/**
 * Titul's «Aylıqdan kənar sifarişlərin açıqlaması», worked out instead of typed: for each month with orders, its largest
 * categories — middle categories («Yaşıllıq texnikası», «Fərdi mühafizə vasitələri»), or for plants the kind of plant —
 * largest first, and what the others add. A month without orders of the table is left out.
 */
export function explainMonths(year: number, tableId: ReportTableId, groupIds: GroupChoice = [], limit = 3): MonthExplanation[] {
  const table = reportTable(tableId)
  const keyOf = (line: Line) => {
    const product = products.get(line.productId)
    return (tableId === 'bitki' ? product?.leafId : product?.midId) ?? ''
  }
  return MONTHS.flatMap((month) => {
    const lines = tableLines(year, month, table, groupIds)
    const sums = new Map<string, number>()
    for (const line of lines) sums.set(keyOf(line), (sums.get(keyOf(line)) ?? 0) + line.amount)
    const total = sumOf(lines)
    if (total <= 0) return []
    const ranked = [...sums]
      .map(([id, amount]) => {
        const category = categories.get(id)
        const root = category && category.level > 1 && tableId !== 'bitki' ? categories.get(category.path[0])?.name ?? null : null
        return { id, name: category?.name ?? id, root, amount: round2(amount), share: amount / total }
      })
      .filter((part) => part.amount > 0)
      .sort((left, right) => right.amount - left.amount || left.name.localeCompare(right.name, 'az'))
    const parts = ranked.slice(0, limit)
    const others = ranked.slice(limit)
    return [{ month, total, parts, rest: { amount: round2(others.reduce((sum, part) => sum + part.amount, 0)), count: others.length } }]
  })
}
