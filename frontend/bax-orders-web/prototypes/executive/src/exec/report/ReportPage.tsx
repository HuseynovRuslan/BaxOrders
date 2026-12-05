import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  CalendarDays, ChevronDown, CircleCheck, Clock3, FileSpreadsheet, ListTree, MessageSquareText, PackagePlus, Sigma, Sprout, Users, type LucideIcon,
} from 'lucide-react'
import { YEARS } from '../../data/model'
import { groupName, groupsValue, presentGroups, readGroups, type SiteGroupId } from '../../data/siteGroups'
import { money, moneyParts, monthName, shortMonthNames } from '../../lib/format'
import { siteGroupParam } from '../../lib/links'
import { MultiSelect } from '../../ui/MultiSelect'
import { updatedText } from '../../lib/year'
import { hasYear, overviewLinks } from '../../overview/links'
import { approvalDrifts, latestYear, longRange, reportingYears, shortRange } from '../../overview/metrics'
import {
  buildReport, compareTable, explainMonths, readReportTable, REPORT_TABLES, reportTable, tableMonthPairs, VAT_RATE,
  type MonthExplanation, type MonthValues, type Report, type ReportTableId, type TableComparison,
} from '../../overview/report'
import { YoyChart } from '../home/YoyChart'
import { CardTitle, ChangeChip, EmptyNote, FilterSelect } from '../ui'

/*
 * «Hesabat» (owner, 2026-12-04): the order workbook's «Titul» sheet as management reads it — the year's report by object
 * and month in Titul's three tables (monthly orders, outside-monthly orders without plants, plant orders) and all three
 * together, each closed by «Cəmi», «ƏDV» and «Yekun». Worked out from the order lines (overview/report.ts), so it is the
 * same figures as every other screen. A page of its own beside the overview: one click from the sidebar, the year chosen
 * on it; the protected year screens are only linked to. Year, table and group of objects live in the address.
 */

const yearParam = 'il'
const tableParam = 'cedvel'

const tableIcons: Record<ReportTableId, LucideIcon> = { ayliq: CalendarDays, kenar: PackagePlus, bitki: Sprout, hamisi: Sigma }
/** What the chart's figures are. */
const chartNames: Record<ReportTableId, string> = {
  ayliq: 'Aylıq sifarişlər',
  kenar: 'Aylıqdan kənar, bitkilərsiz',
  bitki: 'Bitki sifarişləri',
  hamisi: 'Bütün sifarişlər',
}

export function ReportPage() {
  const [params, setParams] = useSearchParams()
  const years = reportingYears()
  const latest = years.at(-1) ?? latestYear()
  const asked = Number(params.get(yearParam))
  const year = years.includes(asked) ? asked : latest
  const tableId = readReportTable(params.get(tableParam))
  // Several groups may be chosen (owner, 2026-12-05); none is every object.
  const groupKey = readGroups(params.get(siteGroupParam)).join(',')
  const groupIds = useMemo(() => (groupKey ? (groupKey.split(',') as SiteGroupId[]) : []), [groupKey])

  const view = useMemo(() => {
    const cards = REPORT_TABLES.map((table) => ({ table, report: buildReport(year, table.id, groupIds), comparison: compareTable(year, table.id, groupIds) }))
    const report = cards.find((card) => card.table.id === tableId)!.report
    return { cards, report, pairs: tableMonthPairs(year, tableId, groupIds), explained: tableId === 'kenar' || tableId === 'bitki' ? explainMonths(year, tableId, groupIds) : [] }
  }, [year, tableId, groupIds])
  // Each group's amount in the chosen table, beside its name in the list: what choosing it would show.
  const whole = useMemo(() => buildReport(year, tableId), [year, tableId])

  // A new choice is a new reading of the same page: it replaces the entry and keeps the scroll.
  function write(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace: true, preventScrollReset: true })
  }

  if (YEARS.length === 0 || years.length === 0) {
    return (
      <>
        <Header year={null} />
        <EmptyNote title="Məlumat yoxdur">Excel kitabı yüklənəndən sonra hesabat burada görünəcək.</EmptyNote>
      </>
    )
  }

  const table = reportTable(tableId)
  const groupNames = groupIds.map(groupName)
  const groupAmount = (id: SiteGroupId) => {
    const total = whole.groups.find((group) => group.id === id)?.total ?? 0
    return total > 0 ? money(total) : 'sifariş yoxdur'
  }
  return (
    <>
      <Header
        year={year}
        months={view.cards[0].report}
        groups={groupNames}
        filters={(
          <>
            <FilterSelect
              icon={CalendarDays}
              label="İl"
              value={String(year)}
              options={[...years].reverse().map((item) => ({ value: String(item), label: String(item) }))}
              onChange={(value) => write({ [yearParam]: Number(value) === latest ? null : value })}
            />
            {presentGroups.length > 0 && (
              <span className="inline-flex min-w-0">
                <MultiSelect
                  icon={Users}
                  prefix="Obyekt qrupu:"
                  label="Obyekt qrupu"
                  allLabel="Bütün obyektlər"
                  allMeta={money(whole.total)}
                  values={groupIds}
                  options={presentGroups.map((group) => ({ value: group.id, label: group.name, meta: groupAmount(group.id) }))}
                  many={(count) => `${count} qrup`}
                  onChange={(values) => write({ [siteGroupParam]: groupsValue(values) })}
                  className="min-w-0 text-[15px]"
                />
              </span>
            )}
          </>
        )}
      />

      <TableTabs cards={view.cards} selected={tableId} year={year} onSelect={(id) => write({ [tableParam]: reportTable(id).param || null })} />

      <div id="report-panel" role="tabpanel" aria-labelledby={`report-tab-${tableId}`} className="flex flex-col gap-5">
        <YoyChart
          key={`${year}-${tableId}-${groupKey}`}
          pairs={view.pairs}
          focusYear={year}
          previousYear={view.cards[0].comparison.previousYear}
          kind={table.kind}
          title="Aylar üzrə"
          subtitle={`${chartNames[tableId]} · ƏDV-siz`}
        />
        <ReportTableCard report={view.report} groupNames={groupNames} />
        {view.explained.length > 0 && <Explanation tableId={tableId} year={year} months={view.explained} />}
        <Notes report={view.report} filtered={groupIds.length > 0} cards={view.cards} />
      </div>
    </>
  )
}

/* ---- Header ----------------------------------------------------------------------------------------------------------- */

function Header({ year, months, groups = [], filters }: { year: number | null; months?: Report; groups?: readonly string[]; filters?: ReactNode }) {
  const approved = months?.months.filter((month) => month.status === 'approved').map((month) => month.month) ?? []
  const pending = months?.months.filter((month) => month.status === 'pending').map((month) => month.month) ?? []
  return (
    <header className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
      <div className="min-w-0">
        <h1 id="page-title" tabIndex={-1} className="text-[32px] font-extrabold leading-[1.1] tracking-[-0.025em] outline-none sm:text-[40px]">
          Hesabat
        </h1>
        <p className="mt-1.5 text-lg text-(--x-ink-2)">
          {year === null ? 'Ərazilər və aylar üzrə sifarişlər' : <><span className="tnum font-bold text-(--x-ink)">{year}</span> · ərazilər və aylar üzrə sifarişlər</>}
          {groups.length > 0 && <> · <span className="font-semibold text-(--x-ink)">{groups.join(', ')}</span></>}
        </p>
        {year !== null && (approved.length > 0 || pending.length > 0) && (
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px]">
            <span className="font-bold">Aylıq paket:</span>
            {approved.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-(--x-ink-2)">
                <CircleCheck aria-hidden="true" className="size-4 text-(--x-ok)" strokeWidth={2.2} />
                {shortRange(approved)} təsdiqlənib
              </span>
            )}
            {pending.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-(--x-ink-2)">
                <Clock3 aria-hidden="true" className="size-4 text-(--x-amber)" strokeWidth={2.2} />
                {shortRange(pending)} təsdiq gözləyir
              </span>
            )}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-3 xl:items-end">
        <p className="flex items-center gap-2 text-[15px] text-(--x-ink-2)">
          <Clock3 aria-hidden="true" className="size-5" strokeWidth={2} />
          Yenilənib: <span className="font-semibold text-(--x-ink)">{updatedText}</span>
        </p>
        {filters && <div className="flex flex-wrap items-center gap-2.5 xl:justify-end">{filters}</div>}
      </div>
    </header>
  )
}

/* ---- The four tables, as cards to choose from --------------------------------------------------------------------------- */

interface TableCard { table: (typeof REPORT_TABLES)[number]; report: Report; comparison: TableComparison }

/**
 * Titul's three tables and all of them together, each a card with its «Cəmi», its «Yekun» and its change against the
 * same months of the year before; the chosen one is the table below. A tab list: arrow keys move between them.
 */
function TableTabs({ cards, selected, year, onSelect }: { cards: readonly TableCard[]; selected: ReportTableId; year: number; onSelect: (id: ReportTableId) => void }) {
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const moves: Record<string, number> = { ArrowRight: index + 1, ArrowLeft: index - 1, ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: cards.length - 1 }
    if (!(event.key in moves)) return
    event.preventDefault()
    const next = (moves[event.key] + cards.length) % cards.length
    tabs.current[next]?.focus()
    onSelect(cards[next].table.id)
  }
  return (
    <div role="tablist" aria-label="Cədvəllər" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(({ table, report, comparison }, index) => {
        const Icon = tableIcons[table.id]
        const chosen = table.id === selected
        return (
          <button
            key={table.id}
            ref={(element) => { tabs.current[index] = element }}
            type="button"
            role="tab"
            id={`report-tab-${table.id}`}
            aria-selected={chosen}
            aria-controls="report-panel"
            tabIndex={chosen ? 0 : -1}
            onKeyDown={(event) => onKeyDown(event, index)}
            onClick={() => onSelect(table.id)}
            className={`x-card relative flex min-w-0 flex-col overflow-hidden px-5 py-4 text-left transition-[border-color,box-shadow,transform] focus-visible:outline-offset-2 motion-reduce:transition-none sm:px-6 ${
              chosen ? 'border-(--x-focus) shadow-[0_0_0_1px_var(--x-focus),var(--x-shadow)]' : 'hover:-translate-y-px hover:border-(--x-line-2) motion-reduce:hover:translate-y-0'
            }`}
          >
            {chosen && <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-(--x-focus)" />}
            <span className="flex min-w-0 items-start gap-2.5">
              <Icon aria-hidden="true" className={`mt-0.5 size-5 shrink-0 ${chosen ? 'text-(--x-focus)' : 'text-(--x-ink-2)'}`} strokeWidth={2} />
              <span className="flex min-w-0 flex-col">
                <span className={`truncate text-[15px] font-bold ${chosen ? 'text-(--x-ink)' : 'text-(--x-ink-2)'}`}>{table.label}</span>
                <span className="truncate text-xs font-semibold text-(--x-muted)">{table.hint}</span>
              </span>
            </span>
            <span className="mt-2.5 flex min-h-11 items-center">
              <span className="tnum text-[30px] font-extrabold leading-none tracking-[-0.02em]">
                {moneyParts(Math.round(report.total)).whole}<span className="text-[0.62em] font-bold"> ₼</span>
              </span>
            </span>
            <span className="tnum mt-1.5 text-sm text-(--x-ink-2)">
              ƏDV ilə <span className="font-bold text-(--x-ink)">{money(report.grossTotal)}</span>
            </span>
            <span className="mt-2.5 flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1 border-t border-(--x-line) pt-2.5 text-[13px] text-(--x-muted)">
              <CardChange comparison={comparison} year={year} />
            </span>
          </button>
        )
      })}
    </div>
  )
}

function CardChange({ comparison, year }: { comparison: TableComparison; year: number }) {
  if (comparison.previousYear === null) return <>{YEARS[0] === year ? `${year} məlumatın ilk ilidir` : 'Əvvəlki ilin məlumatı yoxdur'}</>
  if (comparison.previous === null) return <>Bu aylar üçün əvvəlki ildə məlumat yoxdur</>
  const range = shortRange(comparison.aligned)
  return (
    <>
      <span title={`${range} ${year} ilə ${range} ${comparison.previousYear}: ${money(comparison.previous)} → ${money(comparison.current)}`}>
        <ChangeChip pct={comparison.pct} delta={comparison.delta} />
      </span>
      <span className="tnum">{comparison.previousYear}, {range}: {money(comparison.previous)}</span>
    </>
  )
}

/* ---- The table ---------------------------------------------------------------------------------------------------------- */

/**
 * Where the table scrolls, as «Ətraflı analiz» does it: one that fits the column reads in the page, its head row stuck to
 * the window; only a wider one gets a box of its own, scrolling both ways with its head row and first column in sight.
 */
function useTableBox() {
  const region = useRef<HTMLDivElement>(null)
  const table = useRef<HTMLTableElement>(null)
  const [boxed, setBoxed] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  useLayoutEffect(() => {
    const box = region.current
    const grid = table.current
    if (!box || !grid) return
    const measure = () => {
      const wide = box.clientWidth > 0 && grid.offsetWidth > box.clientWidth + 1
      setBoxed(wide)
      setScrolled(wide && box.scrollLeft > 1)
    }
    measure()
    box.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    resize?.observe(box)
    resize?.observe(grid)
    return () => {
      box.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
      resize?.disconnect()
    }
  }, [])
  return { region, table, boxed, scrolled }
}

/** A cell's figure: whole manats, «<1» for less than one; the heading says «₼». */
const cellText = (value: number) => (value > 0 && value < 0.5 ? '<1' : moneyParts(Math.round(value)).whole)

function ReportTableCard({ report, groupNames }: { report: Report; groupNames: readonly string[] }) {
  const { region, table, boxed, scrolled } = useTableBox()
  const [folded, setFolded] = useState<ReadonlySet<SiteGroupId>>(new Set())
  const grouped = report.groups.length > 1
  const allFolded = grouped && report.groups.every((group) => folded.has(group.id))
  const largest = Math.max(0, ...report.groups.flatMap((group) => group.rows.flatMap((row) => row.values.map((value) => value ?? 0))))
  const largestRow = Math.max(0, ...report.groups.flatMap((group) => group.rows.map((row) => row.total)))
  const kind = report.table.kind
  const top = boxed ? 'top-0' : 'top-14 xl:top-0'
  const stickLeft = `sticky left-0 z-[2] ${scrolled ? 'shadow-[10px_0_12px_-10px_rgb(0_0_0/0.35)]' : ''}`

  function toggle(id: SiteGroupId) {
    setFolded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (report.objectCount === 0) {
    return (
      <section aria-labelledby="report-table-title" className="x-card px-5 py-5 sm:px-6">
        <CardTitle id="report-table-title" icon={FileSpreadsheet}>{report.table.title} · {report.year}</CardTitle>
        <div className="mt-4"><EmptyNote title="Bu cədvəldə sifariş yoxdur">{report.year} ilində seçilmiş obyektlər üzrə bu növ sifariş tapılmadı.</EmptyNote></div>
      </section>
    )
  }

  const head = `${top} z-[3] bg-(--x-surface) border-b border-(--x-line-2)`
  return (
    <section aria-labelledby="report-table-title" className="x-card min-w-0 px-3 pb-3 pt-5 sm:px-4">
      <div className="px-2 sm:px-2">
        <CardTitle
          id="report-table-title"
          icon={FileSpreadsheet}
          aside={grouped ? (
            <button
              type="button"
              aria-pressed={allFolded}
              onClick={() => setFolded(allFolded ? new Set() : new Set(report.groups.map((group) => group.id)))}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-(--x-line-2) px-3 text-sm font-semibold hover:bg-(--x-band)"
            >
              <ListTree aria-hidden="true" className="size-4" />
              {allFolded ? 'Obyektləri göstər' : 'Yalnız qruplar'}
            </button>
          ) : undefined}
        >
          <span className="flex flex-col">
            <span>{report.table.title} · <span className="tnum">{report.year}</span></span>
            <span className="text-sm font-medium tracking-normal text-(--x-ink-2)">
              Ərazilər və aylar üzrə · {report.objectCount} obyekt{grouped ? `, ${report.groups.length} qrup` : ''} · manatla, ƏDV-siz
            </span>
          </span>
        </CardTitle>
      </div>

      <div
        ref={region}
        role={boxed ? 'region' : undefined}
        aria-label={boxed ? 'Hesabat cədvəli, sürüşdürülür' : undefined}
        tabIndex={boxed ? 0 : undefined}
        className={`relative mt-4 ${boxed ? 'max-h-[calc(100dvh-5.5rem)] overflow-auto overscroll-x-contain xl:max-h-[calc(100dvh-2rem)]' : ''}`}
      >
        <table ref={table} className="tnum w-full min-w-[1040px] border-separate border-spacing-0 text-[13px]">
          <caption className="sr-only">{report.table.title}, {report.year}: obyektlər və aylar üzrə, manatla, ƏDV-siz; sonda Cəmi, ƏDV və Yekun.</caption>
          <thead>
            <tr>
              <th scope="col" className={`${head} ${stickLeft} min-w-[190px] px-3 py-2 text-left text-[12.5px] font-bold uppercase tracking-[0.04em] text-(--x-muted)`}>Ərazi</th>
              {report.months.map((month) => (
                <th key={month.month} scope="col" className={`${head} sticky px-1.5 py-1.5 text-right align-bottom`}>
                  <MonthHead report={report} month={month} kind={kind} />
                </th>
              ))}
              <th scope="col" className={`${head} sticky px-3 py-2 text-right text-[12.5px] font-bold uppercase tracking-[0.04em] text-(--x-muted)`}>Toplam</th>
            </tr>
          </thead>
          {report.groups.map((group) => {
            const open = !folded.has(group.id)
            return (
              <tbody key={group.id}>
                {grouped && (
                  <tr>
                    <th scope="rowgroup" className={`${stickLeft} border-t border-(--x-line) bg-(--x-band) px-1.5 py-1.5 text-left`}>
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => toggle(group.id)}
                        className="flex min-h-8 w-full items-center gap-1.5 rounded-md px-1.5 text-left text-[13.5px] font-extrabold hover:bg-(--x-surface)/60"
                      >
                        <ChevronDown aria-hidden="true" className={`size-4 shrink-0 text-(--x-muted) transition-transform duration-200 motion-reduce:transition-none ${open ? '' : '-rotate-90'}`} strokeWidth={2.4} />
                        <span className="min-w-0 truncate">{group.name}</span>
                        <span className="shrink-0 font-semibold text-(--x-muted)">· {group.rows.length}</span>
                      </button>
                    </th>
                    <Cells values={group.values} cellClass="border-t border-(--x-line) bg-(--x-band) font-bold" />
                    <td className="border-t border-(--x-line) bg-(--x-band) px-3 py-1.5 text-right text-[13.5px] font-extrabold">{cellText(group.total)}</td>
                  </tr>
                )}
                {open && group.rows.map((row) => (
                  <tr key={row.id} className="group">
                    <th scope="row" className={`${stickLeft} border-t border-(--x-line)/70 bg-(--x-surface) px-3 py-1.5 text-left font-semibold group-hover:bg-(--x-band) ${grouped ? 'pl-8' : ''}`}>
                      {hasYear(report.year) ? (
                        <Link to={overviewLinks.siteYear(report.year, row.id, kind)} title={`${row.name}: ${report.year} paneli`} className="line-clamp-2 leading-snug underline-offset-4 hover:text-(--x-link) hover:underline">
                          {row.name}
                        </Link>
                      ) : <span className="line-clamp-2 leading-snug">{row.name}</span>}
                    </th>
                    <Cells values={row.values} cellClass="border-t border-(--x-line)/70" largest={largest} />
                    <td className="border-t border-(--x-line)/70 px-3 py-1.5 text-right font-bold group-hover:bg-(--x-band)">
                      {cellText(row.total)}
                      <span aria-hidden="true" className="mt-1 block h-[3px] overflow-hidden rounded-full bg-(--x-band)">
                        <span className="block h-full rounded-full bg-(--x-focus-year)/70" style={{ width: `${largestRow > 0 ? Math.max(2, (row.total / largestRow) * 100) : 0}%` }} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            )
          })}
          <tfoot>
            <FootRow label="Cəmi" values={report.values} total={report.total} stickLeft={stickLeft} cell="border-t-2 border-(--x-line-2) font-bold" />
            <FootRow label={`ƏDV (${Math.round(VAT_RATE * 100)}%)`} values={report.vat} total={report.vatTotal} stickLeft={stickLeft} cell="font-normal text-(--x-ink-2)" />
            <FootRow label="Yekun" values={report.gross} total={report.grossTotal} stickLeft={stickLeft} cell="border-t border-(--x-line-2) text-[13.5px] font-extrabold" ground="bg-(--x-band)" />
          </tfoot>
        </table>
      </div>
      {groupNames.length === 1 && <p className="mt-2 px-2 text-xs text-(--x-muted)">Yalnız «{groupNames[0]}» qrupunun obyektləri: Cəmi, ƏDV və Yekun da bu qrupundur.</p>}
      {groupNames.length > 1 && (
        <p className="mt-2 px-2 text-xs text-(--x-muted)">
          Yalnız seçilmiş {groupNames.length} qrupun obyektləri ({groupNames.join(', ')}): Cəmi, ƏDV və Yekun da bu qrupların cəmidir.
        </p>
      )}
    </section>
  )
}

/** A month's heading: its name, the way to the month's screen, and — for the monthly package — its approval. */
function MonthHead({ report, month, kind }: { report: Report; month: Report['months'][number]; kind: Report['table']['kind'] }) {
  const name = shortMonthNames[month.month - 1]
  const approval = kind === 'monthly' ? month.status : null
  const label = [monthName(month.month), !month.hasData ? 'məlumat yoxdur' : null, approval === 'approved' ? 'təsdiqlənib' : approval === 'pending' ? 'təsdiq gözləyir' : null, month.inProgress ? 'davam edir' : null]
    .filter(Boolean).join(', ')
  return (
    <span className="flex flex-col items-end gap-0.5">
      {month.hasData && hasYear(report.year) ? (
        <Link to={overviewLinks.month(report.year, month.month, kind)} aria-label={label} title={label} className="rounded px-0.5 text-[12.5px] font-bold uppercase tracking-[0.04em] text-(--x-ink-2) underline-offset-4 hover:text-(--x-link) hover:underline">
          {name}
        </Link>
      ) : (
        <span title={label} className="px-0.5 text-[12.5px] font-bold uppercase tracking-[0.04em] text-(--x-muted)/70">{name}<span className="sr-only">, məlumat yoxdur</span></span>
      )}
      <span aria-hidden="true" className="flex h-3.5 items-center gap-1 px-0.5">
        {approval === 'approved' && <CircleCheck className="size-3.5 text-(--x-ok)" strokeWidth={2.4} />}
        {approval === 'pending' && <Clock3 className="size-3.5 text-(--x-amber)" strokeWidth={2.4} />}
        {month.inProgress && <span className="text-[13px] font-extrabold leading-none text-(--x-focus-year-ink)">•</span>}
      </span>
    </span>
  )
}

/**
 * One row's twelve months: a real zero is a quiet «0», a month without figures a dash. An object's cell is tinted by its
 * size against the table's largest cell, on a square-root scale, so one very large month does not wash out the rest.
 */
function Cells({ values, cellClass, largest }: { values: MonthValues; cellClass: string; largest?: number }) {
  return (
    <>
      {values.map((value, index) => {
        const tint = largest && value && value > 0 ? Math.round(4 + 30 * Math.sqrt(Math.min(1, value / largest))) : 0
        return (
          <td
            key={index}
            className={`${cellClass} whitespace-nowrap px-1.5 py-1.5 text-right ${value === null || value === 0 ? 'text-(--x-muted)/70' : ''}`}
            style={tint ? { backgroundColor: `color-mix(in srgb, var(--x-focus-year) ${tint}%, transparent)` } : undefined}
          >
            {value === null ? <><span aria-hidden="true">—</span><span className="sr-only">məlumat yoxdur</span></> : cellText(value)}
          </td>
        )
      })}
    </>
  )
}

/** «Cəmi», «ƏDV», «Yekun»: `cell` styles every cell of the row (borders and grounds belong to cells in this table). */
function FootRow({ label, values, total, stickLeft, cell, ground = 'bg-(--x-surface)' }: {
  label: string
  values: MonthValues
  total: number
  stickLeft: string
  cell: string
  ground?: string
}) {
  return (
    <tr>
      <th scope="row" className={`${stickLeft} ${cell} ${ground} px-3 py-2 text-left`}>{label}</th>
      {values.map((value, index) => (
        <td key={index} className={`${cell} ${ground === 'bg-(--x-surface)' ? '' : ground} whitespace-nowrap px-1.5 py-2 text-right`}>
          {value === null ? <><span aria-hidden="true" className="text-(--x-muted)/70">—</span><span className="sr-only">məlumat yoxdur</span></> : cellText(value)}
        </td>
      ))}
      <td className={`${cell} ${ground === 'bg-(--x-surface)' ? '' : ground} whitespace-nowrap px-3 py-2 text-right`}>{cellText(total)}</td>
    </tr>
  )
}

/* ---- What each month went on ---------------------------------------------------------------------------------------------- */

/** Titul's «Aylıqdan kənar sifarişlərin açıqlaması», worked out from the lines instead of typed. */
function Explanation({ tableId, year, months }: { tableId: ReportTableId; year: number; months: readonly MonthExplanation[] }) {
  const plants = tableId === 'bitki'
  return (
    <section aria-labelledby="explain-title" className="x-card px-5 pb-5 pt-5 sm:px-6">
      <CardTitle id="explain-title" icon={MessageSquareText} aside={<span className="pt-1 text-sm font-semibold text-(--x-ink-2)">Məlumatdan hesablanır</span>}>
        <span className="flex flex-col">
          {plants ? 'Bitki sifarişlərinin açıqlaması' : 'Aylıqdan kənar sifarişlərin açıqlaması'}
          <span className="text-sm font-medium tracking-normal text-(--x-ink-2)">
            {plants ? 'Hər ay hansı bitkilər alınıb' : 'Hər ayın ən böyük xərcləri, orta kateqoriya üzrə'} · {year}
          </span>
        </span>
      </CardTitle>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {months.map((item) => (
          <li key={item.month} className="flex flex-col gap-2.5 rounded-xl border border-(--x-line) bg-(--x-surface-2) px-4 py-3.5">
            <p className="flex items-baseline justify-between gap-3">
              <span className="text-[15px] font-extrabold">{monthName(item.month)}</span>
              <span className="tnum text-[15px] font-bold">{money(item.total)}</span>
            </p>
            <ul className="flex flex-col gap-2">
              {item.parts.map((part) => (
                <li key={part.id} className="text-[13.5px]">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0">
                      <span className="font-semibold">{part.name}</span>
                      {part.root && <span className="text-(--x-muted)"> · {part.root}</span>}
                    </span>
                    <span className="tnum shrink-0 font-semibold text-(--x-ink-2)">{money(part.amount)}</span>
                  </span>
                  <span aria-hidden="true" className="mt-1 block h-1 overflow-hidden rounded-full bg-(--x-band)">
                    <span className="block h-full rounded-full bg-(--x-focus-year)/75" style={{ width: `${Math.max(2, part.share * 100)}%` }} />
                  </span>
                </li>
              ))}
            </ul>
            {item.rest.count > 0 && (
              <p className="tnum text-[12.5px] text-(--x-muted)">
                və daha {item.rest.count} {plants ? 'növ' : 'kateqoriya'}: {money(item.rest.amount)}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

/* ---- How to read it ---------------------------------------------------------------------------------------------------- */

function Notes({ report, filtered, cards }: { report: Report; filtered: boolean; cards: readonly TableCard[] }) {
  const { year, table } = report
  const missing = report.months.filter((month) => !month.hasData).map((month) => month.month)
  const running = report.months.find((month) => month.inProgress)?.month ?? null
  const approved = report.months.filter((month) => month.status === 'approved').map((month) => month.month)
  const pending = report.months.filter((month) => month.status === 'pending').map((month) => month.month)
  const drifts = table.id === 'ayliq' && !filtered ? approvalDrifts(year, approved) : []
  const totalOf = (id: ReportTableId) => cards.find((card) => card.table.id === id)!.report.total
  const items: ReactNode[] = [
    <>Məbləğlər ƏDV-siz göstərilir: ƏDV = Cəmi × {Math.round(VAT_RATE * 100)}%, Yekun = Cəmi + ƏDV — Excel-in «Titul» vərəqindəki kimi.</>,
  ]
  if (table.id === 'ayliq') {
    if (approved.length || pending.length) {
      items.push(<>Aylıq paket: {approved.length ? `${longRange(approved)} təsdiqlənib` : ''}{approved.length && pending.length ? '; ' : ''}{pending.length ? `${longRange(pending)} təsdiq gözləyir` : ''}.</>)
    }
    for (const drift of drifts) items.push(<>{monthName(drift.month)} təsdiqdən sonra dəyişib: {money(drift.approved)} → {money(drift.now)}.</>)
  }
  if (table.id === 'kenar') {
    items.push(<>Bitki sifarişləri (Yaşıllıq › Bitkilər) bu cədvəldə deyil, öz cədvəlindədir. İkisi birlikdə saytdakı «Aylıqdan kənar» cəmidir: <span className="tnum font-semibold">{money(totalOf('kenar') + totalOf('bitki'))}</span>.</>)
  }
  if (table.id === 'kenar' || table.id === 'bitki') items.push(<>Aylıqdan kənar sifarişlərin təsdiq qeydi yoxdur.</>)
  if (table.id === 'hamisi') items.push(<>Hamısı: aylıq, aylıqdan kənar və bitki cədvəllərinin cəmi — ümumi xərcdir, təsdiq ediləcək məbləğ deyil.</>)
  if (missing.length) items.push(<>{longRange(missing)}: {year} ilində məlumat yoxdur — sıfır deyil, boş göstərilir.</>)
  if (running !== null) items.push(<>{monthName(running)} {year} davam edir: məbləğ hələ arta bilər.</>)
  if (!filtered && report.groups.length > 1) items.push(<>Obyektlər «Obyekt qrupu» üzrə qruplaşdırılıb; heç bir qrupa aid olmayanlar «Digər obyektlər»dədir.</>)
  items.push(<>Titul-dan fərq: H.Ə.M bir sətirdir (Təmizlik və Yaşıllıq birlikdə), elektrik sifarişləri isə «Əsas» vərəqindəki kimi öz obyektlərindədir.</>)
  return (
    <section aria-label="Hesabatı necə oxumalı" className="-mt-1">
      <ul className="flex flex-col gap-1 text-[13px] leading-relaxed text-(--x-muted)">
        {items.map((item, index) => (
          <li key={index} className="flex gap-2"><span aria-hidden="true" className="mt-[9px] size-1 shrink-0 rounded-full bg-current opacity-70" /><span>{item}</span></li>
        ))}
      </ul>
    </section>
  )
}
