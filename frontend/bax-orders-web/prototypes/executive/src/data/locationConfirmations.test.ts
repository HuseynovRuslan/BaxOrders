import { describe, expect, it } from 'vitest'
import { AREA_LOCATIONS } from './areaLocations'
import { confirmationOf, LOCATION_CONFIRMATIONS, needsReview } from './locationConfirmations'
import { VISIBLE_LOCATIONS } from './locationVisibility'

const record = (id: string) => AREA_LOCATIONS.find((location) => location.id === id)!

describe('coordinates the owner confirmed', () => {
  it('takes the six confirmed pins off the check list, the source’s statuses unchanged', () => {
    const confirmed = LOCATION_CONFIRMATIONS.map((entry) => entry.id)
    expect(confirmed).toEqual(['LOC-0009', 'LOC-0018', 'LOC-0020', 'LOC-0026', 'LOC-0031', 'LOC-0047'])
    expect(VISIBLE_LOCATIONS.filter((location) => location.status !== 'VERIFIED').map((location) => location.id)).toEqual(confirmed)
    expect(VISIBLE_LOCATIONS.filter(needsReview)).toEqual([])
  })

  it('does not hold for moved coordinates, or while the other record of the group is drawn', () => {
    const confirmed = record('LOC-0020')
    expect(confirmationOf(confirmed)?.decided).toBe('2026-12-02')
    expect(confirmationOf({ ...confirmed, lat: confirmed.lat + 0.0001 })).toBeNull()
    expect(needsReview({ ...confirmed, lat: confirmed.lat + 0.0001 })).toBe(true)
    expect(confirmationOf(confirmed, LOCATION_CONFIRMATIONS, AREA_LOCATIONS)).toBeNull()
    expect(confirmationOf(record('LOC-0014'))).toBeNull()
  })
})
