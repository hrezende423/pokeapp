/**
 * The Build a Frontier Pokémon's Team Library card draws (FrontierMemberCardV2):
 * stamped with the facility's generation, the ability resolved from its slot as
 * of that generation. PURE apart from the eager species bundle.
 */

import { getSpecies, resolveAbilitiesForGeneration } from '../../../data'
import type { StatSpread } from '../../../data/trainers'
import { MOVE_SLOTS, type Build } from '../model'

/** The fields a Frontier Pokémon has, whichever bundle it comes from. */
export interface FrontierMon {
  species_id?: number
  pokemon_id?: number
  moves: number[]
  item_id: number | null
  nature_id?: number | null
  evs?: StatSpread | null
  ability_slot?: number
  gender?: 'M' | 'F' | null
}

const STAT_KEYS = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'] as const

/** The Build the compact card draws; null when the species is not in the bundle. */
export function frontierBuild(mon: FrontierMon, generation: number, id: string, iv = 0): Build | null {
  const species = mon.species_id != null ? getSpecies(mon.species_id) : undefined
  if (!species) return null
  const variety = species.varieties.find((v) => v.pokemon_id === mon.pokemon_id) ?? species.varieties.find((v) => v.is_default)
  if (!variety) return null
  let abilityId: number | null = null
  if (generation >= 3 && mon.ability_slot != null) {
    const normal = resolveAbilitiesForGeneration(variety, generation).filter((a) => !a.is_hidden)
    abilityId = (normal[mon.ability_slot] ?? normal[0])?.ability.id ?? null
  }
  const moveIds: (number | null)[] = mon.moves.slice(0, MOVE_SLOTS)
  while (moveIds.length < MOVE_SLOTS) moveIds.push(null)
  return {
    id,
    generation,
    speciesId: species.id,
    pokemonId: variety.pokemon_id,
    nickname: '',
    gender: mon.gender === 'M' ? 'male' : mon.gender === 'F' ? 'female' : null,
    shiny: false,
    level: 50,
    friendship: 255,
    itemId: mon.item_id,
    abilityId,
    natureId: mon.nature_id ?? null,
    moveIds,
    effort: Object.fromEntries(STAT_KEYS.map((k) => [k, mon.evs?.[k] ?? 0])),
    individual: Object.fromEntries(STAT_KEYS.map((k) => [k, iv])),
    tags: [],
    notes: '',
  }
}
