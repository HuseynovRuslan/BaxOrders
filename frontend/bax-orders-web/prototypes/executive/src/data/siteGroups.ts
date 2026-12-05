import { sites } from './model'

/*
 * The four groups management reads the objects by (owner, 2026-12-03), each an explicit list of the order workbook's
 * objects (`siteId`): nothing is put in a group by a similar name. The owner gave «Elmir» and «Vasif» their full names on
 * 2026-12-05 (CB-51); their ids stay, so every link made before still opens the same group.
 *
 * - «Qəsəbələr»: the four settlements, whoever their area manager is.
 * - «Quliyev Rəhman» and «Abbasov Elmir»: the objects in that area manager's name, the settlements apart, and «Müasir
 *   İncəsənət Muzeyi» with Quliyev Rəhman.
 * - «Azimzadə Vasif»: the objects of the area managers Çingiz, Eldar, Sirus, Məmməd, Qədəş, Xəyal and Qulu.
 *
 * Who manages an object comes from its location record (`areaLocations.json`, through `areaFinanceLinks.ts`) and from the
 * order workbook's «Cavabdeh şəxs» (v10, 2026-12-02), which agree; the owner said that «Rəhman» is Quliyev Rəhman. The
 * import does not read that column: a new workbook changes no group.
 *
 * An object in none of the lists is in «Digər obyektlər», so the groups always add up to the whole — and an object a new
 * workbook brings, or renames, is seen there until it is given a group here.
 */

export type SiteGroupId = 'qesebeler' | 'quliyev-rehman' | 'elmir' | 'vasif' | 'diger'

export interface SiteGroup {
  id: SiteGroupId
  name: string
  /** The objects in the group; empty for «Digər obyektlər», which holds all the others. */
  siteIds: readonly string[]
}

export const SITE_GROUPS: readonly SiteGroup[] = [
  { id: 'qesebeler', name: 'Qəsəbələr', siteIds: ['balaxani', 'pirsagi', 'emircan', 'ramana'] },
  {
    id: 'quliyev-rehman',
    name: 'Quliyev Rəhman',
    siteIds: [
      // With a pin in Quliyev Rəhman's name.
      '1-ci-fexri-xiyaban', '2-ci-fexri-xiyaban', 'ataturk', 'azersu', 'bibiheybet-mescidi', 'dagustu', 'filarmoniya', 'fond', 'izmir',
      'moskva-dovlet-universiteti', 'muasir-incesenet-muzeyi', 'nazirler-kabineti-heyeti', 'nazirler-kabinetinin-avto-dayanacagi',
      'niyazi', 'prezident-aparati-heyeti', 'qubernator', 'selale', 'ulduz-qonaq-evi', 'vetendas-qebulu-merkezi',
      // Without a pin, «Rəhman» in the order workbook.
      'behramgul-heykeli', 'dalga-plaza-qarsisi', 'insaatcilar', 'mehdi-huseyn', 'motsart', 'musfiq', 'prezident-isleri-idaresi', 'saat',
      'sairler-evi', 'statistika-dairesi', 'suvelan-bagi',
    ],
  },
  {
    id: 'elmir',
    name: 'Abbasov Elmir',
    siteIds: [
      // With a pin in Abbasov Elmir's name. Balaxanı, also in that name, is one of the settlements.
      'axundov', 'hokumet-evi-ve-etrafi-parklar', 'milli-konservatoriya-qarsisi', 'muzey-merkezi', 'nerimanov-heykeli', 'parlament',
      'puskin', 'space-tv-qarsisi', 'xetai', 'zabitler',
      // Without a pin, «Elmir» in the order workbook.
      'agir-cinayetlerin-qarsisi', 'bulbul', 'qara-qarayev',
    ],
  },
  {
    id: 'vasif',
    name: 'Azimzadə Vasif',
    siteIds: [
      'b-k-m', // Çingiz
      'h-e-m', // Eldar, Çingiz
      'bayil-yolu', 'bibiheybet-qesebesi', 'qafur-memmedov', // Sirus
      'novxani', // Məmməd
      'expo', // Qədəş
      'adnsu', 'f-m', 'idea', // Xəyal
      'temir-tikinti-bitkilere-qulluq', // Xəyal, without a pin
      'dede-qorqud', // Qulu
    ],
  },
  { id: 'diger', name: 'Digər obyektlər', siteIds: [] },
]

const groupBySite = new Map(SITE_GROUPS.flatMap((group) => group.siteIds.map((siteId) => [siteId, group.id] as const)))

export const groupOfSite = (siteId: string): SiteGroupId => groupBySite.get(siteId) ?? 'diger'

export const groupName = (id: SiteGroupId): string => SITE_GROUPS.find((group) => group.id === id)!.name

/** The group's objects that the loaded figures know, by name. */
export function sitesOfGroup(id: SiteGroupId): { id: string; name: string }[] {
  return [...sites.values()].filter((site) => groupOfSite(site.id) === id).sort((left, right) => left.name.localeCompare(right.name, 'az'))
}

/**
 * The groups the loaded figures have objects in. Without any object of the four named groups (the demo figures) there is
 * nothing to choose by, and no screen offers the filter.
 */
export const presentGroups: readonly SiteGroup[] = [...sites.keys()].some((siteId) => groupOfSite(siteId) !== 'diger')
  ? SITE_GROUPS.filter((group) => sitesOfGroup(group.id).length > 0)
  : []

/** A group's id from the address: one known, present group, or none. */
export const readGroup = (value: string | null): SiteGroupId | undefined => presentGroups.find((group) => group.id === value)?.id

/**
 * Several groups from the address, written as «Ətraflı analiz» writes them (`qesebeler,vasif`): the known, present ones,
 * in the groups' own order. None is every object — and so is every group: they always add up to the whole.
 */
export function readGroups(value: string | null): SiteGroupId[] {
  const asked = new Set((value ?? '').split(','))
  const chosen = presentGroups.filter((group) => asked.has(group.id)).map((group) => group.id)
  return chosen.length === presentGroups.length ? [] : chosen
}

/** Groups for the address: in the groups' own order, and nothing for every object. */
export function groupsValue(ids: readonly string[]): string | null {
  const chosen = presentGroups.filter((group) => ids.includes(group.id)).map((group) => group.id)
  return chosen.length === 0 || chosen.length === presentGroups.length ? null : chosen.join(',')
}
