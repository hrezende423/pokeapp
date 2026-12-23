/**
 * Nuzlocke rule toggles and presets (docs/nuzlocke/DESIGN.md). Pure: no React, no storage.
 * Presets only pre-select toggles; variant screens (Soul Link pairs, Monotype) are slice 4.
 */
export interface RuleSet {
  /** Always true in the presets; a toggle so variants can relax it. */
  firstEncounterPerArea: boolean
  dupesClause: boolean
  shinyClause: boolean
  reviveBan: boolean
  /** Key kept for stored documents: only the starter is exempt now; gifts and trades spend the area. */
  exemptGiftsTradesStarter: boolean
  /** One first encounter per METHOD per area, instead of one per area. */
  encounterMethodClause: boolean
  /** Shows the cap (the next boss's top level) on the Run home and the battle prep. */
  levelCap: boolean
  /** Every catch is paired with a partner's; when one dies the other is lost too. */
  soulLink: boolean
  nicknameRequired: boolean
}

export const RULE_KEYS = [
  'firstEncounterPerArea',
  'dupesClause',
  'shinyClause',
  'reviveBan',
  'exemptGiftsTradesStarter',
  'encounterMethodClause',
  'levelCap',
  'soulLink',
  'nicknameRequired',
] as const satisfies readonly (keyof RuleSet)[]

export const RULE_LABELS: Record<keyof RuleSet, string> = {
  firstEncounterPerArea: 'First encounter per area only',
  dupesClause: 'Dupes clause',
  shinyClause: 'Shiny clause',
  reviveBan: 'No revives',
  exemptGiftsTradesStarter: 'The starter is exempt',
  encounterMethodClause: 'One first encounter per method',
  levelCap: 'Level cap',
  soulLink: 'Soul Link (paired catches)',
  nicknameRequired: 'Nickname every catch',
}

const STANDARD: RuleSet = {
  firstEncounterPerArea: true,
  dupesClause: true,
  shinyClause: true,
  reviveBan: true,
  exemptGiftsTradesStarter: true,
  encounterMethodClause: false,
  levelCap: false,
  soulLink: false,
  nicknameRequired: true,
}

export type PresetId = 'standard' | 'wedlocke' | 'soulLink' | 'egglocke' | 'monotype' | 'randomlocke'

export const PRESETS: Record<PresetId, RuleSet> = {
  standard: STANDARD,
  wedlocke: { ...STANDARD },
  soulLink: { ...STANDARD, soulLink: true },
  egglocke: { ...STANDARD },
  monotype: { ...STANDARD },
  randomlocke: { ...STANDARD },
}

export const PRESET_LABELS: Record<PresetId, string> = {
  standard: 'Standard',
  wedlocke: 'Wedlocke',
  soulLink: 'Soul Link',
  egglocke: 'Egglocke',
  monotype: 'Monotype',
  randomlocke: 'Randomlocke',
}

/** Stored rules from any older or partial document -> a full RuleSet. */
export function normaliseRules(raw: unknown): RuleSet {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out = { ...STANDARD }
  for (const k of RULE_KEYS) if (typeof src[k] === 'boolean') out[k] = src[k] as boolean
  return out
}
