import { lazy, Suspense, type ReactNode } from 'react'

/* One chunk per screen group: none imports the encounter data until a screen opens. */
const Run = lazy(() => import('./RunPage').then((m) => ({ default: m.RunPage })))
const Areas = lazy(() => import('./AreasPage').then((m) => ({ default: m.AreasPage })))
const Repel = lazy(() => import('./RepelPage').then((m) => ({ default: m.RepelPage })))
const Species = lazy(() => import('./SpeciesPage').then((m) => ({ default: m.SpeciesPage })))

const Wrap = ({ children }: { children: ReactNode }) => <Suspense fallback={<p>Loading Nuzlocke…</p>}>{children}</Suspense>

export const NuzlockeRunLazy = () => <Wrap><Run /></Wrap>
export const NuzlockeAreasLazy = () => <Wrap><Areas /></Wrap>
export const NuzlockeSpeciesLazy = () => <Wrap><Species /></Wrap>
export const NuzlockeRepelLazy = () => <Wrap><Repel /></Wrap>
