// The shared lobby owns seats, invitations, countdowns, reconnection and XP.
// This module owns the two party tables. No private deck or aiming data is
// passed through the public snapshots.
import { randomInt } from 'node:crypto'

export const partySpecs = [
  ['Cup Pong', 8, 2],
  ['Ride the Bus', 6, 8],
]
const centers = [
  [0.5, 0.31],
  [0.4, 0.21],
  [0.6, 0.21],
  [0.3, 0.11],
  [0.5, 0.11],
  [0.7, 0.11],
]
const rounds = 7,
  throws = 24,
  flight = 850,
  follow = 650
const fullRack = () => Array(6).fill(true)
const pick = (list) => list[randomInt(list.length)]
const scatter = () => randomInt(-10000, 10001) / 10000

export function resetParty(g) {
  g.party = null
  g.history = []
}
export function partyState(g, viewer) {
  const { id, name, duration, phase, cap, winners, history } = g
  const p = g.party || {},
    now = Date.now()
  const left = Math.max(0, Math.ceil((g.deadline - now) / 1000))
  const seats = g.seats.map((v) => {
    const { id, name, team, ready, bot } = v
    const player = { id, name, team, ready, bot, points: v.points || 0 }
    if (g.id === 4) return { ...player, cups: v.cups || fullRack() }
    const guess = p.reveal || viewer === v.id ? v.guess : null
    return { ...player, guess: guess || null, picked: !!v.guess, correct: v.correct ?? null }
  })
  const state = { id, name, duration, phase, cap, left, winners, history, seats, now }
  if (id === 4)
    return { ...state, turn: p.turn ?? null, shot: p.shot ?? null, shotNo: p.shotNo || 0, maxShots: throws }
  return {
    ...state,
    card: history.at(-1) || null,
    prev: history.at(-2) || null,
    round: p.round || 1,
    total: rounds,
    reveal: !!p.reveal,
  }
}
function openTurn(g, v, now) {
  g.party.turn = v.id
  g.party.shot = null
  g.party.botAt = now + randomInt(1250, 2300)
  g.deadline = now + g.duration * 1000
}
function nextGuess(g, now) {
  const p = g.party
  p.round++
  p.reveal = false
  for (const v of g.seats) {
    v.guess = null
    v.correct = null
  }
  p.botAt = now + randomInt(900, 2300)
  g.deadline = now + g.duration * 1000
}
export function startParty(g, now) {
  resetParty(g)
  g.phase = 'live'
  g.party = { lastLeft: -1 }
  for (const v of g.seats) {
    v.points = 0
    v.played = false
  }
  if (g.id === 4) {
    for (const v of g.seats) v.cups = fullRack()
    g.party.shotNo = 0
    openTurn(g, g.seats[0], now)
  } else {
    const deck = Array.from({ length: 52 }, (_, i) => ({ rank: (i % 13) + 2, suit: Math.floor(i / 13) }))
    for (let i = deck.length - 1; i > 0; i--) {
      const k = randomInt(i + 1),
        v = deck[k]
      deck[k] = deck[i]
      deck[i] = v
    }
    Object.assign(g.party, { deck, round: 0 })
    g.history.push(deck.pop())
    nextGuess(g, now)
  }
}
function reveal(g, now) {
  const p = g.party,
    prev = g.history.at(-1),
    card = p.deck.pop()
  g.history.push(card)
  p.reveal = true
  g.deadline = now + 2500
  const answer = card.rank > prev.rank ? 'higher' : card.rank < prev.rank ? 'lower' : null
  for (const v of g.seats) {
    v.correct = answer && v.guess ? v.guess === answer : null
    if (v.correct) v.points++
  }
}
function launch(g, v, x, y, now) {
  const p = g.party
  const rival = g.seats.find((w) => w !== v)
  if (!rival || p.turn !== v.id || p.shot) return false
  const drift = v.bot ? 0.116 : 0.04
  // Fixed-time ballistic arc. Resolve the crossing at rim height in physical
  // units (the table is 1.8 times as long as it is wide).
  const time = flight / 1000
  const vx = (x - 0.5 + scatter() * drift) / time,
    vz = ((y - 0.96) * 1.8 + scatter() * drift) / time
  const vy = (9.81 * time) / 2
  const crossing = (2 * vy) / 9.81
  x = Math.max(0, Math.min(1, 0.5 + vx * crossing))
  y = Math.max(0, Math.min(1, 0.96 + (vz * crossing) / 1.8))
  const hit = centers.findIndex(([cx, cy], i) => rival.cups[i] && Math.hypot(cx - x, 1.8 * (cy - y)) < 0.087)
  p.shot = { id: ++p.shotNo, by: v.id, x, y, start: now, hit }
  p.impacted = false
  g.deadline = now + flight + follow
  v.played = true
  return true
}
export function partyInput(g, id, m, now) {
  if (g.phase !== 'live' || now >= g.deadline) return false
  const v = g.seats.find((v) => v.id === id)
  if (!v || v.bot) return false
  if (g.id === 4 && m.t === 'toss' && [m.x, m.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) {
    return launch(g, v, m.x, m.y, now)
  }
  if (g.id === 5 && m.t === 'guess' && !g.party.reveal && !v.guess && ['higher', 'lower'].includes(m.guess)) {
    v.guess = m.guess
    v.played = true
    return true
  }
  return false
}
function end(g) {
  const eligible = g.seats.filter((v) => v.played)
  const best = Math.max(...eligible.map((v) => v.points))
  g.winners = eligible.filter((v) => v.points === best).map((v) => v.id)
  g.phase = 'result'
  g.deadline = 0
  g.party.turn = null
  g.party.shot = null
  for (const v of g.seats) v.ready = false
  return true
}
function pong(g, now) {
  const p = g.party,
    v = g.seats.find((v) => v.id === p.turn),
    rival = g.seats.find((w) => w !== v)
  if (!v || !rival) return end(g)
  if (p.shot) {
    if (!p.impacted && now >= p.shot.start + flight) {
      p.impacted = true
      if (p.shot.hit !== -1) {
        rival.cups[p.shot.hit] = false
        v.points++
      }
      return true
    }
    if (now < g.deadline) return false
    if (v.points === 6 || p.shotNo >= throws) return end(g)
    openTurn(g, rival, now)
    return true
  }
  if (now >= g.deadline) {
    if (++p.shotNo >= throws) return end(g)
    openTurn(g, rival, now)
    return true
  }
  if (v.bot && now >= p.botAt) {
    const [x, y] = pick(centers.filter((_, i) => rival.cups[i]))
    return launch(g, v, x, y, now)
  }
  return false
}
function cards(g, now) {
  const p = g.party
  if (now >= g.deadline) {
    if (!p.reveal) reveal(g, now)
    else if (p.round === rounds) return end(g)
    else nextGuess(g, now)
    return true
  }
  if (!p.reveal && now >= p.botAt) {
    const bot = g.seats.find((v) => v.bot)
    if (bot && !bot.guess) {
      const rank = g.history.at(-1).rank
      bot.guess = rank === 8 || randomInt(5) === 0 ? pick(['higher', 'lower']) : rank < 8 ? 'higher' : 'lower'
      bot.played = true
      return true
    }
  }
  return false
}
export function tickParty(g, now) {
  const changed = g.id === 4 ? pong(g, now) : cards(g, now)
  const left = Math.ceil((g.deadline - now) / 1000)
  if (changed || g.party.lastLeft !== left) {
    g.party.lastLeft = left
    return true
  }
  return false
}
