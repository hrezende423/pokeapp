import { IconChevronDown, IconChevronLeft, IconChevronRight, IconChevronUp, IconLock, IconMinus, IconPlus } from '@tabler/icons-react'
import { useCallback, useEffect, useState } from 'react'
import { loadTrainers } from '../../data/trainers'
import { bossesOf, type Boss } from './bosses'
import { getSpecies } from '../../data/loader'
import { useNuzlockeData, type DataState } from './data'
import { activeRun, updateRun, withEvent, withUnlock, type Run, type RunEvent } from './model'
import { nuzlockeDocument } from './nuzlockeStore'

export const speciesName = (id: number): string => getSpecies(id)?.display_name ?? `#${id}`

export const METHOD_LABEL: Record<string, string> = {
  walk: 'Walk',
  surf: 'Surf',
  'old-rod': 'Old Rod',
  'good-rod': 'Good Rod',
  'super-rod': 'Super Rod',
  'rock-smash': 'Rock Smash',
  'devon-scope': 'Devon Scope',
  'wailmer-pail': 'Wailmer Pail',
  seaweed: 'Seaweed (Dive)',
  static: 'Static',
  gift: 'Gift',
  'gift-egg': 'Egg gift',
  'npc-trade': 'Trade',
  'roaming-grass': 'Roaming (land)',
  'roaming-water': 'Roaming (water)',
  'feebas-tile-fishing': 'Feebas tiles',
  'colosseum-bonus-disc-jpn': 'Bonus Disc (JP)',
}
export const methodLabel = (m: string): string => METHOD_LABEL[m] ?? m

export const Ic = { Back: IconChevronLeft, Chev: IconChevronRight, Down: IconChevronDown, Up: IconChevronUp, Lock: IconLock, Minus: IconMinus, Plus: IconPlus }

let eventSeq = 0
export function eventId(): string {
  eventSeq += 1
  return `ev-${Date.now().toString(36)}-${eventSeq}`
}

/** The saved document, the active run and its game's data, plus the only ways to change the run. */
export function useRunContext() {
  const doc = nuzlockeDocument.useDocument()
  const run = activeRun(doc)
  const state: DataState = useNuzlockeData(run?.game)
  const mutate = useCallback(
    (fn: (r: Run) => Run) => {
      if (!run) return
      nuzlockeDocument.update((d) => updateRun(d, run.id, fn))
    },
    [run],
  )
  const addEvent = useCallback((e: RunEvent) => mutate((r) => withEvent(r, e)), [mutate])
  const setUnlock = useCallback((id: string, on: boolean) => mutate((r) => withUnlock(r, id, on)), [mutate])
  return { doc, run, state, mutate, addEvent, setUnlock }
}

/** The game's bosses in play order, loaded on first use (the trainer bundle is large). */
export function useBosses(game: string): Boss[] | null {
  const [state, setState] = useState<{ game: string; bosses: Boss[] } | null>(null)
  useEffect(() => {
    let live = true
    loadTrainers(game).then(
      (p) => live && setState({ game, bosses: bossesOf(p.trainers) }),
      () => live && setState({ game, bosses: [] }),
    )
    return () => {
      live = false
    }
  }, [game])
  return state && state.game === game ? state.bosses : null
}
