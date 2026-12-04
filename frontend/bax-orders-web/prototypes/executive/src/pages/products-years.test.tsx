import { afterAll, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { buildFixture, FIXTURE_TODAY } from '../test/fixture'

/*
 * «Mallar» with more than one year (owner, 2026-11-26), on the fixture and three more products:
 * - a second «Bez», in kq, under Yaşıllıq — a name two products share — bought for 30 ₼ in May 2026;
 * - «Şlanq», bought only in 2025 (40 ₼);
 * - «Qayçı», 2 pieces at 5 ₼ in May 2025 and 2 at 6 ₼ in May 2026: its average price up 20 %.
 * The fixture's «Bez» (1.340 ₼ in 2026) and «Gübrə» (450 ₼) keep their price, 10 ₼, in both years.
 */

type Data = ReturnType<typeof buildFixture>

function withMoreProducts(): Data {
  const data = buildFixture()
  data.products.push(
    { id: 'p3', name: 'Bez', unit: 'kq', leafId: 'r2--m--l', midId: 'r2--m', rootId: 'r2' },
    { id: 'p4', name: 'Şlanq', unit: 'ədəd', leafId: 'r2--m--l', midId: 'r2--m', rootId: 'r2' },
    { id: 'p5', name: 'Qayçı', unit: 'ədəd', leafId: 'r1--m--l', midId: 'r1--m', rootId: 'r1' },
  )
  const add = (year: number, productId: string, qty: number, price: number, unit: string) => {
    const id = `x${data.lines.length + 1}`
    const orderId = `kenar-beta-${year}-5-${productId}`
    data.lines.push({ id, type: 'outside', orderId, year, month: 5, siteId: 'beta', productId, qty, unit, price, amount: qty * price, supplier: 'Cleanfix' })
    data.outsideRequests.push({ id: orderId, number: '', siteId: 'beta', year, month: 5, day: 0, reason: '', lineIds: [id] })
  }
  add(2026, 'p3', 3, 10, 'kq')
  add(2025, 'p4', 4, 10, 'ədəd')
  add(2025, 'p5', 2, 5, 'ədəd')
  add(2026, 'p5', 2, 6, 'ədəd')
  data.meta.lines = data.lines.length
  return data
}

vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(FIXTURE_TODAY)
;(globalThis as { __BAX_DATA__?: unknown }).__BAX_DATA__ = withMoreProducts()
vi.resetModules()
const { appRoutes } = await import('../routes')
const { priceHistory, priceChange } = await import('../data/priceHistory')

afterAll(() => vi.useRealTimers())

async function open(path = '/2026/mallar') {
  render(<RouterProvider router={createMemoryRouter(appRoutes(''), { initialEntries: [path] })} />)
  await screen.findByRole('heading', { level: 1, name: 'Mallar' })
  return screen.getByRole('region', { name: 'Mallar' })
}

const names = (table: HTMLElement) => within(table).queryAllByRole('rowheader').map((cell) => cell.querySelector('span')?.firstChild?.textContent)
const row = (table: HTMLElement, id: string) => table.querySelector<HTMLTableRowElement>(`tr[data-product="${id}"]`)!

async function choose(name: string, label: RegExp) {
  await userEvent.click(screen.getByRole('combobox', { name }))
  await userEvent.click(within(screen.getByRole('listbox', { name })).getByRole('option', { name: label }))
}

describe('«Mallar» over the years', () => {
  it('opens on the year’s products, largest amount first, and says how many were not bought', async () => {
    const table = await open()
    expect(names(table)).toEqual(['Bez', 'Gübrə', 'Bez', 'Qayçı'])
    expect(screen.getByText(/5 mal, onlardan 4 mal 2026 ilində alınıb/)).toBeInTheDocument()
    expect(screen.getByText(/1 mal 2026 ilində alınmayıb/)).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Sırala' })).toHaveTextContent('Məbləğ')

    await choose('Göstər', /^Hamısı/)
    expect(names(table)).toContain('Şlanq')
    expect(screen.getByText('5 mal tapıldı', { exact: false })).toBeInTheDocument()
  })

  it('reads each product’s average price against the year before, in the same unit only', async () => {
    const table = await open()
    const scissors = row(table, 'p5')
    expect(scissors).toHaveTextContent('+20,0%')
    expect(scissors).toHaveTextContent('5,00 ₼ → 6,00 ₼ / ədəd')
    expect(row(table, 'p2')).toHaveTextContent('0,0%')
    // Bought only this year: nothing to compare, said and not shown as a change.
    expect(row(table, 'p3')).toHaveTextContent('ötən il alınmayıb')

    expect(priceChange(priceHistory().get('p4'), 2026)).toBeNull()
  })

  it('shows a product’s price year by year on demand', async () => {
    const table = await open()
    const scissors = row(table, 'p5')
    await userEvent.click(within(scissors).getByText('Qiymət tarixçəsi (2 il)'))
    const years = within(scissors).getByRole('table')
    expect(within(years).getAllByRole('row').slice(1).map((item) => item.textContent)).toEqual([
      '20255,00 ₼ / ədəd2 ədəd10 ₼',
      '20266,00 ₼ / ədəd2 ədəd12 ₼',
    ])
  })

  it('puts the products that share a name side by side, to be checked', async () => {
    const table = await open()
    expect(within(row(table, 'p1')).getByText('eyni ad: 2')).toBeInTheDocument()
    await choose('Göstər', /^Eyni adlı mallar/)
    expect(names(table)).toEqual(['Bez', 'Bez'])
    expect(screen.getByRole('combobox', { name: 'Sırala' })).toBeDisabled()
    expect(screen.getByText(/kateqoriyası, vahidi və ya kodu fərqlidir/, { selector: 'p' })).toBeInTheDocument()
  })
})
