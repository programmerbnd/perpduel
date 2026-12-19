// Read-only BTC perpetual quotes. Poll one book at a time. Never send player data.
const endpoint = 'https://api.hyperliquid.xyz/info'
const positive = (p) => ['number', 'string'].includes(typeof p) && Number.isFinite(+p) && +p > 0

export function midpoint(book, now) {
  const bid = book?.levels?.[0]?.[0]?.px
  const ask = book?.levels?.[1]?.[0]?.px
  if (book?.coin !== 'BTC' || !Number.isSafeInteger(book.time) ||
      now - book.time > 6500 || book.time - now > 1500 ||
      !positive(bid) || !positive(ask) || +bid > +ask) return null
  return +bid / 2 + +ask / 2
}

export function createPrices({ fetcher = globalThis.fetch, wall = Date.now } = {}) {
  let closed = false, pending = false, retry = 0, previewAt = 0, failures = 0
  const requests = new Set()
  const feed = { price: null, time: 0, preview: [], update, destroy }

  async function read(body) {
    const controller = new AbortController()
    requests.add(controller)
    const timer = setTimeout(() => controller.abort(), 3500)
    try {
      const response = await fetcher(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      if (!response.ok) throw Error('Public data unavailable')
      return await response.json()
    } finally {
      clearTimeout(timer)
      requests.delete(controller)
    }
  }

  async function preview(endTime) {
    try {
      const rows = await read({ type: 'candleSnapshot',
        req: { coin: 'BTC', interval: '1m', startTime: endTime - 3600000, endTime } })
      if (closed || !Array.isArray(rows)) return
      const closes = new Map()
      for (const row of rows) {
        if (row?.s === 'BTC' && row.i === '1m' && Number.isSafeInteger(row.t) &&
            row.t >= endTime - 3660000 && row.t <= endTime && positive(row.c)) closes.set(row.t, +row.c)
      }
      feed.preview = [...closes].sort(([a], [b]) => a - b).slice(-60).map(([, p]) => p)
    } catch {
      // Missing preview candles do not change the current BTC quote.
    }
  }

  async function update() {
    const now = wall()
    if (closed || pending || now < retry) return
    pending = true
    retry = now + 1000
    try {
      const book = await read({ type: 'l2Book', coin: 'BTC' })
      if (closed) return
      const price = midpoint(book, wall())
      if (!price || book.time < feed.time) throw Error('Invalid or delayed quote')
      feed.price = price
      feed.time = book.time
      failures = 0
      if (now >= previewAt) {
        previewAt = now + 60000
        void preview(now)
      }
    } catch {
      retry = wall() + Math.min(30000, 1500 * 2 ** Math.min(failures++, 5))
    } finally {
      pending = false
    }
  }

  function destroy() {
    closed = true
    for (const request of requests) request.abort()
  }
  return feed
}
