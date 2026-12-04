/*
 * Which financial object («Obyekt» of the order workbook, its id in the figures) each map location's money belongs to —
 * written down by hand, one line per location, each with the evidence it stands on. The two workbooks are kept apart: the
 * location workbook has 48 records and no link to the figures (its `baxorders_area_id` is empty), the order workbook has
 * its own names («H.Ə.M», «F.M») for about 36 objects. Nothing here is matched by a similar name, by a manager or by
 * distance, and a location missing from this table shows no money at all: «Maliyyə məlumatları hələ uyğunlaşdırılmayıb».
 *
 * Evidence, strongest first:
 * - `business`: the owner's own answer in docs/business-decisions.md («CB-…»: the workbook's name is that place).
 * - `data`: a data-backed equivalence the register accepted for implementation («DB-04»), not said by the owner.
 * - `same-name`: the order workbook names the object exactly as the location record does (letter for letter, case
 *   aside); where the register also confirms the name as canonical (CB-38) or the product seeds it, `ref` says so.
 *
 * To link one more location: add a line with its evidence (or move it here from `FINANCE_LINK_CANDIDATES` once the owner
 * confirms it) and run the tests. Several locations may share one object (one bill for a whole area): the map then shows
 * that object's figures on each of them and says so, and every total counts the object once.
 */

export type LinkBasis = 'business' | 'data' | 'same-name'

export interface FinanceLink {
  /** The object's id in the figures: the slug of its «Obyekt» name, as scripts/import_workbook.py writes it. */
  siteId: string
  /** The object's name in the order workbook, for whoever checks the line. */
  sourceName: string
  basis: LinkBasis
  /** Where the evidence is written: «CB-08», «DB-04», «CB-38». */
  ref: string | null
}

export const FINANCE_LINKS: Readonly<Record<string, FinanceLink>> = {
  // Confirmed by the owner: the workbook's abbreviations and short names (docs/business-decisions.md, «Locations»).
  'LOC-0024': { siteId: 'h-e-m', sourceName: 'H.Ə.M', basis: 'business', ref: 'CB-08' },
  'LOC-0026': { siteId: 'b-k-m', sourceName: 'B.K.M', basis: 'business', ref: 'CB-07' },
  'LOC-0046': { siteId: 'f-m', sourceName: 'F.M', basis: 'business', ref: 'CB-06' },
  'LOC-0037': { siteId: 'puskin', sourceName: 'Puşkin', basis: 'business', ref: 'CB-01' },
  'LOC-0034': { siteId: 'parlament', sourceName: 'Parlament', basis: 'business', ref: 'CB-02' },
  // The owner's answers on the merged 2022–2026 workbook (2026-11-24). «Moskva Dövlət Universiteti» is the full name the
  // owner writes in place of «MDU»: the current figures have neither name, and the link works once that workbook is in.
  'LOC-0002': { siteId: 'moskva-dovlet-universiteti', sourceName: 'Moskva Dövlət Universiteti', basis: 'business', ref: 'CB-41' },
  // «Bibiheybət» (CB-43) is written «Bibiheybət Qəsəbəsi» from the 2022–2026 workbook v4 on: one object, renamed (CB-44).
  'LOC-0031': { siteId: 'bibiheybet-qesebesi', sourceName: 'Bibiheybət Qəsəbəsi', basis: 'business', ref: 'CB-44' },
  // Accepted from the data (DB-04: the short and the long name are one object; still active after the corrected
  // workbook, result B), not said by the owner.
  'LOC-0035': { siteId: 'xetai', sourceName: 'Xətai', basis: 'data', ref: 'DB-04' },
  'LOC-0033': { siteId: 'zabitler', sourceName: 'Zabitlər', basis: 'data', ref: 'DB-04' },
  // The same name in both workbooks.
  'LOC-0049': { siteId: 'aeroport-yolu', sourceName: 'Aeroport yolu', basis: 'same-name', ref: null },
  'LOC-0040': { siteId: 'balaxani', sourceName: 'Balaxanı', basis: 'same-name', ref: null },
  'LOC-0021': { siteId: 'pirsagi', sourceName: 'Pirşağı', basis: 'same-name', ref: null },
  'LOC-0028': { siteId: 'ramana', sourceName: 'Ramana', basis: 'same-name', ref: 'məhsulda RAMANA' },
  'LOC-0023': { siteId: 'emircan', sourceName: 'Əmircan', basis: 'same-name', ref: 'məhsulda EMIRCAN' },
  'LOC-0029': { siteId: 'bayil-yolu', sourceName: 'Bayıl yolu', basis: 'same-name', ref: 'CB-38' },
  'LOC-0032': { siteId: 'novxani', sourceName: 'Novxanı', basis: 'same-name', ref: 'CB-38' },
  'LOC-0038': { siteId: 'muzey-merkezi', sourceName: 'Muzey Mərkəzi', basis: 'same-name', ref: 'CB-38' },
  'LOC-0047': { siteId: 'adnsu', sourceName: 'ADNSU', basis: 'same-name', ref: 'CB-38' },
  'LOC-0048': { siteId: 'idea', sourceName: 'İDEA', basis: 'same-name', ref: 'CB-38' },
  // A separate object from «Bibiheybət» (CB-43). The merged 2022–2026 workbook has it, the current figures do not.
  'LOC-0018': { siteId: 'bibiheybet-mescidi', sourceName: 'Bibiheybət məscidi', basis: 'same-name', ref: 'CB-43' },
  // The answers in the returned matching workbook (2026-11-30). CB-45: «Hə» on the seven candidates kept below until then.
  'LOC-0039': { siteId: 'nerimanov-heykeli', sourceName: 'Nərimanov Heykəli', basis: 'business', ref: 'CB-45' },
  'LOC-0042': { siteId: 'milli-konservatoriya-qarsisi', sourceName: 'Milli Konservatoriya qarşısı', basis: 'business', ref: 'CB-45' },
  'LOC-0036': { siteId: 'axundov', sourceName: 'Axundov', basis: 'business', ref: 'CB-45' },
  'LOC-0043': { siteId: 'space-tv-qarsisi', sourceName: 'Space Tv qarşısı', basis: 'business', ref: 'CB-45' },
  'LOC-0022': { siteId: 'qala-baza', sourceName: 'Qala baza', basis: 'business', ref: 'CB-45' },
  'LOC-0030': { siteId: 'qafur-memmedov', sourceName: 'Qafur Məmmədov', basis: 'business', ref: 'CB-45' },
  'LOC-0041': { siteId: 'dede-qorqud', sourceName: 'Dədə Qorqud', basis: 'business', ref: 'CB-45' },
  // CB-46: «Hə» on the objects that the 2022–2026 workbook v4 brought, each beside the record with the same or a close name.
  'LOC-0009': { siteId: 'fond', sourceName: 'Fond', basis: 'business', ref: 'CB-46' },
  'LOC-0017': { siteId: 'ulduz-qonaq-evi', sourceName: 'Ulduz qonaq evi', basis: 'business', ref: 'CB-46' },
  'LOC-0001': { siteId: 'izmir', sourceName: 'İzmir', basis: 'business', ref: 'CB-46' },
  'LOC-0003': { siteId: 'qubernator', sourceName: 'Qubernator', basis: 'business', ref: 'CB-46' },
  'LOC-0004': { siteId: 'selale', sourceName: 'Şəlalə', basis: 'business', ref: 'CB-46' },
  'LOC-0005': { siteId: 'dagustu', sourceName: 'Dağüstü', basis: 'business', ref: 'CB-46' },
  'LOC-0006': { siteId: 'filarmoniya', sourceName: 'Filarmoniya', basis: 'business', ref: 'CB-46' },
  'LOC-0007': { siteId: 'ataturk', sourceName: 'Atatürk', basis: 'business', ref: 'CB-46' },
  'LOC-0011': { siteId: 'niyazi', sourceName: 'Niyazi', basis: 'business', ref: 'CB-46' },
  'LOC-0012': { siteId: '1-ci-fexri-xiyaban', sourceName: '1-ci Fəxri xiyaban', basis: 'business', ref: 'CB-46' },
  'LOC-0013': { siteId: '2-ci-fexri-xiyaban', sourceName: '2-ci Fəxri xiyaban', basis: 'business', ref: 'CB-46' },
  'LOC-0016': { siteId: 'prezident-aparati-heyeti', sourceName: 'Prezident aparatı həyəti', basis: 'business', ref: 'CB-46' },
  'LOC-0019': { siteId: 'nazirler-kabineti-heyeti', sourceName: 'Nazirlər kabineti həyəti', basis: 'business', ref: 'CB-46' },
  'LOC-0015': { siteId: 'nazirler-kabinetinin-avto-dayanacagi', sourceName: 'Nazirlər kabinetinin avto dayanacağı', basis: 'business', ref: 'CB-46' },
  'LOC-0020': { siteId: 'vetendas-qebulu-merkezi', sourceName: 'Vətəndaş Qəbulu Mərkəzi', basis: 'business', ref: 'CB-46' },
  // CB-47: the object each of these records' money is written under, named in the answer although the names differ.
  'LOC-0008': { siteId: 'azersu', sourceName: 'Azərsu', basis: 'business', ref: 'CB-47' },
  'LOC-0027': { siteId: 'expo', sourceName: 'EXPO', basis: 'business', ref: 'CB-47' },
  'LOC-0044': { siteId: 'hokumet-evi-ve-etrafi-parklar', sourceName: 'Hökümət evi və ətrafı parklar', basis: 'business', ref: 'CB-47' },
  // CB-48: one warehouse serves «Fikrət Əmirov» and «APİ parkı», and its orders are all written under this one object.
  'LOC-0045': { siteId: 'hokumet-evi-ve-etrafi-parklar', sourceName: 'Hökümət evi və ətrafı parklar', basis: 'business', ref: 'CB-48' },
  // The answer named the museum itself (CB-47); the workbook's v6 brought the object under the record's very name.
  'LOC-0010': { siteId: 'muasir-incesenet-muzeyi', sourceName: 'Müasir İncəsənət Muzeyi', basis: 'same-name', ref: 'CB-47' },
}

/**
 * Pairs that look alike but are NOT confirmed — kept apart until the owner answers. They show no money; the panel names
 * the candidate so the owner can confirm or reject it. Several pins on one candidate would need the owner to say which.
 * Empty since 2026-11-30: the seven that were here were confirmed (CB-45) and moved to `FINANCE_LINKS`.
 */
export interface FinanceLinkCandidate {
  siteId: string
  sourceName: string
  /** Why it is not linked yet. */
  question: string
}

export const FINANCE_LINK_CANDIDATES: Readonly<Record<string, FinanceLinkCandidate>> = {}
