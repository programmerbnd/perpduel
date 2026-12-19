// Cup Pong. The client renders a ballistic toss. The server owns the final
// landing point, rim hit, turn, clock and score, including house shots.
const views = new WeakMap()
const rack = [
  [0.5, 0.31],
  [0.4, 0.21],
  [0.6, 0.21],
  [0.3, 0.11],
  [0.5, 0.11],
  [0.7, 0.11],
]
const W = 800,
  H = 500,
  black = '#0b0b0d',
  pale = '#f8f2e5',
  soft = '#bdbbb5',
  dim = '#73716d'
const clamp = (x, min = 0, max = 1) => Math.max(min, Math.min(max, x))
const mirror = ([x, y]) => [1 - x, 1 - y]
const range = (x, y, alt = 0) => {
  const scale = 1 / (1.53 - 0.53 * y)
  return [W / 2 + (x - 0.5) * 615 * scale, 109 + (318 * y - alt) * scale, scale]
}
const rim = 47,
  flight = 850
const ellipse = (g, x, y, a, b, c) => {
  g.beginPath()
  g.ellipse(x, y, a, b, 0, 0, 2 * Math.PI)
  g.fillStyle = c
  g.fill()
}
const quad = (g, points, c) => {
  g.fillStyle = c
  g.beginPath()
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.closePath()
  g.fill()
}
const rect = (g, x, y, w, h, c) => {
  g.fillStyle = c
  g.fillRect(x, y, w, h)
}
const line = (g, [x, y], [a, b], color, width = 2) => {
  g.strokeStyle = color
  g.lineWidth = width
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(a, b)
  g.stroke()
}
const label = (g, text, x, y, sz, c, width, font = 'IBM') => {
  g.fillStyle = c
  g.font = (font === 'IBM' ? 'bold ' : '') + sz + 'px ' + font + ', monospace'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, x, y, width)
}
const offscreen = () => {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  return c
}

function makeBackground() {
  const c = offscreen(),
    g = c.getContext('2d')
  let seed = 58
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  rect(g, 0, 0, W, H, black)
  // Rail, floorboards and elliptical ambient shadows.
  for (let i = 0; i < 19; i++) {
    const x = i * 45
    rect(g, x, 0, 43, H, i % 3 ? '#1c1b1b' : '#181719')
    for (let j = 0; j < 23; j++) rect(g, x + rnd() * 40, rnd() * H, 1, rnd() * 56, '#00000047')
  }
  // Stencilled saloon stars, intentionally kept dim beside the playing lane.
  for (const x of [65, 735]) {
    ellipse(g, x, 179, 40, 40, '#4e4b48')
    ellipse(g, x, 179, 38, 38, '#141414')
    for (const r of [34, 28, 14])
      quad(
        g,
        Array.from({ length: 10 }, (_, i) => {
          const radius = i % 2 ? r * 0.46 : r
          return [x + Math.sin((i * Math.PI) / 5) * radius, 179 - Math.cos((i * Math.PI) / 5) * radius]
        }),
        r === 28 ? '#141414' : '#625f59',
      )
    for (let i = 0; i < 3; i++) rect(g, x - 22 + i * 6, 239 + i * 8, 44 - i * 12, 2, '#4e4b48')
  }
  rect(g, 0, 48, W, 7, '#4d4b47')
  rect(g, 0, 55, W, 14, black)
  ellipse(g, 400, 402, 366, 73, '#000000a8')
  const flat = (x, z, w, h, col) =>
    quad(g, [range(x, z), range(x + w, z), range(x + w, z + h), range(x, z + h)], col)
  quad(
    g,
    [range(-0.032, 1.02), range(1.032, 1.02), range(1.032, 1.02, -20), range(-0.032, 1.02, -20)],
    '#171514',
  )
  flat(-0.034, -0.037, 1.068, 1.06, black)
  flat(-0.027, -0.028, 1.054, 1.045, '#988f82')
  flat(-0.02, -0.024, 1.04, 1.038, '#514c45')
  flat(0, 0, 1, 1, '#2b2a2a')
  for (let j = 0; j < 1200; j++) {
    const [x, y] = range(rnd(), rnd())
    rect(g, x, y, 3 + rnd() * 3, 1, rnd() > 0.5 ? '#ffffff0d' : '#00000026')
  }
  flat(0.018, 0.023, 0.964, 0.954, '#aaa293')
  flat(0.025, 0.033, 0.95, 0.932, '#373636')
  for (const z of [0.05, 0.95])
    for (const x of [0.04, 0.96]) {
      const [a, b] = range(x, z)
      ellipse(g, a, b, 4, 2, pale)
    }
  for (let j = 0; j < 27; j++) flat(0.03 + j * 0.035, 0.5, 0.019, 0.006, '#a49e93')
  for (let s = 0; s < 2; s++) {
    for (let j = 0; j < 9; j++) {
      const [x, y] = range(s ? 1.014 : -0.014, 0.05 + j * 0.112)
      rect(g, x - 1.5, y - 1.5, 3, 3, soft)
    }
  }
  // Arcade inlay.
  const [, cy] = range(0.5, 0.5)
  ellipse(g, 400, cy, 96, 22, '#a19a8b')
  ellipse(g, 400, cy, 93, 20, '#262626')
  label(g, 'PERPDUEL', 400, cy, 23, '#ada69a', 144, 'Rye')
  rect(g, 0, 0, 800, 51, '#0a0a0b')
  rect(g, 0, 447, 800, 53, '#0c0c0d')
  return c
}

function drawCup(g, pos, home, fall = 0) {
  const [x, y, s] = range(...pos),
    [a, b] = range(...pos, rim)
  const R = 49 * s,
    top = R * 0.45 * s
  g.save()
  g.globalAlpha = 1 - fall
  ellipse(g, x + 4, y + 1, R * 0.91, top * 0.89, '#09090aba')
  g.translate(x, y)
  g.rotate(fall * 1.4)
  g.scale(1, 1 - fall * 0.88)
  const wall = b - y
  const tint = home ? '#393939' : '#d9d4c8'
  const mid = home ? '#666360' : '#aaa292'
  ellipse(g, 0, 0, R * 0.73, top * 0.8, black)
  quad(
    g,
    [
      [-R, wall],
      [R, wall],
      [R * 0.72, 0],
      [-R * 0.72, 0],
    ],
    black,
  )
  ellipse(g, 0, -2, R * 0.68, top * 0.75, mid)
  quad(
    g,
    [
      [-R + 2, wall],
      [R - 2, wall],
      [R * 0.68, -2],
      [-R * 0.68, -2],
    ],
    mid,
  )
  quad(
    g,
    [
      [-R * 0.8, wall],
      [R * 0.36, wall],
      [R * 0.24, 4],
      [-R * 0.56, 2],
    ],
    tint,
  )
  quad(
    g,
    [
      [-R * 0.7, wall],
      [-R * 0.49, wall],
      [-R * 0.39, -2],
      [-R * 0.53, -4],
    ],
    home ? '#8a8781' : pale,
  )
  ellipse(g, 0, wall + 3, R + 1, top + 1, black)
  ellipse(g, 0, wall, R + 1, top + 1, pale)
  ellipse(g, 0, wall, R - 4, top - 2, '#5b564f')
  ellipse(g, 0, wall + 1, R - 6, top - 4, black)
  ellipse(g, 0, wall + top * 0.25, R * 0.61, top * 0.33, home ? '#2a292a' : '#383432')
  g.restore()
}
function ball(g, x, y, r) {
  ellipse(g, x, y, r + 2, r + 2, black)
  ellipse(g, x, y, r, r, soft)
  ellipse(g, x - 1, y - 2, r * 0.83, r * 0.8, pale)
  rect(g, x - r * 0.55, y - r * 0.63, r * 0.48, r * 0.36, '#fff')
}
function clockShot(shot, near, u) {
  // Quadratic vertical motion under constant gravity. x/y are the horizontal
  // coordinates on the table, with perspective applied after integration.
  const start = [0.5, 0.96],
    target = [shot.x, shot.y]
  // Same 850 ms flight and gravity as the server, projected at 194px/metre.
  const h = rim + 0.5 * 9.81 * (flight / 1000) ** 2 * 194 * u * (1 - u)
  const p = start.map((v, k) => v + (target[k] - v) * u)
  return range(...(near ? p : mirror(p)), h)
}
function drawThrow(g, shot, near, age) {
  const u = clamp(age / flight),
    v = clamp((age - flight) / 650)
  const p = near ? [shot.x, shot.y] : mirror([shot.x, shot.y])
  if (!v) {
    const [x, y, s] = clockShot(shot, near, u)
    const [sx, sy] = range(0.5 + (p[0] - 0.5) * u, (near ? 0.96 : 0.04) * (1 - u) + p[1] * u)
    ellipse(g, sx, sy, 17 * s, 6 * s, '#000000aa')
    for (let i = 1; i <= 5; i++) {
      const [a, b] = clockShot(shot, near, Math.max(0, u - i * 0.018))
      ellipse(g, a, b, 9 - i, 9 - i, '#fff8')
    }
    ball(g, x, y, s * 15)
    return
  }
  const [a, b, s] = range(...p, rim)
  if (shot.hit >= 0) {
    if (v < 0.14) ball(g, a, b + v * 100, (1 - v * 6) * 14 * s)
    for (let i = 0; i < 19; i++) {
      const r = 56 + ((i * 27) % 85),
        angle = 2.4 * i
      const x = a + Math.sin(angle) * v * r,
        y = b + Math.cos(angle) * v * r - 141 * v * (1 - v)
      rect(g, x, y, (1 - v) * 9, (1 - v) * 9, i % 2 ? pale : soft)
    }
  } else {
    // A miss falls from rim height and skips off the felt twice.
    const h =
      v < 0.24
        ? rim * (1 - (v / 0.24) ** 2)
        : Math.max(0, Math.abs(Math.sin((v - 0.24) * Math.PI * 2.65)) * 71 * (1 - v))
    const x = p[0] + (p[0] - 0.46) * v * 0.34,
      z = p[1] + (near ? -1 : 1) * v * 0.23
    const [tx, ty] = range(x, z, h + 10),
      [fx, fy] = range(x, z)
    ellipse(g, fx, fy, 13 * s, 5 * s, '#000000a0')
    ball(g, tx, ty, s * 13)
  }
}
function aimPoint(view, t) {
  const ox = 0.059 * Math.sin(4.8 * t) + 0.015 * Math.sin(8.7 * t)
  const oy = 0.024 * Math.cos(4.1 * t)
  return { x: clamp(view.aim.x + ox), y: clamp(view.aim.y + oy) }
}
function drawAim(g, state, t) {
  const a = aimPoint(state, t)
  const [x, y, s] = range(a.x, a.y, rim)
  for (let i = 1; i < 24; i++) {
    const [u, v] = clockShot(a, true, i / 24)
    rect(g, u - 2, v - 2, 5, 5, i % 2 ? '#fffa' : '#fffd')
  }
  const [bx, by, r] = clockShot(a, true, 0)
  ball(g, bx, by, r * 14)
  for (let k = 0; k < 4; k++) {
    const dx = Math.cos((k * Math.PI) / 2),
      dy = Math.sin((k * Math.PI) / 2)
    for (const [c, w] of [
      [black, 9],
      [pale, 4],
    ])
      line(g, [x + dx * 12, y + dy * 12], [x + dx * 32, y + dy * 32], c, w)
  }
  ellipse(g, x, y, 6, 6, black)
  ellipse(g, x, y, 3, 3, pale)
}
function throwAllowed(state) {
  const q = state.q
  return q.phase === 'live' && q.turn === state.me && !q.shot && !state.sent
}
function newView(container) {
  const canvas = offscreen()
  canvas.style.cssText =
    'display:block;width:100%;height:auto;aspect-ratio:8/5;touch-action:none;user-select:none;outline-offset:-3px'
  canvas.tabIndex = 0
  canvas.setAttribute(
    'aria-label',
    'Cup Pong. Aim at a far cup. Click or release to toss. Arrow keys aim, Enter throws.',
  )
  container.replaceChildren(canvas)
  const g = canvas.getContext('2d')
  const state = {
    canvas,
    aim: { x: 0.5, y: 0.31 },
    sent: false,
    pointer: null,
    background: makeBackground(),
    frame: 0,
  }
  function point(e) {
    const r = canvas.getBoundingClientRect()
    const sx = ((e.clientX - r.left) * W) / r.width,
      sy = ((e.clientY - r.top) * H) / r.height
    if (sx < 0 || sx > W || sy < 0 || sy > H) return false
    // Inverse projection at the plane of the rims.
    const y = clamp(((sy - 109) * 1.53 + rim) / (318 + 0.53 * (sy - 109)), 0.045, 0.51)
    state.aim = { x: clamp(0.5 + ((sx - 400) * (1.53 - 0.53 * y)) / 615, 0.06, 0.94), y }
    return true
  }
  function toss() {
    if (!throwAllowed(state)) return
    const a = aimPoint(state, performance.now() * 0.001)
    state.sent = true
    state.sound('click')
    state.send('toss', a)
  }
  canvas.onpointerdown = (e) => {
    if (!throwAllowed(state) || !e.isPrimary || e.button !== 0) return
    e.preventDefault()
    state.pointer = e.pointerId
    canvas.setPointerCapture(e.pointerId)
    point(e)
  }
  canvas.onpointermove = (e) => {
    if (throwAllowed(state) && (e.pointerType === 'mouse' || state.pointer === e.pointerId)) point(e)
  }
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    if (e.pointerId === state.pointer) state.pointer = null
  }
  canvas.onpointerup = (e) => {
    if (state.pointer !== e.pointerId) return
    state.pointer = null
    if (point(e)) toss()
  }
  canvas.onkeydown = (e) => {
    if (!throwAllowed(state)) return
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' '].includes(e.key)) return
    e.stopPropagation()
    e.preventDefault()
    const k = e.shiftKey ? 0.013 : 0.035
    if (e.key === 'Enter' || e.key === ' ') {
      if (!e.repeat) toss()
      return
    }
    state.aim.x = clamp(state.aim.x + k * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft')), 0.06, 0.94)
    state.aim.y = clamp(
      state.aim.y + k * 0.65 * ((e.key === 'ArrowDown') - (e.key === 'ArrowUp')),
      0.045,
      0.51,
    )
  }
  function draw(now) {
    state.frame = 0
    if (!canvas.isConnected || !canvas.getClientRects().length) return
    const t = now / 1000,
      q = state.q,
      me = state.me
    const own = q.seats.find((v) => v.id === me),
      rival = q.seats.find((v) => v.id !== me)
    const shot = q.shot,
      near = shot?.by === me,
      age = shot ? now - state.started : 0
    const mine = q.turn === me,
      live = q.phase === 'live',
      active = throwAllowed(state)
    const landed = shot && age >= flight,
      hit = landed && shot.hit >= 0
    if (landed && !state.impact) {
      state.sound(hit ? 'win' : 'click')
      state.impact = true
    }
    g.drawImage(state.background, 0, 0)
    for (const [player, home] of [
      [rival, false],
      [own, true],
    ]) {
      for (const i of home ? [0, 1, 2, 3, 4, 5] : [3, 4, 5, 1, 2, 0]) {
        const removed = hit && shot.hit === i && near !== home
        const present = player?.cups?.[i] ?? true
        if (!present && !removed) continue
        drawCup(g, home ? mirror(rack[i]) : rack[i], home, removed ? clamp((age - flight) / 355) : 0)
      }
    }
    if (shot) drawThrow(g, shot, near, Math.max(0, age))
    if (active) drawAim(g, state, t)
    let headline = 'WAITING',
      hint = 'Clear all six cups to win'
    if (q.phase === 'countdown') {
      headline = 'DRAW IN ' + q.left
      hint = 'Aim for the far rack'
    }
    if (live) {
      headline = mine ? 'YOUR THROW' : 'THEIR THROW'
      hint = mine ? 'Aim at a cup • Release to toss' : 'Watch their throw'
      if (state.sent) hint = 'Shot locked'
      if (shot) {
        headline = near ? 'YOUR SHOT' : 'THEIR SHOT'
        hint = landed ? (hit ? 'IN THE CUP!' : 'MISS') : 'Ball in flight'
      }
    }
    if (q.phase === 'result') {
      headline = q.winners.length === 1 ? (q.winners[0] === me ? 'YOU WIN' : 'THEY WIN') : 'DRAW'
      hint = 'Round complete'
    }
    rect(g, 0, 0, 800, 51, black)
    label(g, 'YOU   ' + (own?.points ?? 0), 99, 25, 29, pale, 165)
    label(g, (rival?.points ?? 0) + '   RIVAL', 697, 25, 29, pale, 170)
    label(g, headline, 400, 25, 28, pale, 361, 'Pixel')
    for (const x of [198, 602]) rect(g, x, 12, 2, 27, dim)
    rect(g, 0, 447, W, 53, black)
    if (live && !shot) rect(g, 0, 447, W * clamp(q.left / q.duration), 4, soft)
    if (live && shot) rect(g, 0, 447, W * clamp(age / flight), 4, soft)
    label(g, hint, 400, 475, 28, pale, 736)
    canvas.style.cursor = active ? 'crosshair' : 'default'
    if (active || (shot && age < 1510)) state.frame = requestAnimationFrame(draw)
  }
  state.paint = () => {
    if (!state.frame) state.frame = requestAnimationFrame(draw)
  }
  return state
}
export function renderPong(container, q, me, send, sound) {
  let view = views.get(container)
  if (!view || view.canvas.parentNode !== container) {
    view = newView(container)
    views.set(container, view)
  }
  if (q.shot && (!view.q?.shot || view.q.shot.id !== q.shot.id || view.q.shot.start !== q.shot.start)) {
    view.started = performance.now() - clamp((q.now ?? Date.now()) - q.shot.start, 0, 1500)
    view.impact = false
    if (performance.now() - view.started < 200) sound('roll')
  }
  if (q.phase !== 'live' || q.turn !== me || q.shot || view.q?.shotNo !== q.shotNo) {
    view.sent = false
    view.pointer = null
  }
  Object.assign(view, { q, me, send, sound })
  view.paint()
}
