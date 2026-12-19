import assert from 'node:assert/strict'
import { readdir, stat } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const files = await readdir('dist/table', { recursive: true })
let bytes = 0
for (const name of files) {
  const entry = await stat('dist/table/' + name)
  if (entry.isFile()) bytes += entry.size
}
assert(bytes < 15_000_000, 'Teaser exceeds 15 MB')
console.log(bytes, 'bytes in /table/')

const server = await preview({ preview: { host:'127.0.0.1', port:0, strictPort:false, open:false } })
let browser
try {
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch({ channel:'chrome', args:['--enable-gpu', '--disable-gpu-shader-disk-cache'] })
  const page = await browser.newPage({viewport:{width:1440,height:810}})
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('websocket', ws => errors.push('Unexpected socket ' + ws.url()))
  // Offline round is deterministic about the feed status even with no network.
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin === origin || url.protocol === 'data:') return route.continue()
    if (url.href !== 'https://api.hyperliquid.xyz/info') errors.push(url.href)
    return route.abort()
  })
  await page.goto(origin)
  await page.getByRole('link',{name:'Play a practice duel'}).click()
  await page.waitForURL(origin + '/table/')
  await page.locator('[data-mode=mono]').click()
  const mono = () => page.evaluate(() => getComputedStyle(document.documentElement).filter)
  assert.equal(await mono(), 'grayscale(1)')
  await page.keyboard.press('b')
  assert.equal(await mono(), 'none')
  await page.keyboard.press('m')
  assert.equal(await page.getAttribute('#mute','aria-pressed'),'true')
  await page.selectOption('#leverage','5')
  await page.click('#ready')
  await page.waitForSelector('[data-phase=live]')
  assert.equal(await page.getAttribute('#source','data-feed'),'simulated')
  await page.keyboard.press('1')
  await page.waitForSelector('[data-side="1"][aria-pressed=true]')
  await page.keyboard.press('q')
  await page.setViewportSize({width:844,height:390})
  assert.equal(await page.getAttribute('#chart','aria-pressed'),'true')
  for (const [key,side] of [['2',0], ['3',-1]]) {
    await page.waitForTimeout(450)
    if (side) await page.click('[data-side="-1"]')
    else await page.keyboard.press(key)
    await page.waitForSelector('[data-side="'+side+'"][aria-pressed=true]')
  }
  await page.click('#chart')
  await page.click('#quality')
  await page.keyboard.press('e')
  await page.keyboard.press('w')
  assert.equal(page.url(), origin + '/table/')
  await page.waitForSelector('[data-phase=result]',{timeout:40000})
  assert.match(await page.innerText('#status'), /Doc/)
  await page.keyboard.press('Enter')
  await page.waitForSelector('[data-phase=countdown]')
  assert.equal(await page.innerText('#equity'),'$1,000.00')
  assert.deepEqual(errors,[])
  console.log('Practice link, fallback, landscape, controls, result and rematch passed')
} finally {
  await browser?.close()
  await server.close()
}
