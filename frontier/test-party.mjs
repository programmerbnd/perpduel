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
  srv = spawn(
    process.execPath,
    [
      '-e',
      "const clock=Date.now,origin=clock();Date.now=()=>origin+8*(clock()-origin);import('./server.mjs')",
    ],
    {
      env: { ...process.env, PRACTICE_ONLY: '1', HOST: '127.0.0.1', PORT: '0', DATA_FILE: file },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  )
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
  const a = await join('Annie', 'create'),
    b = await join('Belle', a.room),
    c = await join('Cal', a.room),
    d = await join('Doc', a.room)
  const table = async (p, n, test) => (await p.take('table', (m) => m.table.id === n && test(m.table))).table
  const who = (t, p) => t.seats.find((v) => v.id === p.id)
  a.emit('look', { skin: 2, look: { mustache: 99, hat: -8, face: 5, accent: 4 } })
  let look = (await b.take('player', (m) => m.player.id === a.id && m.player.skin === 2)).player.look
  assert.deepEqual(look, { mustache: 8, hat: 0, face: 5, accent: 4, pet: 0 })
  b.emit('emote', { emote: 'drink' })
  assert.equal((await a.take('emote')).emote, 'drink')
  a.emit('sit', { table: 4 })
  await table(a, 4, (t) => t.seats.length === 1)
  a.emit('invite', { to: b.id })
  assert.equal((await b.take('invite')).table, 4)
  b.emit('sit', { table: 4 })
  await table(a, 4, (t) => t.seats.length === 2)
  c.emit('sit', { table: 5 })
  await table(c, 5, (t) => t.seats.length === 1)
  d.emit('sit', { table: 5 })
  await table(c, 5, (t) => t.seats.length === 2)
  for (const p of [a, b, c, d]) p.emit('ready')
  async function pong() {
    const centers = [
      [0.5, 0.31],
      [0.4, 0.21],
      [0.6, 0.21],
      [0.3, 0.11],
      [0.5, 0.11],
      [0.7, 0.11],
    ]
    await table(a, 4, (t) => t.phase === 'live' && t.turn === a.id)
    b.emit('toss', { x: 0.5, y: 0.31 })
    for (let i = 0; i < 11; i++) {
      const p = i % 2 ? b : a
      if (i) await table(p, 4, (t) => t.phase === 'live' && t.turn === p.id && t.shotNo === i && !t.shot)
      const [x, y] = i % 2 ? [0.5, 0.6] : centers[i / 2]
      p.emit('toss', { x, y })
      p.emit('toss', { x, y })
      const shot = await table(p, 4, (t) => t.shot?.id === i + 1)
      assert.equal(shot.shot.by, p.id)
      assert.equal(shot.shot.hit, i % 2 ? -1 : i / 2)
    }
    const end = await table(a, 4, (t) => t.phase === 'result')
    assert.deepEqual(end.winners, [a.id])
    assert.equal(who(end, b).cups.filter(Boolean).length, 0)
    a.emit('ready')
    b.emit('ready')
    await table(a, 4, (t) => t.phase === 'countdown' && t.seats.every((v) => v.points === 0))
    b.emit('leave')
    await table(a, 4, (t) => t.phase === 'live' && t.seats.some((v) => v.bot))
    a.emit('toss', { x: 0.5, y: 0.31 })
    await table(a, 4, (t) => t.shot?.by?.startsWith('house'))
    console.log('pong passed')
  }
  async function cards() {
    const seen = new Set()
    for (let i = 1; i <= 7; i++) {
      const t = await table(c, 5, (t) => t.phase === 'live' && t.round === i && !t.reveal)
      assert.ok(t.card.rank >= 2 && t.card.rank <= 14)
      assert.equal(t.history.length, i)
      seen.add(JSON.stringify(t.card))
      c.emit('guess', { guess: 'lower' })
      c.emit('guess', { guess: 'higher' })
      const state = await table(d, 5, (t) => t.round === i && !t.reveal && who(t, c).picked)
      assert.equal(who(state, c).guess, null)
      assert.equal(state.deck, undefined)
      d.emit('guess', { guess: 'higher' })
      const reveal = await table(c, 5, (t) => t.round === i && t.reveal)
      assert.equal(who(reveal, c).guess, 'lower')
      assert.equal(who(reveal, d).guess, 'higher')
      assert.equal(
        who(reveal, c).correct,
        reveal.prev.rank === reveal.card.rank ? null : reveal.prev.rank > reveal.card.rank,
      )
    }
    const end = await table(c, 5, (t) => t.phase === 'result')
    assert.equal(end.history.length, 8)
    assert.equal(seen.size, 7)
    console.log(
      'cards passed',
      end.seats.map((v) => v.points),
    )
  }
  await Promise.all([pong(), cards()])
  srv.kill()
  await once(srv, 'exit')
  await start()
  const saved = await join('Annie', 'public', a.token)
  assert.deepEqual(saved.players[0].look, look)
  assert.ok(saved.players[0].xp >= 50)
  console.log('persistence passed')
} finally {
  srv?.kill()
  try {
    unlinkSync(file)
  } catch {}
}
