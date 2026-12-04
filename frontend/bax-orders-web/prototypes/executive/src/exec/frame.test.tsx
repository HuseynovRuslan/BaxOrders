import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { useFixture } from '../test/fixture'

/*
 * The sidebar folded to a rail (owner, 2026-12-04). The fixture has the years 2025 and 2026.
 */

useFixture()
const { appRoutes } = await import('../routes')

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})
afterAll(() => vi.useRealTimers())

async function open(path: string, heading: string | RegExp) {
  const router = createMemoryRouter(appRoutes(''), { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  const title = await screen.findByRole('heading', { level: 1, name: heading })
  await waitFor(() => expect(title).toHaveFocus())
  return router
}

describe('the folded rail', () => {
  const rail = () => screen.getByRole('complementary', { name: 'Əsas naviqasiya' })

  it('keeps the years in their own tray on every screen, so nothing below them moves', async () => {
    window.localStorage.setItem('baxorders-sidebar', 'yığılıb')
    await open('/', 'İdarəetmə mərkəzi')
    const years = within(rail()).getByRole('list', { name: 'İllər' })
    expect(within(years).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/2026', '/2025'])
    expect(within(years).queryByRole('link', { current: true })).not.toBeInTheDocument()
    expect(within(rail()).getByRole('link', { name: 'Ümumi baxış' })).toHaveAttribute('aria-current', 'page')
  })

  it('lights the year on screen alone, and names every icon beside the rail', async () => {
    window.localStorage.setItem('baxorders-sidebar', 'yığılıb')
    await open('/2025', 'İllik icmal 2025')
    const lit = [...rail().querySelectorAll('a.bg-\\(--x-side-accent\\)')].map((element) => element.textContent)
    expect(lit).toEqual(['2025'])
    expect(within(rail()).getByRole('link', { name: '2025 · İllik icmal' })).toHaveAttribute('aria-current', 'page')
    expect(within(rail()).getByRole('link', { name: 'Müdiriyyət' })).toHaveAttribute('aria-current', 'true')
    const tips = [...rail().querySelectorAll('.x-rail-tip')].map((tip) => tip.textContent)
    expect(tips).toEqual(['Ümumi baxış', 'Müdiriyyət', '2026 · İllik icmal', '2025 · İllik icmal', 'Ərazilər xəritəsi', 'Mallar', 'Paneli aç', expect.stringMatching(/ mövzu$/)])
  })
})
