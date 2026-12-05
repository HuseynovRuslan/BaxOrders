import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useFixture } from '../test/fixture'

/*
 * «Excel yüklə» while a step is under way, against a stand-in for the import service that answers only when told: the
 * activity indicator beside «Yoxlanılır» or «Yüklənir», the dialog's controls held, and both gone with the answer, a
 * refusal as much as a check. Before a new file, «Hazırkı məlumatı Excel kimi endir» says «Hazırlanır» the same way.
 */

useFixture()
// The server's build has no import key (owner, 2026-10-28).
vi.stubEnv('VITE_IMPORT_KEY', 'off')
// The file's maker arrives only when let.
let makerArrives!: () => void
const maker = new Promise<void>((resolve) => { makerArrives = resolve })
vi.doMock('../data/backup', async () => {
  await maker
  return { siteBackup: () => ({ bytes: new Uint8Array([80, 75, 3, 4]), fileName: 'BaxOrders 2026-12-05.xlsx', lines: 12 }) }
})
// jsdom keeps no files: the browser's hand-over of the made file is a stand-in.
Object.assign(URL, { createObjectURL: () => 'blob:baxorders', revokeObjectURL: () => {} })
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) }
const { ImportButton } = await import('./ImportButton')

const CHECKED = {
  ok: true, mode: 'check', base: 'baza-1', editsLost: 0,
  report: { file: 'v17.xlsx', lines: 120, objects: 4, months: { '2026-01': { monthly: 100, outside: 0 } }, freeLines: 0, missingPrice: 0, mismatchedTotals: 0 },
  changes: { linesBefore: 118, linesAfter: 120, moved: [] },
}

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** The service's next answer, given when the test says. */
let reply: (response: Response) => void
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { reply = resolve })))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function openDialog() {
  render(<ImportButton />)
  await userEvent.click(screen.getByRole('button', { name: /Excel yüklə/ }))
  return screen.getByRole('dialog', { name: 'Excel faylını yüklə' })
}
const indicator = (dialog: HTMLElement) => dialog.querySelector('[data-activity]')

describe('«Excel yüklə» while a step is under way', () => {
  it('shows the indicator beside «Yoxlanılır», holds the controls, and takes both away with the answer', async () => {
    const dialog = await openDialog()
    await userEvent.upload(within(dialog).getByLabelText('Fayl'), new File(['x'], 'v17.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
    const check = within(dialog).getByRole('button', { name: 'Yoxla' })
    // jsdom does not count an uploaded file as the required field's value, so the form is sent as «Yoxla» sends it.
    const send = () => fireEvent.submit(check.closest('form')!)
    expect(indicator(dialog)).toBeNull()

    send()
    const busy = within(dialog).getByText('Yoxlanılır')
    expect(busy.querySelector('[data-activity]')).toHaveAttribute('aria-hidden', 'true')
    expect(busy.closest('[aria-live="polite"]')).not.toBeNull()
    expect(check).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Ləğv et' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Geri qaytar' })).toBeDisabled()
    // A second press while it runs sends nothing more.
    send()
    expect(fetch).toHaveBeenCalledTimes(1)

    // A refusal: the indicator goes, the reason stays, and the check can be made again.
    reply(answer({ error: 'Faylda «Əsas» vərəqi yoxdur.' }, 422))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Faylda «Əsas» vərəqi yoxdur.')
    expect(indicator(dialog)).toBeNull()
    expect(check).toBeEnabled()

    send()
    expect(indicator(dialog)).not.toBeNull()
    reply(answer(CHECKED))
    expect(await within(dialog).findByText('Yoxlandı — hələ heç nə dəyişməyib.')).toBeInTheDocument()
    expect(indicator(dialog)).toBeNull()

    // The upload itself says «Yüklənir» the same way, and is done with the answer.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Təsdiq et və yüklə' }))
    expect(within(dialog).getByText('Yüklənir').querySelector('[data-activity]')).not.toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Təsdiq et və yüklə' })).toBeDisabled()
    reply(answer({ ...CHECKED, mode: 'apply' }))
    expect(await within(dialog).findByText('Yükləndi: rəqəmlər hamı üçün yeniləndi.')).toBeInTheDocument()
    expect(indicator(dialog)).toBeNull()
  })

  it('says «Geri qaytarılır» while the last change is taken back', async () => {
    const dialog = await openDialog()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Geri qaytar' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yoxla' }))
    expect(within(dialog).getByText('Yoxlanılır')).toBeInTheDocument()
    reply(answer({ ...CHECKED, report: undefined }))
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Təsdiq et və geri qaytar' }))
    expect(within(dialog).getByText('Geri qaytarılır').querySelector('[data-activity]')).not.toBeNull()
    reply(answer({ error: 'Server cavab vermədi.' }, 500))
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument()
    expect(indicator(dialog)).toBeNull()
  })

  it('makes the backup with the indicator in place of the button’s icon, «Hazırlanır», until the file is made', async () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const dialog = await openDialog()
    const backup = within(dialog).getByRole('button', { name: /Excel kimi endir/ })
    await userEvent.click(backup)
    expect(backup).toHaveTextContent(/^Hazırlanır$/)
    expect(backup).toBeDisabled()
    expect(backup).toHaveAttribute('aria-busy', 'true')
    expect(backup.querySelector('[data-activity]')).not.toBeNull()
    expect(backup.querySelector('svg')).toBeNull()

    makerArrives()
    expect(await within(dialog).findByText('Endirildi: «BaxOrders 2026-12-05.xlsx»')).toBeInTheDocument()
    expect(backup).toHaveTextContent('Hazırkı məlumatı Excel kimi endir')
    expect(backup).toBeEnabled()
    expect(backup.querySelector('[data-activity]')).toBeNull()
    expect(backup.querySelector('svg')).not.toBeNull()
  })
})
