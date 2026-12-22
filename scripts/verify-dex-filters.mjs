/**
 * Verification for Pokepedia's shared Search/Filter and Sort menus, and for the
 * per-page work that landed with them.
 *
 * ONE MENU PAIR FOR THE WHOLE MODULE. Every dex used to carry its own control
 * row above its own list; they are all in the app bar now, which is what most of
 * section 1 is about -- that the triggers exist once, that what they contain
 * changes with the page, and that no dex kept a row of its own.
 *
 * Everything asserted here is either computed from the bundle in this file and
 * compared against the rendered DOM, or read back off what rendered -- never
 * against a number typed in by hand. A filter that quietly stops narrowing is
 * indistinguishable from a list that happens to be short, so every filter check
 * also asserts that it NARROWED, and every sort check re-derives the expected
 * order rather than trusting the arrow.
 *
 * Usage: node scripts/verify-dex-filters.mjs
 */

import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { goToDex } from './lib/nav.mjs'
import { selectGame as selectAppGame } from './lib/controls.mjs'
import { startPreviewServer } from './lib/devServer.mjs'

const PORT = 4180
const APP_URL = `http://localhost:${PORT}/pokeapp/`
const SHOTS = 'scripts/.verify-shots'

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

// =====================================================================
// Expected values, computed from the bundle
// =====================================================================

const bundle = (n) => JSON.parse(readFileSync(`public/data/${n}.json`, 'utf8'))
const speciesById = bundle('species')
const itemsById = bundle('items')
const species = Object.values(speciesById)
const items = Object.values(itemsById)
const abilities = Object.values(bundle('abilities'))
const natures = Object.values(bundle('natures'))
const berries = Object.values(bundle('berries'))
const moves = Object.values(bundle('moves'))
const eggGroups = Object.values(bundle('egg-groups'))
const types = Object.values(bundle('types'))

/** Mirrors data/generations.ts: dex-id ranges, not a per-species lookup. */
// Last national-dex id of each generation, Gen 1-9 (src/data/generations.ts).
const GEN_LAST_IDS = [151, 251, 386, 493, 649, 721, 809, 905, 1025]
const genOfSpecies = (id) => GEN_LAST_IDS.findIndex((last) => id <= last) + 1
const speciesUpTo = (g) => species.filter((sp) => genOfSpecies(sp.id) <= g)
const defaultVariety = (sp) => sp.varieties.find((v) => v.is_default) ?? sp.varieties[0]

/**
 * Mirror of era.ts resolveStatsForGeneration, because the interesting rows are
 * the ones a naive `variety.stats` read gets wrong: 20 species carry a Gen 1
 * `special` entry AND a later entry on a physical stat, so stats resolve per
 * STAT rather than per entry (Beedrill's Gen 1 Attack is 80, not the modern 90),
 * and Gen 1's combined Special REPLACES the split pair rather than joining it.
 */
function resolveStats(variety, generation) {
  const overrides = new Map()
  for (const past of variety.past_stats ?? []) {
    const gen = past.generation_id
    if (gen == null || gen < generation) continue
    for (const entry of past.stats) {
      if (entry.stat == null) continue
      const existing = overrides.get(entry.stat)
      if (existing && existing.generation_id <= gen) continue
      overrides.set(entry.stat, { generation_id: gen, entry })
    }
  }
  const merged = new Map()
  for (const entry of variety.stats) if (entry.stat != null) merged.set(entry.stat, entry)
  for (const [stat, o] of overrides) merged.set(stat, o.entry)
  if (merged.has('special')) {
    merged.delete('special-attack')
    merged.delete('special-defense')
  }
  const out = {}
  let bst = 0
  for (const [stat, entry] of merged) {
    out[stat] = entry.base_stat
    bst += entry.base_stat
  }
  return { stats: out, bst }
}

const berriesIn = (g) =>
  berries.filter((b) => b.item_id != null && itemsById[b.item_id]?.generation_ids.includes(g))
const abilitiesInList = abilities.filter((a) => (a.generation_id ?? 99) <= 4)
const abilitiesIn = (g) => abilitiesInList.filter((a) => (a.generation_id ?? 99) <= g)
const itemsIn = (g) => items.filter((i) => i.generation_ids.includes(g))
const movesIn = (g) => moves.filter((m) => (m.generation_id ?? 99) <= g)
const typeIdOf = (name) => types.find((t) => t.name === name).id

function dominantFlavors(berry) {
  const potency = Math.max(0, ...berry.flavors.map((f) => f.potency))
  if (potency === 0) return []
  return berry.flavors.filter((f) => f.potency === potency && f.flavor).map((f) => f.flavor)
}

hr('EXPECTED VALUES — computed from the bundle')
log(`  species ${species.length} · moves ${moves.length} · items ${items.length}`)
log(
  `  gen-4: ${speciesUpTo(4).length} species, ${itemsIn(4).length} items, ${abilitiesIn(4).length} abilities, ${berriesIn(4).length} berries`,
)

// =====================================================================

const preview = await startPreviewServer({ port: PORT })

let browser
try {
  log('')
  log(`preview ready at ${APP_URL}`)
  browser = await chromium.launch({ channel: 'chrome' })
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } })
  const page = await context.newPage()

  const consoleErrors = []
  const pageErrors = []
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  page.on('pageerror', (e) => pageErrors.push(e.message))

  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  const badResponses = []
  cdp.on('Network.responseReceived', (e) => {
    if (e.response.status >= 400) badResponses.push(`${e.response.status} ${e.response.url}`)
  })

  await page.goto(APP_URL, { waitUntil: 'load' })
  await page.waitForSelector('[data-testid="species-rows"]', { timeout: 60000 })

  // ---------------------------------------------------------------- helpers

  /* The nav opens its dropdown on HOVER and keeps it open while the pointer is
     on the tab, so the pointer is parked away from the bar between steps. */
  const park = async () => {
    await page.mouse.move(1100, 780)
    await page.waitForTimeout(60)
  }

  const goTo = async (id) => {
    await goToDex(page, id)
    await page.waitForSelector(`[data-testid="dex-${id}"], [data-testid="species-rows"]`, {
      timeout: 30000,
    })
    await park()
  }

  const panelOpen = (testId) =>
    page.$eval(`[data-testid="${testId}"]`, (el) => el.dataset.open === 'true')

  const openFilters = async () => {
    if (await panelOpen('app-controls')) return
    await park()
    await page.click('[data-testid="controls-toggle"]')
    // The panel itself, not the cross-dex search: that is in the bar and always
    // visible, so waiting on it would not wait for the panel at all.
    await page.waitForSelector('[data-testid="controls-panel"]', { state: 'visible', timeout: 15000 })
  }
  /* ONE MENU since 2026-10-10: Sort is a part of the Sort/Filter panel. */
  const openSort = async () => {
    await openFilters()
    await page.waitForTimeout(140)
  }
  const closeMenus = async () => {
    for (const [box, trigger] of [['app-controls', 'controls-toggle']]) {
      if ((await page.$(`[data-testid="${box}"]`)) == null) continue
      /* A disabled trigger cannot close its panel -- and it must never have one
         open, which is what the app guarantees and section 4 asserts. */
      if ((await page.$eval(`[data-testid="${trigger}"]`, (e) => e.disabled)) === true) continue
      if (await panelOpen(box)) {
        await page.click(`[data-testid="${trigger}"]`)
        await page.waitForTimeout(100)
      }
    }
  }
  const openMore = async () => {
    await openFilters()
    const open = await page.$eval('[data-testid="dex-filter-more"]', (el) => el.dataset.open)
    if (open !== 'true') {
      await page.click('[data-testid="dex-filter-more-toggle"]')
      await page.waitForTimeout(120)
    }
  }

  /*
    The outside-click target has to be genuinely inert. The obvious choice --
    clicking empty page beside the list -- is not: the Itemdex's rows are full
    width, so a press at any plausible "empty" coordinate opens an item. The boot
    line in the footer is outside every panel, present on every screen, and is
    not a control.
  */
  const clickOutside = async () => {
    await page.click('[data-testid="boot-status"]')
    await page.waitForTimeout(160)
  }

  const countOf = async (dex) => {
    const txt = await page.textContent(`[data-testid="${dex}-count"]`)
    return Number(txt.trim().split(' ')[0])
  }
  /** The Pokedex has no count on the page, by design; its readout is in the menu. */
  const matchCount = async () =>
    Number((await page.textContent('[data-testid="dex-filter-count"]')).trim().split(' ')[0])

  const clickOption = async (key, value) => {
    await page.click(`[data-testid="dex-filter-${key}-${value}"]`)
    await page.waitForTimeout(140)
  }
  const setRange = async (key, part, value) => {
    await page.fill(`[data-testid="dex-filter-${key}-${part}"]`, value)
    await page.waitForTimeout(180)
  }
  const pickSort = async (key) => {
    await openSort()
    await page.click(`[data-testid="dex-sortfield-${key}"]`)
    await page.waitForTimeout(160)
  }
  const clearAll = async () => {
    await openFilters()
    await page.click('[data-testid="dex-filter-clear"]')
    await page.waitForTimeout(180)
  }
  const selectGame = async (vg) => {
    await closeMenus()
    await selectAppGame(page, vg)
    await page.waitForTimeout(200)
  }

  // ==================================================================
  hr('1 — ONE SORT/FILTER MENU, IN THE BAR, ON EVERY POKEPEDIA PAGE')

  const DEXES = [
    'pokedex',
    'movedex',
    'itemdex',
    'berrydex',
    'abilitydex',
    'naturedex',
    'breedingdex',
  ]
  // The Itemdex and Abilitydex are tables since 2026-10-10: their headers sort.
  const WITH_SORT = ['pokedex', 'berrydex']
  // The Naturedex's matrix has nothing to sort or filter (owner, 2026-10-10).
  const MENU_DISABLED = ['naturedex']

  for (const dex of DEXES) {
    await goTo(dex)
    if (MENU_DISABLED.includes(dex)) {
      check(
        `[${dex}] the Sort/Filter trigger is there but disabled`,
        (await page.$eval('[data-testid="controls-toggle"]', (e) => e.disabled)) === true,
      )
      check(`[${dex}] and its menu holds no part`, (await page.$('.app-controls-part')) === null)
      continue
    }
    check(
      `[${dex}] no control row of its own above the list`,
      (await page.$(`[data-testid="${dex}-controls-toggle"]`)) === null &&
        (await page.$(`[data-testid="${dex}-controls-panel"]`)) === null,
    )
    check(
      `[${dex}] the bar's Search/Filter trigger is the one on screen`,
      (await page.$$('[data-testid="controls-toggle"]')).length === 1,
    )
    /* The Pokedex's name filter keeps the id it has had since before these
       menus existed -- `species-search` -- because six suites drive it by that
       name. Every other dex uses `<dex>-search`. */
    const searchId = dex === 'pokedex' ? 'species-search' : `${dex}-search`
    check(
      `[${dex}] its name search is inside that menu`,
      (await page.$(`[data-testid="${searchId}"]`)) != null &&
        (await page.isVisible(`[data-testid="${searchId}"]`)) === false,
    )
    const hasSort = (await page.$('[data-testid="controls-part-sort"]')) != null
    check(
      `[${dex}] the menu has a Sort part exactly when the page declares sort fields`,
      hasSort === WITH_SORT.includes(dex),
      hasSort ? 'present' : 'absent',
    )
    await closeMenus()
  }

  await goTo('pokedex')
  check(
    'the trigger reads "Sort/Filter": view, sort and filters are one menu',
    (await page.textContent('[data-testid="controls-toggle"]')).trim() === 'Sort/Filter',
  )

  // -------------------------------------------------- open / close behaviour
  check('the filter menu starts closed', (await panelOpen('app-controls')) === false)
  await page.click('[data-testid="controls-toggle"]')
  await page.waitForTimeout(140)
  check('its trigger opens it', (await panelOpen('app-controls')) === true)
  await page.click('[data-testid="controls-toggle"]')
  await page.waitForTimeout(140)
  check('the same trigger closes it', (await panelOpen('app-controls')) === false)

  await openFilters()
  await clickOutside()
  check('a press anywhere outside closes it', (await panelOpen('app-controls')) === false)

  await openFilters()
  const parts = await page.$$eval('[data-testid="controls-panel"] .app-controls-part', (els) =>
    els.map((e) => ({
      part: e.dataset.part,
      ruled: getComputedStyle(e).borderTopWidth !== '0px',
    })),
  )
  check(
    'the menu is three parts in order: View mode, Sort, Search/Filter',
    parts.map((p) => p.part).join(',') === 'view,sort,filter',
    parts.map((p) => p.part).join(','),
  )
  check(
    'with a hairline between parts and none above the first',
    parts.map((p) => p.ruled).join(',') === 'false,true,true',
    parts.map((p) => p.ruled).join(','),
  )
  const innerRules = await page.$$eval(
    [
      '.app-controls-field',
      '.dex-filter-section',
      '.dex-filter-more-panel',
      '.app-controls-reset',
    ]
      .map((c) => '[data-testid="controls-panel"] ' + c)
      .join(', '),
    (els) =>
      els.filter((e) => {
        const cs = getComputedStyle(e)
        return [cs.borderTopWidth, cs.borderBottomWidth, cs.borderLeftWidth].some((w) => w !== '0px')
      }).length,
  )
  check('and no other rule inside the menu', innerRules === 0, `${innerRules} ruled blocks`)
  check(
    '"More filters" is a chevron, not words',
    (await page.textContent('[data-testid="dex-filter-more-toggle"]')).trim() === '' &&
      (await page.$('[data-testid="dex-filter-more-toggle"] svg')) != null,
  )
  check(
    '"More filters" is collapsed by default',
    (await page.$eval('[data-testid="dex-filter-more"]', (el) => el.dataset.open)) === 'false' &&
      (await page.isVisible('[data-testid="dex-filter-more-panel"]')) === false,
  )

  // -------------------------------------------------- the menu's own furniture
  const menuOrder = await page.evaluate(() => {
    const panel = document.querySelector('[data-testid="controls-panel"]')
    const y = (sel) => panel.querySelector(sel)?.getBoundingClientRect().top ?? null
    return {
      reset: y('[data-testid="controls-reset-top"]'),
      filters: y('[data-testid="species-search"]'),
      // The cross-dex search is in the bar now, never in this panel.
      searchInPanel: panel.querySelector('[data-testid="global-search"]') != null,
    }
  })
  log(`  menu order (y): ${JSON.stringify(menuOrder)}`)
  check(
    'Reset filters is the first thing in the menu',
    menuOrder.reset != null && menuOrder.filters != null && menuOrder.reset < menuOrder.filters,
    `reset ${Math.round(menuOrder.reset)} · filters ${Math.round(menuOrder.filters)}`,
  )
  check(
    'the cross-dex search is not in the menu (it is in the bar; the generation is in the account menu)',
    !menuOrder.searchInPanel,
  )

  const sizes = await page.evaluate(() => {
    const px = (sel) => {
      const el = document.querySelector(sel)
      return el ? parseFloat(getComputedStyle(el).fontSize) : null
    }
    return {
      menuLabel: px('[data-testid="controls-panel"] .ds-section-label'),
      menuFilter: px('[data-testid="controls-panel"] .ds-filter'),
      table: px('[data-testid="species-rows"]'),
    }
  })
  log(`  type sizes: ${JSON.stringify(sizes)}`)
  check(
    'the menus are set smaller than the data they narrow',
    sizes.menuLabel < sizes.table && sizes.menuFilter < sizes.table,
    JSON.stringify(sizes),
  )
  await page.screenshot({ path: `${SHOTS}/dexf-pokedex-filters.png` })

  // -------------------------------------------------- the bar's own geometry
  await page.click('[data-testid="account-toggle"]')
  const bar = await page.evaluate(() => {
    const barBox = document.querySelector('.app-bar').getBoundingClientRect()
    const theme = document.querySelector('[data-testid="account-toggle"]').getBoundingClientRect()
    const seg = document.querySelector('.ds-theme-segment')
    const probe = document.createElement('span')
    probe.style.cssText = `position:absolute;visibility:hidden;font:${getComputedStyle(seg).font}`
    probe.textContent = 'Light'
    document.body.appendChild(probe)
    const wordWidth = probe.getBoundingClientRect().width
    probe.remove()
    return {
      // Against the bar's CONTENT edge: its items sit in the page container (2026-12-22).
      themeRightInset: Math.round(barBox.right - parseFloat(getComputedStyle(document.querySelector('.app-bar')).paddingRight) - theme.right),
      segWidth: Math.round(seg.getBoundingClientRect().width),
      wordWidth: Math.round(wordWidth),
      padding: getComputedStyle(seg).paddingLeft,
      barHeight: Math.round(barBox.height),
    }
  })
  log(`  bar: ${JSON.stringify(bar)}`)
  check('the account menu (with the theme switch inside) is flush with the bar edge', Math.abs(bar.themeRightInset) <= 2)
  await page.click('[data-testid="account-toggle"]')
  check(
    'and each segment is the width of its word plus a 2px inset either side',
    bar.segWidth - bar.wordWidth <= 8,
    `seg ${bar.segWidth} vs "Light" ${bar.wordWidth}, padding ${bar.padding}`,
  )
  await closeMenus()

  /*
    LOCKED IN PLACE: the theme switcher's right edge must be the same number on a
    page with the Grid/List switch and Sort beside it and on one with neither.
    That is the whole reason it is the LAST child of the cluster.
  */
  const themeRight = async () =>
    page.$eval('[data-testid="account-toggle"]', (e) => Math.round(e.getBoundingClientRect().right))
  const onPokedex = await themeRight()
  await goTo('naturedex')
  const onNaturedex = await themeRight()
  await goTo('breedingdex')
  const onBreedingdex = await themeRight()
  check(
    'the account menu does not move between pages',
    onPokedex === onNaturedex && onNaturedex === onBreedingdex,
    `${onPokedex} / ${onNaturedex} / ${onBreedingdex}`,
  )

  // ==================================================================
  hr('2 — THE GRID/LIST SWITCH: in the menu, on the Pokedex browse page only')
  for (const dex of ['movedex', 'itemdex', 'naturedex']) {
    await goTo(dex)
    check(
      `[${dex}] no view switch, because there is no grid to switch`,
      (await page.$('[data-testid="toggle-species-view"]')) === null,
    )
  }
  await goTo('pokedex')
  await selectGame('heartgold-soulsilver')
  await goTo('pokedex')
  await openFilters()
  check(
    '[pokedex] the view switch is in the menu, in its View mode part',
    await page.isVisible('[data-testid="controls-part-view"] [data-testid="toggle-species-view"]'),
  )
  await closeMenus()

  await page.click('[data-testid="species-open-1"]')
  await page.waitForSelector('[data-testid="species-page"]', { timeout: 20000 })
  check(
    'with a species open there is no list to switch, so the switch is gone',
    (await page.$('[data-testid="toggle-species-view"]')) === null,
  )
  await page.click('[data-testid="species-page-back"]')
  await page.waitForSelector('[data-testid="species-rows"]', { timeout: 20000 })
  await park()

  // ==================================================================
  hr('3 — POKEDEX GRID: the new card row, and the Sort menu')
  const bulbaCard = await page.textContent('[data-testid="species-card-stats-1"]')
  const bulbaStats = resolveStats(defaultVariety(speciesById[1]), 4)
  log(`  Bulbasaur card row: "${bulbaCard.trim()}"`)
  check(
    'each card carries a BST / Speed row under its abilities',
    bulbaCard
      .replace(/\s*·\s*/, ' · ')
      .replace(/\s+/g, ' ')
      .trim() === `BST ${bulbaStats.bst} · Spe ${bulbaStats.stats.speed}`,
    bulbaCard.trim(),
  )
  const cardBox = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="species-row-1"]').getBoundingClientRect()
    const stats = document
      .querySelector('[data-testid="species-card-stats-1"]')
      .getBoundingClientRect()
    const ability = document
      .querySelector('[data-testid="species-card-ability-1"]')
      .getBoundingClientRect()
    const grid = getComputedStyle(document.querySelector('.pokedex-grid'))
    return {
      width: Math.round(card.width),
      height: Math.round(card.height),
      statsBelowAbility: stats.top >= ability.bottom - 1,
      clipped: stats.bottom > card.bottom,
      columns: grid.gridTemplateColumns,
      rowGap: grid.rowGap,
      columnGap: grid.columnGap,
      /* The white between one line's baseline and the next line's cap height,
         for the card's four text lines -- evenly spaced since 2026-10-10. */
      lineGaps: (() => {
        const el = document.querySelector('[data-testid="species-row-1"]')
        const cv = document.createElement('canvas').getContext('2d')
        const at = (sel) => {
          const t = el.querySelector(sel)
          const cs = getComputedStyle(t)
          cv.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
          const probe = document.createElement('span')
          probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'
          t.appendChild(probe)
          const base = probe.getBoundingClientRect().bottom
          probe.remove()
          return { base, cap: base - cv.measureText('H').actualBoundingBoxAscent }
        }
        const l = ['.species-name', '.species-card-types [data-ds="type-label"]', '.species-card-ability', '.species-card-stats'].map(at)
        return [1, 2, 3].map((i) => +(l[i].cap - l[i - 1].base).toFixed(2))
      })(),
    }
  })
  log(`  card geometry: ${JSON.stringify(cardBox)}`)
  check(
    'it is UNDER the ability line and inside the card (214px since the looser leading of 2026-09-27)',
    cardBox.statsBelowAbility && cardBox.clipped === false && cardBox.height === 214,
    JSON.stringify(cardBox),
  )
  check(
    'the four card lines are evenly spaced (within 1px: line boxes round per pixel ratio)',
    Math.max(...cardBox.lineGaps) - Math.min(...cardBox.lineGaps) <= 1,
    cardBox.lineGaps.join(' / '),
  )
  check(
    'and the grid it sits in -- three 212px columns, 9px gaps both ways (row gap evened 2026-10-10)',
    cardBox.width === 212 &&
      cardBox.columns === '212px 212px 212px' &&
      cardBox.columnGap === '9px' &&
      cardBox.rowGap === '9px',
    `${cardBox.columns} / ${cardBox.columnGap} / ${cardBox.rowGap}`,
  )

  await openSort()
  const gridFields = await page.$$eval('[data-testid="dex-sort-fields"] button', (els) =>
    els.map((e) => e.textContent.trim()),
  )
  log(`  grid sort fields: ${gridFields.join(' · ')}`)
  check(
    'the Sort menu offers what a card actually prints, Speed included',
    JSON.stringify(gridFields) === JSON.stringify(['Dex #', 'Name', 'Base stat total', 'Speed']),
    gridFields.join(','),
  )
  await page.click('[data-testid="dex-sortfield-speed"]')
  await page.waitForTimeout(220)
  await closeMenus()
  const speedOrder = await page.$$eval('[data-testid="species-rows"] [data-species-id]', (els) =>
    els.map((e) => Number(e.getAttribute('data-species-id'))),
  )
  const speedValues = speedOrder.map(
    (id) => resolveStats(defaultVariety(speciesById[id]), 4).stats.speed,
  )
  check(
    'and sorting by Speed really orders the cards by Speed',
    speedValues.every((v, i) => i === 0 || v >= speedValues[i - 1]),
    speedValues.slice(0, 8).join(','),
  )
  await pickSort('dex')
  await closeMenus()
  await page.screenshot({ path: `${SHOTS}/dexf-pokedex-grid.png` })

  // ==================================================================
  hr('4 — POKEDEX LIST VIEW: one fact per column, and a bar for the rest')
  await openFilters()
  await page.click('[data-testid="toggle-species-view"]')
  await page.waitForTimeout(400)
  await closeMenus()

  /*
    THE JOINED CELLS ARE SPLIT TO THE GAMES' OWN SLOTS. Types, abilities, egg
    groups and the EV yield were each one cell holding a middot-separated run,
    which cannot be sorted or scanned; there are two type columns, two ability
    columns plus the hidden slot, two egg-group columns and one EV column per
    stat now. That makes the identity block thirteen columns, with the entry
    numbers gone from it entirely (see speciesColumns.tsx), and it still has to
    land inside the window -- which is measured below
    against the SCROLLER, not against the table's own wrapper.
  */
  const IDENTITY = [
    'Name',
    'Type 1',
    'Type 2',
    'Ability 1',
    'Ability 2',
    'Hidden ability',
    'BST',
    'HP',
    'Attack',
    'Defense',
    'Sp. Atk',
    'Sp. Def',
    'Speed',
  ]

  const table = await page.evaluate((identityCount) => {
    const ths = [...document.querySelectorAll('[data-testid="species-rows"] thead th')]
    const labelled = ths.filter((t) => t.textContent.trim())
    const last = labelled[identityCount - 1].getBoundingClientRect()
    const scroller = document.querySelector('[data-testid="pokedex-grid-scroll-area"]')
    return {
      columns: labelled.length,
      labels: labelled.map((t) => t.textContent.replace(/[▲▼]/g, '').trim()),
      identityRight: Math.round(last.right),
      scrollerLeft: Math.round(scroller.getBoundingClientRect().left),
      scrollerWidth: scroller.clientWidth,
      scrolls: scroller.scrollWidth > scroller.clientWidth,
      overflowX: getComputedStyle(scroller).overflowX,
      fontSize: parseFloat(
        getComputedStyle(document.querySelector('[data-testid="species-rows"]')).fontSize,
      ),
      nameWeight: getComputedStyle(document.querySelector('[data-testid="species-open-1"]'))
        .fontWeight,
    }
  }, IDENTITY.length)
  log(`  table: ${table.columns} columns, the identity block ends at ${table.identityRight}px`)
  log(`  labels: ${table.labels.join(' | ')}`)
  check('forty-two columns', table.columns === 42, String(table.columns))
  check(
    'the joined cells are split to the slots the games have',
    JSON.stringify(table.labels.slice(0, IDENTITY.length)) === JSON.stringify(IDENTITY),
    table.labels.slice(0, IDENTITY.length).join(','),
  )
  check(
    'one EV yield column per stat, named for it',
    JSON.stringify(table.labels.slice(15, 21)) ===
      JSON.stringify(['HP EVY', 'Atk EVY', 'Def EVY', 'SpA EVY', 'SpD EVY', 'Spe EVY']),
    table.labels.slice(15, 21).join(','),
  )
  check(
    'the identity block still fits the window',
    table.identityRight - table.scrollerLeft <= table.scrollerWidth,
    `${table.identityRight - table.scrollerLeft} <= ${table.scrollerWidth}`,
  )
  check(
    'and the rest are reachable by scrolling sideways, not clipped away',
    table.scrolls && table.overflowX === 'auto',
    `scrolls=${table.scrolls} overflowX=${table.overflowX}`,
  )
  check(
    'the type is smaller than the body size it was, and the weight is regular',
    table.fontSize <= 11 && table.nameWeight === '400',
    `${table.fontSize}px / ${table.nameWeight}`,
  )

  /*
    THE SIDEWAYS BAR IS A CONTROL, NOT A HINT, and the previous pass shipped
    without it: .scroll-area sets overflow-x: hidden for every other scroller in
    the app, so the columns past the twelfth were not merely off-screen, they
    could not be reached at all. Drawn rather than native, like its vertical
    twin -- so it is checked the same way: it exists, it is sized in proportion
    to how much is off-screen, and dragging it really moves the table.
  */
  /*
    THE SCROLL AND THE READING HAPPEN IN ONE EVALUATE, with the wait inside the
    page. The wake lasts a second; a `waitForTimeout` plus two round trips is
    most of that on a loaded machine, so reading the opacity from the driver
    made this a race that reported a faded thumb as a broken one. It also has to
    be a real scroll of THIS element -- a wheel event lands wherever the mouse
    happens to be, and the wake is bound to the scroller's own scroll event.
  */
  const hbar = await page.evaluate(async () => {
    const track = document.querySelector('[data-testid="scroll-track-x"]')
    const thumb = document.querySelector('[data-testid="scroll-thumb-x"]')
    if (!track || !thumb) return null
    const el = document.querySelector('[data-testid="pokedex-grid-scroll-area"]')
    el.scrollTop += 40
    // Past the 260ms opacity transition, well inside the 1000ms idle timeout.
    await new Promise((r) => setTimeout(r, 350))
    return {
      hidden: track.hidden,
      trackWidth: Math.round(track.getBoundingClientRect().width),
      thumbWidth: Math.round(thumb.getBoundingClientRect().width),
      ratio: el.clientWidth / el.scrollWidth,
      opacity: Number(getComputedStyle(thumb).opacity),
      awake: track.classList.contains('is-awake'),
      native: el.offsetWidth - el.clientWidth,
    }
  })
  check('the list view draws a horizontal bar of its own', hbar !== null && !hbar.hidden)
  check(
    'sized to how much of the table is off-screen',
    Math.abs(hbar.thumbWidth / hbar.trackWidth - hbar.ratio) < 0.05,
    `thumb ${hbar.thumbWidth}/${hbar.trackWidth} vs visible share ${hbar.ratio.toFixed(2)}`,
  )
  check(
    'and awake after a scroll, like the vertical one',
    hbar.awake && hbar.opacity === 1,
    `awake ${hbar.awake}, opacity ${hbar.opacity}`,
  )
  /* Unlike the vertical thumb it does not fade to nothing: there is no sideways
     equivalent of the scroll-down chevron, so this bar is the only thing saying
     the table continues past the right edge. See .scroll-thumb-x in App.css. */
  await page.waitForTimeout(1400)
  const resting = await page.$eval('[data-testid="scroll-thumb-x"]', (el) =>
    Number(getComputedStyle(el).opacity),
  )
  check(
    'and it stays visible at rest, where the vertical one fades away',
    resting > 0.2 && resting < 1,
    String(resting),
  )
  check(
    'it costs no gutter -- nothing native is drawn underneath it',
    hbar.native === 0,
    `${hbar.native}px`,
  )

  const dragged = await page.evaluate(async () => {
    const el = document.querySelector('[data-testid="pokedex-grid-scroll-area"]')
    const thumb = document.querySelector('[data-testid="scroll-thumb-x"]')
    const r = thumb.getBoundingClientRect()
    const opts = { bubbles: true, pointerId: 1, clientY: r.top + 2 }
    thumb.setPointerCapture = () => {}
    thumb.dispatchEvent(new PointerEvent('pointerdown', { ...opts, clientX: r.left + 5 }))
    thumb.dispatchEvent(new PointerEvent('pointermove', { ...opts, clientX: r.left + 205 }))
    thumb.dispatchEvent(new PointerEvent('pointerup', { ...opts, clientX: r.left + 205 }))
    await new Promise((res) => requestAnimationFrame(res))
    return el.scrollLeft
  })
  check('dragging it scrolls the table sideways', dragged > 100, `scrollLeft ${dragged}`)

  /* The far end is reachable, which is the whole point of the bar. */
  const farEnd = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="pokedex-grid-scroll-area"]')
    el.scrollLeft = el.scrollWidth
    const ths = [...document.querySelectorAll('[data-testid="species-rows"] thead th')]
    const last = ths.filter((t) => t.textContent.trim()).slice(-1)[0]
    const r = last.getBoundingClientRect()
    return { label: last.textContent.replace(/[▲▼]/g, '').trim(), onScreen: r.right <= innerWidth }
  })
  check(
    'and scrolling to the end really brings the last column on screen',
    farEnd.label === 'Further evo' && farEnd.onScreen,
    `${farEnd.label}, on screen ${farEnd.onScreen}`,
  )
  await page.evaluate(() => {
    document.querySelector('[data-testid="pokedex-grid-scroll-area"]').scrollLeft = 0
  })

  const charmander = await page.$eval('[data-testid="species-row-4"] td:nth-child(3)', (td) =>
    td.textContent.trim(),
  )

  /* Every new column is checked against the bundle on one row rather than by
     eye: a column that renders a dash everywhere looks fine in a screenshot. */
  const bulbaRow = await page.evaluate(() => {
    const cells = [...document.querySelectorAll('[data-testid="species-row-1"] td')]
    return cells.map((c) => c.textContent.trim())
  })
  const bulba = speciesById[1]
  log(`  Bulbasaur row: ${bulbaRow.slice(0, 21).join(' | ')}`)
  /* Lower-cased: the type labels are capitalised by CSS, the same as everywhere
     else in the app, so the DOM text is the bundle's own slug. */
  check(
    'the two types are two columns',
    bulbaRow[1].toLowerCase() === 'grass' && bulbaRow[2].toLowerCase() === 'poison',
    `${bulbaRow[1]} / ${bulbaRow[2]}`,
  )
  check(
    'a species with one type prints a dash in the second, never an empty cell',
    charmander === '—',
    charmander,
  )
  check('the first ability slot', bulbaRow[3] === 'Overgrow', bulbaRow[3])
  check(
    'and the hidden slot is a dash in Gen 1-4, where hidden abilities do not exist',
    bulbaRow[5] === '—',
    bulbaRow[5],
  )
  check(
    'egg groups come from the bundle, one per column',
    bulbaRow[13] === 'Monster' && bulbaRow[14] === 'Grass',
    `${bulbaRow[13]} / ${bulbaRow[14]}`,
  )
  check(
    'the EV yield is one number per stat, zero where it yields none',
    bulbaRow.slice(15, 21).join(',') === '0,0,0,1,0,0',
    bulbaRow.slice(15, 21).join(','),
  )
  check('catch rate', bulbaRow[23] === String(bulba.capture_rate), bulbaRow[23])
  check(
    'base experience',
    bulbaRow[25] === String(defaultVariety(bulba).base_experience),
    bulbaRow[25],
  )
  check('gender ratio', bulbaRow[26] === '87.5% ♂ / 12.5% ♀', bulbaRow[26])
  check('egg cycles', bulbaRow[28] === String(bulba.hatch_counter), bulbaRow[28])
  check('genus', bulbaRow[32] === bulba.genus, bulbaRow[32])
  check('evolution stage', bulbaRow[38] === '1', bulbaRow[38])
  check(
    'evolves to, with the trigger condition spelled out',
    bulbaRow[40]?.startsWith('Ivysaur (Level 16'),
    bulbaRow[40],
  )
  check('and "further evolutions" is answered', bulbaRow[41] === 'Yes', bulbaRow[41])
  await page.screenshot({ path: `${SHOTS}/dexf-pokedex-list.png` })

  await openFilters()
  check(
    'the Sort part points to the column headers here -- they are the control',
    (await page.$('[data-testid="controls-sort-disabled"]')) != null &&
      (await page.$('[data-testid="dex-sort-fields"]')) === null,
  )
  await closeMenus()
  await page.click('[data-testid="species-sort-stat-speed"]')
  await page.waitForTimeout(250)
  const listSpeed = await page.$$eval(
    '[data-testid="species-rows"] tbody tr[data-entry-id]',
    (els) => els.map((e) => Number(e.getAttribute('data-entry-id'))),
  )
  const listSpeedValues = listSpeed.map(
    (id) => resolveStats(defaultVariety(speciesById[id]), 4).stats.speed,
  )
  check(
    'and a header click really sorts the table',
    listSpeedValues.every((v, i) => i === 0 || v >= listSpeedValues[i - 1]),
    listSpeedValues.slice(0, 8).join(','),
  )
  // Back to the grid for the sections that follow.
  await openFilters()
  await page.click('[data-testid="toggle-species-view"]')
  await page.waitForTimeout(300)
  await closeMenus()

  // ==================================================================
  hr('5 — POKEDEX FILTERS, from the bar')
  await openFilters()
  const allSpecies = await matchCount()
  check(
    'the menu reports every gen-4 species',
    allSpecies === speciesUpTo(4).length,
    `(${allSpecies} vs ${speciesUpTo(4).length})`,
  )

  /* The type filter is a ghost label now, in the type's own colour. */
  await page.click('[data-testid="type-filter-fire"]')
  await page.waitForTimeout(180)
  const fireCount = await matchCount()
  const fireId = typeIdOf('fire')
  const expectedFire = speciesUpTo(4).filter((sp) =>
    defaultVariety(sp).types.some((t) => t.type_id === fireId),
  ).length
  check(
    'the type filter narrows the list',
    fireCount === expectedFire,
    `(${fireCount} vs ${expectedFire})`,
  )
  const fireStyle = await page.$eval('[data-testid="type-filter-fire"]', (e) => ({
    color: getComputedStyle(e).color,
    background: getComputedStyle(e).backgroundColor,
    border: getComputedStyle(e).borderTopWidth,
    declared: e.getAttribute('data-color'),
  }))
  check(
    'and a selected type is a LABEL in its own colour, with no fill and no border',
    fireStyle.color === 'rgb(240, 128, 48)' &&
      fireStyle.background === 'rgba(0, 0, 0, 0)' &&
      fireStyle.border === '0px',
    JSON.stringify(fireStyle),
  )
  await page.click('[data-testid="type-filter-any"]')
  await page.waitForTimeout(180)

  await openMore()
  const monster = eggGroups.find((g) => g.name === 'monster')
  await clickOption('eggGroup', monster.id)
  const monsterCount = await matchCount()
  const expectedMonster = speciesUpTo(4).filter((sp) =>
    (sp.egg_group_ids ?? []).includes(monster.id),
  ).length
  check('egg group', monsterCount === expectedMonster, `(${monsterCount} vs ${expectedMonster})`)
  await page.click('[data-testid="dex-filter-reset-breeding"]')
  await page.waitForTimeout(180)

  await setRange('stat-hp', 'min', '150')
  const bigHp = await matchCount()
  const expectedBigHp = speciesUpTo(4).filter(
    (sp) => (resolveStats(defaultVariety(sp), 4).stats.hp ?? 0) >= 150,
  ).length
  check(
    'a base-stat range reads the era-resolved stat',
    bigHp === expectedBigHp,
    `(${bigHp} vs ${expectedBigHp})`,
  )
  const resetStates = await page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('[data-testid^="dex-filter-reset-"]')].map((el) => [
        el.getAttribute('data-testid').replace('dex-filter-reset-', ''),
        el.disabled,
      ]),
    ),
  )
  check(
    'only the touched section has an enabled reset icon',
    resetStates.stats === false && resetStates.breeding === true && resetStates.name === true,
    JSON.stringify(resetStates),
  )
  check(
    'and the Reset filters action at the head of the menu is live',
    (await page.$eval('[data-testid="controls-reset-top"]', (e) => e.disabled)) === false,
  )
  await page.click('[data-testid="controls-reset-top"]')
  await page.waitForTimeout(200)
  check(
    'which clears everything, exactly as the one at the foot does',
    (await matchCount()) === allSpecies,
  )

  /* BST range and the Rarity checkbox drop-down (owner, 2026-12-18). */
  await openMore()
  await setRange('bst', 'min', '500')
  await setRange('bst', 'max', '600')
  const bstOf = (sp) =>
    Object.values(resolveStats(defaultVariety(sp), 4).stats).reduce((a, b) => a + (b ?? 0), 0)
  const bstCount = await matchCount()
  const expectedBst = speciesUpTo(4).filter((sp) => bstOf(sp) >= 500 && bstOf(sp) <= 600).length
  check('the BST range narrows to totals inside it', bstCount === expectedBst, `(${bstCount} vs ${expectedBst})`)
  await page.click('[data-testid="dex-filter-reset-stats"]')
  await page.waitForTimeout(180)
  await page.click('[data-testid="dex-filter-rarity-trigger"]')
  await page.waitForTimeout(120)
  const rarityOptions = await page.$$eval('[data-testid="dex-filter-rarity"] [role="checkbox"]', (els) =>
    els.map((e) => e.textContent.trim()),
  )
  check(
    'Rarity is a drop-down of checkboxes: Common, Legendary, Mythical, Baby',
    rarityOptions.join() === 'Common,Legendary,Mythical,Baby',
    rarityOptions.join(),
  )
  await page.click('[data-testid="dex-filter-rarity-common"]')
  await page.waitForTimeout(180)
  const isSpecial = (sp) => sp.is_legendary || sp.is_mythical || sp.is_baby
  const commonCount = await matchCount()
  const expectedCommon = speciesUpTo(4).filter((sp) => !isSpecial(sp)).length
  check(
    'ticking Common alone excludes every legendary, mythical and baby',
    commonCount === expectedCommon,
    `(${commonCount} vs ${expectedCommon})`,
  )
  await page.click('[data-testid="dex-filter-rarity-legendary"]')
  await page.waitForTimeout(180)
  const plusLegendary = await matchCount()
  const expectedPlus = speciesUpTo(4).filter((sp) => !isSpecial(sp) || sp.is_legendary).length
  check('and ticks are OR-ed', plusLegendary === expectedPlus, `(${plusLegendary} vs ${expectedPlus})`)
  await page.click('[data-testid="controls-reset-top"]')
  await page.waitForTimeout(200)

  /* A tall menu scrolls, and once it scrolls it offers the way back. */
  await openMore()
  const toTop = await page.evaluate(async () => {
    const panel = document.querySelector('[data-testid="controls-panel"]')
    panel.scrollTop = panel.scrollHeight
    return { scrolled: panel.scrollTop > 80, scrollable: panel.scrollHeight > panel.clientHeight }
  })
  await page.waitForTimeout(200)
  check('the menu scrolls itself rather than running off the page', toTop.scrollable)
  check(
    'and a back-to-top control appears once it has been scrolled',
    (await page.$('[data-testid="controls-panel-to-top"]')) != null,
  )
  await page.click('[data-testid="controls-panel-to-top"]')
  await page.waitForTimeout(400)
  check(
    'which returns the menu to the top',
    (await page.$eval('[data-testid="controls-panel"]', (e) => e.scrollTop)) < 20,
  )
  await closeMenus()

  // ==================================================================
  hr('6 — THE OTHER DEXES: their filters, from the same menu')

  await goTo('abilitydex')
  const abilityAll = await countOf('abilitydex')
  check('Abilitydex lists every in-scope gen-4 ability', abilityAll === abilitiesIn(4).length)
  await openFilters()
  await page.selectOption('[data-testid="dex-filter-generation"]', '3')
  await page.waitForTimeout(180)
  const gen3 = await countOf('abilitydex')
  check(
    'its generation filter matches the bundle',
    gen3 === abilities.filter((a) => a.generation_id === 3).length,
    `(${gen3})`,
  )
  await clearAll()
  await closeMenus()
  /* A table since 2026-10-10: the headers sort it, not the bar's menu. It opens
     by name, ascending, with no # column (owner, 2026-12-25). */
  const abilityNames = await page.$$eval(
    '[data-testid="abilitydex-rows"] tbody tr td:nth-child(1)',
    (els) => els.map((e) => e.textContent.trim()),
  )
  check(
    'it opens sorted by name, ascending',
    JSON.stringify(abilityNames) ===
      JSON.stringify([...abilityNames].sort((a, b) => a.localeCompare(b))),
    abilityNames.slice(0, 3).join(' | '),
  )
  check('and has no # column', (await page.$('[data-testid="abilitydex-sort-id"]')) == null)

  await goTo('itemdex')
  const itemAll = await countOf('itemdex')
  await openFilters()
  await clickOption('pocket', 'pokeballs')
  const balls = await countOf('itemdex')
  check(
    'Itemdex: the Pocket filter matches the bundle',
    balls === itemsIn(4).filter((i) => i.pocket === 'pokeballs').length,
    `(${balls})`,
  )
  await openMore()
  const categories = await page.$$eval(
    '[data-testid="dex-filter-category"] button',
    (els) => els.length,
  )
  check(
    'and its Category options are scoped to the chosen pocket',
    categories ===
      new Set(
        itemsIn(4)
          .filter((i) => i.pocket === 'pokeballs')
          .map((i) => i.category),
      ).size,
    String(categories),
  )
  await clearAll()
  await closeMenus()
  check('clear-all restores the full item list', (await countOf('itemdex')) === itemAll)

  await goTo('berrydex')
  const berryAll = await countOf('berrydex')
  await openMore()
  await clickOption('firmness', 'very-hard')
  const veryHard = await countOf('berrydex')
  check(
    'Berrydex: firmness matches the bundle',
    veryHard === berriesIn(4).filter((b) => b.firmness === 'very-hard').length,
    `(${veryHard})`,
  )
  await page.click('[data-testid="dex-filter-reset-taste"]')
  await page.waitForTimeout(180)
  await clickOption('flavor', 'spicy')
  const spicy = await countOf('berrydex')
  check(
    'and dominant flavour is the highest-potency entry',
    spicy === berriesIn(4).filter((b) => dominantFlavors(b).includes('spicy')).length,
    `(${spicy})`,
  )
  await clearAll()
  await closeMenus()
  check('cleared', (await countOf('berrydex')) === berryAll)

  // The Naturedex has no filters since 2026-10-10 -- section 1 asserts the
  // disabled trigger, and the matrix shows all 25 natures.
  await goTo('naturedex')
  check('Naturedex: all natures, unfiltered', (await countOf('naturedex')) === natures.length)

  await goTo('movedex')
  const moveAll = await countOf('movedex')
  check('Movedex lists every gen-4 move', moveAll === movesIn(4).length, `(${moveAll})`)
  await openFilters()
  await page.click('[data-testid="movedex-type-water"]')
  await page.waitForTimeout(180)
  const waterMoves = await countOf('movedex')
  check(
    'and its type filter still works, from the bar',
    waterMoves === movesIn(4).filter((m) => m.type_id === typeIdOf('water')).length,
    `(${waterMoves})`,
  )
  await clearAll()
  await closeMenus()

  // ==================================================================
  hr('7 — MOVEDEX: the two new columns, and the whole move on its page')
  const moveCols = await page.$$eval('[data-testid="movedex-rows"] thead th', (els) =>
    els.map((e) => e.textContent.replace(/[▲▼]/g, '').trim()).filter(Boolean),
  )
  log(`  move columns: ${moveCols.join(' | ')}`)
  check(
    'the table gained a Range column and a Gen column',
    moveCols.includes('Range') && moveCols.includes('Gen'),
    moveCols.join(','),
  )
  const swordsDance = moves.find((m) => m.name === 'swords-dance')
  await page.click(`[data-testid="movedex-open-${swordsDance.id}"]`)
  await page.waitForSelector('[data-testid="movedex-detail"]', { timeout: 15000 })
  const movePage = await page.evaluate(() => {
    const rows = (testId) =>
      [...document.querySelectorAll(`[data-testid="${testId}"] li`)].map((li) => [
        li.querySelector('.fact-label')?.textContent?.trim(),
        li.querySelector('.fact-value')?.textContent?.trim(),
      ])
    return {
      facts: Object.fromEntries(rows('movedex-facts')),
      meta: Object.fromEntries(rows('movedex-meta')),
      contest: Object.fromEntries(rows('movedex-contest')),
      // Its own grey line under the description since 2026-10-11, not a fact row.
      intro: document.querySelector('[data-testid="movedex-intro"]')?.textContent?.trim(),
    }
  })
  log(`  Swords Dance: ${JSON.stringify(movePage)}`)
  check("the page states the move's range", movePage.facts.Range === 'Self', movePage.facts.Range)
  check(
    'its priority and the generation it was introduced in',
    movePage.facts.Priority === String(swordsDance.priority) &&
      movePage.intro === `Introduced in Generation ${swordsDance.generation_id}`,
    `${movePage.facts.Priority} / ${movePage.intro}`,
  )
  check(
    'the stat changes it applies',
    movePage.facts['Stat changes'] === '+2 Attack',
    movePage.facts['Stat changes'],
  )
  check(
    'the meta block, with the rows that say nothing dropped',
    movePage.meta.Category === 'Net Good Stats' && !('Drain' in movePage.meta),
    JSON.stringify(movePage.meta),
  )
  check(
    'and its contest data',
    movePage.contest['Contest type'] === 'Beauty',
    JSON.stringify(movePage.contest),
  )
  await page.screenshot({ path: `${SHOTS}/dexf-movedex-detail.png` })

  const furySwipes = moves.find((m) => m.name === 'fury-swipes')
  await page.click('[data-testid="entity-back"]')
  await page.waitForSelector('[data-testid="movedex-rows"]', { timeout: 15000 })
  await page.click(`[data-testid="movedex-open-${furySwipes.id}"]`)
  await page.waitForSelector('[data-testid="movedex-detail"]', { timeout: 15000 })
  const hits = await page.$$eval('[data-testid="movedex-meta"] li', (els) =>
    Object.fromEntries(
      els.map((li) => [
        li.querySelector('.fact-label')?.textContent?.trim(),
        li.querySelector('.fact-value')?.textContent?.trim(),
      ]),
    ),
  )
  check(
    'a multi-hit move finally says how many times it hits',
    hits.Hits === `${furySwipes.meta.min_hits}–${furySwipes.meta.max_hits}`,
    hits.Hits,
  )
  await page.click('[data-testid="entity-back"]')
  await page.waitForSelector('[data-testid="movedex-rows"]', { timeout: 15000 })

  // ==================================================================
  hr('8 — BERRYDEX DETAIL, and the BREEDING dex card row')
  await goTo('berrydex')
  const oran = berries.find((b) => b.name === 'oran')
  await page.click(`[data-testid="berrydex-open-${oran.id}"]`)
  await page.waitForSelector('[data-testid="berrydex-detail"]', { timeout: 15000 })
  const berryPage = await page.evaluate(() => ({
    name: document.querySelector('[data-testid="berrydex-name"]')?.textContent?.trim(),
    dryness: document.querySelector('[data-testid="berrydex-detail-dryness"]')?.textContent?.trim(),
    harvest: document.querySelector('[data-testid="berrydex-detail-harvest"]')?.textContent?.trim(),
    flavours: document
      .querySelector('[data-testid="berrydex-detail-flavours"]')
      ?.textContent?.trim(),
    effect: document.querySelector('[data-testid="berrydex-effect"]')?.textContent?.trim(),
    hero: document.querySelectorAll('[data-testid="berrydex-detail"] .item-hero').length,
    rows: document.querySelectorAll('[data-testid="berrydex-facts"] li').length,
  }))
  log(`  Oran page: ${JSON.stringify(berryPage)}`)
  check(
    'the berry page exists and names its berry',
    berryPage.name === 'Oran Berry',
    berryPage.name,
  )
  check(
    "it is the item page's structure -- a hero and boxless fact rows",
    berryPage.hero === 1 && berryPage.rows >= 8,
    `hero=${berryPage.hero} rows=${berryPage.rows}`,
  )
  check(
    'and it carries the fields the card had no room for',
    berryPage.dryness === String(oran.soil_dryness) &&
      berryPage.harvest === String(oran.max_harvest) &&
      ['Spicy', 'Dry', 'Sweet', 'Bitter', 'Sour'].every((f) => berryPage.flavours.includes(f)),
    `${berryPage.dryness} / ${berryPage.harvest} / ${berryPage.flavours}`,
  )
  await page.screenshot({ path: `${SHOTS}/dexf-berrydex-detail.png` })
  await page.click('[data-testid="entity-back"]')
  await page.waitForSelector('[data-testid="berrydex-rows"]', { timeout: 15000 })

  await goTo('breedingdex')
  await page.click('[data-testid="breedingdex-row-1"]')
  await page.waitForSelector('[data-testid="breedingdex-detail"]', { timeout: 15000 })
  const memberCard = await page.evaluate(() => {
    const gender = document.querySelector('[data-testid^="species-card-gender-"]')
    if (!gender) return null
    const id = Number(gender.getAttribute('data-testid').replace('species-card-gender-', ''))
    const groups = document.querySelector(`[data-testid="species-card-egg-groups-${id}"]`)
    const card = gender.closest('.species-card').getBoundingClientRect()
    return {
      id,
      text: gender.textContent.trim(),
      belowGroups: gender.getBoundingClientRect().top >= groups.getBoundingClientRect().bottom - 1,
      clipped: gender.getBoundingClientRect().bottom > card.bottom,
      height: Math.round(card.height),
      width: Math.round(card.width),
    }
  })
  log(`  breeding card: ${JSON.stringify(memberCard)}`)
  check('every card carries a gender-ratio row', memberCard != null)
  check(
    'below the egg-group row, inside the card (214px since 2026-09-27)',
    memberCard?.belowGroups && memberCard?.clipped === false && memberCard?.height === 214,
    JSON.stringify(memberCard),
  )
  const expectedGender = speciesById[memberCard.id].gender_rate
  check(
    'and it says what the bundle says',
    expectedGender < 0
      ? memberCard.text === 'Genderless'
      : memberCard.text.includes(`${100 - (expectedGender / 8) * 100}% ♂`) ||
          memberCard.text === '100% ♀',
    `${memberCard.text} (gender_rate ${expectedGender})`,
  )
  await page.screenshot({ path: `${SHOTS}/dexf-breedingdex-detail.png` })

  // ==================================================================
  hr('CONSOLE / PAGE / HTTP ERRORS')
  log(`  console errors : ${consoleErrors.length}`)
  consoleErrors.slice(0, 8).forEach((e) => log(`    ${e}`))
  log(`  page errors    : ${pageErrors.length}`)
  pageErrors.slice(0, 8).forEach((e) => log(`    ${e}`))
  const ourBad = badResponses.filter((r) => r.includes(`localhost:${PORT}`))
  check('no console errors', consoleErrors.length === 0, `(${consoleErrors.length})`)
  check('no uncaught page errors', pageErrors.length === 0, `(${pageErrors.length})`)
  check('no failed same-origin responses', ourBad.length === 0, ourBad.slice(0, 3).join(' | '))
} finally {
  await browser?.close()
  preview.stop()
}

hr('SUMMARY')
if (failures.length === 0) {
  log('  ALL CHECKS PASSED')
  log(`  screenshots written to ${SHOTS}/`)
} else {
  log(`  ${failures.length} FAILED:`)
  failures.forEach((f) => log(`    - ${f}`))
  process.exitCode = 1
}
