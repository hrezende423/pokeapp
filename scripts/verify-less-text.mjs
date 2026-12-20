/**
 * Less text (owner, 2026-12-19): outside the Poképedia, a screen shows values,
 * names, settings and controls; an explanation sits behind an ⓘ (InfoTip).
 *
 * Done when:
 *   1. the ⓘ is closed by default, opens on hover and on a tap, closes on Escape
 *      and on a tap elsewhere, fits the window at 390 px, and has no box-shadow;
 *   2. on the screens this pass touched, no explanatory sentence (12 words or more,
 *      read as English prose, outside a table) is left in plain sight;
 *   3. the explanations that moved are still there, one tap away.
 *
 * Usage: node scripts/verify-less-text.mjs
 */

import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { startDevServer } from './lib/devServer.mjs'
import { selectGeneration } from './lib/controls.mjs'
import { seedTeams } from './lib/matchupFixtures.mjs'

const PORT = 4213
const SHOTS = new URL('./.verify-shots/', import.meta.url)
mkdirSync(SHOTS, { recursive: true })
const shot = (name) => fileURLToPath(new URL(name, SHOTS))

const failures = []
let checks = 0
const log = (...a) => console.log(...a)
const hr = (t) => log(`\n${'='.repeat(78)}\n${t}\n${'='.repeat(78)}`)
function check(label, ok, detail = '') {
  checks++
  log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`)
  if (!ok) failures.push(label)
}

/** Visible sentences of 12+ words in the page's main panel, outside tables and ⓘ panels. */
const sentences = (page) =>
  page.evaluate(() => {
    const main = document.querySelector('main.panel') ?? document.body
    const vis = (el) => {
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
    }
    const words = (s) => (s.match(/[A-Za-zÀ-ÿ’']+/g) ?? []).length
    const FN = /\b(the|is|are|its|it|of|to|and|for|from|each|every|your|you|when|with|in)\b/gi
    const out = []
    const cands = []
    /* Data is not prose: a table, a key-value list, a control. Their text is left out of
       every block's own text, so a container is not read as a sentence because of them. */
    const SKIP = 'table,dl,select,option,button,[role="tab"],nav,.ds-infotip-panel'
    const ownText = (el) => {
      const c = el.cloneNode(true)
      for (const x of c.querySelectorAll(SKIP)) x.remove()
      return (c.textContent ?? '').replace(/\s+/g, ' ').trim()
    }
    for (const el of main.querySelectorAll('*')) {
      if (!vis(el) || el.closest(SKIP)) continue
      if (getComputedStyle(el).display.startsWith('inline') && el.tagName !== 'LABEL') continue
      // A leaf block: separate lines (block children) are read one by one.
      if ([...el.children].some((k) => !getComputedStyle(k).display.startsWith('inline') && vis(k) && !k.matches(SKIP))) continue
      const t = ownText(el)
      // A sentence, not a strip of labels and values: a run of seven lowercase words.
      if (words(t) >= 12 && (t.match(FN) ?? []).length >= 3 && /(?:\b[a-z][a-z’']*[,;:]? ){6}[a-z]/.test(t))
        cands.push({ el, t })
    }
    const set = new Set(cands.map((c) => c.el))
    for (const c of cands) {
      if ([...c.el.querySelectorAll('*')].some((d) => set.has(d))) continue
      const run = c.t.match(/(?:\S+ ){0,3}(?:\b[a-z][a-z’']*[,;:]? ){6}[a-z]\S*(?: \S+){0,4}/)?.[0] ?? c.t
      // A move's own effect text is data (Status move finder: Secret Power).
      if (/the effect depends on where the battle is/.test(c.t)) continue
      out.push(run.slice(0, 160))
    }
    return out
  })

const dev = await startDevServer({ port: PORT })
let browser
const consoleErrors = []
try {
  browser = await chromium.launch({ channel: 'chrome' })
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 1000 } })
  context.setDefaultNavigationTimeout(240000)
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  page.setDefaultNavigationTimeout(240000)
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()))
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  await page.goto(dev.url, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('[data-testid="nav-tab-tools"]', { timeout: 240000 })
  await seedTeams(page)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('[data-testid="nav-tab-tools"]', { timeout: 240000 })
  await selectGeneration(page, 4)
  const go = async (id, sel) => {
    await page.evaluate((id) => document.querySelector(`[data-testid="nav-${id}"]`).click(), id)
    await page.waitForSelector(sel)
    await page.mouse.move(1435, 995)
    await page.waitForTimeout(800)
  }

  // ------------------------------------------------------------------ 1
  hr('1. THE ⓘ: CLOSED, OPENS ON HOVER AND TAP, CLOSES ON ESCAPE AND OUTSIDE')
  await page.click('[data-testid="nav-tab-tools"]')
  await page.waitForSelector('[data-testid="tools-index"]')
  await page.mouse.move(1435, 995)
  const trigger = page.locator('[data-testid="tools-item-1"] .ds-infotip-trigger')
  const panelOf = async () =>
    page.evaluate(() => {
      const t = document.querySelector('[data-testid="tools-item-1"] .ds-infotip-trigger')
      const p = document.getElementById(t.getAttribute('aria-describedby'))
      const r = p.getBoundingClientRect()
      const cs = getComputedStyle(p)
      return { hidden: p.hidden, text: p.textContent, inBody: p.parentElement === document.body, shadow: cs.boxShadow, left: r.left, right: r.right, vw: document.documentElement.clientWidth }
    })
  let p = await panelOf()
  check('closed by default, its text in the DOM (aria-describedby)', p.hidden && p.text.length > 20, p.text.slice(0, 60))
  check('the blurb is no longer in plain sight on the Tools index', (await page.$$('[data-testid="tools-index"] .tools-blurb')).length === 0)
  await trigger.hover()
  p = await panelOf()
  check('opens on hover', !p.hidden)
  await page.mouse.move(1435, 995)
  await page.waitForTimeout(100)
  check('closes when the pointer leaves', (await panelOf()).hidden)
  await trigger.click()
  await page.mouse.move(1435, 995)
  p = await panelOf()
  check('a tap pins it open', !p.hidden)
  check('portalled to <body> (no scroller clips it), no box-shadow', p.inBody && p.shadow === 'none', p.shadow)
  await page.keyboard.press('Escape')
  check('Escape closes it', (await panelOf()).hidden)
  await trigger.click()
  await page.mouse.click(1300, 500)
  check('a tap elsewhere closes it', (await panelOf()).hidden)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(300)
  await trigger.click()
  p = await panelOf()
  check('390 px: the open panel fits the window', !p.hidden && p.left >= 0 && p.right <= p.vw, JSON.stringify({ left: p.left, right: p.right, vw: p.vw }))
  await page.screenshot({ path: shot('less-text-infotip-390.png') })
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1440, height: 1000 })

  // ------------------------------------------------------------------ 2
  hr('2. NO EXPLANATORY SENTENCE IN PLAIN SIGHT')
  const screens = []
  const look = async (name) => {
    const s = await sentences(page)
    screens.push(name)
    check(`${name}: no 12-word sentence in plain sight`, s.length === 0, s.join(' | '))
  }
  await look('Tools index')
  const tools = await page.$$eval('[data-testid^="tool-link-"]:not([disabled])', (els) => els.map((e) => e.dataset.testid))
  for (const id of tools) {
    await page.click('[data-testid="nav-tab-tools"]')
    await page.waitForSelector('[data-testid="tools-index"]')
    await page.mouse.move(1435, 995)
    await page.click(`[data-testid="${id}"]`)
    await page.waitForTimeout(1500)
    await page.mouse.move(1435, 995)
    await look(`Tool ${id.replace('tool-link-', '')}`)
  }
  await go('calculators', '[data-testid^="calc-panel-"]')
  for (const tab of await page.$$eval('.calc [role="tab"]', (els) => els.map((e) => e.textContent.trim()))) {
    await page.click(`.calc [role="tab"]:has-text("${tab}")`)
    await page.waitForTimeout(800)
    await look(`Calculators › ${tab}`)
  }
  await go('damage-calculator', '[data-testid="calc-damage"]')
  await look('Damage Calculator')
  check('Damage Calculator: the four move tiles carry no "Move N" caption', (await page.$$('[data-testid="calc-damage"] .ds-move-slot-label')).length === 0)

  await go('team-matchup', '[data-testid="team-matchup"]')
  await page.selectOption('[data-testid="tm-game"]', 'platinum')
  await page.waitForSelector('[data-testid="tm-team"]')
  await page.selectOption('[data-testid="tm-team"]', 'fx-team-platinum')
  await page.click('[data-testid="tm-trainer-input"]')
  await page.fill('[data-testid="tm-trainer-input"]', 'Champion Cynthia')
  await page.waitForSelector('[data-testid="tm-trainer-list"] [role="option"]')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => /Cynthia/.test(document.querySelector('[data-testid="tm-provenance"]')?.textContent ?? ''))
  for (const t of ['Setup', 'Matrix', 'Speed', 'Damage', 'Switching', 'Sandbox', 'Outcome', 'Gauntlet', 'Scan', 'Compare']) {
    await page.click(`.tm-tabs .ds-tab:has-text("${t}")`)
    await page.waitForSelector(`[data-testid="tm-panel-${t.toLowerCase()}"]`)
    await page.waitForTimeout(t === 'Scan' ? 4000 : 1200)
    await look(`Team Matchup › ${t}`)
    if (t === 'Matrix') await page.screenshot({ path: shot('less-text-matrix.png') })
  }

  // ------------------------------------------------------------------ 3
  hr('3. WHAT MOVED IS ONE TAP AWAY')
  await page.click('.tm-tabs .ds-tab:has-text("Matrix")')
  await page.waitForSelector('[data-testid="tm-panel-matrix"]')
  const matrixInfo = await page.$eval('[data-testid="tm-matrix-info-panel"]', (e) => e.textContent)
  check('Matrix: the cell legend is behind the title’s ⓘ', /Each cell: your best move/.test(matrixInfo), matrixInfo.slice(0, 60))
  await page.click('[data-testid="tm-matrix-info-trigger"]')
  check('…and a tap shows it', await page.isVisible('[data-testid="tm-matrix-info-panel"]'))
  await page.keyboard.press('Escape')
  await page.click('.tm-tabs .ds-tab:has-text("Speed")')
  await page.waitForSelector('[data-testid="tm-panel-speed"]')
  check('Speed: the Gen 4 modifiers are behind the ladder’s ⓘ', /Gen 4: Simple doubles stages/.test(await page.$eval('[data-testid="tm-ladder-info-panel"]', (e) => e.textContent)))

  await selectGeneration(page, 3)
  await go('frontier-facilities', '[data-layout="facility-index"]')
  await look('Battle Frontier › Facilities')
  await page.click('[data-testid="facility-open-tower"]')
  await page.waitForSelector('[data-layout="facility-detail"][data-facility="tower"]')
  await page.waitForTimeout(800)
  await look('Battle Frontier › Battle Tower')
  check('Battle Tower: its rule is behind the title’s ⓘ', /battles/i.test(await page.$eval('[data-testid="facility-info-panel"]', (e) => e.textContent)))
  await go('frontier-brains', '[data-layout="brain-list"], [data-testid="frontier-brains"]')
  await look('Battle Frontier › Brains')

  check('no console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
  log(`\n${screens.length} screens read`)
} finally {
  await browser?.close()
  await dev.stop()
}

log(`\n${checks - failures.length}/${checks} checks passed`)
if (failures.length) {
  log(`FAILED:\n  - ${failures.join('\n  - ')}`)
  process.exit(1)
}
