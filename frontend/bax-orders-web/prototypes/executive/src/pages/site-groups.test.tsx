import { afterAll, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { buildFixture, useFixture } from '../test/fixture'

/*
 * The group filter on the fixture (see test/fixture.ts), its objects under ids the groups know: Alfa is Balaxanı
 * (Qəsəbələr), Beta Azərsu (Quliyev Rəhman), Delta F.M (Azimzadə Vasif) and Gamma Qala baza (in no group: «Digər obyektlər»).
 *
 * Monthly orders of 2026, January–November but July: Balaxanı 120 a month and 200 in April, 1.280 ₼; Azərsu 50 but in
 * March, 450 ₼; together 1.730 ₼. F.M has one outside-monthly order, 20 ₼ in January; Balaxanı one, 40 ₼ in May.
 */

useFixture()
const ids = { alfa: 'balaxani', beta: 'azersu', delta: 'f-m', gamma: 'qala-baza' }
const names = { Alfa: 'Balaxanı', Beta: 'Azərsu', Delta: 'F.M', Gamma: 'Qala baza' }
let data = JSON.stringify(buildFixture())
for (const [from, to] of Object.entries({ ...ids, ...names })) data = data.replace(new RegExp(`\\b${from}\\b`, 'g'), to)
;(globalThis as { __BAX_DATA__?: unknown }).__BAX_DATA__ = JSON.parse(data)

const { appRoutes } = await import('../routes')
const { computePivot, facetOptions, readAnalysis } = await import('../lib/pivot')
const { filterOptions, readFilters, scopeOf, scopeTiles } = await import('../lib/year')

afterAll(() => vi.useRealTimers())

async function open(path: string, heading: string | RegExp) {
  const router = createMemoryRouter(appRoutes(''), { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  const title = await screen.findByRole('heading', { level: 1, name: heading })
  await waitFor(() => expect(title).toHaveFocus())
  return router
}
async function choose(name: string, option: string) {
  await userEvent.click(screen.getByRole('combobox', { name }))
  await userEvent.click(within(await screen.findByRole('listbox', { name })).getByRole('option', { name: option }))
}
const card = (name: RegExp) => within(screen.getByRole('group', { name: 'İlin göstəriciləri' })).getByRole('button', { name })
const filters = (query: string) => readFilters(new URLSearchParams(query))

describe('the group filter: the figures', () => {
  it('adds up to the whole, and narrows every month to the group’s own objects', () => {
    const groups = filterOptions(filters(''), 'monthly').siteGroups
    expect(groups.map((group) => [group.id, group.amount])).toEqual([['qesebeler', 1280], ['quliyev-rehman', 450], ['vasif', 0], ['diger', 0]])
    const amounts = (query: string) => scopeTiles(scopeOf(filters(query), 'monthly')).map((tile) => tile.amount)
    expect(amounts('obqrup=qesebeler')).toEqual([120, 120, 120, 200, 120, 120, null, 120, 120, 120, 120, null])
    expect(amounts('obqrup=quliyev-rehman')).toEqual([50, 50, 0, 50, 50, 50, null, 50, 50, 50, 50, null])
  })

  it('lists the objects of the group only, and drops an object of another one', () => {
    expect(filterOptions(filters('obqrup=qesebeler'), 'monthly').sites.map((site) => site.name)).toEqual(['Balaxanı'])
    expect(filters('obqrup=qesebeler&obyekt=balaxani')).toMatchObject({ siteGroup: 'qesebeler', site: 'balaxani' })
    expect(filters('obqrup=qesebeler&obyekt=azersu')).toMatchObject({ siteGroup: 'qesebeler', site: undefined })
    // «Abbasov Elmir» has no object in these figures: it is no choice.
    expect(filters('obqrup=elmir').siteGroup).toBeUndefined()
  })

  it('reads the same in «Ətraflı analiz», as a filter and as a direction', () => {
    const analysis = readAnalysis(new URLSearchParams('obqrup=qesebeler,vasif&setir=qrup&sutun=yox'))
    expect(analysis.facets.groups).toEqual(['qesebeler', 'vasif'])
    expect(computePivot(analysis, 'all', 'previous').rows.map((row) => [row.name, row.total])).toEqual([['Qəsəbələr', 1320], ['Azimzadə Vasif', 20]])
    expect(facetOptions(analysis, 'all').groups.map((group) => group.amount)).toEqual([1320, 450, 20, 0])
    expect(facetOptions(analysis, 'all').sites.map((site) => site.name)).toEqual(['Balaxanı', 'F.M'])
    expect(readAnalysis(new URLSearchParams('obqrup=vasif&obyekt=balaxani')).facets.sites).toEqual([])
  })
})

describe('the group filter: the screens', () => {
  it('narrows the year from the line of filters, names the group’s objects, and clears', async () => {
    const router = await open('/2026', 'İllik icmal 2026')
    expect(card(/^Aylıq sifarişlər/)).toHaveTextContent('1.730 ₼')
    await userEvent.click(screen.getByRole('combobox', { name: 'Obyekt qrupu' }))
    expect(within(await screen.findByRole('listbox', { name: 'Obyekt qrupu' })).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Hamısı', 'Qəsəbələr · 1.280 ₼', 'Quliyev Rəhman · 450 ₼', 'Azimzadə Vasif · bu filtrdə yoxdur', 'Digər obyektlər · bu filtrdə yoxdur',
    ])
    await userEvent.click(screen.getByRole('option', { name: 'Quliyev Rəhman · 450 ₼' }))
    expect(router.state.location.search).toBe('?obqrup=quliyev-rehman')
    expect(card(/^Aylıq sifarişlər/)).toHaveTextContent('450 ₼')
    expect(screen.getByText('Quliyev Rəhman, 1 obyekt:').parentElement).toHaveTextContent('Quliyev Rəhman, 1 obyekt: Azərsu.')
    expect(screen.getByText(/seçilmiş qrup, obyekt və ya kateqoriya ayrıca təsdiqlənmir/)).toBeInTheDocument()
    // The control itself shows the choice: no chip beside it, only the reset.
    expect(screen.queryByRole('list', { name: 'Aktiv filtrlər' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Hamısını sıfırla' }))
    expect(router.state.location.search).toBe('')
    expect(card(/^Aylıq sifarişlər/)).toHaveTextContent('1.730 ₼')
  })

  it('takes the chosen object off when another group is chosen, and keeps one that belongs to it', async () => {
    const router = await open('/2026?obyekt=balaxani', 'İllik icmal 2026')
    await choose('Obyekt qrupu', 'Qəsəbələr · 1.280 ₼')
    expect(router.state.location.search).toBe('?obyekt=balaxani&obqrup=qesebeler')
    await choose('Obyekt qrupu', 'Quliyev Rəhman · 450 ₼')
    expect(router.state.location.search).toBe('?obqrup=quliyev-rehman')
  })

  it('travels into the month and its categories, and the month says what its approval is for', async () => {
    const router = await open('/2026?obqrup=quliyev-rehman', 'İllik icmal 2026')
    const october = screen.getAllByRole('link', { name: 'Oktyabr 2026, aylıq sifarişlər: 50 ₼' })[0]
    expect(october).toHaveAttribute('href', '/2026/10?obqrup=quliyev-rehman')
    await userEvent.click(october)
    expect(await screen.findByRole('heading', { level: 1, name: /^Oktyabr/ })).toBeInTheDocument()
    expect(screen.getByText('Təsdiq ayın bütün aylıq sifarişlərinə aiddir.')).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Ana kateqoriya' })
    expect(within(table).getByRole('rowheader', { name: 'Cəmi' }).parentElement).toHaveTextContent('50 ₼')
    expect(within(table).queryByRole('link', { name: 'Təmizlik' })).not.toBeInTheDocument()
    await userEvent.click(within(table).getByRole('link', { name: 'Yaşıllıq' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Yaşıllıq' })).toBeInTheDocument()
    expect(router.state.location.search).toBe('?obqrup=quliyev-rehman')
    await userEvent.click(screen.getByRole('link', { name: 'bütün obyektlər üzrə bax' }))
    expect(router.state.location.search).toBe('')
  })

  it('opens «Ətraflı analiz» with the group, and comes back with it', async () => {
    await open('/2026?obqrup=qesebeler', 'İllik icmal 2026')
    await userEvent.click(screen.getByRole('link', { name: 'Ətraflı analiz' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Ətraflı analiz' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Qrup: Qəsəbələr filtrini sil' })).toBeInTheDocument()
    expect(document.querySelector('[data-figure="total"]')).toHaveTextContent('1.280 ₼')
    expect(screen.getAllByRole('link', { name: 'İllik icmal' })[0]).toHaveAttribute('href', '/2026?obqrup=qesebeler')
  })
})
