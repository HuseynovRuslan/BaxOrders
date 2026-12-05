import { startTransition, useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react'
import type { DataRouter } from 'react-router'
import './loading.css'

/*
 * The app's two loading marks (owner, 2026-12-05), each bound to a real wait and gone when it ends:
 *  - the first screen's grid of four tiles (03 · Morph Grid), while the figures and the app arrive. index.html draws it
 *    before any script, on the theme's own ground, and the app takes it away once its first screen is drawn;
 *  - the activity indicator, beside the words of any step that waits on the server or on a file being made: an Excel
 *    upload, backup or kept workbook («Yoxlanılır», «Yüklənir», «Hazırlanır», «Endirilir»…), a month's approval
 *    («Təsdiqlənir», «Geri alınır») and an edit in «Mallar» («Yoxlanılır», «Yadda saxlanılır»). The dialog or the
 *    button stays as it is around it: same size, same words, held while the step runs.
 */

/** The twelve segments clockwise from the top, each with how far it is behind the lit one, as a share of a turn. */
const SEGMENTS = Array.from({ length: 12 }, (_, step) => ({ step, lag: ((12 - step) % 12) / 12 }))

export function ActivityIndicator({ size = 16, className = '' }: { size?: number; className?: string }) {
  return (
    <span aria-hidden="true" data-activity="" className={`activity ${className}`} style={{ width: size, height: size }}>
      {SEGMENTS.map(({ step, lag }) => (
        <span key={step} style={{ '--activity-step': step, '--activity-lag': lag } as CSSProperties} />
      ))}
    </span>
  )
}

/** A step under way, in words beside the indicator. The live region around it reads the words once. */
export function Busy({ children, className = 'text-sm text-ink-2' }: { children: ReactNode; className?: string }) {
  return (
    <p className={`flex items-center gap-2 ${className}`}>
      <ActivityIndicator />
      {children}
    </p>
  )
}

/**
 * The first screen's grid, as index.html draws it (its styles are there: they must arrive before any script). The router
 * shows it while the map's code arrives on a first visit straight to /xerite; index.html's own stays over it until then.
 */
export function BootLoader() {
  return (
    <div className="boot" role="status">
      <span className="boot-grid" aria-hidden="true"><i /><i /><i /><i /></span>
      <span className="boot-label">Yüklənir</span>
    </div>
  )
}

/** How long the first screen takes to fade into the app (index.html, `.boot`). */
const FADE_MS = 220

/**
 * Takes index.html's first screen away: faded out over the app, which is drawn and can be used under it; at once with
 * reduced motion. Only once, whoever asks again.
 */
export function releaseBoot() {
  document.getElementById('root')?.removeAttribute('aria-busy')
  const boot = document.getElementById('boot')
  if (!boot || boot.dataset.leaving !== undefined) return
  boot.dataset.leaving = ''
  boot.setAttribute('aria-hidden', 'true')
  if (!window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    boot.remove()
    return
  }
  const gone = () => boot.remove()
  boot.addEventListener('transitionend', gone, { once: true })
  // With the next frame, the app's first; a hidden tab has none until it is shown.
  requestAnimationFrame(() => {
    boot.classList.add('boot-done')
    // Also when the end of the fade is never told.
    setTimeout(gone, FADE_MS + 150)
  })
}

/**
 * Beside the router: takes the first screen away as the router's first real screen is put on the page — at once, or, on
 * a first visit straight to the map, once its code has arrived (until then the router shows `BootLoader`). The fade
 * starts with the frame that first shows that screen, so the screen is not kept waiting behind it.
 */
export function BootRelease({ router }: { router: Pick<DataRouter, 'state' | 'subscribe'> }) {
  const [ready, setReady] = useState(router.state.initialized)
  useLayoutEffect(() => {
    if (ready) return releaseBoot()
    // In the router's own update, so the screen and this are drawn together.
    const done = () => startTransition(() => setReady(true))
    if (router.state.initialized) return done()
    return router.subscribe((state) => { if (state.initialized) done() })
  }, [router, ready])
  return null
}
