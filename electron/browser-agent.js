const { isSafeExternalUrl } = require("./security")

function createBrowserAgent() {
  let playwrightMod = null
  let browser = null
  let page = null
  let consoleLogs = []
  let networkErrors = []

  function checkAvailability() {
    if (playwrightMod) return { available: true }
    try {
      playwrightMod = require("playwright")
      return { available: true }
    } catch {
      return {
        available: false,
        reason: "Playwright is not installed in this runtime. Install `playwright` and run `npx playwright install chromium` to enable full headless browser automation. Local Live Preview iframe still works.",
      }
    }
  }

  async function ensurePage() {
    const avail = checkAvailability()
    if (!avail.available) throw new Error(avail.reason)
    if (!browser) {
      browser = await playwrightMod.chromium.launch({ headless: true })
    }
    if (!page) {
      const ctx = await browser.newContext()
      page = await ctx.newPage()
      page.on("console", (msg) => {
        if (msg.type() === "error" || msg.type() === "warning") {
          consoleLogs = [...consoleLogs.slice(-40), `[${msg.type()}] ${msg.text()}`]
        }
      })
      page.on("requestfailed", (req) => {
        networkErrors = [...networkErrors.slice(-40), `${req.method()} ${req.url()} (${req.failure()?.errorText || "failed"})`]
      })
    }
    return page
  }

  async function navigate(url) {
    if (!isSafeExternalUrl(url)) throw new Error("Only http:// and https:// URLs are allowed.")
    const p = await ensurePage()
    consoleLogs = []
    networkErrors = []
    await p.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 })
    const title = await p.title()
    return { ok: true, url: p.url(), title, consoleLogs, networkErrors }
  }

  async function click(selector) {
    const p = await ensurePage()
    await p.click(selector, { timeout: 8000 })
    return { ok: true }
  }

  async function type(selector, text) {
    const p = await ensurePage()
    await p.fill(selector, String(text ?? ""), { timeout: 8000 })
    return { ok: true }
  }

  async function snapshot() {
    const p = await ensurePage()
    const text = await p.evaluate(() => document.body.innerText.slice(0, 6000))
    const screenshot = await p.screenshot({ type: "png" })
    return {
      ok: true,
      url: p.url(),
      text,
      screenshotBase64: screenshot.toString("base64"),
      consoleLogs,
      networkErrors,
    }
  }

  async function close() {
    if (browser) {
      try {
        await browser.close()
      } catch {}
    }
    browser = null
    page = null
    return { ok: true }
  }

  return { checkAvailability, navigate, click, type, snapshot, close }
}

module.exports = { createBrowserAgent }
