/** Pola wspólne: na nich opiera się łączenie zmian z kilku telefonów i kopii zapasowej. */
export interface Meta {
  id: string
  updatedAt: number
  /** Urządzenie, które zrobiło zmianę; rozstrzyga remis przy tym samym czasie. */
  deviceId: string
  deleted: boolean
}

export type BaseUnit = 'g' | 'ml' | 'szt.' | 'opak.'
export type Unit = BaseUnit | 'dag' | 'kg' | 'l' | 'szklanka' | 'łyżka' | 'łyżeczka'

export interface Product extends Meta {
  type: 'produkt'
  name: string
  section: string
  unit: BaseUnit
  /** Wielkość opakowania w jednostce bazowej; null = na wagę lub sztuki. */
  pack: number | null
  /** `ilosc` liczymy dokładnie, `jest` ma tylko stan „jest / nie ma” (przyprawy, olej). */
  tracking: 'ilosc' | 'jest'
  /** Ile waży (lub ile ml ma) jedna sztuka; dla produktu liczonego w opakowaniach: jedno opakowanie. */
  pieceWeight: number | null
  /** Ile gramów waży szklanka 250 ml. */
  glassWeight: number | null
}

export interface Ingredient {
  productId: string
  /** null = do smaku */
  amount: number | null
  unit: Unit
  optional: boolean
}

export interface Dish extends Meta {
  type: 'danie'
  name: string
  category: string
  /** Nieużywane: obiad liczy się zawsze tak, jak wpisano składniki. Zostaje dla zgodności kopii. */
  servings: number
  description: string
  ingredients: Ingredient[]
}

export interface PlanEntry extends Meta {
  type: 'plan'
  /** RRRR-MM-DD */
  date: string
  dishId: string
  servings: number
  cooked: boolean
  createdAt: number
}

/** Zmiana stanu zapasów. Stan produktu to suma ruchów, więc zmiany z dwóch telefonów się dodają. */
export interface StockMove extends Meta {
  type: 'ruch'
  productId: string
  delta: number
  reason: 'zakupy' | 'ugotowane' | 'korekta'
  /** Pozycja planu, która zużyła produkt; potrzebna do cofnięcia „Ugotowane”. */
  planId: string | null
}

export interface ShoppingItem extends Meta {
  type: 'zakup'
  name: string
  /** Ilość wpisana ręcznie, zwykły tekst. */
  quantity: string
  section: string
  done: boolean
  createdAt: number
  productId?: string | null
  /** Ilość w jednostce bazowej produktu. */
  amount?: number | null
  /** true = odhaczona pozycja wyliczona z planu, false = dopisana ręcznie */
  auto?: boolean
}

export interface Settings extends Meta {
  type: 'ustawienia'
  from: string
  to: string
  servings: number
  sections: string[]
}

export type AppRecord = Product | Dish | PlanEntry | StockMove | ShoppingItem | Settings

type WithoutMeta<T> = T extends unknown ? Omit<T, 'updatedAt' | 'deviceId' | 'deleted'> & { deleted?: boolean } : never
/** Rekord do zapisania; datę zmiany i urządzenie uzupełnia baza. */
export type Draft = WithoutMeta<AppRecord>

/** Zawartość kopii zapasowej i pliku na Google Drive. */
export interface SharedFile {
  app: 'co-na-obiad'
  schema: number
  records: AppRecord[]
}

export const SCHEMA = 3
export const SETTINGS_ID = 'ustawienia'
export const CATEGORIES = ['Zupa', 'Drugie danie', 'Dodatek', 'Inne']

export const SECTIONS = [
  'Warzywa i owoce',
  'Pieczywo',
  'Mięso i ryby',
  'Nabiał i jajka',
  'Produkty suche',
  'Przyprawy i oleje',
  'Mrożonki',
  'Napoje',
  'Inne',
]

const HINTS: [RegExp, string][] = [
  [/mrożon/, 'Mrożonki'],
  [/^sól|^pieprz|przypraw|\bolej|oliw|ocet|liść laur|ziele ang|oregano|bazyli|majeranek|curry|kmin|cynamon|papryka (słod|ostr|mielon|wędz)|czosnek gran/, 'Przyprawy i oleje'],
  [/passat|makaron|ryż|kasz|mąk|cuki(er|ru)|przecier|koncentrat|puszk|puszce|fasol|groch|soczewic|bulion|mleko kokos|bułka tarta/, 'Produkty suche'],
  [/cebul|marchew|ziemniak|pomidor|ogór|czosn|papryk|sałat|kapust|pietruszk|seler|\bpor\b|burak|jabłk|banan|cytryn|pieczark|koper|brokuł|cukini|włoszczyzn/, 'Warzywa i owoce'],
  [/chleb|bułk|bagiet|tortill/, 'Pieczywo'],
  [/mięs|kurcz|filet|schab|wołow|wieprz|kiełbas|boczek|szynk|ryb|łoso|dorsz|indyk|łopatk/, 'Mięso i ryby'],
  [/mlek|śmietan|\bser|twaróg|jogurt|masł|jaj|kefir|mozzarell|parmezan/, 'Nabiał i jajka'],
  [/wod[aęy]|\bsok|herbat|kaw[aęy]/, 'Napoje'],
]

export function guessSection(name: string): string {
  const n = name.toLocaleLowerCase('pl')
  return HINTS.find(([re]) => re.test(n))?.[1] ?? 'Inne'
}

/** Produkty, których nie warto liczyć w gramach. */
export function guessTracking(name: string): Product['tracking'] {
  return guessSection(name) === 'Przyprawy i oleje' || /^(mąka|cukier)/i.test(name.trim()) ? 'jest' : 'ilosc'
}

/** Jednostka, w której zwykle mówi się o produkcie; tylko podpowiedź przy pierwszym użyciu. */
export function guessUnit(name: string): Unit {
  const n = name.toLocaleLowerCase('pl')
  if (/passat|puszk|puszce|koncentrat|przecier|mrożon/.test(n)) return 'opak.'
  if (/^(cebul|czosn|papryk(?!a (słod|ostr|mielon|wędz))|cukini|brokuł|kalafior|jaj|cytryn|limonk|jabłk|banan|pomidor(?!ow)|ogór|sałat|por\b|pory\b|bułk(?!a tart)|bagiet|chleb|tortill|awokado|bakłażan|seler|kapust)/.test(n)) return 'szt.'
  if (/^(mlek|śmietan|sok|wod[ay]|bulion|kefir)/.test(n)) return 'ml'
  return 'g'
}
