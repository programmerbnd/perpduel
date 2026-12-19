// Frontispiece. The two engravings are painted once; the compositor turns the drum.
const root = document.createElement('section')
root.id = 'frontierIntro'
root.setAttribute('aria-label', 'PerpDuel introduction')
root.innerHTML = `
<canvas class="iv-country" aria-hidden="true"></canvas>
<div class="iv-title"><span>★ &nbsp; MERCY SWITCH &nbsp; ★</span><strong>PERPDUEL</strong><span>PVP FOR PERPS</span></div>
<div class="iv-drum"><canvas aria-hidden="true"></canvas></div>
<div class="iv-burst"></div>
<div class="iv-head"><b>★ &nbsp; PERPDUEL</b><div><button id="introMute" type="button"></button><button id="introSkip" type="button">Skip ↗</button></div></div>
<div class="iv-controls">
<div class="iv-wait"><div class="iv-meter"><i></i></div></div>
<button id="introDraw" hidden type="button">DRAW</button>
<small role="status" aria-live="polite"></small>
</div>
<div class="iv-foot">MERCY SWITCH<span>◆</span>PAPER TRADING</div>`
document.body.append(root)
const get = (s) => root.querySelector(s)
const draw = get('#introDraw'),
  skip = get('#introSkip'),
  mute = get('#introMute'),
  label = get('small'),
  meter = get('.iv-meter i')
const after = new Map()
for (const n of document.body.children)
  if (n !== root && n instanceof HTMLElement && !n.inert) {
    after.set(n, true)
    n.inert = true
  }
let seed = 13109
const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const tau = Math.PI * 2
function background() {
  const c = get('.iv-country')
  c.width = 1920
  c.height = 1080
  const g = c.getContext('2d'),
    grad = g.createLinearGradient(0, 0, 0, 865)
  for (const [i, v] of [
    [0, '#020512'],
    [0.42, '#0c2141'],
    [0.8, '#364467'],
    [1, '#ec8b42'],
  ])
    grad.addColorStop(i, v)
  g.fillStyle = grad
  g.fillRect(0, 0, 1920, 1080)
  for (let j = 0; j < 1500; j++) {
    g.fillStyle = 'rgba(255,255,255,' + rnd() * 0.46 + ')'
    g.fillRect(rnd() * 1920, rnd() * 770, 1 + rnd(), 1 + rnd())
  }
  function ridge(y, col, crags, start) {
    g.beginPath()
    g.moveTo(0, 1080)
    let h = y
    for (let x = 0; x < 1920; x += 3) {
      h += (rnd() - 0.5) * 5 + (y - h) * 0.03
      const u = x / 1920
      const k = crags.reduce(
        (e, [a, b, m]) => Math.max(e, Math.max(0, Math.min(1, (b - Math.abs(u - a)) / 0.017)) * m),
        0,
      )
      g.lineTo(x, h - k - Math.pow(Math.abs(u - 0.5) * 2, 3) * start)
    }
    g.lineTo(1920, 1080)
    g.fillStyle = col
    g.fill()
  }
  ridge(
    756,
    '#1b2344',
    [
      [0.12, 0.065, 130],
      [0.178, 0.018, 94],
      [0.22, 0.025, 45],
      [0.82, 0.07, 103],
      [0.74, 0.019, 80],
      [0.885, 0.04, 178],
    ],
    84,
  )
  ridge(
    798,
    '#121b33',
    [
      [0.04, 0.09, 90],
      [0.95, 0.032, 179],
      [0.988, 0.074, 124],
    ],
    93,
  )
  ridge(868, '#060a16', [], 129)
  // Telegraph line and crossarms
  for (let side of [1, -1]) {
    g.save()
    if (side === -1) {
      g.translate(1920, 0)
      g.scale(-1, 1)
    }
    g.strokeStyle = g.fillStyle = '#060a16'
    for (let j = 0; j < 7; j++) {
      const scale = Math.pow(0.68, j),
        x = 780 - 665 * scale,
        y = 851 - 321 * scale
      g.fillRect(x - 5 * scale, y, 10 * scale, 358 * scale)
      for (let m of [18, 40]) {
        g.fillRect(x - 42 * scale, y + m * scale, 84 * scale, 5 * scale)
        for (let a of [-36, -13, 13, 36]) {
          g.fillRect(x + (a - 2) * scale, y + (m - 7) * scale, 4 * scale, 8 * scale)
          g.lineWidth = Math.max(0.72, 1.9 * scale)
          g.beginPath()
          g.moveTo(x + a * scale, y + (m - 5) * scale)
          const px = j ? scale / 0.68 : 1.65
          g.quadraticCurveTo(
            780 - ((665 - a) * (px + scale)) / 2,
            851 - (221 - m) * scale,
            780 - (665 - a) * px,
            851 - (326 - m) * px,
          )
          g.stroke()
        }
      }
    }
    g.restore()
  }
  const edge = g.createRadialGradient(960, 515, 92, 960, 515, 1040)
  edge.addColorStop(0, '#0000')
  edge.addColorStop(1, '#000b')
  g.fillStyle = edge
  g.fillRect(0, 0, 1920, 1080)
}
function cylinder() {
  const c = get('.iv-drum canvas')
  c.width = c.height = 1024
  const g = c.getContext('2d')
  g.translate(512, 512)
  function metal(values, angle = 0) {
    const v = g.createConicGradient?.(angle, 0, 0) || g.createLinearGradient(-460, 0, 460, 0)
    const tint = (x) => {
      const l = parseInt(x, 16)
      return values[0] === '4f'
        ? 'rgb(' + [l * 1.23, l * 0.91, l * 0.51].join(',') + ')'
        : 'rgb(' + [l * 0.7, l * 0.85, l * 1.1].join(',') + ')'
    }
    values.forEach((x, i) => v.addColorStop(i / values.length, tint(x)))
    v.addColorStop(1, tint(values[0]))
    return v
  }
  const nickel = metal([
    '4f',
    '17',
    '98',
    'ee',
    '9b',
    '1c',
    '4e',
    '22',
    '70',
    'bb',
    'ff',
    '68',
    '31',
    '17',
    '5a',
    'cc',
  ])
  const gunmetal = metal([
    '21',
    '12',
    '3b',
    '8b',
    '57',
    '25',
    '47',
    '17',
    '28',
    '58',
    '71',
    '32',
    '1d',
    '12',
    '35',
    '44',
  ])
  const circle = (r, color) => {
    g.fillStyle = color
    g.beginPath()
    g.arc(0, 0, r, 0, tau)
    g.fill()
  }
  circle(481, '#060a16')
  circle(475, nickel)
  circle(470, '#151515')
  circle(462, gunmetal)
  circle(437, nickel)
  circle(435, '#191919')
  circle(420, gunmetal)
  for (let j = 0; j < 460; j++) {
    g.beginPath()
    const a = rnd() * tau
    g.arc(0, 0, 85 + rnd() * 330, a, a + rnd() * 1.15)
    g.strokeStyle = j % 2 ? '#0002' : '#fff1'
    g.stroke()
  }
  for (let i = 0; i < 6; i++) {
    g.save()
    g.rotate((tau * i) / 6)
    g.fillStyle = '#060a16'
    g.fillRect(-19, -463, 38, 20)
    g.fillStyle = '#ddd'
    g.fillRect(-12, -457, 24, 3)
    g.translate(0, -269)
    circle(137, nickel)
    circle(130, '#020512')
    const bevel = g.createLinearGradient(0, -119, 0, 119)
    bevel.addColorStop(0, '#050505')
    bevel.addColorStop(0.75, '#252525')
    bevel.addColorStop(1, '#797979')
    circle(125, bevel)
    circle(112, '#020512')
    g.restore()
  }
  circle(116, nickel)
  circle(112, '#151515')
  circle(99, gunmetal)
  circle(88, nickel)
  circle(84, '#101010')
  g.beginPath()
  for (let j = 0; j < 12; j++) {
    const a = (j * tau) / 12,
      r = j % 2 ? 36 : 72
    g.lineTo(Math.sin(a) * r, -Math.cos(a) * r)
  }
  g.closePath()
  g.fillStyle = nickel
  g.fill()
  circle(29, '#161616')
  circle(23, nickel)
  circle(16, '#303030')
}
let ready = false,
  playing = false,
  closed = false,
  failed = false,
  skipPending = false,
  muted = false
try {
  muted = localStorage.sound === 'off' || localStorage.introMuted === '1'
} catch {}
function toggle() {
  mute.textContent = muted ? 'Unmute' : 'Mute'
  mute.setAttribute('aria-pressed', String(muted))
}
function stop() {
  try {
    window.introStopSound?.()
  } catch {}
}
mute.onclick = () => {
  muted = !muted
  toggle()
  if (muted) stop()
  try {
    localStorage.introMuted = muted ? '1' : '0'
  } catch {}
}
toggle()
function stage(text, pct) {
  if (ready || closed) return
  if (failed) return
  label.textContent = text
  meter.style.width = Math.max(0, Math.min(100, pct || 0)) + '%'
}
function unlock() {
  if (closed) return
  ready = true
  failed = false
  clearTimeout(watch)
  if (skipPending) return done()
  get('.iv-wait').hidden = true
  draw.hidden = false
  draw.textContent = 'DRAW'
  label.textContent = 'ENTER  /  SPACE'
  root.classList.add('iv-ready')
  if (document.activeElement === document.body) draw.focus({ preventScroll: true })
}
function done() {
  if (closed) return
  closed = true
  clearTimeout(watch)
  window.removeEventListener('keydown', key, true)
  window.removeEventListener('error', fault)
  window.removeEventListener('unhandledrejection', fault)
  for (const n of after.keys()) n.inert = false
  after.clear()
  root.remove()
  root.replaceChildren()
}
function begin() {
  if (failed) return location.reload()
  if (!ready || playing || closed) return
  playing = true
  if (!muted) {
    try {
      window.introSound?.()
    } catch {}
  }
  root.classList.add('iv-shot')
  setTimeout(done, matchMedia('(prefers-reduced-motion: reduce)').matches ? 1050 : 2040)
}
function skipNow() {
  if (ready) {
    stop()
    done()
  } else {
    skipPending = true
    skip.disabled = true
    skip.textContent = 'Skipping…'
  }
}
function key(e) {
  if (closed) return
  e.stopPropagation()
  if (e.code === 'Escape') {
    e.preventDefault()
    skipNow()
  }
  if (
    (e.code === 'Space' || e.code === 'Enter') &&
    !e.repeat &&
    document.activeElement?.tagName !== 'BUTTON'
  ) {
    e.preventDefault()
    begin()
  }
}
function fault() {
  if (closed || ready) return
  failed = true
  root.classList.add('iv-failure')
  label.textContent = 'Town unavailable. Check your connection and WebGL 2 support.'
  get('.iv-wait').hidden = true
  draw.hidden = false
  draw.textContent = 'RETRY'
}
const watch = setTimeout(fault, 28000)
draw.onclick = begin
skip.onclick = skipNow
root.addEventListener('pointerdown', (e) => e.stopPropagation())
window.addEventListener('keydown', key, true)
window.addEventListener('error', fault)
window.addEventListener('unhandledrejection', fault)
window.introStage = stage
window.introReady = unlock
stage('Opening Mercy Switch…', 5)
try {
  background()
  cylinder()
} catch {
  root.classList.add('iv-basic')
}
if (document.body.classList.contains('loaded')) unlock()
