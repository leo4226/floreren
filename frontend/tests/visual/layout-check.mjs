/**
 * Layout guard — renders the app at real phone widths and fails if anything
 * is clipped or pushed off screen.
 *
 * Three mobile bugs reached Leon's phone in one day, and every existing check
 * passed on all of them: tsc, the production build, 738 unit tests and the
 * i18n guard have no idea what a viewport is. The bugs were
 *   - a control added to the desktop header only (#913),
 *   - the same control then pushing "Selecteer" off the right edge (#916),
 *   - a watering line laid out as its own box in the middle of a card (#905).
 * The first two are mechanical and belong here. The third is taste and never
 * will be — that one still needs eyes.
 *
 * WHAT THIS IS NOT: a screenshot-diff suite. Those break on font rendering and
 * teach people to click "approve" on real regressions. This asserts one thing
 * a machine can be certain about — no element spills outside its own box, and
 * nothing sits past the right edge of the screen — across the widths people
 * actually hold.
 *
 * ENGINE CAVEAT: this runs headless Chromium. Every browser on iOS, including
 * Leon's Firefox, is WebKit, so this approximates rather than reproduces what
 * he sees. Layout maths agrees closely; `dvh`, safe-area insets and sticky
 * headers are where the two engines drift, and this repo uses all three. A
 * pass here is evidence, not proof.
 *
 * Run:  npm run test:layout          (add SHOTS=1 to also write PNGs)
 */
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { extname, join, resolve } from 'node:path'

const DIST = resolve(process.cwd(), 'dist')
// Port 0 = let the OS pick a free one. A fixed port collides with a
// previous run that has not exited, which fails as EADDRINUSE at startup.
const PORT = Number(process.env.LAYOUT_PORT || 0)
const SHOTS = process.env.SHOTS === '1'
const SHOT_DIR = resolve(process.cwd(), 'tests/visual/shots')

/** Widths people actually hold. Labels are load-bearing: they explain a failure. */
const WIDTHS = [
  [320, 'iPhone SE 1st gen / small Android — the narrowest still in use'],
  [360, 'Galaxy S / Pixel — the most common Android width'],
  [393, "iPhone 15 — Leon's phone"],
  [430, 'iPhone 15 Pro Max'],
  [1280, 'desktop'],
]

/**
 * Routes worth guarding, each with fixture text that must be on the page.
 *
 * An error page or an empty garden has nothing in it to clip, so it passes at
 * every width. This guard did exactly that: the production build calls
 * api.floreren.app, those calls were aborted, and it measured empty pages.
 */
const ROUTES = [
  // Inside the grid: the "did you know" card also names a plant.
  { route: '/plants', within: '.plants-grid', shows: ['Hortensia', 'Lavendel', 'Buxus'] },
  { route: '/photo-round', within: 'body', shows: ['Hortensia'] },
  { route: '/calendar', within: 'body', shows: ['Hortensia', 'Lavendel'] },
  { route: '/settings', within: 'body', shows: ['Tuinhuis'] },
]

/**
 * Known offenders, kept in the same spirit as the i18n guard's ignore list:
 * this list must only shrink. Each entry is a substring matched against the
 * finding, with a note on why it is tolerated.
 */
const BASELINE = [
  // A 44px launcher whose icon measures 46px. Two pixels, no visual effect,
  // and it predates this guard. Remove the entry when the button is next touched.
  'button.help-assistant-launcher',
]

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.json': 'application/json', '.woff2': 'font/woff2',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
}

/** Static server with SPA fallback — no dependency on vite preview being free. */
function serve() {
  return new Promise(ok => {
    const server = createServer(async (req, res) => {
      const path = decodeURIComponent((req.url || '/').split('?')[0])
      let file = join(DIST, path)
      // Only page routes fall back to the app. A missing file is a 404: Vercel's
      // analytics script does not exist here, and index.html served in its place
      // throws a syntax error on every page.
      if (!extname(path)) file = join(DIST, 'index.html')
      try {
        const body = await readFile(file)
        res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' })
        res.end(body)
      } catch {
        res.writeHead(404).end('not found')
      }
    })
    server.listen(PORT, () => ok(server))
  })
}

/**
 * Enough shape for the pages to render. Deliberately fixtures, not a login to
 * production: a session holding real credentials is a session that can leak
 * them, and fixed data means a change in a rendering is a change in the code.
 */
const PLANTS = [1, 2, 3].map(id => ({
  id, name: ['Hortensia', 'Lavendel', 'Buxus'][id - 1],
  species: null, species_common_name_nl: null, species_common_name_en: null,
  location_id: null, location_name: null, location_icon: null,
  map_id: 1, map_x: 10, map_y: 10, photo_path: null, acquired_date: null,
  pot_size_cm: null, container_id: null, last_repotted: null, notes: null,
  is_active: true, is_locked: false, created_at: null, sown_date: null,
  sun_requirement: null, measured_sun_hours: null, plant_type: 'shrub',
  icon_key: null, icon_requested: false, phase: 'established', quantity: 1,
  form_type: null, pot_material: null, pot_diameter_cm: null, pot_height_cm: null,
  has_drainage: null, substrate: [], acquired_from: null, mulch: null,
  species_id: id === 3 ? null : 42, phenology: null, care_schedules: [],
  care_status: 'good', temp_status: 'comfortable',
}))

// Local date, like the browser's: in UTC this is still yesterday after midnight.
const TODAY = new Date().toLocaleDateString('sv-SE')
const MAP_REF = { id: 1, name: 'Tuin', map_type: 'outdoor' }
const CAPABILITIES = { can_edit: true, can_manage_household: true }

const calendarEvent = (plant, type) => ({
  id: `${type}-${plant.id}`, date: TODAY, type, status: 'scheduled',
  plant_id: plant.id, plant_name: plant.name, plant_icon_variant: null,
  schedule_id: plant.id, map_id: 1, map_name: 'Tuin', overdue: false,
  severity: null, color: null, icon: null, grouped: false, group_count: null,
  group_member_schedule_ids: null, weather_triggered: false,
})

/**
 * Exact paths, not prefixes: `/api/plants` must not also answer
 * `/api/plants/1/photos` with a list of plants. An endpoint the app reads as
 * an object needs an object here, because the `[]` fallback crashes on the
 * first nested field.
 */
const FIXTURES = {
  // Edit rights, or the write surfaces (photo round, select, add) are replaced
  // by a read-only notice and never get measured.
  '/api/auth/me': {
    id: 1, household_id: 1, email: 'leon@example.com', name: 'Leon', avatar: null,
    is_admin: false, household_name: 'Tuinhuis', role: 'owner', capabilities: CAPABILITIES,
  },
  '/api/users': [{ id: 1, name: 'Leon', avatar: null, language: 'nl', account_id: 1 }],
  '/api/plants': PLANTS,
  '/api/photo-round': PLANTS.map(p => ({
    plant_id: p.id, name: p.name, map_id: 1, map_name: 'Tuin',
    map_x: 10, map_y: 10, icon_key: null, species_id: p.species_id,
    photo_count: 0, last_photo_at: null,
  })),
  '/api/maps': [{
    id: 1, name: 'Tuin', slug: 'tuin', svg_file: '', viewbox: '0 0 100 100',
    scale_info: null, sort_order: 0, canvas_data: null, thumbnail_file: null,
    map_type: 'outdoor', lat: 52.37, lon: 4.85, bearing: 0,
  }],
  '/api/plant-fact': {
    plant_id: 1, plant_name: 'Hortensia', icon_key: null,
    fact_nl: 'De kleur van de bloem hangt af van de zuurgraad van de grond.',
    fact_en: 'The flower colour depends on how acidic the soil is.',
    species_name_nl: 'Hortensia', species_name_en: 'Hydrangea',
  },
  '/api/calendar/events': [calendarEvent(PLANTS[0], 'water'), calendarEvent(PLANTS[1], 'prune')],
  '/api/household/members': [{
    id: 1, name: 'Leon', email: 'leon@example.com', avatar: null,
    created_at: '2026-01-01T09:00:00', role: 'owner', capabilities: CAPABILITIES,
    user_id: 1, is_self: true,
  }],
  '/api/household/calendar-grouping': {
    rules: [{ map_id: 1, care_types: ['water'] }], maps: [MAP_REF],
    care_types: ['water'], map_ids: [1], outdoor_maps: [{ id: 1, name: 'Tuin' }],
  },
  '/api/household/care-rhythm': {
    saved: true, maps: [MAP_REF],
    config: { indoor_weekdays: [6], outdoor_weekdays: [2, 5], map_overrides: [] },
  },
  '/api/calendar/water-outlook': { generated_at: `${TODAY}T06:00:00`, maps: [] },
  '/api/calendar/subscription': { active: false, config: null, created_at: null },
  '/api/calendar/outlook': {
    available: true, connected: false, needs_reconnect: false, error: null,
    address: null, last_synced_at: null, config: null,
  },
  '/api/settings/notifications': {
    digest_enabled: true, digest_time: '08:00', push_enabled: false,
    quiet_start: null, quiet_end: null, muted_care_types: [],
  },
  // Real lists, empty on purpose.
  '/api/locations': [],
  '/api/icon-catalog': [],
  '/api/care/log': [],
  '/api/integrations/tokens': [],
}

/** Endpoints that fell through to `[]`, printed at the end so gaps are seen. */
const unanswered = new Set()

/** Is all the expected fixture text on the page? */
const SHOWN = ({ within, shows }) => {
  const text = document.querySelector(within)?.innerText ?? ''
  return shows.every(s => text.includes(s))
}

/**
 * Find elements that spill past their own box, or past the right edge.
 *
 * A page-level `document.scrollWidth > clientWidth` check does NOT catch this:
 * when the offending row sits inside a clipping parent the document stays the
 * right width and the control is simply invisible. That is exactly how #916
 * shipped.
 */
const PROBE = () => {
  const found = []
  for (const el of document.querySelectorAll('body *')) {
    const box = el.getBoundingClientRect()
    if (box.width === 0 || box.height === 0) continue
    const cls = typeof el.className === 'string' && el.className
      ? '.' + el.className.trim().split(/\s+/)[0] : ''
    const id = `${el.tagName.toLowerCase()}${cls}`
    // Text that ends in "…" was shortened on purpose. Only for plain text: a
    // button cut off inside such a box is still a bug.
    const shortened = el.childElementCount === 0
      && getComputedStyle(el).textOverflow === 'ellipsis'
    if (!shortened && el.scrollWidth > Math.ceil(box.width) + 1) {
      found.push(`${id} overflows its box (${Math.round(box.width)} → ${el.scrollWidth}px)`)
    }
    if (box.right > window.innerWidth + 1 && box.width < window.innerWidth) {
      const text = (el.textContent || '').trim().slice(0, 24)
      found.push(`${id} sits past the right edge (right=${Math.round(box.right)}, viewport=${window.innerWidth})${text ? ` — "${text}"` : ''}`)
    }
  }
  return [...new Set(found)]
}

const server = await serve()
const port = server.address().port
const browser = await chromium.launch({ args: ['--no-sandbox'] })
const failures = []
if (SHOTS) await mkdir(SHOT_DIR, { recursive: true })

for (const [width, label] of WIDTHS) {
  const mobile = width < 900
  const ctx = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 900 },
    deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile,
    // The PWA service worker precaches the whole bundle on install. With a
    // fresh context per width that is the entire dist, five times over, and it
    // dominates the run. Layout does not depend on it.
    serviceWorkers: 'block',
  })
  await ctx.addInitScript(() => localStorage.setItem('floreren-token', 'layout-guard'))
  const page = await ctx.newPage()
  // A crashed page is as empty as an unloaded one.
  const crashes = []
  page.on('pageerror', e => crashes.push(`the page threw: ${e.message}`))
  // Route everything, not just /api. Anything off this host — fonts, R2
  // images, tiles — has no route out of a sandbox and stalls until it times
  // out, which turned a 2-second page load into a 2-minute one at zero CPU.
  // Blocking them also makes the run deterministic and offline-safe.
  await page.route('**', route => {
    const url = new URL(route.request().url())
    // The production build calls api.floreren.app (see .env.production); a build
    // with VITE_API_BASE_URL=/api calls this host. Answer both.
    const isApi = url.pathname.startsWith('/api/') || url.hostname.startsWith('api.')
    if (!isApi) {
      const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
      return local ? route.continue() : route.abort()
    }
    const path = url.pathname.startsWith('/api/') ? url.pathname : `/api${url.pathname}`
    if (!(path in FIXTURES)) unanswered.add(path)
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify(FIXTURES[path] ?? []),
    })
  })

  for (const { route, within, shows } of ROUTES) {
    // Hard bound. A stalled navigation must fail the run, not hang it: an
    // unbounded goto in CI sits until the job timeout, hours later.
    await page.goto(`http://localhost:${port}${route}`, {
      waitUntil: 'domcontentloaded', timeout: 15000,
    })
    // Wait for the content rather than a fixed time, so a slow runner is not a
    // failure; then let late panels and transitions settle.
    const rendered = await page.waitForFunction(SHOWN, { within, shows }, { timeout: 8000 })
      .then(() => true, () => false)
    await page.waitForTimeout(700)
    const found = [
      ...new Set(crashes.splice(0)),
      ...(rendered ? [] : [`fixtures not on the page, expected: ${shows.join(', ')}`]),
      ...(await page.evaluate(PROBE)).filter(f => !BASELINE.some(b => f.includes(b))),
    ]
    if (SHOTS) {
      await page.screenshot({
        path: join(SHOT_DIR, `${route.replace(/\//g, '') || 'root'}-${width}.png`),
        fullPage: false,
      })
    }
    const tag = `${route} @ ${width}px (${label})`
    if (found.length) {
      failures.push(`${tag}\n    ${found.join('\n    ')}`)
      console.log(`FAIL  ${tag}`)
      found.forEach(f => console.log(`      ${f}`))
    } else {
      console.log(`ok    ${tag}`)
    }
  }
  await ctx.close()
}

await browser.close()
server.close()

if (unanswered.size) {
  console.log(`\nNo fixture, answered with []: ${[...unanswered].sort().join(', ')}`)
}
if (SHOTS) console.log(`\nScreenshots in ${SHOT_DIR}`)

if (failures.length) {
  console.error(`\n${failures.length} layout problem(s):\n\n${failures.join('\n\n')}\n`)
  console.error('Something is clipped or off screen at a real phone width, or a page did not')
  console.error('render its fixtures. For the second, fix FIXTURES: the check measured nothing.')
  console.error('If a clip is genuinely harmless, add a substring to BASELINE in this file with a reason — that list must only shrink.')
  process.exit(1)
}
console.log('\nNothing clipped at any tested width.')
