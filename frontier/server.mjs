// PerpDuel Frontier. One authoritative process per world. Node 18+.
import { makeJack } from './jack.mjs'
import { midway } from './midway.mjs'
import { createFeed } from './feed.mjs'
import { START, LEVERS, initial, fill, mark, bracket } from './paper.mjs'
import http from 'node:http'
import https from 'node:https'
import { createHash, randomBytes, randomInt } from 'node:crypto'
import fs from 'node:fs'
import { pipeline } from 'node:stream'
import { dirname, resolve, extname, sep, relative, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { partySpecs, partyState, partyInput, resetParty, startParty, tickParty } from './party.mjs'
import { clanRegistry } from './clans.mjs'

const root = dirname(fileURLToPath(import.meta.url)),
  pub = resolve(root, 'public'),
  env = process.env
const file = resolve(env.DATA_FILE || resolve(root, 'frontier-data.json'))
// path.relative handles drive letters and case-insensitive paths on Windows.
const profilePath = relative(pub, file)
if (!isAbsolute(profilePath) && !profilePath.startsWith('..' + sep))
  throw Error('Keep DATA_FILE outside public/')
const ice = JSON.parse(env.ICE_SERVERS || '[]')
if (!Array.isArray(ice)) throw Error('ICE_SERVERS must be a JSON array')
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
  '.ico': 'image/x-icon',
}
function handle(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  function fail(code) {
    res.writeHead(code)
    res.end()
  }
  if (!['HEAD', 'GET'].includes(req.method)) return fail(405)
  let path
  try {
    path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  } catch {
    return fail(400)
  }
  if (path === '/ice.json') {
    res.setHeader('Content-Type', 'application/json')
    return res.end(JSON.stringify(ice))
  }
  if (path === '/markets.json') {
    res.setHeader('Content-Type', 'application/json')
    return res.end(JSON.stringify(markets()))
  }
  if (path === '/health') {
    res.setHeader('Content-Type', 'application/json')
    return res.end('{"ok":true}')
  }
  if (path === '/lobbies.json') {
    const lobbies = [...publicNames].map(([code, name]) => ({
      code,
      name,
      count: [...rooms.get(code).users.values()].filter((s) => s.ws).length,
    }))
    res.setHeader('Content-Type', 'application/json')
    return res.end(JSON.stringify(lobbies))
  }
  if (path === '/') path = '/index.html'
  if (path.includes('\0') || path.includes('\\') || path.split('/').some((x) => x.startsWith('.')))
    return fail(404)
  const vendor = ['/vendor/three.module.js', '/vendor/three.core.js'].includes(path)
  const base = vendor ? resolve(root, 'node_modules/three/build') : pub
  const name = resolve(base, '.' + (vendor ? path.slice(7) : path))
  fs.realpath(name, (err, actual) => {
    if (err || !actual.startsWith(base + sep)) return fail(404)
    fs.stat(actual, (err, st) => {
      if (err || !st.isFile()) return fail(404)
      res.writeHead(200, {
        'Content-Type': mime[extname(name)] || 'application/octet-stream',
        'Content-Length': st.size,
      })
      if (req.method === 'HEAD') return res.end()
      // pipe() leaves the file open when the client aborts. pipeline() closes both ends.
      pipeline(fs.createReadStream(actual), res, () => {})
    })
  })
}
if (!!env.KEY_FILE !== !!env.CERT_FILE) throw Error('Set both KEY_FILE and CERT_FILE')
const server = env.KEY_FILE
  ? https.createServer({ key: fs.readFileSync(env.KEY_FILE), cert: fs.readFileSync(env.CERT_FILE) }, handle)
  : http.createServer(handle)
const wsServer = new WebSocketServer({ noServer: true, maxPayload: 32768, perMessageDeflate: false })
server.on('upgrade', (req, socket, head) => {
  try {
    if (
      req.url.split('?')[0] != '/ws' ||
      (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
    )
      return socket.destroy()
    wsServer.handleUpgrade(req, socket, head, (s) => wsServer.emit('connection', s))
  } catch {
    socket.destroy()
  }
})
const accounts = new Map(),
  auth = new Map(),
  sessions = new Map(),
  rooms = new Map()
const clean = (str, n) =>
  typeof str === 'string'
    ? str
        .replace(/[\x00-\x1f\x7f<>\u202a-\u202e\u2066-\u2069]/gu, '')
        .trim()
        .slice(0, n)
    : ''
// A damaged snapshot must not stop the town from opening, and must never be
// overwritten. Set it aside for the operator and start with an empty registry.
function load() {
  if (!fs.existsSync(file)) return {}
  const text = fs.readFileSync(file, 'utf8')
  try {
    const data = JSON.parse(text)
    // Read the original profile array as well as the newer versioned snapshot.
    if (Array.isArray(data)) return { accounts: data }
    if (Array.isArray(data?.accounts)) return data
    throw Error('unexpected layout')
  } catch (e) {
    const aside = file + '.corrupt-' + Date.now()
    fs.renameSync(file, aside)
    console.error('Unreadable profile data (' + e.message + '). Kept as ' + aside + '. Starting empty.')
    return {}
  }
}
const saved = load()
const isText = (v) => typeof v === 'string' && v.length > 0
const tally = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)
const arr = (v) => (Array.isArray(v) ? v : [])
for (const p of arr(saved.accounts)) {
  if (!isText(p?.id) || !isText(p.key) || accounts.has(p.id)) continue
  p.name = clean(p.name, 24) || 'Rider'
  p.wins = tally(p.wins)
  p.xp = tally(p.xp)
  p.skin = Number.isInteger(p.skin) ? Math.max(0, Math.min(255, p.skin)) : 0
  accounts.set(p.id, p)
  auth.set(p.key, p)
}
// Every list which is later resolved through accounts.get() must point at a real profile.
const known = (v, self) => [...new Set(arr(v))].filter((id) => accounts.has(id) && id !== self)
for (const p of accounts.values()) {
  p.friends = known(p.friends, p.id)
  p.requests = known(p.requests, p.id)
}
const savedClans = arr(saved.clans).flatMap((c) => {
  if (!isText(c?.id) || !isText(c.name) || !isText(c.tag)) return []
  c.members = known(c.members)
  c.requests = known(c.requests).filter((id) => !c.members.includes(id))
  if (!c.members.length) return []
  if (!c.members.includes(c.leader)) c.leader = c.members[0]
  return [c]
})
const publicNames = new Map([
  ['public', 'The Frontier'],
  ['railway', 'Railway Saloon'],
  ['midnight', 'Midnight Saloon'],
])
const privateRooms = new Map(
  arr(saved.lobbies)
    .filter((lobby) => isText(lobby?.code) && isText(lobby.name))
    .map((lobby) => [lobby.code, lobby]),
)
const digest = (t) => createHash('sha256').update(t).digest('hex')
let pending = false
let saveTimer
function save() {
  clearTimeout(saveTimer)
  if (!pending) return
  try {
    fs.mkdirSync(dirname(file), { recursive: true })
    const snapshot = {
      version: 2,
      accounts: [...accounts.values()],
      clans: clans.records(),
      lobbies: [...privateRooms.values()],
    }
    fs.writeFileSync(file + '.tmp', JSON.stringify(snapshot), { mode: 0o600 })
    fs.renameSync(file + '.tmp', file)
    pending = false
  } catch (e) {
    console.error('Cannot persist profiles:', e.message)
    // A temporary file lock must not suppress all subsequent profile writes.
    saveTimer = setTimeout(save, 2000).unref()
  }
}
function dirty() {
  if (!pending) {
    pending = true
    saveTimer = setTimeout(save, 80)
  }
}
const clans = clanRegistry(savedClans, { accounts, sessions, summary, clean })
function createIdentity() {
  const token = randomBytes(32).toString('hex')
  const p = {
    id: randomBytes(10).toString('hex'),
    key: digest(token),
    name: 'Rider',
    skin: 0,
    wins: 0,
    xp: 0,
    friends: [],
    requests: [],
  }
  accounts.set(p.id, p)
  auth.set(p.key, p)
  dirty()
  return { token, p }
}
function send(ws, data) {
  if (ws?.readyState === 1) {
    if (ws.bufferedAmount > 1048576) return ws.terminate()
    ws.send(JSON.stringify(data))
  }
}
const error = (ws, message) => send(ws, { t: 'error', message })
function cast(r, msg, ignore) {
  for (const s of r.users.values()) if (s !== ignore) send(s.ws, msg)
}
function wardrobe(p, m) {
  if (Number.isInteger(m.skin)) p.skin = Math.max(0, Math.min(255, m.skin))
  p.look ??= {}
  for (const [field, max] of Object.entries({ mustache: 8, hat: 5, face: 5, accent: 5, pet: 4 })) {
    const value = m.look?.[field]
    p.look[field] = clamp(Number.isInteger(value) ? value : p.look[field], max, 0)
  }
}
function player(s) {
  const { id, name, skin, look, wins, xp } = s.p
  const { x, y, z, a, run, voice, table, floor } = s
  return {
    id,
    name,
    skin,
    look,
    wins,
    xp,
    x,
    y,
    z,
    a,
    run,
    voice,
    table,
    floor,
    riding: !!s.riding,
    ...clans.fields(id),
  }
}
function update(s) {
  cast(s.room, { t: 'player', player: player(s) })
}
function summary(p, show = false) {
  const { id, name, wins, xp } = p,
    s = sessions.get(id)
  return { id, name, wins, xp, online: !!s?.ws, room: show && s?.ws ? s.room.code : null }
}
let board = [],
  ladder = []
function refresh() {
  ladder = clans.ladder()
  const all = [...accounts.values()]
  board = all
    .sort((a, b) => b.wins - a.wins || b.xp - a.xp || a.name.localeCompare(b.name))
    .slice(0, 20)
    .map((p) => summary(p))
}
function social(p) {
  return {
    clans: ladder,
    ...clans.social(p.id),
    friends: p.friends.map((id) => summary(accounts.get(id), true)),
    requests: p.requests.map((id) => summary(accounts.get(id))),
    sent: [...accounts.values()].filter((a) => a.requests.includes(p.id)).map((a) => summary(a)),
    board,
  }
}
let socialQueued = false
function notify() {
  if (socialQueued) return
  socialQueued = true
  setTimeout(() => {
    socialQueued = false
    refresh()
    for (const s of sessions.values()) if (s.ws) send(s.ws, { t: 'social', ...social(s.p) })
  }, 50)
}
function friend(s, id, remove) {
  const p = s.p,
    b = accounts.get(id)
  if (!b || id === p.id) return error(s.ws, 'Choose another rider.')
  if (remove || p.requests.includes(id)) {
    p.requests = p.requests.filter((v) => v !== id)
    b.requests = b.requests.filter((v) => v !== p.id)
    p.friends = p.friends.filter((v) => v !== id)
    b.friends = b.friends.filter((v) => v !== p.id)
    if (!remove) {
      p.friends.push(id)
      b.friends.push(p.id)
    }
  } else if (!p.friends.includes(id) && !b.requests.includes(p.id)) {
    if (b.requests.length >= 100) return error(s.ws, 'That rider has too many requests.')
    b.requests.push(p.id)
  }
  dirty()
  notify()
}

const specs = [
  ['High Noon', 30, 2],
  ['The Pit', 40, 8],
  ['Clan War', 40, 8],
  ['Quickdraw', 15, 2],
  ...partySpecs,
  ['Mine Cart', 25, 6],
  ['Eclipse', 60, 2],
]
const isParty = (g) => g.id === 4 || g.id === 5
const tableFloor = (id) => (id === 6 ? 1 : id === 7 ? 2 : 0)
const TICK = 250
const offline = env.PRACTICE_ONLY === '1',
  feed = createFeed(),
  previews = new Map()
const leadIns = new Map()
let sampleAt = 0
let quotes = new Map(),
  broadcastAt = 0,
  readAt = 0
const fresh = (row, now = Date.now()) => !!row && row.price > 0 && now - row.ts <= 8000
const markets = () =>
  [...quotes.values()].map((r) => ({ ...r, fresh: fresh(r), maxLeverage: Math.min(20, r.maxLeverage) }))
const practice = (g) => g.coin === 'PDX'
const available = (g) => practice(g) || fresh(quotes.get(g.coin))
const leverageCap = (g) => Math.min(20, quotes.get(g.coin)?.maxLeverage ?? 20)
function refreshPreview(g) {
  if (practice(g) || !available(g)) return
  const coin = g.coin,
    cached = previews.get(coin)
  if (cached && Date.now() - cached.at < 21000) return
  const record = { at: Date.now(), data: cached?.data ?? [] }
  previews.set(coin, record)
  feed
    .history(coin)
    .then((data) => {
      record.data = data
    })
    .catch(() => {})
}
function cancel(g) {
  g.void = true
  g.paused = 0
  g.phase = 'result'
  g.winners = []
  g.deadline = 0
  for (const v of g.seats)
    Object.assign(v, initial(), {
      leverage: v.leverage,
      side: 0,
      entry: null,
      traded: false,
      pnl: 0,
      ready: false,
    })
  publish(g)
}
function handleConfig(s, t, m) {
  const g = s.room.tables[s.table],
    id = s.p.id
  if (!g || isParty(g)) return
  const v = g.seats.find((v) => v.id === id)
  if (t === 'bracket') {
    if (g.phase !== 'live' || g.paused || !available(g) || Date.now() >= g.deadline)
      return error(s.ws, 'Orders unavailable.')
    const message = bracket(g, v, m)
    if (message) return error(s.ws, message)
    send(s.ws, { t: 'notice', message: m.stop || m.take ? 'Exit orders updated' : 'Exit orders cleared' })
    return publish(g)
  }
  if (g.phase === 'live') return error(s.ws, 'Position sizing is locked during the round.')
  if (t === 'market') {
    if (g.phase === 'countdown' || g.seats[0]?.id !== id)
      return error(s.ws, 'Only the first seated trader can choose before countdown.')
    if (m.coin !== 'PDX' && !fresh(quotes.get(m.coin))) return error(s.ws, 'No fresh market quote.')
    if (g.coin === m.coin) return
    if (g.phase === 'result') clearRound(g)
    g.coin = m.coin
    for (const player of g.seats) {
      player.ready = false
      if (player.leverage > leverageCap(g)) player.leverage = 1
    }
    refreshPreview(g)
    wait(g)
  } else {
    if (!LEVERS.includes(m.leverage) || m.leverage > leverageCap(g))
      return error(s.ws, 'Choose an available leverage.')
    if (g.phase === 'result') clearRound(g)
    g.seats.find((a) => a.id === id).leverage = m.leverage
    publish(g)
  }
}
if (!offline) feed.start()
function makeRoom(code) {
  const r = { code, users: new Map(), empty: 0 }
  r.show = (s) => {
    if (!s.ws) return
    if (s.floor === 4) send(s.ws, { t: 'jack', state: r.jack.state(s.p.id) })
    if (s.floor === 4 || s.floor === 5) send(s.ws, { t: 'midway', state: r.midway.state(s.p.id) })
  }
  r.jack = makeJack(() => {
    for (const s of r.users.values())
      if (s.floor === 4 && s.ws) send(s.ws, { t: 'jack', state: r.jack.state(s.p.id) })
  })
  r.midway = midway(() => {
    for (const s of r.users.values())
      if ((s.floor === 4 || s.floor === 5) && s.ws) send(s.ws, { t: 'midway', state: r.midway.state(s.p.id) })
  })
  r.tables = specs.map(([name, duration, cap], id) => ({
    r,
    id,
    name,
    duration,
    cap,
    coin: offline ? 'PDX' : (['BTC', 'ETH', 'HYPE', 'SOL', null, null, 'DOGE', 'BTC'][id] ?? 'PDX'),
    paused: 0,
    void: false,
    phase: 'idle',
    deadline: 0,
    price: 100,
    history: [100],
    trades: [],
    seats: [],
    winners: [],
  }))
  for (const g of r.tables) if (isParty(g)) resetParty(g)
  rooms.set(code, r)
  return r
}
for (const code of publicNames.keys()) makeRoom(code)
function lobby(code) {
  const info = privateRooms.get(code)
  return { roomName: info?.name ?? publicNames.get(code), owner: info?.owner ?? null }
}
function privateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let c
  do {
    c = Array.from({ length: 6 }, () => chars[randomInt(chars.length)]).join('')
  } while (rooms.has(c) || privateRooms.has(c) || c === 'CREATE' || c === 'PUBLIC')
  return c
}
// Every open room is ticked 20 times a second and every private lobby is saved
// for good, so neither may grow with the number of "create" requests.
const MAX_ROOMS = Number(env.MAX_ROOMS) || 400,
  MAX_OWNED = 8
const vacant = (code) => !rooms.get(code)?.users.size
function makeSpace(p, creating) {
  if (creating && p) {
    const owned = [...privateRooms.values()].filter((lobby) => lobby.owner === p.id)
    let extra = owned.length - MAX_OWNED + 1
    // The map keeps insertion order, so the oldest vacant lobbies go first.
    for (const old of owned) {
      if (extra <= 0) break
      if (!vacant(old.code)) continue
      privateRooms.delete(old.code)
      rooms.delete(old.code)
      dirty()
      extra--
    }
    if (extra > 0) return 'You own ' + MAX_OWNED + ' lobbies with riders inside. Reuse one of them.'
  }
  if (rooms.size < MAX_ROOMS) return
  // Saved lobbies reopen on demand, so the longest-empty private room can go early.
  let oldest
  for (const r of rooms.values())
    if (!publicNames.has(r.code) && !r.users.size && (!oldest || r.empty < oldest.empty)) oldest = r
  if (!oldest) return 'Every private room is busy. Try a public saloon.'
  rooms.delete(oldest.code)
}
function tableInfo(g, viewer) {
  if (isParty(g)) return { ...partyState(g, viewer), floor: 0 }
  const { id, name, duration, phase, price, history, winners, cap } = g
  const left = Math.max(0, Math.ceil((g.deadline - (g.paused || Date.now())) / 1000))
  const pre = phase !== 'live' && phase !== 'result'
  const nowPrice = pre && !practice(g) ? (quotes.get(g.coin)?.price ?? null) : price
  return {
    id,
    name,
    floor: tableFloor(id),
    duration,
    cap,
    phase,
    left,
    coin: g.coin,
    feedStatus: g.void
      ? 'void'
      : practice(g)
        ? 'practice'
        : g.paused
          ? 'paused'
          : available(g)
            ? 'live'
            : 'stale',
    maxLeverage: leverageCap(g),
    startBalance: START,
    preview: pre ? (previews.get(g.coin)?.data ?? []) : [],
    before: pre ? [] : (g.before ?? []),
    price: nowPrice,
    history: pre ? (nowPrice == null ? [] : [nowPrice]) : history,
    trades: g.trades,
    winners,
    seats: g.seats.map(
      ({
        id,
        name,
        team,
        ready,
        side,
        pnl,
        bot,
        traded,
        entry,
        last,
        leverage,
        fees,
        equity,
        size,
        liqPrice,
        liquidated,
        stop,
        take,
        exitReason,
      }) => ({
        ...clans.fields(id),
        id,
        name,
        team,
        ready,
        side,
        pnl,
        bot,
        traded,
        entry,
        leverage,
        fees,
        equity,
        size,
        liqPrice,
        liquidated,
        stop: viewer === id ? stop : null,
        take: viewer === id ? take : null,
        exitReason,
        last: Math.max(-1, last - 1),
      }),
    ),
  }
}
function publish(g) {
  if (g.id === 5 || g.seats.some((v) => v.take != null || v.stop != null)) {
    for (const s of g.r.users.values()) send(s.ws, { t: 'table', table: tableInfo(g, s.p.id) })
  } else cast(g.r, { t: 'table', table: tableInfo(g) })
}
function seat(id, name, team, bot = false) {
  return {
    ...initial(),
    id,
    name,
    team,
    ready: bot,
    bot,
    side: 0,
    pnl: 0,
    entry: null,
    last: -1,
    traded: false,
  }
}
function addSeat(g, s, team) {
  const n = g.seats.filter((v) => v.team === 0).length
  g.seats.push(seat(s.p.id, s.p.name, team ?? (n > g.seats.length - n ? 1 : 0)))
  s.table = g.id
  update(s)
}
function clearRound(g, keep = false) {
  g.seats = g.seats
    .filter((v) => !v.bot)
    .map((v) => ({ ...seat(v.id, v.name, v.team), leverage: v.leverage, ready: keep && v.ready }))
  g.paused = 0
  g.void = false
  g.history = [100]
  g.trades = []
  g.price = 100
  g.winners = []
  g.deadline = 0
  if (isParty(g)) resetParty(g)
  g.phase = g.seats.length ? 'waiting' : 'idle'
}
function wait(g) {
  if (g.seats.length && g.seats.every((v) => v.ready)) {
    g.phase = 'countdown'
    g.deadline = Date.now() + 3000
  } else {
    g.phase = g.seats.length ? 'waiting' : 'idle'
    g.deadline = 0
  }
  publish(g)
}
function leave(s) {
  const g = s.room.tables[s.table]
  if (!g) return
  s.table = -1
  g.seats = g.seats.filter((v) => v.id !== s.p.id)
  if (!g.seats.some((v) => !v.bot)) {
    clearRound(g)
    publish(g)
  } else if (g.phase === 'waiting' || g.phase === 'countdown') wait(g)
  else if (g.id === 4 && g.phase === 'live') tick(g, Date.now())
  else publish(g)
  update(s)
}
function sit(s, id) {
  if (!Number.isInteger(id) || !s.room.tables[id]) return error(s.ws, 'Unknown table.')
  const g = s.room.tables[id]
  if (s.floor !== tableFloor(id)) return error(s.ws, 'Visit the table on its floor first.')
  if (s.table === id) return send(s.ws, { t: 'table', table: tableInfo(g, s.p.id) })
  if (g.phase === 'live') return error(s.ws, 'Round underway. Join after the result.')
  if (g.seats.filter((v) => !v.bot).length >= g.cap) return error(s.ws, 'Table full.')
  const team = id === 2 ? clans.side(g.seats, s.p.id) : null
  if (typeof team === 'string') return error(s.ws, team)
  leave(s)
  if (g.phase === 'result') clearRound(g)
  addSeat(g, s, team)
  if (!isParty(g)) refreshPreview(g)
  wait(g)
}
function ready(s) {
  const g = s.room.tables[s.table]
  if (!g) return error(s.ws, 'Take a seat first.')
  if (g.phase === 'live' || g.phase === 'countdown') return
  if (!isParty(g) && !available(g)) return error(s.ws, 'No fresh quote. Wait or select PDX practice.')
  if (g.phase === 'result') clearRound(g)
  g.seats.find((v) => v.id === s.p.id).ready = true
  wait(g)
}
function trade(s, side) {
  const g = s.room.tables[s.table]
  if (!g || isParty(g) || g.phase !== 'live' || Date.now() >= g.deadline || ![-1, 0, 1].includes(side)) return
  const v = g.seats.find((v) => v.id === s.p.id)
  if (v.last === g.history.length || v.liquidated || g.paused || !available(g)) return
  fill(g, v, side)
  publish(g)
}
function start(g) {
  if (!isParty(g) && (!available(g) || g.seats.some((v) => v.leverage > leverageCap(g)))) {
    for (const v of g.seats) {
      v.ready = false
      if (v.leverage > leverageCap(g)) v.leverage = 1
    }
    return wait(g)
  }
  const n = g.seats.length
  const bots = g.id === 2 ? Math.abs(g.seats.reduce((sum, v) => sum + (v.team ? 1 : -1), 0)) : n === 1 ? 1 : 0
  for (let k = 0; k < bots; k++) {
    const team = g.seats.filter((v) => !v.team).length > g.seats.length / 2 ? 1 : 0
    g.seats.push(
      seat('house-' + g.id + '-' + k, ['Doc', 'Calamity', 'Jesse', 'Belle'][k] + ' · House', team, true),
    )
  }
  if (isParty(g)) {
    startParty(g, Date.now())
    publish(g)
    return
  }
  g.price = practice(g) ? 100 : quotes.get(g.coin).price
  g.before = practice(g) ? [] : (leadIns.get(g.coin) ?? []).slice(-65, -1)
  g.history = [g.price]
  for (const v of g.seats) if (v.bot) v.leverage = g.seats[0].leverage
  g.phase = 'live'
  g.deadline = Date.now() + g.duration * 1000
  g.next = g.deadline - g.duration * 1000 + TICK
  g.trend = 0
  g.shift = 0
  for (const v of g.seats) if (v.bot) fill(g, v, Math.random() < 0.5 ? -1 : 1)
  publish(g)
}
function finish(g) {
  g.phase = 'result'
  g.deadline = 0
  for (const v of g.seats) {
    fill(g, v, 0)
    v.pnl = +v.pnl.toFixed(6)
    v.ready = false
  }
  const active = g.seats.filter((v) => v.traded && !v.liquidated)
  if (g.id === 2) {
    const scores = [0, 1].map((t) => {
      const team = g.seats.filter((v) => v.team === t)
      return team.some((v) => v.traded && !v.liquidated)
        ? team.reduce((sum, v) => sum + v.pnl, 0) / team.length
        : -Infinity
    })
    g.winners = active.filter((v) => scores[v.team] === Math.max(...scores)).map((v) => v.id)
  } else {
    const top = Math.max(...active.map((v) => v.pnl))
    g.winners = active.filter((v) => v.pnl === top).map((v) => v.id)
  }
  award(g, active)
}
function award(g, active) {
  for (const v of active)
    if (!v.bot) {
      const s = sessions.get(v.id)
      if (!s) continue
      const win = g.winners.includes(v.id)
      s.p.wins += Number(win)
      s.p.xp += win ? 50 : 20
      update(s)
    }
  // Commit both players' awards before emitting the result. A Windows process
  // termination can bypass the signal handlers and the debounced save.
  pending = true
  save()
  notify()
  publish(g)
}
function tick(g, now) {
  if (g.phase === 'countdown') {
    if (now >= g.deadline) return start(g)
    const left = Math.ceil((g.deadline - now) / 1000)
    if (g.count !== left) {
      g.count = left
      publish(g)
    }
  }
  if (g.phase !== 'live') return
  if (isParty(g)) {
    if (tickParty(g, now)) {
      if (g.phase === 'result')
        award(
          g,
          g.seats.filter((v) => v.played),
        )
      else publish(g)
    }
    return
  }
  if (!available(g)) {
    if (!g.paused) {
      g.paused = now
      publish(g)
    }
    if (now - g.paused >= 20000) cancel(g)
    return
  }
  if (g.paused) {
    const delay = now - g.paused
    if (delay >= 20000) return cancel(g)
    g.deadline += delay
    g.next += delay
    g.paused = 0
    publish(g)
  }
  if (now < g.next) return
  while (g.next <= Math.min(now, g.deadline)) {
    // All traders earn the same percentage move for identical exposure.
    // House decisions use only past ticks and never the next price.
    if (practice(g)) {
      if (g.shift-- <= 0) {
        g.trend = (Math.random() - 0.5) * 0.31
        g.shift = 5 + randomInt(11)
      }
      const delta = (g.trend + (Math.random() + Math.random() - 1) * 0.42) * (g.id === 6 ? 2.5 : 1)
      const previous = g.price
      g.price = +(previous * (1 + delta / 100)).toFixed(3)
    } else g.price = quotes.get(g.coin).price
    g.history.push(g.price)
    for (const v of g.seats) {
      mark(g, v)
      if (v.bot && !v.liquidated && Math.random() < (practice(g) ? 0.075 : 0.012)) {
        const before = g.history[Math.max(0, g.history.length - 7)]
        fill(g, v, (g.price > before ? 1 : -1) * (Math.random() < 0.28 ? -1 : 1))
      }
    }
    g.next += TICK
  }
  if (now >= g.deadline) finish(g)
  else publish(g)
}

// Use the open road in front of the depot. Check current positions so that
// people walking away from the spawn point free up their spot immediately.
function streetArrival(room) {
  const street = [...room.users.values()].filter((s) => s.floor === 3)
  let best, clearance = -1
  for (const z of [26, 28, 30, 32, 34]) {
    for (const x of [0, -1.8, 1.8, -3.6, 3.6, -5.4, 5.4]) {
      const gap = Math.min(...street.map((s) => Math.hypot(s.x - x, s.z - z)))
      if (gap >= 1.7) return { x, z }
      if (gap > clearance) {
        clearance = gap
        best = { x, z }
      }
    }
  }
  return best
}
function spawn(p, room, ws) {
  return {
    p,
    room,
    ws,
    ...streetArrival(room),
    y: 0,
    a: 0,
    run: false,
    voice: false,
    floor: 3,
    table: -1,
  }
}
function remove(s) {
  const r = s.room
  leave(s)
  r.jack.leave(s.p.id)
  r.users.delete(s.p.id)
  sessions.delete(s.p.id)
  cast(r, { t: 'gone', id: s.p.id })
  if (!r.users.size) r.empty = Date.now()
  notify()
}
function join(ws, m) {
  const target = clean(m.room, 16) || 'public'
  const creating = target.toLowerCase() === 'create'
  const code = creating
    ? privateCode()
    : publicNames.has(target.toLowerCase())
      ? target.toLowerCase()
      : target.toUpperCase()
  let room = rooms.get(code)
  if (!room && !creating && !privateRooms.has(code))
    return error(ws, 'Room not found. Check the invite code.')
  let token = ws.token || clean(m.token, 96)
  let p = auth.get(digest(token))
  if (room && room.users.size >= 32 && !room.users.has(p?.id))
    return error(ws, 'Room full. Try a private room.')
  if (!room) {
    const problem = makeSpace(p, creating)
    if (problem) return error(ws, problem)
    room = makeRoom(code)
  }
  if (!p) ({ token, p } = createIdentity())
  p.name = clean(m.name, 24) || p.name
  if (creating)
    privateRooms.set(code, { code, owner: p.id, name: clean(m.roomName, 32) || p.name + '’s Saloon' })
  wardrobe(p, m)
  let s = sessions.get(p.id)
  if (s) {
    if (s.ws && s.ws !== ws) {
      s.ws.session = null
      s.ws.close(4001, 'Joined from another window')
    }
    if (s.room !== room) {
      remove(s)
      s = null
    }
  }
  s = s || spawn(p, room, ws)
  if (s.voice) cast(room, { t: 'voice', id: p.id, on: false }, s)
  s.ws = ws
  s.voice = false
  s.expire = 0
  ws.session = s
  ws.token = token
  room.users.set(p.id, s)
  sessions.set(p.id, s)
  const table = room.tables[s.table]
  if (table) table.seats.find((v) => v.id === p.id).name = p.name
  dirty()
  refresh()
  notify()
  send(ws, {
    t: 'welcome',
    id: p.id,
    token,
    room: code,
    private: !publicNames.has(code),
    ...lobby(code),
    players: [...room.users.values()].filter((u) => u.ws).map(player),
    markets: markets(),
    tables: room.tables.map((g) => tableInfo(g, p.id)),
    ...social(p),
  })
  cast(room, { t: 'player', player: player(s) }, s)
  room.show(s)
  if (table) publish(table)
}
function clamp(v, max, min = -max) {
  return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : 0
}
function dispatch(ws, m) {
  const t = m?.t
  if (t === 'join') return join(ws, m)
  const s = ws.session
  if (!s || s.ws !== ws) return
  const r = s.room,
    id = s.p.id
  switch (t) {
    case 'jack': {
      if (s.floor !== 4) return
      const issue = r.jack.input(id, s.p.name, m)
      if (typeof issue === 'string') error(ws, issue)
      break
    }
    case 'midway':
      if (s.floor === (['fire', 'ready'].includes(m.action) ? 5 : 4)) r.midway.input(id, s.p.name, m)
      break
    case 'floor': {
      if (![0, 1, 2, 3, 4, 5, 6, 7].includes(m.floor) || m.floor === s.floor) return
      if (s.floor === 4) r.jack.leave(id)
      leave(s)
      const [x, z, a] =
        m.floor === 3
          ? [
              [-11, 20, -1.57],
              [11, -20, 1.57],
              [0, -30, 3.14],
              [0, 15, 0],
              [11, 0, 1.57],
              [-11, 0, -1.57],
              [11, 20, 1.57],
              [-11, -20, -1.57],
            ][s.floor]
          : [0, 9.5, 0]
      Object.assign(s, { floor: m.floor, riding: false, x, y: 0, z, a, run: false })
      update(s)
      r.show(s)
      break
    }
    case 'rename': {
      const info = privateRooms.get(r.code)
      if (info?.owner !== id) return error(ws, 'Only the private lobby owner can rename it.')
      const name = clean(m.name, 32)
      if (!name) return error(ws, 'Choose a lobby name.')
      info.name = name
      dirty()
      cast(r, { t: 'lobby', ...lobby(r.code) })
      break
    }
    case 'clan': {
      const problem = clans.act(id, m)
      if (problem) return error(ws, problem)
      dirty()
      notify()
      const changed = new Set([id, m.to])
      for (const rider of sessions.values()) {
        if (!rider.ws) continue
        if (
          changed.has(rider.p.id) ||
          (m.action === 'edit' && clans.fields(rider.p.id).clanId === clans.fields(id).clanId)
        ) {
          update(rider)
          if (rider.table === 2) publish(rider.room.tables[2])
        }
      }
      break
    }
    case 'look':
      wardrobe(s.p, m)
      dirty()
      update(s)
      break
    case 'toss':
    case 'guess': {
      const g = r.tables[s.table]
      if (g && isParty(g) && partyInput(g, id, m, Date.now())) publish(g)
      break
    }
    case 'invite': {
      const target = r.users.get(m.to),
        g = r.tables[s.table]
      if (m.table === 26 && r.jack.chair(id) < 5) {
        if (!target?.ws || target === s || target.table !== -1 || r.jack.chair(m.to) != null)
          return error(ws, 'That player is busy.')
        if (Date.now() - (s.invited || 0) < 2000) return error(ws, 'Wait before sending another invite.')
        s.invited = Date.now()
        send(target.ws, { t, from: id, name: s.p.name, table: 26, floor: 4 })
        send(ws, { t: 'notice', message: 'Invited ' + target.p.name })
        return
      }
      if (
        !g ||
        !target?.ws ||
        target === s ||
        target.table !== -1 ||
        g.phase !== 'waiting' ||
        g.seats.length >= g.cap
      )
        return error(ws, 'Invite from a waiting table with an empty seat.')
      if (Date.now() - (s.invited || 0) < 2000) return error(ws, 'Wait a moment before inviting again.')
      s.invited = Date.now()
      send(target.ws, { t, from: id, name: s.p.name, table: g.id, floor: tableFloor(g.id) })
      send(ws, { t: 'notice', message: 'Invite sent to ' + target.p.name })
      break
    }
    case 'move': {
      if (!Number.isFinite(m.x) || !Number.isFinite(m.z)) return
      s.x = clamp(m.x, s.floor === 3 ? 90 : 27)
      s.y = clamp(m.y, 1.4, 0)
      s.z = clamp(m.z, s.floor === 3 ? 90 : 13)
      s.a = Number.isFinite(m.a) ? m.a % (Math.PI * 2) : 0
      s.run = !!m.run
      s.riding = s.floor === 3 && !!m.riding
      cast(r, { t, id, riding: s.riding, floor: s.floor, x: s.x, y: s.y, z: s.z, a: s.a, run: s.run }, s)
      break
    }
    case 'voice':
      s.voice = !!m.on
      cast(r, { t, id, on: s.voice })
      break
    case 'rtc': {
      const other = r.users.get(m.to)
      if (other && other !== s && s.voice && other.voice && m.data != null)
        send(other.ws, { t, from: id, data: m.data })
      break
    }
    case 'chat': {
      const text = clean(m.text, 200)
      if (text) cast(r, { t, id, name: s.p.name, text })
      break
    }
    case 'emote': {
      const emote = clean(m.emote, 32)
      if (emote) cast(r, { t, id, emote })
      break
    }
    case 'friend':
    case 'unfriend':
      friend(s, m.to, t === 'unfriend')
      break
    case 'sit':
      sit(s, m.table)
      break
    case 'leave':
      leave(s)
      break
    case 'ready':
      ready(s)
      break
    case 'market':
    case 'leverage':
    case 'bracket':
      handleConfig(s, t, m)
      break
    case 'trade':
      trade(s, m.side)
      break
  }
}
let faultAt = 0
function guard(label, run) {
  try {
    run()
  } catch (e) {
    // A fault inside the 50 ms loop would otherwise print 20 traces a second.
    if (Date.now() < faultAt) return
    faultAt = Date.now() + 5000
    console.error(label + ' failed:', e)
  }
}
wsServer.on('connection', (ws) => {
  ws.alive = true
  ws.on('pong', () => {
    ws.alive = true
  })
  ws.on('error', () => ws.terminate())
  const handshake = setTimeout(() => {
    if (!ws.session) ws.close(4000, 'Join timeout')
  }, 30000)
  let windowEnd = 0,
    count = 0,
    counts = new Map()
  const limits = new Map([
    ['move', 40],
    ['chat', 4],
    ['emote', 5],
    ['join', 4],
    ['friend', 10],
    ['unfriend', 10],
    ['voice', 8],
    ['sit', 8],
    ['market', 4],
    ['leverage', 6],
    ['bracket', 5],
    ['trade', 12],
    ['look', 8],
    ['toss', 8],
    ['guess', 8],
    ['clan', 6],
    ['jack', 6],
    ['midway', 6],
    ['floor', 5],
    ['rename', 4],
  ])
  ws.on('message', (data, binary) => {
    if (binary) return
    const now = Date.now()
    if (now >= windowEnd) {
      windowEnd = now + 1000
      counts.clear()
      count = 0
    }
    if (++count > 180) return ws.close(4008, 'Too many messages')
    let m
    try {
      m = JSON.parse(data)
    } catch {
      return
    }
    if (typeof m?.t !== 'string') return
    const n = (counts.get(m.t) || 0) + 1
    counts.set(m.t, n)
    if (n > (limits.get(m.t) || 100)) return
    // One malformed request must not end the process for everybody else.
    guard('Message ' + clean(m.t, 16), () => dispatch(ws, m))
  })
  ws.on('close', () => {
    clearTimeout(handshake)
    const s = ws.session
    if (!s || s.ws !== ws) return
    s.ws = null
    s.expire = Date.now() + 20000
    s.run = false
    s.voice = false
    s.y = 0
    cast(s.room, { t: 'gone', id: s.p.id })
    notify()
  })
})
setInterval(() => {
  for (const ws of wsServer.clients) {
    if (!ws.alive) {
      ws.terminate()
      continue
    }
    ws.alive = false
    ws.ping()
  }
}, 15000).unref()
setInterval(() => {
  const now = Date.now()
  if (now >= readAt) {
    readAt = now + 100
    quotes = new Map(feed.snapshot().map((v) => [v.coin, v]))
  }
  if (now >= sampleAt) {
    if (sampleAt && now - sampleAt > 350) leadIns.clear()
    sampleAt = now + 250
    for (const [coin, row] of quotes) {
      if (!fresh(row, now)) {
        leadIns.delete(coin)
        continue
      }
      const tape = leadIns.get(coin) ?? []
      tape.push(row.price)
      if (tape.length > 65) tape.shift()
      leadIns.set(coin, tape)
    }
  }
  if (now >= broadcastAt) {
    broadcastAt = now + 1000
    const list = markets()
    for (const r of rooms.values())
      if (r.users.size) {
        cast(r, { t: 'markets', markets: list })
        for (const g of r.tables) {
          if (isParty(g) || practice(g) || g.phase === 'result' || g.phase === 'live') continue
          refreshPreview(g)
          publish(g)
        }
      }
  }
  for (const s of sessions.values()) if (!s.ws && s.expire <= now) remove(s)
  for (const r of rooms.values()) {
    if (!publicNames.has(r.code) && r.empty && now - r.empty > 1800000 && !r.users.size) {
      rooms.delete(r.code)
      continue
    }
    guard('Silver Ace', () => r.jack.tick(now))
    guard('Midway', () => r.midway.tick(now))
    for (const g of r.tables) guard(g.name, () => tick(g, now))
  }
}, 50).unref()
for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, () => {
    feed.stop()
    save()
    process.exit(0)
  })
server.listen(Number(env.PORT || 4173), env.HOST || '0.0.0.0', () => {
  console.log(
    'Frontier listening on ' + (env.KEY_FILE ? 'https' : 'http') + '://localhost:' + server.address().port,
  )
})
