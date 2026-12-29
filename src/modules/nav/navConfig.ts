import { findFrontierPage, type FrontierPageId } from '../battle-frontier/pages'
import { findNuzlockePage, type NuzlockePageId } from '../nuzlocke/pages'
import { findCalculatorsPage, type CalculatorsPageId } from '../calculators/pages'
import { findCollectionPage, type CollectionPageId } from '../collection/pages'
import { StubPage } from '../stubs/StubPage'
import { STUB_PAGES, findStub, type StubPageId } from '../stubs/stubPages'
import { findTeamBuildingPage, type TbPageId } from '../team-builder/pages'
import { findTeamMatchupPage, type TeamMatchupPageId } from '../team-matchup/pages'
import { TOOLS_PAGES, findToolsPage, type ToolsPageId } from '../tools/pages'
import {
  TYPE_COVERAGE_PAGES,
  findTypeCoveragePage,
  type TypeCoveragePageId,
} from '../typecoverage/pages'
import { DEX_MODULES, findModule, type DexModuleId } from './registry'
import type { ComponentType } from 'react'

/**
 * The whole nav, as data.
 *
 * Every tab and every dropdown entry is declared in NAV_TABS below, and NavMenu
 * renders all of them through one path. Adding, removing, reordering or nesting
 * an item is an edit to this file only -- no JSX, no new component, no change to
 * any render logic. That is the point: this list is expected to keep changing.
 *
 * The Pokepedia tab's entries are not listed here at all; they are derived from
 * DEX_MODULES, so a newly registered dex still appears on its own. registry.ts
 * stays the single source of truth for what a dex is.
 */

/**
 * Anything the shell can render: a dex module, a Team Building screen, or one of
 * the remaining stub destinations.
 *
 * Team Building's ids join as a THIRD source rather than folding into either of
 * the others: they are not dexes (no per-entry selection), and they are no longer
 * stubs (they have a real component). Keeping them separate is what lets findPage
 * resolve them without a stub fallback swallowing a real screen.
 */
export type PageId =
  | DexModuleId
  | TbPageId
  | TypeCoveragePageId
  | CalculatorsPageId
  | TeamMatchupPageId
  | ToolsPageId
  | CollectionPageId
  | FrontierPageId
  | NuzlockePageId
  | StubPageId

export interface NavPageEntry {
  /** The page this entry opens. */
  id: PageId
  label: string
  /**
   * Nested entries, for an item that expands into its own list rather than
   * being a leaf. Declared here and rendered generically, so giving Calculators
   * its sub-items later is a data edit like any other -- no render change.
   */
  children?: readonly NavEntry[]
}

/** A heading over its own entries: not a page itself, clicking it opens `opens`. */
export interface NavHeadingEntry {
  /** Stable slug, never a PageId. Drives the test ids. */
  id: string
  label: string
  opens: PageId
  children: readonly NavEntry[]
}

export type NavEntry = NavPageEntry | NavHeadingEntry

export interface NavTab {
  /** Stable slug. Drives the trigger and dropdown test ids. */
  id: string
  label: string
  /** Set when the trigger is itself a destination rather than only a menu. */
  destination?: PageId
  /**
   * Test id for a wrapper element around this tab's entries. The Pokepedia tab
   * uses it so `dex-switcher` still resolves to exactly the registered dex
   * buttons, in registry order.
   */
  itemsTestId?: string
  entries: readonly NavEntry[]
  /**
   * Pages that belong to this tab without being a dropdown line: the tool pages,
   * reached from the Tools index. The tab still reads as "you are here" on them.
   */
  alsoActiveFor?: readonly PageId[]
}

/** Entries from STUB_PAGES, in the order named here rather than declaration order. */
const stubs = (...ids: readonly StubPageId[]): readonly NavEntry[] =>
  ids.map((id) => ({ id, label: findStub(id)?.label ?? id }))

/** Entries from the Team Building registry, same pattern as `stubs`. */
const teamBuilding = (...ids: readonly TbPageId[]): readonly NavEntry[] =>
  ids.map((id) => ({ id, label: findTeamBuildingPage(id)?.label ?? id }))

export const NAV_TABS: readonly NavTab[] = [
  {
    id: 'pokepedia',
    label: 'Poképedia',
    /* Clicking the word opens the Pokédex, the tab's first dex. */
    destination: 'pokedex',
    itemsTestId: 'dex-switcher',
    /*
      THE DEXES AND NOTHING ELSE, in registry order. Type Coverage sat here until
      2026-10-11 and moved to Tools on the owner's request: it is not a dex (no
      entry list, no per-entry selection), it is a tool you ask a question of.
    */
    entries: DEX_MODULES.map((m) => ({ id: m.id, label: m.label })),
  },
  {
    id: 'team-building',
    label: 'Team Building',
    /*
      NEW TEAM AND NEW BUILD LEAD, which is the "entry point directly in the
      dropdown" the spec asks for: creating either must not require landing on a
      list screen first. The two list screens follow, then the one entry here
      that is still a stub.
    */
    entries: [
      ...teamBuilding('new-team', 'new-build', 'my-teams', 'build-library'),
      /* The Collection (owner, 2026-10-15): caught Pokemon as they stand now. */
      { id: 'collection', label: 'Collection' },
    ],
  },
  {
    id: 'challenges',
    label: 'Challenges',
    /* Battle Frontier and Nuzlocke, one tab each until the owner joined them
       (2026-12-29). Clicking the word opens the first screen in the list. */
    destination: 'frontier-facilities',
    entries: [
      {
        /* Emerald (Gen 3) and the games in its own game row: under any other
           generation every screen shows one notice (no selector of its own). */
        id: 'battle-frontier',
        label: 'Battle Frontier',
        opens: 'frontier-facilities',
        children: [
          { id: 'frontier-facilities', label: 'Facilities' },
          { id: 'frontier-brains', label: 'Brains' },
          { id: 'frontier-tracker', label: 'Challenge Tracker' },
          { id: 'frontier-sets', label: 'Sets & Trainers' },
          { id: 'frontier-speed', label: 'Trainer Hill & Tower' },
        ],
      },
      {
        /* A playthrough's game is its own scope (the fifth sanctioned exception to
           the global selector, root CLAUDE.md). */
        id: 'nuzlocke',
        label: 'Nuzlocke',
        opens: 'nuzlocke-run',
        children: [
          { id: 'nuzlocke-run', label: 'Run' },
          { id: 'nuzlocke-areas', label: 'Areas' },
          { id: 'nuzlocke-species', label: 'Species' },
          { id: 'nuzlocke-repel', label: 'Repel' },
        ],
      },
    ],
  },
  {
    id: 'tools',
    label: 'Tools',
    /* Clicking the word opens the Tools index (owner, 2026-10-15): every tool,
       grouped. The dropdown below is unchanged. */
    destination: 'tools',
    alsoActiveFor: TOOLS_PAGES.map((p) => p.id),
    /*
      CALCULATORS LEADS, and is a real screen now rather than a stub -- see
      calculators/pages.ts. The four small tools are tabs of ONE screen (the Type
      Coverage shape); the Damage Calculator is its own page, nested under it as
      the first `children` entry the nav has used.

      TYPE COVERAGE FOLLOWS IT (owner, 2026-10-11), moved here from Poképedia:
      like the calculators it answers a question rather than listing entries.
    */
    entries: [
      {
        id: 'calculators',
        label: 'Calculators',
        children: [{ id: 'damage-calculator', label: 'Damage Calculator' }],
      },
      ...TYPE_COVERAGE_PAGES.map((p) => ({ id: p.id, label: p.label })),
      /* Team Matchup graduated the Battle Simulator stub, in its place. */
      /* Graduated as Tools #13; same id, same line. */
      { id: 'compare-pokemon', label: 'Compare Pokemon' },
      { id: 'team-matchup', label: 'Team Matchup' },
      ...stubs('training-optimization'),
      /* Graduated as Tools #16; same id, same line. */
      { id: 'breeding-planner', label: 'Breeding Planner' },
    ],
  },
]

const DEX_IDS: ReadonlySet<string> = new Set(DEX_MODULES.map((m) => m.id))

/** Narrows a PageId to a dex id, so the dex-only APIs stay compile-checked. */
export function isDexId(id: PageId): id is DexModuleId {
  return DEX_IDS.has(id)
}

export interface ResolvedPage {
  id: PageId
  label: string
  Component: ComponentType
}

export function findPage(id: PageId): ResolvedPage {
  if (isDexId(id)) {
    const m = findModule(id)
    return { id: m.id, label: m.label, Component: m.Component }
  }
  // Checked BEFORE the stub lookup: the graduated ids are gone from STUB_PAGES,
  // but ordering it this way means re-adding one by mistake cannot silently
  // shadow a real screen with a placeholder.
  const tb = findTeamBuildingPage(id)
  if (tb) return { id: tb.id, label: tb.label, Component: tb.Component }
  const tc = findTypeCoveragePage(id)
  if (tc) return { id: tc.id, label: tc.label, Component: tc.Component }
  const calc = findCalculatorsPage(id)
  if (calc) return { id: calc.id, label: calc.label, Component: calc.Component }
  const tm = findTeamMatchupPage(id)
  if (tm) return { id: tm.id, label: tm.label, Component: tm.Component }
  const col = findCollectionPage(id)
  if (col) return { id: col.id, label: col.label, Component: col.Component }
  const bf = findFrontierPage(id)
  if (bf) return { id: bf.id, label: bf.label, Component: bf.Component }
  const nz = findNuzlockePage(id)
  if (nz) return { id: nz.id, label: nz.label, Component: nz.Component }
  const tool = findToolsPage(id)
  if (tool) return { id: tool.id, label: tool.label, Component: tool.Component }
  const stub = findStub(id)
  if (stub) return { id: stub.id, label: stub.label, Component: StubPage }
  // Not reachable through PageId; findPage is also the shell's fallback.
  const first = DEX_MODULES[0]
  return { id: first.id, label: first.label, Component: first.Component }
}

/** The page a click on this entry opens. */
export const entryTarget = (entry: NavEntry): PageId => ('opens' in entry ? entry.opens : entry.id)

/** True when this entry, or anything nested under it, is the open page. */
export function entryContains(entry: NavEntry, activeId: PageId): boolean {
  if (entry.id === activeId) return true
  return (entry.children ?? []).some((child) => entryContains(child, activeId))
}

export function tabIsActive(tab: NavTab, activeId: PageId): boolean {
  if (tab.destination === activeId) return true
  if (tab.alsoActiveFor?.includes(activeId)) return true
  return tab.entries.some((entry) => entryContains(entry, activeId))
}

/** Every page a nav entry can reach, nesting included. Used by the shell's guards. */
export function allEntryIds(): readonly PageId[] {
  const out: PageId[] = []
  const walk = (entries: readonly NavEntry[]) => {
    for (const e of entries) {
      out.push(entryTarget(e))
      if (e.children) walk(e.children)
    }
  }
  for (const tab of NAV_TABS) {
    if (tab.destination) out.push(tab.destination)
    walk(tab.entries)
  }
  return out
}

export { STUB_PAGES }
