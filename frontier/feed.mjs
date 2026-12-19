// Hyperliquid mainnet public perp markets. No wallets, signatures or exchange routes.
// REST supplies universe order, leverage caps, 24h context and fallback mids.
// WS bbo supplies exchange-timestamped, two-sided quotes between REST snapshots.
import WebSocket from 'ws'

export const COINS = Object.freeze(
  'BTC ETH SOL HYPE DOGE XRP SUI LINK AVAX BNB ADA LTC BCH AAVE DOT NEAR TRX UNI'.split(' '),
)
const endpoint = 'https://api.hyperliquid.xyz/info'
const stream = 'wss://api.hyperliquid.xyz/ws'
function positive(n) {
  if (typeof n !== 'number' && typeof n !== 'string') return false
  return Number.isFinite(+n) && +n > 0
}

export function createFeed({ onChange, fetcher = fetch, Socket = WebSocket, now = Date.now } = {}) {
  const rows = new Map(),
    previews = new Map(),
    inflight = new Map()
  let timer,
    socket,
    generation = 0,
    failCount = 0,
    nextSocket = 0,
    nextRest = 0,
    loading = false
  let quietSince = 0,
    changed = false
  let controller
  const snapshot = () =>
    COINS.flatMap((coin) => {
      const row = rows.get(coin)
      if (!row || !row.ts) return []
      const { price, ts, maxLeverage, prev, volume } = row
      return [{ coin, price, ts, maxLeverage, change: (price / prev - 1) * 100, volume }]
    })
  async function request(body) {
    const start = now()
    const kill = new AbortController()
    const halt = () => kill.abort()
    const stopSignal = controller?.signal
    stopSignal?.addEventListener('abort', halt, { once: true })
    const timeout = setTimeout(halt, 5500)
    try {
      const reply = await fetcher(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: kill.signal,
        cache: 'no-store',
      })
      if (!reply.ok) throw Error('Hyperliquid ' + reply.status)
      const data = await reply.json()
      const date = Date.parse(reply.headers?.get('date'))
      if (now() - start > 5500 || (Number.isFinite(date) && Math.abs(now() - date) > 8000))
        throw Error('Delayed market response')
      return { start, data }
    } finally {
      stopSignal?.removeEventListener('abort', halt)
      clearTimeout(timeout)
    }
  }

  function quote(row, price, ts) {
    if (
      !positive(price) ||
      !Number.isSafeInteger(ts) ||
      ts < row.ts ||
      now() - ts > 6500 ||
      ts - now() > 1500
    )
      return
    row.price = +price
    row.ts = ts
    changed = true
  }

  async function refresh(epoch) {
    loading = true
    try {
      const { data, start } = await request({ type: 'metaAndAssetCtxs' })
      if (epoch !== generation) return
      const [meta, ctxs] = data
      if (
        !Array.isArray(meta?.universe) ||
        !Array.isArray(ctxs) ||
        !ctxs.length ||
        ctxs.length !== meta.universe.length
      )
        throw Error('Bad asset universe')
      const latest = new Set()
      for (const [i, asset] of meta.universe.entries()) {
        const coin = asset?.name
        if (!COINS.includes(coin) || asset.isDelisted) continue
        const ctx = ctxs[i]
        if (
          !positive(ctx?.prevDayPx) ||
          !Number.isSafeInteger(asset.maxLeverage) ||
          asset.maxLeverage < 1 ||
          !Number.isFinite(+ctx.dayNtlVlm) ||
          ctx.dayNtlVlm == null ||
          +ctx.dayNtlVlm < 0
        )
          continue
        const row = rows.get(coin) ?? { ts: 0 }
        row.prev = +ctx.prevDayPx
        row.volume = +ctx.dayNtlVlm
        row.maxLeverage = asset.maxLeverage
        latest.add(coin)
        rows.set(coin, row)
        // Never overwrite BBO updates which arrived while the request was pending.
        if (start > row.ts) quote(row, ctx.midPx, start)
      }
      for (const coin of rows.keys()) if (!latest.has(coin)) rows.delete(coin)
      changed = true
      nextRest = now() + 3000
    } catch {
      // Keep timestamps untouched. Consumers can immediately age out stale prices.
      if (generation === epoch) nextRest = now() + 3500
    } finally {
      if (generation === epoch) loading = false
    }
  }

  function connect() {
    let ws
    try {
      ws = new Socket(stream, { handshakeTimeout: 7000, perMessageDeflate: false })
    } catch {
      nextSocket = now() + 5000
      return
    }
    socket = ws
    quietSince = now()
    ws.on('open', () => {
      if (socket !== ws) return
      for (const coin of COINS)
        ws.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'bbo', coin } }))
    })
    ws.on('message', (raw) => {
      if (ws !== socket) return
      let msg
      try {
        msg = JSON.parse(String(raw))
      } catch {
        return
      }
      if (msg?.channel !== 'bbo') return
      const { coin, time, bbo } = msg.data ?? {}
      const bid = bbo?.[0]?.px,
        ask = bbo?.[1]?.px
      if (
        !COINS.includes(coin) ||
        !positive(bid) ||
        !positive(ask) ||
        +bid > +ask ||
        !Number.isSafeInteger(time) ||
        Math.abs(now() - time) > 6500
      )
        return
      quietSince = now()
      failCount = 0
      if (rows.has(coin)) quote(rows.get(coin), (+bid + +ask) / 2, time)
    })
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      if (ws !== socket) return
      socket = null
      nextSocket = now() + Math.min(30000, 1000 * 2 ** failCount++)
    })
  }

  let lastContext = 0
  function pulse() {
    const t = now()
    if (!socket && t >= nextSocket) connect()
    if (socket && t - quietSince > 12000) socket.terminate()
    const fallingBehind = !rows.size || [...rows.values()].some((row) => t - row.ts > 3000)
    if (!loading && t >= nextRest && (fallingBehind || t - lastContext >= 30000)) {
      lastContext = t
      void refresh(generation)
    }
    if (changed) {
      changed = false
      onChange?.(snapshot())
    }
  }
  function start() {
    if (timer) return
    controller = new AbortController()
    timer = setInterval(pulse, 250)
    timer.unref?.()
    pulse()
  }
  function stop() {
    generation++
    clearInterval(timer)
    timer = null
    controller?.abort()
    controller = null
    const prior = socket
    socket = null
    prior?.terminate()
    loading = changed = false
    nextRest = nextSocket = lastContext = failCount = 0
    rows.clear()
    previews.clear()
    inflight.clear()
  }

  async function history(coin) {
    if (!COINS.includes(coin)) return []
    const cached = previews.get(coin)
    if (cached && cached.until > now()) return cached.values.slice()
    if (inflight.has(coin)) return (await inflight.get(coin)).slice()
    const epoch = generation,
      endTime = now()
    const job = (async () => {
      let values = []
      try {
        const { data } = await request({
          type: 'candleSnapshot',
          req: { coin, interval: '1m', startTime: endTime - 3600000, endTime },
        })
        const map = new Map()
        for (const row of data) {
          if (
            row?.s === coin &&
            row.i === '1m' &&
            Number.isSafeInteger(row.t) &&
            row.t >= endTime - 3660000 &&
            row.t <= endTime &&
            positive(row.c)
          )
            map.set(row.t, +row.c)
        }
        values = [...map]
          .sort(([a], [b]) => a - b)
          .slice(-60)
          .map(([, price]) => price)
      } catch {}
      if (epoch !== generation) return []
      previews.set(coin, { values, until: now() + (values.length ? 20000 : 5000) })
      inflight.delete(coin)
      return values
    })()
    inflight.set(coin, job)
    return (await job).slice()
  }
  return { start, stop, snapshot, history }
}
