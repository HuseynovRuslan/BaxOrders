import { afterAll, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { buildFixture, useFixture } from '../../test/fixture'

/*
 * «Hesabat» on the fixture, its objects under ids the groups know (as in overview/report.test.ts): Balaxanı (Qəsəbələr)
 * 1.280 ₼ and Azərsu (Quliyev Rəhman) 450 ₼ of monthly orders in 2026, January–November but July; F.M (Azimzadə Vasif) 20 ₼
 * outside the package in January and 70 ₼ of plants in May; Balaxanı 40 ₼ outside in May.
 */

useFixture()
const data = buildFixture()
data.categories.push(
  { id: 'yasilliq--bitkiler', name: 'Bitkilər', level: 2, parentId: 'r2', path: ['r2', 'yasilliq--bitkiler'] },
  { id: 'yasilliq--bitkiler--gul', name: 'Mövsümi güllər', level: 3, parentId: 'yasilliq--bitkiler', path: ['r2', 'yasilliq--bitkiler', 'yasilliq--bitkiler--gul'] },
)
data.products.push({ id: 'p3', name: 'Qızılgül', unit: 'ədəd', leafId: 'yasilliq--bitkiler--gul', midId: 'yasilliq--bitkiler', rootId: 'r2' })
data.lines.push({ id: 'plant', type: 'outside', orderId: 'kenar-delta-2026-5', year: 2026, month: 5, siteId: 'delta', productId: 'p3', qty: 14, unit: 'ədəd', price: 5, amount: 70, supplier: 'Bağ' })
let text = JSON.stringify(data)
for (const [from, to] of Object.entries({ alfa: 'balaxani', beta: 'azersu', delta: 'f-m', gamma: 'qala-baza', Alfa: 'Balaxanı', Beta: 'Azərsu', Delta: 'F.M', Gamma: 'Qala baza' })) {
  text = text.replace(new RegExp(`\\b${from}\\b`, 'g'), to)
}
;(globalThis as { __BAX_DATA__?: unknown }).__BAX_DATA__ = JSON.parse(text)

const { appRoutes } = await import('../../routes')

afterAll(() => vi.useRealTimers())

async function open(path: string) {
  const router = createMemoryRouter(appRoutes(''), { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  const title = await screen.findByRole('heading', { level: 1, name: 'Hesabat' })
  await waitFor(() => expect(title).toHaveFocus())
  return router
}
const table = () => screen.getByRole('table')
const rowOf = (name: string) => within(table()).getByRole('rowheader', { name: new RegExp(name) }).closest('tr')!
const cellsOf = (name: string) => within(rowOf(name)).getAllByRole('cell').map((cell) => cell.textContent)

describe('«Hesabat»', () => {
  it('is in the sidebar beside «Ümumi baxış» and «İllər», and lit on its page', async () => {
    await open('/hesabat')
    const sidebar = screen.getAllByRole('navigation', { name: 'Bölmələr' })[0]
    const names = within(sidebar).getAllByRole('link').map((link) => link.textContent)
    expect(names.slice(0, 3)).toEqual(['Ümumi baxış', 'Hesabat', 'İllər'])
    expect(within(sidebar).getByRole('link', { name: 'Hesabat' })).toHaveAttribute('aria-current', 'page')
    expect(within(sidebar).queryByRole('link', { name: 'Müdiriyyət' })).not.toBeInTheDocument()
  })

  it('opens on the latest year’s monthly orders: objects by group, Cəmi, ƏDV and Yekun', async () => {
    await open('/hesabat')
    expect(screen.getByRole('tab', { name: /Aylıq sifarişlər/ })).toHaveAttribute('aria-selected', 'true')
    expect(within(table()).getByRole('rowheader', { name: /Qəsəbələr/ })).toBeInTheDocument()
    // January–June, July without figures, August–November, December without figures, and the year.
    expect(cellsOf('Balaxanı')).toEqual(['120', '120', '120', '200', '120', '120', '—məlumat yoxdur', '120', '120', '120', '120', '—məlumat yoxdur', '1.280'])
    // March has figures and Azərsu ordered nothing in it: a real zero.
    expect(cellsOf('Azərsu')[2]).toBe('0')
    expect(cellsOf('Cəmi').at(-1)).toBe('1.730')
    expect(cellsOf('ƏDV \\(18%\\)').at(-1)).toBe('311')
    expect(cellsOf('Yekun').at(-1)).toBe('2.041')
    expect(cellsOf('Yekun')[3]).toBe('295')
  })

  it('shows Titul’s other tables: outside-monthly without plants, plants apart, and all together', async () => {
    const router = await open('/hesabat')
    await userEvent.click(screen.getByRole('tab', { name: /^Aylıqdan kənar/ }))
    expect(router.state.location.search).toBe('?cedvel=kenar')
    expect(cellsOf('Cəmi').at(-1)).toBe('60')
    expect(screen.getByRole('heading', { level: 2, name: /Aylıqdan kənar sifarişlərin açıqlaması/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: /Bitki sifarişləri/ }))
    expect(cellsOf('F.M')).toContain('70')
    expect(cellsOf('Cəmi').at(-1)).toBe('70')
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: /Hamısı/ })).toHaveAttribute('aria-selected', 'true')
    expect(cellsOf('Cəmi').at(-1)).toBe('1.860')
  })

  it('narrows to a group of objects, and folds the groups to their subtotals', async () => {
    await open('/hesabat?obqrup=qesebeler')
    expect(within(table()).queryByRole('rowheader', { name: /Azərsu/ })).not.toBeInTheDocument()
    expect(cellsOf('Cəmi').at(-1)).toBe('1.280')
  })

  it('folds every group to its subtotal and back', async () => {
    await open('/hesabat')
    await userEvent.click(screen.getByRole('button', { name: 'Yalnız qruplar' }))
    expect(within(table()).queryByRole('rowheader', { name: /Balaxanı/ })).not.toBeInTheDocument()
    expect(within(table()).getByRole('button', { name: /Qəsəbələr/ })).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'Obyektləri göstər' }))
    expect(within(table()).getByRole('rowheader', { name: /Balaxanı/ })).toBeInTheDocument()
  })

  it('reads another year from the address and compares it with nothing before the first', async () => {
    await open('/hesabat?il=2025')
    expect(screen.getByRole('tab', { name: /Aylıq sifarişlər/ })).toHaveTextContent('2025 məlumatın ilk ilidir')
    expect(cellsOf('Cəmi').at(-1)).toBe('1.800')
  })
})
