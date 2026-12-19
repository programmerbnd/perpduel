import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import WebSocket from 'ws'
import { setTimeout as pause } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { unlinkSync } from 'node:fs'
const file = tmpdir() + '/trial-clans-' + Date.now() + '.json'
let srv, url
async function start() {
  srv = spawn(
    process.execPath,
    [
      '-e',
      "const clock=Date.now,origin=clock();Date.now=()=>origin+16*(clock()-origin);import('./server.mjs')",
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
  async function take(t, pred = () => true, time = 5500) {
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
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
const table = async (r, id, pred) => (await r.take('table', (m) => m.table.id === id && pred(m.table))).table
const clan = (r, action, data = {}) => r.emit('clan', { action, ...data })
const floor = async (r, floor) => {
  r.emit('floor', { floor })
  const { player } = await r.take('player', (m) => m.player.id === r.id && m.player.floor === floor)
  assert.deepEqual([player.x, player.y, player.z, player.a, player.table], [0, 0, 9.5, 0, -1])
}
const profile = {
  id: 'legacy',
  key: createHash('sha256').update('old-token').digest('hex'),
  name: 'Annie',
  xp: 120,
  wins: 2,
  friends: [],
  requests: [],
  skin: 1,
}
try {
  writeFileSync(file, JSON.stringify([profile]))
  await start()
  const a = await join('Annie', 'create', 'old-token')
  const b = await join('Belle', a.room)
  const c = await join('Cal', a.room)
  const d = await join('Doc', a.room)
  assert.equal(a.id, 'legacy')
  assert.equal(a.owner, a.id)
  b.emit('rename', { name: 'Nope' })
  await b.take('error', (e) => e.message.includes('owner'))
  a.emit('rename', { name: 'Midnight Express' })
  await b.take('lobby', (m) => m.roomName === 'Midnight Express' && m.owner === a.id)
  const publicRooms = await (await fetch(url + '/lobbies.json')).json()
  assert.deepEqual(
    publicRooms.map((r) => r.code),
    ['public', 'railway', 'midnight'],
  )
  for (const r of publicRooms) {
    const e = await join('Guest', r.code)
    assert.equal(e.private, false)
    assert.equal(e.owner, null)
    assert.equal(e.roomName, r.name)
    assert.equal((await (await fetch(url + '/lobbies.json')).json()).find((t) => t.code === r.code).count, 1)
  }

  clan(a, 'create', { name: 'Express', tag: 'rail', emblem: 8 })
  await a.take('error', (m) => m.message.includes('settings'))
  clan(a, 'create', { name: 'Express', tag: 'rail', emblem: 7, open: false, motto: 'Run fast' })
  const state = await a.take('social', (m) => !!m.clanId)
  const crew = state.clanId
  assert.equal(state.clans[0].xp, 120)
  assert.equal(state.clans[0].tag, 'RAIL')
  clan(b, 'join', { id: crew })
  await b.take('social', (m) => m.clanPending === crew && !m.clanId)
  await a.take('social', (m) => m.clanRequests[0]?.id === b.id)
  clan(a, 'reject', { to: b.id })
  await a.take('social', (m) => m.clanId === crew && !m.clanRequests.length)
  clan(b, 'join', { id: crew })
  await a.take('social', (m) => m.clanRequests[0]?.id === b.id)
  clan(a, 'accept', { to: b.id })
  await b.take('social', (m) => m.clanId === crew && m.clans[0].members.length === 2)
  clan(b, 'edit', { tag: 'ZZ' })
  await b.take('error', (m) => m.message.includes('leader'))
  clan(a, 'transfer', { to: b.id })
  await b.take('social', (m) => m.clans[0]?.leader === b.id)
  clan(b, 'edit', { name: 'Express West', tag: 'XP', open: true })
  await a.take('player', (m) => m.player.id === a.id && m.player.tag === 'XP')
  clan(c, 'create', { name: 'Eclipse', tag: 'xp' })
  await c.take('error', (m) => m.message.includes('taken'))
  clan(c, 'create', { name: 'Eclipse', tag: 'ECL' })
  await c.take('social', (m) => !!m.clanId)
  for (const p of [a, b, c]) {
    p.emit('sit', { table: 2 })
    await table(p, 2, (t) => t.seats.some((v) => v.id === p.id))
  }
  d.emit('sit', { table: 2 })
  await d.take('error', (m) => m.message.includes('Mixing'))
  clan(d, 'create', { name: 'Rivals', tag: 'RIV' })
  await d.take('social', (m) => !!m.clanId)
  d.emit('sit', { table: 2 })
  await d.take('error', (m) => m.message.includes('already seated'))
  clan(b, 'remove', { to: a.id })
  await b.take('error', (m) => m.message.includes('seated'))
  for (const p of [a, b, c]) p.emit('ready')
  const war = await table(a, 2, (t) => t.phase === 'live')
  assert.deepEqual(
    war.seats.map((v) => v.team),
    [0, 0, 1, 1],
  )
  assert.deepEqual(
    war.seats.map((v) => v.tag),
    ['XP', 'XP', 'ECL', ''],
  )
  for (const p of [a, b, c]) p.emit('trade', { side: 1 })
  const result = await table(a, 2, (t) => t.phase === 'result')
  const total = 120 + (result.winners.includes(a.id) ? 100 : 40)
  await a.take('social', (m) => m.clans[0]?.xp === total)
  for (const p of [a, b, c]) p.emit('leave')
  await table(a, 2, (t) => !t.seats.length)
  clan(b, 'remove', { to: a.id })
  await a.take('social', (m) => m.clans.length === 3 && !m.clanId)
  clan(a, 'join', { id: crew })
  await a.take('social', (m) => m.clanId === crew && m.clans[0].xp === total)
  clan(d, 'leave')
  await d.take('social', (m) => !m.clanId && m.clans.length === 2)
  a.emit('sit', { table: 6 })
  await a.take('error', (m) => m.message.includes('floor'))
  await floor(a, 1)
  await floor(c, 2)
  a.emit('chat', { text: 'Between floors' })
  await c.take('chat', (m) => m.text === 'Between floors')
  for (const [p, id] of [
    [a, 6],
    [c, 7],
  ]) {
    p.emit('sit', { table: id })
    p.emit('ready')
  }
  const tradeGame = async (p, id, duration) => {
    const g = await table(p, id, (t) => t.phase === 'live')
    assert.equal(g.duration, duration)
    assert.equal(g.seats[1].bot, true)
    p.emit('trade', { side: -1 })
    const end = await table(p, id, (t) => t.phase === 'result')
    assert.equal(end.history.length, 1 + 4 * duration)
    assert.equal(end.seats[0].traded, true)
  }
  await Promise.all([tradeGame(a, 6, 25), tradeGame(c, 7, 60)])
  srv.kill()
  await once(srv, 'exit')
  await start()
  const again = await join('Annie', a.room, a.token)
  assert.equal(again.roomName, 'Midnight Express')
  assert.equal(again.owner, a.id)
  assert.equal(again.clanId, crew)
  assert.equal(again.clans.find((q) => q.id === crew).leader, b.id)
  assert.ok(again.players[0].xp >= 160)
  console.log(
    'Legacy migration, lobbies, clan lifecycle, Clan War, upper-floor trading and persistence passed.',
  )
} finally {
  srv?.kill()
  try {
    unlinkSync(file)
  } catch {}
}
