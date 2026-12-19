import * as T from 'three'

// A sloped glass quote board. All geometry uses the same projection as the
// printed scale. Candle widths expand until the board is full, then the
// interval doubles, keeping the entire hand and its opening price visible.
const W = 1460,
  H = 740,
  ratio = 500
const white = '#fffaf1',
  steel = '#a1a1a1',
  black = '#121212'
const valid = (x) => Number.isFinite(x) && x > 0
const fmt = (x) => (valid(x) ? Number(x.toPrecision(8)).toString() : '—')
const local = (q) => !q.coin || q.coin === 'PDX' || q.feedStatus === 'practice'
function status(q) {
  if (q.feedStatus === 'void') return 'VOID'
  if (q.feedStatus === 'paused') return 'PAUSED'
  if (local(q)) return 'PRACTICE'
  if (q.phase === 'result') return 'FINAL'
  return q.feedStatus === 'live' ? 'HL LIVE' : 'STALE'
}
const cube = new T.BoxGeometry()
const metal = new T.MeshStandardMaterial({ color: 0x656565, roughness: 0.34, metalness: 0.35 })
const bars = new T.MeshBasicMaterial()
export function makeExchange(scene, x, z) {
  const deck = new T.Group(),
    base = new T.Group()
  scene.add(base)
  base.add(deck)
  base.position.set(x, 1.03, z)
  deck.position.y = 0.12
  deck.rotation.x = 0.113
  const back = new T.Mesh(cube, metal)
  back.position.y = -0.072
  back.scale.set(2.92, 0.138, 1.48)
  deck.add(back)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d', { alpha: false })
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const board = new T.Mesh(new T.PlaneGeometry(W / ratio, H / ratio), new T.MeshBasicMaterial({ map }))
  board.rotation.x = -Math.PI / 2
  deck.add(board)
  const parts = new T.InstancedMesh(cube, bars, 240)
  parts.frustumCulled = false
  parts.instanceMatrix.setUsage(T.DynamicDrawUsage)
  deck.add(parts)
  const ring = new T.Mesh(
    new T.RingGeometry(0.012, 0.017, 24),
    new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }),
  )
  ring.rotation.x = -Math.PI / 2
  deck.add(ring)
  const obj = new T.Object3D(),
    color = new T.Color()
  function box(u, v, w, d, h, c) {
    obj.position.set((u - W / 2) / ratio, h * 0.5, (v - H / 2) / ratio)
    obj.scale.set(w / ratio, h, d / ratio)
    obj.updateMatrix()
    parts.setMatrixAt(parts.count, obj.matrix)
    parts.setColorAt(parts.count++, color.setHex(c))
  }
  function fill(x, y, w, h, c) {
    g.fillStyle = c
    g.fillRect(x, y, w, h)
  }
  // Counteract foreshortening on the felt.
  let overhead = false
  function label(txt, x, y, size, c = white, align = 'center', width = W, font = 'IBM', stretch = 2.1) {
    g.save()
    g.translate(x, y)
    g.scale(1, overhead ? stretch * 0.65 : stretch)
    g.textAlign = align
    g.textBaseline = 'middle'
    g.fillStyle = c
    g.font = (font === 'Rye' ? '' : 'bold ') + size + 'px ' + font + ',monospace'
    g.fillText(txt, 0, 0, width)
    g.restore()
  }
  function rules() {
    const grad = g.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, '#172330')
    grad.addColorStop(0.6, '#090f19')
    grad.addColorStop(1, '#101b29')
    g.fillStyle = grad
    g.fillRect(0, 0, W, H)
    for (let v = 0; v < H; v += 6) fill(0, v, W, 1, '#ffffff08')
    for (let i of [8, 16]) {
      g.strokeStyle = i === 8 ? '#d4d4d4' : '#727272'
      g.lineWidth = 2
      g.strokeRect(i, i, W - 2 * i, H - 2 * i)
    }
    for (let u of [0, W])
      for (let v of [0, H]) {
        const a = u ? -1 : 1,
          b = v ? -1 : 1
        fill(u, v, a * 52, b * 7, white)
        fill(u, v, a * 7, b * 52, white)
      }
  }
  function header(q, price, change, interval, clock) {
    fill(27, 25, 1406, 99, '#111')
    fill(28, 26, 196, 95, white)
    label(q.coin || 'PDX', 126, 72, 50, black, 'center', 172, 'Rye', 1.8)
    label(fmt(price), 248, 72, 55, white, 'left', 322, 'IBM', 1.9)
    label(
      change,
      593,
      72,
      37,
      change.startsWith('+') ? '#65efc6' : change.startsWith('-') ? '#ff907d' : steel,
      'left',
      216,
    )
    label(
      status(q) + ' / PAPER',
      1000,
      72,
      34,
      ['paused', 'void', 'stale'].includes(q.feedStatus) ? '#ffb777' : white,
      'center',
      330,
    )
    label(clock, 1302, 72, 41, white, 'center', 218)
    fill(34, 130, 1392, 3, '#919191')
    if (interval) label(interval, 62, 672, 28, steel, 'left', 168)
  }
  // The preview is a series of minute closes. No high/low prices are inferred.
  function preview(q) {
    const waiting = q.phase === 'countdown'
    const price = q.price
    const tape = q.preview?.slice(-60)
    header(q, price, 'USD', null, waiting ? 'IN ' + q.left + 's' : q.duration + 's')
    const validHistory = tape?.length > 1 && tape.every(valid)
    if (validHistory) {
      const min = Math.min(...tape),
        max = Math.max(...tape),
        mid = (max + min) / 2
      const span = Math.max(mid * 0.00005, (max - min) * 1.18)
      const x = (i) => 54 + (1110 * i) / (tape.length - 1),
        y = (v) => 380 - (410 * (v - mid)) / span
      for (let i = 0; i <= 4; i++) {
        const v = mid + (i / 4 - 0.5) * span
        fill(48, y(v), 1134, 2, '#4f4f4f')
        label(fmt(v), 1406, y(v), 29, steel, 'right', 202)
      }
      for (let i = 0; i < tape.length; i += 10) fill(x(i), 157, 2, 440, '#484848')
      g.beginPath()
      tape.forEach((v, i) => g.lineTo(x(i), y(v)))
      g.lineWidth = 6
      g.strokeStyle = tape.at(-1) >= tape[0] ? '#65efc6' : '#ff907d'
      g.stroke()
      g.lineTo(x(tape.length - 1), 602)
      g.lineTo(x(0), 602)
      g.closePath()
      const area = g.createLinearGradient(0, 161, 0, 602)
      area.addColorStop(0, '#ffffff54')
      area.addColorStop(1, '#ffffff00')
      g.fillStyle = area
      g.fill()
      fill(x(tape.length - 1) - 7, y(tape.at(-1)) - 7, 14, 14, white)
      label('1m CLOSES', 1399, 669, 32, steel, 'right', 344)
    } else {
      label(
        valid(price) ? 'AWAITING HISTORY' : 'AWAITING QUOTES',
        730,
        373,
        58,
        steel,
        'center',
        1220,
        'Pixel',
        1.6,
      )
    }
    fill(34, 612, 1392, 3, '#919191')
    label((q.name || 'Mercy Switch').toUpperCase(), 53, 669, 39, white, 'left', 540, 'Rye', 1.88)
    label(waiting ? 'START IN ' + q.left + 's' : 'PREVIEW', 757, 669, 36, white, 'center', 350)
  }
  function welcome(q) {
    if (!local(q)) return preview(q)

    for (let i = 0; i < 16; i++) {
      const k = (i + 0.5) / 16
      const a = Math.sin(k * Math.PI) * 125
      for (const x of [100, 1360]) fill(x + (x < 730 ? 1 : -1) * i * 10, 370 - a, 3, 2 * a, '#676767')
    }
    for (const y of [202, 535]) {
      fill(298, y, 344, 3, steel)
      fill(818, y, 344, 3, steel)
      label('◆', 730, y, 32, steel)
    }
    label('P E R P D U E L', 730, 99, 42, white, 'center', 950, 'Pixel', 1.62)
    const go = q?.phase === 'countdown'
    label(
      go ? 'DRAW IN ' + q.left : (q?.name || 'Mercy Switch').toUpperCase(),
      730,
      371,
      114,
      white,
      'center',
      870,
      'Rye',
      1.82,
    )
    label('PDX    /    PAPER PRACTICE    /    ' + (q?.duration || '—') + ' SEC', 730, 631, 34, steel)
  }
  function chart(q, me) {
    const step = q.history.length <= 61 ? 2 : q.history.length <= 121 ? 4 : 8
    const lead = Math.floor((q.before?.length ?? 0) / step) * step
    const tape = lead ? [...q.before.slice(-lead), ...q.history] : q.history,
      tick = tape.length - 1
    const count = Math.max(1, Math.ceil(tick / step)),
      units = Math.max(12, count + 1)
    const lo = Math.min(...tape),
      hi = Math.max(...tape)
    const span = Math.max((hi + lo) * 0.000025, (hi - lo) * 1.2),
      mid = (hi + lo) * 0.5
    const Y = (v) => 384 - ((v - mid) * 454) / span
    const stepX = 1125 / units,
      X = (i) => 64 + (i + 0.5) * stepX
    const price = tape[tick],
      yy = Y(price),
      xx = X(count - 1)
    const change = (price / q.history[0] - 1) * 100
    const end = q.phase === 'result' || q.feedStatus === 'void'
    const digits = change && Math.abs(change) < 0.01 ? 4 : 2
    const axis = (v) => v.toFixed(Math.max(0, Math.min(12, Math.ceil(-Math.log10(span / 4)))))
    header(
      q,
      price,
      (change > 0 ? '+' : '') + change.toFixed(digits) + '%',
      'Δ ' + step / 4 + 's',
      end ? 'CLOSE' : q.left + 's',
    )
    for (let j = 0; j <= 4; j++) {
      const y = 157 + (454 * j) / 4,
        v = mid + span * (0.5 - j / 4)
      fill(42, y, 1170, 2, '#464646')
      if (Math.abs(yy - y) > 70) label(axis(v), 1406, y, 30, steel, 'right', 172)
    }
    for (let j = 0; j < units; j += 2) fill(X(j), 146, 1.8, 480, '#393939')
    for (let j = Math.ceil(units / 6); j <= count - 1; j += Math.ceil(units / 6)) {
      const sec = (j * step - lead) / 4
      label(sec + 's', X(j), 673, 28, steel, 'center', 133)
    }
    if (lead) {
      const boundary = 64 + (lead / step) * stepX
      fill(43, 143, boundary - 43, 470, '#b7c8ff12')
      fill(boundary, 145, 3, 462, '#e8ad58')
      label('START', Math.min(1155, boundary + 5), 141, 22, '#ffca72', 'center', 105, 'IBM', 1.1)
    }
    fill(1215, 142, 2, 483, '#919191')
    // All positions share the price axis, with an explicit cost basis for the viewer.
    const seats = q.seats || [],
      mine = seats.find((a) => a.id === me)
    for (const p of seats) {
      if (!p.side || !Number.isFinite(p.entry)) continue
      const y = Y(p.entry),
        self = p === mine
      const start = X(Math.max(0, Math.ceil((lead + (p.last || 0)) / step) - 1))
      for (let j = start; j < 1201; j += self ? 29 : 18)
        fill(j, y, self ? 18 : 6, self ? 4 : 3, self ? '#fff' : '#aaa')
      if (self) {
        label('IN ' + fmt(p.entry), 1410, 674, 29, white, 'right', 206)
        label(p.side > 0 ? '▲' : '▼', start, y, 34, white)
      }
    }
    for (let u = 37; u < 1234; u += 11) fill(u, yy, 5, 3, '#e6e6e6')
    fill(1224, yy - 40, 197, 80, change > 0 ? '#65efc6' : change < 0 ? '#ff907d' : white)
    label(fmt(price), 1322, yy, 35, black, 'center', 182)
    for (let j = 0; j < count; j++) {
      const k = j * step,
        endTick = Math.min(k + step, tick)
      let high = tape[k],
        low = high
      for (let i = k + 1; i <= endTick; i++) {
        low = Math.min(low, tape[i])
        high = Math.max(high, tape[i])
      }
      const open = tape[k],
        close = tape[endTick],
        up = close >= open
      const x = X(j),
        y = (Y(open) + Y(close)) / 2
      const w = Math.min(46, stepX * 0.64),
        d = Math.max(11, Math.abs(Y(open) - Y(close)))
      fill(x - w * 0.5 + 6, y - d * 0.5 + 9, w, d, '#000b')
      box(x, (Y(high) + Y(low)) / 2, 4, Math.max(8, Y(low) - Y(high)), 0.026, 0xececec)
      box(x, y, w, d, 0.028, close === open ? 0x9caec6 : up ? 0x54f5c7 : 0xff816d)
      if (!up) box(x, y, w - 7, Math.max(4, d - 9), 0.03, 0x111111)
    }
    // Mark the seated player's historical fills below their corresponding candles.
    const marks = new Map()
    if (me)
      for (const f of q.trades || []) {
        if (f.id === me && Number.isFinite(f.tick))
          marks.set(Math.max(0, Math.ceil((lead + f.tick) / step) - 1), f)
      }
    for (const [j, f] of marks)
      label(f.side === 1 ? '▲' : f.side === -1 ? '▼' : '◆', X(j), 621, 21, white, 'center', 32, 'IBM', 1.4)
    ring.position.set((xx - W / 2) / ratio, 0.034, (yy - H / 2) / ratio)
    ring.visible = !end && (local(q) || q.feedStatus === 'live')
  }
  let last,
    viewer,
    initial = true
  function update(t, q, me, angle = 0, zoom = false) {
    base.rotation.y = angle
    if (initial || q !== last || viewer !== me || zoom !== overhead) {
      overhead = zoom
      initial = false
      last = q
      viewer = me
      parts.count = 0
      ring.visible = false
      rules()
      if ((q?.phase === 'live' || q?.phase === 'result') && q.history?.length && q.history.every(valid))
        chart(q, me)
      else welcome(q)
      map.needsUpdate = true
      parts.instanceMatrix.needsUpdate = true
      if (parts.instanceColor) parts.instanceColor.needsUpdate = true
    }
    if (ring.visible) {
      const wave = (t * 1.55) % 1
      ring.scale.setScalar(1 + wave * 2.5)
      ring.material.opacity = 1 - wave
    }
  }
  return { update }
}
