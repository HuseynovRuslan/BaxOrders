import { afterAll, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { useFixture } from '../test/fixture'

/*
 * «Ötən ilin eyni ayı» on the year screens (owner, 2026-11-26), on the fixture: every month of 2026 against the same
 * month of 2025. November 2026: Alfa 120 + Beta 50 = 170 ₼; November 2025: Alfa 100 + Beta 50 = 150 ₼ — +20 ₼, +13,3 %.
 * 2025 has no year before it: nothing to compare, said so, never a year without figures named.
 */

useFixture()
const { appRoutes } = await import('../routes')
const { resolvePeriod, figure } = await import('../data/analysis')
const { computePivot, readAnalysis } = await import('../lib/pivot')

afterAll(() => vi.useRealTimers())

function open(path: string) {
  const router = createMemoryRouter(appRoutes(''), { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

describe('the same month a year before', () => {
  it('reads the month twelve before, never the month before', () => {
    const period = resolvePeriod(11, 'yoy')
    expect(period).toMatchObject({ basis: 'yoy', months: [-1], isAverage: false, unavailable: false, label: 'Noyabr 2025' })
    expect(figure(11, period, { kind: 'monthly' })).toMatchObject({ current: 170, comparison: 150, delta: 20 })
    // January against January, not against December.
    expect(resolvePeriod(1, 'yoy').months).toEqual([-11])
  })

  it('compares the analysis table’s latest month with the year before, whatever range is chosen', () => {
    const pivot = computePivot(readAnalysis(new URLSearchParams()), 'monthly', 'yoy')
    expect(pivot.comparisonMonths).toEqual([-1])
    expect(pivot.comparisonAmount).toBe(150)
  })

  it('is offered under «Müqayisə üçün» and kept in the address', async () => {
    const router = open('/2026')
    await screen.findByRole('heading', { level: 1, name: 'İllik icmal 2026' })
    await userEvent.click(screen.getByRole('combobox', { name: 'Müqayisə üçün' }))
    const list = await screen.findByRole('listbox', { name: 'Müqayisə üçün' })
    await userEvent.click(within(list).getAllByRole('option').find((option) => option.textContent === 'Ötən ilin eyni ayı')!)
    expect(new URLSearchParams(router.state.location.search).get('muq')).toBe('otenil')
    expect(screen.getByText(/Fərqlər ötən ilin eyni ayına görə/)).toBeInTheDocument()
  })

  it('shows a month against the same month a year before on its own page', async () => {
    open('/2026/11?muq=otenil')
    const label = await screen.findByText('Noyabr 2025', { selector: 'dt' })
    const card = label.closest('div')!
    expect(card).toHaveTextContent('150 ₼')
    expect(card).toHaveTextContent('bütün ayın sifarişləri')
  })

  it('says there is nothing a year before 2025, without naming a year with no figures', async () => {
    open('/2025/11?muq=otenil')
    expect(await screen.findByText('Ötən ilin eyni ayı üçün məlumat yoxdur.')).toBeInTheDocument()
    expect(screen.getByRole('main').textContent).not.toContain('2024')
  })
})
