import { chromium } from 'playwright-core'
import { AxeBuilder } from '@axe-core/playwright'
import { serve } from './serve.js'
import assert from 'node:assert/strict'

export async function run(check) {
  const host = process.env.BASE_URL ? null : await serve()
  const url = process.env.BASE_URL || host.url
  let browser
  try {
    browser = await chromium.launch({
      channel: process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome'),
    })
    const context = await browser.newContext({ viewport: { width: 1360, height: 900 } })
    const page = await context.newPage()
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (req) => {
      const u = new URL(req.url())
      if (/^https?:$/.test(u.protocol) && u.origin !== new URL(url).origin) errors.push(u.href)
    })
    page.on('response', (response) => {
      if (response.status() >= 400) errors.push([response.status(), response.url()])
    })
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 })
    await page.locator('#work').waitFor()
    await page.locator('#preview img').evaluate((img) => img.decode())
    await page.evaluate(() => document.fonts.ready)
    async function scan() {
      const { violations } = await new AxeBuilder({ page }).analyze()
      assert.deepEqual(
        violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
        [],
      )
    }
    async function fit(width) {
      await page.setViewportSize({ width, height: 900 })
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      )
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        'Overflow at ' + width,
      )
    }
    for (const width of [320, 390, 680, 768, 900, 1024, 1360]) {
      await fit(width)
      if (process.argv.includes('--preview') && [390, 1360].includes(width))
        await page.screenshot({
          path: width === 390 ? 'docs/mobile.png' : 'docs/preview.png',
          fullPage: width === 390,
        })
    }
    await scan()
    await check({ page, scan, fit, context })
    assert.deepEqual(errors, [])
    console.log('Browser checks passed at ' + url)
  } finally {
    await browser?.close()
    host?.close()
  }
}
