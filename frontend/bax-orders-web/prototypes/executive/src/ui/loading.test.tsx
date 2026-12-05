import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ActivityIndicator, Busy } from './loading'

/* The activity indicator beside the words of a step under way. */

afterEach(cleanup)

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
