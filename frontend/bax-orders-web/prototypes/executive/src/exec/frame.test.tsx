import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { useFixture } from '../test/fixture'

/*
 * The frame's two narrow forms (owner, 2026-12-04): the sidebar folded to a rail, and on a phone the sections as a dock at
 * the bottom. The fixture has the years 2025 and 2026.
 */

useFixture()
const { appRoutes } = await import('../routes')

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  delete (window as { matchMedia?: unknown }).matchMedia
})
afterAll(() => vi.useRealTimers())

async function open(path: string, heading: string | RegExp) {
  const router = createMemoryRouter(appRoutes(''), { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  const title = await screen.findByRole('heading', { level: 1, name: heading })
  await waitFor(() => expect(title).toHaveFocus())
  return router
}

/** A window as narrow as a phone: every `max-width` query holds, nothing else does. */
function phone() {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('max-width'), media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

describe('the folded rail', () => {
  const rail = () => screen.getByRole('complementary', { name: 'Əsas naviqasiya' })

  it('opens and closes the years from «Müdiriyyət» itself, without leaving the page', async () => {
    window.localStorage.setItem('baxorders-sidebar', 'yığılıb')
    const router = await open('/', 'İdarəetmə mərkəzi')
    const toggle = within(rail()).getByRole('button', { name: 'Müdiriyyət' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(rail()).queryByRole('list', { name: 'İllər' })).not.toBeInTheDocument()
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(router.state.location.pathname).toBe('/')
    const years = within(rail()).getByRole('list', { name: 'İllər' })
    expect(within(years).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/2026', '/2025'])
    expect(within(years).queryByRole('link', { current: true })).not.toBeInTheDocument()
    expect(within(rail()).getByRole('link', { name: 'Ümumi baxış' })).toHaveAttribute('aria-current', 'page')
    await userEvent.click(toggle)
    expect(within(rail()).queryByRole('list', { name: 'İllər' })).not.toBeInTheDocument()
  })

  it('opens on a year screen and lights its year alone; closed, it lights «Müdiriyyət»; every icon is named beside the rail', async () => {
    window.localStorage.setItem('baxorders-sidebar', 'yığılıb')
    await open('/2025', 'İllik icmal 2025')
    const lit = [...rail().querySelectorAll('a.bg-\\(--x-side-accent\\)')].map((element) => element.textContent)
    expect(lit).toEqual(['2025'])
    expect(within(rail()).getByRole('link', { name: '2025 · İllik icmal' })).toHaveAttribute('aria-current', 'page')
    const toggle = within(rail()).getByRole('button', { name: 'Müdiriyyət' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveAttribute('aria-current', 'true')
    expect(toggle.className.split(' ')).not.toContain('bg-(--x-side-2)')
    const tips = [...rail().querySelectorAll('.x-rail-tip')].map((tip) => tip.textContent)
    expect(tips).toEqual(['Ümumi baxış', 'Müdiriyyət', '2026 · İllik icmal', '2025 · İllik icmal', 'Ərazilər xəritəsi', 'Mallar', 'Paneli aç', expect.stringMatching(/ mövzu$/)])
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle.className.split(' ')).toContain('bg-(--x-side-2)')
  })
})

describe('the dock on a phone', () => {
  it('takes the place of the menu, names the section the page is in, and goes from section to section', async () => {
    phone()
    const router = await open('/2026/10', /^Oktyabr/)
    expect(screen.queryByRole('button', { name: 'Menyunu aç' })).not.toBeInTheDocument()
    const dock = screen.getAllByRole('navigation', { name: 'Bölmələr' }).find((nav) => nav.querySelector('.x-dock'))!
    // On a month the year's section is current, but not the page: the capsule says where, the link goes up to the year.
    const here = within(dock).getByRole('link', { name: 'Müdiriyyət' })
    expect(here).toHaveAttribute('aria-current', 'true')
    expect(here).toHaveAttribute('href', '/2026')
    expect(within(dock).getAllByRole('link').map((link) => link.getAttribute('aria-label') ?? link.textContent)).toEqual(['Ümumi baxış', 'Müdiriyyət', 'Xəritə', 'Mallar'])
    await userEvent.click(within(dock).getByRole('link', { name: 'Mallar' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Mallar' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/2026/mallar')
    expect(within(dock).getByRole('link', { name: 'Mallar' })).toHaveAttribute('aria-current', 'page')
    // The theme stays within reach, in the top bar.
    expect(screen.getAllByRole('button', { name: / mövzuya keç$/ }).length).toBeGreaterThan(0)
  })
})
