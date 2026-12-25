import { guessSection, guessTracking, type BaseUnit, type Draft, type Ingredient, type Product, type Unit } from '../model'
import { findProduct } from './data'

/** nazwa: [jednostka, opakowanie, waga sztuki] */
const PRODUCTS: Record<string, [BaseUnit, number | null, number | null]> = {
  Makaron: ['g', 500, null],
  Ryż: ['g', 400, null],
  'Kasza gryczana': ['g', 400, null],
  'Passata pomidorowa': ['g', 700, null],
  'Mleko kokosowe': ['ml', 400, null],
  'Bułka tarta': ['g', 500, null],
  Ziemniaki: ['g', null, 150],
  Cebula: ['szt.', null, null],
  Czosnek: ['szt.', null, null],
  Marchew: ['g', null, 100],
  Pietruszka: ['g', null, 80],
  Papryka: ['szt.', null, null],
  Cukinia: ['szt.', null, null],
  Brokuł: ['szt.', null, null],
  'Ogórki kiszone': ['g', 500, null],
  'Mięso mielone': ['g', 500, null],
  Schab: ['g', null, null],
  'Łopatka wieprzowa': ['g', null, null],
  'Filet z kurczaka': ['g', null, null],
  Kiełbasa: ['g', null, null],
  'Filet z łososia': ['g', null, null],
  Jajka: ['szt.', 10, null],
  Mleko: ['ml', 1000, null],
  Twaróg: ['g', 250, null],
  'Śmietana 18%': ['ml', 200, null],
}

const DISHES: [string, string, string, string][] = [
  ['Spaghetti bolognese', 'Drugie danie', 'Makaron 400 g; Mięso mielone 500 g; Passata pomidorowa 700 g; Cebula 1 szt.; Oregano; Oliwa; Sól; Pieprz', 'Podsmaż cebulę i mięso, wlej passatę, dopraw i duś około 20 minut. Podaj z ugotowanym makaronem.'],
  ['Zupa pomidorowa', 'Zupa', 'Passata pomidorowa 700 g; Makaron 200 g; Marchew 200 g; Pietruszka 80 g; Śmietana 18% 100 ml; Sól; Pieprz', 'Ugotuj wywar z warzyw, dodaj passatę, dopraw i zabiel śmietaną. Podaj z makaronem.'],
  ['Kotlety schabowe z ziemniakami', 'Drugie danie', 'Schab 600 g; Ziemniaki 1000 g; Jajka 2 szt.; Bułka tarta 100 g; Mąka pszenna; Olej; Sól; Pieprz', 'Rozbij kotlety, obtocz w mące, jajku i bułce, usmaż na złoto. Podaj z ziemniakami.'],
  ['Kurczak curry z ryżem', 'Drugie danie', 'Filet z kurczaka 500 g; Ryż 300 g; Mleko kokosowe 400 ml; Papryka 1 szt.; Cebula 1 szt.; Curry; Olej; Sól', 'Podsmaż cebulę, kurczaka i paprykę z curry, wlej mleko kokosowe i duś, aż mięso nie będzie różowe w środku. Podaj z ryżem.'],
  ['Naleśniki z twarogiem', 'Drugie danie', 'Mleko 500 ml; Jajka 2 szt.; Twaróg 500 g; Mąka pszenna; Cukier; Olej', 'Wymieszaj mleko, jajka i mąkę na rzadkie ciasto, usmaż naleśniki i przełóż osłodzonym twarogiem.'],
  ['Zupa ogórkowa', 'Zupa', 'Ogórki kiszone 500 g; Ziemniaki 600 g; Marchew 200 g; Pietruszka 80 g; Śmietana 18% 100 ml; Sól; Pieprz', 'Ugotuj warzywa z ziemniakami do miękkości, dodaj starte ogórki, zagotuj i zabiel śmietaną.'],
  ['Leczo', 'Drugie danie', 'Papryka 3 szt.; Cukinia 1 szt.; Cebula 2 szt.; Kiełbasa 400 g; Passata pomidorowa 700 g; Olej; Sól; Pieprz', 'Podsmaż kiełbasę z cebulą, dodaj paprykę i cukinię, wlej passatę i duś do miękkości.'],
  ['Gulasz z kaszą', 'Drugie danie', 'Łopatka wieprzowa 700 g; Kasza gryczana 300 g; Cebula 2 szt.; Papryka 1 szt.; Olej; Sól; Pieprz', 'Obsmaż mięso i cebulę, podlej wodą i duś około 1,5 godziny. Pod koniec dodaj paprykę. Podaj z kaszą.'],
  ['Łosoś z ryżem i brokułem', 'Drugie danie', 'Filet z łososia 600 g; Ryż 300 g; Brokuł 1 szt.; Oliwa; Sól; Pieprz', 'Upiecz łososia około 15 minut w 190°C. Podaj z ryżem i ugotowanym brokułem.'],
]

export function sampleDrafts(existing: Product[]): Draft[] {
  const products = [...existing]
  const drafts: Draft[] = []
  for (const [name, category, list, description] of DISHES) {
    const ingredients = list.split('; ').map((text): Ingredient => {
      const m = text.match(/^(.*) (\d+) (g|ml|szt\.)$/)
      const productName = m ? m[1] : text
      let p = findProduct(products, productName)
      if (!p) {
        const [unit, pack, pieceWeight] = PRODUCTS[productName] ?? ['g', null, null]
        const draft = {
          id: crypto.randomUUID(), type: 'produkt' as const, name: productName, section: guessSection(productName),
          unit, pack, pieceWeight, glassWeight: null, tracking: guessTracking(productName),
        }
        drafts.push(draft)
        products.push((p = { ...draft, updatedAt: 0, deviceId: '', deleted: false }))
      }
      return { productId: p.id, amount: m ? Number(m[2]) : null, unit: (m?.[3] as Unit) ?? p.unit, optional: false }
    })
    drafts.push({ id: crypto.randomUUID(), type: 'danie', name, category, servings: 4, description, ingredients })
  }
  return drafts
}
