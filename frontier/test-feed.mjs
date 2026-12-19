import { createFeed } from './feed.mjs'
import { EventEmitter } from 'node:events'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'

let socket,
  time = Date.now(),
  requests = 0,
  offline = false
class MockSocket extends EventEmitter {
  constructor(url) {
    super()
    assert.equal(url, 'wss://api.hyperliquid.xyz/ws')
    socket = this
  }
  send(data) {
    assert.equal(JSON.parse(data).subscription.type, 'bbo')
  }
  terminate() {
    this.emit('close')
  }
}
const fetcher = async (url, opts) => {
  assert.equal(url, 'https://api.hyperliquid.xyz/info')
  if (offline) throw new Error('offline')
  const query = JSON.parse(opts.body)
  requests++
  return {
    ok: true,
    json: async () =>
      query.type === 'candleSnapshot'
        ? [
            { s: 'BTC', i: '1m', t: time, c: '100' },
            { s: 'ETH', i: '1m', t: time, c: '333' },
            { s: 'BTC', i: '1m', t: time - 60000, c: '99' },
          ]
        : [
            {
              universe: [
                { name: 'BTC', maxLeverage: 40 },
                { name: 'ETH', isDelisted: true, maxLeverage: 20 },
              ],
            },
            Array(2).fill({ prevDayPx: '80', midPx: '100', dayNtlVlm: '4200000' }),
          ],
  }
}
const feed = createFeed({ Socket: MockSocket, fetcher, now: () => time })
feed.start()
socket.emit('open')
await wait(0)
assert.deepEqual(feed.snapshot(), [
  { coin: 'BTC', price: 100, ts: time, maxLeverage: 40, change: 25, volume: 4200000 },
])
const quote = (bid, ask, t) =>
  socket.emit(
    'message',
    JSON.stringify({ channel: 'bbo', data: { coin: 'BTC', time: t, bbo: [{ px: bid }, { px: ask }] } }),
  )
time += 500
quote('110', '112', time)
quote(10, 20, time - 100)
quote(120, 90, time)
quote(0, 110, time)
assert.equal(feed.snapshot()[0].price, 111)
const pair = await Promise.all([feed.history('BTC'), feed.history('BTC')])
assert.deepEqual(pair, [
  [99, 100],
  [99, 100],
])
assert.deepEqual(await feed.history('unsupported'), [])
assert.equal(requests, 2)
offline = true
time += 11000
await wait(320)
assert.equal(time - feed.snapshot()[0].ts, 11000)
feed.stop()
assert.deepEqual(feed.snapshot(), [])
console.log('Hyperliquid feed: validated BBO, REST fallback, stale quotes, delist and candle cache passed')
