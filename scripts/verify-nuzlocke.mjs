/**
 * verify:nuzlocke -- the Nuzlocke tracker (src/modules/nuzlocke/), browser-free part.
 * Pure core over the REAL encounter dump and curated files, plus the committed
 * fixture run (docs/fixtures/nuzlocke-run.json). The brief's numbers are literals.
 *
 *   npm run verify:nuzlocke
 */
import { readFileSync } from 'node:fs'
import { importTs } from './lib/tsModule.mjs'

const failures = []
let checks = 0
const hr = (t) => console.log(`\n${'='.repeat(78)}\n${t}\n${'='.repeat(78)}`)
function check(label, ok, detail = '') {
  checks++
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`)
  if (!ok) failures.push(label)
}
const json = (p) => JSON.parse(readFileSync(p, 'utf8'))

const areasMod = await importTs('src/modules/nuzlocke/areas.ts')
const unlocksMod = await importTs('src/modules/nuzlocke/unlocks.ts')
const modelMod = await importTs('src/modules/nuzlocke/model.ts')
const dupesMod = await importTs('src/modules/nuzlocke/dupes.ts')
const covMod = await importTs('src/modules/nuzlocke/coverage.ts')
const repelMod = await importTs('src/modules/nuzlocke/repel.ts')
const rulesMod = await importTs('src/modules/nuzlocke/rules.ts')
const bossMod = await importTs('src/modules/nuzlocke/bosses.ts')

const rows = json('public/data/encounters/emerald.json')
const areaRecs = json('public/data/curated/nuzlocke-areas.json').records
const unlockRecs = json('public/data/curated/nuzlocke-unlocks.json').records
const species = json('public/data/species.json')
const allAreas = areasMod.curatedFor(areaRecs, 3, 'emerald')
const areas = areasMod.orderedAreas(allAreas)
const defs = areasMod.curatedFor(unlockRecs, 3, 'emerald')
const byArea = areasMod.groupRowsByArea(rows, areas)
const fixture = json('docs/fixtures/nuzlocke-run.json')

// A line is every species sharing the chain id (the app uses chainForGeneration; Gen 3 has no leak to test here).
const lineOf = (id) => Object.values(species).filter((s) => s.evolution_chain_id === species[id].evolution_chain_id).map((s) => s.id ?? Number(Object.keys(species).find((k) => species[k] === s)))

hr('1. ROUTE 104 WALK EQUALS THE BRIEF')
{
  const walk = (byArea.get('route-104') ?? []).filter((r) => r.method === 'walk')
  const pct = (id) => areasMod.chanceOf(walk, id)
  const lv = (id) => areasMod.levelRange(walk, id).join('-')
  const got = { Poochyena: [pct(261), lv(261)], Marill: [pct(183), lv(183)], Wurmple: [pct(265), lv(265)], Taillow: [pct(276), lv(276)], Wingull: [pct(278), lv(278)] }
  const want = { Poochyena: [40, '4-5'], Marill: [20, '4-5'], Wurmple: [20, '4-4'], Taillow: [10, '4-5'], Wingull: [10, '3-5'] }
  check('Poochyena 4-5 40%, Marill 4-5 20%, Wurmple 4 20%, Taillow 4-5 10%, Wingull 3-5 10%', JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got))
  check('walk has exactly 5 species', new Set(walk.map((r) => r.species_id)).size === 5)
}

hr('2. UNLOCKS GATE METHODS, TICKING FLIPS EVERY AREA')
{
  const base = modelMod.newRun('t', 'emerald')
  const oldRodAreas = areas.filter((a) => areasMod.areaMethods(base, a.id, byArea.get(a.id), defs).some((m) => m.method === 'old-rod'))
  const lockedAll = oldRodAreas.every((a) => areasMod.areaMethods(base, a.id, byArea.get(a.id), defs).find((m) => m.method === 'old-rod').locked === 'old-rod')
  check('old-rod appears in 44 areas, all locked', oldRodAreas.length === 44 && lockedAll, `${oldRodAreas.length}`)
  const ticked = modelMod.withUnlock(base, 'old-rod', true)
  const openAll = oldRodAreas.every((a) => areasMod.areaMethods(ticked, a.id, byArea.get(a.id), defs).find((m) => m.method === 'old-rod').locked === null)
  check('ticking old-rod opens it in all 44 areas', openAll)
  check('walk and source methods are never locked', areasMod.areaMethods(base, 'route-104', byArea.get('route-104'), defs).find((m) => m.method === 'walk').locked === null)
  const counts = unlocksMod.unlockCounts(defs, byArea)
  check('Old Rod: 3 species in 44 areas', JSON.stringify(counts.get('old-rod')) === '{"species":3,"areas":44}', JSON.stringify(counts.get('old-rod')))
  check('Surf: 16 species in 44 areas', JSON.stringify(counts.get('surf')) === '{"species":16,"areas":44}', JSON.stringify(counts.get('surf')))
}

hr('3. FIXTURE RUN: STATES AND BOARD SECTIONS')
{
  const run = fixture
  check('route-101 first encounter is the Zigzagoon (the starter gift is exempt)', areasMod.areaState(run, 'route-101') === 'caught' && areasMod.areaHasExtra(run, 'route-101'))
  check('route-102 caught, route-103 fled, route-105 open', areasMod.areaState(run, 'route-102') === 'caught' && areasMod.areaState(run, 'route-103') === 'fled' && areasMod.areaState(run, 'route-105') === 'open')
  const sec = areasMod.boardSections(run, areas, byArea, defs)
  check('route-104 (caught on walk) is done, not open', sec.done.includes('route-104') && !sec.open.includes('route-104'))
  check('route-105 (water only) waits on an unlock', sec.waiting.includes('route-105'))
  check('route-106 (water only) waits, route-110 (walk) is open', sec.waiting.includes('route-106') && sec.open.includes('route-110'))
  const total = sec.open.length + sec.waiting.length + sec.done.length + sec.noWild.length
  check('sections partition every visible area', total === areas.length, `${total}/${areas.length}`)
  check('board counts (literal)', JSON.stringify([sec.open.length, sec.waiting.length, sec.done.length, sec.noWild.length]) === JSON.stringify([34, 26, 4, 20]), JSON.stringify([sec.open.length, sec.waiting.length, sec.done.length, sec.noWild.length]))
  // Any kind of encounter spends the area; only the starter is exempt (owner, 2026-12-23).
  const ev = (id, area, source, speciesId, method) => ({ id, at: '2026-12-23T00:00:00.000Z', type: 'encounter', area, outcome: 'caught', speciesId, source, method })
  const fossil = modelMod.withEvent(run, ev('f1', 'rustboro-city', 'gift', 345, 'gift'))
  const fsec = areasMod.boardSections(fossil, areas, byArea, defs)
  check('a fossil in Rustboro (no wild rows) spends it: caught, done', areasMod.areaState(fossil, 'rustboro-city') === 'caught' && fsec.done.includes('rustboro-city') && !fsec.noWild.includes('rustboro-city'))
  check('Rustboro gift rows close once its encounter is spent', areasMod.areaMethods(fossil, 'rustboro-city', byArea.get('rustboro-city'), defs).every((m) => m.used))
  const giftFirst = modelMod.withEvent(run, ev('g1', 'route-119', 'gift', 351, 'gift'))
  check('a gift on a route with wild rows spends it (route-119 done)', areasMod.areaState(giftFirst, 'route-119') === 'caught' && areasMod.boardSections(giftFirst, areas, byArea, defs).done.includes('route-119'))
  const noExempt = { ...run, rules: { ...run.rules, exemptGiftsTradesStarter: false } }
  check('rule off: the starter is the first encounter of route-101', areasMod.firstEncounter(noExempt, 'route-101').id === 'e1' && areasMod.firstEncounter(run, 'route-101').id === 'e2')
  const withClause = { ...run, rules: { ...run.rules, encounterMethodClause: true } }
  const m104 = areasMod.areaMethods(withClause, 'route-104', byArea.get('route-104'), defs)
  check('method clause: walk used, old-rod unused', m104.find((m) => m.method === 'walk').used && !m104.find((m) => m.method === 'old-rod').used)
}

hr('4. DUPES CLAUSE')
{
  const wurmple = 265
  const block = dupesMod.dupeBlock(fixture, wurmple, lineOf)
  check('Wurmple blocked by the Silcoon catch (route-102)', block?.speciesId === 266 && block.area === 'route-102')
  check('rule off: not blocked', dupesMod.dupeBlock({ ...fixture, rules: { ...fixture.rules, dupesClause: false } }, wurmple, lineOf) === null)
  check('a dead line member still blocks', dupesMod.isDead(fixture, block) && dupesMod.dupeBlock(fixture, wurmple, lineOf) !== null)
  const st = covMod.speciesStatus(fixture, wurmple, areas, byArea, defs, lineOf)
  check('Wurmple status is blocked', st.kind === 'blocked' && st.by === 266, JSON.stringify(st))
  check('Taillow caught, Silcoon dead', covMod.speciesStatus(fixture, 276, areas, byArea, defs, lineOf).kind === 'caught' && covMod.speciesStatus(fixture, 266, areas, byArea, defs, lineOf).kind === 'dead')
  const surfOnly = covMod.speciesStatus(fixture, 279, areas, byArea, defs, lineOf)
  check('Pelipper only behind Surf: locked', surfOnly.kind === 'locked' && surfOnly.unlock === 'surf', JSON.stringify(surfOnly))
  const poochy = covMod.speciesStatus(fixture, 261, areas, byArea, defs, lineOf)
  check('Poochyena still available somewhere', poochy.kind === 'available' && poochy.where.length > 0)
}

hr('5. REPEL')
{
  const surf119 = (byArea.get('route-119') ?? []).filter((r) => r.method === 'surf')
  const r31 = repelMod.repel(surf119, 31)
  check('Route 119 surf, lead 31: Tentacool only', JSON.stringify(r31.appears) === '[72]', JSON.stringify(r31))
  check('lead 25: all three', repelMod.repel(surf119, 25).appears.length === 3)
  const iso = repelMod.isolate(surf119, 279)
  check('target Pelipper: overlap with Tentacool', 'cannot' in iso && iso.cannot.includes(72), JSON.stringify(iso))
  check('target Tentacool: lead 31', repelMod.isolate(surf119, 72).lead === 31, JSON.stringify(repelMod.isolate(surf119, 72)))
  const tab31 = repelMod.repelTable(surf119, 31)
  check('repel table: lead 31 lets only Tentacool through, at Lv 31-35', tab31.filter((t) => t.through).length === 1 && JSON.stringify(tab31[0].through) === '[31,35]' && tab31[0].speciesId === 72)
  check('Repel applies to walking, surfing and Rock Smash, not rods (pokeemerald)', ['walk', 'surf', 'rock-smash'].every((m) => repelMod.REPEL_METHODS.has(m)) && !['old-rod', 'good-rod', 'super-rod'].some((m) => repelMod.REPEL_METHODS.has(m)))
}

hr('6. CURATED FILES')
{
  const locs = new Set(rows.map((r) => r.location_id))
  const cover = new Map()
  for (const a of allAreas) for (const id of a.locationIds) cover.set(id, (cover.get(id) ?? 0) + 1)
  check('every dump location covered exactly once', [...locs].every((l) => cover.get(l) === 1) && [...cover.keys()].every((l) => locs.has(l)))
  check('areas run in game order, cities included', ['littleroot-town', 'route-101', 'oldale-town', 'route-103', 'route-102', 'petalburg-city', 'route-104'].every((id, i) => areas[i].id === id), areas.slice(0, 8).map((x) => x.id).join(','))
  check('every Hoenn town is an area', ['oldale-town', 'mauville-city', 'verdanturf-town', 'fallarbor-town', 'rustboro-city', 'lavaridge-town', 'fortree-city'].every((id) => areas.some((x) => x.id === id)))
  const locAreas = json('public/data/locations.json').areas
  const baseOf = (locId) => Object.values(locAreas).filter((x) => x.location_id === locId).map((x) => x.display_name.replace(/\s*\(.*\)\s*$/, '')).sort((p, q) => p.length - q.length)[0]
  const lab = (id) => { const x = locAreas[String(id)]; return areasMod.subAreaLabel(x.display_name, x.name, baseOf(x.location_id)) }
  const overs = []
  for (const m of areasMod.PERCENT_METHODS) {
    const sums = new Map()
    for (const r of rows) if (r.method === m) sums.set(r.location_area_id, (sums.get(r.location_area_id) ?? 0) + r.chance)
    for (const [id, t] of sums) if (Math.abs(t - 100) > 0.5) overs.push(`${m}@${id}=${t}`)
  }
  check('slot chances add up to 100 per floor', overs.length === 0, overs.slice(0, 4).join(','))
  const pyre = areaRecs.find((r) => r.id === 'mt-pyre').generations['3'].emerald.locationIds
  const pyreFloors = [...new Set(rows.filter((r) => pyre.includes(r.location_id)).map((r) => r.location_area_id))].sort((p, q) => p - q).map(lab)
  check('Mt. Pyre floors are told apart', JSON.stringify(pyreFloors) === '["1F","2F","3F","4F","5F","6F","Outside","Summit"]', pyreFloors.join(','))
  const perLoc = new Map(); for (const r of rows) { const k = r.location_id; const set = perLoc.get(k) ?? new Map(); set.set(r.location_area_id, lab(r.location_area_id)); perLoc.set(k, set) }
  const clash = [...perLoc].filter(([, m]) => new Set(m.values()).size !== m.size).map(([k, m]) => `${k}:${[...m.values()]}`)
  check('floor labels are unique inside a location', clash.length === 0, clash.slice(0, 3).join(' | '))
  check('orders unique', new Set(allAreas.map((a) => a.order)).size === allAreas.length)
  check('every area has a source', allAreas.every((a) => a.source.length > 0))
  const methods = new Set(rows.map((r) => r.method))
  const unmapped = [...methods].filter((m) => m !== 'walk' && !unlocksMod.SOURCE_METHODS.has(m) && !unlocksMod.unlockFor(m, defs))
  check('every method is walk, a source kind or unlocked by an entry', JSON.stringify(unmapped.sort()) === '["feebas-tile-fishing"]', unmapped.join(','))
  check('every unlock has a source', defs.every((d) => d.source.length > 0))
}

hr('6b. RUN CORE: party, deaths, revive ban, rules apply retroactively')
{
  let r = modelMod.newRun('core', 'emerald')
  const ev = (i) => ({ id: `e${i}`, at: '2026-01-01T00:00:00Z' })
  for (let i = 1; i <= 8; i++) r = modelMod.withEvent(r, { ...ev(i), type: 'encounter', area: `a${i}`, outcome: 'caught', speciesId: 10 + i, level: 5 })
  let slots = modelMod.slotsOf(r)
  check('the first six catches are the party, the rest box', [...slots.values()].filter((x) => x === 'party').length === 6 && slots.get('e7') === 'box')
  check('the party is capped at six', modelMod.withSlot(r, 'e7', 'party', ev(90)) === r)
  r = modelMod.withSlot(r, 'e1', 'box', ev(91))
  r = modelMod.withSlot(r, 'e7', 'party', ev(92))
  slots = modelMod.slotsOf(r)
  check('boxing one frees a party slot', slots.get('e1') === 'box' && slots.get('e7') === 'party')
  r = modelMod.withDeath(r, 'e2', 'a5', ' Roxanne crit ', ev(93))
  const death = r.events.find((x) => x.type === 'death')
  check('a death carries area and trimmed cause', death.area === 'a5' && death.cause === 'Roxanne crit')
  check('a catch dies once only', modelMod.withDeath(r, 'e2', 'a5', 'again', ev(94)) === r)
  check('a dead catch leaves the party', !modelMod.slotsOf(r).has('e2'))
  check('No revives: a death cannot be undone', modelMod.withRevive(r, 'e2') === r)
  const open = { ...r, rules: { ...r.rules, reviveBan: false } }
  check('With the ban off a revive removes the death', !modelMod.deadIds(modelMod.withRevive(open, 'e2')).has('e2'))
  // rules are read live: flipping the method clause re-evaluates old events
  const defs = JSON.parse(readFileSync('public/data/curated/nuzlocke-unlocks.json', 'utf8')).records
  const unlocks = areasMod.curatedFor(defs, 3, 'emerald')
  const areasList = areasMod.orderedAreas(areasMod.curatedFor(areaRecs, 3, 'emerald'))
  const byArea = areasMod.groupRowsByArea(rows, areasList)
  let q = modelMod.newRun('rules', 'emerald')
  q = modelMod.withEvent(q, { ...ev(1), type: 'encounter', area: 'route-102', outcome: 'caught', speciesId: 263, level: 3, method: 'walk', source: 'wild' })
  const before = areasMod.areaMethods(q, 'route-102', byArea.get('route-102'), unlocks).filter((m) => m.wild).every((m) => m.used)
  q = { ...q, rules: { ...q.rules, encounterMethodClause: true } }
  const after = areasMod.areaMethods(q, 'route-102', byArea.get('route-102'), unlocks)
  check('a rule change re-reads past events (method clause)', before === true && after.some((m) => m.wild && !m.used) === (after.filter((m) => m.wild).length > 1))
}

hr('6c. BOSSES, LEVEL CAP, SOUL LINK')
{
  const tr = json('public/data/trainers/emerald.json').trainers
  const bosses = bossMod.bossesOf(tr)
  check('13 bosses: 8 gyms, 4 Elite Four, the Champion', bosses.length === 13 && bosses.filter((b) => b.kind === 'gym').length === 8 && bosses.filter((b) => b.kind === 'elite').length === 4 && bosses[12].kind === 'champion', bosses.map((b) => b.name).join(','))
  check('first fights only, in play order', bosses.slice(0, 3).map((b) => b.name).join() === 'Roxanne,Brawly,Wattson' && bosses[7].name === 'Juan' && bosses[12].name === 'Wallace')
  check('caps match the aces (Roxanne 15, Juan 46, Wallace 58)', bosses[0].cap === 15 && bosses[7].cap === 46 && bosses[12].cap === 58)
  check('every boss has a label for the full list (Gym 1..8, Elite Four, Champion)', bosses.map((_, i) => bossMod.bossKindLabel(bosses, i)).join() === 'Gym 1,Gym 2,Gym 3,Gym 4,Gym 5,Gym 6,Gym 7,Gym 8,Elite Four,Elite Four,Elite Four,Elite Four,Champion')
  let r = modelMod.newRun('boss', 'emerald')
  const st = (i) => ({ id: `b${i}`, at: '2026-01-01T00:00:00Z' })
  check('next boss follows the count', bossMod.nextBoss(bosses, modelMod.bossesBeaten(r)).name === 'Roxanne')
  r = modelMod.withBoss(modelMod.withBoss(r, st(1)), st(2))
  check('two wins: Wattson is next', bossMod.nextBoss(bosses, modelMod.bossesBeaten(r)).name === 'Wattson')
  check('undo takes the newest win back', modelMod.bossesBeaten(modelMod.withoutBoss(r)) === 1)
  check('the Soul Link preset turns the rule on, Standard leaves it off', rulesMod.PRESETS.soulLink.soulLink === true && rulesMod.PRESETS.standard.soulLink === false)
  check('old stored rules gain soulLink=false', rulesMod.normaliseRules({ dupesClause: false }).soulLink === false)
}

hr('7. DOCUMENT')
{
  const doc = { schemaVersion: 1, activeId: fixture.id, runs: [fixture] }
  const norm = modelMod.normaliseNuzlocke(JSON.parse(JSON.stringify(doc)))
  check('normalise keeps the fixture run intact', JSON.stringify(norm.runs[0].events) === JSON.stringify(fixture.events) && norm.activeId === fixture.id)
  check('junk reads as empty', modelMod.normaliseNuzlocke('x').runs.length === 0 && modelMod.isNuzlockeEmpty(modelMod.normaliseNuzlocke(null)))
  const merged = modelMod.mergeNuzlocke(norm, { ...norm, runs: [fixture, { ...fixture, id: 'run-two' }] })
  check('merge appends only new runs', merged.runs.length === 2)
  const r2 = modelMod.withEvent(fixture, { id: 'x', at: 'now', type: 'badge', n: 1 })
  check('append-only: original untouched', fixture.events.length === 6 && r2.events.length === 7)
  check('partial rules read as a full set', Object.keys(rulesMod.normaliseRules({ dupesClause: false })).length === rulesMod.RULE_KEYS.length && rulesMod.normaliseRules({ dupesClause: false }).dupesClause === false)
}

console.log(`\n${checks - failures.length}/${checks} checks passed`)
if (failures.length) {
  console.log(`FAILED: ${failures.join('; ')}`)
  process.exit(1)
}
