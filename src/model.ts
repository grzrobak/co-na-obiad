/** Pola wspólne: na nich opiera się łączenie zmian z kilku telefonów. */
export interface Meta {
  id: string
  updatedAt: number
  /** Urządzenie, które zrobiło zmianę; rozstrzyga remis przy tym samym czasie. */
  deviceId: string
  deleted: boolean
}

export interface ShoppingItem extends Meta {
  type: 'zakup'
  name: string
  quantity: string
  section: string
  done: boolean
  createdAt: number
}

/** W kolejnych etapach dojdą tu dania, plan i ruchy zapasów. */
export type AppRecord = ShoppingItem

/** Zawartość pliku na Google Drive. */
export interface SharedFile {
  app: 'co-na-obiad'
  schema: number
  records: AppRecord[]
}

export const SCHEMA = 1

export const SECTIONS = [
  'Warzywa i owoce',
  'Pieczywo',
  'Mięso i ryby',
  'Nabiał i jajka',
  'Produkty suche',
  'Mrożonki',
  'Napoje',
  'Inne',
] as const

const HINTS: [RegExp, string][] = [
  [/mrożon/, 'Mrożonki'],
  [/passat|makaron|ryż|kasz|mąk|cuki(er|ru)|sól|pieprz|olej|oliw|przecier|koncentrat|puszk|fasol|groch|soczewic|przypraw|ocet/, 'Produkty suche'],
  [/cebul|marchew|ziemniak|pomidor|ogór|czosn|papryk|sałat|kapust|pietruszk|seler|\bpor\b|burak|jabłk|banan|cytryn|pieczark|koper|brokuł|cukini/, 'Warzywa i owoce'],
  [/chleb|bułk|bagiet|tortill/, 'Pieczywo'],
  [/mięs|kurcz|filet|schab|wołow|wieprz|kiełbas|boczek|szynk|ryb|łoso|dorsz|indyk/, 'Mięso i ryby'],
  [/mlek|śmietan|\bser|twaróg|jogurt|masł|jaj|kefir|mozzarell|parmezan/, 'Nabiał i jajka'],
  [/wod[aęy]|\bsok|herbat|kaw[aęy]/, 'Napoje'],
]

export function guessSection(name: string): string {
  const n = name.toLocaleLowerCase('pl')
  return HINTS.find(([re]) => re.test(n))?.[1] ?? 'Inne'
}
