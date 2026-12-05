import { describe, expect, it } from 'vitest'
import { FINANCE_LINKS } from './areaFinanceLinks'
import { AREA_LOCATIONS } from './areaLocations'
import { groupOfSite, presentGroups, readGroup, SITE_GROUPS, type SiteGroupId } from './siteGroups'

describe('the groups of objects', () => {
  it('lists the owner’s four groups and the rest, each object in one group at most', () => {
    expect(SITE_GROUPS.map((group) => group.name)).toEqual(['Qəsəbələr', 'Quliyev Rəhman', 'Abbasov Elmir', 'Azimzadə Vasif', 'Digər obyektlər'])
    expect(SITE_GROUPS.map((group) => group.siteIds.length)).toEqual([4, 30, 13, 12, 0])
    const listed = SITE_GROUPS.flatMap((group) => group.siteIds)
    expect(new Set(listed).size).toBe(listed.length)
    expect(SITE_GROUPS[0].siteIds).toEqual(['balaxani', 'pirsagi', 'emircan', 'ramana'])
    expect(groupOfSite('aeroport-yolu')).toBe('diger')
  })

  it('follows the area manager of every object with a pin, the settlements apart', () => {
    const vasif = ['Mirzəxanlı Çingiz', 'Arazov Eldar', 'Məmmədov Sirus', 'Məxmərrzayev Məmməd', 'Quliyev Qedeş', 'İbrahimov Xəyal', 'Qasımov Qulu']
    const wanted = (siteId: string, managers: string[]): SiteGroupId =>
      SITE_GROUPS[0].siteIds.includes(siteId) ? 'qesebeler'
        : managers.includes('Quliyev Rəhman') ? 'quliyev-rehman'
          : managers.includes('Abbasov Elmir') ? 'elmir'
            : managers.some((name) => vasif.includes(name)) ? 'vasif' : 'diger'
    for (const [id, link] of Object.entries(FINANCE_LINKS)) {
      const location = AREA_LOCATIONS.find((item) => item.id === id)!
      expect([id, groupOfSite(link.siteId)]).toEqual([id, wanted(link.siteId, location.managers)])
    }
  })

  it('offers nothing where the figures have none of the four groups (the demo figures)', () => {
    expect(presentGroups).toEqual([])
    expect(readGroup('vasif')).toBeUndefined()
  })
})
