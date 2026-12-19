import { useEffect, useState } from 'react'
import { dataUrl, getEvolutionChain, getSpecies } from '../../data/loader'
import { chainForGeneration } from '../../data/evolutionEra'
import type { EvolutionNode } from '../../data/types'
import { curatedFor, groupRowsByArea, orderedAreas, type AreaDef, type EncounterRow } from './areas'
import type { LineOf } from './dupes'
import type { UnlockDef } from './unlocks'

/** The games that have a curated area order and unlock map. Slice 1: Emerald only. */
export const NUZLOCKE_GAMES = [{ id: 'emerald', label: 'Pokémon Emerald', generation: 3 }] as const
export type NuzlockeGameId = (typeof NUZLOCKE_GAMES)[number]['id']

export interface NuzlockeData {
  game: string
  generation: number
  rows: EncounterRow[]
  areas: AreaDef[]
  unlocks: UnlockDef[]
  rowsByArea: Map<string, EncounterRow[]>
  lineOf: LineOf
}

const cache = new Map<string, Promise<NuzlockeData>>()

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(dataUrl(path))
  if (!res.ok) throw new Error(`${path}: ${res.status}`)
  return (await res.json()) as T
}

function ids(node: EvolutionNode, out: number[] = []): number[] {
  out.push(node.species_id)
  for (const c of node.evolves_to) ids(c, out)
  return out
}

/** Evolution line under the run's generation, never a fresh index (chainForGeneration). */
export function makeLineOf(generation: number): LineOf {
  const memo = new Map<number, readonly number[]>()
  return (speciesId) => {
    const hit = memo.get(speciesId)
    if (hit) return hit
    const sp = getSpecies(speciesId)
    const chain = sp?.evolution_chain_id != null ? getEvolutionChain(sp.evolution_chain_id) : undefined
    const scoped = chain ? chainForGeneration(chain, generation, speciesId) : undefined
    const line = scoped ? ids(scoped.chain) : [speciesId]
    memo.set(speciesId, line)
    return line
  }
}

export function loadNuzlockeData(game: string): Promise<NuzlockeData> {
  const meta = NUZLOCKE_GAMES.find((g) => g.id === game)
  if (!meta) return Promise.reject(new Error(`No Nuzlocke data for ${game}`))
  let p = cache.get(game)
  if (!p) {
    p = Promise.all([
      fetchJson<EncounterRow[]>(`encounters/${game}.json`),
      fetchJson<{ records: never[] }>('curated/nuzlocke-areas.json'),
      fetchJson<{ records: never[] }>('curated/nuzlocke-unlocks.json'),
    ]).then(([rows, areaFile, unlockFile]) => {
      const areas = orderedAreas(curatedFor<Omit<AreaDef, 'id'>>(areaFile.records, meta.generation, game) as AreaDef[])
      const unlocks = curatedFor<Omit<UnlockDef, 'id'>>(unlockFile.records, meta.generation, game) as UnlockDef[]
      return {
        game,
        generation: meta.generation,
        rows,
        areas,
        unlocks,
        rowsByArea: groupRowsByArea(rows, areas),
        lineOf: makeLineOf(meta.generation),
      }
    })
    p.catch(() => cache.delete(game))
    cache.set(game, p)
  }
  return p
}

export type DataState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: NuzlockeData }

type Settled = { game: string; state: Exclude<DataState, { status: 'loading' }> }

export function useNuzlockeData(game: string | undefined): DataState {
  const [settled, setSettled] = useState<Settled | null>(null)
  useEffect(() => {
    if (!game) return
    let live = true
    loadNuzlockeData(game).then(
      (data) => live && setSettled({ game, state: { status: 'ready', data } }),
      (e: unknown) => live && setSettled({ game, state: { status: 'error', message: e instanceof Error ? e.message : String(e) } }),
    )
    return () => {
      live = false
    }
  }, [game])
  return settled && settled.game === game ? settled.state : { status: 'loading' }
}
