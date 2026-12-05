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

  it('chooses several groups at once, each with its subtotal, and «Bütün obyektlər» again', async () => {
    const router = await open('/hesabat?cedvel=hamisi')
    const control = screen.getByRole('combobox', { name: 'Obyekt qrupu' })
    expect(control).toHaveTextContent('Bütün obyektlər')
    await userEvent.click(control)
    const list = screen.getByRole('listbox', { name: 'Obyekt qrupu' })
    expect(list).toHaveAttribute('aria-multiselectable', 'true')
    // Each choice says what it holds in the table on screen; a group without its orders says so, not «0 ₼».
    const options = within(list).getAllByRole('option')
    expect(options.map((option) => option.textContent?.replace(/\s+/g, ' '))).toEqual([
      'Bütün obyektlər1.860 ₼', 'Qəsəbələr1.320 ₼', 'Quliyev Rəhman450 ₼', 'Azimzadə Vasif90 ₼', 'Digər obyektlərsifariş yoxdur',
    ])
    expect(options[0]).toHaveAttribute('aria-selected', 'true')

    await userEvent.click(within(list).getByRole('option', { name: /Qəsəbələr/ }))
    // The list stays open for the next tick.
    await userEvent.click(screen.getByRole('option', { name: /Azimzadə Vasif/ }))
    expect(router.state.location.search).toBe('?cedvel=hamisi&obqrup=qesebeler%2Cvasif')
    expect(control).toHaveTextContent('2 qrup')
    expect(screen.getByRole('option', { name: /Qəsəbələr/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('option', { name: /Bütün obyektlər/ })).toHaveAttribute('aria-selected', 'false')
    // Both groups with their subtotals, nothing of the others; the page says which groups it is.
    expect(within(table()).getByRole('button', { name: /Qəsəbələr/ })).toBeInTheDocument()
    expect(within(table()).getByRole('button', { name: /Azimzadə Vasif/ })).toBeInTheDocument()
    expect(within(table()).queryByRole('rowheader', { name: /Azərsu/ })).not.toBeInTheDocument()
    expect(cellsOf('Cəmi').at(-1)).toBe('1.410')
    expect(screen.getByRole('heading', { level: 1 }).nextElementSibling).toHaveTextContent('Qəsəbələr, Azimzadə Vasif')

    await userEvent.click(screen.getByRole('option', { name: /Bütün obyektlər/ }))
    expect(router.state.location.search).toBe('?cedvel=hamisi')
    expect(cellsOf('Cəmi').at(-1)).toBe('1.860')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('ticks groups from the keyboard and reads them from the address in their own order', async () => {
    const router = await open('/hesabat?obqrup=vasif,qesebeler,nese')
    const control = screen.getByRole('combobox', { name: 'Obyekt qrupu' })
    expect(control).toHaveTextContent('2 qrup')
    expect(control).toHaveAttribute('title', 'Qəsəbələr, Azimzadə Vasif')
    control.focus()
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown} ')
    // «Quliyev Rəhman» too: every group but «Digər obyektlər».
    expect(router.state.location.search).toBe('?obqrup=qesebeler%2Cquliyev-rehman%2Cvasif')
    expect(control).toHaveFocus()
    // The last one ticked is every group: every object again.
    await userEvent.keyboard('{End} ')
    expect(router.state.location.search).toBe('')
    expect(control).toHaveTextContent('Bütün obyektlər')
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
