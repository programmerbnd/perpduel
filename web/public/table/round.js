// High Noon, local two-seat edition. paper.js is Frontier's unchanged paper.mjs.
import { START, LEVERS, initial, fill, mark } from './paper.js'
import { createPrices } from './prices.js'
export { LEVERS }

const TICK = 250
const ROUND = 30000
const COUNTDOWN = 3000

function seat(id, name, bot) {
  return { ...initial(), id, name, bot, ready: false, side: 0, entry: null, pnl: 0,
    traded: false, last: 0, lastSide: 0, lastTradeAt: -Infinity }
}

export function createRound({
  wall = Date.now, clock = () => performance.now(), random = Math.random,
  feed = createPrices({ wall }),
} = {}) {
  const player = seat('you', 'You', false)
  const bot = seat('doc', 'Doc', true)
  const q = {
    player, bot, seats: [player, bot], id: 0, cap: 2, duration: ROUND / 1000, name: 'High Noon',
    maxLeverage: 20, startBalance: START, coin: 'BTC', source: 'connecting',
    get feedStatus() { return this.source === 'simulated' ? 'practice' : this.source === 'live' ? 'live' : 'stale' },
    phase: 'idle', timeLeft: ROUND / 1000, get left() { return this.timeLeft },
    price: null, preview: [], before: [], history: [], trades: [], winners: [], outcome: null,
    revision: 0, ready, update, setLeverage, trade, destroy,
  }
  let now = clock(), deadline = 0, next = now
  const waitingSince = now
  let trend = 0, shift = 0, decision = 0, closed = false
  const fresh = () => Number.isFinite(feed.price) && feed.price > 0 &&
    wall() - feed.time <= 8000 && feed.time - wall() <= 1500

  // Use Frontier's practice walk with gentler swings at BTC scale. Never jump
  // back to a recovered quote in the middle of an already simulated contest.
  function walk(price) {
    if (shift-- <= 0) {
      trend = (random() - 0.5) * 0.00052
      shift = 5 + Math.floor(random() * 11)
    }
    return Math.max(0.01, +(price * (1 + trend + (random() + random() - 1) * 0.00064)).toFixed(2))
  }
  function simulate() {
    q.source = 'simulated'
    if (q.phase === 'live') return
    q.before = []
    q.preview = []
    // Synthetic opening anchor for browsers without any market access.
    let p = q.price || 45800
    for (let i = 0; i < 60; i++) q.preview.push(p = walk(p))
    q.price = p
    q.before = q.preview.slice()
  }

  function preRound() {
    if (fresh()) {
      if (q.source !== 'live') q.before = []
      q.source = 'live'
      q.price = feed.price
      q.preview = feed.preview
    } else if (q.source === 'live' || (q.source === 'connecting' && now - waitingSince >= 2500)) {
      simulate()
    }
    if (q.source === 'connecting') return
    if (now >= next) {
      if (q.source === 'simulated') {
        q.price = walk(q.price)
        q.preview.push(q.price)
        q.preview.shift()
      }
      q.before.push(q.price)
      if (q.before.length > 64) q.before.shift()
      next = now + TICK
    }
    q.history = [q.price]
  }

  function ready() {
    if (closed || q.phase === 'live' || q.phase === 'countdown') return false
    now = Math.max(now, clock())
    if (q.phase === 'result') {
      q.before = q.history.slice(-64)
      if (q.source === 'simulated') q.preview = q.history.slice(-60)
    }
    for (const v of q.seats) Object.assign(v, seat(v.id, v.name, v.bot), { leverage: player.leverage, ready: true })
    q.phase = 'countdown'
    q.timeLeft = COUNTDOWN / 1000
    deadline = now + COUNTDOWN
    next = now
    q.trades = []
    q.winners = []
    q.outcome = null
    preRound()
    q.revision++
    return true
  }

  function setLeverage(n) {
    if (closed || q.phase === 'live' || !LEVERS.includes(n)) return false
    player.leverage = bot.leverage = n
    q.revision++
    return true
  }

  function order(v, side, at) {
    if (v.last === q.history.length || !fill(q, v, side)) return false
    v.lastTradeAt = at
    v.lastSide = v.side
    q.revision++
    return true
  }

  function trade(side) {
    if (closed || q.phase !== 'live' || ![1, 0, -1].includes(side)) return false
    update(Math.max(now, clock()))
    if (q.phase !== 'live') return false
    return order(player, side, now)
  }

  function start() {
    q.phase = 'live'
    q.history = [q.price]
    next = deadline + TICK
    decision = deadline + 800 + random() * 1200
    deadline += ROUND
    q.revision++
  }

  function think(at) {
    if (bot.liquidated || at < decision || deadline - at < 1000) return
    // Doc follows the recent tape with occasional contrarian entries. He
    // doesn't see the next tick, the player's input or their return.
    const past = q.history[Math.max(0, q.history.length - 8)]
    const trend = Math.sign(q.price - past) || (random() < 0.5 ? -1 : 1)
    const side = random() < 0.28 ? -trend : trend
    if (!bot.side) order(bot, side, at)
    else if (bot.pnl > 0 && random() < 0.45) order(bot, 0, at)
    else if (side !== bot.side && (bot.pnl < -0.15 || random() < 0.55)) order(bot, side, at)
    decision = at + (bot.side ? 3500 + random() * 4000 : 1250 + random() * 2000)
  }

  function finish() {
    q.phase = 'result'
    q.timeLeft = 0
    for (const v of q.seats) {
      fill(q, v, 0)
      v.pnl = +v.pnl.toFixed(6)
      v.ready = false
    }
    const eligible = q.seats.filter(v => v.traded && !v.liquidated)
    const top = Math.max(...eligible.map(v => v.pnl))
    q.winners = eligible.filter(v => v.pnl === top).map(v => v.id)
    q.outcome = q.winners.length !== 1 ? 'draw' : q.winners[0] === player.id ? 'win' : 'loss'
    q.revision++
  }

  function update(ms = clock()) {
    if (closed || !Number.isFinite(ms) || ms < now) return
    now = ms
    if (q.phase === 'result') return
    if (q.phase !== 'live' || q.source !== 'simulated') feed.update()
    if (q.phase !== 'live') {
      if (now >= next || (q.source !== 'live' && fresh()) || (q.phase === 'countdown' && now >= deadline)) {
        preRound()
        q.revision++
        if (q.source === 'connecting') next = now + TICK
      }
      if (q.phase === 'idle') return
      if (now >= deadline) start()
    }
    const left = Math.max(0, Math.ceil((deadline - now) / 1000))
    if (q.timeLeft !== left) {
      q.timeLeft = left
      q.revision++
    }
    if (q.phase !== 'live') return
    if (q.source === 'live' && !fresh()) {
      simulate()
      q.revision++
    }
    while (next <= Math.min(now, deadline)) {
      q.price = q.source === 'live' ? feed.price : walk(q.price)
      q.history.push(q.price)
      for (const v of q.seats) mark(q, v)
      think(next)
      next += TICK
      q.revision++
    }
    if (now >= deadline) finish()
  }
  function destroy() {
    if (closed) return
    closed = true
    feed.destroy()
  }

  update(now)
  return q
}
