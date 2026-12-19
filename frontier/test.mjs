import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import WebSocket from 'ws'
import { setTimeout as pause } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { readFileSync, unlinkSync } from 'node:fs'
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
  if (welcome.players.find((a) => a.id === welcome.id).floor === 3) emit('floor', { floor: 0 })
  return { ws, msgs, emit, take, ...welcome }
}
try {
  await start()
  for (const p of ['/', '/vendor/three.core.js', '/vendor/three.module.js', '/ice.json', '/health'])
    assert.equal((await fetch(url + p)).status, 200, p)
  for (const p of ['/server.mjs', '/package.json']) assert.equal((await fetch(url + p)).status, 404)
  const a = await join('annie', 'create')
  const b = await join('bob', a.room),
    c = await join('cleo')
  assert.equal(a.private, true)
  assert.equal(b.players.length, 2)
  assert.equal(c.players.length, 1)
  b.emit('move', { x: 2, z: 5, y: 1.2, a: 1, run: true })
  assert.equal((await a.take('move')).y, 1.2)
  b.emit('chat', { text: 'hi' })
  assert.equal((await a.take('chat')).text, 'hi')
  a.emit('emote', { emote: 'wave' })
  assert.equal((await b.take('emote')).id, a.id)
  a.emit('voice', { on: true })
  b.emit('voice', { on: true })
  assert.equal((await a.take('voice')).on, true)
  b.emit('rtc', { to: a.id, data: { sdp: 'hello' } })
  assert.equal((await a.take('rtc')).data.sdp, 'hello')
  c.emit('rtc', { to: b.id, data: { sdp: 'wrong-room' } })
  a.emit('friend', { to: b.id })
  await b.take('social', (m) => m.requests[0]?.id === a.id)
  b.emit('friend', { to: a.id })
  await a.take('social', (m) => m.friends[0]?.id === b.id)
  a.emit('sit', { table: 3 })
  a.emit('invite', { to: b.id })
  assert.equal((await b.take('invite')).table, 3)
  b.emit('sit', { table: 3 })
  c.emit('sit', { table: 2 })
  await a.take('table', (m) => m.table.seats.length === 2)
  for (const p of [a, b, c]) p.emit('ready')
  await a.take('table', (m) => m.table.phase === 'live', 5000)
  const clash = await c.take('table', (m) => m.table.phase === 'live')
  assert.equal(clash.table.seats[1].bot, true)
  assert.equal(
    b.msgs.some((m) => m.t === 'rtc'),
    false,
  )
  a.emit('trade', { side: 1 })
  b.emit('trade', { side: -1 })
  const live = (
    await a.take(
      'table',
      (m) => m.table.id === 3 && m.table.seats.length === 2 && m.table.seats.every((v) => v.side !== 0),
    )
  ).table
  const mirror = (await b.take('table', (m) => m.table.id === 3 && m.table.trades?.length === 2)).table
  assert.deepEqual(live.trades, mirror.trades)
  assert.deepEqual(live.history, mirror.history)
  for (const p of live.seats) {
    assert.equal(p.entry, live.history[p.last])
    assert.deepEqual(
      live.trades.find((t) => t.id === p.id),
      { tick: p.last, id: p.id, side: p.side, price: p.entry },
    )
  }

  b.ws.close()
  const d = await join('bob', a.room, b.token)
  assert.equal(b.id, d.id)
  assert.equal(d.tables[3].seats.find((v) => v.id === b.id).side, -1)
  const outcome = await d.take('table', (m) => m.table.phase === 'result', 18000)
  assert.ok(outcome.table.winners.length)
  assert.equal(outcome.table.history.length, 61)
  assert.ok(outcome.table.seats.every((v) => v.entry === null && v.side === 0))
  assert.equal(outcome.table.trades.filter((t) => t.side === 0).length, 2)
  // Check durability at the result boundary, before any graceful shutdown can flush.
  const { accounts } = JSON.parse(readFileSync(file, 'utf8'))
  for (const id of [a.id, b.id]) {
    const saved = accounts.find((p) => p.id === id)
    const won = outcome.table.winners.includes(id)
    assert.equal(saved.xp, won ? 50 : 20)
    assert.equal(saved.wins, Number(won))
  }
  console.log('Both players’ XP and wins persisted at the result')
  a.emit('ready')
  d.emit('ready')
  const again = await a.take(
    'table',
    (m) => m.table.phase === 'countdown' && m.table.seats.every((v) => v.pnl === 0),
  )
  assert.deepEqual(again.table.trades, [])
  d.emit('leave')
  await a.take('table', (m) => m.table.seats.length === 1 && m.table.phase === 'countdown')
  srv.kill()
  await once(srv, 'exit')
  await start()
  const e = await join('annie', 'public', a.token)
  assert.equal(e.id, a.id)
  assert.equal(e.friends[0].id, b.id)
  assert.ok(e.players[0].xp >= 20)
  console.log('passed')
} finally {
  srv?.kill()
  try {
    unlinkSync(file)
  } catch {}
}
