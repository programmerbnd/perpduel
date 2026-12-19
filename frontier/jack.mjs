// Silver Ace. A table and its practice balances live in a single lobby.
// No client-supplied cards, clocks, prices, balances, or outcomes.
import { randomInt } from 'node:crypto'

const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
const cards = [...'SHDC'].flatMap((suit) => ranks.map((rank) => rank + suit))
const minimum = 10
function value(hand) {
  let total = 0,
    ace = false
  for (const card of hand) {
    const rank = card.slice(0, -1)
    if (rank === 'A') {
      total++
      ace = true
    } else total += Number(rank) || 10
  }
  return total + (ace && total <= 11 ? 10 : 0)
}

export function makeJack(push, { clock = Date.now, pick = randomInt } = {}) {
  const accounts = new Map(),
    seats = new Map()
  function reserve(id, name, requested) {
    const current = seats.get(id)
    if (current && requested == null) return current
    const hand = players.find((p) => p.id === id)
    const options = requested === 27 ? [6, 5, 7] : requested === 28 ? [9, 8, 10] : [0, 4, 2, 1, 3]
    if (hand && !options.includes(hand.seat)) return null
    const chair = options.find(
      (i) =>
        (!hand || hand.seat === i) &&
        ![...seats.values(), ...players].some((s) => s.seat === i && s.id !== id),
    )
    if (chair == null) return null
    seats.set(id, { id, name, seat: chair })
    return seats.get(id)
  }

  let phase = 'open',
    round = 1,
    until = 0,
    price = 100,
    turn = null
  let players = [],
    dealer = [],
    deck = []
  function wallet(id) {
    if (!accounts.has(id)) accounts.set(id, { bank: 500, refillAt: 0 })
    return accounts.get(id)
  }
  function state(id) {
    const visible = phase === 'play' ? dealer.slice(0, 1) : dealer.slice()
    return {
      me: id,
      seats: [...seats.values()],
      phase,
      round,
      until,
      turn,
      price,
      ...wallet(id),
      total: value(visible),
      dealer: phase === 'play' ? [...visible, '?'] : visible,
      players: players.map((p) => ({ ...p, cards: p.cards.slice(), total: value(p.cards) })),
    }
  }

  // Random draws without replacement. The round's market tick is independent.
  const draw = () => deck.splice(pick(deck.length), 1)[0]
  function deal(now) {
    phase = 'play'
    deck = cards.slice()
    for (let i = 0; i < 2; i++) {
      for (const p of players) p.cards.push(draw())
      dealer.push(draw())
    }
    const natural = value(dealer) === 21
    for (const p of players) {
      p.status = value(p.cards) === 21 ? 'Blackjack' : natural ? 'Stand' : 'Playing'
    }
    advance(now)
  }

  function advance(now) {
    const next = players.find((p) => p.status === 'Playing')
    if (next) {
      turn = next.id
      until = now + 15000
      return
    }
    phase = 'result'
    turn = null
    until = now + 7000
    while (value(dealer) < 17) dealer.push(draw())
    const house = value(dealer),
      houseNatural = house === 21 && dealer.length === 2
    price = pick(2) ? 101 : 99
    for (const p of players) {
      const score = value(p.cards)
      if (score > 21) p.status = 'Bust'
      else if (houseNatural) p.status = p.status === 'Blackjack' ? 'Push' : 'Loss'
      else if (p.status !== 'Blackjack') {
        p.status = house > 21 || score > house ? 'Win' : house === score ? 'Push' : 'Loss'
      }
      const factor = { Blackjack: 1.5, Win: 1, Push: 0, Loss: -1, Bust: -1 }[p.status]
      const account = wallet(p.id)
      const market = (price - 100) * (p.side === 'long' ? 1 : -1) * (p.bet / 5)
      const balance = account.bank + p.bet
      p.net = Math.max(-balance, factor * p.bet + market)
      account.bank = balance + p.net
      account.refillAt = account.bank < minimum ? now + 30000 : 0
    }
  }

  function tick(now = clock()) {
    if (!until || now < until) return
    if (phase === 'open') deal(now)
    else if (phase === 'play') {
      players.find((p) => p.id === turn).status = 'Stand'
      advance(now)
    } else {
      round++
      players = []
      dealer = []
      phase = 'open'
      price = 100
      until = 0
    }
    push()
  }

  function leave(id) {
    const now = clock()
    tick(now)
    const p = players.find((p) => p.id === id)
    const stood = seats.delete(id)
    if (!p || phase === 'result') {
      if (stood) push()
      return
    }
    if (phase === 'open') {
      wallet(id).bank += p.bet
      players = players.filter((q) => q !== p)
      if (!players.length) until = 0
    } else if (p.status === 'Playing') {
      p.status = 'Stand'
      if (turn === id) advance(now)
    }
    push()
  }

  function input(id, name, msg) {
    const now = clock()
    tick(now)
    const account = wallet(id),
      player = players.find((p) => p.id === id)
    const { action, bet, side } = msg
    if (action === 'leave') {
      leave(id)
      return
    }
    if (action === 'seat') {
      if (!reserve(id, name, msg.station ?? 26)) return 'All seats are taken. Wait for a free chair.'
      push()
      return
    }
    if (action === 'refill') {
      if (player || account.bank >= minimum || !account.refillAt || now < account.refillAt)
        return 'Refills unlock 30 seconds after dropping below 10 chips.'
      account.bank += 100
      account.refillAt = 0
    } else if (action === 'bet') {
      if (phase !== 'open' || players.length >= 5) return 'Wait for the next deal.'
      if (player) return 'Already seated.'
      if (![10, 20, 50, 100].includes(bet) || !['long', 'short'].includes(side))
        return 'Choose a bet and position.'
      if (bet > account.bank) return 'Not enough chips.'
      const place = reserve(id, name)
      if (!place || place.seat >= 5) return 'Take an open blackjack seat first.'
      account.bank -= bet
      players.push({ id, name, seat: place.seat, bet, side, cards: [], status: 'Ready', net: 0 })
      if (!until) until = now + 7000
      if (players.length === 5) deal(now)
    } else {
      if (phase !== 'play' || turn !== id || !player) return 'Wait for your turn.'
      if (action === 'stand') player.status = 'Stand'
      else if (action === 'hit' || action === 'double') {
        if (action === 'double') {
          if (player.cards.length !== 2 || account.bank < player.bet) return 'Cannot double this hand.'
          account.bank -= player.bet
          player.bet *= 2
          player.status = 'Double'
        }
        player.cards.push(draw())
        const score = value(player.cards)
        if (score > 21) player.status = 'Bust'
        else if (score === 21) player.status = 'Stand'
      } else return 'Unknown action.'
      advance(now)
    }
    push()
  }
  return { state, input, leave, tick, chair: (id) => seats.get(id)?.seat }
}
