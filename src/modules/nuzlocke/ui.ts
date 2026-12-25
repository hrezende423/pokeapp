import { useSyncExternalStore } from 'react'

/**
 * Module-local UI state, not saved: which area is open on the Areas page.
 * A tiny store (not React state) so the species list can jump straight to an
 * area on the other page. The saved run lives in nuzlockeStore.ts.
 */
let areaId: string | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function setOpenArea(id: string | null): void {
  if (areaId === id) return
  areaId = id
  emit()
}

export function useOpenArea(): string | null {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => areaId,
    () => null,
  )
}
