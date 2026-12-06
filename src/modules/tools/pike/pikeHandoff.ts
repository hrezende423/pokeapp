/**
 * A ONE-SHOT PREFILL for the Battle Pike room odds tool, so the Challenge Tracker's
 * Pike panel can open it on the hallway being logged without the tool learning
 * anything about the tracker (the Damage Calculator's damageCalcHandoff.ts pattern).
 *
 * The caller puts a prefill here and navigates; the tool's state initializers READ
 * it (pure: StrictMode runs them twice) and an effect after mount clears it, by id,
 * so a later visit opens on the defaults again.
 */

export interface PikePrefill {
  id: number
  healingDisabled: boolean
  /** Party order: able with no status, able with a status, fainted. */
  slots: ('healthy' | 'status' | 'fainted')[]
  /** The win streak at the hallway. */
  streak: number
  /** Pike symbols held: 0, 1 or 2. */
  symbols: number
}

let pending: PikePrefill | null = null
let seq = 0

export function setPikePrefill(p: Omit<PikePrefill, 'id'>): void {
  pending = { ...p, id: ++seq }
}

export function peekPikePrefill(): PikePrefill | null {
  return pending
}

export function clearPikePrefill(id: number): void {
  if (pending?.id === id) pending = null
}
