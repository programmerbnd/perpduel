import assert from 'node:assert/strict'
import { makeJack } from './jack.mjs'

// Script exact draws in tests only, preserving the production deck and scoring.
function table() {
  let now = 100000,
    events = 0,
    picks = [],
    market = 1
  const prep = (sequence, direction = 1) => {
    market = direction
    const deck = [...'SHDC'].flatMap((s) => 'A 2 3 4 5 6 7 8 9 10 J Q K'.split(' ').map((r) => r + s))
    picks = sequence.split(' ').map((card) => {
      const i = deck.indexOf(card)
      assert.ok(i >= 0)
      deck.splice(i, 1)
      return i
    })
  }
  const api = makeJack(() => events++, {
    clock: () => now,
    pick: (n) => {
      if (n === 2) return market
      assert.ok(picks.length, 'unexpected draw')
      return picks.shift()
    },
  })
  const act = (id, action, bet = 100, side = 'long') => api.input(id, id, { action, bet, side })
  const wait = (ms) => {
    now += ms
    api.tick(now)
  }
  return { ...api, act, prep, wait, events: () => events }
}

{
  const { act, prep, state, leave, wait, events } = table()
  assert.ok(act('a', 'bet', -100))
  assert.ok(act('a', 'bet', 10, 'up'))
  assert.ok(act('a', 'refill'))
  assert.equal(events(), 0)
  act('a', 'bet')
  assert.ok(act('a', 'bet'))
  assert.equal(state('a').bank, 400)
  leave('a')
  leave('a')
  assert.equal(state('a').bank, 500)
  assert.equal(state('a').until, 0)
  prep('5H 10D AS 6C 9C 6S KD')
  act('a', 'bet')
  act('b', 'bet', 50, 'short')
  wait(7000)
  assert.deepEqual(state('b').dealer, ['AS', '?'])
  assert.equal(state('b').total, 11)
  assert.equal(state('a').turn, 'a')
  assert.ok(act('b', 'hit'))
  act('a', 'double')
  assert.equal(state('a').bank, 300)
  assert.equal(state('b').turn, 'b')
  leave('b')
  const s = state('a')
  assert.equal(s.phase, 'result')
  assert.equal(s.total, 17) // dealer stands on soft 17
  assert.equal(s.bank, 740)
  assert.equal(state('b').bank, 540)
  assert.deepEqual(
    s.players.map((p) => p.net),
    [240, 40],
  )
  leave('b')
  assert.equal(state('b').bank, 540)
  wait(7000)
  assert.equal(state('a').round, 2)
  assert.equal(state('a').players.length, 0)
}

{
  const { act, prep, state, wait } = table()
  prep('AH QC KD 9S', 0)
  act('a', 'bet')
  wait(7000)
  assert.equal(state('a').bank, 630)
  wait(7000)
  prep('AS AC JH QS')
  act('a', 'bet')
  wait(7000)
  assert.equal(state('a').bank, 650)
  assert.equal(state('a').players[0].status, 'Push')
  wait(7000)
  prep('5S 4S 4D 10S 2C 7S')
  act('a', 'bet')
  wait(7000)
  act('a', 'hit')
  assert.ok(act('a', 'double'))
  wait(15000)
  assert.equal(state('a').bank, 570)
}
{
  const { act, prep, state, wait } = table()
  for (let i = 0; i < 5; i++) {
    prep('8S 10S 9C KH', 0)
    act('a', 'bet', i === 4 ? 20 : 100)
    wait(7000)
    assert.ok(act('a', 'refill'))
    act('a', 'stand')
    wait(7000)
  }
  assert.equal(state('a').bank, 0)
  assert.ok(act('a', 'refill'))
  wait(23000)
  assert.equal(act('a', 'refill'), undefined)
  assert.ok(act('a', 'refill'))
  assert.equal(state('a').bank, 100)
}
{
  const { act, prep, state, wait, leave } = table()
  prep('10S 10H 10D 10C 9S 9D 8S 8H 8D 8C 7H KS')
  for (const id of 'abcde') act(id, 'bet')
  assert.equal(state('a').phase, 'play')
  assert.ok(act('f', 'bet'))
  leave('e')
  for (const id of 'abcd') {
    assert.equal(state('f').turn, id)
    wait(15000)
  }
  assert.equal(state('f').phase, 'result')
  assert.equal(state('f').bank, 500)
}
console.log(
  'Silver Ace passed: hidden cards, five seats, turns, exits, doubles, soft 17, naturals, positions, refill cooldown.',
)
{
  const { input, state, leave, act, prep, wait } = table()
  for (const id of 'abcde') assert.equal(act(id, 'seat'), undefined)
  assert.equal(state('a').players.length, 0)
  assert.equal(new Set(state('a').seats.map((s) => s.seat)).size, 5)
  assert.ok(act('f', 'seat'))
  leave('c')
  assert.equal(act('f', 'seat'), undefined)
  const chair = state('a').seats.find((s) => s.id === 'a').seat
  prep('8S 9H 10D 9C')
  act('a', 'bet')
  wait(7000)
  assert.equal(state('a').players[0].seat, chair)
  assert.ok(input('a', 'A', { action: 'seat', station: 27 }))
  act('a', 'stand')
  wait(7000)
  assert.equal(state('a').seats.length, 5)
  for (const id of 'ghi') assert.equal(input(id, id, { action: 'seat', station: 27 }), undefined)
  assert.ok(input('j', 'j', { action: 'seat', station: 27 }))
  assert.equal(input('j', 'j', { action: 'seat', station: 28 }), undefined)
  assert.ok(act('j', 'bet'))
  assert.equal(state('j').bank, 500)
  act('j', 'leave')
  assert.equal(state('j').seats.length, 8)
  console.log('Persistent chairs, station capacity, mid-hand movement and next deal passed')
}
