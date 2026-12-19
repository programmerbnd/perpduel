import { randomInt } from 'node:crypto'
// One wheel, one drawing contest and independent machines per lobby.
export function midway(push) {
  const guests = new Map()
  const player = (id) => {
    if (!guests.has(id)) guests.set(id, { bank: 300, reels: [0, 1, 2], spin: 0, last: 0 })
    return guests.get(id)
  }
  const fresh = () => ({ stage: 'open', until: 0, players: [], result: null })
  let wheel = fresh(),
    draw = fresh(),
    cue = 0
  const state = (id) => ({
    wallet: player(id),
    wheel,
    draw,
    slots: [...guests.entries()]
      .filter(([key, p]) => p.spin && p.spin > Date.now() - 60000)
      .map(([key, p]) => ({ id: key, reels: p.reels, spin: p.spin })),
  })
  function input(id, name, m) {
    const p = player(id),
      now = Date.now()
    if (m.action === 'refill' && p.bank < 10 && now > p.spin && !wheel.players.some((a) => a.id === id)) {
      p.bank = 300
    } else if (m.action === 'spin' && now >= p.spin && p.bank >= 10) {
      p.spin = now + 1800
      const [a, b, c] = (p.reels = Array.from({ length: 3 }, () => randomInt(6)))
      p.last = a === b && b === c ? (a === 5 ? 490 : 140) : a === b || b === c || a === c ? 0 : -10
      p.bank += p.last
    } else if (
      m.action === 'wheel' &&
      wheel.stage === 'open' &&
      p.bank >= 10 &&
      ['black', 'ivory', 'zero'].includes(m.pick) &&
      !wheel.players.some((a) => a.id === id)
    ) {
      wheel.until ||= now + 8000
      p.bank -= 10
      wheel.players.push({ id, name, pick: m.pick })
    } else if (m.action === 'ready' && draw.stage === 'open' && !draw.players.some((a) => a.id === id)) {
      draw.until ||= now + 5000
      draw.players.push({ id, name, time: null })
    } else if (m.action === 'fire' && ['wait', 'fire'].includes(draw.stage)) {
      const row = draw.players.find((a) => a.id === id)
      if (!row || row.time !== null) return
      row.time = draw.stage === 'wait' ? -1 : now - cue
    } else return
    push()
  }
  function tick(now) {
    if (wheel.until && now >= wheel.until) {
      if (wheel.stage === 'open') {
        wheel.stage = 'spin'
        wheel.until = now + 2600
      } else if (wheel.stage === 'spin') {
        wheel.result = randomInt(37)
        wheel.color = wheel.result === 0 ? 'zero' : wheel.result % 2 ? 'ivory' : 'black'
        for (let a of wheel.players) {
          a.net = a.pick === wheel.color ? (a.pick === 'zero' ? 350 : 10) : -10
          player(a.id).bank += 10 + a.net
        }
        wheel.stage = 'result'
        wheel.until = now + 5500
      } else wheel = fresh()
      push()
    }
    if (
      (draw.until && now >= draw.until) ||
      (draw.stage === 'wait' && now >= cue) ||
      (draw.stage === 'fire' && draw.players.every((a) => a.time !== null))
    ) {
      if (draw.stage === 'open') {
        draw.stage = 'wait'
        draw.until = 0
        cue = now + randomInt(1300, 4900)
      } else if (draw.stage === 'wait') {
        cue = now
        draw.stage = 'fire'
        draw.until = now + 2400
      } else if (draw.stage === 'fire') {
        draw.stage = 'result'
        draw.until = now + 5500
        if (draw.players.length === 1) draw.players.push({ name: 'The Sheriff', time: randomInt(320, 680) })
        draw.players.sort(
          (a, b) =>
            (a.time >= 0 && a.time !== null ? a.time : Infinity) -
            (b.time >= 0 && b.time !== null ? b.time : Infinity),
        )
        draw.result = draw.players.find((a) => a.time !== null && a.time >= 0)?.name || 'No winner'
      } else draw = fresh()
      push()
    }
  }
  return { input, tick, state }
}
