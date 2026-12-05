import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { useFixture } from '../test/fixture'

/*
 * The steps outside Excel that wait on the server, against a stand-in for it that answers only when told: a month's
 * approval and an edit in «Mallar». Each says what it is doing beside the activity indicator, holds its buttons at their
 * own size and words, and takes both away with the answer, a refusal as much as a success.
 */

useFixture()
// The server's build has no import key (owner, 2026-10-28): only the Rəhbər's code is asked.
vi.stubEnv('VITE_IMPORT_KEY', 'off')
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) }
const { appRoutes } = await import('../routes')

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** The service's next answer, given when the test says. */
let reply: (response: Response) => void
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { reply = resolve })))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open(path: string, heading: string | RegExp) {
  render(<RouterProvider router={createMemoryRouter(appRoutes(''), { initialEntries: [path] })} />)
  await screen.findByRole('heading', { level: 1, name: heading })
}
const indicator = (dialog: HTMLElement) => dialog.querySelector('[data-activity]')

describe('a month’s approval while it is under way', () => {
  it('says «Təsdiqlənir» beside the indicator, holds both buttons as they are, and is done with the answer', async () => {
    // November 2026 waits for approval in the fixture.
    await open('/2026/11', /^Noyabr/)
    await userEvent.click(screen.getByRole('button', { name: 'Təsdiqlə' }))
    const dialog = screen.getByRole('dialog', { name: 'Noyabr 2026: aylıq sifarişləri təsdiqlə' })
    await userEvent.type(within(dialog).getByLabelText(/Rəhbər kodu/), '1111')
    const submit = within(dialog).getByRole('button', { name: 'Təsdiqlə' })
    const cancel = within(dialog).getByRole('button', { name: 'Ləğv et' })
    expect(indicator(dialog)).toBeNull()

    await userEvent.click(submit)
    const busy = within(dialog).getByText('Təsdiqlənir')
    expect(busy.querySelector('[data-activity]')).toHaveAttribute('aria-hidden', 'true')
    expect(busy.closest('[aria-live="polite"]')).not.toBeNull()
    expect(submit).toBeDisabled()
    expect(cancel).toBeDisabled()
    // The buttons keep their words and have nothing added: their size stays.
    expect(submit).toHaveTextContent(/^Təsdiqlə$/)
    expect(submit.querySelector('[data-activity]')).toBeNull()
    await userEvent.click(submit)
    expect(fetch).toHaveBeenCalledTimes(1)

    // A refusal: the indicator goes, the reason stays, and the code can be sent again.
    reply(answer({ error: 'Rəhbər kodu səhvdir.' }, 401))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Rəhbər kodu səhvdir.')
    expect(indicator(dialog)).toBeNull()
    expect(submit).toBeEnabled()

    await userEvent.click(submit)
    expect(within(dialog).getByText('Təsdiqlənir')).toBeInTheDocument()
    reply(answer({ ok: true, at: '2026-12-05T12:00+04:00', by: 'Rəhbər', amount: 100 }))
    expect(await within(dialog).findByText('Təsdiqləndi.')).toBeInTheDocument()
    expect(indicator(dialog)).toBeNull()
  })
})

describe('an edit in «Mallar» while it is under way', () => {
  it('says «Yoxlanılır», then «Yadda saxlanılır», beside the indicator, with the buttons held at their size', async () => {
    await open('/2026/mallar', 'Mallar')
    const row = within(screen.getByRole('region', { name: 'Mallar' })).getByRole('rowheader', { name: /Gübrə/ }).closest('tr')!
    await userEvent.click(within(row).getByRole('button', { name: 'Sil' }))
    const dialog = screen.getByRole('dialog', { name: 'Malı sil' })
    const check = within(dialog).getByRole('button', { name: 'Yoxla' })
    expect(indicator(dialog)).toBeNull()

    await userEvent.click(check)
    const busy = within(dialog).getByText('Yoxlanılır')
    expect(busy.querySelector('[data-activity]')).toHaveAttribute('aria-hidden', 'true')
    expect(busy.closest('[aria-live="polite"]')).not.toBeNull()
    expect(check).toBeDisabled()
    expect(check).toHaveTextContent(/^Yoxla$/)
    expect(within(dialog).getByRole('button', { name: 'Ləğv et' })).toBeDisabled()

    const changes = { linesBefore: 12, linesAfter: 2, moved: [] }
    reply(answer({ ok: true, mode: 'check', base: 'baza-1', summary: ['«Gübrə» silinir: 10 sətir.'], changes }))
    expect(await within(dialog).findByText('Yoxlandı — hələ heç nə dəyişməyib.')).toBeInTheDocument()
    expect(indicator(dialog)).toBeNull()

    const apply = within(dialog).getByRole('button', { name: 'Təsdiq et və sil' })
    await userEvent.click(apply)
    expect(within(dialog).getByText('Yadda saxlanılır').querySelector('[data-activity]')).not.toBeNull()
    expect(apply).toBeDisabled()
    expect(apply).toHaveTextContent(/^Təsdiq et və sil$/)
    expect(within(dialog).getByRole('button', { name: 'Ləğv et' })).toBeDisabled()

    // The server says no: the indicator goes and the reason is read.
    reply(answer({ error: 'Rəqəmlər yoxlamadan sonra dəyişib: yenidən yoxlayın.' }, 409))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Rəqəmlər yoxlamadan sonra dəyişib')
    expect(indicator(dialog)).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Yoxla' })).toBeEnabled()
  })
})
