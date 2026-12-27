import { describe, expect, it } from 'vitest'
import { plantDisplayName, plantSearchText, plantSpeciesLine, plantSpeciesName } from './plantDisplayName'

const basePlant = {
  id: 1,
  name: 'Gatenplant in de hoek',
  species: 'Monstera deliciosa',
  species_common_name_nl: 'Gatenplant',
  species_common_name_en: 'Swiss cheese plant',
}

describe('plantDisplayName', () => {
  it('shows the name the owner gave the plant, in both languages', () => {
    expect(plantDisplayName(basePlant, 'nl-NL')).toBe('Gatenplant in de hoek')
    expect(plantDisplayName(basePlant, 'en-GB')).toBe('Gatenplant in de hoek')
  })

  it.each(['Gatenplant', 'gatenplant ', 'Swiss cheese plant', 'Monstera deliciosa'])(
    'translates a name that is only the species: %s', (name) => {
      expect(plantDisplayName({ ...basePlant, name }, 'nl-NL')).toBe('Gatenplant')
      expect(plantDisplayName({ ...basePlant, name }, 'en-GB')).toBe('Swiss cheese plant')
    },
  )

  it('falls back to known English names for old rows missing common_name_en', () => {
    expect(plantDisplayName({
      name: 'Framboos',
      species: 'Framboos',
      species_common_name_nl: 'Framboos',
      species_common_name_en: null,
    }, 'en-GB')).toBe('Raspberry')

    expect(plantDisplayName({
      name: 'Blauwe bes',
      species: null,
      species_common_name_nl: null,
      species_common_name_en: null,
    }, 'en-GB')).toBe('Blueberry')
  })

  it('falls back to the user-entered plant name when the localized species name is missing', () => {
    expect(plantDisplayName({
      ...basePlant,
      species_common_name_en: '   ',
      species_common_name_nl: 'Gatenplant',
    }, 'en-GB')).toBe('Gatenplant in de hoek')
  })

  it('falls back to the user-entered plant name when no localized or known common name exists', () => {
    expect(plantDisplayName({ ...basePlant, species_common_name_en: '   ' }, 'en-GB')).toBe('Gatenplant in de hoek')
    expect(plantDisplayName({ ...basePlant, species_common_name_nl: null }, 'nl-NL')).toBe('Gatenplant in de hoek')
  })
})

describe('plantSpeciesLine', () => {
  it('names the species under an own name', () => {
    expect(plantSpeciesLine(basePlant, 'nl-NL')).toBe('Gatenplant · Monstera deliciosa')
    expect(plantSpeciesLine(basePlant, 'en-GB')).toBe('Swiss cheese plant · Monstera deliciosa')
  })

  it('does not repeat the name above it', () => {
    expect(plantSpeciesLine({ ...basePlant, name: 'Gatenplant' }, 'nl-NL')).toBe('Monstera deliciosa')
    expect(plantSpeciesLine({ ...basePlant, name: 'Gatenplant', species: 'gatenplant' }, 'nl-NL')).toBeNull()
    expect(plantSpeciesLine({ ...basePlant, name: 'Gatenplant', species: 'Gatenplant' }, 'en-GB')).toBeNull()
  })

  it('stays empty without a species', () => {
    expect(plantSpeciesLine({ name: 'Bolletje' }, 'nl-NL')).toBeNull()
  })
})

describe('plantSpeciesName', () => {
  it('ignores the nickname where others look', () => {
    expect(plantSpeciesName(basePlant, 'nl-NL')).toBe('Gatenplant')
    expect(plantSpeciesName(basePlant, 'en-GB')).toBe('Swiss cheese plant')
  })
})

describe('plantSearchText', () => {
  it('includes displayed and raw names so localized plant cards remain searchable', () => {
    expect(plantSearchText(basePlant, 'en-GB')).toContain('swiss cheese plant')
    expect(plantSearchText(basePlant, 'en-GB')).toContain('gatenplant in de hoek')
    expect(plantSearchText(basePlant, 'en-GB')).toContain('monstera deliciosa')
  })
})
