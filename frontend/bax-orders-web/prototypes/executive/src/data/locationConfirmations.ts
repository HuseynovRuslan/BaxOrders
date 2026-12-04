import type { AreaLocation } from './areaLocations'
import { VISIBLE_LOCATIONS } from './locationVisibility'

/*
 * Coordinates the owner has confirmed although the export still asks for a check (NEEDS_REVIEW, POSSIBLE_DUPLICATE).
 * The record in `areaLocations.json` keeps its own status; a line below only takes the «!» off its pin, and the panel
 * names the confirmation beside the source's status. Removing the line brings the «!» back.
 *
 * A line holds only for the very coordinates that were confirmed: an export that moves the point asks again. A possible
 * duplicate is settled only while no other record of its group is drawn (`locationVisibility.ts`).
 */

export interface LocationConfirmation {
  id: string
  /** The confirmed coordinates, exactly as the export has them. */
  lat: number
  lng: number
  /** When the owner confirmed them. */
  decided: string
}

export const LOCATION_CONFIRMATIONS: readonly LocationConfirmation[] = [
  // The six pins the export asked to check; the owner found each in its right place (the locations audit, section 8).
  { id: 'LOC-0009', lat: 40.36247634887695, lng: 49.83240127563477, decided: '2026-12-02' },
  { id: 'LOC-0018', lat: 40.3085823059082, lng: 49.82028198242188, decided: '2026-12-02' },
  // Of the two points of DUP-01, this one.
  { id: 'LOC-0020', lat: 40.413206, lng: 49.8546377, decided: '2026-12-02' },
  // DUP-02 has no other record in the export.
  { id: 'LOC-0026', lat: 40.39465713500977, lng: 49.86241149902344, decided: '2026-12-02' },
  { id: 'LOC-0031', lat: 40.30652618408203, lng: 49.82207107543945, decided: '2026-12-02' },
  { id: 'LOC-0047', lat: 40.37854807, lng: 49.8485931, decided: '2026-12-02' },
]

/** The owner's confirmation of a location's coordinates, while it still holds. */
export function confirmationOf(
  location: AreaLocation,
  registry: readonly LocationConfirmation[] = LOCATION_CONFIRMATIONS,
  shown: readonly AreaLocation[] = VISIBLE_LOCATIONS,
): LocationConfirmation | null {
  const entry = registry.find((item) => item.id === location.id && item.lat === location.lat && item.lng === location.lng)
  if (!entry) return null
  const twin = location.duplicateGroup !== null
    && shown.some((other) => other.id !== location.id && other.duplicateGroup === location.duplicateGroup)
  return twin ? null : entry
}

/** Whether the map still asks for the location's coordinates to be checked. */
export function needsReview(location: AreaLocation): boolean {
  return location.status !== 'VERIFIED' && !confirmationOf(location)
}
