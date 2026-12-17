#!/usr/bin/env node
/**
 * SkyPilot browser worker (Phase 7).
 *
 * Polls the backend for queued tasks, runs each one in a real Chromium
 * page, narrates what it did step by step, and reports the outcome. Every
 * step is pushed to open dashboards over the live WebSocket, so the task
 * detail screen fills in while the worker is still working.
 *
 * Configuration (all optional):
 *   WORKER_API     backend base URL      (default http://127.0.0.1:8080)
 *   WORKER_TOKEN   shared worker secret  (default skypilot-local-worker)
 *   POLL_MS        idle poll interval    (default 1500)
 *   BROWSER_KIND   chrome | msedge       (default chrome)
 *   HEADLESS       false to watch it     (default true)
 *   MAX_TASKS      stop after N tasks    (default run forever)
 *
 * Usage:
 *   npm start                 # run until stopped
 *   npm start -- --once       # run at most one task, then exit
 */

import { chromium } from 'playwright-core'

const API = process.env.WORKER_API ?? 'http://127.0.0.1:8080'
const TOKEN = process.env.WORKER_TOKEN ?? 'skypilot-local-worker'
const POLL_MS = Number(process.env.POLL_MS ?? 1500)
const HEADLESS = process.env.HEADLESS !== 'false'
const BROWSER_KIND = process.env.BROWSER_KIND ?? 'chrome'
const ONCE = process.argv.includes('--once')
const MAX_TASKS = ONCE ? 1 : Number(process.env.MAX_TASKS ?? Infinity)
const SEARCH_URL = 'https://duckduckgo.com/html/?q='

let browser = null
let context = null
let running = true
let handled = 0

// A stock desktop Chrome signature. Headless Chrome's own user agent gets
// challenged by search engines before it reaches a single result.
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const truncate = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/** One authenticated call against the backend. `null` means 404 (no work). */
async function call(path, { method = 'GET', body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'x-worker-token': TOKEN,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })

  if (res.status === 404) return null
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`${method} ${path} -> ${res.status} ${truncate(text, 200)}`)
  }
  return res.json()
}

/** Launches the shared browser once and reuses it across tasks. */
async function page() {
  if (context) return context.newPage()

  const attempts = [BROWSER_KIND, 'chrome', 'msedge'].filter(
    (kind, index, all) => kind && all.indexOf(kind) === index,
  )
  let lastError = null
  for (const channel of attempts) {
    try {
      browser = await chromium.launch({
        channel,
        headless: HEADLESS,
        args: ['--disable-blink-features=AutomationControlled'],
      })
      context = await browser.newContext({ userAgent: USER_AGENT, locale: 'en-US' })
      console.log(`[worker] browser ready (${channel}, headless=${HEADLESS})`)
      return context.newPage()
    } catch (err) {
      lastError = err
    }
  }
  throw new Error(
    `no usable browser (tried ${attempts.join(', ')}): ${truncate(lastError?.message ?? '', 300)}`,
  )
}

/**
 * DuckDuckGo wraps every result in a `/l/?uddg=` redirect. Unwrap it so the
 * report shows (and the worker opens) the real address.
 */
const realUrl = (href) => {
  try {
    const url = new URL(href)
    if (url.hostname.endsWith('duckduckgo.com') && url.searchParams.has('uddg')) {
      return url.searchParams.get('uddg')
    }
  } catch {
    // Not something we understand: leave it alone.
  }
  return href
}

/**
 * Real search, with a fallback chain. DuckDuckGo's HTML page hands out a
 * bot challenge to headless browsers, so when it yields nothing the worker
 * falls back to Wikipedia's search page, which never does.
 */
async function search(tab, query) {
  const engines = [
    {
      name: 'DuckDuckGo',
      url: `${SEARCH_URL}${encodeURIComponent(query)}`,
      selector: 'a.result__a',
    },
    {
      name: 'Wikipedia',
      url: `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(query)}`,
      selector: '.mw-search-result-heading a',
    },
  ]

  for (const engine of engines) {
    try {
      await tab.goto(engine.url, { waitUntil: 'domcontentloaded' })
      const hits = await tab
        .$$eval(engine.selector, (nodes) =>
          nodes.slice(0, 5).map((n) => ({ title: n.innerText.trim(), href: n.href })),
        )
        .catch(() => [])
      if (hits.length) {
        return {
          hits: hits.map((hit) => ({ ...hit, href: realUrl(hit.href) })),
          source: engine.name,
        }
      }
    } catch {
      // Unreachable or blocked: the next engine gets a turn.
    }
  }

  return { hits: [], source: null }
}

/**
 * Does the actual work. Returns the final answer written to the task.
 * A prompt that contains a URL is opened directly; anything else is
 * searched, and the top result is opened for a closer look.
 */
async function browse(prompt, step) {
  const tab = await page()
  tab.setDefaultTimeout(20000)

  const url = prompt.match(/https?:\/\/[^\s)"']+/)?.[0]
  if (url) {
    await step('browser', `Opening ${truncate(url, 160)}`)
    await tab.goto(url, { waitUntil: 'domcontentloaded' })
    const title = await tab.title()
    const headings = await tab
      .$$eval('h1, h2', (nodes) => nodes.map((n) => n.innerText.trim()).filter(Boolean))
      .catch(() => [])
    const text = truncate(
      (await tab.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' '),
      700,
    )

    await step('browser', `Loaded "${truncate(title, 120)}"`)
    if (headings.length) {
      await step('log', `Sections: ${headings.slice(0, 5).map((h) => truncate(h, 60)).join(' · ')}`)
    }

    return {
      summary: `Visited ${truncate(url, 200)} — "${truncate(title, 120)}" with ${headings.length} headings.`,
      result: [`Source: ${url}`, `Title: ${title}`, `Preview: ${text}`].join('\n\n'),
    }
  }

  const query = truncate(prompt.replace(/\s+/g, ' ').trim(), 120)
  await step('browser', `Searching the web for "${query}"`)

  const { hits, source } = await search(tab, query)
  if (!hits.length) {
    await step('log', 'No results came back; reporting what was asked for.')
    return {
      summary: `No search results found for "${query}".`,
      result: `The worker searched for "${query}" but the results page returned nothing to report.`,
    }
  }
  if (source !== 'DuckDuckGo') {
    await step('log', `DuckDuckGo had nothing usable; fell back to ${source}.`)
  }

  await step('browser', `Found ${hits.length} results on ${source}`)
  for (const [index, hit] of hits.entries()) {
    await step('log', `${index + 1}. ${truncate(hit.title, 100)}`)
  }

  // Open the best hit so the report is based on a page, not just a link.
  const best = hits[0]
  let detail = ''
  try {
    await step('browser', `Opening the top result: ${truncate(best.title, 100)}`)
    await tab.goto(best.href, { waitUntil: 'domcontentloaded' })
    const text = truncate(
      (await tab.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' '),
      900,
    )
    detail = `Opened "${truncate(await tab.title(), 120)}" and read its opening text.`
    await step('browser', detail)
    return {
      summary: `${hits.length} results for "${query}"; ${detail}`,
      result: [
        `Query: ${query}`,
        '',
        'Top results:',
        ...hits.map((hit, i) => `${i + 1}. ${hit.title}\n   ${hit.href}`),
        '',
        `Top result excerpt: ${text}`,
      ].join('\n'),
    }
  } catch (err) {
    await step('log', `Could not open the top result: ${truncate(err.message, 160)}`)
    return {
      summary: `${hits.length} results for "${query}" (top result could not be opened).`,
      result: [
        `Query: ${query}`,
        '',
        'Top results:',
        ...hits.map((hit, i) => `${i + 1}. ${hit.title}\n   ${hit.href}`),
      ].join('\n'),
    }
  }
}

/** Runs one claimed task from start to finish. */
async function run({ task, agent }) {
  const id = task.id
  const step = async (kind, message) => {
    try {
      await call(`/api/v1/worker/tasks/${id}/steps`, {
        method: 'POST',
        body: { kind, message },
      })
    } catch (err) {
      console.error(`[worker] could not record step: ${err.message}`)
    }
  }
  const finish = (status, result) =>
    call(`/api/v1/worker/tasks/${id}/finish`, {
      method: 'POST',
      body: { status, result },
    }).catch((err) => console.error(`[worker] could not finish: ${err.message}`))

  console.log(`[worker] task ${id}: ${truncate(task.prompt, 90)}`)
  await step('log', `Claimed by worker${agent ? ` for agent "${agent.name}"` : ''}`)

  try {
    if (agent?.instructions) {
      await step('log', `Brief: ${truncate(agent.instructions, 220)}`)
    }
    const tools = agent?.tools ?? []
    if (tools.length && !tools.includes('web_browsing')) {
      await step('log', `Agent tools are ${tools.join(', ')} — no browsing requested.`)
      await finish('completed', `Recorded the request for ${tools.join(', ')}; no browser work was needed.`)
      return
    }

    const outcome = await browse(task.prompt, step)
    await step('result', outcome.summary)
    await finish('completed', outcome.result)
    console.log(`[worker] task ${id} completed`)
  } catch (err) {
    console.error(`[worker] task ${id} failed: ${err.message}`)
    await step('error', truncate(err.message, 400))
    await finish('failed', truncate(err.message, 2000))
  }
}

async function main() {
  console.log(`[worker] polling ${API} every ${POLL_MS}ms`)

  while (running && handled < MAX_TASKS) {
    let claim = null
    try {
      claim = await call('/api/v1/worker/tasks/claim', { method: 'POST' })
    } catch (err) {
      console.error(`[worker] ${err.message}`)
      await sleep(POLL_MS)
      continue
    }

    if (!claim) {
      await sleep(POLL_MS)
      continue
    }

    handled += 1
    await run(claim)
  }

  if (browser) await browser.close().catch(() => {})
  console.log(`[worker] stopped after ${handled} task(s)`)
  process.exit(0)
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    running = false
    console.log(`[worker] ${signal} received, finishing the current task…`)
  })
}

main().catch((err) => {
  console.error(`[worker] fatal: ${err.message}`)
  process.exit(1)
})
