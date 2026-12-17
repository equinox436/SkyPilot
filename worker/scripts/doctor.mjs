/**
 * `npm run doctor` — one command to check everything the worker needs:
 * the backend is up, the worker token is accepted, a browser launches, and
 * a search page returns real results. Run it when a task fails or nothing
 * gets claimed.
 */
import { chromium } from 'playwright-core'

const API = process.env.WORKER_API ?? 'http://127.0.0.1:8080'
const TOKEN = process.env.WORKER_TOKEN ?? 'skypilot-local-worker'
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

let failed = false
const report = (ok, label, detail = '') => {
  if (!ok) failed = true
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`)
}

async function checkBackend() {
  try {
    const res = await fetch(`${API}/health`)
    const body = await res.json().catch(() => ({}))
    report(res.ok && body.status === 'ok', 'backend reachable', `${API}/health`)
  } catch (err) {
    report(false, 'backend reachable', `${API} — ${err.message}`)
    return
  }

  try {
    // A step against a random id: 401 means the token is wrong, 404 means
    // it was accepted — and unlike a claim, it takes no work out of the queue.
    const res = await fetch(`${API}/api/v1/worker/tasks/${crypto.randomUUID()}/steps`, {
      method: 'POST',
      headers: { 'x-worker-token': TOKEN, 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'doctor probe' }),
    })
    report(res.status === 404, 'worker token accepted', `probe returned ${res.status}`)
  } catch (err) {
    report(false, 'worker token accepted', err.message)
  }
}

async function checkBrowser() {
  let browser = null
  try {
    browser = await chromium.launch({
      channel: process.env.BROWSER_KIND ?? 'chrome',
      headless: process.env.HEADLESS !== 'false',
      args: ['--disable-blink-features=AutomationControlled'],
    })
    const context = await browser.newContext({ userAgent: USER_AGENT, locale: 'en-US' })
    const tab = await context.newPage()
    tab.setDefaultTimeout(20000)

    await tab.goto('https://duckduckgo.com/html/?q=axum+rust', {
      waitUntil: 'domcontentloaded',
    })
    const hits = await tab.$$eval('a.result__a', (nodes) => nodes.length).catch(() => 0)
    report(hits > 0, 'browser + search', `${hits} DuckDuckGo results`)
    await browser.close()
  } catch (err) {
    if (browser) await browser.close().catch(() => {})
    report(false, 'browser + search', err.message.split('\n')[0])
  }
}

console.log(`doctor: ${API}`)
await checkBackend()
await checkBrowser()
console.log(failed ? '\nSomething is wrong — fix it before starting the worker.' : '\nAll good.')
process.exit(failed ? 1 : 0)
