type PlantNameSource = {
  name: string
  species?: string | null
  species_common_name_nl?: string | null
  species_common_name_en?: string | null
}

const DUTCH_TO_ENGLISH_COMMON_NAMES: Record<string, string> = {
  aardbei: 'Strawberry',
  aardbeien: 'Strawberry',
  framboos: 'Raspberry',
  frambozen: 'Raspberry',
  'blauwe bes': 'Blueberry',
  'blauwe-bes': 'Blueberry',
  bosbes: 'Blueberry',
  'rode bes': 'Redcurrant',
  'rode-bes': 'Redcurrant',
  aalbes: 'Redcurrant',
  kruisbes: 'Gooseberry',
  braam: 'Blackberry',
  bramen: 'Blackberry',
  druif: 'Grape',
  druiven: 'Grape',
  appel: 'Apple',
  peer: 'Pear',
  kers: 'Cherry',
  kersen: 'Cherry',
  pruim: 'Plum',
  vijg: 'Fig',
  laurier: 'Bay Laurel',
  tijm: 'Thyme',
  rozemarijn: 'Rosemary',
  salie: 'Sage',
  munt: 'Mint',
  bieslook: 'Chives',
  peterselie: 'Parsley',
  basilicum: 'Basil',
  lavendel: 'Lavender',
  klimroos: 'Climbing Rose',
  struikroos: 'Shrub Rose',
  roos: 'Rose',
  hortensia: 'Hydrangea',
  zonnehoed: 'Purple Coneflower',
  vingerhoedskruid: 'Foxglove',
  pannenkoekenplant: 'Chinese Money Plant',
  kattenstaart: 'Loosestrife',
  goudsbloem: 'Marigold',
  afrikaantje: 'French Marigold',
}

function textOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function normaliseDutchName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

function knownEnglishName(...candidates: (string | null | undefined)[]): string | null {
  for (const candidate of candidates) {
    const text = textOrNull(candidate)
    const english = text && DUTCH_TO_ENGLISH_COMMON_NAMES[normaliseDutchName(text)]
    if (english) return english
  }
  return null
}

function speciesCommonName(plant: PlantNameSource, locale: string): string | null {
  return textOrNull(locale.startsWith('en') ? plant.species_common_name_en : plant.species_common_name_nl)
}

/** The species by its everyday name, whatever the owner calls the plant. For
 *  places where other people look: a nickname means nothing to them. */
export function plantSpeciesName(plant: PlantNameSource, locale: string): string {
  return speciesCommonName(plant, locale)
    ?? (locale.startsWith('en') ? knownEnglishName(plant.species_common_name_nl, plant.species, plant.name) : null)
    ?? plant.name
}

/** The plant's own name, as its owner typed it. A name that is just the
 *  species' name (what the app fills in) follows the language instead. */
export function plantDisplayName(plant: PlantNameSource, locale: string): string {
  const own = normaliseDutchName(plant.name)
  const isSpeciesName = [plant.species, plant.species_common_name_nl, plant.species_common_name_en]
    .some((name) => textOrNull(name) !== null && normaliseDutchName(name!) === own)
  if (isSpeciesName || !own) return plantSpeciesName(plant, locale)
  return (locale.startsWith('en') ? knownEnglishName(plant.name) : null) ?? plant.name
}

/** The line under the name: the species, everyday name first, without
 *  repeating what the name already says. */
export function plantSpeciesLine(plant: PlantNameSource, locale: string): string | null {
  const shown = new Set([normaliseDutchName(plantDisplayName(plant, locale))])
  const parts: string[] = []
  for (const part of [speciesCommonName(plant, locale), textOrNull(plant.species)]) {
    if (!part || shown.has(normaliseDutchName(part))) continue
    // `species` can hold the Dutch common name; that is no news in English.
    if (part === plant.species?.trim() && speciesCommonName(plant, locale)
      && normaliseDutchName(part) === normaliseDutchName(plant.species_common_name_nl ?? '')) continue
    shown.add(normaliseDutchName(part))
    parts.push(part)
  }
  return parts.length ? parts.join(' · ') : null
}

export function plantSearchText(plant: PlantNameSource, locale: string): string {
  return [
    plantDisplayName(plant, locale),
    plant.name,
    plant.species,
    plant.species_common_name_nl,
    plant.species_common_name_en,
  ]
    .map(textOrNull)
    .filter((value): value is string => value !== null)
    .join(' ')
    .toLowerCase()
}
