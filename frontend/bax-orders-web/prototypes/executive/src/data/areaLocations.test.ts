import { describe, expect, it } from 'vitest'
import raw from './areaLocations.json'
import { AREA_LOCATIONS, LOCATION_SOURCE, REJECTED_LOCATIONS, locationProblem, mapLinkOf, readLocations, safeMapUrl } from './areaLocations'
import { FINANCE_LINK_CANDIDATES, FINANCE_LINKS } from './areaFinanceLinks'

/*
 * The owner's 48 locations, as checked in: every record kept exactly, none added, none guessed — and nothing about people
 * but the area manager.
 */

const records = (raw as { locations: Record<string, unknown>[] }).locations

describe('the checked-in locations', () => {
  it('has exactly 48 records, each with its own id, all of them drawable', () => {
    expect(records).toHaveLength(48)
    expect((raw as { record_count: number }).record_count).toBe(48)
    expect(AREA_LOCATIONS).toHaveLength(48)
    expect(REJECTED_LOCATIONS).toEqual([])
    expect(new Set(AREA_LOCATIONS.map((location) => location.id)).size).toBe(48)
    expect(AREA_LOCATIONS.every((location) => /^LOC-\d{4}$/.test(location.id))).toBe(true)
    expect(LOCATION_SOURCE).toEqual({ workbook: 'BaxOrders_Area_Locations_Final_49.xlsx', worksheet: 'Areas', declared: 48 })
  })

  it('never brings back LOC-0025, which the owner deleted', () => {
    expect(AREA_LOCATIONS.find((location) => location.id === 'LOC-0025')).toBeUndefined()
    expect(FINANCE_LINKS['LOC-0025']).toBeUndefined()
    expect(FINANCE_LINK_CANDIDATES['LOC-0025']).toBeUndefined()
    // The gap is the only one: LOC-0001 … LOC-0049 without 0025.
    const expected = Array.from({ length: 49 }, (_, index) => `LOC-${String(index + 1).padStart(4, '0')}`).filter((id) => id !== 'LOC-0025')
    expect(AREA_LOCATIONS.map((location) => location.id)).toEqual(expected)
  })

  it('has LOC-0049 as the Aeroport yolu record, managed by Məmmədov Nizami', () => {
    const airport = AREA_LOCATIONS.find((location) => location.id === 'LOC-0049')!
    expect(airport).toMatchObject({ name: 'Aeroport yolu', manager: 'Məmmədov Nizami', managers: ['Məmmədov Nizami'], lat: 40.4695221, lng: 50.0934978 })
  })

  it('keeps every coordinate to its last digit, and each inside Azerbaijan', () => {
    for (const [index, location] of AREA_LOCATIONS.entries()) {
      expect(location.lat).toBe(records[index].latitude)
      expect(location.lng).toBe(records[index].longitude)
      expect(locationProblem(location.lat, location.lng)).toBeNull()
      expect(location.lat).toBeGreaterThan(40)
      expect(location.lat).toBeLessThan(41)
      expect(location.lng).toBeGreaterThan(49.5)
      expect(location.lng).toBeLessThan(50.5)
    }
    expect(AREA_LOCATIONS.find((location) => location.id === 'LOC-0001')).toMatchObject({ lat: 40.38140869140625, lng: 49.82112884521484 })
  })

  it('keeps the review statuses and the duplicate groups, and merges nothing', () => {
    const by = (status: string) => AREA_LOCATIONS.filter((location) => location.status === status).map((location) => location.id)
    expect(by('NEEDS_REVIEW')).toEqual(['LOC-0009', 'LOC-0018', 'LOC-0031', 'LOC-0047'])
    expect(by('POSSIBLE_DUPLICATE')).toEqual(['LOC-0014', 'LOC-0020', 'LOC-0026'])
    expect(by('VERIFIED')).toHaveLength(41)
    // Two records with one name and nearby points stay two records.
    const twins = AREA_LOCATIONS.filter((location) => location.duplicateGroup === 'DUP-01')
    expect(twins.map((location) => location.id)).toEqual(['LOC-0014', 'LOC-0020'])
    expect(twins[0].name).toBe(twins[1].name)
    expect(twins[0].lat).not.toBe(twins[1].lat)
    expect(AREA_LOCATIONS.find((location) => location.id === 'LOC-0014')!.reviewIssues).toEqual(['NR-002', 'NR-010', 'NR-012'])
  })

  it('holds no person but the area manager, and no private column', () => {
    const allowed = ['record_id', 'area_name_normalized', 'latitude', 'longitude', 'map_url', 'area_manager', 'extraction_status', 'confidence', 'duplicate_group', 'review_issue_ids', 'baxorders_area_id']
    for (const record of records) expect(Object.keys(record).sort()).toEqual([...allowed].sort())
    // The records themselves (the file's notes may say what was left out).
    const text = JSON.stringify(records).toLocaleLowerCase('az')
    for (const word of ['supervisor', 'warehouse', 'keeper', 'phone', 'telefon', 'anbardar', 'nəzarətçi', 'message', 'mesaj']) expect(text).not.toContain(word)
    // Several managers are one record's, each kept.
    expect(AREA_LOCATIONS.find((location) => location.id === 'LOC-0046')!.managers).toEqual(['İbrahimov Xəyal', 'Babayev Əbülfəz'])
  })

  it('shows the manager the source spells in two ways under one name, and changes no other name', () => {
    expect(records.find((record) => record.record_id === 'LOC-0008')!.area_manager).toBe('Rəhman Quliyev')
    expect(AREA_LOCATIONS.find((location) => location.id === 'LOC-0008')).toMatchObject({ manager: 'Quliyev Rəhman', managers: ['Quliyev Rəhman'] })
    for (const [index, location] of AREA_LOCATIONS.entries()) {
      if (location.id !== 'LOC-0008') expect(location.manager).toBe(records[index].area_manager)
    }
    expect(AREA_LOCATIONS.filter((location) => location.managers.includes('Quliyev Rəhman'))).toHaveLength(20)
  })

  it('opens every record on its own https map link', () => {
    for (const location of AREA_LOCATIONS) {
      expect(location.mapUrl).not.toBeNull()
      expect(mapLinkOf(location).startsWith('https://maps.google.com/maps')).toBe(true)
    }
  })
})

describe('reading an export', () => {
  const record = (extra: Record<string, unknown>) => ({
    record_id: 'LOC-0100', area_name_normalized: 'Sınaq', latitude: 40.4, longitude: 49.9, map_url: null, area_manager: null,
    extraction_status: 'VERIFIED', confidence: 'HIGH', duplicate_group: null, review_issue_ids: null, baxorders_area_id: null, ...extra,
  })

  it('refuses a repeated id, a missing id and a coordinate outside Azerbaijan, and keeps the rest', () => {
    const { locations, rejected } = readLocations({
      locations: [
        record({}),
        record({ area_name_normalized: 'Təkrar' }),
        record({ record_id: 'LOC-0101', latitude: 0, longitude: 0 }),
        record({ record_id: 'LOC-0102', latitude: 'x' }),
        record({ record_id: null }),
        record({ record_id: 'LOC-0103', extraction_status: 'BİLİNMİR', area_manager: '  ' }),
      ],
    })
    expect(locations.map((location) => location.id)).toEqual(['LOC-0100', 'LOC-0103'])
    expect(rejected.map((item) => [item.id, item.problem])).toEqual([
      ['LOC-0100', 'record_id təkrarlanır'],
      ['LOC-0101', 'Koordinat Azərbaycan ərazisindən kənardır'],
      ['LOC-0102', 'Koordinat rəqəm deyil'],
      ['—', 'record_id yoxdur'],
    ])
    // An unknown status is never read as verified; an empty manager is none.
    expect(locations[1]).toMatchObject({ status: 'NEEDS_REVIEW', manager: null, managers: [] })
  })

  it('says so when the file has no records at all', () => {
    expect(readLocations(null).rejected).toHaveLength(1)
    expect(readLocations({ locations: [] })).toEqual({ locations: [], rejected: [] })
  })

  it('accepts only https links of known map services, and otherwise opens the coordinates', () => {
    expect(safeMapUrl('https://maps.google.com/maps?q=40.4%2C49.9&z=17')).toBe('https://maps.google.com/maps?q=40.4%2C49.9&z=17')
    expect(safeMapUrl('https://www.google.com/maps/search/X/@40.3,49.8,17z')).not.toBeNull()
    expect(safeMapUrl('javascript:alert(1)')).toBeNull()
    expect(safeMapUrl('http://maps.google.com/maps?q=1,2')).toBeNull()
    expect(safeMapUrl('https://evil.example/maps?q=1,2')).toBeNull()
    expect(safeMapUrl('https://www.google.com/search?q=x')).toBeNull()
    expect(safeMapUrl('https://user:pass@maps.google.com/maps')).toBeNull()
    expect(safeMapUrl(42)).toBeNull()
    expect(mapLinkOf({ mapUrl: null, lat: 40.5, lng: 49.75 })).toBe('https://www.google.com/maps/search/?api=1&query=40.5%2C49.75')
  })
})

describe('the financial links', () => {
  const ids = new Set(AREA_LOCATIONS.map((location) => location.id))
  const fold = (text: string) => text.toLocaleLowerCase('az')

  it('names only locations of the export, each once, never both linked and a candidate', () => {
    for (const id of [...Object.keys(FINANCE_LINKS), ...Object.keys(FINANCE_LINK_CANDIDATES)]) expect(ids.has(id)).toBe(true)
    for (const id of Object.keys(FINANCE_LINKS)) expect(FINANCE_LINK_CANDIDATES[id]).toBeUndefined()
  })

  it('links by the same name only where the two workbooks spell it alike', () => {
    for (const [id, link] of Object.entries(FINANCE_LINKS)) {
      if (link.basis !== 'same-name') continue
      expect(fold(AREA_LOCATIONS.find((location) => location.id === id)!.name)).toBe(fold(link.sourceName))
    }
  })

  it('cites the evidence of every other link', () => {
    for (const link of Object.values(FINANCE_LINKS)) {
      if (link.basis !== 'same-name') expect(link.ref).toMatch(/^(CB|DB)-\d{2}$/)
    }
    expect(FINANCE_LINKS['LOC-0049']).toMatchObject({ siteId: 'aeroport-yolu', basis: 'same-name' })
    expect(FINANCE_LINKS['LOC-0024']).toMatchObject({ siteId: 'h-e-m', sourceName: 'H.Ə.M', basis: 'business', ref: 'CB-08' })
    expect(Object.keys(FINANCE_LINKS)).toHaveLength(47)
  })

  it('keeps the answers of the returned matching workbook (2026-11-30): 26 more pins, no candidate left', () => {
    const byRef = (ref: string) => Object.entries(FINANCE_LINKS).filter(([, link]) => link.ref === ref).map(([id]) => id).sort()
    expect(byRef('CB-45')).toEqual(['LOC-0022', 'LOC-0030', 'LOC-0036', 'LOC-0039', 'LOC-0041', 'LOC-0042', 'LOC-0043'])
    expect(byRef('CB-46')).toHaveLength(15)
    expect(byRef('CB-47')).toEqual(['LOC-0008', 'LOC-0010', 'LOC-0027', 'LOC-0044'])
    expect(FINANCE_LINKS['LOC-0008']).toMatchObject({ siteId: 'azersu', sourceName: 'Azərsu' })
    expect(FINANCE_LINKS['LOC-0044']).toMatchObject({ siteId: 'hokumet-evi-ve-etrafi-parklar', sourceName: 'Hökümət evi və ətrafı parklar' })
    // The workbook's v6 brought «Müasir İncəsənət Muzeyi» under the record's very name.
    expect(FINANCE_LINKS['LOC-0010']).toMatchObject({ siteId: 'muasir-incesenet-muzeyi', basis: 'same-name' })
    expect(Object.keys(FINANCE_LINK_CANDIDATES)).toHaveLength(0)
  })

  it('puts «Fikrət Əmirov» and «APİ parkı» on the one object their orders are written under (CB-48), and no other two pins on one', () => {
    expect(FINANCE_LINKS['LOC-0045']).toMatchObject({ siteId: 'hokumet-evi-ve-etrafi-parklar', basis: 'business', ref: 'CB-48' })
    const pins = new Map<string, string[]>()
    for (const [id, link] of Object.entries(FINANCE_LINKS)) pins.set(link.siteId, [...(pins.get(link.siteId) ?? []), id])
    expect([...pins].filter(([, shared]) => shared.length > 1)).toEqual([['hokumet-evi-ve-etrafi-parklar', ['LOC-0044', 'LOC-0045']]])
  })

  it('keeps the owner’s answers of 2026-11-24 and 2026-11-30: one Bibiheybət object per pin, «MQU Universiteti» under its full name', () => {
    // The settlement's object is written «Bibiheybət Qəsəbəsi» from the v4 workbook on (CB-44).
    expect(FINANCE_LINKS['LOC-0031']).toMatchObject({ siteId: 'bibiheybet-qesebesi', sourceName: 'Bibiheybət Qəsəbəsi', basis: 'business', ref: 'CB-44' })
    expect(FINANCE_LINKS['LOC-0018']).toMatchObject({ siteId: 'bibiheybet-mescidi', sourceName: 'Bibiheybət məscidi', ref: 'CB-43' })
    expect(FINANCE_LINKS['LOC-0002']).toMatchObject({ siteId: 'moskva-dovlet-universiteti', basis: 'business', ref: 'CB-41' })
    // Two objects, two pins: neither is the other's (NM-18), and no candidate is left on them.
    expect(FINANCE_LINKS['LOC-0018'].siteId).not.toBe(FINANCE_LINKS['LOC-0031'].siteId)
    expect(FINANCE_LINK_CANDIDATES['LOC-0018']).toBeUndefined()
    expect(FINANCE_LINK_CANDIDATES['LOC-0031']).toBeUndefined()
  })
})
