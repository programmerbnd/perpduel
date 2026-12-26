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

// Hardening. Each case boots its own practice server.
import net from 'node:net'
import { createHash } from 'node:crypto'
import { writeFileSync, readdirSync } from 'node:fs'
import { dirname, basename } from 'node:path'
async function boot(env = {}, args = ['server.mjs']) {
  srv = spawn(process.execPath, args, {
    env: { ...process.env, PRACTICE_ONLY: '1', HOST: '127.0.0.1', PORT: '0', DATA_FILE: file, ...env },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  })
  srv.log = ''
  srv.stderr.on('data', (b) => (srv.log += b))
  const s = await Promise.race([
    once(srv.stdout, 'data'),
    once(srv, 'exit').then(() => Promise.reject(Error('Server exited at startup: ' + srv.log))),
  ])
  url = 'http://127.0.0.1:' + s[0].toString().trim().split(':').pop()
}
async function halt() {
  if (srv.exitCode === null) {
    srv.kill()
    await once(srv, 'exit')
  }
}
const asides = () => readdirSync(dirname(file)).filter((n) => n.startsWith(basename(file) + '.corrupt-'))
const drop = (name) => {
  try {
    unlinkSync(name)
  } catch {}
}
try {
  // A truncated snapshot is set aside, never overwritten, and the server still opens.
  writeFileSync(file, '{"version":2,"accounts":[{"id":"be1f')
  await boot()
  assert.equal((await fetch(url + '/health')).status, 200)
  const fresh = await join('nell')
  assert.equal(fresh.players.length, 1)
  assert.equal(asides().length, 1)
  assert.equal(readFileSync(dirname(file) + '/' + asides()[0], 'utf8'), '{"version":2,"accounts":[{"id":"be1f')
  assert.match(srv.log, /Unreadable profile data/)
  await halt()
  for (const name of asides()) drop(dirname(file) + '/' + name)

  // Valid JSON with damaged records. Bad rows are skipped and dangling ids are dropped.
  const key = createHash('sha256').update('kept-token').digest('hex')
  writeFileSync(
    file,
    JSON.stringify({
      version: 2,
      accounts: [
        null,
        { id: 7, key: 'x' },
        { id: 'kept', key, name: '<b>Ann', wins: 'many', xp: -4, friends: ['ghost', 'kept'], requests: null },
      ],
      clans: [
        null,
        { id: 'c1', name: 'Ghosts', tag: 'GH', leader: 'ghost', members: ['ghost'], requests: [] },
        { id: 'c2', name: 'Rooks', tag: 'RK', leader: 'ghost', members: ['kept', 'ghost'], requests: ['ghost'] },
      ],
      lobbies: [null, { code: 7 }, { code: 'ABCDEF', name: 'Old Room', owner: 'kept' }],
    }),
  )
  await boot()
  const kept = await join('', 'ABCDEF', 'kept-token')
  assert.equal(kept.id, 'kept')
  assert.equal(kept.roomName, 'Old Room')
  assert.deepEqual(kept.friends, [])
  assert.deepEqual(kept.requests, [])
  const me = kept.players.find((p) => p.id === 'kept')
  assert.deepEqual([me.name, me.wins, me.xp, me.tag], ['bAnn', 0, 0, 'RK'])
  assert.equal(kept.clans.length, 1)
  assert.deepEqual(
    kept.clans[0].members.map((m) => m.id),
    ['kept'],
  )
  assert.equal(kept.clans[0].leader, 'kept')
  assert.deepEqual(asides(), [])
  await halt()
  drop(file)
  console.log('damaged profile data passed')

  // Aborted downloads must not leave the file open.
  await boot({}, [
    '-e',
    "const fs=require('node:fs'),made=[],open=fs.createReadStream;" +
      'fs.createReadStream=(...a)=>{const s=open(...a);made.push(s);return s};' +
      "process.on('message',()=>process.send([made.length,made.filter(s=>!s.destroyed).length]));" +
      "import('./server.mjs')",
  ])
  for (let i = 0; i < 5; i++)
    await new Promise((done, fail) => {
      const s = net.connect(Number(url.split(':').pop()), '127.0.0.1', () =>
        s.write('GET /vendor/three.core.js HTTP/1.1\r\nHost: localhost\r\n\r\n'),
      )
      s.once('data', () => {
        s.destroy()
        done()
      })
      s.on('error', fail)
    })
  await pause(400)
  srv.send('count')
  assert.deepEqual((await once(srv, 'message'))[0], [5, 0])
  assert.equal((await (await fetch(url + '/vendor/three.core.js')).arrayBuffer()).byteLength > 1e6, true)
  await halt()
  drop(file)
  console.log('aborted downloads passed')

  // One rider cannot pile up saved lobbies or ticking rooms.
  await boot({ MAX_ROOMS: '5' })
  const host = await join('host', 'create')
  const codes = [host.room]
  for (let i = 0; i < 9; i++) {
    await pause(260)
    host.emit('join', { room: 'create' })
    codes.push((await host.take('welcome')).room)
  }
  assert.equal(new Set(codes).size, 10)
  await pause(200)
  const stored = JSON.parse(readFileSync(file, 'utf8')).lobbies.map((l) => l.code)
  assert.deepEqual(stored, codes.slice(2))
  const guest = await join('guest')
  guest.emit('join', { room: codes[0] })
  assert.match((await guest.take('error')).message, /Room not found/)
  // Three public rooms and the host's current room are open. One more fits.
  guest.emit('join', { room: 'create' })
  const second = (await guest.take('welcome')).room
  const third = await join('third')
  third.emit('join', { room: 'create' })
  assert.match((await third.take('error')).message, /Every private room is busy/)
  // A saved lobby which is not in memory needs a slot as well, and gets one once a room empties.
  third.emit('join', { room: codes[5] })
  assert.match((await third.take('error')).message, /Every private room is busy/)
  await pause(1100)
  guest.emit('join', { room: 'public' })
  await guest.take('welcome')
  third.emit('join', { room: codes[5] })
  assert.equal((await third.take('welcome')).room, codes[5])
  // Closing a room in memory does not forget the saved lobby.
  await pause(200)
  assert.ok(JSON.parse(readFileSync(file, 'utf8')).lobbies.some((l) => l.code === second))
  assert.equal((await fetch(url + '/health')).status, 200)
  console.log('lobby and room limits passed')
} finally {
  await halt()
  drop(file)
  for (const name of asides()) drop(dirname(file) + '/' + name)
}
