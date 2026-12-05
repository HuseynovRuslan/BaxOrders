import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { categories, LAST_MONTH_WITH_DATA, linesOfEveryYear, sites, YEAR, type Line, type Product } from '../data/model'
import { money, moneyParts, monthName, monthNames } from '../lib/format'
import { callApi, ChangeLines, ErrorBox, KeyField, keyRequired, OutcomeBox, ReopenButton, type Changes } from './ImportButton'
import { Busy } from './loading'
import { Select } from './Select'
import { SuggestField } from './SuggestField'

/**
 * One edit in «Mallar» (owner, 2026-10-28): a product's price from a month of the year on screen on (the later years
 * too), its name or category, the product taken out, or a new one — with, if wanted, its first order line in that year. As with the workbook, the server checks it first and says
 * what would change («Yoxla»); nothing changes until «Təsdiq et», and «Geri qaytar» in «Excel yüklə» takes it back.
 */

export interface ProductRow {
  product: Product
  path: string
  lines: Line[]
  amount: number
  /** The units its order lines are in: a price is for one of them. */
  units: string[]
  /** Its price in the latest month it was ordered (a range when the lines differ), in that month's unit. */
  latest: { month: number; low: number; high: number; unit: string } | null
}

export type CatalogTask = { kind: 'price' | 'edit' | 'delete'; row: ProductRow } | { kind: 'add' }

export const pathOf = (leafId: string) => (categories.get(leafId)?.path ?? []).map((id) => categories.get(id)!.name).join(' › ')
/** A unit price keeps its qəpik: «0,91». */
export const unitPrice = (value: number) => { const parts = moneyParts(value); return `${parts.whole},${parts.cents}` }

export function priceText(row: ProductRow) {
  if (row.latest) {
    const { low, high, unit } = row.latest
    return `${low === high ? unitPrice(low) : `${unitPrice(low)}–${unitPrice(high)}`} ₼ / ${unit}`
  }
  return row.product.price !== undefined ? `${unitPrice(row.product.price)} ₼ / ${row.product.unit}` : '—'
}

interface Picked { root: string; mid: string; leaf: string }

const byName = (left: { name: string }, right: { name: string }) => left.name.localeCompare(right.name, 'az')
const level = (n: number, parent?: string) => [...categories.values()].filter((item) => item.level === n && (parent === undefined || item.parentId === parent)).sort(byName)

/**
 * Ana → Orta → Alt as three lists, each narrowed by the one before. Its labels follow where it stands: the quiet small
 * ones of a filter bar, or a form's own.
 */
export function CategoryPicker({ value, onChange, allowAll = false, labels = 'form', className = '' }: {
  value: Picked
  onChange: (next: Picked) => void
  allowAll?: boolean
  labels?: 'filter' | 'form'
  className?: string
}) {
  const empty = { value: '', label: allowAll ? 'Hamısı' : 'Seçin…' }
  const choices = (items: { id: string; name: string }[]) => [empty, ...items.map((item) => ({ value: item.id, label: item.name }))]
  const box = labels === 'filter' ? 'flex min-w-0 flex-col gap-1.5 text-xs font-semibold text-muted' : 'flex min-w-0 flex-col gap-1.5 text-sm font-semibold'
  return (
    <div className={`grid gap-3 sm:grid-cols-3 ${className}`}>
      <div className={box}>
        Ana kateqoriya
        <Select label="Ana kateqoriya" value={value.root} options={choices(level(1))} onChange={(root) => onChange({ root, mid: '', leaf: '' })} className="w-full" />
      </div>
      <div className={box}>
        Orta kateqoriya
        <Select label="Orta kateqoriya" value={value.mid} disabled={!value.root} options={choices(value.root ? level(2, value.root) : [])} onChange={(mid) => onChange({ ...value, mid, leaf: '' })} className="w-full" />
      </div>
      <div className={box}>
        Alt kateqoriya
        <Select label="Alt kateqoriya" value={value.leaf} disabled={!value.mid} options={choices(value.mid ? level(3, value.mid) : [])} onChange={(leaf) => onChange({ ...value, leaf })} className="w-full" />
      </div>
    </div>
  )
}

type Status =
  | { kind: 'idle' }
  | { kind: 'busy'; step: 'check' | 'apply' }
  | { kind: 'error'; message: string; details: string[] }
  | { kind: 'checked'; base: string; summary: string[]; changes: Changes }
  | { kind: 'done'; summary: string[]; changes: Changes }

const titles = { price: 'Qiyməti dəyiş', edit: 'Malı düzəlt', delete: 'Malı sil', add: 'Mal əlavə et' } as const
const units = [...new Set(linesOfEveryYear.map((line) => line.unit))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'az'))
const number = (value: string) => Number(value.replace(/\s/g, '').replace(',', '.'))

export function CatalogDialog({ task, keyValue, onKey, onClose }: { task: CatalogTask; keyValue: string; onKey: (value: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const row = task.kind === 'add' ? null : task.row
  const product = row?.product

  const [price, setPrice] = useState(row?.latest ? unitPrice(row.latest.high) : product?.price !== undefined ? unitPrice(product.price) : '')
  const [fromMonth, setFromMonth] = useState(LAST_MONTH_WITH_DATA)
  const [unit, setUnit] = useState(row?.latest?.unit ?? row?.units[0] ?? product?.unit ?? '')
  const [name, setName] = useState(product?.name ?? '')
  const [picked, setPicked] = useState<Picked>({ root: product?.rootId ?? '', mid: product?.midId ?? '', leaf: product?.leafId ?? '' })
  const [newUnit, setNewUnit] = useState('ədəd')
  const [line, setLine] = useState({ siteId: '', month: String(LAST_MONTH_WITH_DATA), qty: '', kind: 'monthly' })
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const busy = status.kind === 'busy'
  // A check holds for what it was made with: any change, and it is made again.
  const reset = () => setStatus({ kind: 'idle' })
  const change = <T,>(set: (value: T) => void) => (value: T) => { set(value); reset() }

  const priceOk = Number.isFinite(number(price)) && price.trim() !== '' && number(price) >= 0
  const lineOk = !line.siteId || (Number.isFinite(number(line.qty)) && number(line.qty) > 0)
  const ready = (!keyRequired || Boolean(keyValue)) && {
    price: priceOk,
    edit: Boolean(name.trim()) && Boolean(picked.leaf),
    delete: true,
    add: Boolean(name.trim()) && Boolean(picked.leaf) && Boolean(newUnit.trim()) && priceOk && lineOk,
  }[task.kind]

  function body() {
    switch (task.kind) {
      case 'price': return { op: 'price', productId: product!.id, price: number(price), fromMonth, fromYear: YEAR, unit }
      case 'edit': return { op: 'edit', productId: product!.id, name: name.trim(), leafId: picked.leaf }
      case 'delete': return { op: 'delete', productId: product!.id }
      case 'add': return {
        op: 'add', name: name.trim(), leafId: picked.leaf, unit: newUnit.trim(), price: number(price),
        line: line.siteId ? { siteId: line.siteId, year: YEAR, month: Number(line.month), qty: number(line.qty), kind: line.kind } : undefined,
      }
    }
  }

  async function call(step: 'check' | 'apply', base?: string) {
    setStatus({ kind: 'busy', step })
    const result = await callApi('catalog', step, keyValue, { base, body: JSON.stringify(body()), headers: { 'Content-Type': 'application/json' } })
    if (!result.ok) return setStatus({ kind: 'error', message: result.message, details: result.details })
    const answer = result.body as { base: string; summary: string[]; changes: Changes }
    setStatus(step === 'check' ? { kind: 'checked', base: answer.base, summary: answer.summary, changes: answer.changes } : { kind: 'done', summary: answer.summary, changes: answer.changes })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !ready) return
    if (status.kind === 'checked') void call('apply', status.base)
    else void call('check')
  }

  // Every text field is drawn as the dialog's dropdowns are (select.css), so the form reads as one set.
  const field = 'dd-field w-full'
  const monthChoices = monthNames.map((month, index) => ({ value: String(index + 1), label: `${month} ${YEAR}` }))
  const label = 'flex min-w-0 flex-col gap-1.5 text-sm font-semibold'
  const editing = status.kind !== 'checked' && status.kind !== 'done'
  const confirm = { price: 'Təsdiq et', edit: 'Təsdiq et', delete: 'Təsdiq et və sil', add: 'Təsdiq et və əlavə et' }[task.kind]

  return (
    <dialog
      ref={dialog}
      aria-labelledby="catalog-title"
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(38rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-line bg-paper p-0 text-ink shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45)] backdrop:bg-[rgb(6_14_24/0.55)]"
    >
      <form onSubmit={submit} className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="catalog-title" className="text-lg font-bold leading-snug">{titles[task.kind]}</h2>
            {row && <p className="mt-0.5 break-words text-sm text-ink-2"><b className="text-ink">{row.product.name}</b> · {row.path}</p>}
          </div>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Bağla" className="-mr-2 -mt-1 grid size-9 shrink-0 place-items-center rounded-md text-muted hover:bg-stone-2 hover:text-ink">
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        {editing && task.kind === 'price' && row && (
          <>
            <p className="text-sm text-ink-2">
              İndiki qiymət: <b className="text-ink">{priceText(row)}</b>{row.latest ? ` (${monthName(row.latest.month)} ${YEAR})` : ''}. Seçilən aydan sonrakı bütün aylarda, sonrakı illər də daxil,
              bu malın sifariş sətirləri yeni qiymətlə hesablanır; Qala Bazadan pulsuz sətirlər pulsuz qalır.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className={label}>
                Yeni qiymət, ₼
                <input inputMode="decimal" required value={price} onChange={(event) => change(setPrice)(event.target.value)} className={field} />
              </label>
              <div className={label}>
                Hansı aydan
                <Select label="Hansı aydan" value={String(fromMonth)} options={monthChoices} onChange={(value) => change(setFromMonth)(Number(value))} className="w-full" />
              </div>
              {row.units.length > 1 && (
                <div className={label}>
                  Vahid
                  <Select label="Vahid" value={unit} options={row.units.map((item) => ({ value: item, label: item }))} onChange={change(setUnit)} className="w-full" />
                </div>
              )}
            </div>
          </>
        )}

        {editing && task.kind === 'edit' && (
          <>
            <label className={label}>
              Ad
              <input required value={name} onChange={(event) => change(setName)(event.target.value)} className={field} />
            </label>
            <CategoryPicker value={picked} onChange={change(setPicked)} />
          </>
        )}

        {editing && task.kind === 'delete' && row && (
          <p className="text-sm leading-relaxed text-ink-2">
            {row.lines.length
              ? <>Bu malın <b className="text-ink">{row.lines.length} sifariş sətri ({money(row.amount)})</b> da silinəcək və rəqəmlər azalacaq. Səhv yazılmış malsa, əvvəlcə «Düzəlt» ilə adını düzəltmək olar.</>
              : 'Bu malın sifariş sətri yoxdur: yalnız siyahıdan silinir, rəqəmlər dəyişmir.'}
          </p>
        )}

        {editing && task.kind === 'add' && (
          <>
            <label className={label}>
              Malın adı
              <input required value={name} onChange={(event) => change(setName)(event.target.value)} placeholder="məsələn: Mop palirovka 60 sm" className={field} />
            </label>
            <CategoryPicker value={picked} onChange={change(setPicked)} />
            <div className="grid gap-3 sm:grid-cols-2">
              {/* Any unit may be typed; those already in the orders are offered. */}
              <div className={label}>
                Vahid
                <SuggestField label="Vahid" required value={newUnit} suggestions={units} onChange={change(setNewUnit)} />
              </div>
              <label className={label}>
                Qiymət, ₼
                <input inputMode="decimal" required value={price} onChange={(event) => change(setPrice)(event.target.value)} className={field} />
              </label>
            </div>
            <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
              <legend className="px-1 text-sm font-semibold">Sifarişə də əlavə et <span className="font-normal text-muted">(könüllü)</span></legend>
              <p className="-mt-1 text-xs text-muted">Obyekt seçməsəniz, mal yalnız siyahıya düşür və rəqəmlər dəyişmir.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className={label}>
                  Obyekt
                  <Select
                    label="Obyekt"
                    value={line.siteId}
                    options={[{ value: '', label: '— əlavə etmə —' }, ...[...sites.values()].sort(byName).map((site) => ({ value: site.id, label: site.name }))]}
                    onChange={(siteId) => change(setLine)({ ...line, siteId })}
                    className="w-full"
                  />
                </div>
                <div className={label}>
                  Ay
                  <Select label="Ay" value={line.month} disabled={!line.siteId} options={monthChoices} onChange={(month) => change(setLine)({ ...line, month })} className="w-full" />
                </div>
                <label className={label}>
                  Miqdar
                  <input inputMode="decimal" disabled={!line.siteId} required={Boolean(line.siteId)} value={line.qty} onChange={(event) => change(setLine)({ ...line, qty: event.target.value })} className={field} />
                </label>
                <div className={label}>
                  Növ
                  <Select
                    label="Növ"
                    value={line.kind}
                    disabled={!line.siteId}
                    options={[{ value: 'monthly', label: 'Aylıq sifariş' }, { value: 'outside', label: 'Aylıqdan kənar' }]}
                    onChange={(kind) => change(setLine)({ ...line, kind })}
                    className="w-full"
                  />
                </div>
              </div>
            </fieldset>
          </>
        )}

        {editing && keyRequired && <KeyField value={keyValue} onChange={(value) => { onKey(value); reset() }} />}

        <div aria-live="polite">
          {status.kind === 'busy' && <Busy>{status.step === 'check' ? 'Yoxlanılır' : 'Yadda saxlanılır'}</Busy>}
          {status.kind === 'error' && <ErrorBox message={status.message} details={status.details} />}
          {(status.kind === 'checked' || status.kind === 'done') && (
            <OutcomeBox done={status.kind === 'done'} heading={status.kind === 'done' ? 'Yadda saxlandı: dəyişiklik hamı üçün keçərlidir.' : 'Yoxlandı — hələ heç nə dəyişməyib.'}>
              <ul className="space-y-0.5 text-ink">
                {status.summary.map((item) => <li key={item}>{item}</li>)}
              </ul>
              <ChangeLines changes={status.changes} done={status.kind === 'done'} />
            </OutcomeBox>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          {status.kind === 'done' ? (
            <ReopenButton />
          ) : (
            <>
              <button
                type="button"
                onClick={status.kind === 'checked' ? reset : () => dialog.current?.close()}
                disabled={busy}
                className="min-h-10 rounded-lg border border-line-2 px-4 text-sm font-semibold transition-colors hover:bg-stone-2 disabled:opacity-50"
              >
                {status.kind === 'checked' ? 'Geri' : 'Ləğv et'}
              </button>
              <button type="submit" disabled={busy || !ready} className={`min-h-10 rounded-lg px-4 text-sm font-semibold text-paper transition-opacity enabled:hover:opacity-90 disabled:opacity-50 ${task.kind === 'delete' && status.kind === 'checked' ? 'bg-up' : 'bg-ink'}`}>
                {status.kind === 'checked' || (status.kind === 'busy' && status.step === 'apply') ? confirm : 'Yoxla'}
              </button>
            </>
          )}
        </div>
      </form>
    </dialog>
  )
}
