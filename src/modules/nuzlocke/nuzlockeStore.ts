import { defineDocument } from '../../store/documentStore'
import { EMPTY_NUZLOCKE, isNuzlockeEmpty, mergeNuzlocke, normaliseNuzlocke, NUZLOCKE_VERSION, type NuzlockeDoc } from './model'

/**
 * The Nuzlocke tracker's saved document (src/store/CLAUDE.md).
 *
 * EAGER on purpose (imported by ./pages.ts): the account menu's export/import
 * finds documents in the registry, so this one is defined before the lazy chunk
 * loads. It imports only the pure model.
 *
 * SYNC: false in slice 1 (owner decision, docs/nuzlocke/BRIEF.md): a run stays on
 * the device. Turning it on later is one flag, with the user_documents row that
 * the store already routes.
 */
export const nuzlockeDocument = defineDocument<NuzlockeDoc>({
  name: 'nuzlocke',
  key: 'pokeapp:nuzlocke:v1',
  version: NUZLOCKE_VERSION,
  migrations: {},
  empty: EMPTY_NUZLOCKE,
  normalise: normaliseNuzlocke,
  merge: mergeNuzlocke,
  isEmpty: isNuzlockeEmpty,
  sync: false,
})
