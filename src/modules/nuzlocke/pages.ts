/**
 * The Nuzlocke tab's nav registration, the arrangement battle-frontier/pages.ts uses.
 *
 * LAZY: nothing here imports the encounter data or the screens; they load on
 * first open. The saved document IS imported here, eagerly, so the account menu's
 * export/import finds it (nuzlockeStore.ts imports only the pure model).
 */
import type { ComponentType } from 'react'
import { NuzlockeAreasLazy, NuzlockeRepelLazy, NuzlockeRunLazy, NuzlockeSpeciesLazy } from './NuzlockeLazy'
import './nuzlockeStore'

export const NUZLOCKE_PAGES = [
  { id: 'nuzlocke-run', label: 'Run', Component: NuzlockeRunLazy },
  { id: 'nuzlocke-areas', label: 'Areas', Component: NuzlockeAreasLazy },
  { id: 'nuzlocke-species', label: 'Species', Component: NuzlockeSpeciesLazy },
  { id: 'nuzlocke-repel', label: 'Repel', Component: NuzlockeRepelLazy },
] as const

export type NuzlockePageId = (typeof NUZLOCKE_PAGES)[number]['id']

export function findNuzlockePage(id: string): { id: NuzlockePageId; label: string; Component: ComponentType } | undefined {
  const page = NUZLOCKE_PAGES.find((p) => p.id === id)
  return page ? { id: page.id, label: page.label, Component: page.Component } : undefined
}
