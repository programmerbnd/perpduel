// Offline integration. Use a disposable copy with a controlled source and clock.
import { mkdtempSync, copyFileSync, symlinkSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import WebSocket from 'ws'
const dir = mkdtempSync(join(tmpdir(), 'perp-tape-'))
let srv
try {
  for (const name of ['server', 'jack', 'midway', 'party', 'paper', 'clans'])
    copyFileSync(name + '.mjs', join(dir, name + '.mjs'))
  symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction')
  // Fault injection. The real module never throws on these inputs.
  copyFileSync('midway.mjs', join(dir, 'midway-real.mjs'))
  writeFileSync(
    join(dir, 'midway.mjs'),
    `
 import { midway as real } from './midway-real.mjs'
 export function midway(push){
 const m=real(push); let broken=0
 return {state:m.state,
 input(id,name,msg){ if(msg.action==='fault') throw Error('injected input fault'); if(msg.action==='tick-fault'){broken=40;return} return m.input(id,name,msg) },
 tick(now){ if(broken>0){broken--; throw Error('injected tick fault')} return m.tick(now) }}
 }`,
  )
  writeFileSync(
    join(dir, 'feed.mjs'),
    `
 export function createFeed(){
 let paused=false
 const clock=Date.now, start=clock()
 Date.now=()=>start+8*(clock()-start)
 process.on('message',v=>{paused=v;process.send('ack')})
 return {start(){},stop(){},history:async()=>[97,98,99],snapshot:()=>['BTC','ETH'].map(coin=>({coin,price:100,maxLeverage:10,ts:paused?start-20000:Date.now(),volume:1,change:1}))}
 }`,
  )
  srv = spawn(process.execPath, ['server.mjs'], {
    cwd: dir,
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: '0',
      PRACTICE_ONLY: '0',
      DATA_FILE: join(dir, 'test.json'),
    },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  })
  let log = ''
  srv.stderr.on('data', (chunk) => {
    log += chunk
    if (!String(chunk).includes('injected')) process.stderr.write(chunk)
  })
  const url =
    'ws://127.0.0.1:' +
    String((await once(srv.stdout, 'data'))[0])
      .trim()
      .split(':')
      .pop() +
    '/ws'
  const connect = async (name) => {
    const ws = new WebSocket(url),
      msgs = []
    ws.on('message', (buf) => msgs.push(JSON.parse(buf)))
    await once(ws, 'open')
    const send = (t, m = {}) => ws.send(JSON.stringify({ t, ...m }))
    async function read(t, check = () => true) {
      for (let i = 0; i < 600; i++) {
        const index = msgs.findIndex((m) => m.t === t && check(m))
        if (index !== -1) return msgs.splice(index, 1)[0]
        await sleep(10)
      }
      throw Error(name + ' missed ' + t + ' ' + check)
    }
    send('join', { name })
    const { id } = await read('welcome')
    send('floor', { floor: 0 })
    send('sit', { table: 0 })
    return {
      id,
      send,
      read,
      table: async (check) => (await read('table', (m) => m.table.id === 0 && check(m.table))).table,
    }
  }
  await sleep(190)
  const a = await connect('Ace')
  await a.table((q) => q.seats.length === 1)
  const b = await connect('Kit')
  await a.table((q) => q.seats.length === 2)
  b.send('market', { coin: 'ETH' })
  await b.read('error')
  a.send('market', { coin: 'ETH' })
  await b.table((q) => q.coin === 'ETH')
  b.send('leverage', { leverage: 20 })
  await b.read('error')
  b.send('leverage', { leverage: 5 })
  await a.table((q) => q.seats[1]?.leverage === 5)
  a.send('ready')
  b.send('ready')
  await a.table((q) => q.phase === 'live')
  b.send('leverage', { leverage: 1 })
  await b.read('error')
  b.send('trade', { side: 1 })
  b.send('bracket', { stop: 99, take: 101 })
  const q = await b.table((q) => q.seats[1]?.take === 101)
  assert.equal((await a.table((q) => q.seats[1]?.side === 1)).seats[1].take, null)
  assert.equal(q.seats[1].equity, 998.5)
  srv.send(true)
  const paused = await a.table((q) => q.feedStatus === 'paused')
  b.send('trade', { side: -1 })
  await sleep(100)
  srv.send(false)
  const resumed = await a.table((q) => q.feedStatus === 'live' && q.history.length > paused.history.length)
  assert.equal(resumed.seats[1].side, 1)
  srv.send(true)
  const cancelled = await a.table((q) => q.feedStatus === 'void')
  assert.deepEqual(cancelled.winners, [])
  assert.ok(cancelled.seats.every((p) => p.equity === 1000 && !p.traded))
  a.send('market', { coin: 'PDX' })
  await b.table((q) => q.feedStatus === 'practice')
  console.log('Market host, leverage locks, bracket confirmation, stale freeze, recovery and void passed')
  // A throwing handler or a throwing tick is logged and contained.
  a.send('floor', { floor: 4 })
  await a.read('midway')
  a.send('midway', { action: 'fault' })
  a.send('midway', { action: 'tick-fault' })
  await sleep(400)
  assert.equal(srv.exitCode, null)
  assert.match(log, /Message midway failed: Error: injected input fault/)
  a.send('midway', { action: 'spin' })
  assert.equal((await a.read('midway', (m) => m.state.wallet.spin > 0)).state.slots.length, 1)
  const z = await connect('Zed')
  assert.notEqual(z.id, a.id)
  console.log('Injected handler and tick faults were contained')
} finally {
  if (srv && srv.exitCode === null) {
    srv.kill()
    await once(srv, 'exit')
  }
  rmSync(dir, { recursive: true, force: true })
}
