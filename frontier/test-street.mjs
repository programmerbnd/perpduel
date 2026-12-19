import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import WebSocket from 'ws'
import { setTimeout as pause } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { unlinkSync } from 'node:fs'
const file = tmpdir() + '/trial-' + Date.now() + '.json'
let srv, url
async function start() {
  srv = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PRACTICE_ONLY: '1', HOST: '127.0.0.1', PORT: '0', DATA_FILE: file },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const s = await once(srv.stdout, 'data')
  url = 'http://127.0.0.1:' + s[0].toString().trim().split(':').pop()
  console.log(url)
}
async function join(name, room = 'public', token) {
  const ws = new WebSocket(url.replace('http', 'ws') + '/ws')
  const msgs = []
  ws.on('message', (b) => msgs.push(JSON.parse(b)))
  await once(ws, 'open')
  function emit(t, x = {}) {
    ws.send(JSON.stringify({ t, ...x }))
  }
  async function take(t, pred = () => true, time = 3000) {
    let start = Date.now()
    while (Date.now() - start < time) {
      const i = msgs.findIndex((m) => m.t === t && pred(m))
      if (i >= 0) return msgs.splice(i, 1)[0]
      await pause(10)
    }
    throw Error('timeout ' + name + ' ' + t + ' ' + String(pred) + ' ' + JSON.stringify(msgs.slice(-1)))
  }
  emit('join', { name, room, token })
  const welcome = await take('welcome')
  return { ws, msgs, emit, take, ...welcome }
}
try {
  await start()
  const a = await join('Wren', 'create'),
    b = await join('Dove', a.room)
  assert.equal(a.players[0].floor, 3)
  const [first, second] = b.players
  assert.ok(Math.hypot(first.x - second.x, first.z - second.z) >= 1.7, 'street arrivals must be spaced apart')
  a.emit('move', { x: 2, z: -19, riding: true })
  assert.equal((await b.take('move')).riding, true)
  for (const [x, z] of [[-42, 47], [42, -47], [12, 72], [-89, -89], [110, 108]]) {
    a.emit('move', { x, z, riding: true })
    const moved = await b.take('move')
    assert.deepEqual([moved.x, moved.z], [Math.min(x, 90), Math.min(z, 90)])
  }
  const visit = async (p, n) => {
    p.emit('floor', { floor: n })
    const { player } = await p.take('player', (m) => m.player.id === p.id && m.player.floor === n)
    assert.equal(player.riding, false)
  }
  await visit(a, 4)
  a.emit('jack', { action: 'seat', station: 26 })
  const reserved = await a.take('jack', (m) => m.state.seats.length === 1)
  assert.equal(reserved.state.players.length, 0)
  a.emit('invite', { table: 26, to: b.id })
  assert.equal((await b.take('invite')).floor, 4)
  await visit(b, 4)
  b.emit('jack', { action: 'seat', station: 26 })
  const joined = await a.take('jack', (m) => m.state.seats.length === 2)
  assert.notEqual(joined.state.seats[0].seat, joined.state.seats[1].seat)

  a.emit('jack', { action: 'bet', side: 'long', bet: 20 })
  b.emit('jack', { action: 'bet', side: 'short', bet: 50 })
  const both = (m) => m.state.players.length === 2
  const snapshots = await Promise.all([a.take('jack', both), b.take('jack', both)])
  assert.deepEqual(
    snapshots.map((m) => m.state.bank),
    [480, 450],
  )
  for (const p of [a, b]) p.emit('midway', { action: 'wheel', pick: p === a ? 'black' : 'ivory' })
  const wheel = (m) => m.state.wheel.players.length === 2
  const seats = await Promise.all([a.take('midway', wheel), b.take('midway', wheel)])
  assert.deepEqual(seats[0].state.wheel, seats[1].state.wheel)
  assert.equal(seats[0].state.wallet.bank, 290)
  await visit(b, 3)
  await a.take(
    'jack',
    (m) => m.state.players.length === 1 && m.state.players[0].id === a.id && m.state.round === 1,
  )
  await visit(a, 3)
  await visit(a, 5)
  await visit(b, 5)
  for (const p of [a, b]) p.emit('midway', { action: 'ready' })
  await a.take('midway', (m) => m.state.draw.stage === 'wait', 7000)
  a.emit('midway', { action: 'fire' })
  await b.take('midway', (m) => m.state.draw.stage === 'fire', 6500)
  b.emit('midway', { action: 'fire' })
  assert.equal((await a.take('midway', (m) => m.state.draw.stage === 'result')).state.draw.result, 'Dove')
  const result = await a.take('midway', (m) => m.state.wheel.stage === 'result', 6000)
  assert.equal(result.state.wallet.bank, result.state.wheel.color === 'black' ? 310 : 290)
  console.log('Street spawn, riding sync, two-seat blackjack, roulette settlement and showdown passed')
} finally {
  srv.kill()
  await once(srv, 'exit')
  try {
    unlinkSync(file)
  } catch {}
}
