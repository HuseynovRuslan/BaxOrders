import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { ActivityIndicator, BootLoader, BootRelease, Busy, releaseBoot } from './loading'

/*
 * The two loading marks: the first screen's grid, drawn by index.html and taken away by the app once its first screen
 * is drawn, and the activity indicator beside the words of a step under way.
 */

const { readFileSync } = (globalThis as unknown as {
  process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: URL, encoding: 'utf8'): string } }
}).process.getBuiltinModule('node:fs')
// Through a name: Vite would make `new URL('…', import.meta.url)` an address on its server.
const here = import.meta.url
const indexHtml = readFileSync(new URL('../../index.html', here), 'utf8')

/** An element as tags, the attributes that matter and its words, ids aside. */
function shape(element: Element): string {
  const attributes = ['class', 'role', 'aria-hidden'].filter((name) => element.hasAttribute(name)).map((name) => ` ${name}="${element.getAttribute(name)}"`)
  const children = [...element.childNodes].map((node) => (node.nodeType === Node.ELEMENT_NODE ? shape(node as Element) : (node.textContent ?? '').trim()))
  return `<${element.tagName.toLowerCase()}${attributes.join('')}>${children.join('')}</${element.tagName.toLowerCase()}>`
}

/** index.html's own first screen and the app's empty root, as the page opens. */
function openPage() {
  const page = new DOMParser().parseFromString(indexHtml, 'text/html')
  document.body.innerHTML = page.body.innerHTML
  return document.getElementById('boot')!
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  delete (window as { matchMedia?: unknown }).matchMedia
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the first screen', () => {
  it('is four tiles and no words on screen; a screen reader hears «Yüklənir», and the app’s root is busy', () => {
    const boot = openPage()
    expect(boot).toHaveAttribute('role', 'status')
    expect(boot.querySelectorAll('.boot-grid > i')).toHaveLength(4)
    expect(boot.querySelector('.boot-grid')).toHaveAttribute('aria-hidden', 'true')
    expect(boot.querySelector('.boot-label')).toHaveTextContent(/^Yüklənir$/)
    const words = boot.cloneNode(true) as Element
    words.querySelector('.boot-label')!.remove()
    expect(words.textContent!.trim()).toBe('')
    expect(document.getElementById('root')).toHaveAttribute('aria-busy', 'true')
    expect(document.getElementById('root')).toBeEmptyDOMElement()
  })

  it('is drawn the same by index.html and by the router while the map’s code arrives', () => {
    const boot = openPage()
    const { container } = render(<BootLoader />)
    expect(shape(container.firstElementChild!)).toBe(shape(boot))
  })

  it('takes the reader’s theme before the first paint, from where the theme switch keeps it', () => {
    const theme = readFileSync(new URL('./theme.tsx', here), 'utf8')
    const key = /const storageKey = '([^']+)'/.exec(theme)![1]
    const head = indexHtml.slice(0, indexHtml.indexOf('</head>'))
    expect(head).toContain(`localStorage.getItem('${key}')`)
    // Its ground in both themes, and a still grid with reduced motion.
    expect(head).toMatch(/:root\[data-theme="dark"\] \.boot \{/)
    expect(head).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.boot, \.boot-grid, \.boot-grid > i \{ transition: none; animation: none; \}/)
  })

  it('goes at once with reduced motion, or where the browser cannot say', () => {
    const boot = openPage()
    releaseBoot()
    expect(boot).not.toBeInTheDocument()
    expect(document.getElementById('root')).not.toHaveAttribute('aria-busy')

    const again = openPage()
    window.matchMedia = ((query: string) => ({ matches: query.includes('reduce') })) as unknown as typeof window.matchMedia
    releaseBoot()
    expect(again).not.toBeInTheDocument()
  })

  it('otherwise fades out over the app, out of reach of the pointer and of a screen reader, and is gone after the fade', () => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => { next(0); return 0 })
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia
    const boot = openPage()
    releaseBoot()
    expect(boot).toHaveClass('boot-done')
    expect(boot).toHaveAttribute('aria-hidden', 'true')
    expect(boot).toBeInTheDocument()
    // Asked again (StrictMode runs effects twice): nothing more.
    releaseBoot()
    boot.dispatchEvent(new Event('transitionend'))
    expect(boot).not.toBeInTheDocument()

    // A fade that never ends (a hidden tab) does not keep it.
    const stuck = openPage()
    releaseBoot()
    expect(stuck).toBeInTheDocument()
    vi.advanceTimersByTime(400)
    expect(stuck).not.toBeInTheDocument()
  })

  it('stays until the router’s first screen is drawn, then goes', async () => {
    const boot = openPage()
    const router = createMemoryRouter([{ path: '/', element: <h1>Ümumi baxış</h1> }])
    render(<><RouterProvider router={router} /><BootRelease router={router} /></>)
    expect(await screen.findByRole('heading', { name: 'Ümumi baxış' })).toBeInTheDocument()
    expect(boot).not.toBeInTheDocument()
  })

  it('on a first visit straight to a page whose code comes later, stays over the router’s own grid until it has come', async () => {
    const boot = openPage()
    let arrive!: () => void
    const code = new Promise<void>((resolve) => { arrive = resolve })
    const router = createMemoryRouter(
      [{
        path: '/',
        hydrateFallbackElement: <BootLoader />,
        children: [{ path: 'xerite', lazy: async () => { await code; return { Component: () => <h1>Ərazilər xəritəsi</h1> } } }],
      }],
      { initialEntries: ['/xerite'] },
    )
    render(<><RouterProvider router={router} /><BootRelease router={router} /></>)
    expect(screen.getAllByRole('status')).toHaveLength(2)
    expect(boot).toBeInTheDocument()
    await act(async () => { arrive() })
    expect(await screen.findByRole('heading', { name: 'Ərazilər xəritəsi' })).toBeInTheDocument()
    expect(boot).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

describe('the activity indicator', () => {
  it('is twelve segments, hidden from a screen reader, lit clockwise from the top', () => {
    const { container } = render(<ActivityIndicator size={18} />)
    const indicator = container.firstElementChild as HTMLElement
    expect(indicator).toHaveAttribute('aria-hidden', 'true')
    expect(indicator.style.width).toBe('18px')
    const segments = [...indicator.children] as HTMLElement[]
    expect(segments).toHaveLength(12)
    expect(segments.map((segment) => Number(segment.style.getPropertyValue('--activity-step')))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    // The top one is lit; the one before it, anticlockwise, has just been; the one after it is the furthest behind.
    const lag = segments.map((segment) => Number(segment.style.getPropertyValue('--activity-lag')))
    expect(lag[0]).toBe(0)
    expect(lag[11]).toBeCloseTo(1 / 12)
    expect(lag[1]).toBeCloseTo(11 / 12)
    expect(lag.slice(1)).toEqual([...lag.slice(1)].sort((a, b) => b - a))
  })

  it('stands beside the words of a step under way, which are all a screen reader reads', () => {
    render(<div aria-live="polite"><Busy>Yoxlanılır</Busy></div>)
    const line = screen.getByText('Yoxlanılır')
    expect(line.tagName).toBe('P')
    expect(line.querySelector('[data-activity]')).toHaveAttribute('aria-hidden', 'true')
  })
})
