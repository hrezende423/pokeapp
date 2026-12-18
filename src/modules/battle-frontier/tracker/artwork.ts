/**
 * The tracker's "Show artwork" box: with it ticked, every species picker draws
 * the Team Library card of its pick above it (SpeciesArt.tsx). The setting is
 * the DEVICE's, not the run's or the account's: localStorage under its own key,
 * outside the tracker document, so it is never exported, imported or synced.
 * Off unless ticked; a storage that throws reads as off and keeps the session's.
 */

import { createContext, useContext, useState } from 'react'

export const ARTWORK_STORAGE_KEY = 'pokeapp:tracker-artwork'

function readStored(): boolean {
  try {
    return localStorage.getItem(ARTWORK_STORAGE_KEY) === 'on'
  } catch {
    return false
  }
}

/** The box's state and its setter, read once from storage and written on every change. */
export function useArtworkSetting(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(readStored)
  const set = (next: boolean) => {
    setOn(next)
    try {
      localStorage.setItem(ARTWORK_STORAGE_KEY, next ? 'on' : 'off')
    } catch {
      /* The session keeps it; the next visit starts off. */
    }
  }
  return [on, set]
}

/** Whether the pickers under this provider draw their card. */
export const ArtworkContext = createContext(false)

export const useArtwork = () => useContext(ArtworkContext)
