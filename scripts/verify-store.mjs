/**
 * verify:store -- the generic document store (src/store/documentStore.ts), the Team
 * Builder document on it, and the sync's row routing. No server, no browser, no
 * network: the app's TypeScript is imported in Node (lib/tsModule.mjs) over an
 * in-memory localStorage.
 */
import { importTs, memoryStorage } from './lib/tsModule.mjs'

const failures = []
const hr = (t) => console.log(`\n${'='.repeat(78)}\n${t}\n${'='.repeat(78)}`)
function check(label, ok, detail = '') {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`)
  if (!ok) failures.push(label)
}
const json = (x) => JSON.stringify(x)

/** A memoryStorage that records every key written, to prove a read writes nothing. */
function countingStorage() {
  const base = memoryStorage()
  const writes = []
  return {
    writes,
    get length() {
      return base.length
    },
    key: (i) => base.key(i),
    getItem: (k) => base.getItem(k),
    setItem: (k, v) => {
      writes.push(k)
      base.setItem(k, v)
    },
    removeItem: (k) => base.removeItem(k),
    clear: () => base.clear(),
  }
}
const keysOf = (s) => Array.from({ length: s.length }, (_, i) => s.key(i)).sort()

let ls = countingStorage()
globalThis.localStorage = ls

const ds = await importTs('src/store/documentStore.ts')
const tb = await importTs('src/modules/team-builder/store.ts')
const targets = await importTs('src/sync/syncTargets.ts')

// ---------------------------------------------------------------------------
hr('1. FORWARD-ONLY MIGRATIONS (v1 -> v2 -> v3)')
const ran = []
const notes = ds.defineDocument({
  name: 'test-notes',
  key: 'test:notes',
  version: 3,
  empty: { items: [], schemaVersion: 3 },
  migrations: {
    1: (d) => (ran.push(1), { ...d, items: d.items.map((text) => ({ text })), schemaVersion: 2 }),
    2: (d) => (ran.push(2), { ...d, items: d.items.map((i) => ({ ...i, done: false })), schemaVersion: 3 }),
  },
})
{
  const v1 = '{"items":["a","b"]}'
  ls.setItem('test:notes', v1)
  ls.writes.length = 0
  notes.reset()
  const got = notes.read()
  check(
    'a v1 document reads as v3 through both steps',
    json(got) === '{"items":[{"text":"a","done":false},{"text":"b","done":false}],"schemaVersion":3}' && json(ran) === '[1,2]',
    json(got),
  )
  check('its status: stored v1, not newer', json(notes.status()) === '{"storedVersion":1,"newer":false}', json(notes.status()))
  check('reading never writes: the stored string is identical and nothing was set', ls.getItem('test:notes') === v1 && ls.writes.length === 0, json(ls.writes))

  ran.length = 0
  ls.setItem('test:notes', '{"items":[{"text":"c"}],"schemaVersion":2}')
  notes.reset()
  check('a v2 document runs only the v2 -> v3 step', json(notes.read()) === '{"items":[{"text":"c","done":false}],"schemaVersion":3}' && json(ran) === '[2]', json(ran))

  ran.length = 0
  const v4 = '{"items":[{"text":"x","done":true,"pinned":true}],"schemaVersion":4}'
  ls.setItem('test:notes', v4)
  ls.writes.length = 0
  notes.reset()
  check('a NEWER (v4) document is kept as is, no migration run', json(notes.read()) === v4 && ran.length === 0, json(notes.read()))
  check('...and flagged, never downgraded', json(notes.status()) === '{"storedVersion":4,"newer":true}' && ls.getItem('test:notes') === v4 && ls.writes.length === 0, json(notes.status()))

  let threw = ''
  try {
    ds.defineDocument({ name: 'test-gap', key: 'test:gap', version: 3, empty: {}, migrations: { 1: (d) => d } })
  } catch (e) {
    threw = e.message
  }
  check('a missing migration step is refused at definition', threw === 'defineDocument(test-gap): no migration from v2', threw)
}

hr('2. STORAGE THAT THROWS (Safari private mode)')
{
  const throwing = {
    get length() {
      throw new Error('denied')
    },
    key: () => {
      throw new Error('denied')
    },
    getItem: () => {
      throw new Error('denied')
    },
    setItem: () => {
      throw new Error('denied')
    },
    removeItem: () => {},
    clear: () => {},
  }
  globalThis.localStorage = throwing
  notes.reset()
  let ok
  let after
  try {
    const empty = notes.read()
    notes.write({ items: [{ text: 'mem', done: false }], schemaVersion: 3 })
    after = notes.read()
    ok = json(empty) === '{"items":[],"schemaVersion":3}'
  } catch (e) {
    ok = false
    after = e.message
  }
  check('reads as empty, and a write still works in memory', ok && json(after) === '{"items":[{"text":"mem","done":false}],"schemaVersion":3}', json(after))
  globalThis.localStorage = ls
}

// ---------------------------------------------------------------------------
hr('3. EXPORT AND IMPORT')
const prefs = ds.defineDocument({
  name: 'test-prefs',
  key: 'test:prefs',
  version: 1,
  empty: { tags: [], schemaVersion: 1 },
  migrations: {},
  merge: (base, added) => ({ ...base, ...added, tags: [...base.tags, ...added.tags] }),
})
{
  check('listDocuments() holds both test documents', json(ds.listDocuments().map((d) => d.name)) === '["test-notes","test-prefs"]', json(ds.listDocuments().map((d) => d.name)))

  ls.setItem('test:notes', '{"items":[{"text":"keep","done":true}],"schemaVersion":3}')
  ls.setItem('test:prefs', '{"tags":["red"],"theme":"dark","schemaVersion":1}')
  notes.reset()
  prefs.reset()
  const before = { n: ls.getItem('test:notes'), p: ls.getItem('test:prefs') }
  const at = '2026-11-07T12:00:00.000Z'
  const e1 = ds.exportDocuments(undefined, { exportedAt: at })
  const parsed = JSON.parse(e1)
  check(
    'the export file: app, format, exportedAt, { name: { version, data } }',
    json(parsed) ===
      '{"app":"pokeapp","format":1,"exportedAt":"2026-11-07T12:00:00.000Z","documents":{"test-notes":{"version":3,"data":{"items":[{"text":"keep","done":true}],"schemaVersion":3}},"test-prefs":{"version":1,"data":{"tags":["red"],"theme":"dark","schemaVersion":1}}}}',
    json(parsed),
  )
  check('exportDocuments(names) exports only those', json(Object.keys(JSON.parse(ds.exportDocuments(['test-prefs'])).documents)) === '["test-prefs"]')

  ls.removeItem('test:notes')
  ls.removeItem('test:prefs')
  notes.reset()
  prefs.reset()
  const heard = []
  const off = notes.onLocalWrite(() => heard.push('notes'))
  const r = ds.importDocuments(e1, { mode: 'replace' })
  off()
  check(
    'a replace import reports each document',
    json(r) === '{"ok":true,"documents":[{"name":"test-notes","result":"replaced","fromVersion":3,"toVersion":3},{"name":"test-prefs","result":"replaced","fromVersion":1,"toVersion":1}]}',
    json(r),
  )
  check('the stored strings are byte-identical to before the export', ls.getItem('test:notes') === before.n && ls.getItem('test:prefs') === before.p)
  check('a second export is byte-identical to the first', ds.exportDocuments(undefined, { exportedAt: at }) === e1)
  check('an import is a local write (the sync uploads it)', json(heard) === '["notes"]', json(heard))

  const older = json({ app: 'pokeapp', format: 1, exportedAt: at, documents: { 'test-notes': { version: 1, data: { items: ['q'] } } } })
  const ro = ds.importDocuments(older, { mode: 'replace' })
  check(
    'an older document is migrated forward on import',
    json(ro.documents) === '[{"name":"test-notes","result":"replaced","fromVersion":1,"toVersion":3}]' &&
      ls.getItem('test:notes') === '{"items":[{"text":"q","done":false}],"schemaVersion":3}',
    ls.getItem('test:notes'),
  )

  const merge = json({ app: 'pokeapp', format: 1, exportedAt: at, documents: { 'test-prefs': { version: 1, data: { tags: ['blue'], schemaVersion: 1 } }, 'test-notes': { version: 3, data: { items: [], schemaVersion: 3 } } } })
  const rm = ds.importDocuments(merge, { mode: 'merge' })
  check(
    "a merge import uses the document's merge, and replaces one without",
    json(rm.documents.map((d) => d.result)) === '["merged","replaced"]' &&
      ls.getItem('test:prefs') === '{"tags":["red","blue"],"theme":"dark","schemaVersion":1}' &&
      ls.getItem('test:notes') === '{"items":[],"schemaVersion":3}',
    ls.getItem('test:prefs'),
  )

  const snap = ls.getItem('test:notes')
  const newer = json({ app: 'pokeapp', format: 1, exportedAt: at, documents: { 'test-notes': { version: 4, data: { items: [] } }, 'no-such': { version: 1, data: {} } } })
  const rn = ds.importDocuments(newer, { mode: 'replace' })
  check(
    'a newer-than-supported document is refused with a reason; an unknown one skipped',
    json(rn) ===
      '{"ok":true,"documents":[{"name":"test-notes","result":"refused","reason":"Version 4 is newer than this app supports (3).","fromVersion":4},{"name":"no-such","result":"skipped","reason":"No such document in this version of the app."}]}' &&
      ls.getItem('test:notes') === snap,
    json(rn),
  )
  check('malformed JSON is refused', json(ds.importDocuments('{"app":"pokeapp",', { mode: 'replace' })) === '{"ok":false,"reason":"Not a JSON file.","documents":[]}')
  check(
    'a foreign app is refused',
    json(ds.importDocuments(json({ app: 'otherapp', format: 1, documents: {} }), { mode: 'replace' })) === '{"ok":false,"reason":"Not a pokeapp export.","documents":[]}',
  )
  check(
    'an unknown format is refused',
    json(ds.importDocuments(json({ app: 'pokeapp', format: 2, documents: {} }), { mode: 'replace' })) === '{"ok":false,"reason":"Unsupported export format: 2.","documents":[]}',
  )
}

// ---------------------------------------------------------------------------
hr('4. THE TEAM BUILDER DOCUMENT: v1 and v2 load exactly as normalise() reads them')
const KEY = 'pokeapp:team-builder:v1'
const v1Doc = {
  builds: [
    {
      id: 'b1', generation: 4, speciesId: 445, pokemonId: 445, nickname: 'Chompy', gender: 'male', shiny: false,
      level: 50, friendship: 70, itemId: 230, abilityId: 24, natureId: 4, moveIds: [337, 89, 200, null],
      effort: { hp: 4, attack: 252, speed: 252 }, individual: {}, tags: ['sweeper'], notes: 'v1 build',
    },
    {
      id: 'b2', generation: 4, speciesId: 373, pokemonId: 373, nickname: '', gender: null, shiny: false,
      level: 55, friendship: 70, itemId: null, abilityId: 22, natureId: null, moveIds: [337, null, null, null],
      effort: {}, individual: {}, tags: [], notes: '',
    },
  ],
  teams: [{ id: 't1', seq: 1, generation: 4, versionGroup: 'platinum', name: 'Main', memberIds: ['b1', 'b2', null, null, null, null], notes: 'v1 team' }],
  nextBuildSeq: 3,
  nextTeamSeq: 2,
  collection: [
    { id: 'c1', seq: 1, generation: 4, speciesId: 445, nickname: 'Rocky', level: 62, natureId: 3, effort: { attack: 100, speed: 252 }, buildId: 'b1' },
    { id: 'c2', seq: 2, generation: 4, speciesId: 373, nickname: '', level: 55, natureId: null, effort: {}, buildId: null },
  ],
  nextEntrySeq: 3,
}
const v2Doc = {
  builds: [
    {
      id: 'b1', generation: 3, speciesId: 6, pokemonId: 6, nickname: 'Blaze', gender: 'female', shiny: true,
      level: 100, friendship: 255, itemId: 12, abilityId: 66, natureId: 10, moveIds: [53, 19, null, null],
      effort: { 'special-attack': 252, speed: 252 }, individual: { hp: 31 }, tags: [], notes: '', name: 'Sun set',
    },
  ],
  teams: [{ id: 't4', seq: 4, generation: 3, memberIds: ['b1', null, null, null, null, null], notes: '', purpose: 'battle' }],
  nextBuildSeq: 2,
  nextTeamSeq: 5,
  collection: [
    {
      id: 'c7', seq: 7, generation: 3, speciesId: 6, nickname: 'Blaze', level: 80, natureId: 10,
      effort: { speed: 200 }, buildId: 'b1', pokemonId: 6, game: 'emerald', gender: 'female', shiny: true,
      abilityId: 66, individual: { hp: 31, speed: 30 }, itemId: 12, moveIds: [53, null, null, null],
      met: { location: 'Route 113', level: 5, date: null }, ot: { name: 'Hen', id: '12345', language: 'en' },
      acquired: { date: '2026-11-01', method: 'caught' }, pokerus: 'cured', ribbons: ['champion'],
    },
  ],
  nextEntrySeq: 8,
  schemaVersion: 2,
  laterField: 'kept',
}
const fieldsPresent = (fixture, got) =>
  ['builds', 'teams', 'collection'].flatMap((list) =>
    fixture[list].flatMap((rec, i) =>
      Object.keys(rec)
        .filter((k) => json(got[list]?.[i]?.[k]) !== json(rec[k]))
        .map((k) => `${list}[${i}].${k}`),
    ),
  )
for (const [label, fixture] of [['v1', v1Doc], ['v2', v2Doc]]) {
  ls.clear()
  const stored = json(fixture)
  ls.setItem(KEY, stored)
  ls.writes.length = 0
  tb.__resetStoreCache()
  const got = tb.readData()
  const today = tb.normalise(JSON.parse(stored))
  check(`${label}: the store reads byte-for-byte what normalise() returns`, json(got) === json(today))
  check(`${label}: the key and the stored string are untouched, nothing written`, json(keysOf(ls)) === `["${KEY}"]` && ls.getItem(KEY) === stored && ls.writes.length === 0, json(ls.writes))
  const missing = fieldsPresent(fixture, got)
  check(`${label}: every builds, teams and collection field of the fixture is present`, missing.length === 0, missing.join(', '))
  check(`${label}: read as schemaVersion 2, flagged as not newer`, got.schemaVersion === 2 && json(tb.teamBuilderDocument.status()) === `{"storedVersion":${label === 'v1' ? 1 : 2},"newer":false}`, json(tb.teamBuilderDocument.status()))
}
{
  ls.clear()
  ls.setItem(KEY, json(v1Doc))
  tb.__resetStoreCache()
  const c1 = tb.readData().collection[0] ?? {}
  check(
    'v1: a Collection entry gains its v2 defaults',
    json([c1.pokemonId, c1.game, c1.shiny, c1.moveIds, c1.met, c1.ot, c1.acquired, c1.pokerus, c1.ribbons]) ===
      '[null,null,false,[null,null,null,null],{"location":"","level":null,"date":null},{"name":"","id":"","language":null},{"date":null,"method":null},"none",[]]',
    json(c1),
  )
  ls.setItem(KEY, json(v2Doc))
  tb.__resetStoreCache()
  const d2 = tb.readData()
  check("v2: the v2 Collection fields and an unknown top-level field survive", json([d2.collection[0].met, d2.collection[0].pokerus, d2.laterField]) === '[{"location":"Route 113","level":5,"date":null},"cured","kept"]')

  ls.clear()
  tb.__resetStoreCache()
  check('absent: reads as the empty document', json(tb.readData()) === '{"builds":[],"teams":[],"nextBuildSeq":1,"nextTeamSeq":1,"collection":[],"nextEntrySeq":1,"schemaVersion":2}' && ls.length === 0)
  ls.setItem(KEY, '{not json')
  tb.__resetStoreCache()
  check('corrupt: reads as the empty document, the bad string left alone', tb.readData().builds.length === 0 && ls.getItem(KEY) === '{not json')

  ls.setItem(KEY, json({ ...v2Doc, schemaVersion: 3 }))
  tb.__resetStoreCache()
  const d3 = tb.readData()
  check('a v3 Team Builder document (a newer client) is flagged and keeps schemaVersion 3', d3.schemaVersion === 3 && tb.teamBuilderDocument.status().newer === true && d3.laterField === 'kept', json(tb.teamBuilderDocument.status()))

  ls.clear()
  tb.__resetStoreCache()
  const heard = []
  const off = tb.onLocalWrite(() => heard.push('write'))
  tb.replaceData(v1Doc)
  const afterReplace = ls.getItem(KEY)
  tb.createBuild({ ...v1Doc.builds[1], id: undefined, nickname: 'New' })
  off()
  check('replaceData stores normalise(doc) and is not a local write', afterReplace === json(tb.normalise(v1Doc)) && json(heard) === '["write"]', json(heard))
  check('a write persists at the same key', JSON.parse(ls.getItem(KEY)).builds.map((b) => b.id).join() === 'b1,b2,b3')
}

// ---------------------------------------------------------------------------
hr('5. SYNC ROW ROUTING (pure; no network)')
{
  check("'team-builder' -> team_builder_docs (doc column), as before", json(targets.syncTargetFor('team-builder')) === '{"table":"team_builder_docs","column":"doc","named":false}')
  check('any other document -> user_documents, by name', json(targets.syncTargetFor('notes')) === '{"table":"user_documents","column":"data","named":true}')
  check("the Team Builder keeps its sync bookkeeping key", targets.syncMetaKeyFor('team-builder') === 'pokeapp:team-builder:sync' && targets.syncMetaKeyFor('notes') === 'pokeapp:sync:notes')
  const cases = [
    [{ status: 404, code: '' }, true],
    [{ code: '42P01' }, true],
    [{ status: 404, code: 'PGRST205' }, true],
    [{ status: 401, code: '42501' }, false],
    [{ status: 500 }, false],
    [null, false],
  ]
  const wrong = cases.filter(([e, want]) => targets.isMissingTable(e) !== want)
  check('isMissingTable: 404, 42P01, PGRST205 yes; 401, 500, null no', wrong.length === 0, json(wrong))
  check('a missing user_documents table -> local-only', targets.syncErrorOutcome('notes', { status: 404, code: 'PGRST205' }) === 'local-only')
  check('a missing team_builder_docs is still an error', targets.syncErrorOutcome('team-builder', { status: 404, code: 'PGRST205' }) === 'error')
  check('any other failure on user_documents is an error', targets.syncErrorOutcome('notes', { status: 500, code: '' }) === 'error')
}

// ---------------------------------------------------------------------------
hr('6. THE CHALLENGE TRACKER: v1 -> v2 (`games`) -> v3 (Pike hallways), the committed v1 export, Hill/Tower round trip')
{
  // One bundle, so the tracker document and the store's import/export share one registry.
  const { build } = await import('esbuild')
  const { readFileSync } = await import('node:fs')
  const out = await build({
    stdin: {
      contents: [
        "export { trackerDocument } from './src/modules/battle-frontier/tracker/trackerStore.ts'",
        "export * as M from './src/modules/battle-frontier/tracker/model.ts'",
        "export { exportDocuments, importDocuments } from './src/store/documentStore.ts'",
      ].join('\n'),
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
  })
  const bf = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`)
  const { trackerDocument: tdoc, M } = bf
  const TKEY = 'pokeapp:frontier-tracker:v1'
  check('the tracker keeps its name and key, at version 3 with the steps 1 -> 2 -> 3', tdoc.name === 'frontier-tracker' && tdoc.key === TKEY && tdoc.version === 3)

  // A v1 document: one run, one battle, one ledger line, one symbol override.
  const v1Tracker = {
    schemaVersion: 1,
    runs: [{ id: 'r1', facility: 'tower', format: 'singles', levelMode: 'lv50', startedAt: '2026-11-01', outcome: 'ongoing' }],
    battles: [{ id: 'b1', runId: 'r1', n: 1, opponents: [25, null, 6], result: 'W' }],
    symbols: { 'tower|singles|lv50': { silver: true } },
    bp: { opening: 5, ledger: [{ id: 'l1', at: '2026-11-01', delta: 3, reason: 'Set 1', runId: 'r1', set: 1 }] },
  }
  const v2Expected =
    '{"schemaVersion":2,"runs":[{"id":"r1","facility":"tower","format":"singles","levelMode":"lv50","startedAt":"2026-11-01","outcome":"ongoing"}],' +
    '"battles":[{"id":"b1","runId":"r1","n":1,"opponents":[25,null,6],"result":"W"}],"symbols":{"tower|singles|lv50":{"silver":true}},' +
    '"bp":{"opening":5,"ledger":[{"id":"l1","at":"2026-11-01","delta":3,"reason":"Set 1","runId":"r1","set":1}]},"games":{}}'
  check('v1ToV2 is pure: the v1 fields untouched, schemaVersion 2, games {}', json(M.v1ToV2(v1Tracker)) === v2Expected && v1Tracker.schemaVersion === 1, json(M.v1ToV2(v1Tracker)))
  // v1 read today: both steps, so the same document at schemaVersion 3.
  const v3Expected =
    '{"schemaVersion":3,"runs":[{"id":"r1","facility":"tower","format":"singles","levelMode":"lv50","startedAt":"2026-11-01","outcome":"ongoing"}],' +
    '"battles":[{"id":"b1","runId":"r1","n":1,"opponents":[25,null,6],"result":"W"}],"symbols":{"tower|singles|lv50":{"silver":true}},' +
    '"bp":{"opening":5,"ledger":[{"id":"l1","at":"2026-11-01","delta":3,"reason":"Set 1","runId":"r1","set":1}]},"games":{}}'
  // A v1-stamped doc that already carries games (a v1 client merged a v2 doc and stamped it 1): kept, never wiped.
  const stampedV1 = { ...v1Tracker, games: { emerald: { hill: { Normal: { attempts: [{ id: 'a1', at: '2026-11-20', floors: 4, timeCs: 72345 }] } } } } }
  check('v1ToV2 keeps a v1-stamped doc\'s games (literal)', json(M.v1ToV2(stampedV1)) === json({ ...v1Tracker, schemaVersion: 2, games: { emerald: { hill: { Normal: { attempts: [{ id: 'a1', at: '2026-11-20', floors: 4, timeCs: 72345 }] } } } } }), json(M.v1ToV2(stampedV1)))
  check('v1ToV2 replaces a games that is not an object with {}', json(M.v1ToV2({ ...v1Tracker, games: [1] }).games) === '{}')
  ls.clear()
  ls.setItem(TKEY, json(v1Tracker))
  ls.writes.length = 0
  tdoc.reset()
  check('a stored v1 tracker reads as the literal v3 (same run, battle, symbol, BP; games {})', json(tdoc.read()) === v3Expected, json(tdoc.read()))
  check('...stored v1, not newer; reading wrote nothing', json(tdoc.status()) === '{"storedVersion":1,"newer":false}' && ls.writes.length === 0 && ls.getItem(TKEY) === json(v1Tracker), json(tdoc.status()))

  // The committed v1 export (the owner's import) still imports: migrated, not refused.
  const committed = readFileSync('docs/fixtures/bf-tracker.import.json', 'utf8')
  const fileData = JSON.parse(committed).documents['frontier-tracker'].data
  ls.clear()
  tdoc.reset()
  const rep = bf.importDocuments(committed, { mode: 'replace' })
  const got = tdoc.read()
  check('docs/fixtures/bf-tracker.import.json (v1) imports: replaced, from version 1 to 3', json(rep) === '{"ok":true,"documents":[{"name":"frontier-tracker","result":"replaced","fromVersion":1,"toVersion":3}]}', json(rep))
  check(
    '...its runs, battles, symbols and BP deep-equal the file; schemaVersion 3, games {}',
    json([got.runs, got.battles, got.symbols, got.bp]) === json([fileData.runs, fileData.battles, fileData.symbols, fileData.bp]) &&
      got.runs.length === 6 && got.battles.length === 103 && got.bp.ledger.length === 16 && got.schemaVersion === 3 && json(got.games) === '{}',
  )

  // Hill and Tower attempts survive export -> import, byte for byte.
  const hill = { Normal: { attempts: [{ id: 'a1', at: '2026-11-20', floors: 4, timeCs: 77999 }, { id: 'a2', at: '2026-11-21', floors: 2, timeCs: 30000 }] } }
  const tower = { Single: { attempts: [{ id: 'a3', at: '2026-11-21', floors: 8, timeCs: 359998 }] } }
  const withSpeed = { ...JSON.parse(v3Expected), games: { emerald: { hill }, 'firered-leafgreen': { tower } } }
  ls.clear()
  tdoc.reset()
  tdoc.write(withSpeed)
  const exported = bf.exportDocuments(['frontier-tracker'], { exportedAt: '2026-11-22T00:00:00.000Z' })
  ls.clear()
  tdoc.reset()
  check('after clearing storage the tracker is empty', M.isTrackerEmpty(tdoc.read()))
  bf.importDocuments(exported, { mode: 'replace' })
  tdoc.reset()
  check('export -> import with Hill and Tower attempts is lossless', json(tdoc.read()) === json(withSpeed) && JSON.parse(exported).documents['frontier-tracker'].version === 3, json(tdoc.read().games))
  check('a tracker holding only a Hill attempt is not empty', !M.isTrackerEmpty({ ...M.EMPTY_TRACKER, games: { emerald: { hill } } }) && M.isTrackerEmpty(M.EMPTY_TRACKER))

  // Merge: attempts joined by id, the base's first.
  const added = { ...withSpeed, games: { emerald: { hill: { Normal: { attempts: [hill.Normal.attempts[0], { id: 'a4', at: '2026-11-22', floors: 4, timeCs: 70000 }] }, Expert: { attempts: [{ id: 'a5', at: '2026-11-22', floors: 1, timeCs: 9000 }] } } } } }
  const merged = M.mergeTracker(withSpeed, added)
  check(
    'merge: a mode\'s attempts join by id (a1 once, then a2, a4); a mode only one side has comes whole; the Tower untouched',
    json(merged.games.emerald.hill.Normal.attempts.map((a) => a.id)) === '["a1","a2","a4"]' &&
      json(merged.games.emerald.hill.Expert.attempts.map((a) => a.id)) === '["a5"]' &&
      json(merged.games['firered-leafgreen'].tower) === json(tower),
    json(merged.games),
  )
  check('merge into itself changes nothing', json(M.mergeTracker(withSpeed, withSpeed)) === json(withSpeed))

  // Normalise: bad attempts dropped, a newer client's fields and games kept.
  const n = M.normaliseTracker({
    ...withSpeed,
    games: {
      later: { kept: 1 },
      emerald: { hill: { Normal: { note: 'x', attempts: [{ id: 'ok', at: '2026-11-22', floors: 4, timeCs: 359998, later: 2 }, { id: 'cap', at: '2026-11-22', floors: 4, timeCs: 360000 }, { id: 'neg', at: '2026-11-22', floors: -1, timeCs: 100 }, { id: 'ok', at: '2026-11-23', floors: 1, timeCs: 1 }] } } },
      'firered-leafgreen': 'junk',
    },
  })
  check(
    'normalise: an attempt past 59:59.98, a negative floor and a duplicate id are dropped; unknown fields and games survive; a junk game goes',
    json(n.games) === '{"later":{"kept":1},"emerald":{"hill":{"Normal":{"note":"x","attempts":[{"id":"ok","at":"2026-11-22","floors":4,"timeCs":359998,"later":2}]}}}}',
    json(n.games),
  )
  check('normalise of a document without games gives games {}', json(M.normaliseTracker({ runs: [] }).games) === '{}')
}

// ---------------------------------------------------------------------------
hr('7. THE CHALLENGE TRACKER v2 -> v3: the committed v2 fixture, a Pike hallway through export, import and the sync row')
{
  const { build } = await import('esbuild')
  const { readFileSync } = await import('node:fs')
  const out = await build({
    stdin: {
      contents: [
        "export { trackerDocument } from './src/modules/battle-frontier/tracker/trackerStore.ts'",
        "export * as M from './src/modules/battle-frontier/tracker/model.ts'",
        "export { exportDocuments, importDocuments } from './src/store/documentStore.ts'",
        "export { syncTargetFor } from './src/sync/syncTargets.ts'",
      ].join('\n'),
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
  })
  const bf = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`)
  const { trackerDocument: tdoc, M } = bf
  const canon = (x) => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x)

  // v2ToV3 is pure and literal: only the stamp changes.
  const v2Small = { schemaVersion: 2, runs: [], battles: [], symbols: {}, bp: { opening: 0, ledger: [] }, games: {}, later: 1 }
  check('v2ToV3 is pure: the v2 fields untouched, schemaVersion 3', json(M.v2ToV3(v2Small)) === '{"schemaVersion":3,"runs":[],"battles":[],"symbols":{},"bp":{"opening":0,"ledger":[]},"games":{},"later":1}' && v2Small.schemaVersion === 2)

  // The committed v2 export: Dome, Factory, Pyramid (with an open floor), a Pike run logged as battles, Hill, Tower, Platinum, an unknown field.
  const file = readFileSync('docs/fixtures/bf-tracker-v2.json', 'utf8')
  const v2 = JSON.parse(file).documents['frontier-tracker']
  check('docs/fixtures/bf-tracker-v2.json is a v2 export: 4 runs (dome, factory, pyramid, pike), 6 battles, Hill, Tower and Platinum logs', v2.version === 2 && v2.data.schemaVersion === 2 && json(v2.data.runs.map((r) => r.facility)) === '["dome","factory","pyramid","pike"]' && v2.data.battles.length === 6 && json(Object.keys(v2.data.games)) === '["emerald","firered-leafgreen","platinum"]')
  ls.clear()
  tdoc.reset()
  ls.setItem('pokeapp:frontier-tracker:v1', json(v2.data))
  ls.writes.length = 0
  tdoc.reset()
  const read = tdoc.read()
  check('stored v2 opens as v3: every run, battle, symbol, BP line, game log and unknown field exactly as stored, schemaVersion 3', json(canon(read)) === json(canon({ ...v2.data, schemaVersion: 3 })), json(read).slice(0, 300))
  check('...stored v2, not newer; reading wrote nothing', json(tdoc.status()) === '{"storedVersion":2,"newer":false}' && ls.writes.length === 0)
  check('...the v2 Pike run keeps its two battles at n 1 and 2, no hallway', json(read.battles.filter((b) => b.runId === 'v2-pike').map((b) => [b.n, b.pike ?? null])) === '[[1,null],[2,null]]')
  ls.clear()
  tdoc.reset()
  const rep = bf.importDocuments(file, { mode: 'replace' })
  check('the v2 file imports through the account menu\'s path: replaced, from version 2 to 3', json(rep) === '{"ok":true,"documents":[{"name":"frontier-tracker","result":"replaced","fromVersion":2,"toVersion":3}]}', json(rep))
  tdoc.reset()
  check('...and holds the same v3 document', json(canon(tdoc.read())) === json(canon({ ...v2.data, schemaVersion: 3 })))
  const v4 = JSON.stringify({ app: 'pokeapp', format: 1, documents: { 'frontier-tracker': { version: 4, data: { ...v2.data, schemaVersion: 4 } } } })
  const before4 = ls.getItem('pokeapp:frontier-tracker:v1')
  const rep4 = bf.importDocuments(v4, { mode: 'replace' })
  check('a v4 file (newer than this client) is refused, nothing written', json(rep4.documents) === '[{"name":"frontier-tracker","result":"refused","reason":"Version 4 is newer than this app supports (3).","fromVersion":4}]' && ls.getItem('pokeapp:frontier-tracker:v1') === before4, json(rep4))

  // A Pike run with hallways: export -> import -> the sync row, byte for byte.
  const hall = { hint: 'people', hintDoor: 1, door: 1, room: 'single', party: { aliveCount: 3, statusCount: 0, healingDisabled: true }, trainers: [{ trainerId: 40, mons: [{ species: 25, setIndex: 3 }, { species: null }, { species: 6 }] }] }
  const pikeDoc = {
    ...tdoc.read(),
    runs: [...tdoc.read().runs, { id: 'k3', facility: 'pike', format: 'singles', levelMode: 'open', startedAt: '2026-12-05', outcome: 'ongoing', openHallway: { n: 4, draft: { door: 2, hint: 'pokemon' }, note: 'next' } }],
    battles: [...tdoc.read().battles, { id: 'k3-2', runId: 'k3', n: 2, opponents: [null, null, null], result: 'W', pike: hall }],
  }
  ls.clear()
  tdoc.reset()
  tdoc.write(pikeDoc)
  const exported = bf.exportDocuments(['frontier-tracker'], { exportedAt: '2026-12-05T00:00:00.000Z' })
  check('export carries version 3 and the hallway', JSON.parse(exported).documents['frontier-tracker'].version === 3 && json(JSON.parse(exported).documents['frontier-tracker'].data.battles.at(-1).pike) === json(hall))
  ls.clear()
  tdoc.reset()
  bf.importDocuments(exported, { mode: 'replace' })
  tdoc.reset()
  const back = tdoc.read()
  check('export -> import with a hallway and an open hallway is lossless', json(canon(back)) === json(canon(pikeDoc)), json(back.runs.at(-1)))
  // The sync's row (src/sync/documentSync.ts): { name, version: versionOf(doc), data: doc } up; migrate(row.data, row.version) down.
  const row = JSON.parse(json({ name: tdoc.name, version: tdoc.versionOf(back), data: back }))
  check('the sync row: user_documents, name frontier-tracker, version 3', json(bf.syncTargetFor(tdoc.name)) === '{"table":"user_documents","column":"data","named":true}' && row.name === 'frontier-tracker' && row.version === 3)
  check('...read back through the store\'s migrate, the row is the document exactly (hallway, open hallway, v2 runs)', json(canon(tdoc.migrate(row.data, row.version).data)) === json(canon(pikeDoc)))
  check('...and the first sync\'s merge of the row into an empty device takes it whole', json(canon(M.mergeTracker(M.EMPTY_TRACKER, tdoc.migrate(row.data, row.version).data).battles)) === json(canon(pikeDoc.battles)))
}

hr(failures.length ? `FAILED: ${failures.length}` : 'ALL PASS')
if (failures.length) {
  failures.forEach((f) => console.log(`  - ${f}`))
  process.exit(1)
}
