import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const original = 'f8957fed0a7f524b427a7d88be8e60b49094bc2575576225ffbb40c9b3bc8ffe';
const practice = await readFile('dist/practice.html');
assert.equal(createHash('sha256').update(practice).digest('hex'), original, 'Practice differs from the dated ZIP');
const retired = /\bstak(?:e|es|ed|ing)\b|\busdc\b|walletconnect|localhost:8790|approve and join|\/api\/config|trade-setup/i;
for (const file of ['index.html', ...(await readdir('dist/assets')).filter(x => x.endsWith('.js')).map(x => 'assets/' + x)]) {
  const match = (await readFile('dist/' + file, 'utf8')).match(retired);
  assert(!match, file + ' contains retired flow ' + match?.[0]);
}

const server = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: false, open: false } });
let browser;
try {
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  await Promise.all([390, 1440].map(async (width, direction) => {
    const page = await browser.newPage({ viewport: { width, height: 850 }, hasTouch: width === 390 });
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (!r.ok()) errors.push(String(r.status()) + ' ' + r.url()); });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.protocol === 'data:' || (url.origin === origin && !url.pathname.startsWith('/api/'))) return route.continue();
      errors.push('Unexpected request to ' + url.origin + url.pathname);
      return route.abort();
    });
    await page.addInitScript(dir => {
      if (location.pathname === '/practice.html') Math.random = () => dir ? 0.9 : 0.1;
    }, direction);
    await page.goto(origin + '/claim');
    await page.locator('a[href="/table/"]').waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.doesNotMatch(await page.locator('body').innerText(), retired);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Landing overflow');
    for (const id of ['formats', 'how']) {
      await page.locator('nav a[href="#' + id + '"]').click();
      assert.equal(new URL(page.url()).hash, '#' + id);
      assert.equal(await page.locator('#' + id).count(), 1);
    }
    // Preserve regression coverage of the archived, direct-link demo.
    await page.goto(origin + '/practice.html');
    await page.locator('#mute').click();
    await page.locator('#play').click();
    for (const side of ['long', 'short']) {
      await page.locator('#' + side).waitFor({ timeout: 14000 });
      if (width === 390) await page.locator('#' + side).tap();
      else await page.keyboard.press(side === 'long' ? 'ArrowLeft' : 'ArrowRight');
      await page.locator('#result').waitFor({ timeout: 18000 });
      const won = (side === 'long') === Boolean(direction);
      assert.equal(await page.locator('#outcome').innerText(), won ? 'YOU WON' : 'YOU LOST');
      const score = await page.locator('#score').innerText();
      assert(score.includes(side.toUpperCase()) && score.includes(won ? '+4.20%' : '−4.20%'), score);
      console.log(width, score);
      if (side === 'long') await page.locator('#again').click();
    }
    await page.close();
  }));
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
