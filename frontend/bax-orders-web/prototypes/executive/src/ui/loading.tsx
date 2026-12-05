import type { CSSProperties, ReactNode } from 'react'
import './loading.css'

/*
 * The activity indicator (owner, 2026-12-05), beside the words of a step that waits on the server or on a file being
 * made, and gone when it ends. The dialog or the button stays as it is around it: same size, same words, held while the
 * step runs.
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
