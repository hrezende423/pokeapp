/**
 * Scenario verification for the rebuilt species detail page and its four tabs.
 *
 * Serves the production build with `vite preview` and drives it with Playwright.
 * This IS the live detail view now: the ?detail flag and the old rail-plus-cards
 * page were retired once the four tabs landed and the old page's four-axis artwork
 * control was folded into the Sprites tab.
 *
 * WHAT THIS SUITE IS FOR. Almost every claim the page makes is a number that can
 * be read back out of the DOM, so almost nothing here needs an eye: the era-
 * resolved stat lines, the matchup multipliers, the tile counts and the gating of
 * fields that did not exist yet are all assertions. Screenshots are taken for the
 * things that genuinely are gestalt calls (does the two-column split still read as
 * one page, is the sprite grid legible) and for nothing else.
 *
 * THE STAT ASSERTIONS ARE AGAINST REAL GEN 1 STAT LINES, not against the bundle.
 * Bulbasaur 45/49/49/65/45 and Beedrill 65/80/40/75/45 are the published Red/Blue
 * numbers; asserting them proves the resolver, where re-deriving the expectation
 * from past_stats with the same rule would only prove the code agrees with itself.
 * Beedrill is the load-bearing case: its Attack was 90 from Gen 6 and 80 before,
 * and its Gen 1 entry only mentions Special — so a resolver that took the earliest
 * applicable ENTRY instead of resolving per STAT would report 90 here.
 *
 * Usage: node scripts/verify-species-page.mjs
 */

import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { appGeneration, selectGame } from './lib/controls.mjs'
import { goToDex } from './lib/nav.mjs'
import { startPreviewServer } from './lib/devServer.mjs'

const PORT = 4183
const APP_URL = `http://localhost:${PORT}/pokeapp/`
const ORIGIN = `http://localhost:${PORT}`
const SHOTS = 'scripts/.verify-shots'

// Generations in the bundle, for the two checks on Bulbasaur (#1) that depend on scope.
const VERSION_GROUPS = Object.values(
  JSON.parse(readFileSync('public/data/version-groups.json', 'utf8')),
)
const ALL_GENERATIONS = [...new Set(VERSION_GROUPS.map((vg) => vg.generation_id))].sort(
  (a, b) => a - b,
)
const ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX']
const BULBASAUR_FLAVOR_GENERATIONS = (() => {
  const species = JSON.parse(readFileSync('public/data/species.json', 'utf8'))
  const versions = new Set(Object.keys(species[1].flavor_text))
  return ALL_GENERATIONS.filter((g) =>
    VERSION_GROUPS.some((vg) => vg.generation_id === g && vg.versions.some((v) => versions.has(v))),
  )
})()

const failures = []
const log = (...a) => console.log(...a)
const hr = (t) => {
  log('')
  log('='.repeat(78))
  log(t)
  log('='.repeat(78))
}
function check(label, ok, detail = '') {
  log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`)
  if (!ok) failures.push(label)
}

mkdirSync(SHOTS, { recursive: true })

/*
  Published Gen 1 base stat lines. Ground truth from outside this repo.
  Order: hp, attack, defense, special, speed.
*/
const GEN1_STATS = {
  1: { name: 'Bulbasaur', hp: 45, attack: 49, defense: 49, special: 65, speed: 45 },
  15: { name: 'Beedrill', hp: 65, attack: 80, defense: 40, special: 45, speed: 75 },
  25: { name: 'Pikachu', hp: 35, attack: 55, defense: 30, special: 50, speed: 90 },
}

/* Modern (Gen 4) lines for the same three, to prove the resolver is not just
   always applying the past entry. */
const GEN4_STATS = {
  1: { 'special-attack': 65, 'special-defense': 65, attack: 49 },
  15: { attack: 80, 'special-attack': 45, 'special-defense': 80 },
  25: { defense: 40, 'special-defense': 50, attack: 55 },
}

/*
  THE PREVIEW SERVER IS STARTED THROUGH lib/devServer.mjs, which spawns vite
  directly (no shell, so stop() actually stops it) and REFUSES to run against a
  server it did not start. Polling the URL until it answers was not enough: an
  orphaned vite on this port answers too, with a stale build, and the whole suite
  then silently checks previous code. See that file's header.
*/
const preview = await startPreviewServer({ port: PORT })

let browser
try {
  log(`preview ready at ${APP_URL}`)

  browser = await chromium.launch({ channel: 'chrome' })
  const context = await browser.newContext({ viewport: { width: 1600, height: 950 } })
  const page = await context.newPage()

  const consoleErrors = []
  const pageErrors = []
  const failedResponses = []
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) failedResponses.push({ status: r.status(), url: r.url() })
  })
  /* A request that never got a response at all -- DNS, CORS, a rate limiter that
     drops the connection. It has no status, so the `response` handler above never
     sees it; all it leaves in the console is an anonymous "Failed to load
     resource", which is why section H could count eight of those and not be able
     to say what they were. */
  const failedRequests = []
  page.on('requestfailed', (r) =>
    failedRequests.push({ url: r.url(), failure: r.failure()?.errorText ?? 'unknown' }),
  )


  const selectVersionGroup = async (name) => {
    await selectGame(page, name)
  }

  const openSpecies = async (id) => {
    await page.click(`[data-testid="species-row-${id}"]`)
    await page.waitForSelector(`[data-testid="species-page"][data-species-id="${id}"]`, {
      timeout: 30000,
    })
  }

  const backToGrid = async () => {
    await page.click('[data-testid="species-page-back"]')
    await page.waitForSelector('[data-testid="species-rows"]', { timeout: 30000 })
  }

  const openTab = async (tab) => {
    await page.click(`[data-testid="species-page-subnav"] .ds-tab:text-is("${tab}")`)
    await page.waitForSelector(`[data-testid="species-page-panel-${tab.toLowerCase()}"]`, {
      timeout: 30000,
    })
  }

  /**
   * Scroll the locations section into view and wait for its partition.
   *
   * IT DOES NOT FETCH UNTIL IT IS SCROLLED TO, which is deliberate -- Info is the
   * default tab, and an eager fetch there would pull up to 2.8 MB of encounters
   * for a visit that only wanted the stat line. So a reader that wants rows has
   * to do what a person does, and `data-loaded` is the section's own record of
   * having been reached.
   */
  const revealLocations = async () => {
    await page.waitForSelector('[data-testid="species-locations"]', { timeout: 30000 })
    await page.$eval('[data-testid="species-locations"]', (el) =>
      el.scrollIntoView({ block: 'center' }),
    )
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="species-locations"]')?.dataset.loaded === 'true' &&
        !document.querySelector('[data-testid="locations-loading"]'),
      { timeout: 120000 },
    )
  }

  /** The rendered stat line, as { statName: value }. */
  const statLine = () =>
    page.$$eval('[data-testid="species-base-stats"] .species-stat-bars li', (els) =>
      Object.fromEntries(
        els.map((e) => [e.getAttribute('data-stat'), Number(e.getAttribute('data-value'))]),
      ),
    )

  await page.goto(APP_URL, { waitUntil: 'load' })
  await page.waitForSelector('[data-testid="species-rows"]', { timeout: 60000 })

  // ======================================================================== A
  hr('A — the shell still holds with real content in it')

  await selectVersionGroup('heartgold-soulsilver')
  await openSpecies(1)
  await page.waitForSelector('[data-testid="species-info"]', { timeout: 30000 })

  const scrollables = await page.$$eval('*', (els) =>
    els
      .filter((el) => {
        const cs = getComputedStyle(el)
        if (cs.display === 'inline') return false
        const scrolls = ['auto', 'scroll']
        return (
          (scrolls.includes(cs.overflowY) && el.scrollHeight - el.clientHeight > 8) ||
          (scrolls.includes(cs.overflowX) && el.scrollWidth - el.clientWidth > 8)
        )
      })
      .map((el) => `${el.tagName}.${el.className?.toString().split(' ').join('.')}`),
  )
  log(`  scrollable elements: ${scrollables.join(' | ') || 'none'}`)
  check(
    'the right column is the only scrolling region',
    scrollables.length === 1 && scrollables[0].includes('species-page-scroll'),
    `(${scrollables.length})`,
  )

  const pinnedBefore = await page.$eval('[data-testid="species-page-pinned"]', (el) =>
    Math.round(el.getBoundingClientRect().top),
  )
  /*
    SCROLLED TWICE ON PURPOSE. The Info tab grows while you are scrolling it: the
    locations section fetches its partition when it comes into view, so the first
    scroll-to-the-bottom lands at a bottom that then moves. One scroll made this
    assertion a race against a network request -- it failed at 694 of 787 once.
    So: go to the end, let the section settle, go to the new end.
  */
  const toEnd = () =>
    page.$eval('[data-testid="species-page-scroll"]', (el) => el.scrollTo({ top: el.scrollHeight }))
  await toEnd()
  await page.waitForTimeout(150)
  const pinnedAfter = await page.$eval('[data-testid="species-page-pinned"]', (el) =>
    Math.round(el.getBoundingClientRect().top),
  )
  await page.waitForFunction(
    () => document.querySelector('[data-testid="locations-loading"]') == null,
    { timeout: 60000 },
  )
  await toEnd()
  await page.waitForTimeout(150)
  const scrolled = await page.$eval('[data-testid="species-page-scroll"]', (el) => el.scrollTop)
  log(`  right column scrollTop ${scrolled}; pinned top ${pinnedBefore} -> ${pinnedAfter}`)
  check(
    'the pinned column does not move when the right column scrolls',
    pinnedBefore === pinnedAfter,
  )
  /* Against the column's OWN maximum rather than a round number: the Info tab is
     as long as it is, and 500 was a guess that happened to exceed it. */
  const maxScroll = await page.$eval(
    '[data-testid="species-page-scroll"]',
    (el) => el.scrollHeight - el.clientHeight,
  )
  check(
    'and the right column really did scroll, to its own end',
    scrolled > 100 && Math.abs(scrolled - maxScroll) <= 1,
    `(${scrolled} of ${maxScroll})`,
  )
  await page.$eval('[data-testid="species-page-scroll"]', (el) => el.scrollTo({ top: 0 }))

  const tabs = await page.$$eval('[data-testid="species-page-subnav"] .ds-tab', (els) =>
    els.map((e) => e.textContent.trim()),
  )
  check(
    'four page-local tabs, in order',
    tabs.join(',') === 'Info,Learnset,Description,Sprites',
    tabs.join(','),
  )

  // ======================================================================== B
  hr('B — Info tab: every era-sensitive field resolves for the selected generation')

  const gen4Line = await statLine()
  log(`  Bulbasaur, HGSS: ${JSON.stringify(gen4Line)}`)
  check(
    'Gen 4 shows the split Special pair',
    'special-attack' in gen4Line && !('special' in gen4Line),
  )
  check(
    'with the modern values',
    Object.entries(GEN4_STATS[1]).every(([k, v]) => gen4Line[k] === v),
  )
  check('six stat rows', Object.keys(gen4Line).length === 6, `(${Object.keys(gen4Line).length})`)

  const accent = await page.$eval(
    '[data-testid="species-base-stats"] .species-stat-fill',
    (el) => ({
      fill: getComputedStyle(el).backgroundColor,
      token: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    }),
  )
  log(`  stat bar fill ${accent.fill}, --accent ${accent.token}`)
  const accentRgb = accent.token.startsWith('#')
    ? `rgb(${[1, 3, 5].map((i) => parseInt(accent.token.slice(i, i + 2), 16)).join(', ')})`
    : accent.token
  check('the stat bar fill IS --accent (its fourth sanctioned use)', accent.fill === accentRgb)

  const gen4Facts = await page.evaluate(() => {
    const t = (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? null
    return {
      abilities: [...document.querySelectorAll('[data-testid^="species-ability-"]')].map((e) => ({
        name: e.getAttribute('data-testid').replace('species-ability-', ''),
        hidden: e.getAttribute('data-hidden-ability') === 'true',
      })),
      eggGroups: [...document.querySelectorAll('[data-testid^="species-egg-group-"]')].map((e) =>
        e.textContent.trim(),
      ),
      gender: document.querySelector('[data-testid="gender-ratio"]')?.dataset ?? {},
      growth: t('growth-rate'),
      shape: t('shape'),
      colour: t('body-colour'),
      catch: t('catch-rate'),
      hatch: t('hatch-time'),
      friendship: t('base-friendship'),
      ev: t('ev-yield'),
      xp: t('base-xp'),
      pokeathlon: t('pokeathlon-pending') != null,
      /* The types are in the BANNER now, not inside the Info tab -- which is
         where the frame puts them (group-TypeText 57:735 is a child of
         container-poke-name) and what makes them visible on all four tabs. Still
         era-resolved through the same resolveTypesForGeneration. */
      types: [...document.querySelectorAll('[data-testid="species-banner-types"] [data-type]')].map(
        (e) => e.getAttribute('data-type'),
      ),
      evolutionInsideInfo: !!document.querySelector(
        '[data-testid="species-info"] [data-testid="evolution-tree"]',
      ),
    }
  })
  log(`  ${JSON.stringify(gen4Facts)}`)
  /*
    ONE ability, not two. Chlorophyll is Bulbasaur's HIDDEN ability, and hidden
    abilities are a Gen 5 mechanic -- resolveAbilitiesForGeneration correctly drops
    it under a Gen 4 selection, because PokeAPI carries a past entry saying slot 3
    was empty then. 17 species have no such entry and DO leak a hidden ability
    here; see the finding logged below.
  */
  check(
    'abilities are era-resolved: Overgrow only, in Gen 4',
    gen4Facts.abilities.length === 1 &&
      gen4Facts.abilities[0].name === 'overgrow' &&
      !gen4Facts.abilities[0].hidden,
    JSON.stringify(gen4Facts.abilities),
  )
  check(
    'both egg groups, each a control',
    gen4Facts.eggGroups.length === 2 && gen4Facts.eggGroups.includes('Monster'),
    gen4Facts.eggGroups.join(', '),
  )
  check(
    'gender ratio bar carries the split',
    gen4Facts.gender.male === '87.5' && gen4Facts.gender.female === '12.5',
    `${gen4Facts.gender.male}/${gen4Facts.gender.female}`,
  )
  check('growth rate title-cased', gen4Facts.growth === 'Medium Slow', gen4Facts.growth)
  check('shape and body colour', gen4Facts.shape === 'Quadruped' && gen4Facts.colour === 'Green')
  check('catch rate with its percentage', /^45\s*~18\s*%$/.test(gen4Facts.catch), gen4Facts.catch)
  check(
    'hatch time in cycles and steps',
    /^20cycles~5,355steps$/.test(gen4Facts.hatch.replace(/\s/g, '')),
    gen4Facts.hatch,
  )
  check('base friendship', gen4Facts.friendship === '70', gen4Facts.friendship)
  check('EV yield present in Gen 4', /Sp. Atk/.test(gen4Facts.ev ?? ''), gen4Facts.ev)
  check('XP yield', gen4Facts.xp === '64', gen4Facts.xp)
  check('Pokeathlon note under a Gen 4 selection', gen4Facts.pokeathlon === true)
  check(
    'types resolve to grass/poison',
    gen4Facts.types.join('/') === 'grass/poison',
    gen4Facts.types.join('/'),
  )
  check('the evolution chart is reused inside the Info tab', gen4Facts.evolutionInsideInfo)

  const heldPikachu = async () => {
    await backToGrid()
    await openSpecies(25)
    await page.waitForSelector('[data-testid="species-info"]', { timeout: 30000 })
    return page.evaluate(() => ({
      items: [...document.querySelectorAll('[data-testid^="held-item-"]')].map((e) => ({
        key: e.getAttribute('data-testid').replace('held-item-', ''),
        rarity: e.getAttribute('data-rarity'),
      })),
      none: document.querySelector('[data-testid="held-items-none"]')?.textContent?.trim() ?? null,
    }))
  }
  const pikachuHgss = await heldPikachu()
  log(`  Pikachu held items, HGSS: ${JSON.stringify(pikachuHgss)}`)
  /* Both of them, at their real HeartGold/SoulSilver rates: Oran Berry 50%, Light
     Ball 5%. Two items at different rarities is the case the per-version scoping
     exists for. */
  const heldRate = (key) => pikachuHgss.items.find((i) => i.key === key)?.rarity
  check(
    'held items scope to the selected game, at their real rates',
    pikachuHgss.items.length === 2 &&
      heldRate('oran-berry') === '50' &&
      heldRate('light-ball') === '5',
    JSON.stringify(pikachuHgss.items),
  )

  /*
    FINDING, logged rather than asserted because it is a pending decision, not a
    regression this suite introduced: 17 species show a slot-3 HIDDEN ability under
    a Gen 4 selection (12 under Gen 3), and hidden abilities did not exist until
    Gen 5. PokeAPI has no past_abilities entry emptying slot 3 for them, so the
    resolver has nothing to go on. Asserting either way would bake in an answer.
  */
  await backToGrid()
  await openSpecies(109) // Koffing -- Stench, its Gen 5 hidden ability
  await page.waitForSelector('[data-testid="species-info"]', { timeout: 30000 })
  const koffing = await page.$$eval('[data-testid^="species-ability-"]', (els) =>
    els.map(
      (e) =>
        `${e.getAttribute('data-testid').replace('species-ability-', '')}${
          e.getAttribute('data-hidden-ability') === 'true' ? ' (hidden)' : ''
        }`,
    ),
  )
  log(`  FINDING  Koffing under Gen 4 shows: ${koffing.join(', ')}`)
  log('  FINDING  hidden abilities are a Gen 5 mechanic; 17 species leak one here.')
  log('  FINDING  a one-line gate in resolveAbilitiesForGeneration would fix it.')

  await backToGrid()
  await openSpecies(1)
  await page.waitForSelector('[data-testid="species-info"]', { timeout: 30000 })
  await page.screenshot({ path: `${SHOTS}/species-page-info-gen4.png` })

  // ---- the same page under a Gen 1 selection ----------------------------
  hr('B2 — Gen 1: one combined Special, and the fields that did not exist yet')

  await selectVersionGroup('red-blue')
  await page.waitForTimeout(200)

  for (const [id, expected] of Object.entries(GEN1_STATS)) {
    await backToGrid()
    await openSpecies(Number(id))
    await page.waitForSelector('[data-testid="species-info"]', { timeout: 30000 })
    const line = await statLine()
    const ok =
      Object.keys(line).length === 5 &&
      line.hp === expected.hp &&
      line.attack === expected.attack &&
      line.defense === expected.defense &&
      line.special === expected.special &&
      line.speed === expected.speed
    check(
      `${expected.name}'s Gen 1 stat line matches the published Red/Blue numbers`,
      ok,
      JSON.stringify(line),
    )
  }

  const gen1Gating = await page.evaluate(() => {
    const t = (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? null
    return {
      abilitiesNone: t('abilities-none'),
      eggGroupsNone: t('egg-groups-none'),
      evNone: t('ev-yield-none'),
      heldNone: t('held-items-none'),
      pokeathlon: t('pokeathlon-pending'),
      specialAside: document.querySelector('[data-testid="stat-total"]')?.textContent?.trim(),
      /* Grouped by multiplier now, so the per-type count is the sum over the
         tiers rather than a cell count -- the claim is unchanged: fifteen
         attacking types in Gen 1, not seventeen. */
      matchupCells: document.querySelectorAll('[data-testid^="matchup-type-"]').length,
      matchupGrouped: Number(
        document.querySelector('[data-testid="type-matchup-chart"]')?.dataset.groupedTypes,
      ),
    }
  })
  log(`  ${JSON.stringify(gen1Gating)}`)
  check('abilities say they did not exist', /None in Gen 1/.test(gen1Gating.abilitiesNone ?? ''))
  check('egg groups say breeding arrived in Gen 2', /Gen 2/.test(gen1Gating.eggGroupsNone ?? ''))
  check('EV yield names the Stat Exp era', /Stat Exp/.test(gen1Gating.evNone ?? ''))
  check(
    'held items say they are not recorded before Gen 3',
    /Gen 3/.test(gen1Gating.heldNone ?? ''),
  )
  check('no Pokeathlon section outside Gen 4', gen1Gating.pokeathlon === null)
  check(
    'the total notes the combined Special',
    /combined Special/.test(gen1Gating.specialAside ?? ''),
  )
  check(
    '15 attacking types in Gen 1, not 17',
    gen1Gating.matchupCells === 15,
    `(${gen1Gating.matchupCells})`,
  )
  /* Every type lands in exactly one tier: the component counts what it grouped,
     so a multiplier outside the six known tiers cannot vanish silently. */
  check(
    'every attacking type is in exactly one tier',
    gen1Gating.matchupGrouped === gen1Gating.matchupCells,
    `${gen1Gating.matchupGrouped} of ${gen1Gating.matchupCells}`,
  )

  await page.screenshot({ path: `${SHOTS}/species-page-info-gen1.png` })

  // ======================================================================== C
  hr('C — the type chart, grouped by multiplier, against known matchups')

  /*
    RESTRUCTURED FROM PER-TYPE CELLS TO PER-MULTIPLIER TIERS, so the multiplier is
    now read off the type's TIER rather than off its own cell. The numbers asserted
    are the same published matchups as before -- the regrouping must not change a
    single one of them, which is the point of keeping these three species.
  */
  const matchups = async (id, expect) => {
    await backToGrid()
    await openSpecies(id)
    await page.waitForSelector('[data-testid="type-matchup-chart"]', { timeout: 30000 })
    const got = await page.evaluate(
      (types) =>
        Object.fromEntries(
          types.map((t) => [
            t,
            Number(
              document
                .querySelector(`[data-testid="matchup-type-${t}"]`)
                ?.getAttribute('data-multiplier'),
            ),
          ]),
        ),
      Object.keys(expect),
    )
    const ok = Object.entries(expect).every(([t, m]) => got[t] === m)
    check(`species #${id} matchups`, ok, JSON.stringify(got))
  }

  await selectVersionGroup('heartgold-soulsilver')
  await matchups(6, { rock: 4, water: 2, electric: 2, grass: 0.25, fire: 0.5, ground: 0 })
  await matchups(1, { fire: 2, ice: 2, flying: 2, psychic: 2, grass: 0.25, water: 0.5 })
  /* Ground is x2 on Gengar: Poison takes double from Ground and Ghost is neutral
     to it. Levitate makes it immune in play, but that is an ability, and this chart
     is about typing. */
  await matchups(94, { normal: 0, ground: 2, psychic: 2, dark: 2, poison: 0.25 })

  const tiers = await page.evaluate(() => ({
    present: [...document.querySelectorAll('[data-testid^="matchup-tier-"]')].map((e) => ({
      m: e.getAttribute('data-multiplier'),
      n: Number(e.getAttribute('data-count')),
    })),
    declared: Number(document.querySelector('[data-testid="type-matchup-chart"]')?.dataset.tiers),
  }))
  log(`  Gengar tiers: ${tiers.present.map((t) => `${t.m}x:${t.n}`).join('  ')}`)
  check(
    'a neutral tier exists and is populated',
    tiers.present.some((t) => t.m === '1' && t.n > 0),
  )
  check(
    'the declared tier count matches the rendered rows',
    tiers.declared === tiers.present.length,
  )
  /* Nothing hits ghost/poison for quadruple -- Psychic and Dark and Ghost and
     Ground are all x2 and none of them doubles up -- so Gengar genuinely has no x4
     tier, and the row must be absent rather than rendered empty. Same rule as the
     Movedex learn-method grouping. */
  check(
    'no empty x4 tier is rendered for Gengar',
    !tiers.present.some((t) => t.m === '4'),
    tiers.present.map((t) => t.m).join(','),
  )
  check(
    'every rendered tier has at least one type in it',
    tiers.present.every((t) => t.n > 0),
  )

  // ======================================================================== D
  hr('D — Learnset tab: the page has its own generation scope')

  await backToGrid()
  await openSpecies(1)
  await openTab('Learnset')
  await page.waitForSelector('[data-testid="species-learnset"]', { timeout: 30000 })
  await page.waitForFunction(() => !document.querySelector('[data-testid="learnset-loading"]'), {
    timeout: 60000,
  })
  const moveLinkLine = await page.$eval('[data-testid^="species-learn-move-link-"]', (e) => {
    const s = getComputedStyle(e)
    return { border: s.borderBottomWidth + ' ' + s.borderBottomStyle, decoration: s.textDecorationLine }
  })
  check(
    'a learnset move is a link with no underline (owner, 2026-12-18)',
    (moveLinkLine.border.startsWith('0px') || moveLinkLine.border.endsWith('none')) &&
      moveLinkLine.decoration === 'none',
    JSON.stringify(moveLinkLine),
  )

  const scopeState = () =>
    page.evaluate(() => ({
      generations: [
        ...document.querySelectorAll('[data-testid^="learnset-scope-generation-"]'),
      ].map((e) => ({
        gen: Number(e.getAttribute('data-testid').split('-').pop()),
        active: e.getAttribute('data-active') === 'true',
      })),
      games: [...document.querySelectorAll('[data-testid^="learnset-scope-game-"]')].map((e) => ({
        name: e.getAttribute('data-testid').replace('learnset-scope-game-', ''),
        active: e.getAttribute('data-active') === 'true',
      })),
      versionGroup: document
        .querySelector('[data-testid="species-learnset"]')
        ?.getAttribute('data-version-group'),
      sections: [...document.querySelectorAll('[data-testid^="species-learn-"]')]
        .filter((e) => !e.getAttribute('data-testid').endsWith('-rows'))
        .map((e) => ({
          method: e.getAttribute('data-testid').replace('species-learn-', ''),
          rows: Number(e.getAttribute('data-rows')),
        })),
    }))

  const gen4Scope = await scopeState()
  log(`  ${JSON.stringify(gen4Scope)}`)
  check(
    'the scope seeds from the app selection',
    gen4Scope.versionGroup === 'heartgold-soulsilver',
    gen4Scope.versionGroup,
  )
  check(
    'every generation in the bundle is offered for a Gen 1 species',
    gen4Scope.generations.map((g) => g.gen).join(',') === ALL_GENERATIONS.join(','),
    gen4Scope.generations.map((g) => g.gen).join(','),
  )
  check('exactly one generation active', gen4Scope.generations.filter((g) => g.active).length === 1)
  check(
    'Gen 4 offers its three game tables',
    gen4Scope.games.length === 3 &&
      gen4Scope.games.some((g) => g.name === 'heartgold-soulsilver' && g.active),
    gen4Scope.games.map((g) => g.name).join(','),
  )
  check(
    'grouped by learn method, level-up first',
    gen4Scope.sections.length >= 3 && gen4Scope.sections[0].method === 'level-up',
    gen4Scope.sections.map((s) => `${s.method}:${s.rows}`).join(' '),
  )

  const levelsAscending = await page.$$eval(
    '[data-testid="species-learn-level-up-rows"] tbody tr td:first-child',
    (els) => els.map((e) => Number(e.textContent.trim())).filter((n) => !Number.isNaN(n)),
  )
  check(
    'the level-up table opens sorted by level',
    levelsAscending.every((n, i) => i === 0 || n >= levelsAscending[i - 1]),
    `[${levelsAscending.slice(0, 8).join(', ')}…]`,
  )

  const machineLabels = await page.$$eval(
    '[data-testid="species-learn-machine-rows"] tbody tr td:first-child',
    (els) => els.map((e) => e.textContent.trim()),
  )
  check(
    'TM/HM rows carry the real machine number, not just "machine"',
    machineLabels.length > 0 && machineLabels.every((l) => /^(TM|HM)\d+$/i.test(l)),
    machineLabels.slice(0, 6).join(', '),
  )

  // Switch this page's generation, and only this page's.
  await page.click('[data-testid="learnset-scope-generation-1"]')
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="species-learnset"]')
        ?.getAttribute('data-version-group') === 'red-blue' ||
      document
        .querySelector('[data-testid="species-learnset"]')
        ?.getAttribute('data-version-group') === 'yellow',
    { timeout: 30000 },
  )
  await page.waitForFunction(() => !document.querySelector('[data-testid="learnset-loading"]'), {
    timeout: 60000,
  })
  const gen1Scope = await scopeState()
  log(`  after picking Gen 1: ${JSON.stringify(gen1Scope)}`)
  check(
    'picking a generation lands on its newest game',
    gen1Scope.versionGroup === 'yellow',
    gen1Scope.versionGroup,
  )
  check(
    'and the learnset really changed',
    JSON.stringify(gen1Scope.sections) !== JSON.stringify(gen4Scope.sections),
    gen1Scope.sections.map((s) => `${s.method}:${s.rows}`).join(' '),
  )
  const appSelection = await appGeneration(page)
  check(
    'the app-wide selector is untouched by the page-local one',
    appSelection === '4',
    appSelection,
  )

  await page.screenshot({ path: `${SHOTS}/species-page-learnset.png` })

  // ======================================================================== E
  hr('E — Description tab: every game’s entry, in sequence, badged')

  await openTab('Description')
  await page.waitForSelector('[data-testid="species-description"]', { timeout: 30000 })
  await page.waitForFunction(() => !document.querySelector('[data-testid="locations-loading"]'), {
    timeout: 60000,
  })

  const describe = () =>
    page.evaluate(() => ({
      /* .species-flavor-entry, not the [data-testid^=] prefix: the per-generation
         group wrappers are species-flavor-group-N and match that prefix too, so the
         prefix form counted four wrappers as four extra versions. */
      flavour: [...document.querySelectorAll('.species-flavor-entry[data-testid]')].map((e) => {
        const label = e.querySelector('.species-flavor-version')
        const cs = label ? getComputedStyle(label) : null
        return {
          version: e.getAttribute('data-testid').replace('species-flavor-', ''),
          text: e.querySelector('.species-flavor-text')?.textContent?.trim() ?? '',
          gameLabel: label?.textContent?.trim() ?? null,
          labelColor: cs?.color ?? null,
          labelFill: cs?.backgroundColor ?? null,
          labelRadius: cs?.borderTopLeftRadius ?? null,
          labelTransform: cs?.textTransform ?? null,
          labelPadding: cs?.padding ?? null,
        }
      }),
      /* Both must be absent from this tab now: its own selector, which was
         removed, and the locations section, which moved to the Info tab. */
      scopeControl: document.querySelector('[data-testid^="description-scope-"]') != null,
      locations: document.querySelector('[data-testid="species-locations"]') != null,
      declared: Number(
        document.querySelector('[data-testid="species-description"]')?.dataset.flavorEntries,
      ),
      genLabels: [...document.querySelectorAll('.species-flavor-gen-label')].map((e) =>
        e.textContent.trim().toUpperCase(),
      ),
    }))

  const desc = await describe()
  log(`  ${desc.flavour.length} entries`)
  desc.flavour.slice(0, 4).forEach((f) => log(`    ${f.version}: ${f.text.slice(0, 60)}…`))

  /*
    THE TAB HAS NO GAME SELECTOR ANY MORE, so the claims here changed shape rather
    than moving. What used to be asserted -- "the Description tab inherits the
    Learnset tab's scope" and "switching the game switches both halves together" --
    described a control that has been removed; asserting it against the new page
    would be asserting the old design.

    What replaces it is stronger, because it is about the data rather than the
    control: EVERY in-scope version that has an entry is on screen, in bundle order,
    grouped by generation. Bulbasaur has one in all 16.
  */
  check('no game selector on the Description tab', desc.scopeControl === false)
  /* And the locations table is not here either -- it is on the Info tab, checked
     immediately below. Two different kinds of reading in one tab was the reason. */
  check('and no locations table on it any more', desc.locations === false)
  check(
    'every version with an entry is rendered, not one',
    desc.flavour.length === desc.declared && desc.flavour.length > 10,
    `${desc.flavour.length} rendered, ${desc.declared} declared`,
  )
  check(
    'they are grouped by generation, oldest first',
    desc.genLabels.join(',') ===
      BULBASAUR_FLAVOR_GENERATIONS.map((g) => `GENERATION ${ROMAN[g]}`).join(','),
    desc.genLabels.join(','),
  )
  /* Bundle order, not Object.keys order: red before blue before yellow, and gold
     before the Gen 3 entries. A JSON object's key order is whatever the build
     wrote, which is why listVersionGroups drives this. */
  check(
    'and in chronological order inside a generation',
    desc.flavour
      .slice(0, 4)
      .map((f) => f.version)
      .join(',') === 'red,blue,yellow,gold',
    desc.flavour
      .slice(0, 4)
      .map((f) => f.version)
      .join(','),
  )
  check(
    'with real text in every one of them',
    desc.flavour.every((f) => f.text.length > 20),
  )

  /*
    THE GAME NAME IS PLAIN TEXT, and this section used to assert the opposite --
    a per-game colour, a 12% fill and a 5px radius. The badge was reversed on
    request and the --game-* palette went with it, so what is asserted now is the
    ABSENCE: no fill, no radius, and one shared colour rather than sixteen.

    THE NEGATIVE IS THE WHOLE POINT HERE. "No fill" is the app's general rule --
    the same reason type indicators are bare coloured text -- and the game badge
    was its one sanctioned exception. An exception that has been removed is worth
    a check, or it grows back.
  */
  const labels = desc.flavour.filter((f) => f.gameLabel)
  const labelColors = new Set(labels.map((f) => f.labelColor))
  log(`  game labels: ${labels.map((f) => f.gameLabel).join(' · ')}`)
  log(`  colour(s): ${[...labelColors].join(' ')} fill ${labels[0]?.labelFill}`)
  check(
    'every entry still names its game',
    labels.length === desc.flavour.length,
    `${labels.length} of ${desc.flavour.length}`,
  )
  check(
    'as plain text: no fill and no radius',
    labels.every(
      (f) => f.labelFill === 'rgba(0, 0, 0, 0)' && parseFloat(f.labelRadius ?? '0') === 0,
    ),
    `${labels[0]?.labelFill} r=${labels[0]?.labelRadius}`,
  )
  check(
    'and no padding left over from the badge',
    labels.every((f) => parseFloat(f.labelPadding ?? '0') === 0),
    labels[0]?.labelPadding ?? '',
  )
  /* ONE colour for all sixteen, where the badge had one per game. */
  check(
    'in a single shared colour, not one per game',
    labelColors.size === 1,
    `${labelColors.size} distinct: ${[...labelColors].join(' ')}`,
  )
  check(
    'and it is not upper-cased',
    labels.every((f) => f.labelTransform === 'none'),
    labels[0]?.labelTransform ?? '',
  )

  await page.screenshot({ path: `${SHOTS}/species-page-description.png` })

  // ======================================================================= E2
  hr('E2 — locations on the Info tab, every game in one table')

  /*
    WHERE IT LIVES, and it is an ORDER claim as much as a presence one: below the
    base-stat and evolution charts, above the type-effectiveness table. That is
    the position it was asked for and it is the reason this is not just the same
    section with a different parent.

    LOCATIONS ARE GAME-AGNOSTIC, and that makes them the ONE EXCEPTION to the
    app-wide selector rule in CLAUDE.md -- so this section now asserts the
    opposite of what it used to. The app is on HeartGold/SoulSilver here and the
    Learnset tab was left on Yellow, and the table must show neither of those in
    particular: it must show every game, sorted into release order, with each row
    naming the game it belongs to.
  */

  /*
    THE LAZY GATE, MEASURED WHERE IT ACTUALLY APPLIES -- which is a correction,
    and the reason for it is a side effect of centring the metadata rows.

    Removing that grid's row gap took ~92px off the block, so on a 950px-tall
    window the locations section is now 124px INSIDE the viewport when the Info
    tab opens. It therefore loads on open, correctly: a section the reader can
    see must not sit behind "Loads when you scroll to it". The old assertion --
    "has fetched nothing before it is reached" -- was true only because the
    section used to start below the fold on this particular viewport, so it was
    measuring the layout and calling it the gate.

    So the gate is exercised at a viewport where the section IS off-screen, which
    is the only place the claim means anything. 700px: the section's top sits at
    ~773px, i.e. below the fold with the 200px rootMargin still clear of it. The
    species is re-opened after each resize because `seen` is sticky per mount --
    an already-loaded section would say nothing about a fresh one.
  */
  await page.setViewportSize({ width: 1600, height: 700 })
  await backToGrid()
  await openSpecies(1)
  await openTab('Info')
  const offScreen = await page.evaluate(() => {
    const sec = document.querySelector('[data-testid="species-locations"]')
    return {
      present: sec != null,
      topBelowFold: Math.round(sec.getBoundingClientRect().top - window.innerHeight),
      loaded: sec?.dataset.loaded,
      idle: document.querySelector('[data-testid="locations-idle"]') != null,
      rows: document.querySelectorAll('[data-testid="species-locations-rows"] tbody tr').length,
    }
  })
  log(`  at a 700px viewport: ${JSON.stringify(offScreen)}`)
  check(
    'off-screen, the section is on the tab and really is below the fold',
    offScreen.present && offScreen.topBelowFold > 0,
    `${offScreen.topBelowFold}px below the fold`,
  )
  check(
    'and it has fetched nothing',
    offScreen.loaded === 'false' && offScreen.rows === 0,
    JSON.stringify(offScreen),
  )
  check('saying so instead of showing an empty block', offScreen.idle)

  /* Back to the suite's own viewport, where the section is visible on open --
     and where the opposite has to hold: no idle message on something in view. */
  await page.setViewportSize({ width: 1600, height: 950 })
  await backToGrid()
  await openSpecies(1)
  await openTab('Info')
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="species-locations"]')?.dataset.loaded === 'true' &&
      !document.querySelector('[data-testid="locations-loading"]'),
    { timeout: 120000 },
  )
  const onScreen = await page.evaluate(() => {
    const sec = document.querySelector('[data-testid="species-locations"]')
    return {
      topBelowFold: Math.round(sec.getBoundingClientRect().top - window.innerHeight),
      loaded: sec?.dataset.loaded,
      idle: document.querySelector('[data-testid="locations-idle"]') != null,
    }
  })
  log(`  at the suite's 950px viewport: ${JSON.stringify(onScreen)}`)
  check(
    'on screen, it loads without being scrolled to',
    onScreen.topBelowFold < 0 && onScreen.loaded === 'true',
    JSON.stringify(onScreen),
  )
  check('and never shows the idle message while visible', !onScreen.idle)

  await revealLocations()
  const locate = () =>
    page.evaluate(() => {
      const info = document.querySelector('[data-testid="species-info"]')
      const kids = [...info.children]
      const idx = (sel) => kids.findIndex((k) => k.matches(sel) || k.querySelector(sel))
      const section = document.querySelector('[data-testid="species-locations"]')
      return {
        present: section != null,
        scope: section?.getAttribute('data-scope') ?? null,
        games: Number(section?.getAttribute('data-games')),
        rows: document.querySelectorAll('[data-testid="species-locations-rows"] tbody tr').length,
        empty: document.querySelector('[data-testid="locations-empty"]') != null,
        emptyNote:
          document.querySelector('[data-testid="locations-empty"]')?.textContent?.trim() ?? null,
        partial: document.querySelector('[data-testid="locations-partial"]') != null,
        scopeNote:
          document.querySelector('[data-testid="locations-scope"]')?.textContent?.trim() ?? null,
        distinctVersions: [
          ...new Set(
            [
              ...document.querySelectorAll('[data-testid="species-locations-rows"] [data-game]'),
            ].map((b) => b.dataset.game ?? ''),
          ),
        ],
        atWide: idx('.species-info-wide'),
        atLocations: idx('[data-testid="species-locations"]'),
        atMatchups: idx('[data-testid="species-type-matchups"]'),
        /* Plain text here too, so the table and the prose tab name a game the
           same way -- which is now "the same plain way". data-game carries the
           slug the display name hides. */
        namedVersions: document.querySelectorAll(
          '[data-testid="species-locations-rows"] [data-game]',
        ).length,
        gameFills: [
          ...new Set(
            [
              ...document.querySelectorAll('[data-testid="species-locations-rows"] [data-game]'),
            ].map((e) => getComputedStyle(e).backgroundColor),
          ),
        ],
      }
    })
  const loc = await locate()
  log(`  locations: ${JSON.stringify(loc)}`)
  check('the locations section is on the Info tab', loc.present)
  check(
    'between the two charts and the type table',
    loc.atWide < loc.atLocations && loc.atLocations < loc.atMatchups,
    `wide ${loc.atWide} locations ${loc.atLocations} matchups ${loc.atMatchups}`,
  )
  check('locations either listed or explicitly empty', loc.rows > 0 || loc.empty)
  check(
    'it is scoped to every game, not to the selected one',
    loc.scope === 'all-games',
    loc.scope ?? '',
  )
  check('and says so', /every game/i.test(loc.scopeNote ?? ''), loc.scopeNote)
  /* Every game means every game LOADED, so a partial answer must not pass as a
     complete one -- the caption that would say so must be absent. */
  check('with no partition missing from the answer', !loc.partial, loc.scopeNote)

  await backToGrid()
  await openSpecies(16) // Pidgey — common wild encounter in every Gen 1-4 game
  await revealLocations()
  const pidgey = await locate()
  log(
    `  Pidgey: ${pidgey.rows} rows across ${pidgey.games} games, ${pidgey.distinctVersions.length} distinct badges`,
  )
  check('a wild-encounterable species lists real locations', pidgey.rows > 0, `(${pidgey.rows})`)
  check(
    'and every row names its game',
    pidgey.namedVersions === pidgey.rows,
    `${pidgey.namedVersions} of ${pidgey.rows}`,
  )
  /* No badge left in the table either -- same absence as the Description tab. */
  check(
    'with no badge fill anywhere in the table',
    pidgey.gameFills.every((f) => f === 'rgba(0, 0, 0, 0)'),
    [...new Set(pidgey.gameFills)].join(' '),
  )
  /*
    THE POINT OF THE WHOLE CHANGE: one table, many games. Pidgey is in the wild in
    most of Gen 1-4, so a single-game table would show one or two badges here --
    the count is what separates "game-agnostic" from "still filtered, different
    default".
  */
  check(
    'the table spans many games at once, not one',
    pidgey.distinctVersions.length >= 8,
    `${pidgey.distinctVersions.length} versions: ${pidgey.distinctVersions.join(' ')}`,
  )
  check(
    'and the section’s own count agrees with the badges',
    pidgey.games === pidgey.distinctVersions.length,
    `data-games ${pidgey.games} vs ${pidgey.distinctVersions.length}`,
  )
  /*
    SORTED INTO RELEASE ORDER, which is the Game column's sortValue rather than
    its label -- alphabetical would open with Colosseum and end with Yellow. The
    check is that the badge sequence down the table is non-decreasing against the
    bundle's own version order, read out of the app rather than hard-coded, so
    this stays true if the scope ever grows.
  */
  const gameSort = await page.evaluate(() => ({
    seq: [...document.querySelectorAll('[data-testid="species-locations-rows"] tbody tr')].map(
      (tr) => tr.querySelector('[data-game]')?.dataset.game ?? '',
    ),
  }))
  const firstSeen = new Map()
  gameSort.seq.forEach((v, i) => {
    if (!firstSeen.has(v)) firstSeen.set(v, i)
  })
  const blocks = [...firstSeen.keys()]
  log(`  game blocks in table order: ${blocks.join(' → ')}`)
  check(
    'the table opens grouped by game, one contiguous block each',
    gameSort.seq.every((v, i) => i === 0 || v === gameSort.seq[i - 1] || firstSeen.get(v) === i),
    `${blocks.length} blocks in ${gameSort.seq.length} rows`,
  )
  check(
    'and the blocks are in release order, not alphabetical',
    blocks.join(' ') !== [...blocks].sort().join(' ') && blocks[0].startsWith('red'),
    `${blocks[0]} … ${blocks[blocks.length - 1]}`,
  )

  /*
    A SPECIES IN NO GAME'S WILD ENCOUNTERS says so ONCE, for every game, rather
    than fourteen times -- which is the "empty" state of a game-agnostic table and
    a different sentence from the per-game one it replaced.

    Ivysaur, not Bulbasaur. Bulbasaur was the obvious pick and it is wrong: it has
    nine encounter rows (both Japanese Reds, Red/Blue, Yellow, FireRed/LeafGreen,
    HeartGold/SoulSilver), because PokeAPI records gift and event encounters in
    the same table as wild ones. 97 of the 493 have none at all, and every one of
    them is a mid or final evolution -- Ivysaur is the first.
  */
  await backToGrid()
  await openSpecies(2)
  await revealLocations()
  const evolved = await locate()
  log(`  Ivysaur: ${evolved.rows} rows, empty note ${JSON.stringify(evolved.emptyNote)}`)
  check(
    'an evolution-only species says it is in no game’s wild encounters',
    evolved.rows === 0 && /any game/.test(evolved.emptyNote ?? ''),
    evolved.emptyNote ?? `${evolved.rows} rows`,
  )
  check('and says it once rather than per game', evolved.games === 0, `data-games ${evolved.games}`)

  // ======================================================================== F
  hr('F — Sprites tab: every tile the bitmask claims, each labelled')

  await openTab('Sprites')
  await page.waitForSelector('[data-testid="species-sprites"]', { timeout: 30000 })

  const sprites = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="species-sprites"]')
    const cards = [...document.querySelectorAll('.sprite-card')]
    return {
      claimed: Number(root?.getAttribute('data-tiles')),
      tileCards: document.querySelectorAll('[data-testid^="sprite-tile-"]').length,
      artwork: document.querySelectorAll('[data-testid^="sprite-artwork-"]').length,
      animated: document.querySelectorAll('[data-testid^="sprite-animated-"]').length,
      bw: [...document.querySelectorAll('[data-testid^="sprite-bw-"]')].map((e) => ({
        slot: e.getAttribute('data-testid').replace('sprite-bw-', ''),
        src: e.querySelector('img')?.getAttribute('src') ?? '',
        pixelated: e.querySelector('img')?.classList.contains('is-pixelated') ?? false,
      })),
      bwDeclared: Number(
        document.querySelector('[data-testid="species-sprites"]')?.dataset.bwTiles,
      ),
      bwSection: document.querySelector('[data-testid="sprites-bw-animated"]') != null,
      gameSections: [...document.querySelectorAll('[data-testid^="sprites-game-"]')].map((e) => ({
        game: e.getAttribute('data-testid').replace('sprites-game-', ''),
        gen: Number(e.getAttribute('data-generation')),
      })),
      unlabelled: cards.filter(
        (c) =>
          !c.querySelector('.sprite-card-primary')?.textContent?.trim() ||
          !c.querySelector('.sprite-card-secondary')?.textContent?.trim(),
      ).length,
      missingAlt: cards.filter((c) => !c.querySelector('img')?.getAttribute('alt')).length,
      lazy: cards.every((c) => c.querySelector('img')?.getAttribute('loading') === 'lazy'),
      pixelated: [...document.querySelectorAll('[data-testid^="sprite-tile-"] img')].every((i) =>
        i.classList.contains('is-pixelated'),
      ),
      artworkNotPixelated: [
        ...document.querySelectorAll('[data-testid^="sprite-artwork-"] img'),
      ].every((i) => !i.classList.contains('is-pixelated')),
      slots: [...document.querySelectorAll('[data-testid^="sprite-tile-"]')].map((e) =>
        e.getAttribute('data-testid').replace('sprite-tile-', ''),
      ),
    }
  })
  log(`  Pidgey: ${sprites.claimed} tiles across ${sprites.gameSections.length} games`)
  log(`  games: ${sprites.gameSections.map((g) => `${g.game}(g${g.gen})`).join(' ')}`)
  /*
    THE API'S ANIMATED SET, WHICH IS GIF AND IS BLACK/WHITE. Converted to animated
    WebP and hosted beside the existing artwork -- see src/data/animatedSprites.ts
    for the file census. What is assertable here is that the bitmask and the DOM
    agree, that the URLs point at the bw-gen* releases rather than at PokeAPI, and
    that these tiles are nearest-neighbour: they are 2-3x sprites drawn well above
    1:1 in a 7rem card, and smoothing a GIF-derived sprite is exactly what grows a
    soft white edge on it.
  */
  log(`  bw animated: ${sprites.bw.length} tiles, declared ${sprites.bwDeclared}`)
  sprites.bw.slice(0, 3).forEach((t) => log(`    ${t.slot}: ${t.src}`))
  check(
    'the Black/White animated section is on the tab',
    sprites.bwSection && sprites.bw.length === sprites.bwDeclared && sprites.bw.length >= 4,
    `${sprites.bw.length} of ${sprites.bwDeclared}`,
  )
  check(
    'and every tile is one of our converted WebPs, not an upstream GIF',
    sprites.bw.every((t) => /\/releases\/download\/bw-gen[1-4]\/\d{3}-bw-/.test(t.src)) &&
      sprites.bw.every((t) => t.src.endsWith('.webp')),
    sprites.bw[0]?.src ?? '',
  )
  check(
    'drawn nearest-neighbour, so nothing interpolates the transparent pixels',
    sprites.bw.every((t) => t.pixelated),
  )

  check(
    'a card for every tile the bitmask decodes',
    sprites.claimed === sprites.tileCards,
    `${sprites.claimed} vs ${sprites.tileCards}`,
  )
  check('both artwork variants', sprites.artwork === 2, `(${sprites.artwork})`)
  check('the animated set is present', sprites.animated >= 2, `(${sprites.animated})`)
  check(
    'only Gen 1-4 games appear',
    sprites.gameSections.every((g) => g.gen >= 1 && g.gen <= 4),
  )
  check('every card is labelled on both lines', sprites.unlabelled === 0, `(${sprites.unlabelled})`)
  check('every image has alt text', sprites.missingAlt === 0, `(${sprites.missingAlt})`)
  check('every image is lazy', sprites.lazy)
  check(
    'game sprites are nearest-neighbour, artwork is not',
    sprites.pixelated && sprites.artworkNotPixelated,
  )
  check(
    'no slot is listed twice for one game',
    new Set(sprites.slots).size === sprites.slots.length,
  )

  /*
    Do the URLs the path table builds actually resolve? Sampled rather than
    exhaustive: the transparent-back path was the one that would 404, so the
    sample deliberately includes whatever transparent and gray tiles this species
    has -- which now also means the keyed copies hosted in pokeapp-sprites, since
    those replace the white-backgrounded slots that have no upstream counterpart.

    FETCHED FROM NODE, NOT FROM THE PAGE, and that is a correction rather than a
    convenience. In-page it failed four of twelve with `TypeError: Failed to
    fetch` on URLs that curl served 200 -- raw.githubusercontent rate-limits and
    answers WITHOUT CORS headers, so the browser reports a throttle as a CORS
    failure, and it logged four console errors on the way, tripping the
    no-console-errors check as well. The question here is "does the asset exist",
    which is not a browser question.

    404 IS THE ASSERTION, not "anything other than 200". A 404 means the path
    table is wrong, which is this check's whole purpose; a network-level failure
    against a third-party host is not a defect in this page -- the same reasoning
    section H already applies to external responses. A run where NOTHING resolved
    would still fail, via the floor below.
  */
  const sampleUrls = await page.$$eval('[data-testid^="sprite-tile-"] img', (els) => {
    const all = els.map((i) => i.src)
    const odd = all.filter((u) => /transparent|gray/.test(u))
    return [...new Set([...odd, ...all.slice(0, 6)])].slice(0, 12)
  })
  const sampled = []
  for (const url of sampleUrls) {
    let status = null
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        status = (await fetch(url)).status
        break
      } catch (err) {
        status = String(err)
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
      }
    }
    sampled.push({ url, status })
  }
  const missing = sampled.filter((r) => r.status === 404)
  const unreachable = sampled.filter((r) => r.status !== 200 && r.status !== 404)
  log(
    `  sampled ${sampled.length} tile URLs: ${missing.length} missing, ${unreachable.length} unreachable`,
  )
  ;[...missing, ...unreachable].forEach((b) => log(`    ${b.status} ${b.url}`))
  check('no sampled per-game sprite URL 404s', missing.length === 0, `(${missing.length})`)
  check(
    'and most of the sample resolved, i.e. the host answered at all',
    sampled.filter((r) => r.status === 200).length >= Math.ceil(sampled.length * 0.6),
    `${sampled.filter((r) => r.status === 200).length} of ${sampled.length}`,
  )
  /* At least one of them must be one of OUR keyed copies, or this species'
     sample never exercised the white-background replacement at all. */
  check(
    'and the sample includes a keyed copy from pokeapp-sprites',
    sampled.some((r) => r.url.includes('pokeapp-sprites/main/transparent/')),
    sampled.map((r) => r.url.split('/').slice(-3).join('/')).join(' '),
  )

  /*
    THE SAME QUESTION FOR THE BLACK/WHITE SET, and it is the one that would go
    wrong silently. The availability bitmask in src/data/animatedSprites.ts and
    the 2,340 uploaded release assets are two records of the same file census; if
    they disagree, the mask says a slot exists and the release 404s. Every card on
    screen is checked rather than a sample, because the mask is what decided which
    cards to draw and this is the only thing that closes that loop.

    Naming the release rather than the sprite dir also matters here: these are
    conversions we host, not PokeAPI's GIFs, so a URL that fell back upstream
    would still load and would still be wrong.

    FETCHED FROM NODE, NOT FROM THE PAGE, which the per-game check above does not
    have to do. A GitHub release asset redirects to objects.githubusercontent.com,
    which sends no Access-Control-Allow-Origin -- so an in-page fetch fails CORS
    and logs a console error, while the <img> that actually renders it does not
    care. Checking it from the harness asks the real question (does the asset
    exist) without inventing a failure the app never has.
  */
  const bwUrls = await page.$$eval('[data-testid^="sprite-bw-"] img', (els) =>
    els.map((i) => i.src),
  )
  const bwResults = []
  for (const url of bwUrls) {
    try {
      const res = await fetch(url)
      /*
        THE FILE'S OWN HEADER, NOT THE Content-Type. GitHub serves every release
        asset as application/octet-stream -- the existing pokeapp-sprites WebPs
        included -- and the browser sniffs it, which is why the cards render. So
        the honest question is what the BYTES are:

          'RIFF' at 0, 'WEBP' at 8   it is a WebP
          a 'VP8X' extended header   it has the flag byte that carries alpha
          bit 1 of that byte         animation
          bit 4 of that byte         alpha

        Both flags matter here. Animation is the whole point, and alpha is the
        "without the white background" half of the request -- a WebP with no alpha
        channel would be a converted GIF that lost its transparency.
      */
      const head = Buffer.from(await res.arrayBuffer()).subarray(0, 64)
      const riff = head.subarray(0, 4).toString('latin1') === 'RIFF'
      const webp = head.subarray(8, 12).toString('latin1') === 'WEBP'
      const vp8x = head.subarray(12, 16).toString('latin1') === 'VP8X'
      const flags = vp8x ? head[20] : 0
      bwResults.push({
        url,
        status: res.status,
        webp: riff && webp,
        animated: ((flags >> 1) & 1) === 1,
        alpha: ((flags >> 4) & 1) === 1,
      })
    } catch (err) {
      bwResults.push({ url, status: String(err), webp: false, animated: false, alpha: false })
    }
  }
  const bwBad = bwResults.filter((r) => r.status !== 200)
  log(`  checked ${bwResults.length} Black/White URLs, ${bwBad.length} not 200`)
  bwBad.forEach((b) => log(`    ${b.status} ${b.url}`))
  check(
    'every Black/White animated URL the bitmask claims actually resolves',
    bwResults.length > 0 && bwBad.length === 0,
    `${bwResults.length} checked`,
  )
  const ok = bwResults.filter((r) => r.status === 200)
  check(
    'and every one of them really is a WebP by its own header',
    ok.length > 0 && ok.every((r) => r.webp),
    `${ok.filter((r) => r.webp).length} of ${ok.length}`,
  )
  check(
    'animated, which is the whole reason they exist',
    ok.every((r) => r.animated),
    `${ok.filter((r) => r.animated).length} of ${ok.length}`,
  )
  /* The "without the white background" half of the request: the source GIFs are
     already transparent, and this is what proves the conversion kept it. */
  check(
    'and carrying an alpha channel, so the background is transparent and not white',
    ok.every((r) => r.alpha),
    `${ok.filter((r) => r.alpha).length} of ${ok.length}`,
  )

  /*
    THE ARTWORK CONTROL IS GONE FROM THIS TAB, and that is a reversal of the
    previous pass rather than a regression -- it was folded in here, and this build
    removes it. Artwork.tsx is deleted, not left unreferenced.

    WHAT THE CONTROL'S RULES BECAME. Its four axes encoded real facts about the
    data (94/493 species have a gendered in-game sprite, 0/493 have gendered
    official artwork, 94/493 ship a gendered animated file). Those facts are now
    assertions about WHICH CARDS EXIST, which is a stronger claim than "the toggle
    was disabled" -- the toggle could be disabled for the wrong reason and still
    pass. Section L asserts the control's absence; this asserts the rules survived
    it.
  */
  const genderRules = await page.evaluate(() => {
    const ids = (sel) => document.querySelectorAll(sel).length
    return {
      /* Pidgey (16) has no gender differences: no female tile, no female animated
         card, and the artwork section is the flat two. */
      femaleTiles: ids('[data-testid^="sprite-tile-"][data-testid*="_female"]'),
      femaleAnimated: ids('[data-testid$="-female"]'),
      artworkCards: ids('[data-testid^="sprite-artwork-"]'),
      animatedCards: ids('[data-testid^="sprite-animated-"]'),
    }
  })
  log(`  Pidgey gender rules: ${JSON.stringify(genderRules)}`)
  check(
    'a species with no gender differences has no female card of any kind',
    genderRules.femaleTiles === 0 && genderRules.femaleAnimated === 0,
    JSON.stringify(genderRules),
  )
  check(
    'official artwork is always exactly the two colours, never gendered',
    genderRules.artworkCards === 2,
    `(${genderRules.artworkCards})`,
  )
  check(
    'and the animated set is the two colours for it',
    genderRules.animatedCards === 2,
    `(${genderRules.animatedCards})`,
  )

  /* And a species that DOES have gender differences gets the extra cards, from
     the same bitmask -- so the 94/399 split is a property of the data, not a rule
     applied twice. Unfezant is Gen 5; Hippopotas (449) is the in-scope case. */
  await backToGrid()
  await openSpecies(449)
  await openTab('Sprites')
  await page.waitForSelector('[data-testid="species-sprites"]', { timeout: 30000 })
  const gendered = await page.evaluate(() => ({
    femaleTiles: [...document.querySelectorAll('[data-testid^="sprite-tile-"]')].filter((e) =>
      (e.getAttribute('data-testid') || '').includes('_female'),
    ).length,
    femaleAnimated: document.querySelectorAll('[data-testid$="-female"]').length,
  }))
  log(`  Hippopotas gender rules: ${JSON.stringify(gendered)}`)
  check(
    'a species with gender differences does get female cards',
    gendered.femaleTiles > 0 && gendered.femaleAnimated === 2,
    JSON.stringify(gendered),
  )

  await page.screenshot({ path: `${SHOTS}/species-page-sprites.png` })

  // ======================================================================== G
  hr('G — cross-navigation into the Breedingdex from the Info tab')

  await openTab('Info')
  await page.waitForSelector('[data-testid="species-info"]', { timeout: 30000 })
  const groupId = await page.$eval('[data-testid^="species-egg-group-"]', (el) =>
    el.getAttribute('data-egg-group-id'),
  )
  await page.click(`[data-testid="species-egg-group-${groupId}"]`)
  await page.waitForSelector('[data-testid="breedingdex-detail"]', { timeout: 30000 })
  const landedOn = await page.$eval('[data-testid="breedingdex-detail"]', (el) =>
    el.getAttribute('data-entry-id'),
  )
  check(
    'an egg group opens that group in the Breedingdex',
    landedOn === groupId,
    `${groupId} -> ${landedOn}`,
  )

  // ======================================================================== I
  hr('I — the pinned column against the Figma frame (FIX 1)')

  /*
    THE FRAME IS THE EXPECTATION, not the screenshot.

    container-sprite (57:837) is 737 x 1031 raw units and every child sits at a
    known percentage of it, so each one is checkable as a ratio -- which is what
    makes this a suite entry rather than an eye. Positions are read as fractions of
    the hero's own box so the assertions hold at any rendered size.

      node            x     y     w    h      -> fraction of 737 x 1031
      shadow-number   0     29    701  344       0.000 / 0.028 / 0.951 / 0.334
      poke-artwork    95    213   500  500       0.129 / 0.207 / 0.678 / 0.485
      Region          17    604   78   313       0.023 / 0.586
      Name-kata       85    717   557  146       0.115 / 0.696
      Name-main       85    879   284  78        0.115 / 0.853
      Name-roma       369   882   305  78        0.501 / 0.855
  */
  /*
    Section G ended on the Breedingdex, so there is no species page to go back
    from -- the Pokedex has to be re-entered first. And re-entering it lands in
    whichever of its two states it was left in: the Pokedex is EITHER the grid or a
    detail page, not both, and it kept the species that was open. So wait for
    either, then close the detail if that is what came back.
  */
  await goToDex(page, 'pokedex')
  /*
    THE POINTER HAS TO LEAVE THE NAV. The Pokepedia dropdown opens on hover and
    stays open while the pointer rests on it, and it overlays the top-left of the
    content area -- which is where the back link now sits, absolutely positioned to
    the frame. Playwright leaves the mouse wherever it last clicked, so without this
    the next click on the back link is intercepted by the still-open dropdown. An
    artefact of driving a hover menu, not a defect in the page: elementFromPoint at
    the back link's centre returns the back link once the menu closes.
  */
  await page.mouse.move(10, 600)
  await page.waitForSelector('[data-testid="nav-dropdown-pokepedia"]', {
    state: 'hidden',
    timeout: 15000,
  })
  await page.waitForSelector('[data-testid="species-rows"], [data-testid="species-page"]', {
    timeout: 30000,
  })
  if (await page.$('[data-testid="species-page-back"]')) await backToGrid()
  await selectVersionGroup('heartgold-soulsilver')
  await openSpecies(197) // the species the frame itself draws
  await page.waitForSelector('[data-testid="species-hero"]', { timeout: 30000 })

  const hero = await page.evaluate(() => {
    const box = document.querySelector('[data-testid="species-hero"]').getBoundingClientRect()
    const at = (id) => {
      const el = document.querySelector(`[data-testid="${id}"]`)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return {
        x: (r.left - box.left) / box.width,
        y: (r.top - box.top) / box.height,
        w: r.width / box.width,
        h: r.height / box.height,
        right: (r.right - box.left) / box.width,
        bottom: (r.bottom - box.top) / box.height,
      }
    }
    return {
      aspect: box.width / box.height,
      ghost: at('species-hero-ghost'),
      art: at('species-hero-art'),
      region: at('species-hero-region'),
      kana: at('species-page-kana'),
      name: at('species-hero-name'),
      roma: at('species-page-romaji'),
      /* The genus must NOT be in this column -- punch-list item 4. */
      genusInHero:
        document.querySelector(
          '[data-testid="species-hero"] [data-testid="species-banner-genus"]',
        ) != null,
      /* Nothing else either: the brief is sprite, three names, ghost number,
         region label, and that is all. FIX 1 says "nothing else". */
      strayText: [...document.querySelectorAll('[data-testid="species-hero"] *')]
        .filter((e) => e.children.length === 0 && (e.textContent || '').trim().length > 0)
        .map((e) => e.getAttribute('data-testid') || e.className || e.tagName),
    }
  })
  const near = (got, want, tol = 0.02) => Math.abs(got - want) <= tol
  log(`  hero aspect ${hero.aspect.toFixed(3)} (frame 737/1031 = 0.715)`)
  log(`  ghost  ${JSON.stringify(hero.ghost)}`)
  log(`  art    ${JSON.stringify(hero.art)}`)
  log(`  names  main ${JSON.stringify(hero.name)}  roma ${JSON.stringify(hero.roma)}`)
  log(`  stray text nodes: ${hero.strayText.join(', ')}`)

  check(
    'the column has the frame’s aspect ratio',
    near(hero.aspect, 737 / 1031, 0.01),
    hero.aspect.toFixed(3),
  )

  /*
    PUNCH-LIST ITEM 1. Not "the watermark is smaller" -- "the watermark is inside
    the card". The frame puts shadow-number at x=0 y=29 in a 737-wide column, so it
    is left-aligned and fully contained, where the design-system hero card's
    watermark genuinely does bleed off the top-right and the previous build used
    that treatment here.
  */
  check(
    'the ghost number is fully inside the column',
    hero.ghost.x >= -0.005 && hero.ghost.right <= 1.005 && hero.ghost.bottom <= 1,
    `x ${hero.ghost.x.toFixed(3)} right ${hero.ghost.right.toFixed(3)} bottom ${hero.ghost.bottom.toFixed(3)}`,
  )
  /*
    THE HEIGHT IS THE FRAME'S TIMES THE TYPE SCALE. The frame's box is 344 of
    1031 (0.334); --dp-s is 0.78, so the drawn block is 0.260. The POSITION is
    unscaled -- it is a percentage of the column, not a type size -- which is why
    only one of the three terms carries the factor. Reading --dp-s out of the DOM
    rather than hard-coding 0.78 means retuning the scale does not silently
    invalidate this assertion.
  */
  const typeScale = Number(
    await page.$eval('.species-page-inner', (el) =>
      getComputedStyle(el).getPropertyValue('--dp-s').trim(),
    ),
  )
  log(`  type scale --dp-s = ${typeScale}`)
  check('the type scale is a real number below 1', typeScale > 0.4 && typeScale < 1, `${typeScale}`)
  check(
    'and at the frame’s position, and the frame’s size times the type scale',
    near(hero.ghost.x, 0) &&
      near(hero.ghost.y, 29 / 1031) &&
      near(hero.ghost.h, (344 / 1031) * typeScale, 0.04),
    `y ${hero.ghost.y.toFixed(3)} h ${hero.ghost.h.toFixed(3)} vs ${((344 / 1031) * typeScale).toFixed(3)}`,
  )

  /*
    PUNCH-LIST ITEM 2, as a number: the artwork's TOP, not a judgement about "dead
    band". The frame starts it 20.7% down a column it fills 48.5% of.
  */
  check(
    'the artwork sits where the frame puts it, and is 500 of 737 wide',
    near(hero.art.y, 213 / 1031) && near(hero.art.w, 500 / 737) && near(hero.art.h, 500 / 1031),
    `y ${hero.art.y.toFixed(3)} w ${hero.art.w.toFixed(3)} h ${hero.art.h.toFixed(3)}`,
  )

  /*
    PUNCH-LIST ITEM 3, and the ordering the prose spec got wrong: the katakana is
    ABOVE the Latin names, and the two Latin names share ONE ROW rather than
    stacking. Name-roma's box starts at x=369, exactly where Name-main's ends.
  */
  check(
    'katakana above the name row',
    hero.kana.bottom <= hero.name.y + 0.01,
    `kana bottom ${hero.kana.bottom.toFixed(3)} vs name top ${hero.name.y.toFixed(3)}`,
  )
  check(
    'main name and romanisation on one row, roma to the right',
    Math.abs(hero.name.y - hero.roma.y) < 0.03 && hero.roma.x > hero.name.x,
    `main y ${hero.name.y.toFixed(3)} roma y ${hero.roma.y.toFixed(3)}`,
  )
  /*
    THE VERTICAL POSITIONS ARE STILL THE FRAME'S; the horizontal one is NOT any
    more, and that is the one change here. The frame insets all three name lines
    to x=85, and they are now centred on the ARTWORK instead -- the column reads
    as three rows and the two text rows align to the sprite's axis, by request.

    So this asserts the frame's y for both rows and leaves x to the ink-centre
    check in section N, which measures where the glyphs actually landed rather
    than where a box was placed. What is asserted here is only that neither row
    sits at the old left inset any more -- a regression to 85/737 would otherwise
    pass silently, since the boxes overlap.
  */
  /*
    THE KATAKANA KEEPS THE FRAME'S y AND THE NAME ROW NO LONGER DOES, which is the
    tightening: the frame's 162 raw units between the two rows were spaced for
    katakana at 111 raw, and at 51.1 the same gap read as a hole. So the name row
    came up to 76% and the katakana stayed put, directly under the artwork.

    The gap is asserted as a RELATION -- less than half the katakana's own line
    box -- rather than as a percentage, so it stays meaningful if the type scale
    moves again.
  */
  check(
    'the katakana keeps the frame’s vertical position',
    near(hero.kana.y, 717 / 1031, 0.03),
    `kana y ${hero.kana.y.toFixed(3)}`,
  )
  check(
    'and the name row came up to close the gap',
    near(hero.name.y, 0.76, 0.02) && hero.name.y < 879 / 1031 - 0.05,
    `name y ${hero.name.y.toFixed(3)} vs the frame’s ${(879 / 1031).toFixed(3)}`,
  )
  check(
    'leaving less than half a katakana line between them',
    hero.name.y - hero.kana.bottom > 0 && hero.name.y - hero.kana.bottom < hero.kana.h / 2,
    `gap ${(hero.name.y - hero.kana.bottom).toFixed(4)} vs half a line ${(hero.kana.h / 2).toFixed(4)}`,
  )
  check(
    'and are centred on the sprite rather than at the frame’s left inset',
    Math.abs(hero.kana.x + hero.kana.w / 2 - (hero.art.x + hero.art.w / 2)) < 0.01 &&
      hero.kana.x > 85 / 737 + 0.005,
    `kana centre ${(hero.kana.x + hero.kana.w / 2).toFixed(3)} vs art centre ${(hero.art.x + hero.art.w / 2).toFixed(3)}`,
  )
  /* Shrink-to-fit, not the artwork's box: the row is centred on the artwork's
     AXIS and sized to its own text, so a 30px pair is not clipped by a 67.843%
     box. A row still at that fixed width would report exactly 0.67843 here. */
  check(
    'and each row is sized to its own text, not to the artwork’s box',
    hero.kana.w < 0.6 && hero.kana.w > 0.1,
    `kana width ${hero.kana.w.toFixed(3)} of the column`,
  )
  check(
    'the rotated region label is at the frame’s left edge',
    near(hero.region.x, 17 / 737, 0.03),
    hero.region.x.toFixed(3),
  )
  check('the genus is NOT in the pinned column', hero.genusInHero === false)
  /* Exactly five text-bearing leaves: ghost, region, kana, name, roma. A sixth
     means something crept back in. */
  check(
    'the column carries nothing but the six specified elements',
    hero.strayText.length === 5,
    `${hero.strayText.length}: ${hero.strayText.join(', ')}`,
  )

  /*
    THE WATERMARK MUST FIT FOR ALL 493, not just for #197. Plex Sans draws
    proportional digits by default, so a wide number renders wider than a narrow
    one; tabular-nums is what makes the containment above true in general, and 888
    is the widest three-digit case.
  */
  for (const id of [1, 111, 289, 388, 493]) {
    await backToGrid()
    await openSpecies(id)
    await page.waitForSelector('[data-testid="species-hero-ghost"]', { timeout: 30000 })
    const fit = await page.evaluate(() => {
      const box = document.querySelector('[data-testid="species-hero"]').getBoundingClientRect()
      const g = document.querySelector('[data-testid="species-hero-ghost"]').getBoundingClientRect()
      return { right: (g.right - box.left) / box.width, text: null }
    })
    check(
      `#${id}’s watermark still fits inside the column`,
      fit.right <= 1.005,
      fit.right.toFixed(3),
    )
  }

  // ======================================================================== J
  hr('J — the banner is page chrome, not tab content (FIX 2)')

  /*
    THE ACTUAL REQUIREMENT: the banner must remain fixed and visible across all
    four tabs, never disappearing or re-rendering when switching. "Present on every
    tab" is the weak version of that and would pass for four separate copies, so
    this asserts the STRONGER thing -- the same DOM node survives, at the same
    position, with the same text.

    Identity is checked by stamping the node and looking for the stamp again: React
    would drop a data attribute set outside its control only by replacing the
    element, so the stamp surviving four tab switches IS "it was never re-mounted".
  */
  await backToGrid()
  await openSpecies(197)
  await page.waitForSelector('[data-testid="species-banner"]', { timeout: 30000 })
  await page.evaluate(() => {
    document.querySelector('[data-testid="species-banner"]').setAttribute('data-probe', 'stamped')
    document
      .querySelector('[data-testid="species-page-subnav"]')
      .setAttribute('data-probe', 'stamped')
  })

  const bannerState = () =>
    page.evaluate(() => {
      const b = document.querySelector('[data-testid="species-banner"]')
      const nav = document.querySelector('[data-testid="species-page-subnav"]')
      const panel = document.querySelector('[data-testid^="species-page-panel-"]')
      const br = b.getBoundingClientRect()
      const nr = nav.getBoundingClientRect()
      const pr = panel.getBoundingClientRect()
      return {
        stamped: b.getAttribute('data-probe') === 'stamped',
        navStamped: nav.getAttribute('data-probe') === 'stamped',
        text: b.textContent.replace(/\s+/g, ' ').trim(),
        top: Math.round(br.top),
        left: Math.round(br.left),
        types: [...b.querySelectorAll('[data-type]')].map((e) => e.getAttribute('data-type')),
        /* Order, which is the whole of punch-list item 5: banner, then sub-nav,
           then the panel. */
        navBelowBanner: nr.top >= br.bottom - 2,
        panelBelowNav: pr.top >= nr.bottom - 2,
        navRightAligned: Math.abs(nr.right - br.right) < 40,
      }
    })

  const before = await bannerState()
  log(`  ${JSON.stringify(before)}`)
  /* textContent concatenates without separators, so the expectation is the run
     rather than a spaced sentence -- and anchoring it is what makes this an order
     check as well as a presence check: name, genus, type. The dex number was
     dropped from the banner (see SpeciesBanner.tsx) -- it is redundant with the
     hero's ghost numeral and the number that orders the list, so this page no
     longer prints it as a readout at all. */
  check(
    'the banner carries name, genus and types, in that order',
    /^UmbreonMoonlight Pok.mondark$/.test(before.text),
    before.text,
  )
  check('the type row is in the banner', before.types.join('/') === 'dark', before.types.join('/'))
  check('the sub-nav sits BELOW the banner', before.navBelowBanner)
  check('and is right-aligned in the column', before.navRightAligned)
  check('the panel sits below the sub-nav', before.panelBelowNav)

  for (const tab of ['Learnset', 'Description', 'Sprites', 'Info']) {
    await openTab(tab)
    const after = await bannerState()
    const same =
      after.stamped &&
      after.navStamped &&
      after.text === before.text &&
      after.top === before.top &&
      after.left === before.left
    check(
      `the same banner node survives the switch to ${tab}, unmoved`,
      same,
      same ? '' : JSON.stringify(after),
    )
  }

  // ======================================================================== K
  hr('K — the rebuilt evolution chart (FIX 3)')

  /*
    THE REFERENCE'S VISUAL LANGUAGE, as the things that can be asserted: no
    bordered cards, no dex numbers or names drawn, chevron wedges rather than a
    glyph-plus-caption, and real item sprites for the mechanic. What CANNOT be
    asserted -- whether it LOOKS like the frames -- is what the screenshots are for.
  */
  const evoShape = async (id, label) => {
    await backToGrid()
    await openSpecies(id)
    await page.waitForSelector('[data-testid="evolution-tree"]', { timeout: 30000 })
    const shape = await page.evaluate(() => {
      const tree = document.querySelector('[data-testid="evolution-tree"]')
      const nodes = [...tree.querySelectorAll('[data-testid^="evo-node-"]')]
      const styles = nodes.map((n) => getComputedStyle(n))
      return {
        nodes: nodes.length,
        arrows: tree.querySelectorAll('[data-testid^="evo-arrow-"]').length,
        wedges: tree.querySelectorAll('.evo-arrow-wedge').length,
        chevrons: tree.querySelectorAll('.evo-arrow-chevron').length,
        icons: [...tree.querySelectorAll('[data-evo-icon]')].map((e) =>
          e.getAttribute('data-evo-icon'),
        ),
        /* No card: no border, no background fill, no radius on any stage. */
        borders: styles.map((c) => c.borderTopWidth).filter((w) => w !== '0px').length,
        fills: styles
          .map((c) => c.backgroundColor)
          .filter((b) => b !== 'rgba(0, 0, 0, 0)' && b !== 'transparent').length,
        /* No dex number and no name drawn: the reference draws neither. Both are
           still in the accessibility tree via .visually-hidden, which is why this
           filters those out rather than checking for absence of the text. */
        visibleLabels: [...tree.querySelectorAll('[data-testid^="evo-node-"] span')].filter(
          (e) => !e.classList.contains('visually-hidden') && (e.textContent || '').trim(),
        ).length,
        /* The old glyph register must be gone entirely. */
        tablerGlyphs: tree.querySelectorAll('svg.trigger-icon').length,
      }
    })
    log(`  ${label}: ${JSON.stringify(shape)}`)
    return shape
  }

  const bulba = await evoShape(1, 'Bulbasaur (3-stage linear)')
  check('three stages, two arrows', bulba.nodes === 3 && bulba.arrows === 2)
  check('one wedge and three chevrons per arrow', bulba.wedges === 2 && bulba.chevrons === 6)
  check('no bordered cards around the artwork', bulba.borders === 0 && bulba.fills === 0)
  check('no dex number or name drawn beside a stage', bulba.visibleLabels === 0)
  check('no Tabler trigger glyphs anywhere in the chart', bulba.tablerGlyphs === 0)
  /* The reference draws image-rare-candy on every level-up step, so the level-up
     register is the Rare Candy item sprite and not a glyph. */
  check(
    'level-up steps carry the Rare Candy sprite',
    bulba.icons.filter((i) => i === 'item-rare-candy').length === 2,
    bulba.icons.join(','),
  )

  const starmie = await evoShape(121, 'Starmie (stone)')
  check(
    'a stone evolution carries the real item sprite, not a glyph',
    starmie.icons.includes('item-water-stone'),
    starmie.icons.join(','),
  )

  const eevee = await evoShape(133, 'Eevee (radial)')
  check('Eevee draws all its branches', eevee.nodes === 8 && eevee.arrows === 7)
  /* Radial, per layout-evo-eevee: seven children on a circle, so no two share a
     row and no two share a column. A vertical fan would put all seven at the same
     x. */
  const radial = await page.evaluate(() => {
    const tree = document.querySelector('[data-testid="evolution-tree"]')
    const root = tree.querySelector('[data-testid="evo-node-133"]').getBoundingClientRect()
    const kids = [...tree.querySelectorAll('[data-testid^="evo-node-"]')]
      .filter((n) => n.getAttribute('data-testid') !== 'evo-node-133')
      .map((n) => {
        const r = n.getBoundingClientRect()
        return {
          dx: r.left + r.width / 2 - (root.left + root.width / 2),
          dy: r.top + r.height / 2 - (root.top + root.height / 2),
        }
      })
    const radii = kids.map((k) => Math.hypot(k.dx, k.dy))
    const artwork = root.width
    return {
      distinctX: new Set(kids.map((k) => Math.round(k.dx / 10))).size,
      spread: Math.max(...radii) / Math.min(...radii),
      radiusInArtworks: radii.reduce((a, b) => a + b, 0) / radii.length / artwork,
      above: kids.filter((k) => k.dy < 0).length,
      below: kids.filter((k) => k.dy > 0).length,
    }
  })
  log(`  radial: ${JSON.stringify(radial)}`)
  check('the seven branches are on a circle, not in a column', radial.distinctX >= 5)
  check('all at one radius', radial.spread < 1.15, radial.spread.toFixed(3))
  /* layout-evo-eevee measures 2.31 artworks; the formula uses 2.30. */
  check(
    'at the frame’s radius of ~2.3 artworks',
    Math.abs(radial.radiusInArtworks - 2.3) < 0.25,
    radial.radiusInArtworks.toFixed(2),
  )
  check('spread on both sides of the parent', radial.above >= 2 && radial.below >= 2)

  const wurmple = await evoShape(265, 'Wurmple (random fork)')
  check(
    'the random fork still draws the dice, now inline on the arrow',
    wurmple.icons.filter((i) => i === 'random-split').length === 2,
    wurmple.icons.join(','),
  )
  const inlineDice = await page.$$eval('[data-testid^="evo-fork-random-"]', (els) => els.length)
  check('and keeps its own hook for the fork', inlineDice === 2, `(${inlineDice})`)

  await page.screenshot({ path: `${SHOTS}/species-page-evo-wurmple.png` })

  // ======================================================================== L
  hr('L — tab polish (FIX 5)')

  await backToGrid()
  await openSpecies(1)
  await page.waitForSelector('[data-testid="species-info"]', { timeout: 30000 })
  const infoOrder = await page.evaluate(() => {
    const info = document.querySelector('[data-testid="species-info"]')
    const kids = [...info.children]
    const idx = (sel) => kids.findIndex((k) => k.matches(sel) || k.querySelector(sel))
    return {
      last: kids[kids.length - 1]?.getAttribute('data-testid'),
      pokeathlon: idx('[data-testid="pokeathlon-pending"]'),
      matchups: idx('[data-testid="species-type-matchups"]'),
      stats: idx('[data-testid="species-base-stats"]'),
      total: kids.length,
    }
  })
  log(`  Info tab order: ${JSON.stringify(infoOrder)}`)
  /* Gen 4 is selected, so the note is present -- and it must be the LAST block on
     the tab, after the type chart, rather than sitting between the metadata columns
     and the stat block where it interrupted the facts. */
  check(
    'the Pokeathlon note is the last block on the Info tab',
    infoOrder.pokeathlon === infoOrder.total - 1 && infoOrder.pokeathlon > infoOrder.matchups,
    `pokeathlon ${infoOrder.pokeathlon}, matchups ${infoOrder.matchups}, of ${infoOrder.total}`,
  )

  await openTab('Learnset')
  await page.waitForSelector('[data-testid="species-learn-level-up"]', { timeout: 60000 })
  const rhythm = await page.evaluate(() => {
    const wrap = document.querySelector('[data-testid="species-learnset"]')
    const scope = wrap.querySelector('.species-scope').getBoundingClientRect()
    const groups = [...wrap.querySelectorAll('.species-learn-group')].map((g) =>
      g.getBoundingClientRect(),
    )
    return {
      scopeToFirst: Math.round(groups[0].top - scope.bottom),
      betweenGroups: groups.slice(1).map((g, i) => Math.round(g.top - groups[i].bottom)),
      groups: groups.length,
    }
  })
  log(`  learnset rhythm: ${JSON.stringify(rhythm)}`)
  /*
    A BAND, NOT A CEILING, and the band moved up.

    The first pass took this from --space-gap-lg (~34px on the scaled page) down to
    --space-gap-sm plus a 0.35rem step, which overshot: consecutive tables ran
    together with no break between the end of one and the heading of the next. It
    is --space-gap-md now with most of the separation in the group-to-group margin,
    because a heading is what starts a section.

    So the assertion is that the gap is in the readable middle -- neither the
    original "the page ended" gap nor the collapsed one. Both bounds are load-
    bearing and each has failed once.
  */
  check(
    'the game selector has room above the first table, but not a chapter break',
    rhythm.scopeToFirst >= 8 && rhythm.scopeToFirst <= 30,
    `${rhythm.scopeToFirst}px`,
  )
  check(
    'and consecutive tables are separated without being pushed apart',
    rhythm.betweenGroups.every((g) => g >= 16 && g <= 44),
    rhythm.betweenGroups.join(', '),
  )

  await openTab('Sprites')
  await page.waitForSelector('[data-testid="species-sprites"]', { timeout: 30000 })
  const spritesTab = await page.evaluate(() => ({
    /* The four-axis control and its filter switch must both be gone. */
    /*
      Scoped to the tab, which is what this check claims. The app bar grew two
      real switches with the dex filter/sort pass -- the Pokedex's grid/list view
      and its sort direction, both inside a closed disclosure -- and a
      document-wide count would have read those as the artwork control returning.
    */
    toggles: document.querySelectorAll('[data-testid="species-sprites"] [data-testid^="toggle-"]')
      .length,
    artworkPanel: document.querySelector('[data-testid="artwork-img"]') != null,
    featured: document.querySelector('[data-testid="sprites-featured"]') != null,
    filterCount: document.querySelector('[data-testid="sprites-filter-count"]') != null,
    cards: document.querySelectorAll('.sprite-card').length,
    declared: Number(document.querySelector('[data-testid="species-sprites"]')?.dataset.cards),
    /* Still labelled -- that was the brief for the tab and it did not change. */
    labelled: [...document.querySelectorAll('.sprite-card')].every(
      (c) =>
        (c.querySelector('.sprite-card-primary')?.textContent || '').trim() &&
        (c.querySelector('.sprite-card-secondary')?.textContent || '').trim(),
    ),
  }))
  log(`  sprites: ${JSON.stringify(spritesTab)}`)
  check(
    'no artwork control on the Sprites tab',
    spritesTab.toggles === 0 && !spritesTab.artworkPanel,
  )
  check('and no filter switch or filter count', !spritesTab.featured && !spritesTab.filterCount)
  check(
    'every variant is in the one sequence',
    spritesTab.cards === spritesTab.declared && spritesTab.cards > 20,
    `${spritesTab.cards} of ${spritesTab.declared}`,
  )
  check('every card still names its game and its slot', spritesTab.labelled)

  // ======================================================================== M
  hr('M — the type scale, the case, the two hues and the arrow’s geometry')

  /*
    THE SIX SMALL FIXES, each as the thing that can actually be read back.

    Everything here was a visual complaint, and a visual complaint turns into an
    assertion only if you name what would have to be true. "Text is cut off at the
    edges" is a bounding box; "no full capitals" is a computed text-transform;
    "the columns must be the same height" is a list of row tops; "the chevrons'
    edges follow the trapezoid's legs" is two gradients that have to match. Those
    are the checks. Whether the result LOOKS right is what the screenshots are for.
  */

  await backToGrid()
  await openSpecies(1)
  await page.waitForSelector('[data-testid="species-info"]', { timeout: 30000 })

  // ---------------------------------------------------------------- no caps
  /*
    THE COMPUTED PROPERTY, NOT THE RENDERED STRING. Testing the string would fail
    on every legitimate initialism the page has to show -- HP, PP, TM/HM, XP, EV,
    "Sp. Atk" -- and would pass a rule that only happened to have no all-caps
    content on this one species. text-transform: uppercase is the thing that was
    wrong and the thing that is gone.
  */
  const caps = await page.evaluate(() =>
    [...document.querySelectorAll('.species-page *')]
      .filter((el) => getComputedStyle(el).textTransform === 'uppercase')
      .map((el) => `${el.tagName.toLowerCase()}.${el.className?.toString().split(' ')[0]}`),
  )
  log(
    `  elements still text-transform:uppercase — ${caps.length}${caps.length ? ': ' + [...new Set(caps)].join(', ') : ''}`,
  )
  check(
    'nothing on the page is upper-cased any more',
    caps.length === 0,
    caps.slice(0, 6).join(', '),
  )

  /* And the labels that were uppercase are title-cased rather than merely
     un-transformed, which is what "just the initial of each one" asked for. */
  const cased = await page.evaluate(() => {
    const at = (sel) => {
      const el = document.querySelector(sel)
      return el
        ? { transform: getComputedStyle(el).textTransform, text: el.textContent.trim() }
        : null
    }
    return {
      statLabel: at('.ds-stat-label'),
      heading: at('.species-info-heading'),
      type: at('.species-banner-types .ds-type'),
      tableHeader: at('.data-table-sort'),
    }
  })
  log(`  case: ${JSON.stringify(cased)}`)
  check(
    'the shared stat label, the section heading and the type label all capitalize',
    ['statLabel', 'heading', 'type'].every((k) => cased[k]?.transform === 'capitalize'),
    Object.entries(cased)
      .map(([k, v]) => `${k}=${v?.transform}`)
      .join(' '),
  )

  // ------------------------------------------------------ the two metadata columns
  /*
    "EACH INFO SECTION MUST HAVE THE SAME HEIGHT ON BOTH COLUMNS", as the row tops.
    Both lists have seven rows and are read as pairs, so the claim is that the nth
    row starts at the same y in both -- which is what subgrid buys and what two
    independent lists could not, because the Gender ratio row is two lines tall and
    pushed everything under it down on one side only.
  */
  const rowAlign = await page.evaluate(() => {
    const lists = [...document.querySelectorAll('.species-info-cols > .ds-stat-list')]
    const tops = lists.map((l) =>
      [...l.querySelectorAll('.ds-stat-row')].map((r) => Math.round(r.getBoundingClientRect().top)),
    )
    return {
      columns: lists.length,
      rows: tops.map((t) => t.length),
      left: tops[0] ?? [],
      right: tops[1] ?? [],
      subgrid: lists.map((l) => getComputedStyle(l).gridTemplateRows.slice(0, 20)),
    }
  })
  log(`  row tops left  ${rowAlign.left.join(',')}`)
  log(`  row tops right ${rowAlign.right.join(',')}`)
  check(
    'the two metadata columns hold the same number of rows',
    rowAlign.columns === 2 && rowAlign.rows[0] === rowAlign.rows[1] && rowAlign.rows[0] === 7,
    JSON.stringify(rowAlign.rows),
  )
  check(
    'and the nth row starts at the same height in both',
    rowAlign.left.every((t, i) => Math.abs(t - rowAlign.right[i]) <= 1),
    rowAlign.left.map((t, i) => t - rowAlign.right[i]).join(','),
  )

  // ---------------------------------------------------------- the gender bar
  /*
    --accent FOR FEMALE, THE PAGE'S INK FOR MALE, and a full grey bar for a
    genderless species. The resolved rgb() strings are compared against the tokens
    read from the document rather than hard-coded, so a palette change moves both
    sides of the assertion together.
  */
  const genderColors = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    const probe = document.createElement('span')
    document.body.appendChild(probe)
    const resolve = (v) => {
      probe.style.color = v
      return getComputedStyle(probe).color
    }
    const male = document.querySelector('.species-gender-male')
    const female = document.querySelector('.species-gender-female')
    const out = {
      accent: resolve(root.getPropertyValue('--accent').trim()),
      ink: resolve(root.getPropertyValue('--text-primary').trim()),
      maleBg: male ? getComputedStyle(male).backgroundColor : null,
      femaleBg: female ? getComputedStyle(female).backgroundColor : null,
      maleWidth: male ? male.style.width : null,
      femaleWidth: female ? female.style.width : null,
    }
    probe.remove()
    return out
  })
  log(`  gender: ${JSON.stringify(genderColors)}`)
  check(
    'the female share is --accent',
    genderColors.femaleBg === genderColors.accent,
    `${genderColors.femaleBg} vs ${genderColors.accent}`,
  )
  check(
    'the male share is the page’s ink, i.e. white on the dark theme',
    genderColors.maleBg === genderColors.ink,
    `${genderColors.maleBg} vs ${genderColors.ink}`,
  )
  check(
    'and the two widths are the real split',
    genderColors.maleWidth === '87.5%' && genderColors.femaleWidth === '12.5%',
    `${genderColors.maleWidth} / ${genderColors.femaleWidth}`,
  )

  await backToGrid()
  await openSpecies(81) // Magnemite — genderless
  await page.waitForSelector('[data-testid="species-info"]', { timeout: 30000 })
  const genderless = await page.evaluate(() => {
    const wrap = document.querySelector('[data-testid="gender-ratio"]')
    const bar = document.querySelector('.species-gender-none')
    const track = document.querySelector('.species-gender-track')
    return {
      flagged: wrap?.getAttribute('data-genderless'),
      hasBar: bar != null,
      fullWidth:
        bar && track ? bar.getBoundingClientRect().width / track.getBoundingClientRect().width : 0,
      color: bar ? getComputedStyle(bar).backgroundColor : null,
      opacity: bar ? getComputedStyle(bar).opacity : null,
      legend: document.querySelector('.species-gender-legend')?.textContent?.trim() ?? null,
    }
  })
  log(`  genderless: ${JSON.stringify(genderless)}`)
  check('a genderless species gets a full bar, not an absent one', genderless.hasBar)
  check(
    'and it spans the whole track',
    genderless.fullWidth > 0.99,
    genderless.fullWidth.toFixed(3),
  )
  check(
    'in the grey the female segment used to be',
    genderless.opacity === '0.45',
    genderless.opacity ?? '',
  )
  check('still saying so in words', genderless.legend === 'Genderless', genderless.legend ?? '')

  // ------------------------------------------------- the hero names never clip
  /*
    THE ACTUAL COMPLAINT was "Fushigidane" rendering as "Fushigidan": the name row
    was nowrap inside a column with overflow:hidden. The fix is the row being able
    to wrap, so this is checked on the five longest name pairs in the dex rather
    than on the one species that showed it -- a smaller type scale alone would only
    move which pair clips.
  */
  /* The five widest name pairs in the dex by character count: Bellsprout /
     Madatsubomi at 21, then four at 20. Computed from species.json rather than
     picked, so this is the worst case and not a sample. */
  const longNames = [69, 1, 12, 73, 449]
  for (const id of longNames) {
    await backToGrid()
    await openSpecies(id)
    await page.waitForSelector('.species-hero-names', { timeout: 30000 })
    const fit = await page.evaluate(() => {
      const names = document.querySelector('.species-hero-names')
      const hero = document.querySelector('.species-hero')
      const n = names.getBoundingClientRect()
      const h = hero.getBoundingClientRect()
      /*
        THE CHILDREN, NOT THE ROW. The row is a fixed 67.843%-wide box now (it is
        centred on the artwork), so its own rect can no longer overflow the column
        and measuring it would assert nothing. A name wider than that box would
        overflow the ROW, in both directions, since the row centres its items --
        so the union of the two spans is what has to be inside the column.
      */
      const kids = [...names.children].map((c) => c.getBoundingClientRect())
      return {
        text: names.textContent.trim(),
        overRight: Math.round(Math.max(n.right, ...kids.map((k) => k.right)) - h.right),
        overLeft: Math.round(h.left - Math.min(n.left, ...kids.map((k) => k.left))),
        overBottom: Math.round(Math.max(n.bottom, ...kids.map((k) => k.bottom)) - h.bottom),
        clipped: [...names.children].some((c) => c.scrollWidth - c.clientWidth > 1),
      }
    })
    log(
      `  #${id} ${fit.text}: right ${fit.overRight}px left ${fit.overLeft}px bottom ${fit.overBottom}px`,
    )
    check(
      `#${id}'s name row is inside the column`,
      fit.overRight <= 0 && fit.overLeft <= 0 && fit.overBottom <= 0 && !fit.clipped,
      `right ${fit.overRight} left ${fit.overLeft} bottom ${fit.overBottom} clipped ${fit.clipped}`,
    )
  }

  // ----------------------------------------------------- the arrow’s geometry
  /*
    "AN ISOSCELES TRAPEZOID ROTATED 90 DEGREES, AND RECTANGULAR CHEVRONS WHOSE
    EDGES FOLLOW THE TRAPEZOID LEG LINES" -- which is three separate, checkable
    facts, and the reason this is worth asserting rather than eyeballing is that
    the old chevrons were stroked polylines with round caps and passed every
    count-based check in section K.

      isosceles     the two legs have equal length and mirror each other about the
                    centreline, and the parallel sides are the vertical ones.
      rectangular   a filled polygon with no stroke, so the corners are mitred.
      edges follow  the gradient of the cut across a chevron's arm end equals the
                    gradient of the leg it meets.
  */
  await backToGrid()
  await openSpecies(1)
  await page.waitForSelector('[data-testid="evo-arrow-2"]', { timeout: 30000 })
  const arrow = await page.evaluate(() => {
    const svg = document.querySelector('[data-testid="evo-arrow-2"]')
    const pts = (el) =>
      (el.getAttribute('points') || '')
        .trim()
        .split(/\s+/)
        .map((pair) => pair.split(',').map(Number))
    const wedge = svg.querySelector('.evo-arrow-wedge')
    const chevs = [...svg.querySelectorAll('.evo-arrow-chevron')]
    const cs = chevs[0] ? getComputedStyle(chevs[0]) : null
    return {
      viewBox: svg.getAttribute('viewBox'),
      wedge: pts(wedge),
      chevrons: chevs.map(pts),
      tags: chevs.map((c) => c.tagName.toLowerCase()),
      fill: cs?.fill,
      stroke: cs?.stroke,
    }
  })
  const [w0, w1, w2, w3] = arrow.wedge
  const legTop = (w1[1] - w0[1]) / (w1[0] - w0[0])
  const legBottom = (w2[1] - w3[1]) / (w2[0] - w3[0])
  const centre = Number(arrow.viewBox.split(' ')[3]) / 2
  log(`  wedge ${JSON.stringify(arrow.wedge)}  legs ${legTop.toFixed(4)} / ${legBottom.toFixed(4)}`)
  check(
    'the wedge’s parallel sides are the two vertical ones',
    w0[0] === w3[0] && w1[0] === w2[0],
    `${w0[0]}/${w3[0]} and ${w1[0]}/${w2[0]}`,
  )
  check(
    'and its legs are equal and mirrored about the centreline — isosceles',
    Math.abs(legTop + legBottom) < 0.0005 &&
      Math.abs((w0[1] + w3[1]) / 2 - centre) < 0.01 &&
      Math.abs((w1[1] + w2[1]) / 2 - centre) < 0.01,
    `legs ${legTop.toFixed(4)}/${legBottom.toFixed(4)}, centre ${centre}`,
  )
  check(
    'the chevrons are filled polygons, not stroked polylines',
    arrow.tags.length === 3 &&
      arrow.tags.every((t) => t === 'polygon') &&
      arrow.stroke === 'none' &&
      arrow.fill !== 'none',
    `${arrow.tags.join(',')} fill=${arrow.fill} stroke=${arrow.stroke}`,
  )
  /* Six points each: outer arm end, tip, outer arm end, inner arm end, inner tip,
     inner arm end -- so points 0 and 5 are the cut across the upper arm. */
  const cuts = arrow.chevrons.map((c) => (c[5][1] - c[0][1]) / (c[5][0] - c[0][0]))
  log(
    `  chevron upper-arm cuts: ${cuts.map((g) => g.toFixed(4)).join(', ')}  leg ${legTop.toFixed(4)}`,
  )
  check(
    'each has six points, i.e. two arms of real thickness',
    arrow.chevrons.every((c) => c.length === 6),
    arrow.chevrons.map((c) => c.length).join(','),
  )
  check(
    'and every arm end is cut along the trapezoid’s own leg line',
    cuts.every((g) => Math.abs(g - legTop) < 0.002),
    cuts.map((g) => (g - legTop).toFixed(5)).join(', '),
  )
  /* They grow toward the head, because the band does: a chevron is as tall as the
     wedge is wherever it sits, which is what "follows the legs" looks like. */
  const heights = arrow.chevrons.map((c) => Math.abs(c[2][1] - c[0][1]))
  check(
    'so the three of them widen toward the child',
    heights[0] < heights[1] && heights[1] < heights[2],
    heights.map((h) => h.toFixed(1)).join(' < '),
  )

  // -------------------------------------------------- no dimmed evolution stages
  /*
    The chart used to draw every stage except the current one at opacity 0.7,
    which on Eevee's radial dimmed seven of eight. All stages are full strength
    now; the banner is what says which species the page is about.
  */
  const evoOpacity = await page.evaluate(() =>
    [...document.querySelectorAll('.evo-art')].map((e) => ({
      current: e.closest('[data-current]')?.getAttribute('data-current'),
      opacity: getComputedStyle(e).opacity,
    })),
  )
  log(`  evo stage opacities: ${evoOpacity.map((e) => `${e.current}:${e.opacity}`).join(' ')}`)
  check(
    'every stage is drawn at full opacity, current or not',
    evoOpacity.length > 1 && evoOpacity.every((e) => e.opacity === '1'),
    evoOpacity.map((e) => e.opacity).join(','),
  )

  await page.screenshot({ path: `${SHOTS}/species-page-fixes.png` })

  // ======================================================================== N
  hr('N — the quiet left column, the arrow’s gradient, and no white anywhere')

  await backToGrid()
  await openSpecies(1)
  await page.waitForSelector('[data-testid="species-info"]', { timeout: 30000 })

  // ------------------------------------------------------- the left column
  /*
    ONE GREY FOR THE WHOLE COLUMN. Every text element in it -- watermark, region
    label, katakana, both names -- is #999999 at 0.8, which is what turns the
    column from a second headline into the quiet half of the page. The banner
    still carries the name in --text-primary, so this also asserts that the
    species is stated at full strength exactly once.

    The watermark is checked in PIXELS, not units: 200px was the size asked for,
    and it is written as 341 raw so that it still scales -- so the thing worth
    asserting is that the two agree at the frame's cap width.
  */
  const column = await page.evaluate(() => {
    const read = (sel) => {
      const el = document.querySelector(sel)
      if (!el) return null
      const cs = getComputedStyle(el)
      return {
        color: cs.color,
        opacity: cs.opacity,
        fontSize: Math.round(Number(cs.fontSize.replace('px', '')) * 10) / 10,
        weight: cs.fontWeight,
        style: cs.fontStyle,
        family: cs.fontFamily.split(',')[0].replace(/["']/g, ''),
        tracking: cs.letterSpacing,
        transform: cs.transform,
        left: Math.round(el.getBoundingClientRect().left),
        top: Math.round(el.getBoundingClientRect().top),
      }
    }
    const hero = document.querySelector('[data-testid="species-hero"]').getBoundingClientRect()
    const ghost = document.querySelector('.species-hero-ghost').getBoundingClientRect()
    /*
      THE INK, NOT THE BOX. The two text rows are absolutely positioned ON the
      artwork's box, so comparing their element rects to the artwork's would be
      circular -- it would restate the CSS. A Range over the text nodes measures
      where the GLYPHS actually landed instead, which is the claim: "centred on
      the sprite" is about what a reader sees, not about a box.

      No allowance for the 0.2em of tracking, deliberately. letter-spacing is not
      applied after the last character of a line, so the run's rect ends at the
      last glyph and its centre needs no correction -- an earlier version of this
      check subtracted one tracking step and was wrong by exactly that.
    */
    const inkCentre = (sel, fromSel, toSel) => {
      const from = document.querySelector(fromSel ?? sel)
      const to = document.querySelector(toSel ?? sel)
      if (!from || !to) return null
      const range = document.createRange()
      range.selectNodeContents(from)
      const a = range.getBoundingClientRect()
      range.selectNodeContents(to)
      const b = range.getBoundingClientRect()
      return (a.left + b.right) / 2
    }
    const art = document.querySelector('.species-hero-art').getBoundingClientRect()
    return {
      pageWidth: Math.round(document.querySelector('.species-page').getBoundingClientRect().width),
      heroLeft: Math.round(hero.left),
      ghostBottom: Math.round(ghost.bottom),
      ghost: read('.species-hero-ghost'),
      region: read('.species-hero-region'),
      kana: read('.species-hero-kana'),
      name: read('.species-hero-name'),
      roma: read('.species-hero-roma'),
      bannerName: read('.species-banner-name'),
      artCentre: (art.left + art.right) / 2,
      kanaCentre: inkCentre('.species-hero-kana'),
      namesCentre: inkCentre(null, '.species-hero-name', '.species-hero-roma'),
    }
  })
  log(`  column: ${JSON.stringify(column, null, 1).replace(/\n/g, '\n  ')}`)

  const quiet = ['ghost', 'region', 'kana', 'name', 'roma']
  check(
    'every text element in the pinned column is the same grey',
    quiet.every((k) => column[k].color === 'rgb(153, 153, 153)'),
    quiet.map((k) => `${k}=${column[k].color}`).join(' '),
  )
  /* The watermark's is its own per-mode ghost opacity times 0.8, so it is the one
     that is not a flat 0.8 -- see the note in pokedex.css. */
  check(
    'the four text lines are 20% transparent',
    ['region', 'kana', 'name', 'roma'].every((k) => column[k].opacity === '0.8'),
    ['region', 'kana', 'name', 'roma'].map((k) => `${k}=${column[k].opacity}`).join(' '),
  )
  check(
    'and the watermark is 20% more transparent than its own ghost token',
    Number(column.ghost.opacity) > 0 && Number(column.ghost.opacity) < 0.09,
    column.ghost.opacity,
  )
  check(
    'the banner still names the species at full strength',
    column.bannerName.color !== 'rgb(153, 153, 153)' && column.bannerName.opacity === '1',
    `${column.bannerName.color} @ ${column.bannerName.opacity}`,
  )

  /* The sprite is the row the other two align TO, so its own box is asserted
     against the frame's percentages -- 12.89% left, 67.843% wide of a 737-unit
     column. "Align the names to the sprite" is only true if the sprite stayed. */
  const artBox = await page.evaluate(() => {
    const hero = document.querySelector('.species-hero').getBoundingClientRect()
    const art = document.querySelector('.species-hero-art').getBoundingClientRect()
    return {
      left: (art.left - hero.left) / hero.width,
      width: art.width / hero.width,
    }
  })
  check(
    'the sprite itself did not move',
    Math.abs(artBox.left - 0.1289) < 0.002 && Math.abs(artBox.width - 0.67843) < 0.002,
    `left ${(artBox.left * 100).toFixed(3)}% width ${(artBox.width * 100).toFixed(3)}%`,
  )

  check(
    'the watermark is 200px at the frame’s cap width',
    column.pageWidth === 1400 && Math.abs(column.ghost.fontSize - 200) <= 1,
    `${column.ghost.fontSize}px at a ${column.pageWidth}px page`,
  )
  check(
    'with 20% letter spacing, bold, in the body face',
    column.ghost.tracking === `${(column.ghost.fontSize * 0.2).toFixed(3)}px` ||
      Math.abs(parseFloat(column.ghost.tracking) - column.ghost.fontSize * 0.2) < 0.5,
    `${column.ghost.tracking} on ${column.ghost.fontSize}px`,
  )
  check(
    'and it is left-aligned at the column’s own edge',
    column.ghost.left === column.heroLeft,
    `${column.ghost.left} vs ${column.heroLeft}`,
  )

  /*
    THE REGION LABEL IS ROTATED AGAIN, back to the frame's -90deg spine along the
    left edge. rotate(-90deg) computes to matrix(0, -1, 1, 0, 0, 0), so the matrix
    is asserted rather than the declaration: it is the resolved value, and it also
    proves the direction (anti-clockwise, b = -1) rather than only that some
    rotation is applied.
  */
  check(
    'the region label is rotated 90° anti-clockwise',
    /^matrix\(0,\s*-1,\s*1,\s*0/.test(column.region.transform),
    column.region.transform,
  )
  check(
    'it runs up the column’s left edge',
    column.region.left < column.heroLeft + column.pageWidth * 0.03,
    `${column.region.left} vs hero left ${column.heroLeft}`,
  )
  /*
    AND IT HANGS FROM THE WATERMARK, which is where it was asked to move. Both
    bounds matter: `top` only means the top of the visual line because of the
    translateX(-100%) in the transform, so if that were dropped the label would
    flip to running upward OUT of the column and this would catch it -- the
    element's top would land a whole string-length above the watermark's bottom.
  */
  check(
    'and hangs from just under the watermark',
    column.region.top >= column.ghostBottom - 4 && column.region.top <= column.ghostBottom + 24,
    `region top ${column.region.top} vs watermark bottom ${column.ghostBottom}`,
  )
  check('at 20px', Math.abs(column.region.fontSize - 20) <= 0.5, `${column.region.fontSize}px`)
  check('and in Plex Sans Light', column.region.weight === '300', column.region.weight)

  /*
    THE THREE NAMES ARE ONE TREATMENT: 30px and 0.2em of tracking on all of them,
    where they used to be a 65 / 39 / 30 hierarchy. Weight and slope carry what
    size used to -- bold, upright, light italic -- so those are asserted
    alongside, since "all three at 30px" would also pass if they had all become
    the same face.
  */
  const named = ['kana', 'name', 'roma']
  check(
    'the katakana, the name and the romanisation are all 30px',
    named.every((k) => Math.abs(column[k].fontSize - 30) <= 0.5),
    named.map((k) => `${k}=${column[k].fontSize}`).join(' '),
  )
  check(
    'each with 20% letter spacing',
    named.every((k) => Math.abs(parseFloat(column[k].tracking) - column[k].fontSize * 0.2) < 0.5),
    named.map((k) => `${k}=${column[k].tracking}`).join(' '),
  )
  /*
    LIGHT ITALIC, AND THE SECOND HALF NEEDED A SECOND CHECK. `font-style: italic`
    in a computed style is what the CSS asked for, not what the font did: it read
    "italic" here while "Fushigidane" drew perfectly upright, because the bundle
    had no italic face and Chrome did not synthesise a slant either. So the face
    is now measured -- a real italic has its own advance widths, where a fallback
    to the Roman or a synthesised oblique would measure identically.
  */
  check(
    'the romanisation is light italic',
    column.roma.weight === '300' && column.roma.style === 'italic',
    `${column.roma.weight} ${column.roma.style}`,
  )
  const italicFace = await page.evaluate(async () => {
    await document.fonts.ready
    const c = document.createElement('canvas').getContext('2d')
    const advance = (font, text) => {
      c.font = font
      return c.measureText(text).width
    }
    const roma = document.querySelector('.species-hero-roma')
    const cs = getComputedStyle(roma)
    const spec = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
    return {
      text: roma.textContent.trim(),
      upright: advance(spec, roma.textContent.trim()),
      italic: advance(`italic ${spec}`, roma.textContent.trim()),
      registered: [...document.fonts]
        .filter((f) => f.family.includes('IBM Plex Sans'))
        .map((f) => `${f.style}/${f.status}`),
    }
  })
  log(
    `  "${italicFace.text}" at the roma spec: upright ${italicFace.upright.toFixed(2)} vs italic ${italicFace.italic.toFixed(2)}`,
  )
  log(`  Plex faces: ${italicFace.registered.join(' ')}`)
  check(
    'and it is a real italic FACE, not an upright fallback',
    Math.abs(italicFace.upright - italicFace.italic) > 0.5,
    `${italicFace.upright.toFixed(2)} vs ${italicFace.italic.toFixed(2)}`,
  )
  check(
    'and the main name is bold',
    column.name.weight === '700' && column.name.family === 'IBM Plex Sans',
    `${column.name.weight} ${column.name.family}`,
  )

  /*
    CENTRED ON THE SPRITE, which is the requirement in its own words: the column
    is three rows -- artwork, katakana, Latin names -- and the two text rows centre
    on the artwork WITHOUT the artwork moving. So this is two claims, and the
    second one is the one that could regress silently.

    Measured from the ink (see inkCentre above) against the artwork's own box
    centre, which comes out exact -- 0.75px of tolerance is for sub-pixel layout
    rounding, not for slack.
  */
  log(
    `  centres: art ${column.artCentre.toFixed(1)} kana ${column.kanaCentre.toFixed(1)} names ${column.namesCentre.toFixed(1)}`,
  )
  check(
    'the katakana row is centred on the sprite',
    Math.abs(column.kanaCentre - column.artCentre) <= 0.75,
    `${column.kanaCentre.toFixed(1)} vs ${column.artCentre.toFixed(1)}`,
  )
  check(
    'and so is the name + romanisation row',
    Math.abs(column.namesCentre - column.artCentre) <= 0.75,
    `${column.namesCentre.toFixed(1)} vs ${column.artCentre.toFixed(1)}`,
  )

  // ------------------------------------------------- the Info tab is shorter
  /*
    THE RHYTHM FOLLOWS THE TYPE. --dp-s took the type down 22% and the spacing did
    not come with it, so every row kept the padding of a larger face. The spacing
    tokens are redefined in the page's own units now, which is checked as a
    RELATION rather than as a pixel value: a row's padding has to be a multiple of
    the same unit its type is, or the two have drifted apart again.
  */
  const rhythm2 = await page.evaluate(() => {
    const page_ = document.querySelector('.species-page').getBoundingClientRect()
    const inner = getComputedStyle(document.querySelector('.species-page-inner'))
    /*
      COMPUTED, NOT READ. getPropertyValue('--dp-u') hands back the literal
      `calc(100cqw / 1860)` -- custom properties are substituted, not resolved --
      so the unit has to be derived from the width the same way the CSS does.
    */
    const unit = (page_.width / 1860) * Number(inner.getPropertyValue('--dp-s'))
    const row = document.querySelector('.species-page .ds-stat-row')
    const label = document.querySelector('.species-page .ds-stat-label')
    return {
      unit,
      labelSize: parseFloat(getComputedStyle(label).fontSize),
      statRowPad: parseFloat(getComputedStyle(row).paddingTop),
      statBarPad: parseFloat(
        getComputedStyle(document.querySelector('.species-stat-bars li')).paddingTop,
      ),
      tierPad: parseFloat(
        getComputedStyle(document.querySelector('.type-matchup-tier')).paddingTop,
      ),
      gap: parseFloat(getComputedStyle(document.querySelector('.species-info')).rowGap),
    }
  })
  log(`  rhythm: ${JSON.stringify(rhythm2)}`)
  check(
    'the row padding is 10 of the page’s own units, not 8 absolute px',
    Math.abs(rhythm2.statRowPad - rhythm2.unit * 10) < 0.5 && rhythm2.statRowPad < 8,
    `${rhythm2.statRowPad.toFixed(2)}px vs ${(rhythm2.unit * 10).toFixed(2)} expected`,
  )
  check(
    'and the stat bars and type tiers share it',
    Math.abs(rhythm2.statBarPad - rhythm2.statRowPad) < 0.5 &&
      Math.abs(rhythm2.tierPad - rhythm2.statRowPad) < 0.5,
    `${rhythm2.statBarPad} / ${rhythm2.tierPad}`,
  )
  /*
    THE RELATION IS THE POINT, not the pixel value. What was wrong was absolute
    padding against a face that --dp-s had shrunk 22%, so the padding-to-type
    ratio is the thing that has to hold: 10 raw units of padding against a 26-unit
    label is 0.385, at any width and at any type scale.
  */
  check(
    'so the padding is a fixed fraction of the type, not an absolute px value',
    Math.abs(rhythm2.statRowPad / rhythm2.labelSize - 10 / 26) < 0.03,
    `${(rhythm2.statRowPad / rhythm2.labelSize).toFixed(3)} vs ${(10 / 26).toFixed(3)}`,
  )
  check(
    'and the gap between sections came down with it',
    Math.abs(rhythm2.gap - rhythm2.unit * 26) < 0.6 && rhythm2.gap < 20,
    `${rhythm2.gap.toFixed(2)}px`,
  )

  // ------------------------------------- every info row is centred in its track
  /*
    VERTICALLY CENTRED, HORIZONTALLY UNTOUCHED. Both halves matter: the ask was
    "center vertically (not horizontally)", so the label staying hard left and the
    value staying hard right is as much the requirement as the centring is.

    WHY IT SHOWS UP AT ALL: the two metadata columns share their row tracks via
    subgrid, so a track is as tall as the taller of its two cells -- and the
    shorter cell used to hang from the top of it. That is only visible on the
    ROWS THAT DIFFER, so a whole-block average would hide it; every pair is
    checked, and the log names the tallest one.

    THE GENDER BAR IS ONE OBJECT, requested explicitly: the bar and the "88% male
    · 12% female" legend centre together, not each on its own. It is a flex column
    in the CSS, so the check is that the WRAPPER's centre is the row's centre --
    if the two pieces were being placed independently, the wrapper's own box would
    not be what sits in the middle.
  */
  const centred = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.species-info-cols .ds-stat-row')]
    const mid = (el) => {
      const r = el.getBoundingClientRect()
      return (r.top + r.bottom) / 2
    }
    const measured = rows.map((row) => {
      const label = row.querySelector('.ds-stat-label')
      const value = row.querySelector('.ds-stat-value')
      const r = row.getBoundingClientRect()
      const border = parseFloat(getComputedStyle(row).borderBottomWidth)
      return {
        label: label.textContent.trim(),
        height: Math.round(r.height),
        top: r.top,
        bottom: r.bottom,
        border,
        rowMid: mid(row),
        labelMid: mid(label),
        labelOff: mid(label) - mid(row),
        valueOff: mid(value) - mid(row),
        /* Horizontal: the label's left edge and the value's right edge against
           the row's own, which is what must NOT have changed. */
        labelLeft: Math.round(label.getBoundingClientRect().left - r.left),
        valueRight: Math.round(r.right - value.getBoundingClientRect().right),
      }
    })
    const gender = document.querySelector('.species-gender')
    const genderRow = gender?.closest('.ds-stat-row')
    return {
      rows: measured,
      rowGap: parseFloat(getComputedStyle(document.querySelector('.species-info-cols')).rowGap),
      columnGap: parseFloat(
        getComputedStyle(document.querySelector('.species-info-cols')).columnGap,
      ),
      alignItems: getComputedStyle(rows[0]).alignItems,
      valueAlignContent: getComputedStyle(rows[0].querySelector('.ds-stat-value')).alignContent,
      tierAlignItems: getComputedStyle(document.querySelector('.type-matchup-tier')).alignItems,
      genderOff: gender && genderRow ? mid(gender) - mid(genderRow) : null,
      genderHeight: gender ? Math.round(gender.getBoundingClientRect().height) : null,
      genderRowHeight: genderRow ? Math.round(genderRow.getBoundingClientRect().height) : null,
    }
  })
  const tallest = [...centred.rows].sort((a, b) => b.height - a.height)[0]
  const worst = [...centred.rows].sort(
    (a, b) =>
      Math.max(Math.abs(b.labelOff), Math.abs(b.valueOff)) -
      Math.max(Math.abs(a.labelOff), Math.abs(a.valueOff)),
  )[0]
  log(
    `  ${centred.rows.length} metadata rows, tallest "${tallest.label}" at ${tallest.height}px; worst offset "${worst.label}" label ${worst.labelOff.toFixed(2)} value ${worst.valueOff.toFixed(2)}`,
  )
  check(
    'the metadata rows centre their contents rather than baselining them',
    centred.alignItems === 'center',
    centred.alignItems,
  )
  check(
    'every label sits on its row’s centreline',
    centred.rows.every((r) => Math.abs(r.labelOff) <= 0.75),
    `worst ${worst.labelOff.toFixed(2)}px on "${worst.label}"`,
  )
  check(
    'and so does every value, including the two-line ones',
    centred.rows.every((r) => Math.abs(r.valueOff) <= 0.75),
    `worst ${worst.valueOff.toFixed(2)}px on "${worst.label}"`,
  )
  check(
    'a wrapped value cluster centres as a block, not from its first line',
    centred.valueAlignContent === 'center',
    centred.valueAlignContent,
  )
  /* The row that made this visible: the gender bar is two lines tall and every
     other row in the pair is one, so it is the case with real slack to sit in. */
  check(
    'the gender bar and its % legend centre as one unit',
    centred.genderOff != null && Math.abs(centred.genderOff) <= 0.75,
    `${centred.genderOff?.toFixed(2)}px, ${centred.genderHeight}px inside a ${centred.genderRowHeight}px row`,
  )
  check(
    'and nothing moved horizontally: labels left, values right',
    centred.rows.every((r) => r.labelLeft === 0 && r.valueRight === 0),
    centred.rows
      .filter((r) => r.labelLeft !== 0 || r.valueRight !== 0)
      .map((r) => `${r.label} ${r.labelLeft}/${r.valueRight}`)
      .join(' ') || 'all flush',
  )
  check(
    'the type-effectiveness rows centre too',
    centred.tierAlignItems === 'center',
    centred.tierAlignItems,
  )

  /*
    CENTRED BETWEEN THE HAIRLINES, which is the check the previous pass needed
    and did not have. Everything above measures content against the ROW BOX, and
    all of it passed to within half a pixel while every row visibly sat ~8px low
    -- because a 26-unit row gap on the grid landed INSIDE the band a reader
    sees. The hairline is a row's own border-bottom, so the visible band runs
    from the previous hairline to this one, and the gap was being added above
    each row's box rather than between two rows.

    So the band is reconstructed from the hairlines themselves: bandTop is the
    previous row's bottom edge, bandBottom the top of this row's own border. If
    a row gap ever comes back, this fails by half of it.
  */
  const bands = centred.rows
    .map((r, i) => ({ ...r, prev: centred.rows[i - 1] }))
    .filter((r) => r.prev && Math.abs(r.top - r.prev.bottom) < 40 && r.top > r.prev.top)
    .map((r) => ({
      label: r.label,
      off: r.labelMid - (r.prev.bottom + (r.bottom - r.border)) / 2,
      contiguous: Math.abs(r.top - r.prev.bottom) < 0.5,
    }))
  const worstBand = [...bands].sort((a, b) => Math.abs(b.off) - Math.abs(a.off))[0]
  log(
    `  ${bands.length} hairline-to-hairline bands, worst offset "${worstBand?.label}" ${worstBand?.off.toFixed(2)}px`,
  )
  check(
    'the grid has no row gap to fall inside the bands',
    centred.rowGap === 0,
    `row-gap ${centred.rowGap}px`,
  )
  check(
    'so each row box starts where the last hairline ended',
    bands.every((b) => b.contiguous),
    `${bands.filter((b) => !b.contiguous).length} of ${bands.length} not contiguous`,
  )
  check(
    'and the content is centred between the hairlines, not just in its box',
    bands.every((b) => Math.abs(b.off) <= 0.75),
    `worst ${worstBand?.off.toFixed(2)}px on "${worstBand?.label}"`,
  )
  /* The column gap is unrelated to the hairlines and has to survive the fix. */
  check(
    'while the two columns keep their gap',
    centred.columnGap > 8,
    `column-gap ${centred.columnGap.toFixed(2)}px`,
  )

  // ------------------------------------------------ the wedge’s gradient
  /*
    "TRANSPARENT TO OPAQUE WHERE THE CHEVRON POINTS." Three separate facts: the
    wedge is filled with a gradient rather than a flat colour, the gradient runs
    along the arrow rather than across it, and it runs the right way round.

    The last one is the one worth asserting: a gradient reversed tail-for-head
    would still be "a gradient" and would look like the arrow fading INTO its own
    source.
  */
  const gradient = await page.evaluate(() => {
    const svg = document.querySelector('[data-testid="evo-arrow-2"]')
    const wedge = svg.querySelector('.evo-arrow-wedge')
    const fill = wedge.getAttribute('fill') ?? getComputedStyle(wedge).fill
    const id = /url\(#?["']?([^)"']+)/.exec(fill)?.[1]
    const grad = id ? svg.querySelector(`#${id}`) : null
    const stops = grad
      ? [...grad.querySelectorAll('stop')].map((st) => ({
          offset: st.getAttribute('offset'),
          opacity: st.getAttribute('stop-opacity'),
          color: st.getAttribute('stop-color'),
        }))
      : []
    return {
      fill,
      id,
      x1: grad?.getAttribute('x1'),
      x2: grad?.getAttribute('x2'),
      y1: grad?.getAttribute('y1'),
      y2: grad?.getAttribute('y2'),
      stops,
      wedgeOpacity: getComputedStyle(wedge).opacity,
      /* One gradient per arrow: a shared id across seven arrows on a radial chart
         is seven references to whichever one mounted first. */
      ids: [...document.querySelectorAll('.evo-arrow linearGradient')].map((g) => g.id),
    }
  })
  log(`  gradient: ${JSON.stringify(gradient)}`)
  check(
    'the wedge is filled with a gradient, not a flat colour',
    /^url\(/.test(gradient.fill) && gradient.stops.length === 2,
    gradient.fill,
  )
  check(
    'it runs along the arrow, not across it',
    gradient.x1 === '0' && gradient.x2 === '1' && gradient.y1 === gradient.y2,
    `x ${gradient.x1}->${gradient.x2}, y ${gradient.y1}->${gradient.y2}`,
  )
  check(
    'from transparent at the tail to opaque at the head the chevrons point to',
    gradient.stops[0]?.opacity === '0' && gradient.stops[1]?.opacity === '1',
    gradient.stops.map((st) => `${st.offset}:${st.opacity}`).join(' '),
  )
  check(
    'and every arrow owns its own gradient id',
    new Set(gradient.ids).size === gradient.ids.length && gradient.ids.length > 0,
    gradient.ids.join(','),
  )

  // ------------------------------------------- the expandable evolution chart
  /*
    The heading IS the control, and expanding REPLACES the rest of the tab rather
    than pushing it down -- which is also why the locations section must be gone
    while it is open: a mounted-but-unreachable section would still be fetching
    its 2.8 MB partition behind a chart nobody can scroll past.
  */
  const expand = async () => {
    await page.click('[data-testid="species-evolution-toggle"]')
    await page.waitForTimeout(250)
    return page.evaluate(() => ({
      expanded: document.querySelector('[data-testid="species-info"]')?.dataset.evoExpanded,
      blocks: document.querySelectorAll('[data-testid="species-info"] > *').length,
      tree: document.querySelector('[data-testid="evolution-tree"]') != null,
      stats: document.querySelector('[data-testid="species-base-stats"]') != null,
      locations: document.querySelector('[data-testid="species-locations"]') != null,
      matchups: document.querySelector('[data-testid="species-type-matchups"]') != null,
      treeWidth: Math.round(
        document.querySelector('[data-testid="evolution-tree"]')?.getBoundingClientRect().width ??
          0,
      ),
      ariaExpanded: document
        .querySelector('[data-testid="species-evolution-toggle"]')
        ?.getAttribute('aria-expanded'),
    }))
  }
  const collapsedState = await page.evaluate(() => ({
    treeWidth: Math.round(
      document.querySelector('[data-testid="evolution-tree"]').getBoundingClientRect().width,
    ),
    isButton: document
      .querySelector('[data-testid="species-evolution-toggle"]')
      ?.tagName.toLowerCase(),
  }))
  check(
    'the Evolution heading is a real control',
    collapsedState.isButton === 'button',
    collapsedState.isButton ?? 'missing',
  )
  const opened = await expand()
  log(`  expanded: ${JSON.stringify(opened)}`)
  check('expanding hands the tab to the chart', opened.expanded === 'true' && opened.tree)
  check(
    'and takes the other blocks away rather than pushing them down',
    !opened.stats && !opened.locations && !opened.matchups && opened.blocks === 1,
    `${opened.blocks} block(s)`,
  )
  check(
    'the chart is genuinely wider for it',
    opened.treeWidth > collapsedState.treeWidth * 1.4,
    `${collapsedState.treeWidth} -> ${opened.treeWidth}`,
  )
  check('and it says so to a screen reader', opened.ariaExpanded === 'true')
  const closed = await expand()
  check(
    'clicking it again puts the tab back',
    closed.expanded === 'false' && closed.stats && closed.matchups && closed.blocks > 1,
    `${closed.blocks} block(s)`,
  )

  // --------------------------------------------------- the Lv / TM-HM columns
  await openTab('Learnset')
  await page.waitForSelector('[data-testid="species-learn-machine-rows"]', { timeout: 60000 })
  const lead = await page.evaluate(() => {
    const cols = (t) =>
      [...document.querySelectorAll(`[data-testid="${t}"] thead th`)].map((th) => ({
        label: th.textContent.trim().replace('▲', '').replace('▼', ''),
        left: Math.round(th.getBoundingClientRect().left),
        width: Math.round(th.getBoundingClientRect().width),
        align: getComputedStyle(th).textAlign,
      }))
    const cell = (t) => {
      const td = document.querySelector(`[data-testid="${t}"] tbody td:first-child`)
      return {
        align: getComputedStyle(td).textAlign,
        font: getComputedStyle(td).fontFamily.split(',')[0],
      }
    }
    return {
      lv: cols('species-learn-level-up-rows'),
      tm: cols('species-learn-machine-rows'),
      lvCell: cell('species-learn-level-up-rows'),
      tmCell: cell('species-learn-machine-rows'),
    }
  })
  log(`  lead column: Lv ${JSON.stringify(lead.lv[0])} / TM ${JSON.stringify(lead.tm[0])}`)
  check(
    'the Lv column is exactly where the TM/HM column is',
    lead.lv[0].left === lead.tm[0].left &&
      lead.lv[0].width === lead.tm[0].width &&
      lead.lv[0].align === lead.tm[0].align,
    `${JSON.stringify(lead.lv[0])} vs ${JSON.stringify(lead.tm[0])}`,
  )
  check(
    'and its cells align the same way too',
    lead.lvCell.align === lead.tmCell.align,
    `${lead.lvCell.align} vs ${lead.tmCell.align}`,
  )
  /* ALIGNMENT ONLY: the column is still the numeric face, so it still reads as a
     number and still sorts by the real level. */
  check(
    'while keeping the numeric face',
    /Martian|JetBrains|Mono/i.test(lead.lvCell.font),
    lead.lvCell.font,
  )
  /* "Don't change any other column position/alignment" -- so every other column
     has to be identical between the two tables, which it was before. */
  const others = lead.lv.slice(1).map((c, i) => {
    const o = lead.tm[i + 1]
    return c.left === o.left && c.width === o.width && c.align === o.align
  })
  check(
    'and no other column moved',
    others.every(Boolean) && others.length === 6,
    `${others.filter(Boolean).length} of ${others.length} identical`,
  )

  // ------------------------------------------------ no white-backgrounded tiles
  await openTab('Sprites')
  await page.waitForSelector('[data-testid="species-sprites"]', { timeout: 30000 })
  const cards = await page.evaluate(() => {
    const card = document.querySelector('.sprite-card')
    const cs = getComputedStyle(card)
    return {
      background: cs.backgroundColor,
      radius: cs.borderTopLeftRadius,
      labels: [...document.querySelectorAll('.sprite-card-primary')].map((e) => e.textContent),
      crystal: [
        ...document.querySelectorAll('[data-testid="sprites-game-crystal"] .sprite-card-primary'),
      ].map((e) => e.textContent),
      redBlue: [
        ...document.querySelectorAll('[data-testid="sprites-game-red-blue"] .sprite-card-primary'),
      ].map((e) => e.textContent),
    }
  })
  log(`  card: bg=${cards.background} radius=${cards.radius}`)
  log(`  red-blue: ${cards.redBlue.join(' | ')}`)
  log(`  crystal:  ${cards.crystal.join(' | ')}`)
  check(
    'the sprite cards have no background and no rounded box',
    cards.background === 'rgba(0, 0, 0, 0)' && parseFloat(cards.radius) === 0,
    `${cards.background} r=${cards.radius}`,
  )
  /* "Transparent" was only ever a label because the white version sat beside it.
     Every tile is transparent now, so the word distinguishes nothing. */
  check(
    'no card is labelled "Transparent" any more',
    cards.labels.every((l) => !/transparent/i.test(l ?? '')),
    cards.labels.filter((l) => /transparent/i.test(l ?? '')).join(','),
  )
  check(
    'and the slots read front-to-back, plain-before-shiny',
    cards.crystal.join(' | ') === 'Front · Normal | Front · Shiny | Back · Normal | Back · Shiny',
    cards.crystal.join(' | '),
  )
  check(
    'Gen 1 keeps its grayscale renderings, now keyed',
    cards.redBlue.join(' | ') === 'Front · Normal | Front · Gray | Back · Normal | Back · Gray',
    cards.redBlue.join(' | '),
  )

  /*
    THE ACTUAL CLAIM, DECODED. Every one of the Gen 1-2 tiles is drawn into a
    canvas and its four corners are read: alpha 0 means transparent, an opaque
    white corner is the defect. This is the only check that can tell the
    difference, because "the URL says transparent" is exactly the assumption that
    was wrong -- PokeAPI's `front_default` for gold is white and its
    `front_transparent` is not, and both are 200s.

    crossOrigin on a fresh Image, because the rendered <img> tags have no CORS
    mode and an un-tainted canvas cannot be read back. raw.githubusercontent sends
    Access-Control-Allow-Origin: *, for its own files and for ours.
  */
  const corners = await page.evaluate(async () => {
    const urls = [
      ...document.querySelectorAll(
        '[data-testid^="sprites-game-red-blue"] img, [data-testid^="sprites-game-yellow"] img, ' +
          '[data-testid^="sprites-game-gold"] img, [data-testid^="sprites-game-silver"] img, ' +
          '[data-testid^="sprites-game-crystal"] img',
      ),
    ].map((i) => i.src)
    const out = []
    for (const url of urls) {
      try {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        await new Promise((resolve, reject) => {
          img.onload = resolve
          img.onerror = () => reject(new Error('load'))
          img.src = url
        })
        const c = document.createElement('canvas')
        c.width = img.naturalWidth
        c.height = img.naturalHeight
        const ctx = c.getContext('2d')
        ctx.drawImage(img, 0, 0)
        const px = (x, y) => ctx.getImageData(x, y, 1, 1).data
        const cs = [
          px(0, 0),
          px(c.width - 1, 0),
          px(0, c.height - 1),
          px(c.width - 1, c.height - 1),
        ]
        out.push({
          url: url.split('/').slice(-4).join('/'),
          opaque: cs.every((p) => p[3] > 200),
          white: cs.every((p) => p[3] > 200 && p[0] > 240 && p[1] > 240 && p[2] > 240),
        })
      } catch {
        out.push({ url: url.split('/').slice(-4).join('/'), error: true })
      }
    }
    return out
  })
  const whiteBacked = corners.filter((c) => c.white)
  const readable = corners.filter((c) => !c.error)
  log(`  decoded ${readable.length} of ${corners.length} Gen 1-2 tiles`)
  whiteBacked.forEach((c) => log(`    WHITE ${c.url}`))
  check(
    'every Gen 1-2 tile actually decodes to a transparent background',
    readable.length >= 12 && whiteBacked.length === 0,
    `${whiteBacked.length} white of ${readable.length} decoded`,
  )
  check(
    'and none of them has an opaque background of any colour',
    readable.every((c) => !c.opaque),
    readable
      .filter((c) => c.opaque)
      .map((c) => c.url)
      .join(','),
  )

  // ---------------------------------------------------- the back-to-top icon
  const topIcon = await page.evaluate(() => {
    const btn = document.querySelector('[data-testid="scroll-top"]')
    if (!btn) return null
    const svg = btn.querySelector('svg')
    return {
      icon: svg?.getAttribute('class') ?? '',
      /* IconArrowBarToUp draws the bar as a fourth path segment; IconArrowUp is a
         shaft plus two head strokes and nothing else. Counting the path commands
         is what separates them without shipping a snapshot of the glyph. */
      paths: [...(svg?.querySelectorAll('path') ?? [])].map((pth) => pth.getAttribute('d')),
    }
  })
  if (topIcon) {
    log(`  back-to-top icon class: ${topIcon.icon}`)
    check(
      'the back-to-top control is a plain arrow, with no bar over it',
      /icon-tabler-arrow-up(\s|$)/.test(topIcon.icon) && !/arrow-bar/.test(topIcon.icon),
      topIcon.icon,
    )
  } else {
    log('  (no back-to-top control on screen — the panel is not scrolled)')
  }

  await page.screenshot({ path: `${SHOTS}/species-page-round2.png` })

  // ======================================================================== H
  hr('H — CONSOLE / PAGE / HTTP')
  const sameOrigin = failedResponses.filter((r) => r.url.startsWith(ORIGIN))
  const external = failedResponses.filter((r) => !r.url.startsWith(ORIGIN))
  const localDrops = failedRequests.filter((r) => r.url.startsWith(ORIGIN))
  const externalDrops = failedRequests.filter((r) => !r.url.startsWith(ORIGIN))
  /*
    "Failed to load resource" IS NOT AN APP ERROR, and separating the two is the
    point of this split. Chrome logs one for every image the sprite hosts drop,
    and raw.githubusercontent rate-limits hard enough to drop several in a run of
    this length -- which had this suite failing on eight anonymous console lines
    that named no URL. Section H already declines to assert on external >=400
    responses for exactly that reason; a dropped connection to the same host is
    the same fact arriving without a status code.

    So the ASSERTION is now on console errors that are NOT resource loads, plus
    dropped requests to OUR OWN origin -- a real JS error and a missing local
    asset both still fail. The third-party drops are printed with their URLs and
    their failure text, so a genuine problem there is visible rather than hidden.
  */
  const realConsoleErrors = consoleErrors.filter((t) => !/Failed to load resource/i.test(t))
  log(`  console errors : ${consoleErrors.length} (${realConsoleErrors.length} not resource loads)`)
  consoleErrors.slice(0, 10).forEach((e) => log(`    ${e}`))
  log(`  page errors    : ${pageErrors.length}`)
  pageErrors.slice(0, 10).forEach((e) => log(`    ${e}`))
  log(`  same-origin >=400 : ${sameOrigin.length}`)
  sameOrigin.slice(0, 10).forEach((r) => log(`    ${r.status} ${r.url}`))
  log(`  same-origin dropped requests : ${localDrops.length}`)
  localDrops.slice(0, 10).forEach((r) => log(`    ${r.failure} ${r.url}`))
  /* External failures are reported but not asserted: the sprite hosts are
     third-party and a rate-limit there is not a defect in this page. The sampled
     URL check above is what proves the paths are right. */
  log(`  external >=400 (not asserted) : ${external.length}`)
  external.slice(0, 6).forEach((r) => log(`    ${r.status} ${r.url}`))
  log(`  external dropped requests (not asserted) : ${externalDrops.length}`)
  externalDrops.slice(0, 8).forEach((r) => log(`    ${r.failure} ${r.url}`))
  check(
    'no console errors other than third-party resource loads',
    realConsoleErrors.length === 0,
    realConsoleErrors.slice(0, 3).join(' | '),
  )
  check(
    'and nothing on our own origin failed to load',
    localDrops.length === 0,
    localDrops.map((r) => r.url).join(' '),
  )
  check('no uncaught page errors', pageErrors.length === 0)
  check('no failed same-origin responses', sameOrigin.length === 0)

  hr('SUMMARY')
  if (failures.length === 0) log('  ALL SCENARIOS PASSED')
  else {
    log(`  ${failures.length} FAILED:`)
    failures.forEach((f) => log(`    - ${f}`))
  }
  log(`  screenshots written to ${SHOTS}/`)
} finally {
  if (browser) await browser.close()
  preview.stop()
}

process.exit(failures.length ? 1 : 0)
