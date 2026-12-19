import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRound, LEVERS } from '../../web/public/table/round.js'
import { createPrices, midpoint } from '../../web/public/table/prices.js'

function fixture(price = 50000) {
  let t = 0
  const clock = () => t
  const feed = { price, time: t, preview: [], update() {}, destroy() { this.closed = true } }
  const q = createRound({ feed, wall: clock, clock, random: () => 0.6 })
  function advance(ms, value = feed.price, fresh = true) {
    t = ms
    if (fresh) Object.assign(feed, { time: t, price: value })
    q.update(t)
  }
  return { q, feed, advance }
}

test('static engine is identical to Frontier paper accounting', () => {
  const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
  assert.equal(read('../../web/public/table/paper.js'), read('../paper.mjs'))
})

test('High Noon locks shared leverage at the bell, rejects duplicate fills and charges both legs', () => {
  const { q, advance } = fixture()
  assert.equal(q.phase, 'idle')
  assert.equal(q.trade(1), false)
  assert.equal(q.setLeverage(4), false)
  for (const lever of LEVERS) assert.ok(q.setLeverage(lever))
  assert.ok(q.ready())
  assert.equal(q.ready(), false)
  assert.equal(q.timeLeft, 3)
  advance(2999)
  assert.equal(q.phase, 'countdown')
  assert.ok(q.setLeverage(10))
  advance(3000)
  assert.equal(q.left, 30)
  assert.equal(q.phase, 'live')
  assert.equal(q.bot.leverage, 10)
  assert.equal(q.setLeverage(3), false)
  assert.equal(q.trade(2), false)
  assert.ok(q.trade(1))
  assert.equal(q.player.equity, 997)
  assert.equal(q.trade(-1), false)
  advance(3250, 50500)
  assert.equal(q.player.equity, 1097)
  assert.ok(q.trade(0))
  assert.ok(Math.abs(q.player.fees - 6.03) < 1e-8)
  assert.equal(q.player.equity, 1093.97)
  advance(33000)
  assert.equal(q.phase, 'result')
  assert.equal(q.player.pnl, 9.397)
  assert.equal(q.outcome, 'win')
  assert.ok(q.bot.traded)
  assert.equal(q.bot.side, 0)
  assert.equal(q.history.length, 121)
  assert.equal(q.trade(-1), false)
  assert.ok(q.ready())
  assert.equal(q.player.equity, 1000)
  assert.equal(q.bot.equity, 1000)
  assert.equal(q.outcome, null)
  assert.deepEqual(q.trades, [])
  assert.equal(q.bot.lastTradeAt, -Infinity)
})

test('untraded or liquidated seats cannot win, matching returns draw', () => {
  for (const kind of ['idle', 'liquidated', 'same']) {
    const { q, advance } = fixture()
    q.setLeverage(20)
    q.ready()
    advance(3000)
    if (kind !== 'idle') q.trade(1)
    advance(5000)
    assert.equal(q.bot.side, 1)
    if (kind === 'liquidated') {
      advance(5250, 47000)
      assert.ok(q.player.liquidated)
      assert.equal(q.trade(-1), false)
      assert.deepEqual(q.winners, [])
    }
    advance(33000)
    assert.equal(q.outcome, kind === 'idle' ? 'loss' : 'draw')
    assert.equal(q.winners.length, kind === 'same' ? 2 : kind === 'idle' ? 1 : 0)
  }
})

test('a reversal closes the prior size before sizing the new leg, with one trade per price tick', () => {
  const { q, advance } = fixture()
  q.ready()
  advance(3000)
  q.trade(-1)
  advance(3250, 49500)
  assert.ok(q.trade(1))
  const afterClose = 1000 - 0.3 + 10 - 0.297
  assert.ok(Math.abs(q.player.size - afterClose / 49500) < 1e-12)
  assert.ok(Math.abs(q.player.cash - afterClose * 0.9997) < 1e-9)
  assert.equal(q.trade(0), false)
  advance(33000, 49000)
  assert.equal(q.player.side, 0)
  assert.equal(q.trade(-1), false)
})

test('destroy cancels a pending public request and prevents new polls', async () => {
  let count = 0, aborted = false
  const feed = createPrices({ fetcher: (url, init) => new Promise((resolve, reject) => {
    count++
    init.signal.addEventListener('abort', () => {
      aborted = true
      reject(new Error('aborted'))
    })
  }) })
  const pending = feed.update()
  feed.destroy()
  await pending
  await feed.update()
  assert.equal(count, 1)
  assert.equal(aborted, true)
  assert.equal(feed.price, null)
})

test('feed loss never splices recovered prices into simulated play', () => {
  const { q, feed, advance } = fixture()
  q.ready()
  advance(3000)
  advance(11001, null, false)
  assert.equal(q.source, 'simulated')
  assert.equal(q.feedStatus, 'practice')
  advance(33000, 100000)
  assert.equal(q.source, 'simulated')
  assert.ok(q.price < 60000)
  q.ready()
  assert.equal(q.source, 'live')
  assert.equal(q.price, 100000)
  assert.ok(q.before.every(p => p === 100000))
  q.destroy()
  advance(39000)
  assert.ok(feed.closed)
  assert.equal(q.phase, 'countdown')
})

test('cold start offline has an explicitly simulated preview and a playable round', () => {
  const { q, advance } = fixture(null)
  assert.equal(q.source, 'connecting')
  q.ready()
  advance(2500)
  assert.equal(q.source, 'simulated')
  assert.equal(q.preview.length, 60)
  advance(3000)
  assert.ok(q.trade(-1))
  advance(33000)
  assert.equal(q.phase, 'result')
  assert.ok(q.history.every(p => Number.isFinite(p) && p > 0))
})

test('BTC two-sided quotes reject stale, future, crossed, invalid or other-coin input', () => {
  const book = { time: 10000, coin: 'BTC', levels: [[{ px: '40' }], [{ px: '42' }]] }
  assert.equal(midpoint(book, 10000), 41)
  for (const patch of [{ time: 0 }, { time: 12000 }, { coin: 'ETH' }, { levels: [] },
    { levels: [[{ px: '43' }], [{ px: '42' }]] }, { levels: [[{ px: null }], [{ px: '42' }]] }])
    assert.equal(midpoint({ ...book, ...patch }, 10000), null)
})

test('read-only browser request paths, preview filtering, throttling and cleanup', async () => {
  const calls = []
  const time = 3900000
  const feed = createPrices({ wall: () => time, fetcher: async (url, init) => {
    calls.push({ url, init })
    const body = JSON.parse(init.body)
    const data = body.type === 'l2Book'
      ? { time, coin: 'BTC', levels: [[{ px: 50000 }], [{ px: 50001 }]] }
      : [2, 1, 1].map(n => ({ i: '1m', s: 'BTC', c: n, t: time - 600000 + n * 60000 }))
    return { ok: true, json: async () => data }
  } })
  await feed.update()
  await feed.update()
  await new Promise(resolve => setImmediate(resolve))
  feed.destroy()
  assert.equal(feed.price, 50000.5)
  assert.deepEqual(feed.preview, [1, 2])
  assert.deepEqual(calls.map(c => JSON.parse(c.init.body).type), ['l2Book', 'candleSnapshot'])
  for (const { url, init } of calls) {
    assert.equal(url, 'https://api.hyperliquid.xyz/info')
    assert.equal(init.credentials, 'omit')
  }
})
