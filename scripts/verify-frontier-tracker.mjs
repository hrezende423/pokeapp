/**
 * verify:frontier-tracker -- the Challenge Tracker (src/modules/battle-frontier/tracker/),
 * its saved document, and the one-time import of the owner's log.
 *
 * PART A IS BROWSER-FREE: the import script is re-run to a temp file (and must
 * reproduce the committed docs/fixtures/bf-tracker.import.json), then the app's own
 * model is imported in Node over the real loader and an in-memory localStorage.
 * Every Brain, symbol and BP value is asserted as a literal; none is typed in the file.
 *
 * PART B DRIVES THE APP (dev server, port 4207, system Chrome) against the APPROVED
 * mockup, public/mockups/frontier-tracker.html, opened in the same browser: the
 * app's text is compared with the mockup's, region by region (whitespace collapsed).
 *
 *   npm run verify:frontier-tracker
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { CHROME } from './lib/browser.mjs'
import { selectGeneration } from './lib/controls.mjs'
import { startDevServer } from './lib/devServer.mjs'
import { memoryStorage } from './lib/tsModule.mjs'

const PORT = 4207
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SHOTS = new URL('./.verify-shots/', import.meta.url)
mkdirSync(SHOTS, { recursive: true })
const shot = (name) => fileURLToPath(new URL(`frontier-tracker-${name}.png`, SHOTS))
const read = (p) => readFileSync(join(ROOT, p), 'utf8')
const FIXTURE = 'docs/fixtures/bf-tracker.import.json'

const failures = []
let checks = 0
const log = (...a) => console.log(...a)
const hr = (t) => log(`\n${'='.repeat(78)}\n${t}\n${'='.repeat(78)}`)
function check(label, ok, detail = '') {
  checks++
  log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`)
  if (!ok) failures.push(label)
}
const json = (x) => JSON.stringify(x)
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
function diffAt(a, b) {
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return i >= a.length && i >= b.length ? '' : `@${i}: app "${a.slice(i, i + 60)}" vs mockup "${b.slice(i, i + 60)}"`
}
/* Less text (owner, 2026-12-19): these mockup sentences now sit behind an ⓘ or are gone, so the
   comparison leaves them out. The mockup itself stays frozen (the guard in A2). */
const MOVED_BEHIND_INFO = [
  ' Start one, or import a tracker file from your saved documents.',
  '. Spending at the Exchange Service Corner is a ledger line with a minus.',
  'Each battle records the pair you brought (2 of these 3).',
  'The symbols are set from the log; toggle one you won before using the app.',
]
const unmoved = (s) => MOVED_BEHIND_INFO.reduce((t, m) => t.split(m).join(''), String(s ?? ''))
const same = (label, app, mock) => check(label, norm(app) === norm(unmoved(mock)) && norm(mock) !== '', diffAt(norm(app), norm(unmoved(mock))))
// The logs list the newest row first; the mockups are oldest first. The head row stays on top.
const oldestFirst = (rows) => [rows[0], ...rows.slice(1).reverse()]
const sameList = (label, app, mock) => {
  const a = app.map(norm)
  const m = mock.map(norm)
  const bad = m.findIndex((x, i) => x !== a[i])
  check(label, a.length === m.length && bad < 0 && m.length > 0, `app ${a.length} vs mockup ${m.length}${bad >= 0 ? ` · row ${bad}: ${diffAt(a[bad] ?? '', m[bad])}` : ''}`)
}

// ================================================================== PART A
hr('A1. THE IMPORT SCRIPT: reproducible, in the document\'s own export format')
const tmp = join(tmpdir(), `bf-import-${process.pid}.json`)
const out = execFileSync(process.execPath, ['scripts/frontier/import-bf-xlsx.mjs', '--date', '2026-11-14', '--out', tmp], { cwd: ROOT, encoding: 'utf8' })
const regenerated = readFileSync(tmp, 'utf8')
rmSync(tmp, { force: true })
const committed = read(FIXTURE)
const lf = (t) => t.replace(/\r\n/g, '\n') // a checkout may turn a committed file's line ends to CRLF
const file = JSON.parse(committed)
// The committed file is the v1 export of 2026-11-14 and stays v1; the script now writes the
// document's current version (v3, feature/frontier-pike-tracker): that file migrated, the same
// data plus schemaVersion 3 and an empty `games`.
const fileV1 = file.documents['frontier-tracker']
const asV3 = { ...file, documents: { 'frontier-tracker': { version: 3, data: { ...fileV1.data, schemaVersion: 3, games: {} } } } }
check('re-running the script gives the committed v1 import file migrated to v3: same runs, battles, symbols and BP, schemaVersion 3, games {}', json(JSON.parse(regenerated)) === json(asV3), `${regenerated.length} vs ${committed.length} bytes`)
log(out.trim().split('\n').map((l) => `      ${l}`).join('\n'))
check('an export file: app pokeapp, format 1, one document "frontier-tracker" at version 1', file.app === 'pokeapp' && file.format === 1 && json(Object.keys(file.documents)) === '["frontier-tracker"]' && file.documents['frontier-tracker'].version === 1)
const imported = file.documents['frontier-tracker'].data
const runsOf = (f) => imported.runs.filter((r) => r.facility === f)
const battlesOf = (r) => imported.battles.filter((b) => b.runId === r.id)
check('exactly 1 Dome run, 40 battles', runsOf('dome').length === 1 && battlesOf(runsOf('dome')[0]).length === 40)
check('exactly 5 Factory runs, 6/3/7/40/7 battles', json(runsOf('factory').map((r) => battlesOf(r).length)) === '[6,3,7,40,7]', json(runsOf('factory').map((r) => battlesOf(r).length)))
check('every run Singles, Lv50, imported, dated the import date', imported.runs.every((r) => r.format === 'singles' && r.levelMode === 'lv50' && r.imported === true && r.startedAt === '2026-11-14'))
check('outcomes: Dome ongoing; Factory runs 1-4 lost, 5 ongoing', json(imported.runs.map((r) => r.outcome)) === '["ongoing","lost","lost","lost","lost","ongoing"]')
const losses = imported.battles.filter((b) => b.result === 'L').map((b) => b.id)
check('the only losses are the last battles of Factory runs 1-4', json(losses) === '["imp-factory-1-6","imp-factory-2-3","imp-factory-3-7","imp-factory-4-40"]', json(losses))
const allowed = new Set(['id', 'runId', 'n', 'opponents', 'result', 'dome', 'note'])
check('no Brain or symbol is typed in the file: battles carry only id, run, n, opponents, result, dome', imported.battles.every((b) => Object.keys(b).every((k) => allowed.has(k))) && !/"(brain|symbol|silver|gold)"/.test(committed) && json(imported.symbols) === '{}')

// ------------------------------------------------------------------ the model over the loader
const realFetch = globalThis.fetch
globalThis.fetch = async (url) => {
  const { existsSync } = await import('node:fs')
  const path = join(ROOT, 'public', String(url).replace(/^\//, ''))
  return existsSync(path) ? new Response(readFileSync(path)) : new Response('', { status: 404 })
}
globalThis.localStorage = memoryStorage()
const bundled = await build({
  stdin: {
    contents: [
      "export * from './src/modules/battle-frontier/data/index.ts'",
      "export { initDataLayer, getSpecies } from './src/data/index.ts'",
      "export * as model from './src/modules/battle-frontier/tracker/model.ts'",
      "export * as pyramid from './src/modules/battle-frontier/tracker/pyramid.ts'",
      "export * as gen4 from './src/modules/battle-frontier/tracker/gen4.ts'",
      "export * as pyramidData from './src/modules/battle-frontier/tracker/pyramidData.ts'",
      "export * as pike from './src/modules/battle-frontier/tracker/pike.ts'",
      "export * as runImport from './src/modules/battle-frontier/tracker/importRun.ts'",
      "export * as pikeData from './src/modules/battle-frontier/tracker/pikeData.ts'",
      "export * as pikeMath from './src/modules/tools/pike/pikeMath.ts'",
      "export { itemEntries, speciesEntries } from './src/modules/dex/entrySources.ts'",
      "export { trackerDocument } from './src/modules/battle-frontier/tracker/trackerStore.ts'",
      "export { exportDocuments, importDocuments } from './src/store/documentStore.ts'",
      "export { syncTargetFor } from './src/sync/syncTargets.ts'",
    ].join('\n'),
    resolveDir: ROOT,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
  define: { 'import.meta.env': JSON.stringify({ BASE_URL: '/', DEV: false, PROD: true, MODE: 'verify' }) },
})
const api = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
await api.initDataLayer()
const fd = await api.loadFrontierData(3)
const { model: M, trackerDocument: doc } = api
const sp = (name) => fd.resolveSpecies(name)
const D = M.normaliseTracker(imported)
const view = M.deriveTracker(D, fd)

hr('A2. THE LOADER BOUNDARY: a logged battle reaches the loader\'s unit in one place')
const dome = view.runs.get('imp-dome-1')
const f4 = view.runs.get('imp-factory-4')
const args20 = M.poolArgsAt(dome.run, 20, 0)
check('Dome battle 20 -> the loader call carries streak 4 (tournaments won before it)', args20.streak === 4 && args20.facility === 'dome', json(args20))
const pool20 = fd.trainerPoolForStreak(args20)
check('... and the loader answers Tucker (Silver) due', pool20.brain?.symbol === 'silver' && M.brainAt(fd, dome.run, 20, 0)?.symbol === 'silver', json(pool20.brain))
check('Dome battle 19 (same streak 4, a semifinal): no Brain on that row', M.brainAt(fd, dome.run, 19, 0) == null)
check('Dome battle 40 -> streak 9, with Silver held: Tucker (Gold)', M.poolArgsAt(dome.run, 40, 1).streak === 9 && M.brainAt(fd, dome.run, 40, 1)?.symbol === 'gold')
check('Factory battle 21 -> streak 20, nothing held: Noland (Silver)', M.poolArgsAt(f4.run, 21, 0).streak === 20 && M.brainAt(fd, f4.run, 21, 0)?.symbol === 'silver')
check('the model stores the logged number, never the loader streak (battle n is 20, not 4)', dome.battles.find((b) => b.id === 'imp-dome-1-20').n === 20)

hr('A3. DERIVED FROM THE LOG: Brain rows, symbols, stats')
const brainRows = view.ordered.flatMap((v) => [...v.brains].map(([id, b]) => `${id}:${b.symbol}`))
check('Brain rows from the loader: Dome 20 (Silver), Dome 40 (Gold), Factory run 4 battle 21 (Silver), no other', json(brainRows) === '["imp-dome-1-20:silver","imp-dome-1-40:gold","imp-factory-4-21:silver"]', json(brainRows))
const kDome = view.keys.get('dome|singles|lv50')
const kFac = view.keys.get('factory|singles|lv50')
check('Dome Singles Lv50: Silver and Gold held, from the log', kDome.held.silver && kDome.held.gold && kDome.level === 2 && kDome.fromLog.gold)
check('Factory Singles Lv50: Silver held, Gold not', kFac.held.silver && !kFac.held.gold && kFac.level === 1)
check('symbols held going into each Brain battle: Dome 20 none, Dome 40 Silver, Factory 21 none', dome.heldAt.get('imp-dome-1-20') === 0 && dome.heldAt.get('imp-dome-1-40') === 1 && f4.heldAt.get('imp-factory-4-21') === 0)
check('current streak: Dome 40 (run 1, 10 tournaments); Factory 7 (run 5)', kDome.current.wins === 40 && kDome.current.number === 1 && kDome.current.setsCompleted === 10 && kFac.current.wins === 7 && kFac.current.number === 5)
check('best streak: Dome 40, Factory 39', kDome.best === 40 && kFac.best === 39)
const nD = M.nextBrainFor(fd, kDome)
const nF = M.nextBrainFor(fd, kFac)
check('next Brain: Tucker Gold at tournament 15 (battle 60); Noland Gold at battle 42', nD.symbol === 'gold' && nD.battle === 60 && nD.unitNumber === 15 && nF.symbol === 'gold' && nF.battle === 42, `${json(nD)} ${json(nF)}`)
check('outcome texts as the mockup', M.outcomeText(dome) === 'Ongoing · 40 won' && M.outcomeText(f4) === 'Lost battle 40 · 39 won')
check('run numbers are per facility, in order: Factory 1..5', json(view.ordered.filter((v) => v.run.facility === 'factory').map((v) => v.number)) === '[1,2,3,4,5]')

hr('A4. THE DOME AND THE FACTORY AS LOGGED')
const b1 = D.battles.find((b) => b.id === 'imp-dome-1-1')
check('Dome trio A Swampert, B Metagross, C Latios', json(dome.run.dome.team) === json([sp('swampert'), sp('metagross'), sp('latios')]))
check('Dome battle 1: pair "bc" = Metagross + Latios, dropped = opponent slot 1 (Slowpoke)', json(b1.dome) === json({ pair: [sp('metagross'), sp('latios')], dropped: 1 }) && b1.opponents[0] === sp('slowpoke'))
check('Factory run 4 drafts at 1, 8, 15, 22, 29, 36 (never one per row)', json(f4.run.drafts.map((d) => d.atBattle)) === '[1,8,15,22,29,36]')
const d29 = f4.run.drafts.find((d) => d.atBattle === 29).rentals.map((r) => r.species)
check('Factory run 4 battle 29: a new set\'s draft keeping Espeon and Heracross, species as logged', json(d29) === json([sp('espeon'), sp('heracross'), sp('milotic')]))
const swaps = view.ordered.filter((v) => v.run.facility === 'factory').flatMap((v) => (v.run.swaps ?? []).map((s) => `${v.number}@${s.atBattle}:${s.out.species}>${s.in.species}`))
check('swaps where a rental changed inside a set: run 2 @3, run 3 @7, run 4 @6', json(swaps) === json([`2@3:${sp('grovyle')}>${sp('elekid')}`, `3@7:${sp('grovyle')}>${sp('roselia')}`, `4@6:${sp('beautifly')}>${sp('roselia')}`]), json(swaps))
check('rentals going into run 4 battle 6: Charmeleon, Wailmer, Roselia', json(M.rentalsAt(f4.run, 6).map((r) => r.species)) === json([sp('charmeleon'), sp('wailmer'), sp('roselia')]))
check('Factory run 2 battle 3: Parasect, Luvdisc, Unknown (the log\'s "-")', json(D.battles.find((b) => b.id === 'imp-factory-2-3').opponents) === json([sp('parasect'), sp('luvdisc'), null]))

hr('A5. BATTLE POINTS from bpAward')
const total = (ls) => ls.reduce((s, l) => s + l.delta, 0)
const ledger = D.bp.ledger
check('the ledger totals 82: Dome 50, Factory 32', total(ledger) === 82 && total(ledger.filter((l) => l.runId === 'imp-dome-1')) === 50 && total(ledger.filter((l) => l.runId.startsWith('imp-factory'))) === 32, `${total(ledger)}`)
const recomputed = ledger.every((l) => {
  const v = view.runs.get(l.runId)
  const b = v.battles.find((x) => x.n === l.set * v.perSet)
  const a = fd.bpAward({ facility: v.run.facility, format: v.run.format, completedSets: l.set, brain: v.brains.has(b.id) })
  return a.points === l.delta && (a.brainBonus || undefined) === l.brainBonus
})
// Literals from emerald.json's award rows (Dome singles 1,1,2,2,3,3,4,4,5,5; Factory singles 3,3,4,4,5), Brain +10.
check('the 16 lines, in order: Dome 1,1,2,2,13,3,4,4,5,15; Factory run 4 3,3,14,4,5; run 5 3', json(ledger.map((l) => l.delta)) === '[1,1,2,2,13,3,4,4,5,15,3,3,14,4,5,3]', json(ledger.map((l) => l.delta)))
check('every line is bpAward for its set (Brain +10 on the Brain win)', recomputed && ledger.filter((l) => l.brainBonus === 10).map((l) => l.reason).join('|') === 'Dome run 1, tournament 5|Dome run 1, tournament 10|Factory run 4, set 3')
check('balance after the last line: 82 of a 9,999 cap', M.bpBalance(fd, D) === 82 && fd.addBattlePoints(9990, 82) === 9999)
check('an opening balance carries every line: opening 100 -> 182', M.bpBalance(fd, M.setOpening(D, 100)) === 182)
const spent = M.addLine(D, { id: 'x', at: '2026-11-15', delta: -48, reason: 'Leftovers' })
check('shop spending is a negative line: 82 - 48 = 34; edit to -64 -> 18; delete -> 82', M.bpBalance(fd, spent) === 34 && M.bpBalance(fd, M.editLine(spent, 'x', { delta: -64 })) === 18 && M.bpBalance(fd, M.deleteLine(spent, 'x')) === 82)

hr('A6. LOGGING: a battle, a set\'s line, a loss, undo, drafts and swaps')
const ids = (k) => ({ battle: `t-b${k}`, line: `t-l${k}` })
let L = D
const opp = [sp('slowpoke'), null, sp('mudkip')]
for (let k = 41; k <= 44; k++) L = M.logBattle(L, fd, 'imp-dome-1', { opponents: opp, result: 'W', dome: { pair: [sp('swampert'), sp('latios')], dropped: 2 } }, '2026-11-15', ids(k))
const v44 = M.deriveTracker(L, fd).runs.get('imp-dome-1')
check('four Dome wins: battles 41-44 logged as numbered (41..44), Unknown kept as null', json(v44.battles.slice(-4).map((b) => b.n)) === '[41,42,43,44]' && v44.battles.at(-1).opponents[1] === null)
const l44 = L.bp.ledger.at(-1)
check('battle 44 completes tournament 11: a proposed line, bpAward(11) = 6, no Brain', L.bp.ledger.length === 17 && l44.reason === 'Dome run 1, tournament 11' && l44.delta === 6 && l44.brainBonus == null, json(l44))
check('no line for a battle that completes nothing (41-43)', L.bp.ledger.filter((l) => l.id.startsWith('t-l')).length === 1)
L = M.logBattle(L, fd, 'imp-dome-1', { opponents: opp, result: 'L', dome: { pair: [sp('swampert'), sp('metagross')], dropped: null } }, '2026-11-16', ids(45))
check('a loss ends the run: lost, ended that day', L.runs[0].outcome === 'lost' && L.runs[0].endedAt === '2026-11-16')
check('an ended run takes no more battles', M.logBattle(L, fd, 'imp-dome-1', { opponents: opp, result: 'W' }, '2026-11-16', ids(46)) === L)
L = M.undoLastBattle(L, 'imp-dome-1', 4)
check('undo the loss: ongoing again, no end date', L.runs[0].outcome === 'ongoing' && L.runs[0].endedAt == null && M.deriveTracker(L, fd).runs.get('imp-dome-1').battles.length === 44)
L = M.undoLastBattle(L, 'imp-dome-1', 4)
check('undo battle 44: its tournament\'s line goes with it', L.bp.ledger.length === 16)
let F = M.logBattle(D, fd, 'imp-factory-5', { opponents: [null, null, null], result: 'W', draft: [{ species: sp('espeon'), setIndex: 300 }, { species: sp('heracross') }, { species: sp('milotic') }] }, '2026-11-15', ids(8))
F = M.logBattle(F, fd, 'imp-factory-5', { opponents: [sp('eevee'), null, null], result: 'W', swap: { out: { species: sp('espeon'), setIndex: 300 }, in: { species: sp('espeon'), setIndex: 301 } } }, '2026-11-15', ids(9))
const r5 = F.runs.find((r) => r.id === 'imp-factory-5')
check('Factory run 5 battle 8 opens set 2: the draft is stored once, at 8, with its set index', r5.drafts.at(-1).atBattle === 8 && r5.drafts.at(-1).rentals[0].setIndex === 300)
check('a same-species swap is valid: Espeon #300 out, Espeon #301 in, before battle 9', json(M.rentalsAt(r5, 9)) === json([{ species: sp('espeon'), setIndex: 301 }, { species: sp('heracross') }, { species: sp('milotic') }]))
const S = M.startRun(D, { facility: 'arena', format: 'singles', levelMode: 'open' }, '2026-11-15', 'r-new')
check('a new run: ongoing, dated the day it starts, numbered 1 in its facility', S.runs.at(-1).startedAt === '2026-11-15' && S.runs.at(-1).outcome === 'ongoing' && M.deriveTracker(S, fd).runs.get('r-new').number === 1)

hr('A7. SYMBOLS: manual toggle, set by a Brain win, manual override')
let Y = M.toggleSymbol(D, kFac, 'gold')
let kY = M.deriveTracker(Y, fd).keys.get('factory|singles|lv50')
const nY = M.nextBrainFor(fd, kY)
// With both symbols held the loader brings Noland back at his Silver streak too (battle 21).
check('toggling Factory Gold on (won before the app): held, stored as an override; next Brain: the loader’s Silver rematch at 21', kY.held.gold && json(Y.symbols) === '{"factory|singles|lv50":{"gold":true}}' && nY.symbol === 'silver' && nY.battle === 21, json(nY))
Y = M.toggleSymbol(Y, kY, 'gold')
check('toggling it back to the log\'s answer removes the override', json(Y.symbols) === '{}')
// Silver won before the app, then a Tower run reaches battle 35: with Silver held the game has no Brain there.
let T = M.startRun(M.EMPTY_TRACKER, { facility: 'tower', format: 'singles', levelMode: 'lv50' }, '2026-11-15', 'r-tower')
const kT0 = M.keyViewFor(M.deriveTracker(T, fd), { facility: 'tower', format: 'singles', levelMode: 'lv50' })
T = M.toggleSymbol(T, kT0, 'silver')
for (let k = 1; k <= 35; k++) T = M.logBattle(T, fd, 'r-tower', { opponents: [null, null, null], result: 'W' }, '2026-11-15', ids(`t${k}`))
const vT = M.deriveTracker(T, fd)
const kT = vT.keys.get('tower|singles|lv50')
check('Silver marked before the app stays held after the log passes battle 35: no Brain on 35, next Gold at 70', vT.runs.get('r-tower').brains.size === 0 && kT.held.silver && M.nextBrainFor(fd, kT).battle === 70 && M.nextBrainFor(fd, kT).symbol === 'gold')
check('... and set 5\'s line (battle 35) carries no Brain bonus: bpAward(5) = 5', T.bp.ledger.at(-1).set === 5 && T.bp.ledger.at(-1).delta === 5 && T.bp.ledger.at(-1).brainBonus == null, json(T.bp.ledger.at(-1)))
Y = M.toggleSymbol(D, kDome, 'gold')
kY = M.deriveTracker(Y, fd).keys.get('dome|singles|lv50')
check('overriding a symbol the log earned (Dome Gold off): Silver only held, the log still flags its Brains', !kY.held.gold && kY.held.silver && kY.level === 1 && M.deriveTracker(Y, fd).runs.get('imp-dome-1').brains.size === 2)

hr('A8. THE DOCUMENT: key, sync, export -> import lossless, merge, normalise')
check('name "frontier-tracker", key pokeapp:frontier-tracker:v1, version 3 (feature/frontier-pike-tracker), sync on', doc.name === 'frontier-tracker' && doc.key === 'pokeapp:frontier-tracker:v1' && doc.version === 3 && doc.sync === true)
check('sync with no schema change of its own: routed to the generic user_documents rows', json(api.syncTargetFor('frontier-tracker')) === '{"table":"user_documents","column":"data","named":true}')
doc.reset()
check('nothing stored reads as the empty tracker', json(doc.read()) === json(M.EMPTY_TRACKER))
const rep = api.importDocuments(committed, { mode: 'merge' })
check('the store\'s own import loads the file: merged', rep.ok && rep.documents[0].result === 'merged', json(rep))
check('what it holds is the file\'s document exactly', json(doc.read()) === json(D))
const again = api.importDocuments(committed, { mode: 'merge' })
check('importing the same file again adds nothing (merge by id)', again.ok && doc.read().runs.length === 6 && doc.read().battles.length === 103 && doc.read().bp.ledger.length === 16)
doc.write(F)
const exported = api.exportDocuments(['frontier-tracker'])
localStorage.clear()
doc.reset()
check('after clearing storage the tracker is empty', doc.read().runs.length === 0)
api.importDocuments(exported, { mode: 'replace' })
doc.reset()
check('export -> import is lossless (drafts, set indexes, swaps, Unknowns, ledger)', json(doc.read()) === json(F) && json(JSON.parse(localStorage.getItem('pokeapp:frontier-tracker:v1'))) === json(F))
const canon = (x) => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x)
check('normalise drops junk and keeps the shape', json(canon(M.normaliseTracker({ runs: [{ id: 'a' }, 5], battles: [{ id: 'b', runId: 'zz', n: 1, opponents: [1, 2, 3], result: 'W' }], bp: { opening: -3, ledger: [{ id: 'l', at: 'x', delta: 'no' }] } }))) === json(canon(M.EMPTY_TRACKER)))
const future = M.normaliseTracker({ ...imported, extra: 1, runs: imported.runs.map((r, i) => (i ? r : { ...r, later: 'x' })), battles: imported.battles.map((b, i) => (i ? b : { ...b, later: 2 })), bp: { ...imported.bp, later: true, ledger: imported.bp.ledger.map((l, i) => (i ? l : { ...l, later: 3 })) } })
check('a field a newer client added survives this client\'s normalise (it syncs)', future.extra === 1 && future.runs[0].later === 'x' && future.battles[0].later === 2 && future.bp.later === true && future.bp.ledger[0].later === 3)
check('merge into an empty tracker: everything; into itself: nothing new', M.mergeTracker(M.EMPTY_TRACKER, D).runs.length === 6 && json(M.mergeTracker(D, D)) === json(D))
// Device A logged more of a shared run (battle 8 won with a draft, 9 lost); device B merges A's copy.
let A = M.logBattle(D, fd, 'imp-factory-5', { opponents: [null, null, null], result: 'W', draft: [{ species: sp('espeon') }, { species: sp('heracross') }, { species: sp('milotic') }] }, '2026-11-15', ids('a8'))
A = M.logBattle(A, fd, 'imp-factory-5', { opponents: [null, null, null], result: 'L' }, '2026-11-15', ids('a9'))
const B = M.mergeTracker(D, A)
const b5 = B.runs.find((r) => r.id === 'imp-factory-5')
check('a shared run comes whole from the side that logged more: lost, its set 2 draft, battles 8 and 9 once each', b5.outcome === 'lost' && b5.drafts.at(-1).atBattle === 8 && B.battles.filter((b) => b.runId === 'imp-factory-5').length === 9)
// Ordering: a newer run started on this device, then the old log merged in.
let N = M.startRun(M.EMPTY_TRACKER, { facility: 'factory', format: 'singles', levelMode: 'lv50' }, '2026-11-15', 'r-newer')
for (let k = 1; k <= 21; k++) N = M.logBattle(N, fd, 'r-newer', { opponents: [null, null, null], result: 'W' }, '2026-11-15', ids(`n${k}`))
const NM = M.deriveTracker(M.mergeTracker(N, D), fd)
check('the imported log merged after a newer run: the newer run is Factory run 6, imported run 4 keeps its Brain at 21, current is the newer run', NM.runs.get('r-newer').number === 6 && NM.runs.get('imp-factory-4').brains.has('imp-factory-4-21') && NM.keys.get('factory|singles|lv50').current.run.id === 'r-newer')

hr('A9. FROZEN: no change to the loader API, the Trainer Dex or the reference screens')
let base = 'main'
try {
  execFileSync('git', ['rev-parse', '--verify', 'main'], { cwd: ROOT, stdio: 'ignore' })
} catch {
  base = 'origin/main'
}
const fork = execFileSync('git', ['merge-base', base, 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
const changed = execFileSync('git', ['diff', '--name-only', fork], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean)
const frozen = changed.filter(
  (f) =>
    // The reference screens left this freeze with the Frontier completion brief (2026-11-22):
    // they grew the other games, and verify:frontier-reference guards them. The loader stays frozen.
    f.startsWith('src/modules/battle-frontier/data/') ||
    /^src\/modules\/dex\/(Trainerdex|trainerdex|trainerEntries)/.test(f) ||
    f.startsWith('scripts/trainers/') ||
    f === 'src/data/trainers.ts' ||
    f.startsWith('supabase/') ||
    f === 'scripts/mockups/frontier.mjs' ||
    // The tracker's own mockups; the other Frontier screens' (frontier-redesign-*) are verify:frontier-reference's.
    // frontier-tracker-artwork.html is the "Show artwork" box's own mockup (feature/tracker-artwork-cards).
    (f.startsWith('public/mockups/') && !f.startsWith('public/mockups/frontier-redesign-') && f !== 'public/mockups/frontier-tracker-artwork.html'),
)
check(`git diff since ${base}: no change to the loader, the Trainer Dex, the mockup or Supabase`, frozen.length === 0, frozen.join(', '))
// The artwork cards draw the Team Library card through FrontierMemberCardV2; the card itself is signed off.
const cardFiles = ['src/modules/team-builder/ui/MemberCard.tsx', 'src/modules/team-builder/ui/FrontierMemberCardV2.tsx', 'src/modules/team-builder/teamBuilder.css']
check('the Team Library card (MemberCard, FrontierMemberCardV2, teamBuilder.css) is unchanged', !changed.some((f) => cardFiles.includes(f)), changed.filter((f) => cardFiles.includes(f)).join(', '))
const css = read('src/modules/battle-frontier/tracker/tracker.css')
check('tracker CSS: no hard-coded colour, no primitive token, no box-shadow', !/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(css.replace(/\/\*[\s\S]*?\*\//g, '')) && !/--color-(accent|neutral)-\d/.test(css) && !/box-shadow/.test(css))
check('tracker CSS: no accent at all (the nav tab is the screen\'s one use)', !/accent/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')))
const storeBundle = await build({ entryPoints: [join(ROOT, 'src/modules/battle-frontier/tracker/trackerStore.ts')], bundle: true, write: false, metafile: true, format: 'esm', platform: 'browser', logLevel: 'silent' })
const pulled = Object.keys(storeBundle.metafile.inputs).filter((f) => /battle-frontier\/data\/|src\/data\/|entrySources/.test(f.replace(/\\/g, '/')))
check('the eager tracker store bundles no loader or data-layer code', pulled.length === 0, pulled.join(', '))

hr('A10. THE BATTLE PYRAMID: the fixtures, the floor log, Brandon, BP, totals, the document')
const { pyramid: P, pyramidData: PD } = api
const tmpPyr = join(tmpdir(), `pyramid-data-${process.pid}.ts`)
log(
  execFileSync(process.execPath, ['scripts/frontier/build-pyramid.mjs', '--out', tmpPyr], { cwd: ROOT, encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((l) => `      ${l}`)
    .join('\n'),
)
check('re-running build-pyramid reproduces the committed pyramidData.ts (line ends aside)', lf(readFileSync(tmpPyr, 'utf8')) === lf(read('src/modules/battle-frontier/tracker/pyramidData.ts')))
rmSync(tmpPyr, { force: true })
const { parseWild, parseItems, itemKey } = await import(pathToFileURL(join(ROOT, 'scripts/frontier/build-pyramid.mjs')).href)
const wildFx = parseWild(read('docs/fixtures/pyramid-wild-categories.tsv'))
const itemsFx = parseItems(read('docs/fixtures/pyramid-items-by-round.tsv'))
const gen3 = new Set(api.speciesEntries({ generation: 3, isAll: false }).map((s) => s.id))
const wildNames = wildFx.flatMap((c) => c.species)
check('the wild fixture: 20 categories, 157 entries (category 6 lists 5 species, every other one 8)', wildFx.length === 20 && wildNames.length === 157 && json(wildFx.map((c) => c.species.length)) === json([8, 8, 8, 8, 8, 5, ...Array(14).fill(8)]), json(wildFx.map((c) => c.species.length)))
const badWild = wildNames.filter((n) => !gen3.has(sp(n)))
check('every wild entry of the fixture resolves to a Gen 3 species (#1-386), no alias', badWild.length === 0 && gen3.size === 386, badWild.join(', '))
check('... and pyramidData holds exactly those ids, in order, with each hint and tactic', json(PD.PYRAMID_CATEGORIES.map((c) => [c.id, c.hint, c.tactic, c.species])) === json(wildFx.map((c) => [c.id, c.hint, c.tactic, c.species.map(sp)])))
const itemIdx = new Map()
for (const i of api.itemEntries({ generation: 3, isAll: false })) {
  itemIdx.set(itemKey(i.name), i.id)
  itemIdx.set(itemKey(i.display_name), i.id)
}
const it = (name) => itemIdx.get(itemKey(name))
const itemNamesFx = itemsFx.flatMap((r) => r.items)
check('the item fixture: rounds 1-40, ten slots each', itemsFx.length === 40 && itemsFx.every((r, i) => r.round === i + 1 && r.items.length === 10))
const badItems = [...new Set(itemNamesFx.filter((n) => it(n) == null))]
check('every item name of the fixture resolves to a Gen 3 item (the Itemdex list), no alias', badItems.length === 0, badItems.join(', '))
check('... and pyramidData holds exactly those ids in slot order', json(PD.PYRAMID_ITEMS_BY_ROUND) === json(itemsFx.map((r) => r.items.map(it))))
const R1 = ['Hyper Potion', 'Fluffy Tail', 'Cheri Berry', 'Ether', 'Lum Berry', 'Revive', 'Bright Powder', 'Shell Bell', 'Max Revive', 'Sacred Ash'].map(it)
check('round 1 chips: its ten distinct items in slot order', json(P.roundItems(1)) === json(R1))
check('round 7 lists Lum Berry twice: one chip, nine in slot order', json(P.roundItems(7)) === json(['Hyper Potion', 'X Sp. Atk', 'Lum Berry', 'Ether', 'Revive', 'Scope Lens', 'Focus Band', 'Max Revive', 'Sacred Ash'].map(it)))
check('round 41 and past: no chips (search only)', P.roundItems(41).length === 0 && P.roundItems(60).length === 0)
check('round = ceil(floor / 7): floors 1, 7, 8, 280, 281 -> 1, 1, 2, 40, 41; floor 21 reads "Round 3 · floor 7 of 7"', json([1, 7, 8, 280, 281].map((n) => P.roundOf(n, 7))) === '[1,1,2,40,41]' && P.floorLabel(21, 7) === 'Round 3 · floor 7 of 7')

const PK = { facility: 'pyramid', format: 'singles', levelMode: 'lv50' }
check('a floor\'s trainers are drawn at the floors cleared before it: floor 1 -> loader streak 0, floor 8 -> 7', M.floorPoolArgs(PK, 1).streak === 0 && M.floorPoolArgs(PK, 8).streak === 7)
check('floor 7 reads the loader\'s Hard row, floor 1 the normal one', fd.trainerPoolForStreak(M.floorPoolArgs(PK, 7)).hard === true && fd.trainerPoolForStreak(M.floorPoolArgs(PK, 1)).hard === false)
const pyrFac = fd.facilities().find((f) => f.id === 'pyramid')
check('the loader\'s Pyramid party size is 3: the PLAYER\'s (and Brandon\'s); it has none for a regular trainer, built to the owner\'s rule of one', pyrFac.formats.length === 1 && pyrFac.formats[0].partySize === 3)
const twoSpecies = M.normaliseTracker({
  runs: [{ id: 'p', facility: 'pyramid', format: 'singles', levelMode: 'lv50', startedAt: '2026-11-15', outcome: 'ongoing' }],
  battles: [{ id: 'pb', runId: 'p', n: 1, opponents: [null, null, null], result: 'W', pyramid: { trainers: [{ species: [sp('gengar'), sp('haunter')], result: 'W' }, { species: sp('gengar'), result: 'W' }, { species: null, result: 'W' }, { result: 'W' }], wild: [], items: [] } }],
})
check('model: a trainer entry with two species (or none) is not a Pyramid trainer and is dropped on read; one species or Unknown stays', json(twoSpecies.battles[0].pyramid.trainers) === json([{ species: sp('gengar'), result: 'W' }, { species: null, result: 'W' }]), json(twoSpecies.battles[0].pyramid.trainers))
let threw = false
try {
  P.addTrainer(P.EMPTY_FLOOR, [sp('gengar'), sp('haunter')])
} catch {
  threw = true
}
check('model: adding a trainer with two species throws', threw)

const at = '2026-11-15'
const edOpen = (d, runId, fn) => P.editOpenFloor(d, runId, (o) => ({ ...o, pyramid: fn(o.pyramid) }))
let Q = M.startRun(M.EMPTY_TRACKER, PK, at, 'pyr')
Q = edOpen(Q, 'pyr', (f) => P.setCategory(f, 1))
for (let k = 0; k < 3; k++) Q = edOpen(Q, 'pyr', (f) => P.addWild(f, sp('pikachu')))
Q = edOpen(Q, 'pyr', (f) => P.addTrainer(f, sp('gengar')))
Q = edOpen(Q, 'pyr', (f) => P.addTrainer(f, null))
Q = edOpen(Q, 'pyr', (f) => P.addItem(f, R1[0]))
Q = edOpen(Q, 'pyr', (f) => P.addItem(f, R1[4]))
const open1 = Q.runs[0].openFloor
check('every edit saves the open floor on the run: floor 1, Pikachu x3, Gengar and Unknown, two items', open1.n === 1 && json(open1.pyramid.wild) === json([{ species: sp('pikachu'), count: 3 }]) && json(open1.pyramid.trainers.map((t) => t.species)) === json([sp('gengar'), null]) && json(open1.pyramid.items) === json([{ itemId: R1[0], qty: 1 }, { itemId: R1[4], qty: 1 }]))
Q = P.closeFloor(Q, fd, 'pyr', 'W', at, ids('p1'))
const f1 = Q.battles.find((b) => b.runId === 'pyr' && b.n === 1)
check('Next floor: floor 1 is a battle (n 1, W, three Unknown opponents) holding its lists; the open floor is gone', f1?.result === 'W' && json(f1.opponents) === '[null,null,null]' && f1.pyramid.trainers.length === 2 && f1.pyramid.wild[0].count === 3 && f1.pyramid.items.length === 2 && f1.pyramid.wildCategory === 1 && Q.runs[0].openFloor == null)
const vQ = (d) => M.deriveTracker(d, fd).runs.get('pyr')
check('the category is remembered for the round: floor 2 uses category 1 with no pick', P.categoryAt(Q.runs[0], vQ(Q).battles, 2, 7) === 1)
for (let n = 2; n <= 7; n++) Q = P.closeFloor(Q, fd, 'pyr', 'W', at, ids(`p${n}`))
check('... floor 2 closed with it stored; floor 8 opens round 2 with none', Q.battles.find((b) => b.runId === 'pyr' && b.n === 2).pyramid.wildCategory === 1 && P.categoryAt(Q.runs[0], vQ(Q).battles, 8, 7) === undefined)
const l7 = Q.bp.ledger.at(-1)
check('floor 7 completes challenge 1: bpAward\'s line, 5 BP, "Pyramid run 1, challenge 1"', Q.bp.ledger.length === 1 && l7.set === 1 && l7.delta === fd.bpAward({ facility: 'pyramid', format: 'singles', completedSets: 1 }).points && l7.delta === 5 && l7.reason === 'Pyramid run 1, challenge 1', json(l7))
Q = edOpen(Q, 'pyr', (f) => P.addWild(f, sp('haunter')))
const U = M.undoLastBattle(Q, 'pyr', 7)
check('undo floor 7: the floor, its lists and its BP line go; the next floor\'s open entries with it', !U.battles.some((b) => b.runId === 'pyr' && b.n === 7) && U.bp.ledger.length === 0 && U.runs[0].openFloor == null && U.battles.filter((b) => b.runId === 'pyr').length === 6)
let BB = U
const brandon = fd.brains().find((b) => b.facility === 'pyramid')
const silverTeam = brandon.teams.silver.map((m) => m.species_id)
for (let n = 7; n <= 70; n++) {
  if (n === 21) BB = P.editOpenFloor(BB, 'pyr', (o) => ({ ...o, opponents: silverTeam }))
  BB = P.closeFloor(BB, fd, 'pyr', 'W', at, ids(`b${n}`))
}
const vB = vQ(BB)
const brainFloors = vB.battles.filter((b) => vB.brains.has(b.id)).map((b) => `${b.n}:${vB.brains.get(b.id).symbol}`)
check('Brandon from the loader after floors 21 (Silver) and 70 (Gold), on no other floor', json(brainFloors) === '["21:silver","70:gold"]', json(brainFloors))
check('floor 21 holds his three as picked; every other floor keeps three Unknowns', json(vB.battles.find((b) => b.n === 21).opponents) === json(silverTeam) && vB.battles.filter((b) => b.n !== 21).every((b) => json(b.opponents) === '[null,null,null]'))
check('his win carries the Brain bonus on challenge 3\'s line', BB.bp.ledger.find((l) => l.runId === 'pyr' && l.set === 3)?.brainBonus === 10)
check('run totals: 70 floors, 2 trainers, 3 wild defeated, 2 items', json(P.pyramidTotals(vB)) === json({ floors: 70, trainers: 2, wild: 3, items: 2 }), json(P.pyramidTotals(vB)))
let I = M.startRun(BB, PK, at, 'pyr2')
I = edOpen(I, 'pyr2', (f) => P.addWild(P.addWild(P.addWild(f, sp('pikachu')), sp('haunter')), sp('haunter')))
I = edOpen(I, 'pyr2', (f) => P.addItem(P.addTrainer(f, sp('gengar')), R1[4]))
const byId = (l) => json(l.slice().sort((a, b) => a[0] - b[0]))
const ins = P.pyramidInsights(M.deriveTracker(I, fd), { species: String, item: String })
check('insights across runs, open floors included: wild Pikachu 4, Haunter 2; items Lum Berry 2, Hyper Potion 1; trainers Gengar 2 (Unknown not counted)', byId(ins.wild) === byId([[sp('pikachu'), 4], [sp('haunter'), 2]]) && json(ins.items) === json([[R1[4], 2], [R1[0], 1]]) && json(ins.trainers) === json([[sp('gengar'), 2]]), json(ins))
I = edOpen(I, 'pyr2', (f) => P.addTrainer(f, sp('dusclops')))
const Lz = P.loseToTrainer(I, fd, 'pyr2', 1, at, ids('lz'))
const lzFloor = Lz.battles.find((b) => b.runId === 'pyr2')
check('Lost to a trainer: that trainer is the loss, floor 1 closes L, the run ends, no BP line', Lz.runs.find((r) => r.id === 'pyr2').outcome === 'lost' && lzFloor.result === 'L' && json(lzFloor.pyramid.trainers.map((t) => t.result)) === '["W","L"]' && Lz.bp.ledger.length === BB.bp.ledger.length)
const withOpen = edOpen(Lz, 'pyr', (f) => P.addItem(f, R1[9]))
doc.write(withOpen)
const exP = api.exportDocuments(['frontier-tracker'])
localStorage.clear()
doc.reset()
api.importDocuments(exP, { mode: 'replace' })
doc.reset()
check('export -> import is lossless with floors, Brandon\'s three, a loss and an open floor', json(doc.read()) === json(withOpen))
const laterP = M.normaliseTracker({
  ...withOpen,
  runs: withOpen.runs.map((r) => (r.id === 'pyr' ? { ...r, openFloor: { ...r.openFloor, later: 1, pyramid: { ...r.openFloor.pyramid, later: 2 } } } : r)),
  battles: withOpen.battles.map((b) => (b.id === f1.id ? { ...b, pyramid: { ...b.pyramid, later: 3, trainers: b.pyramid.trainers.map((t, i) => (i ? t : { ...t, later: 4 })) } } : b)),
})
const lf1 = laterP.battles.find((b) => b.id === f1.id).pyramid
const lo = laterP.runs.find((r) => r.id === 'pyr').openFloor
check('fields a newer client adds to a floor, a trainer or the open floor survive (it syncs)', lo.later === 1 && lo.pyramid.later === 2 && lf1.later === 3 && lf1.trainers[0].later === 4)
check('bf-tracker.import.json still loads unchanged: migrated and normalised, it is the file plus schemaVersion 3 and games {}', json(canon(M.normaliseTracker(M.v2ToV3(M.v1ToV2(imported))))) === json(canon({ ...imported, schemaVersion: 3, games: {} })))
check('the document is version 3 (feature/frontier-speed added `games`; the Pyramid was additive; the Pike hallways are v3)', doc.version === 3 && M.TRACKER_VERSION === 3)
let RT = M.startRun(M.EMPTY_TRACKER, PK, at, 'pyr-rt')
RT = edOpen(RT, 'pyr-rt', (f) => P.addItem(P.addWild(f, sp('pikachu')), R1[0]))
RT = M.endRun(RT, 'pyr-rt', 'retired', at)
check('retired mid-floor: that floor\'s entries still count in the totals and the insights', json(P.pyramidTotals(M.deriveTracker(RT, fd).runs.get('pyr-rt'))) === json({ floors: 0, trainers: 0, wild: 1, items: 1 }) && json(P.pyramidInsights(M.deriveTracker(RT, fd), { species: String, item: String }).wild) === json([[sp('pikachu'), 1]]))
const noted = P.editLoggedBattle(BB, vB.battles.find((b) => b.n === 70).id, (b) => ({ ...b, note: 'top', opponents: [sp('arcanine'), null, null] }))
check('a saved floor\'s note and Brandon\'s three can be edited later', noted.battles.find((b) => b.runId === 'pyr' && b.n === 70).note === 'top' && noted.battles.find((b) => b.runId === 'pyr' && b.n === 70).opponents[0] === sp('arcanine'))

hr('A11. PLATINUM AND HEARTGOLD/SOULSILVER (feature/frontier-tracker-games): per facility, the next Brain, the document')
{
  const G = api.gen4
  const next = (id, log) => G.nextBrainText(G.nextBrain(id, log))
  // Silver and Gold battles: pokeplatinum @ 485c400 (reference/gen4.ts): 21 / 49, the Hall 50 / 170.
  check('Tower, streak 15, no prints: "Palmer at battle 21, for the Silver Print"', next('tower', { streak: 15, best: 15 }) === 'Palmer at battle 21, for the Silver Print', next('tower', { streak: 15, best: 15 }))
  check('Tower, streak 20: battle 21 is still ahead (Palmer at battle 21)', next('tower', { streak: 20, best: 20 }) === 'Palmer at battle 21, for the Silver Print')
  check('Tower, streak 21 flips it: "Palmer at battle 49, for the Gold Print"', next('tower', { streak: 21, best: 21 }) === 'Palmer at battle 49, for the Gold Print', next('tower', { streak: 21, best: 21 }))
  check('Tower, streak 15 with the Silver Print held: "Palmer at battle 21; Silver Print already held"', next('tower', { streak: 15, best: 30, silver: true }) === 'Palmer at battle 21; Silver Print already held')
  check('Hall uses 50 / 170: streak 49 -> "Argenta at battle 50"; 50 -> "Argenta at battle 170"', next('hall', { streak: 49, best: 49 }) === 'Argenta at battle 50, for the Silver Print' && next('hall', { streak: 50, best: 50 }) === 'Argenta at battle 170, for the Gold Print')
  check('past both: "No Brain left in this streak: Thorton was at battles 21 and 49."', next('factory', { streak: 49, best: 49 }) === 'No Brain left in this streak: Thorton was at battles 21 and 49.')
  check('no log at all reads as streak 0: Darach at battle 21', next('castle', undefined) === 'Darach at battle 21, for the Silver Print')
  let g = G.setStreak(undefined, 'tower', 15)
  check('a streak of 15 raises the best to 15', json(g.facilities.tower) === '{"streak":15,"best":15}', json(g.facilities.tower))
  g = G.setStreak(g, 'tower', 3)
  check('a lower streak (a loss, then 3) keeps the best at 15', json(g.facilities.tower) === '{"streak":3,"best":15}', json(g.facilities.tower))
  g = G.setBest(g, 'tower', 2)
  check('a typed best below the streak reads as the streak (3)', g.facilities.tower.best === 3)
  g = G.togglePrint(G.togglePrint(G.togglePrint(g, 'tower', 'silver'), 'hall', 'gold'), 'hall', 'gold')
  check('prints toggle on and off', g.facilities.tower.silver === true && g.facilities.hall.gold === false)

  // Merge: best = the higher, streak = the BASE's, prints OR-ed; a facility only one side has comes whole.
  const base = { facilities: { tower: { streak: 5, best: 30 }, hall: { streak: 60, best: 60, gold: true } } }
  const added = { facilities: { tower: { streak: 20, best: 40, silver: true }, arcade: { streak: 7, best: 7 } } }
  const mg = G.mergeGen4Game(base, added)
  check('merge: Tower best 40 (max), streak 5 (the base\'s), Silver held (OR); the Hall and the Arcade kept', json(mg.facilities.tower) === '{"streak":5,"best":40,"silver":true}' && json(mg.facilities.hall) === '{"streak":60,"best":60,"gold":true}' && json(mg.facilities.arcade) === '{"streak":7,"best":7}', json(mg.facilities))

  // The document: Platinum and HeartGold/SoulSilver beside Emerald's log, which stays exactly as it was.
  const P4 = { ...D, games: { platinum: { facilities: { tower: { streak: 21, best: 21, silver: true } } }, 'heartgold-soulsilver': { facilities: { hall: { streak: 3, best: 50 } } } } }
  const N4 = M.normaliseTracker(P4)
  check('normalise keeps the Gen 4 logs as written', json(N4.games) === json(P4.games), json(N4.games))
  const junk = M.normaliseTracker({ ...D, games: { platinum: { later: 1, facilities: { tower: { streak: -1, best: 'x', silver: 'yes', later: 2 }, nope: { a: 1 }, hall: 5 } }, 'heartgold-soulsilver': 7 } })
  check('normalise: a bad number reads 0, a non-boolean print goes, an unknown facility and field survive, a junk game goes', json(junk.games) === '{"platinum":{"later":1,"facilities":{"tower":{"streak":0,"best":0,"later":2},"nope":{"a":1}}}}', json(junk.games))
  check('a tracker holding only a Platinum streak is not empty', !M.isTrackerEmpty({ ...M.EMPTY_TRACKER, games: { platinum: { facilities: { castle: { streak: 1, best: 1 } } } } }) && M.isTrackerEmpty({ ...M.EMPTY_TRACKER, games: { platinum: { facilities: { castle: { streak: 0, best: 0 } } } } }))
  const MD = M.mergeTracker(P4, { ...M.EMPTY_TRACKER, games: { platinum: { facilities: { tower: { streak: 2, best: 60, gold: true } } } } })
  check('mergeTracker merges the Gen 4 logs (Tower best 60, streak 21, both prints) and leaves the HGSS log', json(canon(MD.games.platinum.facilities.tower)) === '{"best":60,"gold":true,"silver":true,"streak":21}' && json(MD.games['heartgold-soulsilver']) === json(P4.games['heartgold-soulsilver']))
  localStorage.clear()
  doc.reset()
  doc.write(P4)
  const ex4 = api.exportDocuments(['frontier-tracker'])
  localStorage.clear()
  doc.reset()
  api.importDocuments(ex4, { mode: 'replace' })
  doc.reset()
  check('export -> import with Platinum and HGSS data is lossless', json(doc.read()) === json(N4))
  const r4 = doc.read()
  check('the Emerald log is untouched beside it: runs, battles, symbols and BP deep-equal the imported file', json([r4.runs, r4.battles, r4.symbols, r4.bp]) === json([imported.runs, imported.battles, imported.symbols, imported.bp]))

  // The Emerald document loads unchanged after S3: the committed v1 file and a fresh xlsx import.
  localStorage.clear()
  doc.reset()
  const rv1 = api.importDocuments(committed, { mode: 'replace' })
  doc.reset()
  const e1 = doc.read()
  check('the committed v1 file imports (migrated) and its runs, battles, symbols, BP are the file\'s exactly', rv1.ok && rv1.documents[0].result === 'replaced' && rv1.documents[0].fromVersion === 1 && json([e1.runs, e1.battles, e1.symbols, e1.bp]) === json([imported.runs, imported.battles, imported.symbols, imported.bp]) && json(e1.games) === '{}', json(rv1))
  localStorage.clear()
  doc.reset()
  const rx = api.importDocuments(regenerated, { mode: 'replace' })
  doc.reset()
  const x1 = doc.read()
  check('the xlsx import (re-run above) produces a loadable v3 document: replaced, 6 runs, 103 battles, 16 ledger lines', rx.ok && rx.documents[0].result === 'replaced' && rx.documents[0].fromVersion === 3 && x1.runs.length === 6 && x1.battles.length === 103 && x1.bp.ledger.length === 16, json(rx))
  localStorage.clear()
  doc.reset()
}

hr('A12. THE BATTLE PIKE (feature/frontier-pike-tracker): hallways, Lucy, BP, refusals in the odds tool\'s words, insights against hand-computed values')
const { pike: K, pikeData: KD, pikeMath: PM } = api
const KEY = { facility: 'pike', format: 'singles', levelMode: 'lv50' }
const kat = '2026-12-05'
const near = (a, b) => Math.abs(a - b) < 1e-9
check('the wild room\'s species (wild_encounters.json gBattlePikeWildMonHeaders): Seviper, Milotic, then Dusclops / Electrode / Breloom / Wobbuffet', json(KD.PIKE_WILD_HEADERS) === json([['seviper', 'milotic', 'dusclops'], ['seviper', 'milotic', 'electrode'], ['seviper', 'milotic', 'breloom'], ['seviper', 'milotic', 'wobbuffet']].map((h) => h.map(sp))))
check('its header by streak (GetBattlePikeWildMonHeaderId, <= 280 / 560 / 840): 280 -> 0, 281 -> 1, 560 -> 1, 841 -> 3', json([280, 281, 560, 841].map(KD.pikeWildHeader)) === '[0,1,1,3]')
check('a hallway is logged at the game\'s room number, the next even one: after 0, 2, 3 -> 2, 4, 4', json([0, 2, 3].map(M.nextPikeN)) === '[2,4,4]')
check('door choice and label from the room: 2 -> 1, 14 -> 7, 16 -> 1, 28 -> 7; room 28 is "Challenge 2 · door 7 of 7"', json([2, 14, 16, 28].map(M.pikeDoorChoice)) === '[1,7,1,7]' && K.hallwayLabel(28) === 'Challenge 2 · door 7 of 7')

// A whole run: two challenges, every room type, Lucy at room 28.
const kEd = (d, runId, patch) => K.editOpenHallway(d, runId, (o) => ({ ...o, draft: { ...o.draft, ...patch } }))
const kClose = (d, runId, r, tag) => K.closeHallway(d, fd, runId, r, kat, ids(tag))
const three = (a, b, c) => [{ mons: [{ species: sp(a) }, { species: b ? sp(b) : null }, { species: sp(c) }] }]
const lucyTeam = fd.brains().find((b) => b.facility === 'pike').teams.silver.map((m) => m.species_id)
const PLAN = [
  { hint: 'people', hintDoor: 1, door: 1, room: 'single', trainers: [{ trainerId: 5, mons: [{ species: sp('gengar'), setIndex: 0 }, { species: null }, { species: sp('swampert') }] }] },
  { door: 2, room: 'heal-full' },
  { hint: 'pokemon', hintDoor: 3, door: 3, room: 'wild', wild: [sp('seviper'), sp('milotic')] },
  { door: 1, room: 'status', status: { kind: 'paralysis', hit: 2 } },
  { door: 2, room: 'heal-part', healed: 1 },
  { door: 3, room: 'double', trainers: [{ mons: [{ species: sp('gardevoir') }] }, { mons: [{ species: sp('metagross') }] }] },
  { door: 1, room: 'hard', trainers: three('salamence', null, 'tyranitar') },
  { door: 2, room: 'npc' },
  { door: 3, room: 'single' },
  { door: 1, room: 'npc' },
  { door: 2, room: 'wild', wild: [] },
  { door: 3, room: 'npc' },
  { door: 1, room: 'single' },
  { door: 2, healed: 1 },
]
let KR = M.startRun(M.EMPTY_TRACKER, KEY, kat, 'pk')
const refusedOnTheWay = []
PLAN.forEach((p, i) => {
  if (i === 13) KR = K.editOpenHallway(KR, 'pk', (o) => ({ ...o, opponents: lucyTeam }))
  KR = kEd(KR, 'pk', p)
  const c = kClose(KR, 'pk', 'W', `k${i}`)
  if (c.problem) refusedOnTheWay.push(`${i}: ${c.problem}`)
  KR = c.doc
})
check('fourteen hallways close in turn (every party left to the default the game leaves)', refusedOnTheWay.length === 0, refusedOnTheWay.join(' | '))
const vK = M.deriveTracker(KR, fd).runs.get('pk')
check('logged at rooms 2, 4, ... 28: two rooms a hallway', json(vK.battles.map((b) => b.n)) === json(Array.from({ length: 14 }, (_, i) => 2 * (i + 1))))
check('the run counts rooms: 28 cleared, 2 challenges; "Ongoing · 28 rooms cleared"', vK.wins === 28 && vK.setsCompleted === 2 && M.outcomeText(vK) === 'Ongoing · 28 rooms cleared', M.outcomeText(vK))
const kBrains = vK.battles.filter((b) => vK.brains.has(b.id)).map((b) => `${b.n}:${vK.brains.get(b.id).symbol}`)
check('Lucy from the loader at room 28 only (Silver), never typed: the hallway stored her room and her three', json(kBrains) === '["28:silver"]' && vK.battles.at(-1).pike.room === 'brain' && json(vK.battles.at(-1).opponents) === json(lucyTeam) && vK.battles.slice(0, -1).every((b) => json(b.opponents) === '[null,null,null]'), json(kBrains))
const kl = KR.bp.ledger
check('BP: challenge 1 at room 14 and challenge 2 at 28, from bpAward; Lucy\'s win carries the Brain bonus', kl.length === 2 && kl[0].set === 1 && kl[0].delta === fd.bpAward({ facility: 'pike', format: 'singles', completedSets: 1 }).points && kl[0].reason === 'Pike run 1, challenge 1' && kl[1].set === 2 && kl[1].brainBonus === 10, json(kl))
check('the party defaults as the game leaves it: after the status room 2 of 3 statused, healing on; a new challenge fresh', json(K.partyAt(vK.battles, 10)) === json({ aliveCount: 3, statusCount: 2, healingDisabled: false }) && json(K.partyAt(vK.battles, 16)) === json(K.FRESH_PARTY))
const kt = K.pikeTotals(vK)
check('run totals: 14 hallways; rooms by type; 6 battles won (3 single, hard, double, Lucy), 0 lost; Seviper and Milotic met once; Paralysis 2 hits', kt.hallways === 14 && json(kt.byRoom) === json({ single: 3, 'heal-full': 1, npc: 3, status: 1, 'heal-part': 1, wild: 2, hard: 1, double: 1, brain: 1 }) && kt.won === 6 && kt.lost === 0 && json(kt.wild) === json([[sp('seviper'), 1], [sp('milotic'), 1]]) && json(kt.statusHits) === json({ toxic: 0, freeze: 0, paralysis: 2, sleep: 0, burn: 0 }), json(kt))
const kU = M.undoLastBattle(K.editOpenHallway(KR, 'pk', (o) => ({ ...o, draft: { door: 3 } })), 'pk', vK.perSet)
check('undo room 28: Lucy\'s hallway, its BP line and the open hallway after it go', kU.battles.filter((b) => b.runId === 'pk').length === 13 && kU.bp.ledger.length === 1 && kU.runs[0].openHallway == null)

// Refusals: the document is left as it was, with the reason; the party's in the odds tool's own words.
const refuse = (patch, label, want, result = 'W', at = M.startRun(M.EMPTY_TRACKER, KEY, kat, 'rx')) => {
  const before = kEd(at, 'rx', patch)
  const c = kClose(before, 'rx', result, 'rx')
  check(`refused, nothing written: ${label}`, c.problem === want && c.doc === before, String(c.problem))
}
const offTwo = { healingDisabled: true, aliveCount: 2, anyHealthy: true, allHealthy: true }
check('the odds tool\'s wording, from its own stateProblem', PM.stateProblem(offTwo) === 'Healing rooms are off only when the whole party is fully healed: all three able to battle, none with a status.')
refuse({ door: 1, room: 'single', party: { aliveCount: 2, statusCount: 0, healingDisabled: true } }, 'healing off with two able (the odds tool\'s stateProblem)', PM.stateProblem(offTwo))
refuse({ door: 1, room: 'single', party: { aliveCount: 0, statusCount: 0, healingDisabled: false } }, 'none able to battle (stateProblem)', 'One to three Pokémon must be able to battle: with none the challenge is over.')
refuse({ door: 1, room: 'heal-full' }, 'a heal room in a challenge first hallway (healing rooms start off), no party given', 'A challenge’s first hallway never holds a healing room: each challenge starts with healing rooms off.')
refuse({ door: 1, room: 'heal-part', party: { aliveCount: 3, statusCount: 0, healingDisabled: true } }, 'a heal room with a recorded party that has healing off', 'A challenge’s first hallway never holds a healing room: each challenge starts with healing rooms off.')
refuse({ hint: 'people', hintDoor: 1, door: 1, room: 'npc' }, 'the hinted door outside the hint\'s category', 'The hinted door holds a People room.')
refuse({ hint: 'pokemon', hintDoor: 2, door: 1, room: 'wild' }, 'an unhinted door of the hint\'s category', 'An unhinted door never holds a Pokémon room.')
refuse({ hint: 'pokemon', hintDoor: 1, door: 1, room: 'hard', party: { aliveCount: 3, statusCount: 0, healingDisabled: true } }, 'a Hard battle hinted with healing off (never in the candidate list)', 'The hinted door never holds that room with this party.')
check('a trainer\'s Pokémon: a species, null (not seen) or nothing yet (not recorded), all kept on read', json(M.pikeHallway({ door: 1, room: 'single', trainers: [{ mons: [{ species: 25 }, { species: null }, {}] }] })?.trainers) === '[{"mons":[{"species":25},{"species":null},{}]}]')
check('the panel records no party: a hallway without one is valid and kept on read', M.pikeHallway({ door: 2, room: 'npc' }) != null && M.pikeProblem({ door: 1, room: 'status', status: { kind: 'burn', hit: 1 } }, { n: 2, lucy: false }) === null)
refuse({ door: 1, room: 'double', party: { aliveCount: 1, statusCount: 0, healingDisabled: false } }, 'a Double with one able', 'A Double battle needs two Pokémon able to battle: no door holds one with fewer.')
refuse({ door: 1, room: 'status', party: { aliveCount: 2, statusCount: 2, healingDisabled: false } }, 'the status room with no Pokémon free of a status', 'The status room needs a Pokémon able to battle with no status: no door holds it otherwise.')
refuse({ door: 1, room: 'status', status: { kind: 'toxic', hit: 2 } }, 'two hit at door choice 1 (one target)', 'At door choice 1 the attack targets at most 1 Pokémon.')
refuse({ door: 1, room: 'wild', wild: [sp('gengar')] }, 'a wild species outside the room\'s table', 'At this streak the wild room holds only Seviper, Milotic, Dusclops.')
refuse({ door: 1, room: 'npc', trainers: three('gengar', null, 'swampert') }, 'trainers in a person\'s room', 'Trainers belong to a battle room.')
refuse({ door: 1, room: 'single', trainers: [{ mons: [{ species: sp('gengar') }] }] }, 'a Single trainer with one Pokémon', 'A Single or Hard battle is one trainer with three Pokémon.')
refuse({ door: 1, room: 'npc', healed: 1 }, 'a heal count in a person\'s room', 'A heal count belongs to the partial heal or Lucy’s room.')
refuse({ door: 1, room: 'npc' }, 'lost in a person\'s room', 'Only a battle, the wild room or Lucy can end the run.', 'L')
refuse({ room: 'npc' }, 'no door', 'Pick the door you took.')
check('a room the game does not have, a fourth door: refused by the model and dropped when read', M.pikeProblem({ door: 1, room: 'kitchen', party: K.FRESH_PARTY }) === 'That is not a Battle Pike room.' && M.pikeProblem({ door: 4, room: 'npc', party: K.FRESH_PARTY }) === 'A hallway has three doors: 1, 2 or 3.' && M.pikeHallway({ door: 4, room: 'npc', party: K.FRESH_PARTY }) === null)
check('Lucy is derived: her room before she is due, another room when she is', M.pikeProblem({ door: 1, room: 'brain', party: K.FRESH_PARTY }, { n: 26, lucy: false }) === 'Lucy is not due at this hallway.' && M.pikeProblem({ door: 1, room: 'npc', party: K.FRESH_PARTY }, { n: 28, lucy: true }) === 'Lucy waits behind every door of this hallway.')

// Edit a logged hallway: saved whole when it could have happened, refused (unchanged) when not.
const h4 = vK.battles.find((b) => b.n === 4)
const e1 = K.editLoggedHallway(KR, fd, h4.id, { door: 3, room: 'npc', party: h4.pike.party }, { note: 'misread' })
const e1b = e1.doc.battles.find((b) => b.id === h4.id)
check('edit hallway 2 (room 4): a person behind door 3, with a note; its number and result stay', e1.problem === null && e1b.pike.room === 'npc' && e1b.pike.door === 3 && e1b.note === 'misread' && e1b.n === 4 && e1b.result === 'W')
const e2 = K.editLoggedHallway(KR, fd, h4.id, { door: 2, room: 'heal-full', party: K.FRESH_PARTY })
check('an edit that could not have happened is refused, the document unchanged', e2.problem === 'With healing rooms off no door holds a healing room.' && e2.doc === KR)
const h28 = vK.battles.find((b) => b.n === 28)
check('Lucy\'s hallway stays hers: editing it to another room is refused', K.editLoggedHallway(KR, fd, h28.id, { door: 1, room: 'single', party: h28.pike.party }).problem === 'Lucy waits behind every door of this hallway.')

// The document: a bad hallway is dropped on read (the battle kept); a newer client's fields survive.
const kN = M.normaliseTracker({
  ...KR,
  battles: KR.battles.map((b) => (b.n === 2 ? { ...b, pike: { ...b.pike, later: 1, trainers: [{ ...b.pike.trainers[0], later: 2 }] } } : b.n === 4 ? { ...b, pike: { ...b.pike, door: 4 } } : b)),
  runs: KR.runs.map((r) => ({ ...r, openHallway: { n: 30, draft: { door: 2, room: 'kitchen', hint: 'people', later: 3 }, later: 4 } })),
})
check('normalise: a hallway with a fourth door is dropped, its battle kept; unknown fields of a hallway, a trainer, the open hallway survive; a bad draft field is dropped alone', kN.battles.find((b) => b.n === 4).pike == null && kN.battles.some((b) => b.n === 4) && kN.battles.find((b) => b.n === 2).pike.later === 1 && kN.battles.find((b) => b.n === 2).pike.trainers[0].later === 2 && kN.runs[0].openHallway.later === 4 && json(kN.runs[0].openHallway.draft) === '{"later":3,"hint":"people","door":2}', json(kN.runs[0].openHallway))
check('a logged Pike run reads back byte for byte (normalise keeps every hallway, in the order it was stored)', json(M.normaliseTracker(KR)) === json(KR))

// The odds tool's prefill: its own inputs.
check('the odds tool opens on the hallway: 2 able, 1 with a status, healing on, room 18 -> streak 16, Silver held', json(K.oddsPrefill({ aliveCount: 2, statusCount: 1, healingDisabled: false }, 18, 1)) === json({ healingDisabled: false, slots: ['healthy', 'status', 'fainted'], streak: 16, symbols: 1 }))

// Insights against hand-computed values (docs/status/frontier-pike-tracker: the arithmetic in results.md).
const P3 = { aliveCount: 3, statusCount: 0, healingDisabled: true }
const H = [
  { hint: 'people', hintDoor: 1, door: 1, room: 'single', party: P3 }, // hinted: people with healing off -> single only
  { hint: 'pokemon', hintDoor: 2, door: 1, room: 'npc', party: P3 }, // other door: single, npc, status, double 1/4 each
  { door: 3, room: 'heal-part', party: { aliveCount: 2, statusCount: 1, healingDisabled: false } }, // no hint, all 8 rooms 1/8
  { hint: 'nostalgia', hintDoor: 2, door: 2, room: 'heal-part', party: { aliveCount: 3, statusCount: 1, healingDisabled: false } }, // status 1/2, heal-part 1/2
  { hint: 'pokemon', hintDoor: 3, door: 3, room: 'wild', party: P3 }, // Hard is never hinted with healing off: wild 1
  { door: 2, room: 'brain', healed: 1, party: P3 }, // Lucy: left out
]
const insDoc = M.normaliseTracker({
  runs: [{ id: 'ins', facility: 'pike', format: 'singles', levelMode: 'lv50', startedAt: kat, outcome: 'ongoing' }],
  battles: H.map((h, i) => ({ id: `ins-${i}`, runId: 'ins', n: 2 * (i + 1), opponents: [null, null, null], result: 'W', pike: h })),
})
check('the six hand-built hallways all read as valid', insDoc.battles.every((b) => b.pike))
const KI = K.pikeInsights(M.deriveTracker(insDoc, fd))
const ex = Object.fromEntries(KI.rooms.map((r) => [r.room, r.expected]))
const ob = Object.fromEntries(KI.rooms.map((r) => [r.room, r.observed]))
check('insights count 5 hallways (Lucy left out); observed single 1, npc 1, heal-part 2, wild 1', KI.hallways === 5 && json(ob) === json({ single: 1, 'heal-full': 0, npc: 1, status: 0, 'heal-part': 2, wild: 1, hard: 0, double: 0 }), json(ob))
check('expected Single = 1 + 1/4 + 1/8 = 1.375 (27.5%)', near(ex.single, 1.375), ex.single)
check('expected Status = 1/4 + 1/8 + 1/2 = 0.875 (17.5%)', near(ex.status, 0.875), ex.status)
check('expected Wild = 1/8 + 1 = 1.125 (22.5%); Heal one or two = 1/8 + 1/2 = 0.625', near(ex.wild, 1.125) && near(ex['heal-part'], 0.625), json(ex))
check('expected Double = 1/4 + 1/8 = 0.375; Hard and Full heal 1/8 each; the eight sum to the 5 hallways', near(ex.double, 0.375) && near(ex.hard, 0.125) && near(ex['heal-full'], 0.125) && near(Object.values(ex).reduce((a, b) => a + b, 0), 5))
check('the hinted door, taken 3 times: a heal room 1 (expected 0 + 1/2 + 0 = 0.5), the wild room 1 (expected 1)', json([KI.hinted.taken, KI.hinted.heal, KI.hinted.wild]) === '[3,1,1]' && near(KI.hinted.expectedHeal, 0.5) && near(KI.hinted.expectedWild, 1), json(KI.hinted))
const fresh = K.expectedRoomOdds({ door: 1 }, P3)
check('no hint, first hallway: the door is the hinted one a third of the time; Single = 1/2 / 3 + 2/3 x 7/60 = 11/45, Status = 8/45, Hard = 7/60', near(fresh.single, 11 / 45) && near(fresh.status, 8 / 45) && near(fresh.hard, 7 / 60) && near(fresh['heal-full'], 0), json(fresh))

hr('A13. RUN IMPORT (feature/import-run): a text or JSON script becomes a run; nothing derived is typed; refusals write nothing')
{
  const R = api.runImport
  const species = Array.from({ length: 493 }, (_, i) => api.getSpecies(i + 1)).filter(Boolean)
  const res = R.makeResolver(species)
  const at = '2026-12-12'
  const E = M.EMPTY_TRACKER
  const seven = [1, 2, 3, 4, 5, 6, 7].map((n) => `${n} W Pikachu, Raichu, Vulpix`).join('\n')
  const text = `# a Tower run\nrun: tower singles lv50 2026-12-10\nnumber: 1\n${seven}\n8 L Pikachu - Vulpix | note: lost to a crit\n`

  const p = R.parseRunScript(text, res)
  check('a text script parses: one run, 8 battles, "-" is an unknown, the last is the loss', p.ok && p.entries.length === 1 && p.entries[0].battles.length === 8 && p.entries[0].battles[7].opponents[1] === null && p.entries[0].battles[7].note === 'lost to a crit', p.ok ? '' : json(p.errors))
  const a = R.applyRunScript(E, p.entries, fd, at)
  const run = a.doc.runs[0]
  const award = fd.bpAward({ facility: 'tower', format: 'singles', completedSets: 1, brain: false })
  check('applied: one run, 8 battles, outcome lost (from the last battle), ended on its start day, not flagged imported', a.doc.runs.length === 1 && a.doc.battles.length === 8 && run.outcome === 'lost' && run.endedAt === '2026-12-10' && !run.imported, json(a.lines))
  check('the BP ledger is the app\'s own: one line for the completed set, the points the loader awards, tied to the run', a.doc.bp.ledger.length === 1 && a.doc.bp.ledger[0].delta === award.points && a.doc.bp.ledger[0].runId === run.id && a.doc.bp.ledger[0].set === 1, json(a.doc.bp.ledger))
  check('the result survives the model\'s own reader unchanged (normalise is the identity)', json(M.normaliseTracker(a.doc)) === json(a.doc))

  const again = R.applyRunScript(a.doc, p.entries, fd, at)
  check('the same file again is skipped, by its run number, and the document is untouched', again.lines[0].status === 'skipped' && json(again.doc) === json(a.doc), json(again.lines))
  const noNumber = R.parseRunScript(text.replace('number: 1\n', ''), res)
  const again2 = R.applyRunScript(a.doc, noNumber.entries, fd, at)
  check('without a run number it is still caught: same facility, format, level and battles', again2.lines[0].status === 'skipped' && json(again2.doc) === json(a.doc), json(again2.lines))
  const other = R.parseRunScript(text.replace('number: 1', 'number: 2').replace('8 L', '8 W'), res)
  const again3 = R.applyRunScript(a.doc, other.entries, fd, at)
  check('a different run is added beside it (another number, other battles): 2 runs', again3.lines[0].status === 'added' && again3.doc.runs.length === 2 && again3.doc.runs[1].outcome === 'ongoing')

  const js = JSON.stringify({ runs: [{ facility: 'tower', format: 'singles', levelMode: 'lv50', startedAt: '2026-12-10', battles: [1, 2, 3].map((n) => ({ n, result: 'W', opponents: ['Pikachu', 26, null] })) }] })
  const pj = R.parseRunScript(js, res)
  check('JSON reads names, ids and null the same way: opponents [25, 26, null]', pj.ok && json(pj.entries[0].battles[0].opponents) === '[25,26,null]', pj.ok ? '' : json(pj.errors))

  const bad = (label, src, needle) => {
    const r = R.parseRunScript(src, res)
    check(label, !r.ok && r.errors.some((e) => e.includes(needle)), r.ok ? 'parsed' : json(r.errors))
  }
  bad('two opponents are refused, naming the line', 'run: tower singles lv50 2026-12-10\n1 W Pikachu Raichu', 'line 2')
  bad('an unknown species is refused by name', 'run: tower singles lv50 2026-12-10\n1 W Pikachu, Raichu, Notamon', 'Notamon')
  bad('a loss that is not the last battle is refused', 'run: tower singles lv50 2026-12-10\n1 L - - -\n2 W - - -', 'last battle')
  bad('an unknown facility is refused', 'run: casino singles lv50 2026-12-10', 'facility')
  bad('text outside a block is refused', '1 W - - -', 'outside any block')
  bad('bad JSON is refused', '{ nope', 'JSON')
  bad('a bad speed time is refused', 'speed: hill Normal\n15 12:99.00', 'time')

  const dome = R.parseRunScript('run: dome singles lv50 2026-12-10\ndome: Metagross, Salamence, Gengar\n4 W Pikachu, Raichu, Vulpix | pair Metagross + Gengar | dropped 2', res)
  const da = R.applyRunScript(E, dome.entries, fd, at)
  check('the Dome: the three, the pair and the opponent\'s dropped slot are kept', da.doc.runs[0].dome.team.join() === '376,373,94' && da.doc.battles[0].dome.pair.join() === '376,94' && da.doc.battles[0].dome.dropped === 2, json(da.lines))

  const fac = R.parseRunScript('run: factory singles lv50 2026-12-10\ndraft 1: Pikachu, Raichu#2, Vulpix\nswap 5: Pikachu > Gengar\n1 W - - -', res)
  const fa = R.applyRunScript(E, fac.entries, fd, at)
  check('the Factory: a draft at battle 1 (with a set index) and a swap at battle 5', fa.doc.runs[0].drafts[0].rentals[1].setIndex === 2 && fa.doc.runs[0].swaps[0].in.species === 94, json(fa.lines))

  const sp1 = R.parseRunScript('speed: hill Normal 2026-12-10\n15 12:03.45\n20 20:00.00 2026-12-11', res)
  const sa = R.applyRunScript(E, sp1.entries, fd, at)
  const sb = R.applyRunScript(sa.doc, sp1.entries, fd, at)
  check('Trainer Hill: 2 attempts added (time in centiseconds); the same file again adds none', sa.doc.games.emerald.hill.Normal.attempts.length === 2 && sa.doc.games.emerald.hill.Normal.attempts[0].timeCs === 72345 && sb.lines[0].status === 'skipped' && sb.doc.games.emerald.hill.Normal.attempts.length === 2, json(sa.lines))

  const g4 = R.parseRunScript('gen4: platinum tower streak 12 best 30 silver', res)
  const ga = R.applyRunScript(E, g4.entries, fd, at)
  const gb = R.applyRunScript(ga.doc, g4.entries, fd, at)
  check('Platinum: streak 12, best 30, silver print; again is "already up to date"', json(ga.doc.games.platinum.facilities.tower) === '{"streak":12,"best":30,"silver":true}' && gb.lines[0].status === 'skipped', json(ga.doc.games.platinum))

  const badPike = R.parseRunScript(JSON.stringify({ runs: [{ facility: 'pike', format: 'singles', levelMode: 'lv50', startedAt: '2026-12-10', battles: [{ n: 2, result: 'W', opponents: [null, null, null], pike: { door: 9, room: 'single' } }] }] }), res)
  const pk = R.applyRunScript(E, badPike.entries, fd, at)
  check('a Pike hallway the game rules refuse is an error line, and the run is not added', pk.lines[0].status === 'error' && pk.doc.runs.length === 0, json(pk.lines))

  // ---- the emulator's run log (schema pokeapp-bf-runlog)
  const opp = [[246,303,104],[175,339,116],[102,158,7],[280,360,33],[371,58,111],[360,349,278],[237,288,219],[132,296,322]]
  const row = (i, extra = {}) => ({ facility: 'palace', format: 'singles', levelMode: 'lv50', n: i + 1, result: 'W', kind: 'trainer', opponents: opp[i], streakBefore: i, emuFrame: 1000 + i, mons: [{ species: opp[i][0], name: 'x' }], ...extra })
  const log = (rows, over = {}) => JSON.stringify({ schema: 'pokeapp-bf-runlog', version: 1, game: 'emerald', battles: rows, ...over })
  const full = log([0, 1, 2, 3, 4, 5, 6].map((i) => row(i)).concat([row(7, { n: 8, result: '?' })]))
  const pl = R.parseRunScript(full, res)
  check('run log: 8 rows, the last still "?": one run of 7 battles, ongoing, opponents as ids', pl.ok && pl.entries.length === 1 && pl.entries[0].battles.length === 7 && pl.entries[0].outcome === 'ongoing' && json(pl.entries[0].battles[0].opponents) === '[246,303,104]', pl.ok ? '' : json(pl.errors))
  const la = R.applyRunScript(E, pl.entries, fd, at)
  const pAward = fd.bpAward({ facility: 'palace', format: 'singles', completedSets: 1, brain: false })
  check('run log applied: a Palace run, 7 battles, ongoing, one BP line from the loader', la.doc.runs.length === 1 && la.doc.battles.length === 7 && la.doc.runs[0].outcome === 'ongoing' && la.doc.bp.ledger.length === 1 && la.doc.bp.ledger[0].delta === pAward.points, json(la.lines))
  const lb = R.applyRunScript(la.doc, pl.entries, fd, at)
  check('the same run log again: skipped, document untouched', lb.lines[0].status === 'skipped' && json(lb.doc) === json(la.doc), json(lb.lines))
  const part = R.parseRunScript(log([0, 1, 2].map((i) => row(i))), res)
  const pa = R.applyRunScript(E, part.entries, fd, at)
  const pb = R.applyRunScript(pa.doc, pl.entries, fd, at)
  check('a longer log extends the ongoing run (3 -> 7 battles, still one run, its BP line added once)', pa.doc.battles.length === 3 && pb.doc.runs.length === 1 && pb.doc.battles.length === 7 && pb.doc.bp.ledger.length === 1 && pb.lines[0].status === 'added', json(pb.lines))
  const pc = R.applyRunScript(pb.doc, part.entries, fd, at)
  check('and a shorter log after that is skipped', pc.lines[0].status === 'skipped' && json(pc.doc) === json(pb.doc), json(pc.lines))
  const two = R.parseRunScript(log([row(0), row(1, { result: 'L' }), row(0, { n: 1 }), row(1)]), res)
  check('run log with two runs (n restarts at 1): two runs, the first lost', two.ok && two.entries.length === 2 && two.entries[0].battles.at(-1).result === 'L' && two.entries[1].battles.length === 2, two.ok ? '' : json(two.errors))
  const v2 = R.parseRunScript(log([row(0)], { version: 2 }), res)
  const pt = R.parseRunScript(log([row(0)], { game: 'platinum' }), res)
  check('run log: another version or game is refused', !v2.ok && !pt.ok, json([v2.errors, pt.errors]))

  // ---- into ONE run: from the run's page (target) or from a file name carrying the run number
  check('run number in a file name: "run3", "run 12", "run-2" read; "runlog" and none are not', R.runNumberOfFileName('palace-run3.json') === 3 && R.runNumberOfFileName('Run 12.txt') === 12 && R.runNumberOfFileName('E_run-2.json') === 2 && R.runNumberOfFileName('E_BF_runlog.json') === null && R.runNumberOfFileName('x.json') === null)
  const runId = la.doc.runs[0].id
  const rows5 = [0, 1, 2, 3, 4].map((i) => row(i, i === 2 ? { opponents: [1, 2, 3] } : {}))
  const rep = R.parseRunScript(log(rows5), res)
  const ia = R.importIntoRun(la.doc, rep.entries, fd, at, { target: runId, number: null })
  check('from the run\'s page the file REPLACES the run: same run (id, start day), 5 battles, battle 3\'s opponents from the file, still ongoing', ia.lines[0].status === 'added' && ia.doc.runs.length === 1 && ia.doc.runs[0].id === runId && ia.doc.runs[0].startedAt === la.doc.runs[0].startedAt && ia.doc.battles.length === 5 && json(ia.doc.battles.find((b) => b.n === 3).opponents) === '[1,2,3]' && ia.doc.runs[0].outcome === 'ongoing', json(ia.lines))
  check('the result survives the model\'s own reader unchanged', json(M.normaliseTracker(ia.doc)) === json(ia.doc))
  const ib = R.importIntoRun(ia.doc, rep.entries, fd, at, { target: runId, number: null })
  check('the same file again changes nothing in the run (5 battles, same ledger)', ib.doc.battles.length === 5 && json(ib.doc.bp.ledger) === json(ia.doc.bp.ledger) && ib.doc.runs.length === 1)
  const okName = R.importIntoRun(la.doc, rep.entries, fd, at, { target: runId, number: 1 })
  const badName = R.importIntoRun(la.doc, rep.entries, fd, at, { target: runId, number: 2 })
  check('a file name with this run\'s number is accepted; another number is refused and writes nothing', okName.lines[0].status === 'added' && badName.lines[0].status === 'error' && badName.lines[0].detail.includes('run 2') && json(badName.doc) === json(la.doc), json(badName.lines))
  const home = R.importIntoRun(la.doc, rep.entries, fd, at, { number: 1 })
  const home2 = R.importIntoRun(la.doc, rep.entries, fd, at, { number: 2 })
  check('on the home page "run1" in the name replaces run 1 of the file\'s facility; "run2" (none) is refused', home.lines[0].status === 'added' && home.doc.battles.length === 5 && home2.lines[0].status === 'error' && json(home2.doc) === json(la.doc), json([home.lines, home2.lines]))
  const lostLog = R.parseRunScript(log([0, 1, 2].map((i) => row(i)).concat([row(3, { result: 'L' })])), res)
  const ic = R.importIntoRun(la.doc, lostLog.entries, fd, at, { target: runId, number: null })
  check('a file ending in a loss closes the run: lost, ended today', ic.doc.runs[0].outcome === 'lost' && ic.doc.runs[0].endedAt === at && ic.doc.battles.length === 4, json(ic.lines))
  const closed = R.importIntoRun(ic.doc, rep.entries, fd, at, { target: runId, number: null })
  const closedHome = R.importIntoRun(ic.doc, rep.entries, fd, at, { number: 1 })
  check('a closed run is refused, from its page and by file name; nothing written', closed.lines[0].status === 'error' && closed.lines[0].detail.includes('closed') && closedHome.lines[0].status === 'error' && json(closed.doc) === json(ic.doc), json([closed.lines, closedHome.lines]))
  const tw = R.parseRunScript('run: tower singles lv50 2026-12-10\n1 W Pikachu, Raichu, Vulpix', res)
  const otherFac = R.importIntoRun(la.doc, tw.entries, fd, at, { target: runId, number: null })
  check('a file of another facility is refused for this run', otherFac.lines[0].status === 'error' && json(otherFac.doc) === json(la.doc), json(otherFac.lines))
  const several = R.importIntoRun(la.doc, two.entries, fd, at, { target: runId, number: null })
  check('a file with two runs of this run\'s kind is refused', several.lines[0].status === 'error' && several.lines[0].detail.includes('exactly one') && json(several.doc) === json(la.doc), json(several.lines))
  const sp = R.parseRunScript('speed: hill Normal 2026-12-10\n15 12:03.45', res)
  const mixed = R.importIntoRun(la.doc, sp.entries, fd, at, { target: runId, number: null })
  check('a speed or Gen 4 file is refused for a run', mixed.lines[0].status === 'error' && json(mixed.doc) === json(la.doc), json(mixed.lines))
}

// ================================================================== PART B
const TRIGGER = '[data-testid="nav-tab-battle-frontier"]'
const DROPDOWN = '[data-testid="nav-dropdown-battle-frontier"]'
async function openTracker(page) {
  await page.hover(TRIGGER)
  await page.waitForSelector(DROPDOWN, { state: 'visible', timeout: 15000 })
  await page.click(`${DROPDOWN} [data-testid="nav-frontier-tracker"]`)
  await page.mouse.move(1300, 900)
  await page.waitForSelector(DROPDOWN, { state: 'hidden', timeout: 5000 }).catch(() => {})
}
const ROOT_SEL = '[data-testid="frontier-tracker"]'
const ready = (page) => page.waitForSelector(`${ROOT_SEL}[data-status="ready"]`, { timeout: 60000 })
const mockTexts = (page, n, sel) => page.evaluate(([n, sel]) => [...document.querySelectorAll('section.state')[n - 1].querySelectorAll(sel)].map((e) => e.textContent), [n, sel])
const appTexts = (page, sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent), sel)
const appText = async (page, sel) => (await appTexts(page, sel))[0] ?? ''
/** The page head without the importer's button, which the mockup (drawn before it) does not have. */
const headText = async (page) => (await appText(page, '[data-layout="page-head"]')).replace('Import run', '')
/** The run head without the "Show artwork" box, which the mockup (drawn before it) does not have. */
const runHeadText = async (page) => (await appText(page, '[data-layout="run-head"]')).replace('Show artwork', '')
/** A table row's cells, ' | '-joined (textContent runs cells together). */
const cells = (page, sel) => page.$eval(sel, (tr) => [...tr.children].map((td) => td.textContent.replace(/\s+/g, ' ').trim()).join(' | ').trim())
const mockText = async (page, n, sel) => (await mockTexts(page, n, sel))[0] ?? ''
/** Region names the mockup state declares (its frame only), minus the mockup's own scaffolding. */
const SCAFFOLD = new Set(['mockup', 'state', 'app-bar', 'nav-tabs', 'nav-dropdown', 'log-add-state'])
const mockRegions = (page, n) => page.evaluate((n) => [...new Set([...document.querySelectorAll('section.state')[n - 1].querySelectorAll('.frame [data-layout]')].map((e) => e.dataset.layout))], n).then((l) => l.filter((x) => !SCAFFOLD.has(x)))
const appRegions = (page) => page.evaluate(() => [...new Set([...document.querySelectorAll('[data-testid="frontier-tracker"] [data-layout]')].map((e) => e.dataset.layout))])
async function regionsMatch(label, page, mock, n) {
  const want = await mockRegions(mock, n)
  const have = new Set(await appRegions(page))
  const missing = want.filter((r) => !have.has(r))
  check(`${label}: every region the mockup names is in the app (?layout=1)`, want.length > 0 && missing.length === 0, missing.length ? `missing ${missing.join(', ')}` : want.join(', '))
}

/** Accent uses on screen (the reference suite's probe): text, borders, outlines, fills, SVG, pseudo-elements. */
const accentUses = (page) =>
  page.evaluate(() => {
    const probe = (v) => {
      const el = document.createElement('span')
      el.style.color = `var(${v})`
      document.body.appendChild(el)
      const c = getComputedStyle(el).color
      el.remove()
      return c
    }
    const accents = new Set([probe('--accent'), probe('--color-accent-default')])
    const visible = (el) => {
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && r.bottom > 0 && r.top < innerHeight
    }
    const hits = []
    const drawn = (s) =>
      ['Top', 'Right', 'Bottom', 'Left'].some((k) => parseFloat(s[`border${k}Width`]) > 0 && s[`border${k}Style`] !== 'none' && accents.has(s[`border${k}Color`])) ||
      (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 && accents.has(s.outlineColor)) ||
      accents.has(s.backgroundColor) ||
      (s.textDecorationLine !== 'none' && accents.has(s.textDecorationColor))
    for (const el of document.querySelectorAll('body *')) {
      if (!visible(el)) continue
      const s = getComputedStyle(el)
      const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      const svg = el instanceof SVGElement && (accents.has(s.stroke) || accents.has(s.fill))
      const pseudo = ['::before', '::after'].some((p) => {
        const ps = getComputedStyle(el, p)
        return ps.content !== 'none' && ps.content !== 'normal' && (drawn(ps) || accents.has(ps.color))
      })
      if ((ownText && accents.has(s.color)) || drawn(s) || svg || pseudo) hits.push(el)
    }
    const outer = hits.filter((el) => !hits.some((o) => o !== el && o.contains(el)))
    return outer.map((el) => `${el.tagName.toLowerCase()}${el.dataset.testid ? `[${el.dataset.testid}]` : ''}:${el.textContent.trim().slice(0, 24)}`)
  })

/** No badge: nothing inside the tracker has a fill AND a radius (a pill or chip), nor a shadow. */
const badgesAndShadows = (page) =>
  page.evaluate(() => {
    const out = { badges: [], shadows: 0 }
    const pageBg = getComputedStyle(document.body).backgroundColor
    // The page's own content: the shared ScrollArea's drawn thumb is not the tracker's.
    for (const el of document.querySelectorAll('[data-testid="frontier-tracker"] .bf-page *')) {
      const s = getComputedStyle(el)
      if (s.boxShadow !== 'none') out.shadows++
      const filled = s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent' && s.backgroundColor !== pageBg
      if (filled && parseFloat(s.borderTopLeftRadius) > 0 && !el.matches('.bf-picker-list')) out.badges.push(`${el.tagName}.${el.className}`.slice(0, 40))
    }
    return out
  })

globalThis.fetch = realFetch // the loader is in memory now; the dev server is polled over HTTP
const dev = await startDevServer({ port: PORT })
let browser
const consoleErrors = []
try {
  browser = await chromium.launch(CHROME)
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
  context.setDefaultNavigationTimeout(240000)
  context.setDefaultTimeout(60000)
  const page = await context.newPage()
  const mock = await context.newPage()
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()))
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  await mock.goto(`${dev.url}mockups/frontier-tracker.html`, { waitUntil: 'load' })
  await page.goto(dev.url, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector(TRIGGER, { timeout: 180000 })
  await page.bringToFront()
  const full = async (name) => {
    const h = await page.$eval('.bf-page', (el) => el.scrollHeight)
    await page.setViewportSize({ width: 1440, height: Math.min(h + 220, 8000) })
    await page.waitForTimeout(500)
    await page.screenshot({ path: shot(name) })
    await page.setViewportSize({ width: 1440, height: 1000 })
  }

  // ---------------------------------------------------------------- nav + other generation
  hr('B1. THE TAB: Challenge Tracker is a real screen now; other generations get the notice')
  await selectGeneration(page, 2)
  await openTracker(page)
  await page.waitForSelector(ROOT_SEL)
  check('the dropdown entry opens the tracker, not a stub', (await page.$('[data-testid="stub-frontier-tracker"]')) == null && (await page.$(ROOT_SEL)) != null)
  check('Gen 2: the page is the one notice', (await page.$eval(ROOT_SEL, (r) => r.dataset.status)) === 'other-generation')
  same('state 7 (other generation): page head', await appText(page, '[data-layout="page-head"]'), await mockText(mock, 7, '[data-layout="page-head"]'))
  // The notice names the generation since the tab grew a game row (feature/frontier-facility-reference).
  same('state 7: the notice', await appText(page, '[data-layout="frontier-notice"]'), 'No Battle Frontier in Gen 2. This tab covers Emerald, FireRed and LeafGreen, Platinum, and HeartGold and SoulSilver.')
  await page.screenshot({ path: shot('other-generation') })

  // ---------------------------------------------------------------- empty
  hr('B2. EMPTY: no runs yet')
  await selectGeneration(page, 3)
  await ready(page)
  same('state 6 (empty): page head with New run', await headText(page), await mockText(mock, 6, '[data-layout="page-head"]'))
  same('state 6: the empty notice', await appText(page, '[data-layout="tracker-empty"]'), await mockText(mock, 6, '[data-layout="tracker-empty"]'))
  await regionsMatch('state 6', page, mock, 6)
  await page.screenshot({ path: shot('empty') })

  // ---------------------------------------------------------------- import through the app
  hr('B3. IMPORT: the account menu\'s Saved documents -> Import loads the JSON')
  await page.click('[data-testid="account-toggle"]')
  await page.waitForSelector('[data-testid="saved-documents"]', { state: 'visible' })
  check('the account menu has Saved documents: Export and Import…', json(await appTexts(page, '[data-testid="saved-documents"] :is(.app-controls-label, button)')) === '["Saved documents","Export","Import…"]')
  await page.setInputFiles('[data-testid="documents-file"]', join(ROOT, FIXTURE))
  const report = await page.waitForSelector('[data-testid="documents-report"]').then((e) => e.textContent())
  check('into an empty tracker it imports without asking: replaced', report === 'frontier-tracker: replaced' && (await page.$('[data-testid="documents-confirm"]')) == null, report)
  await page.screenshot({ path: shot('account-import') })
  await page.click('[data-testid="account-toggle"]')
  await page.waitForSelector('[data-testid="tracker-runs"]')
  await page.waitForTimeout(400)

  // ---------------------------------------------------------------- home
  hr('B4. HOME AFTER THE IMPORT (state 1)')
  same('page head', await headText(page), await mockText(mock, 1, '[data-layout="page-head"]'))
  sameList('runs, newest first: every row', await appTexts(page, '[data-layout="tracker-runs"] tr'), await mockTexts(mock, 1, '[data-layout="tracker-runs"] tr'))
  sameList('run history', await appTexts(page, '[data-layout="insight-history"] tr'), await mockTexts(mock, 1, '[data-layout="insight-history"] tr'))
  sameList('most-seen opponents', await appTexts(page, '[data-layout="insight-species"] tr'), await mockTexts(mock, 1, '[data-layout="insight-species"] tr'))
  sameList('Dome: win rate per pair', await appTexts(page, '[data-layout="insight-dome-pairs"] tr'), await mockTexts(mock, 1, '[data-layout="insight-dome-pairs"] tr'))
  same('BP balance', await appText(page, '[data-testid="bp-balance"]'), (await mockTexts(mock, 1, '[data-layout="tracker-bp"] > p'))[1])
  sameList('BP ledger: the 12 newest lines', await appTexts(page, '[data-testid="bp-ledger"] tr'), await mockTexts(mock, 1, '[data-layout="tracker-bp"] tr'))
  same('BP caption', (await appTexts(page, '[data-layout="tracker-bp"] > p.bf-cap'))[0], (await mockTexts(mock, 1, '[data-layout="tracker-bp"] > p.cap'))[0])
  same('opening balance field', await page.$eval('[data-testid="bp-opening"]', (e) => e.value), '0')
  await regionsMatch('state 1', page, mock, 1)
  await full('home-light')

  // ---------------------------------------------------------------- Dome run
  hr('B5. DOME RUN 1 (state 2)')
  await page.click('[data-testid="tracker-run-imp-dome-1"]')
  await page.waitForSelector('[data-testid="run-log"]')
  check('the run detail is a screen inside the module: no back-stack step', (await page.$eval(ROOT_SEL, (r) => r.dataset.screen)) === 'run')
  same('run head', await runHeadText(page), await mockText(mock, 2, '[data-layout="run-head"]'))
  same('your three', await appText(page, '[data-layout="run-team"]'), await mockText(mock, 2, '[data-layout="run-team"]'))
  const fitsDome = await page.$eval('[data-testid="run-log"] .bf-tw', (e) => ({ scroll: e.scrollWidth, client: e.clientWidth }))
  check('at 1440 the Dome log fits its column: no sideways scroll, nothing cut', fitsDome.scroll <= fitsDome.client, json(fitsDome))
  sameList('the 40 log rows (Dropped, pair, Brain and its known team)', oldestFirst(await appTexts(page, '[data-testid="run-log"] tr:not(.bf-lookup-row)')), await mockTexts(mock, 2, '[data-layout="run-log"] tr'))
  same('stats: streaks, Tactics Symbol, next Brain', await appText(page, '[data-layout="tracker-stats"]'), await mockText(mock, 2, '[data-layout="tracker-stats"]'))
  sameList('BP: the 4 newest lines', await appTexts(page, '[data-testid="bp-ledger"] tr'), await mockTexts(mock, 2, '[data-layout="tracker-bp"] tr'))
  const flagged = await page.$$eval('[data-testid="run-log"] tr[data-brain]', (r) => r.map((x) => x.dataset.battleN))
  check('Brain rows flagged (by the loader) at Dome 20 and 40 only', json(flagged) === '["40","20"]', json(flagged))
  const sprites = await page.$$eval('[data-testid="run-log"] tr[data-battle-n="1"] img.bf-sprite', (els) => els.length)
  check('log rows carry the opponents\' sprites (3 on battle 1)', sprites === 3, sprites)
  check('symbols: Silver and Gold pressed, a checkbox icon, semibold label, no accent', (await page.$$eval('[data-testid^="symbol-dome-"]', (els) => els.map((e) => `${e.getAttribute('aria-pressed')}:${e.querySelector('svg') != null}:${getComputedStyle(e).fontWeight}`))).join() === 'true:true:600,true:true:600')
  await regionsMatch('state 2', page, mock, 2)
  // The lookup, prefilled for the battle.
  await page.click('[data-testid="battle-20-lookup"]')
  await page.waitForSelector('[data-testid="battle-20-lookup-row"] [data-testid="streak-lookup"]')
  const lk = await page.$eval('[data-testid="battle-20-lookup-row"]', (r) => ({
    facility: r.querySelector('[data-testid="lookup-facility"]').value,
    level: r.querySelector('[data-testid="lookup-level"]').value,
    battle: r.querySelector('[data-testid="lookup-battle"]').value,
    symbols: r.querySelector('[data-testid="lookup-symbols"]').value,
    result: r.querySelector('[data-testid="streak-lookup-result"]').textContent,
  }))
  check('battle 20 opens the Streak lookup prefilled: Dome, Lv50, battle 20 as logged, no symbols yet', lk.facility === 'dome' && lk.level === 'lv50' && lk.battle === '20' && lk.symbols === '0', json({ ...lk, result: undefined }))
  check('... and it answers with Tucker (Silver) due in tournament 5\'s final', /20 · Tournament 5 · Final/.test(lk.result) && /Tucker \(Silver\) takes one entrant’s place/.test(lk.result), norm(lk.result).slice(-120))
  await page.click('[data-testid="battle-40-lookup"]')
  const lk40 = await page.$eval('[data-testid="battle-40-lookup-row"] [data-testid="lookup-symbols"]', (e) => e.value)
  check('battle 40 opens with Silver held (won at 20), so Gold is due', lk40 === '1' && /Tucker \(Gold\)/.test(await appText(page, '[data-testid="battle-40-lookup-row"] [data-testid="streak-lookup-result"]')))
  await page.click('[data-testid="battle-40-lookup"]')
  await page.click('[data-testid="battle-20-lookup"]')
  await full('dome-light')

  // ---------------------------------------------------------------- Factory run 4
  hr('B6. FACTORY RUN 4 (state 3)')
  await page.click('[data-testid="tracker-all-runs"]')
  await page.click('[data-testid="tracker-run-imp-factory-4"]')
  await page.waitForSelector('[data-testid="run-log"]')
  same('run head', await runHeadText(page), await mockText(mock, 3, '[data-layout="run-head"]'))
  sameList('the log: a draft line at each set, a swap line, 40 battles, Noland at 21', oldestFirst(await appTexts(page, '[data-testid="run-log"] tr')), await mockTexts(mock, 3, '[data-layout="run-log"] tr'))
  same('stats: Knowledge Symbol, next Brain', await appText(page, '[data-layout="tracker-stats"]'), await mockText(mock, 3, '[data-layout="tracker-stats"]'))
  const fFlag = await page.$$eval('[data-testid="run-log"] tr[data-brain]', (r) => r.map((x) => x.dataset.battleN))
  check('the Brain row is flagged at battle 21 only', json(fFlag) === '["21"]', json(fFlag))
  const fitsF = await page.$eval('[data-testid="run-log"] .bf-tw', (e) => ({ scroll: e.scrollWidth, client: e.clientWidth }))
  check('at 1440 the Factory log fits its column', fitsF.scroll <= fitsF.client, json(fitsF))
  check('rentals carry sprites (the set 1 draft line: 3)', (await page.$$eval('[data-draft-at="1"] img.bf-sprite', (e) => e.length)) === 3)
  check('no undo-able loss hides: the ended run has no logging row', (await page.$('[data-testid="log-add"]')) == null)
  await regionsMatch('state 3', page, mock, 3)
  await full('factory4-light')

  // ---------------------------------------------------------------- Unknown, as imported
  await page.click('[data-testid="tracker-all-runs"]')
  await page.click('[data-testid="tracker-run-imp-factory-2"]')
  await page.waitForSelector('[data-testid="run-log"]')
  const unk = await appText(page, '[data-testid="run-log"] tr[data-battle-n="3"]')
  const mockUnk = norm(await mockText(mock, 4, '[data-layout="run-log"] tbody tr')).replace(' (run 2)', '')
  same('an imported Unknown (Factory run 2 battle 3) reads as the mockup\'s example', unk, mockUnk)

  // ---------------------------------------------------------------- logging
  hr('B7. LOGGING A BATTLE (state 4): the picker, Not seen, persistence')
  await page.click('[data-testid="tracker-all-runs"]')
  await page.click('[data-testid="tracker-run-imp-factory-5"]')
  await page.waitForSelector('[data-testid="log-add"]')
  same('the next battle: 8, Set 2 · battle 1', norm(await appText(page, '[data-testid="log-add-n"]')) + ' ' + norm(await page.$eval('[data-testid="log-add-n"] + span', (e) => e.textContent)), '8 Set 2 · battle 1')
  await page.click('[data-testid="log-opponent-0"]')
  await page.keyboard.type('ma')
  await page.waitForSelector('[data-testid="log-opponent-0-list"]')
  // A Factory Single: the first opponent always comes out, so its list has no Unknown (2026-12-16; the mockup predates it).
  sameList('typing "ma": the Gen 3 matches in Pokédex order, no Unknown entry', await appTexts(page, '[data-testid="log-opponent-0-list"] li'), (await mockTexts(mock, 4, '[data-layout="species-picker"] li')).filter((x) => !/^Unknown/.test(x)))
  check('the first option is the active one (semibold)', (await page.$eval('[data-testid="log-opponent-0-list"] li', (e) => `${e.getAttribute('aria-selected')}:${getComputedStyle(e).fontWeight}`)) === 'true:600')
  await regionsMatch('state 4', page, mock, 4)
  await page.screenshot({ path: shot('logging-picker-light') })
  const caps = await appTexts(page, '[data-testid="log-add"] .bf-cap')
  const wantCaps = await mockTexts(mock, 4, '[data-layout="log-add"] .cap')
  check('the mockup\'s fields are all there (Opponent 1-3, Note), plus the set\'s rentals', wantCaps.every((c) => caps.map(norm).includes(norm(c))) && caps.some((c) => /Set 2 rental 1/.test(c)), caps.join(' | '))
  await page.keyboard.press('Enter')
  const firstMa = await page.$eval('[data-testid="log-opponent-0"]', (e) => e.value)
  check('Enter takes the active option: the first match', firstMa === api.getSpecies(sp('mankey')).display_name, firstMa)
  const pickSpecies = async (testId, text, id) => {
    await page.click(`[data-testid="${testId}"]`)
    await page.keyboard.type(text)
    await page.click(`[data-testid="${testId}-list"] li[data-species-id="${id}"]`)
  }
  await pickSpecies('log-opponent-1', 'mach', sp('machamp'))
  await pickSpecies('log-opponent-2', 'mag', sp('magneton'))
  check('with the three opponents chosen, Won stays disabled until the set\'s rentals are drafted', await page.$eval('[data-testid="log-won"]', (e) => e.disabled))
  await pickSpecies('log-rental-0', 'esp', sp('espeon'))
  const setOpts = await page.$$eval('[data-testid="log-rental-0-set"] option', (o) => o.map((x) => x.value))
  check('a rental\'s set is optional: "Any of its sets", then Espeon\'s Lv50 Frontier sets', setOpts[0] === '' && setOpts.length > 1, setOpts.slice(0, 4).join(','))
  await page.selectOption('[data-testid="log-rental-0-set"]', setOpts[1])
  await pickSpecies('log-rental-1', 'hera', sp('heracross'))
  await pickSpecies('log-rental-2', 'milo', sp('milotic'))
  await page.fill('[data-testid="log-note"]', 'a test note')
  check('with everything filled, Won is enabled', !(await page.$eval('[data-testid="log-won"]', (e) => e.disabled)))
  await page.click('[data-testid="log-won"]')
  await page.waitForSelector('[data-testid="run-log"] tr[data-battle-n="8"]')
  const row8 = await cells(page, '[data-testid="run-log"] tr[data-battle-n="8"]')
  check('battle 8 logged: Mankey, Machamp, Magneton, the note, Won', row8 === '8 | Set 2 · battle 1 | Mankey · Machamp · Magnetona test note | Won |', row8)
  check('its draft line: Set 2 rentals with the chosen set index', norm(await appText(page, '[data-draft-at="8"]')) === `Set 2 rentals: Espeon#${setOpts[1]}, Heracross, Milotic`, norm(await appText(page, '[data-draft-at="8"]')))
  check('the next row is 9, inside the set: a swap, not a draft', norm(await appText(page, '[data-testid="log-add-n"]')) === '9' && (await page.$('[data-testid="log-swap-out"]')) != null && (await page.$('[data-testid="log-rental-0"]')) == null)
  // A same-species swap: Espeon (its set) out, Espeon on another set in.
  await page.selectOption('[data-testid="log-swap-out"]', '0')
  await pickSpecies('log-swap-in', 'esp', sp('espeon'))
  await page.selectOption('[data-testid="log-swap-in-set"]', setOpts[2])
  // Not seen (2026-12-16): Tower, Palace, Arena and Factory, the 2nd and 3rd of a Single.
  const isOn = (id) => page.$eval(`[data-testid="${id}"]`, (e) => e.getAttribute('aria-pressed'))
  const notSeen = async () => [await isOn('log-opponent-1-not-seen'), await isOn('log-opponent-2-not-seen'), await page.$eval('[data-testid="log-opponent-1"]', (e) => e.disabled), await page.$eval('[data-testid="log-opponent-2"]', (e) => e.disabled)]
  check('a Factory Single: "Not seen" on opponents 2 and 3 only, and no Unknown in any list', (await page.$('[data-testid="log-opponent-0-not-seen"]')) == null && (await page.$('[data-testid="log-opponent-1-not-seen"]')) != null && (await page.$('[data-testid="log-opponent-2-not-seen"]')) != null)
  await pickSpecies('log-opponent-0', 'mank', sp('mankey'))
  await page.click('[data-testid="log-opponent-1-not-seen"]')
  check('ticking the 2nd ticks the 3rd too (sent out in order), both pickers locked', json(await notSeen()) === '["true","true",true,true]', json(await notSeen()))
  const wonTitle = await page.$eval('[data-testid="log-won"]', (e) => ({ d: e.disabled, t: e.title }))
  check('... and Won is refused: a win means all three were seen; Lost is open', wonTitle.d && wonTitle.t === 'A win means all three were seen' && !(await page.$eval('[data-testid="log-lost"]', (e) => e.disabled)), json(wonTitle))
  await page.click('[data-testid="log-opponent-2-not-seen"]')
  check('unticking the 3rd unticks the 2nd', json(await notSeen()) === '["false","false",false,false]', json(await notSeen()))
  await page.click('[data-testid="log-opponent-2-not-seen"]')
  check('ticking the 3rd alone leaves the 2nd to pick', json(await notSeen()) === '["false","true",false,true]', json(await notSeen()))
  await page.click('[data-testid="log-opponent-2-not-seen"]')
  await pickSpecies('log-opponent-1', 'mach', sp('machamp'))
  await pickSpecies('log-opponent-2', 'mag', sp('magneton'))
  await page.click('[data-testid="log-won"]')
  await page.waitForSelector('[data-swap-at="9"]')
  const swapRow = norm(await appText(page, '[data-swap-at="9"]'))
  check('battle 9 with a same-species swap: one swap line, never a draft', swapRow === `Swap before battle 9: Espeon out, Espeon#${setOpts[2]} in` && (await page.$('[data-draft-at="9"]')) == null, swapRow)
  await page.click('[data-testid="run-undo"]')
  check('Undo battle 9 removes the battle and its swap', (await page.$('[data-swap-at="9"]')) == null && (await page.$('[data-testid="run-log"] tr[data-battle-n="9"]')) == null)

  // The Dome: pair + dropped.
  await page.click('[data-testid="tracker-all-runs"]')
  await page.click('[data-testid="tracker-run-imp-dome-1"]')
  await page.waitForSelector('[data-testid="log-add"]')
  await pickSpecies('log-opponent-0', 'slow', sp('slowpoke'))
  await pickSpecies('log-opponent-1', 'mud', sp('mudkip'))
  await page.click('[data-testid="log-opponent-2"]')
  await page.click('[data-testid="log-opponent-2-list"] li[data-species-id="unknown"]')
  await page.click('[data-testid="log-pair-0"]')
  check('one of the pair is not enough', await page.$eval('[data-testid="log-won"]', (e) => e.disabled))
  await page.click('[data-testid="log-pair-2"]')
  await page.click('[data-testid="log-pair-1"]')
  check('a third pick is refused: the pair stays Swampert + Latios', json(await page.$$eval('[data-testid^="log-pair-"]', (e) => e.map((x) => x.getAttribute('aria-pressed')))) === '["true","false","true"]')
  await page.selectOption('[data-testid="log-dropped"]', '2')
  await page.click('[data-testid="log-won"]')
  await page.waitForSelector('[data-testid="run-log"] tr[data-battle-n="41"]')
  const row41 = await cells(page, '[data-testid="run-log"] tr[data-battle-n="41"]')
  check('Dome battle 41: Tournament 11 · Round 1, dropped 2 Mudkip, Swampert + Latios', row41 === '41 | Tournament 11 · Round 1 | Slowpoke · Mudkip · Unknown | 2 Mudkip | Swampert + Latios | Won |', row41)

  // Reload: both persist.
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector(TRIGGER, { timeout: 180000 })
  await selectGeneration(page, 3) // the app does not keep the generation across a reload
  await openTracker(page)
  await ready(page)
  await page.click('[data-testid="tracker-run-imp-dome-1"]')
  await page.waitForSelector('[data-testid="run-log"] tr[data-battle-n="41"]')
  check('after a reload Dome battle 41 is still there', (await cells(page, '[data-testid="run-log"] tr[data-battle-n="41"]')) === row41)
  await page.click('[data-testid="tracker-all-runs"]')
  await page.click('[data-testid="tracker-run-imp-factory-5"]')
  check('after a reload Factory run 5 battle 8 is still there', (await cells(page, '[data-testid="run-log"] tr[data-battle-n="8"]')) === row8)
  // Undo, then the BP editor.
  await page.click('[data-testid="run-undo"]')
  check('Undo battle 8 removes it and its draft', (await page.$('[data-testid="run-log"] tr[data-battle-n="8"]')) == null && (await page.$('[data-draft-at="8"]')) == null)
  await page.click('[data-testid="bp-add-line"]')
  await page.fill('[data-testid="bp-editor-reason"]', 'Leftovers')
  await page.fill('[data-testid="bp-editor-delta"]', '-48')
  await page.click('[data-testid="bp-editor-save"]')
  const bal = norm(await appText(page, '[data-testid="bp-balance"]'))
  check('a spending line: 82 - 48 = 34 BP', bal === '34 BP of 9,999 max', bal)
  await page.click('[data-testid="bp-ledger"] tbody tr button.bf-link')
  await page.click('[data-testid="bp-editor-delete"]')
  check('deleting it: back to 82', norm(await appText(page, '[data-testid="bp-balance"]')) === '82 BP of 9,999 max')

  // ---------------------------------------------------------------- export -> import, through the UI
  hr('B8. EXPORT -> IMPORT through the account menu is lossless')
  const stored = await page.evaluate(() => localStorage.getItem('pokeapp:frontier-tracker:v1'))
  await page.click('[data-testid="account-toggle"]')
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="documents-export"]')])
  const exportPath = join(tmpdir(), `bf-export-${process.pid}.json`)
  await download.saveAs(exportPath)
  const exportedFile = JSON.parse(readFileSync(exportPath, 'utf8'))
  check('the export holds the tracker exactly as stored', json(exportedFile.documents['frontier-tracker'].data) === json(JSON.parse(stored)))
  await page.evaluate(() => localStorage.removeItem('pokeapp:frontier-tracker:v1'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector(TRIGGER, { timeout: 180000 })
  await selectGeneration(page, 3) // the app does not keep the generation across a reload
  await openTracker(page)
  await ready(page)
  check('with the tracker removed, the page is empty again', (await page.$('[data-testid="tracker-empty"]')) != null)
  await page.click('[data-testid="account-toggle"]')
  await page.setInputFiles('[data-testid="documents-file"]', exportPath)
  await page.waitForSelector('[data-testid="documents-report"]')
  await page.click('[data-testid="account-toggle"]')
  rmSync(exportPath, { force: true })
  check('importing the export restores the identical document', (await page.evaluate(() => localStorage.getItem('pokeapp:frontier-tracker:v1'))) === stored)
  // Over data: it asks first, Cancel writes nothing, Replace gives back exactly the file (no merge, no copies).
  const exportAgain = join(tmpdir(), `bf-export2-${process.pid}.json`)
  writeFileSync(exportAgain, JSON.stringify(exportedFile))
  await page.waitForSelector('[data-testid="bp-add-line"]')
  await page.click('[data-testid="bp-add-line"]')
  await page.fill('[data-testid="bp-editor-reason"]', 'Leftovers')
  await page.fill('[data-testid="bp-editor-delta"]', '-48')
  await page.click('[data-testid="bp-editor-save"]')
  const withLine = await page.evaluate(() => localStorage.getItem('pokeapp:frontier-tracker:v1'))
  await page.click('[data-testid="account-toggle"]')
  await page.setInputFiles('[data-testid="documents-file"]', exportAgain)
  const ask = norm(await page.waitForSelector('[data-testid="documents-confirm"]').then((e) => e.textContent()))
  check('importing over data asks first, naming the document', /This replaces what this device holds for: .*frontier-tracker/.test(ask), ask)
  await page.click('[data-testid="documents-cancel"]')
  check('Cancel writes nothing', (await page.evaluate(() => localStorage.getItem('pokeapp:frontier-tracker:v1'))) === withLine)
  await page.setInputFiles('[data-testid="documents-file"]', exportAgain)
  await page.click('[data-testid="documents-replace"]')
  await page.waitForSelector('[data-testid="documents-report"]')
  check('Replace gives back exactly the file: the new line is gone, nothing doubled', (await page.evaluate(() => localStorage.getItem('pokeapp:frontier-tracker:v1'))) === stored)
  await page.click('[data-testid="account-toggle"]')
  rmSync(exportAgain, { force: true })

  // ---------------------------------------------------------------- new run
  hr('B9. NEW RUN (state 5)')
  await page.waitForSelector('[data-testid="tracker-new-run"]')
  await page.click('[data-testid="tracker-new-run"]')
  await page.waitForSelector('[data-layout="new-run-form"]')
  same('page head (no action)', await appText(page, '[data-layout="page-head"]'), await mockText(mock, 5, '[data-layout="page-head"]'))
  sameList('the form: Facility (Battle Dome chosen), only the Dome\'s formats, the level', await appTexts(page, '[data-layout="new-run-form"] label'), await mockTexts(mock, 5, '[data-layout="new-run-form"] label'))
  check('Battle Dome is chosen, as the mockup', (await page.$eval('[data-testid="new-run-facility"]', (e) => e.value)) === 'dome')
  await regionsMatch('state 5', page, mock, 5)
  await page.screenshot({ path: shot('new-run-light') })
  await page.selectOption('[data-testid="new-run-facility"]', 'arena')
  check('the Arena has Singles only', json(await page.$$eval('[data-testid="new-run-format"] option', (o) => o.map((x) => x.textContent))) === '["Singles"]')
  await page.selectOption('[data-testid="new-run-level"]', 'open')
  await page.click('[data-testid="tracker-start-run"]')
  await page.waitForSelector('[data-testid="run-facts"]')
  check('Start run opens the new run: Battle Arena run 1, Open Level, ongoing, dated today', /^Battle Arena · run 1$/.test(norm(await appText(page, '.bf-run-head .bf-title'))) && norm(await appText(page, '[data-testid="run-facts"]')).startsWith('Singles · Open Level · Ongoing · 0 won'))
  await page.click('[data-testid="tracker-all-runs"]')
  const arenaRow = await cells(page, '[data-testid="tracker-runs"] tr[data-run-id^="run-"]')
  const now = new Date()
  const todayText = `${now.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][now.getMonth()]} ${now.getFullYear()}`
  check('home lists it with today\'s date, not "(imported)"', arenaRow === `Run 1 | Singles | Open Level | ${todayText} | 0 | Ongoing · 0 won`, arenaRow)

  // ---------------------------------------------------------------- the Pyramid
  hr('B12. THE BATTLE PYRAMID: the floor strip, the floor log, Brandon, totals, insights')
  const readDoc = () => page.evaluate(() => JSON.parse(localStorage.getItem('pokeapp:frontier-tracker:v1')))
  const reopen = async (runId) => {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector(TRIGGER, { timeout: 180000 })
    await selectGeneration(page, 3) // the app does not keep the generation across a reload
    await openTracker(page)
    await ready(page)
    await page.click(`[data-testid="tracker-run-${runId}"]`)
  }
  const seen = new Set()
  const collect = async () => (await appRegions(page)).forEach((r) => seen.add(r))
  const openOf = async (runId) => (await readDoc()).runs.find((r) => r.id === runId).openFloor
  const floorN = () => appText(page, '[data-testid="pyramid-floor-n"]').then(norm)
  const pickTrainer = async (text, id) => {
    await page.click('[data-testid="pyramid-trainer-species"]')
    await page.keyboard.type(text)
    await page.click(`[data-testid="pyramid-trainer-species-list"] li[data-species-id="${id}"]`)
  }
  await page.click('[data-testid="tracker-new-run"]')
  await page.waitForSelector('[data-layout="new-run-form"]')
  await page.selectOption('[data-testid="new-run-facility"]', 'pyramid')
  await page.click('[data-testid="tracker-start-run"]')
  await page.waitForSelector('[data-testid="pyramid-add"]')
  const pyrId = (await readDoc()).runs.find((r) => r.facility === 'pyramid').id
  check('a Pyramid run opens on its floor strip, not the battle row: floor 1, "Round 1 · floor 1 of 7"', (await page.$('[data-testid="log-add"]')) == null && (await floorN()) === '1' && norm(await appText(page, '[data-testid="pyramid-floor-label"]')) === 'Round 1 · floor 1 of 7')
  // Wild, Trainer and Item side by side, no tabs; Next floor in the floor's head, above them.
  const box = (sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), b: Math.round(r.bottom) } })
  const colBoxes = async () => ({
    heads: await Promise.all(['wild', 'trainer', 'item'].map((c) => box(`[data-testid="pyramid-head-${c}"]`))),
    searches: await Promise.all(['wild-search', 'trainer-species', 'item-search'].map((t) => box(`[data-testid="pyramid-${t}"]`))),
    lists: await Promise.all(['wild', 'trainers', 'items'].map((c) => box(`[data-layout="pyramid-entries-${c}"]`))),
  })
  const sameRow = (l) => l.every((r) => r.y === l[0].y) && l[0].x < l[1].x && l[1].x < l[2].x
  const aligned = (c) => sameRow(c.heads) && sameRow(c.searches) && sameRow(c.lists) && c.lists.every((r, i) => r.x === c.heads[i].x && r.y > c.searches[i].b)
  check('no tabs: Wild, Trainer and Item show at once, headed in that order', (await page.$('[data-layout="pyramid-modes"]')) == null && json(await page.$$eval('[data-layout="pyramid-columns"] > p.bf-sec', (p) => p.map((x) => x.textContent.replace(/\s*\d+$/, '')))) === '["Wild defeated","Trainers","Items"]')
  check('Next floor sits in the floor\'s head, above the three columns', (await box('[data-testid="pyramid-next-floor"]')).b <= (await box('[data-testid="pyramid-head-wild"]')).y && (await page.$('[data-layout="pyramid-head"] [data-testid="pyramid-next-floor"]')) != null)
  const catTexts = await page.$$eval('[data-testid="pyramid-categories"] button', (b) => b.map((x) => [...x.children].map((c) => c.textContent)))
  check('the category chooser: 20 entries, each the hint\'s first line and the tactic', catTexts.length === 20 && catTexts.every((c, i) => c[0] === PD.PYRAMID_CATEGORIES[i].hint[0] && c[1] === PD.PYRAMID_CATEGORIES[i].tactic), json(catTexts[0]))
  await collect()

  // The common floor, every tap counted, every key counted.
  await page.evaluate(() => {
    window.__keys = 0
    document.addEventListener('keydown', () => (window.__keys += 1), true)
  })
  let taps = 0
  const tap = async (sel) => {
    taps += 1
    await page.click(sel)
  }
  await tap('[data-testid="pyramid-category-1"]')
  check('a category shows its species as one-tap sprite buttons', json(await page.$$eval('[data-testid="pyramid-wild-picks"] button', (b) => b.map((x) => Number(x.dataset.speciesId)))) === json(PD.PYRAMID_CATEGORIES[0].species) && (await page.$$eval('[data-testid="pyramid-wild-picks"] img.bf-sprite', (e) => e.length)) === 8)
  await collect()
  for (let k = 0; k < 3; k++) await tap(`[data-testid="pyramid-wild-${sp('pikachu')}"]`)
  const cols1 = await colBoxes()
  check('the three columns line up: headings on one row, the three searches on one row, each list under its own heading', aligned(cols1), json(cols1))
  const pickXs = async (sel) => new Set(await page.$$eval(`${sel} button`, (b) => b.map((x) => Math.round(x.getBoundingClientRect().left)))).size
  check('at 1440 px a column still takes two quick picks a row (wild and items)', (await pickXs('[data-testid="pyramid-wild-picks"]')) >= 2 && (await pickXs('[data-testid="pyramid-item-picks"]')) >= 2)
  check('Lost and More start at the trainer column\'s left edge', (await box('[data-layout="pyramid-trainer"] .bf-pyr-tacts')).x === cols1.heads[1].x)
  const chipIds = await page.$$eval('[data-testid="pyramid-item-picks"] button', (b) => b.map((x) => Number(x.dataset.itemId)))
  const chipNames = await page.$$eval('[data-testid="pyramid-item-picks"] button', (b) => b.map((x) => x.textContent))
  check('Item: round 1\'s chips are exactly its distinct items in slot order, by name', json(chipIds) === json(R1) && json(chipNames) === json(itemsFx[0].items), json(chipNames))
  await collect()
  await tap(`[data-testid="pyramid-item-${R1[0]}"]`)
  await tap(`[data-testid="pyramid-item-${R1[4]}"]`)
  await tap('[data-testid="pyramid-trainer-species"]')
  await page.waitForSelector('[data-testid="pyramid-trainer-species-list"]')
  check('Trainer: one tap on its species field opens the list, Unknown (not seen) first', norm(await appText(page, '[data-testid="pyramid-trainer-species-list"] li')) === 'Unknown (not seen)')
  await tap(`[data-testid="pyramid-trainer-species-list"] li[data-species-id="${sp('bulbasaur')}"]`)
  await page.waitForSelector('[data-testid="pyramid-trainer-0"]')
  await tap('[data-testid="pyramid-next-floor"]')
  await page.waitForSelector('[data-testid="run-log"] tr[data-battle-n="1"]')
  const keys = await page.evaluate(() => window.__keys)
  check('the common floor (the round\'s category once, 3 species, 2 item chips, 1 trainer, Next floor): 9 taps, no typing', taps === 9 && keys === 0, `${taps} taps, ${keys} keys`)
  const row1 = await cells(page, '[data-testid="run-log"] tr[data-battle-n="1"]')
  check('floor 1 in the log: label, counts 1 / 3 / 2, the three lists with sprites, Cleared', row1.startsWith('1 | Round 1 · floor 1 of 7 | 1 / 3 / 2 |') && /Trainers\s*Bulbasaur/.test(row1) && /Wild\s*Pikachu×3/.test(row1) && /Items.*Hyper Potion×1.*Lum Berry×1/.test(row1) && row1.endsWith('| Cleared | Edit') && (await page.$$eval('[data-testid="run-log"] tr[data-battle-n="1"] img.bf-sprite', (e) => e.length)) === 4, row1)

  // Floor 2: two trainers, a species three times, two items; persists across reload.
  check('floor 2 opens with the round\'s category already chosen', (await floorN()) === '2' && /I see a shower of sparks/.test(await appText(page, '[data-testid="pyramid-category"]')))
  for (let k = 0; k < 3; k++) await page.click(`[data-testid="pyramid-wild-${sp('pikachu')}"]`)
  await pickTrainer('geng', sp('gengar'))
  await page.click('[data-testid="pyramid-trainer-species"]')
  check('a second tap on the trainer field reopens its list for the next trainer, no typing', (await page.$('[data-testid="pyramid-trainer-species-list"]')) != null)
  await page.keyboard.type('dusc')
  await page.keyboard.press('Enter')
  check('... and with text typed, Enter adds the first match (Dusclops), not Unknown', json((await openOf(pyrId)).pyramid.trainers.map((t) => t.species)) === json([sp('gengar'), sp('dusclops')]))
  await page.click(`[data-testid="pyramid-item-${R1[1]}"]`)
  await page.click(`[data-testid="pyramid-item-${R1[5]}"]`)
  const want2 = { n: 2, pyramid: { trainers: [{ species: sp('gengar'), result: 'W' }, { species: sp('dusclops'), result: 'W' }], wild: [{ species: sp('pikachu'), count: 3 }], items: [{ itemId: R1[1], qty: 1 }, { itemId: R1[5], qty: 1 }] } }
  check('every tap saved at once: the open floor 2 is in storage (2 trainers, one species each; Pikachu x3; 2 items)', json(await openOf(pyrId)) === json(want2), json(await openOf(pyrId)))
  await reopen(pyrId)
  await page.waitForSelector('[data-testid="pyramid-add"]')
  check('after a reload the open floor 2 is intact: the strip says floor 2, five entries', json(await openOf(pyrId)) === json(want2) && (await floorN()) === '2' && (await page.$$eval('[data-testid="pyramid-entries"] .bf-pyr-entry', (e) => e.length)) === 5)
  await page.keyboard.press('Control+Shift+L')
  await page.waitForTimeout(400)
  await page.screenshot({ path: shot('pyramid-layout'), fullPage: false })
  await page.keyboard.press('Control+Shift+L')
  // More reaches every trainer of the floor, the latest by default.
  await page.click('[data-testid="pyramid-trainer-more"]')
  check('More with two trainers: a "For" list, Dusclops (the latest) chosen', json(await page.$$eval('[data-testid="pyramid-trainer-which"] option', (o) => o.map((x) => x.textContent))) === '["Trainer 1 · Gengar","Trainer 2 · Dusclops"]' && (await page.$eval('[data-testid="pyramid-trainer-which"]', (e) => e.value)) === '1')
  await page.selectOption('[data-testid="pyramid-trainer-which"]', '0')
  const first2 = fd.trainerPoolForStreak(M.floorPoolArgs(PK, 2)).idRange.from
  await page.selectOption('[data-testid="pyramid-trainer-id"]', String(first2))
  check('... choosing Gengar there sets Gengar\'s trainer, not Dusclops\'s', json((await openOf(pyrId)).pyramid.trainers.map((t) => t.trainerId ?? null)) === json([first2, null]))
  await page.click('[data-testid="pyramid-next-floor"]')
  await page.waitForSelector('[data-testid="run-log"] tr[data-battle-n="2"]')
  const row2 = await cells(page, '[data-testid="run-log"] tr[data-battle-n="2"]')
  check('floor 2 closed: 2 / 3 / 2, Gengar (with its trainer) and Dusclops, Pikachu x3, Fluffy Tail, Revive', row2.startsWith('2 | Round 1 · floor 2 of 7 | 2 / 3 / 2 |') && /Trainers\s*Gengar.+Dusclops/.test(row2) && /Fluffy Tail×1.*Revive×1/.test(row2), row2)
  await reopen(pyrId)
  await page.waitForSelector('[data-testid="run-log"] tr[data-battle-n="2"]')
  check('after a reload floor 2 is still there, exactly', (await cells(page, '[data-testid="run-log"] tr[data-battle-n="2"]')) === row2)
  const totalsText = (t) => `${t.floors} floor${t.floors === 1 ? '' : 's'} · ${t.trainers} trainer${t.trainers === 1 ? '' : 's'} · ${t.wild} wild defeated · ${t.items} item${t.items === 1 ? '' : 's'}`
  const modelTotals = async () => P.pyramidTotals(M.deriveTracker(M.normaliseTracker(await readDoc()), fd).runs.get(pyrId))
  check('run head totals match the logged data: 2 floors · 3 trainers · 6 wild defeated · 4 items', norm(await appText(page, '[data-testid="run-totals"]')) === totalsText(await modelTotals()) && totalsText(await modelTotals()) === '2 floors · 3 trainers · 6 wild defeated · 4 items', norm(await appText(page, '[data-testid="run-totals"]')))

  // A saved floor reopened and edited.
  await page.click('[data-testid="floor-2-edit"]')
  await page.waitForSelector('[data-testid="floor-2-editor"]')
  check('the reopened floor shows the same three columns, no tabs', (await page.$('[data-testid="floor-2-editor"] [data-layout="pyramid-columns"]')) != null && (await page.$('[data-testid="floor-2-editor"] [data-testid="floor-2-head-item"]')) != null)
  await page.click(`[data-testid="floor-2-item-${R1[2]}"]`)
  await page.click(`[data-testid="floor-2-item-${R1[2]}"]`)
  await page.click(`[data-testid="floor-2-item-entry-${R1[2]}-minus"]`)
  const f2 = () => readDoc().then((d) => d.battles.find((b) => b.runId === pyrId && b.n === 2))
  check('a saved floor reopens and edits in place: Cheri Berry +2 -1 -> 2 / 3 / 3, still Cleared', norm(await appText(page, '[data-testid="floor-2-counts"]')) === '2 / 3 / 3' && (await f2()).pyramid.items.at(-1).qty === 1 && (await f2()).result === 'W')
  await collect()
  await page.click(`[data-testid="floor-2-item-entry-${R1[2]}-remove"]`)
  check('... and remove takes it out again: 2 / 3 / 2', norm(await appText(page, '[data-testid="floor-2-counts"]')) === '2 / 3 / 2')
  await page.click('[data-testid="floor-2-edit"]')

  // Floor 3: - / + / remove, the wild search, the trainer's More.
  await page.click(`[data-testid="pyramid-wild-${sp('pikachu')}"]`)
  await page.click(`[data-testid="pyramid-wild-${sp('pikachu')}"]`)
  await page.click(`[data-testid="pyramid-wild-entry-${sp('pikachu')}-minus"]`)
  await page.click(`[data-testid="pyramid-wild-entry-${sp('pikachu')}-plus"]`)
  await page.click(`[data-testid="pyramid-wild-entry-${sp('pikachu')}-plus"]`)
  check('- / + on an entry: Pikachu 2, -1, +2 -> x3', (await openOf(pyrId)).pyramid.wild[0].count === 3)
  const stepBoxes = await page.$$eval('[data-testid="pyramid-entries"] .bf-pyr-step', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] }))
  check('every - / + / remove button has at least a 44 px hit area', stepBoxes.length >= 3 && stepBoxes.every(([w, h]) => w >= 44 && h >= 44), json(stepBoxes))
  await page.click(`[data-testid="pyramid-wild-entry-${sp('pikachu')}-remove"]`)
  check('remove: no wild entry left on floor 3', (await openOf(pyrId)).pyramid.wild.length === 0)
  await page.click('[data-testid="pyramid-wild-search"]')
  await page.waitForSelector('[data-testid="pyramid-wild-search-list"]')
  check('the wild search reaches any Gen 3 species, Unknown (not seen) first', norm(await appText(page, '[data-testid="pyramid-wild-search-list"] li')) === 'Unknown (not seen)')
  await page.keyboard.type('sabley')
  await page.click(`[data-testid="pyramid-wild-search-list"] li[data-species-id="${sp('sableye')}"]`)
  check('... a pick adds one: Sableye x1', json((await openOf(pyrId)).pyramid.wild) === json([{ species: sp('sableye'), count: 1 }]))
  await pickTrainer('mach', sp('machamp'))
  await page.click('[data-testid="pyramid-trainer-more"]')
  const range3 = fd.trainerPoolForStreak(M.floorPoolArgs(PK, 3)).idRange
  const want3 = fd.trainers().filter((t) => t.id >= range3.from && t.id <= range3.to).map((t) => t.id)
  const opts3 = (await page.$$eval('[data-testid="pyramid-trainer-id"] option', (o) => o.map((x) => x.value))).filter(Boolean).map(Number)
  check(`More: the trainer picker offers only the loader's range for floor 3 (#${range3.from}-#${range3.to}, ${want3.length} trainers)`, opts3.length > 0 && json(opts3) === json(want3), `${opts3.length} options`)
  await page.selectOption('[data-testid="pyramid-trainer-id"]', String(want3[0]))
  const setOpts3 = (await page.$$eval('[data-testid="pyramid-trainer-set"] option', (o) => o.map((x) => x.value))).filter(Boolean)
  const machSets = fd.sets().filter((s) => s.species_id === sp('machamp') && !s.openOnly).map((s) => String(s.index))
  check('... and the set among that species\' Frontier sets (Lv50)', setOpts3.length > 0 && json(setOpts3) === json(machSets), json(setOpts3))
  await page.selectOption('[data-testid="pyramid-trainer-set"]', setOpts3[0])
  const t3 = (await openOf(pyrId)).pyramid.trainers[0]
  check('the trainer entry keeps its ONE species, the trainer id and the set', json(t3) === json({ species: sp('machamp'), result: 'W', trainerId: want3[0], setIndex: Number(setOpts3[0]) }), json(t3))
  await collect()

  // Floor 7: the BP line; Undo floor 7.
  for (let n = 3; n <= 7; n++) {
    await page.click('[data-testid="pyramid-next-floor"]')
    await page.waitForSelector(`[data-testid="run-log"] tr[data-battle-n="${n}"]`)
  }
  check('floor 7 completes challenge 1: its BP line, +5', /^Pyramid run 1, challenge 1\s*\+5/.test(norm(await appText(page, '[data-testid="bp-ledger"] tbody tr'))) && norm(await appText(page, '[data-testid="run-undo"]')) === 'Undo floor 7', norm(await appText(page, '[data-testid="bp-ledger"] tbody tr')))
  await page.click('[data-testid="run-undo"]')
  check('Undo floor 7 removes the floor, its lists and its BP line', (await page.$('[data-testid="run-log"] tr[data-battle-n="7"]')) == null && !(await appTexts(page, '[data-testid="bp-ledger"] tbody tr')).some((t) => /Pyramid run 1/.test(t)) && !(await readDoc()).battles.some((b) => b.runId === pyrId && b.n === 7) && (await floorN()) === '7')

  // Lost: the run ends on floor 7.
  await pickTrainer('golem', sp('golem'))
  check('the Lost button names the trainer just saved; "Lost to another" is beside it for an unseen one', norm(await appText(page, '[data-testid="pyramid-trainer-lost"]')) === 'Lost to Golem' && norm(await appText(page, '[data-testid="pyramid-trainer-lost-other"]')) === 'Lost to another')
  await page.click('[data-testid="pyramid-trainer-lost"]')
  await page.waitForSelector('[data-testid="run-log"] tr[data-battle-n="7"]')
  const row7 = await cells(page, '[data-testid="run-log"] tr[data-battle-n="7"]')
  check('Lost ends the run on floor 7: no strip, the row reads Golem (lost) and Lost', (await page.$('[data-testid="pyramid-add"]')) == null && /Golem\(lost\)/.test(row7) && row7.endsWith('| Lost | Edit') && (await readDoc()).runs.find((r) => r.id === pyrId).outcome === 'lost', row7)
  check('run head totals still match the logged data', norm(await appText(page, '[data-testid="run-totals"]')) === totalsText(await modelTotals()), norm(await appText(page, '[data-testid="run-totals"]')))
  await full('pyramid-log-full')

  // Home: the Pyramid insights.
  await page.click('[data-testid="tracker-all-runs"]')
  await page.waitForSelector('[data-testid="insight-pyramid"]')
  const insUi = await page.evaluate(() => Object.fromEntries(['wild', 'items', 'trainers'].map((k) => [k, [...document.querySelectorAll(`[data-testid="insight-pyramid-${k}"] tr`)].map((tr) => [Number(tr.dataset.id), Number(tr.lastElementChild.textContent)])])))
  const insModel = P.pyramidInsights(M.deriveTracker(M.normaliseTracker(await readDoc()), fd), { species: String, item: String })
  const desc = (l) => l.every((r, i) => i === 0 || l[i - 1][1] >= r[1])
  check('home: the Pyramid insights match the logged data (wild, items, trainers\' Pokémon; Unknown not counted), most first', ['wild', 'items', 'trainers'].every((k) => byId(insUi[k]) === byId(insModel[k]) && desc(insUi[k])) && byId(insUi.wild) === byId([[sp('pikachu'), 6], [sp('sableye'), 1]]) && insUi.trainers.length === 5, json(insUi))
  await collect()
  await full('pyramid-home-light')

  // Brandon, and round 41: three long runs written to storage with the app's own model.
  let J = M.normaliseTracker(await readDoc())
  J = M.startRun(J, PK, at, 'pyr-70')
  for (let n = 1; n <= 70; n++) {
    if (n === 21) J = P.editOpenFloor(J, 'pyr-70', (o) => ({ ...o, opponents: silverTeam }))
    J = P.closeFloor(J, fd, 'pyr-70', 'W', at, ids(`j${n}`))
  }
  const OPEN = { facility: 'pyramid', format: 'singles', levelMode: 'open' }
  J = M.startRun(J, OPEN, at, 'pyr-20')
  for (let n = 1; n <= 20; n++) J = P.closeFloor(J, fd, 'pyr-20', 'W', at, ids(`k${n}`))
  J = M.startRun(J, OPEN, at, 'pyr-280')
  for (let n = 1; n <= 280; n++) J = P.closeFloor(J, fd, 'pyr-280', 'W', at, ids(`m${n}`))
  await page.evaluate((d) => localStorage.setItem('pokeapp:frontier-tracker:v1', JSON.stringify(d)), J)
  await reopen('pyr-70')
  await page.waitForSelector('[data-testid="run-log"] tr[data-battle-n="70"]')
  const brainRows = await page.$$eval('[data-testid="run-log"] tr[data-brain]', (r) => r.map((x) => `${x.dataset.brainAfter}:${x.dataset.brain}`))
  check('Brandon\'s Brain rows after floors 21 (Silver) and 70 (Gold) only; no floor row carries one', json(brainRows) === '["70:gold","21:silver"]' && (await page.$$('[data-testid="run-log"] tr[data-battle-n][data-brain]')).length === 0, json(brainRows))
  const b21 = await cells(page, '[data-testid="run-log"] tr[data-brain-after="21"]')
  const b70 = await cells(page, '[data-testid="run-log"] tr[data-brain-after="70"]')
  check('... each with the 3-species team comparison: 21 his known Silver team, matches; 70 three Unknowns, differs', /Brandon · Silver.*Known team: .*· matches/.test(b21) && /\| Won \|/.test(b21) && (await page.$$eval('[data-testid="run-log"] tr[data-brain-after="21"] img.bf-sprite', (e) => e.length)) === 3 && /Brandon · Gold.*· differs/.test(b70), `${b21} // ${b70}`)
  await full('pyramid-brain-rows')
  await page.click('[data-testid="tracker-all-runs"]')
  await page.click('[data-testid="tracker-run-pyr-20"]')
  await page.waitForSelector('[data-testid="pyramid-brain"]')
  check('floor 21 of a run with no symbol: Brandon\'s three are picked in the strip', (await floorN()) === '21' && /Brandon · Silver · at the top, after this floor/.test(norm(await appText(page, '[data-testid="pyramid-brain"]'))))
  await collect()
  await full('pyramid-brain-floor-light')
  // Brandon's first always comes out: no Unknown; Not seen on his 2nd and 3rd (2026-12-16).
  check('Brandon: "Not seen" on his 2nd and 3rd only, no Unknown in the first list', (await page.$('[data-testid="pyramid-brain-0-not-seen"]')) == null && (await page.$('[data-testid="pyramid-brain-1-not-seen"]')) != null && (await page.$('[data-testid="pyramid-brain-2-not-seen"]')) != null)
  for (const [i, id] of silverTeam.entries()) await pickSpecies(`pyramid-brain-${i}`, api.getSpecies(id).name.slice(0, 4), id)
  await page.click('[data-testid="pyramid-next-floor"]')
  await page.waitForSelector('[data-testid="run-log"] tr[data-brain-after="21"]')
  check('Next floor records the win over him: his row after floor 21, Won', /\| Won \|/.test(await cells(page, '[data-testid="run-log"] tr[data-brain-after="21"]')))
  await page.click('[data-testid="tracker-all-runs"]')
  await page.click('[data-testid="tracker-run-pyr-280"]')
  await page.waitForSelector('[data-testid="pyramid-add"]')
  check('floor 281 is round 41', norm(await appText(page, '[data-testid="pyramid-floor-label"]')) === 'Round 41 · floor 1 of 7')
  check('round 41: no item chips, the search only', (await page.$('[data-testid="pyramid-item-picks"]')) == null && (await page.$('[data-testid="pyramid-item-none"]')) != null && (await page.$('[data-testid="pyramid-item-search"]')) != null)
  await page.click('[data-testid="pyramid-item-search"]')
  await page.keyboard.type('leftov')
  await page.click(`[data-testid="pyramid-item-search-list"] li[data-item-id="${it('Leftovers')}"]`)
  check('the item search reaches any Gen 3 item: Leftovers x1 on floor 281', json((await openOf('pyr-280')).pyramid.items) === json([{ itemId: it('Leftovers'), qty: 1 }]))
  await page.click('[data-testid="run-retire"]')
  await page.click('[data-testid="run-retire"]')
  await page.waitForSelector('[data-testid="run-log"] tr[data-retired-floor="281"]')
  const retiredRow = await cells(page, '[data-testid="run-log"] tr[data-retired-floor="281"]')
  check('retired mid-floor: floor 281 stays in the log with its Leftovers, "Retired", and in the totals', /Leftovers×1/.test(retiredRow) && retiredRow.endsWith('| Retired |') && / · 1 item$/.test(norm(await appText(page, '[data-testid="run-totals"]'))), `${retiredRow} // ${norm(await appText(page, '[data-testid="run-totals"]'))}`)
  // A saved Brain floor reopened: his three and the note.
  await page.click('[data-testid="tracker-all-runs"]')
  await page.click('[data-testid="tracker-run-pyr-70"]')
  await page.click('[data-testid="floor-70-edit"]')
  await page.waitForSelector('[data-testid="floor-70-editor"]')
  await page.click('[data-testid="floor-70-brain-0"]')
  await page.keyboard.type('arca')
  await page.click(`[data-testid="floor-70-brain-0-list"] li[data-species-id="${sp('arcanine')}"]`)
  await page.fill('[data-testid="floor-70-note"]', 'top')
  const b70d = (await readDoc()).battles.find((b) => b.runId === 'pyr-70' && b.n === 70)
  check('a reopened floor edits Brandon\'s three and its note', b70d.opponents[0] === sp('arcanine') && b70d.note === 'top' && /Arcanine/.test(await cells(page, '[data-testid="run-log"] tr[data-brain-after="70"]')))
  await collect()
  await page.click('[data-testid="floor-70-edit"]')
  await collect()
  const wantRegions = ['run-totals', 'pyramid-categories', 'floor-lists', 'pyramid-add', 'pyramid-head', 'pyramid-columns', 'pyramid-head-wild', 'pyramid-head-trainer', 'pyramid-head-item', 'pyramid-wild', 'pyramid-category', 'pyramid-wild-picks', 'pyramid-wild-search', 'pyramid-item', 'pyramid-item-picks', 'pyramid-item-search', 'pyramid-trainer', 'pyramid-trainer-search', 'pyramid-trainer-more', 'pyramid-trainer-more-fields', 'pyramid-brain', 'pyramid-entries-trainers', 'pyramid-entries-wild', 'pyramid-entries-items', 'pyramid-floor-actions', 'floor-edit', 'floor-edit-brain', 'insight-pyramid', 'insight-pyramid-wild', 'insight-pyramid-items', 'insight-pyramid-trainers']
  const missingRegions = wantRegions.filter((r) => !seen.has(r))
  check('every new region is named for ?layout=1', missingRegions.length === 0, missingRegions.join(', '))
  await page.click('[data-testid="tracker-all-runs"]')

  // ---------------------------------------------------------------- Gen 4 games (feature/frontier-tracker-games)
  hr('B13. PLATINUM AND HEARTGOLD/SOULSILVER: one row per facility; FireRed/LeafGreen points to Trainer Hill & Tower')
  const pickGame = async (vg) => {
    await page.click(`[data-testid="frontier-game-row-${vg}"]`)
    await page.waitForFunction((vg) => document.querySelector('[data-testid="frontier-tracker"]')?.dataset.game === vg, vg)
  }
  const g4 = () =>
    page.$eval(ROOT_SEL, (root) => ({
      status: root.dataset.status,
      scope: root.querySelector('.bf-scope')?.textContent ?? null,
      notice: root.querySelector('[data-testid="frontier-notice"]')?.textContent ?? null,
      flag: root.querySelector('[data-testid="tracker-hgss-flag"]')?.textContent ?? null,
      rows: [...root.querySelectorAll('[data-testid="tracker-gen4"] tbody tr')].map((tr) => ({
        id: tr.dataset.facility,
        name: tr.children[0].textContent,
        streak: tr.querySelector('[data-testid^="g4-streak-"]').value,
        best: tr.querySelector('[data-testid^="g4-best-"]').value,
        silver: tr.querySelector('[data-testid^="g4-silver-"]').getAttribute('aria-pressed'),
        gold: tr.querySelector('[data-testid^="g4-gold-"]').getAttribute('aria-pressed'),
        next: tr.querySelector('[data-testid^="g4-next-"]').textContent,
      })),
    }))
  const rowOf = async (id) => (await g4()).rows.find((r) => r.id === id)
  await page.click('[data-testid="tracker-all-runs"]').catch(() => {})
  await selectGeneration(page, 4)
  await openTracker(page)
  await page.waitForSelector(ROOT_SEL)
  await pickGame('platinum')
  await page.waitForSelector('[data-testid="tracker-gen4"]')
  let s4 = await g4()
  check('Platinum: the Gen 4 tracker, not the notice, scoped "Platinum · Gen 4", no HGSS flag', s4.status === 'ready' && s4.notice == null && s4.scope === 'Platinum · Gen 4' && s4.flag == null, json({ ...s4, rows: undefined }))
  check('five rows: Battle Tower, Factory, Hall, Castle, Arcade', json(s4.rows.map((r) => r.name)) === '["Battle Tower","Battle Factory","Battle Hall","Battle Castle","Battle Arcade"]', json(s4.rows.map((r) => r.name)))
  check('nothing logged: streak 0, best 0, no prints; Palmer at battle 21 (Single Battle streaks only)', s4.rows.every((r) => r.streak === '0' && r.best === '0' && r.silver === 'false' && r.gold === 'false') && s4.rows[0].next === 'Palmer at battle 21, for the Silver Print (Single Battle streaks only)', json(s4.rows[0]))
  await page.fill('[data-testid="g4-streak-tower"]', '15')
  await page.press('[data-testid="g4-streak-tower"]', 'Enter')
  let tw = await rowOf('tower')
  check('typing a Tower streak of 15: "Palmer at battle 21, for the Silver Print"; the best follows to 15', tw.next.startsWith('Palmer at battle 21, for the Silver Print') && tw.best === '15', json(tw))
  await page.fill('[data-testid="g4-streak-tower"]', '21')
  await page.press('[data-testid="g4-streak-tower"]', 'Enter')
  tw = await rowOf('tower')
  check('typing 21 flips it: "Palmer at battle 49, for the Gold Print"; best 21', tw.next.startsWith('Palmer at battle 49, for the Gold Print') && tw.best === '21', json(tw))
  await page.fill('[data-testid="g4-streak-hall"]', '49')
  await page.press('[data-testid="g4-streak-hall"]', 'Enter')
  const hall = await rowOf('hall')
  check('the Hall counts to 50 and 170: streak 49 -> "Argenta at battle 50"', hall.next === 'Argenta at battle 50, for the Silver Print', hall.next)
  await page.fill('[data-testid="g4-best-hall"]', '80')
  await page.press('[data-testid="g4-best-hall"]', 'Enter')
  await page.click('[data-testid="g4-silver-tower"]')
  await page.click('[data-testid="g4-gold-castle"]')
  await page.keyboard.press('Tab')
  s4 = await g4()
  check('prints toggle: Tower Silver and Castle Gold held, the rest not', s4.rows.find((r) => r.id === 'tower').silver === 'true' && s4.rows.find((r) => r.id === 'castle').gold === 'true' && s4.rows.filter((r) => r.silver === 'true' || r.gold === 'true').length === 2)
  const stored4 = await page.evaluate(() => JSON.parse(localStorage.getItem('pokeapp:frontier-tracker:v1')).games?.platinum)
  check('stored under games.platinum: Tower 21/21 with Silver, Hall 49/80, Castle Gold', json(stored4?.facilities?.tower) === '{"streak":21,"best":21,"silver":true}' && json(stored4?.facilities?.hall) === '{"streak":49,"best":80}' && stored4?.facilities?.castle?.gold === true, json(stored4))
  const acc4 = await accentUses(page)
  check('Platinum: accent within 2 uses', acc4.length <= 2, acc4.join(' | '))
  const bs4 = await badgesAndShadows(page)
  check('Platinum: no badge, no shadow', bs4.badges.length === 0 && bs4.shadows === 0, json(bs4))
  await page.screenshot({ path: shot('s3-platinum-light') })
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
  await page.screenshot({ path: shot('s3-platinum-dark') })
  await page.evaluate(() => (document.documentElement.dataset.theme = 'light'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(300)
  const fit4 = await page.evaluate(() => {
    const sc = document.querySelector('[data-testid="frontier-scroll-area"]').getBoundingClientRect()
    const over = []
    for (const el of document.querySelectorAll('.bf-page *')) {
      if (el.closest('.bf-tw') && !el.matches('.bf-tw')) continue // a wide table scrolls inside its wrapper
      const r = el.getBoundingClientRect()
      if (r.width && r.right > sc.right + 1) over.push(`${el.tagName.toLowerCase()}.${el.className}`.slice(0, 40))
    }
    return { page: document.documentElement.scrollWidth <= innerWidth, n: over.length, over: over.slice(0, 4) }
  })
  check('390 px Platinum: nothing runs past the scroll area', fit4.page && fit4.n === 0, json(fit4))
  await page.screenshot({ path: shot('s3-platinum-390-light') })
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
  await page.screenshot({ path: shot('s3-platinum-390-dark') })
  await page.evaluate(() => (document.documentElement.dataset.theme = 'light'))
  await page.setViewportSize({ width: 1440, height: 1000 })

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector(TRIGGER, { timeout: 180000 })
  await openTracker(page)
  await page.waitForSelector(ROOT_SEL)
  await pickGame('platinum')
  await page.waitForSelector('[data-testid="tracker-gen4"]')
  s4 = await g4()
  const t4 = s4.rows.find((r) => r.id === 'tower')
  check('after a reload: Tower streak 21, best 21, Silver held, next Palmer at 49; Castle Gold held', t4.streak === '21' && t4.best === '21' && t4.silver === 'true' && t4.next.startsWith('Palmer at battle 49') && s4.rows.find((r) => r.id === 'castle').gold === 'true', json(t4))

  await pickGame('heartgold-soulsilver')
  await page.waitForSelector('[data-testid="tracker-gen4"]')
  s4 = await g4()
  check('HeartGold/SoulSilver: its own tracker (Tower streak 0: Platinum\'s is separate) and the "reuses Platinum, unconfirmed" flag', s4.status === 'ready' && s4.scope === 'HeartGold and SoulSilver · Gen 4' && s4.rows.find((r) => r.id === 'tower').streak === '0' && /rules are Platinum’s/.test(s4.flag ?? '') && /unconfirmed/.test(s4.flag ?? ''), json({ ...s4, rows: undefined }))
  await page.screenshot({ path: shot('s3-hgss-light') })
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
  await page.screenshot({ path: shot('s3-hgss-dark') })
  await page.evaluate(() => (document.documentElement.dataset.theme = 'light'))
  const row4 = await page.$$eval('[data-testid="frontier-game-row"] button', (bs) => bs.map((b) => b.dataset.testid.replace('frontier-game-row-', '')))
  check('Gen 4 tracker: the game row offers Platinum and HeartGold/SoulSilver only (no Diamond/Pearl)', JSON.stringify(row4) === '["platinum","heartgold-soulsilver"]', json(row4))

  await selectGeneration(page, 3)
  await openTracker(page)
  await ready(page)
  const row3 = await page.$$eval('[data-testid="frontier-game-row"] button', (bs) => bs.map((b) => b.dataset.testid.replace('frontier-game-row-', '')))
  const game3 = await page.$eval(ROOT_SEL, (e) => e.dataset.game)
  check('Gen 3 tracker: FireRed/LeafGreen (no Frontier) is not offered, so Emerald is the only game and the row is not drawn', row3.length === 0 && game3 === 'emerald', json({ row3, game3 }))
  await ready(page)
  const emeraldRuns = await page.$$eval('[data-testid="tracker-runs"] tr[data-run-id]', (rows) => rows.map((r) => r.dataset.runId).sort())
  const storedRuns = await page.evaluate(() => (JSON.parse(localStorage.getItem('pokeapp:frontier-tracker:v1') ?? '{}').runs ?? []).map((r) => r.id).sort())
  check('Emerald: the existing tracker, one row per stored run (same ids)', emeraldRuns.length > 0 && JSON.stringify(emeraldRuns) === JSON.stringify(storedRuns), `${emeraldRuns.length} rows, ${storedRuns.length} runs`)

  // ---------------------------------------------------------------- the Pike
  hr('B14. THE BATTLE PIKE: door, then what was behind it; refusals, Lucy, edit, reload, the odds tool, export -> import, insights')
  await page.click('[data-testid="tracker-all-runs"]').catch(() => {})
  await page.waitForSelector('[data-testid="tracker-new-run"]')
  await page.click('[data-testid="tracker-new-run"]')
  await page.waitForSelector('[data-layout="new-run-form"]')
  await page.selectOption('[data-testid="new-run-facility"]', 'pike')
  await page.click('[data-testid="tracker-start-run"]')
  await page.waitForSelector('[data-testid="pike-add"]')
  const pikeId = (await readDoc()).runs.filter((r) => r.facility === 'pike').at(-1).id
  const ptap = (id) => page.click(`[data-testid="${id}"]`)
  const pressed = (id) => page.$eval(`[data-testid="${id}"]`, (e) => e.getAttribute('aria-pressed'))
  const hallN = () => appText(page, '[data-testid="pike-hallway-n"]').then(norm)
  const pikeRows = async () => (await readDoc()).battles.filter((b) => b.runId === pikeId)
  const nextHallway = async () => {
    const before = await hallN()
    await ptap('pike-next')
    await page.waitForFunction((b) => document.querySelector('[data-testid="pike-hallway-n"]')?.textContent !== b, before)
  }
  const pikeRegions = new Set()
  const collectPike = async () => (await appRegions(page)).forEach((r) => pikeRegions.add(r))
  check('a Pike run opens on its hallway, not the battle row: hallway 1, "Challenge 1 · door 1 of 7 · room 2"', (await page.$('[data-testid="log-add"]')) == null && (await hallN()) === '1' && /^Challenge 1 · door 1 of 7 · room 2 /.test(norm(await appText(page, '[data-testid="pike-hallway-label"]'))), norm(await appText(page, '[data-testid="pike-hallway-label"]')))
  check('the hallway asks only the door, then the room and what happened in it: no party, hint or note fields', (await page.$('[data-testid^="pike-alive-"], [data-testid^="pike-hint-"], [data-testid="pike-note"], [data-layout="pike-party"], [data-layout="pike-hint"]')) == null && (await page.$('[data-testid="pike-door-1"]')) != null)

  // Hallway 1: a heal room is refused (each challenge starts with healing rooms off); then a Single battle.
  await ptap('pike-door-1')
  check('door chosen: each room shows the odds tool\'s chance behind it (no hint, fresh party: Single 24.4%, Full heal –)', norm(await appText(page, '[data-testid="pike-room-single"]')) === 'Single 24.4%' && norm(await appText(page, '[data-testid="pike-room-heal-full"]')) === 'Full Heal –', norm(await appText(page, '[data-testid="pike-room-single"]')))
  await ptap('pike-room-heal-full')
  await ptap('pike-next')
  const p1 = norm(await page.waitForSelector('[data-testid="pike-problem"]').then((e) => e.textContent()))
  check('refused: a heal room in the challenge\'s first hallway; nothing logged, still hallway 1', p1 === 'A challenge’s first hallway never holds a healing room: each challenge starts with healing rooms off.' && (await hallN()) === '1' && (await pikeRows()).length === 0, p1)
  await collectPike()
  await page.screenshot({ path: shot('pike-refused-light') })
  await ptap('pike-room-single')
  check('a Single trainer: "Not seen" checkboxes on the 2nd and 3rd Pokémon only (the first is always seen)', (await page.$('[data-testid="pike-mon-0-0-not-seen"]')) == null && (await page.$('[data-testid="pike-mon-0-1-not-seen"]')) != null && (await page.$('[data-testid="pike-mon-0-2-not-seen"]')) != null)
  await page.click('[data-testid="pike-mon-0-0"]')
  await page.keyboard.type('geng')
  await page.waitForSelector('[data-testid="pike-mon-0-0-list"]')
  check('the trainer\'s picker offers no "Unknown": not seen is the checkbox', (await page.$$('[data-testid="pike-mon-0-0-list"] li[data-species-id="unknown"]')).length === 0)
  await page.click(`[data-testid="pike-mon-0-0-list"] li[data-species-id="${sp('gengar')}"]`)
  await ptap('pike-mon-0-1-not-seen')
  const seen23 = async () => [await pressed('pike-mon-0-1-not-seen'), await pressed('pike-mon-0-2-not-seen'), await page.$eval('[data-testid="pike-mon-0-1"]', (e) => e.disabled), await page.$eval('[data-testid="pike-mon-0-2"]', (e) => e.disabled)]
  check('ticking the 2nd ticks the 3rd (not seeing one means not seeing the next); both pickers disabled', json(await seen23()) === '["true","true",true,true]', json(await seen23()))
  await ptap('pike-mon-0-2-not-seen')
  check('unticking the 3rd (it was seen) unticks the 2nd', json(await seen23()) === '["false","false",false,false]', json(await seen23()))
  await pickSpecies('pike-mon-0-1', 'swam', sp('swampert'))
  await ptap('pike-mon-0-2-not-seen')
  await collectPike()
  await page.screenshot({ path: shot('pike-open-light') })
  const o1 = (await readDoc()).runs.find((r) => r.id === pikeId).openHallway
  check('every tap saves the open hallway on the run: room 2, door 1, Single, Gengar / Swampert / not seen; no party stored', o1?.n === 2 && o1.draft.door === 1 && o1.draft.room === 'single' && o1.draft.party == null && json(o1.draft.trainers[0].mons.map((m) => m.species)) === json([sp('gengar'), sp('swampert'), null]), json(o1))
  await reopen(pikeId)
  await page.waitForSelector('[data-testid="pike-add"]')
  check('after a reload the open hallway is as it was left', (await pressed('pike-room-single')) === 'true' && (await pressed('pike-door-1')) === 'true' && (await page.$eval('[data-testid="pike-mon-0-0"]', (e) => e.value)) === 'Gengar' && (await pressed('pike-mon-0-2-not-seen')) === 'true')
  await nextHallway()
  check('Next hallway logs room 2 (door 1, Single, two sprites and "1 not seen", Cleared) and opens hallway 2', (await hallN()) === '2' && norm(await appText(page, '[data-testid="hallway-2-room"]')) === 'Single' && (await page.$$eval('[data-testid="hallway-2-detail"] img.bf-sprite', (e) => e.length)) === 2 && /1 not seen/.test(norm(await appText(page, '[data-testid="hallway-2-detail"]'))))

  // Hallway 2: a full heal. Hallway 3: the wild room.
  await ptap('pike-door-2')
  await ptap('pike-room-heal-full')
  await nextHallway()
  await ptap('pike-door-1')
  await ptap('pike-room-wild')
  await ptap(`pike-wild-${sp('seviper')}`)
  await ptap(`pike-wild-${sp('milotic')}`)
  check('the wild room offers its table\'s three species for the streak (Seviper, Milotic, Dusclops)', json(await page.$$eval('[data-layout="pike-wild-picks"] [data-testid^="pike-wild-"]', (b) => b.map((x) => Number(x.dataset.testid.split('-').at(-1))))) === json([sp('seviper'), sp('milotic'), sp('dusclops')]))
  await collectPike()
  await nextHallway()

  // Hallway 4: the status room offers 0-2 hit at door choice 4 (statusTargets).
  await ptap('pike-door-3')
  await ptap('pike-room-status')
  await ptap('pike-status-paralysis')
  check('status room at door choice 4: hit choices 0-2 (two targets)', json(await page.$$eval('[data-testid^="pike-hit-"]', (b) => b.map((x) => x.dataset.testid))) === '["pike-hit-0","pike-hit-1","pike-hit-2"]')
  await ptap('pike-hit-2')
  await nextHallway()

  // Hallways 5-13: a person behind door 1 each time; room 14 completes challenge 1.
  await ptap('pike-door-1')
  await ptap('pike-room-double')
  check('a Double: two pickers, no "Not seen" (both Pokémon always come out)', (await page.$$('[data-testid^="pike-mon-"][data-testid$="-not-seen"]')).length === 0 && (await page.$$('[data-layout="pike-trainer-mons"] input')).length === 2)
  for (let k = 5; k <= 13; k++) {
    await ptap('pike-door-1')
    await ptap('pike-room-npc')
    await nextHallway()
  }
  const doc14 = await readDoc()
  check('rooms 2 to 26 logged; challenge 1\'s BP line at room 14: "Pike run 1, challenge 1"', json((await pikeRows()).map((b) => b.n)) === json(Array.from({ length: 13 }, (_, i) => 2 * (i + 1))) && doc14.bp.ledger.some((l) => l.runId === pikeId && l.set === 1 && /^Pike run \d+, challenge 1$/.test(l.reason)))

  // Hallway 14: Lucy (Silver), from the loader.
  const lucySilver = fd.brains().find((b) => b.facility === 'pike').teams.silver.map((m) => m.species_id)
  check('hallway 14 is Lucy\'s: no room to choose, "(Silver)"', (await page.$('[data-testid="pike-room-single"]')) == null && /Lucy waits behind every door \(Silver\)/.test(norm(await appText(page, '[data-testid="pike-lucy"]'))))
  await ptap('pike-door-2')
  await ptap('pike-healed-1')
  check('Lucy: "Not seen" on her 2nd and 3rd only, no Unknown in the first list (2026-12-16)', (await page.$('[data-testid="pike-lucy-0-not-seen"]')) == null && (await page.$('[data-testid="pike-lucy-1-not-seen"]')) != null && (await page.$('[data-testid="pike-lucy-2-not-seen"]')) != null)
  for (const [i, id] of lucySilver.entries()) await pickSpecies(`pike-lucy-${i}`, api.getSpecies(id).name.slice(0, 4), id)
  await collectPike()
  await page.screenshot({ path: shot('pike-lucy-light') })
  await nextHallway()
  const lucyRow = await pikeRows().then((r) => r.find((b) => b.n === 28))
  check('Lucy won: room 28 holds her room, door 2, 1 healed, her three; the log shows her row as Won', lucyRow?.pike?.room === 'brain' && lucyRow.pike.door === 2 && lucyRow.pike.healed === 1 && json(lucyRow.opponents) === json(lucySilver) && /Won/.test(norm(await appText(page, '[data-testid="hallway-28-detail"]'))))
  check('the run head counts rooms: 28 cleared, 2 challenges, Silver held', /28 rooms cleared \(2 challenges\) · symbols: Silver/.test(norm(await appText(page, '[data-testid="run-facts"]'))), norm(await appText(page, '[data-testid="run-facts"]')))
  check('the run\'s totals: battles 2 won 0 lost, Seviper and Milotic met, Paralysis 2 hits', norm(await appText(page, '[data-testid="pike-totals-wl"]')) === 'Battles: 2 won, 0 lost' && (await page.$$eval('[data-testid="pike-totals-wild"] tr', (r) => r.length)) === 2 && json(await page.$$eval('[data-testid="pike-totals-status"] td', (t) => t.map((x) => x.textContent.trim()))) === '["Paralysis","2"]')

  // Edit: hallway 2 (room 4) was a person, not a full heal; an impossible edit is refused.
  await ptap('hallway-4-edit')
  await page.waitForSelector('[data-testid="hallway-4-editor"]')
  await ptap('hallway-4-room-npc')
  await collectPike()
  await page.screenshot({ path: shot('pike-edit-light') })
  await ptap('hallway-4-save')
  await page.waitForSelector('[data-testid="hallway-4-editor"]', { state: 'detached' })
  check('edit saved: room 4 is now "No Battle"', norm(await appText(page, '[data-testid="hallway-4-room"]')) === 'No Battle' && (await pikeRows()).find((b) => b.n === 4).pike.room === 'npc')
  const beforeBad = await page.evaluate(() => localStorage.getItem('pokeapp:frontier-tracker:v1'))
  await ptap('hallway-2-edit')
  await ptap('hallway-2-room-heal-part')
  await ptap('hallway-2-healed-1')
  await ptap('hallway-2-save')
  const p3 = norm(await page.waitForSelector('[data-testid="hallway-2-problem"]').then((e) => e.textContent()))
  check('an impossible edit (a heal room in hallway 1) is refused, nothing written', p3 === 'A challenge’s first hallway never holds a healing room: each challenge starts with healing rooms off.' && (await page.evaluate(() => localStorage.getItem('pokeapp:frontier-tracker:v1'))) === beforeBad, p3)
  await ptap('hallway-2-cancel')

  // The odds tool, opened on the open hallway (room 30: challenge 3, door 1: a fresh party).
  await ptap('pike-odds-link')
  await page.waitForSelector('[data-testid="pike-streak"]')
  const tool = await page.evaluate(() => Object.fromEntries(['pike-streak', 'pike-healing', 'pike-symbols', 'pike-slot-1', 'pike-slot-2', 'pike-slot-3'].map((t) => [t, document.querySelector(`[data-testid="${t}"]`).value])))
  check('Room odds for this hallway opens tool #24 prefilled: streak 28, healing off, Silver held, three healthy (a challenge\'s first door)', json(tool) === json({ 'pike-streak': '28', 'pike-healing': 'off', 'pike-symbols': '1', 'pike-slot-1': 'healthy', 'pike-slot-2': 'healthy', 'pike-slot-3': 'healthy' }), json(tool))
  await page.screenshot({ path: shot('pike-odds-prefilled') })
  await page.goBack()
  await openTracker(page)
  await ready(page)

  // Home: the Pike's insights next to the odds, the numbers the model gives.
  await page.click('[data-testid="tracker-all-runs"]').catch(() => {})
  await page.waitForSelector('[data-testid="insight-pike"]')
  const kDoc = M.normaliseTracker(await readDoc())
  const kIns = api.pike.pikeInsights(M.deriveTracker(kDoc, fd))
  const kPct = (x) => `${Math.round((x / kIns.hallways) * 1000) / 10}%`
  const insRows = await page.$$eval('[data-testid="insight-pike-rooms"] tbody tr', (rows) => rows.map((r) => [r.dataset.room, ...[...r.children].slice(1).map((c) => c.textContent.trim())]))
  check('home: rooms found over 13 hallways (Lucy left out), each row its count, observed and expected share, as the model computes', kIns.hallways === 13 && insRows.length === 8 && json(insRows) === json(kIns.rooms.map((r) => [r.room, String(r.observed), kPct(r.observed), kPct(r.expected)])), json(insRows))
  check('...and no hinted-door table (no hint is asked)', (await page.$('[data-testid="insight-pike-hinted"]')) == null)
  await collectPike()
  await full('pike-home-light')
  await page.locator('[data-testid="insight-pike"]').screenshot({ path: shot('pike-insights-light') })

  // Export -> import through the account menu, then the run is all there.
  const pStored = await page.evaluate(() => localStorage.getItem('pokeapp:frontier-tracker:v1'))
  await page.click('[data-testid="account-toggle"]')
  const [pdl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="documents-export"]')])
  const pExport = join(tmpdir(), `bf-pike-export-${process.pid}.json`)
  await pdl.saveAs(pExport)
  check('the export is version 3 and holds the hallways', JSON.parse(readFileSync(pExport, 'utf8')).documents['frontier-tracker'].version === 3 && JSON.parse(readFileSync(pExport, 'utf8')).documents['frontier-tracker'].data.battles.filter((b) => b.pike).length === 14)
  await page.evaluate(() => localStorage.removeItem('pokeapp:frontier-tracker:v1'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector(TRIGGER, { timeout: 180000 })
  await selectGeneration(page, 3)
  await openTracker(page)
  await ready(page)
  await page.click('[data-testid="account-toggle"]')
  await page.setInputFiles('[data-testid="documents-file"]', pExport)
  await page.waitForSelector('[data-testid="documents-report"]')
  await page.click('[data-testid="account-toggle"]')
  rmSync(pExport, { force: true })
  check('export -> import restores the identical document, hallways and the open one included', (await page.evaluate(() => localStorage.getItem('pokeapp:frontier-tracker:v1'))) === pStored)
  await page.click(`[data-testid="tracker-run-${pikeId}"]`)
  await page.waitForSelector('[data-testid="pike-add"]')
  check('...the run reopens on hallway 15 with its 14 logged rows', (await hallN()) === '15' && (await page.$$eval('[data-testid="run-log"] tbody tr[data-battle-n]', (r) => r.length)) === 14)
  await collectPike()
  await full('pike-log-light')
  const wantPike = ['pike-add', 'pike-head', 'pike-door', 'pike-room', 'pike-detail', 'pike-actions', 'pike-problem', 'pike-wild-picks', 'pike-trainer-mons', 'pike-lucy-team', 'hallway-edit', 'run-log', 'run-totals', 'pike-totals', 'insight-pike', 'insight-pike-rooms']
  const missingPike = wantPike.filter((r) => !pikeRegions.has(r))
  check('every Pike region is named for ?layout=1', missingPike.length === 0, missingPike.join(', '))
  check('the Pike panel sits in the tracker\'s ScrollArea', await page.$eval('[data-testid="pike-add"]', (e) => !!e.closest('[data-testid="frontier-scroll-area"]')))

  // ---------------------------------------------------------------- themes
  hr('B10. BOTH THEMES: tokens only, accent within 2, no badge, no shadow')
  const setTheme = (t) => page.evaluate((t) => (document.documentElement.dataset.theme = t), t)
  for (const theme of ['light', 'dark']) {
    await setTheme(theme)
    const screens = [
      ['home', async () => page.click('[data-testid="tracker-all-runs"]').catch(() => {})],
      ['dome', async () => page.click('[data-testid="tracker-run-imp-dome-1"]')],
      ['factory4', async () => (await page.click('[data-testid="tracker-all-runs"]'), page.click('[data-testid="tracker-run-imp-factory-4"]'))],
      ['logging', async () => {
        await page.click('[data-testid="tracker-all-runs"]')
        await page.click('[data-testid="tracker-run-imp-factory-5"]')
        await page.click('[data-testid="log-opponent-0"]')
        await page.keyboard.type('ma')
      }],
      ['pyramid-log', async () => (await page.click('[data-testid="tracker-all-runs"]'), page.click(`[data-testid="tracker-run-${pyrId}"]`))],
      ['pyramid-brain', async () => (await page.click('[data-testid="tracker-all-runs"]'), page.click('[data-testid="tracker-run-pyr-70"]'))],
      ['pike-log', async () => (await page.click('[data-testid="tracker-all-runs"]'), page.click(`[data-testid="tracker-run-${pikeId}"]`))],
      ['pike-home', async () => page.click('[data-testid="tracker-all-runs"]')],
      ['pike-open', async () => {
        await page.click(`[data-testid="tracker-run-${pikeId}"]`)
        await page.click('[data-testid="pike-door-1"]')
        await page.click('[data-testid="pike-room-status"]')
        await page.click('[data-testid="pike-status-toxic"]')
      }],
      ['pyramid-open', async () => {
        await page.click('[data-testid="tracker-all-runs"]')
        await page.click('[data-testid="tracker-run-pyr-20"]')
        // The second theme finds the category already picked on this floor.
        if (await page.$('[data-testid="pyramid-category-14"]')) await page.click('[data-testid="pyramid-category-14"]')
        await page.click(`[data-testid="pyramid-wild-${sp('sableye')}"]`)
        await page.click(`[data-testid="pyramid-wild-${sp('absol')}"]`)
      }],
    ]
    for (const [name, go] of screens) {
      await go()
      await page.waitForTimeout(250)
      const uses = await accentUses(page)
      check(`[${theme}] ${name}: accent within 2 uses`, uses.length <= 2, uses.join(' | '))
      const bs = await badgesAndShadows(page)
      check(`[${theme}] ${name}: no badge, no shadow`, bs.badges.length === 0 && bs.shadows === 0, json(bs).slice(0, 160))
      const colours = await page.evaluate(() => {
        const probe = (v) => {
          const el = document.createElement('span')
          el.style.color = `var(${v})`
          document.querySelector('.bf').appendChild(el)
          const c = getComputedStyle(el).color
          el.remove()
          return c
        }
        return { text: getComputedStyle(document.querySelector('.bf')).color, token: probe('--color-text-default'), muted: getComputedStyle(document.querySelector('.bf-cap')).color, mutedToken: probe('--color-text-muted') }
      })
      check(`[${theme}] ${name}: text and muted text are the theme's tokens`, colours.text === colours.token && colours.muted === colours.mutedToken, json(colours))
      if (theme === 'dark' || name === 'logging' || name.startsWith('pyramid') || name.startsWith('pike')) await page.screenshot({ path: shot(`${name}-${theme}`) })
      if (name === 'pike-home') await page.locator('[data-testid="insight-pike"]').screenshot({ path: shot(`pike-insights-${theme}`) })
      if (name === 'logging') await page.keyboard.press('Escape')
    }
  }
  await setTheme('light')

  // ---------------------------------------------------------------- narrow
  hr('B11. NARROW (390 px): nothing clips (phone layout stays parked)')
  await page.setViewportSize({ width: 390, height: 844 })
  for (const [name, testId] of [['home', null], ['dome', 'tracker-run-imp-dome-1'], ['factory5', 'tracker-run-imp-factory-5'], ['pyramid-log', `tracker-run-${pyrId}`], ['pyramid-open', 'tracker-run-pyr-20'], ['pike', `tracker-run-${pikeId}`]]) {
    await page.click('[data-testid="tracker-all-runs"]').catch(() => {})
    if (testId) await page.click(`[data-testid="${testId}"]`)
    await page.waitForTimeout(250)
    const fit = await page.evaluate(() => {
      const sc = document.querySelector('[data-testid="frontier-scroll-area"]').getBoundingClientRect()
      const over = []
      for (const el of document.querySelectorAll('.bf-page *')) {
        if (el.closest('.bf-tw') && !el.matches('.bf-tw')) continue // a wide table scrolls inside its wrapper
        const r = el.getBoundingClientRect()
        if (r.width && r.right > sc.right + 1) over.push(`${el.tagName.toLowerCase()}.${el.className}`.slice(0, 40))
      }
      return { page: document.documentElement.scrollWidth <= innerWidth, n: over.length, over: over.slice(0, 4) }
    })
    check(`390 px ${name}: no region runs past the scroll area`, fit.page && fit.n === 0, json(fit))
    await page.screenshot({ path: shot(`narrow-${name}`) })
    if (name === 'pike') {
      await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
      await page.screenshot({ path: shot('narrow-pike-dark') })
      await page.evaluate(() => (document.documentElement.dataset.theme = 'light'))
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  hr('B15. "SHOW ARTWORK": off by default; ticked, a 127 px card above every species picker; remembered per device')
  await page.click('[data-testid="tracker-all-runs"]').catch(() => {})
  await page.waitForSelector('[data-testid="tracker-new-run"]')
  await page.click('[data-testid="tracker-new-run"]')
  await page.waitForSelector('[data-layout="new-run-form"]')
  await page.selectOption('[data-testid="new-run-facility"]', 'factory')
  await page.click('[data-testid="tracker-start-run"]')
  await page.waitForSelector('[data-testid="log-add"]')
  const artRunId = (await readDoc()).runs.filter((r) => r.facility === 'factory').at(-1).id
  const artKey = () => page.evaluate(() => localStorage.getItem('pokeapp:tracker-artwork'))
  const artState = () => page.$eval('[data-testid="tracker-artwork"]', (e) => e.getAttribute('aria-pressed'))
  const artCards = () => page.$$eval('[data-layout="species-art"]', (e) => e.length)
  const pickers = () => page.$$eval('[data-layout="species-picker"]', (e) => e.length)
  check('off by default: the box is in the run head, unticked, and no picker draws a card', (await artState()) === 'false' && (await artCards()) === 0 && (await artKey()) == null && (await page.$eval('[data-testid="tracker-artwork"]', (e) => e.closest('[data-layout="run-head"]') != null)))
  const offWidth = await page.$eval('[data-testid="log-opponent-1"]', (e) => Math.round(e.getBoundingClientRect().width))
  await page.click('[data-testid="tracker-artwork"]')
  await page.waitForSelector('[data-layout="species-art"]')
  check('ticked: one card per species picker (three opponents, three rentals)', (await artCards()) === (await pickers()) && (await pickers()) === 6, `${await artCards()} cards, ${await pickers()} pickers`)
  await pickSpecies('log-opponent-0', 'mank', sp('mankey'))
  await pickSpecies('log-opponent-1', 'mach', sp('machamp'))
  await page.click('[data-testid="log-opponent-2-not-seen"]')
  await pickSpecies('log-rental-0', 'esp', sp('espeon'))
  await page.mouse.move(1300, 990)
  await page.waitForTimeout(400)
  const geo = await page.$$eval('[data-layout="species-art-col"]', (cols) =>
    cols.map((c) => {
      const card = c.querySelector('[data-tb="member-card"]').getBoundingClientRect()
      const input = c.querySelector('input').getBoundingClientRect()
      return { id: c.querySelector('input').dataset.testid, left: Math.round(card.left), w: Math.round(card.width), h: Math.round(card.height), inLeft: Math.round(input.left), inW: Math.round(input.width), inTop: Math.round(input.top) }
    }),
  )
  check('every card and every picker is 127 px wide, the card straight above its picker', geo.length === 6 && geo.every((g) => g.w === 127 && g.inW === 127 && g.left === g.inLeft), json(geo))
  const geoOf = Object.fromEntries(geo.map((g) => [g.id, g]))
  check('the columns line up: opponents over rentals, left edge for left edge', [0, 1, 2].every((i) => geoOf[`log-opponent-${i}`].left === geoOf[`log-rental-${i}`].left))
  check('cards and pickers line up row to row: one card height, one picker top per row', new Set(geo.map((g) => g.h)).size === 1 && new Set([0, 1, 2].map((i) => geoOf[`log-opponent-${i}`].inTop)).size === 1 && new Set([0, 1, 2].map((i) => geoOf[`log-rental-${i}`].inTop)).size === 1, json(geo.map((g) => [g.id, g.h, g.inTop])))
  const card0 = await page.$eval('[data-testid="log-opponent-0-art"]', (e) => ({
    sp: e.dataset.speciesId,
    name: e.querySelector('.tb-card-name')?.textContent,
    types: [...e.querySelectorAll('[data-ds="type-label"]')].map((t) => t.textContent).join(' '),
    img: e.querySelector('.tb-card-frame img')?.getAttribute('src') ?? '',
    ghost: e.querySelector('.tb-card-ghost')?.textContent,
    item: e.querySelector('.tb-held-item') != null,
    meta: e.querySelector('.tb-card-meta') != null,
  }))
  check('the card follows the pick: Mankey, #056, its artwork, FIGHTING; no item, nature or ability line', card0.sp === String(sp('mankey')) && card0.name === 'Mankey' && card0.ghost === '056' && /official-artwork\/56\.png$/.test(card0.img) && card0.types === 'fighting' && !card0.item && !card0.meta, json(card0))
  check('it is the Team Library card: MemberCard compact, inert', await page.$eval('[data-testid="log-opponent-0-art"] [data-tb="member-card"]', (e) => e.classList.contains('tb-card-compact') && e.querySelector('button') == null))
  const blanks = await page.$$eval('[data-layout="species-art"]', (e) => e.filter((x) => x.querySelector('.bf-art-blank')).map((x) => x.dataset.testid))
  check('not seen, and not picked yet, is the blank silhouette (Opponent 3, rentals 2 and 3)', json(blanks) === json(['log-opponent-2-art', 'log-rental-1-art', 'log-rental-2-art']), json(blanks))
  check('the blank is a muted Poké Ball, no name, no types', await page.$eval('[data-testid="log-opponent-2-art"]', (e) => e.querySelector('.tb-card-frame svg') != null && e.querySelector('img') == null && e.textContent.trim() === ''))
  await pickSpecies('log-opponent-1', 'golem', sp('golem'))
  check('a new pick redraws the card: Golem', (await page.$eval('[data-testid="log-opponent-1-art"]', (e) => e.dataset.speciesId)) === String(sp('golem')))
  const shadows = await page.$$eval('[data-layout="species-art"] *', (els) => els.filter((e) => getComputedStyle(e).boxShadow !== 'none').length)
  check('no box-shadow on any card', shadows === 0, `${shadows} elements`)
  await page.screenshot({ path: shot('artwork-factory') })

  await reopen(artRunId)
  await page.waitForSelector('[data-testid="log-add"]')
  check("after a reload the box is still ticked and the cards are back; the key is the device's, outside the tracker document", (await artState()) === 'true' && (await artCards()) === 6 && (await artKey()) === 'on' && !JSON.stringify(await readDoc()).includes('artwork'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(300)
  const artFit = await page.evaluate(() => {
    const sc = document.querySelector('[data-testid="frontier-scroll-area"]').getBoundingClientRect()
    const over = [...document.querySelectorAll('.bf-page *')].filter((el) => !el.closest('.bf-tw') && el.getBoundingClientRect().width && el.getBoundingClientRect().right > sc.right + 1)
    return { page: document.documentElement.scrollWidth <= innerWidth, n: over.length }
  })
  check('390 px with the cards: nothing runs past the scroll area', artFit.page && artFit.n === 0, json(artFit))
  await page.screenshot({ path: shot('narrow-artwork') })
  await page.setViewportSize({ width: 1440, height: 1000 })

  // A fresh Pike run: a Single trainer room shows the trainer's three pickers.
  await page.click('[data-testid="tracker-all-runs"]')
  await page.click('[data-testid="tracker-new-run"]')
  await page.waitForSelector('[data-layout="new-run-form"]')
  await page.selectOption('[data-testid="new-run-facility"]', 'pike')
  await page.click('[data-testid="tracker-start-run"]')
  await page.waitForSelector('[data-testid="pike-add"]')
  await page.click('[data-testid="pike-door-1"]')
  await page.click('[data-testid="pike-room-single"]')
  await page.waitForSelector('[data-layout="species-art"]')
  const pikeArt = await page.$$eval('[data-layout="species-art-col"]', (cols) => cols.map((c) => Math.round(c.querySelector('[data-tb="member-card"]').getBoundingClientRect().width)))
  check("the Pike draws them too: the trainer's three, every one 127 px", pikeArt.length === 3 && pikeArt.every((w) => w === 127), json(pikeArt))
  await page.screenshot({ path: shot('artwork-pike') })
  await page.click('[data-testid="tracker-artwork"]')
  await page.waitForTimeout(200)
  check('unticked: the cards go, the key says off', (await artCards()) === 0 && (await artKey()) === 'off')
  await page.click('[data-testid="tracker-all-runs"]')
  await page.click(`[data-testid="tracker-run-${artRunId}"]`)
  await page.waitForSelector('[data-testid="log-add"]')
  check('unticked, the row is as it was before the box: the picker keeps its old width', (await page.$eval('[data-testid="log-opponent-1"]', (e) => Math.round(e.getBoundingClientRect().width))) === offWidth)

  hr('CONSOLE')
  const appErrors = consoleErrors.filter((e) => !/raw\.githubusercontent|github\.com|objects\.githubusercontent|Failed to load resource/.test(e))
  check('no console errors from the app', appErrors.length === 0, appErrors.slice(0, 3).join(' | '))
} finally {
  await browser?.close()
  await dev.stop()
}

hr('SUMMARY')
log(`  ${checks - failures.length}/${checks} checks passed`)
if (failures.length) {
  log(`  FAILED: ${failures.length}`)
  for (const f of failures) log(`    - ${f}`)
  process.exit(1)
}
