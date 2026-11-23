// Renders og.html to website/public/og.png and og-fr.png with headless Chrome. playwright-core is no dependency of
// the repo: point NODE_PATH at any install of it, e.g. `NODE_PATH=$(npm root -g) node brand/og/render.cjs`.
const path = require('node:path')
const { chromium } = require('playwright-core')

;

(async () => {
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] })
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 630 } })).newPage()
  for (const [lang, file] of [['en', 'og.png'], ['fr', 'og-fr.png']]) {
    await page.goto(`file://${path.join(__dirname, 'og.html')}?lang=${lang}`)
    await page.waitForSelector('body[data-ready]')
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: path.join(__dirname, '../../website/public', file) })
  }
  await browser.close()
})()
