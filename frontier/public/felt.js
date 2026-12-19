import * as T from 'three'
import { makeActor } from './actors.js'

const pi = Math.PI,
  origin = -3.92,
  height = 0.87
function spot(i, r, offset = 0) {
  const aim = (i - 2) * 0.54,
    c = Math.cos(aim),
    s = Math.sin(aim)
  return { x: r * s + offset * c, z: origin + r * c - offset * s, aim }
}
export const seatPose = (i) => spot(i, 2.64)
function texture(w, h, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  draw(ctx, w, h)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}
function felt(g, w, h) {
  g.translate(w / 2, 0)
  g.scale(w / 4, w / 4)
  g.fillStyle = '#333333'
  g.fillRect(-2, 0, 4, 2)
  const grd = g.createRadialGradient(0, 0.7, 0.2, 0, 0.7, 1.93)
  grd.addColorStop(0, '#18785f')
  grd.addColorStop(1, '#062f32')
  g.fillStyle = grd
  g.fillRect(-2, 0, 4, 2)
  for (let i = 0; i < 160000; i++) {
    g.fillStyle = i % 2 ? '#ffffff10' : '#00000024'
    g.fillRect(Math.random() * 4 - 2, Math.random() * 2, 0.004, 0.002)
  }
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#e6e3dd'
  g.strokeStyle = '#c9c5b8'
  function line(r, a, b, th = 0.004) {
    g.lineWidth = th
    g.beginPath()
    g.arc(0, 0, r, a, b)
    g.stroke()
  }
  for (const r of [1.82, 1.835, 1.845]) line(r, 0, pi)
  for (const s of [-1, 1]) {
    g.save()
    g.scale(s, 1)
    for (let j = 0; j < 3; j++) line(0.7 + j * 0.024, 0.18, 0.62)
    for (let i = 0; i < 3; i++) g.fillRect(0.87, 0.2 + i * 0.03, 0.7 - i * 0.1, 0.005)
    g.restore()
  }
  g.font = 'bold .114px Rye,serif'
  // Text set in hundredths to avoid font rasterization at sub-pixel sizes.
  function label(word, size, x, y, font = 'Georgia') {
    g.save()
    g.translate(x, y)
    g.scale(0.001, 0.001)
    g.font = 'bold ' + size + 'px ' + font
    g.fillText(word, 0, 0)
    g.restore()
  }
  label('SILVER ACE', 108, 0, 0.639, 'Rye')
  label('B L A C K J A C K     P A Y S     3   T O   2', 33, 0, 0.74, 'monospace')
  for (let i = 0; i < 5; i++) {
    g.save()
    g.rotate(-(i - 2) * 0.54)
    for (let r of [0.105, 0.115]) {
      g.beginPath()
      g.lineWidth = 0.003
      g.arc(-0.266, 1.47, r, 0, pi * 2)
      g.stroke()
    }
    label('♠', 94, -0.266, 1.47)
    label('0' + (i + 1), 52, 0, 1.728, 'monospace')
    for (let s of [-1, 1]) g.fillRect(s * 0.062, 1.728, s * 0.23, 0.004)
    g.restore()
  }
}
function cardFace(card) {
  return texture(256, 372, (g, w, h) => {
    g.fillStyle = '#fdfcf7'
    g.beginPath()
    g.roundRect(0, 0, w, h, 15)
    g.fill()
    g.strokeStyle = '#bcb8aa'
    g.lineWidth = 3
    g.stroke()
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    if (card === '?') {
      g.fillStyle = '#151515'
      g.fillRect(10, 10, w - 20, h - 20)
      for (let j = 0; j < 16; j++)
        for (let i = 0; i < 10; i++) {
          g.fillStyle = '#959595'
          g.font = '21px serif'
          g.fillText('♦', 29 + i * 22, 25 + j * 21.5)
        }
      g.fillStyle = '#191919'
      g.beginPath()
      g.arc(128, 186, 64, 0, pi * 2)
      g.fill()
      g.stroke()
      g.fillStyle = 'white'
      g.font = '76px Georgia'
      g.fillText('♠', 128, 187)
      return
    }
    const rank = card.slice(0, -1),
      suit = card.slice(-1),
      mark = { H: '♥', D: '♦', S: '♠', C: '♣' }[suit]
    g.fillStyle = 'HD'.includes(suit) ? '#a0222a' : '#070707'
    for (let i = 0; i < 2; i++) {
      g.font = 'bold 64px Georgia'
      g.fillText(rank, 37, 46, 58)
      g.font = '60px Georgia'
      g.fillText(mark, 37, 105)
      g.translate(w, h)
      g.rotate(pi)
    }
    g.font = 'bold 150px Georgia'
    g.fillText(mark, w / 2, h / 2, 130)
  })
}
export function buildFelt(scene, fx = () => {}) {
  const blocks = [
    [-2.13, -4.8, 2.13, -3.21],
    [-1.97, -3.25, 1.97, -2.73],
    [-1.52, -2.75, 1.52, -2.28],
    [-0.98, -2.28, 0.98, -1.86],
  ]
  const cube = new T.BoxGeometry(),
    disc = new T.CylinderGeometry(1, 1, 1, 36),
    plane = new T.PlaneGeometry(1, 1)
  const diffuse = new T.MeshStandardMaterial({ roughness: 0.57 }),
    metal = new T.MeshStandardMaterial({ roughness: 0.27, metalness: 0.38 })
  const batches = new Map(),
    dummy = new T.Object3D()
  function shape(geo, mat, x, y, z, w, h, d, color, ry = 0, rx = 0) {
    if (!batches.has(geo)) batches.set(geo, new Map())
    const batch = batches.get(geo)
    if (!batch.has(mat)) batch.set(mat, [])
    dummy.position.set(x, y, z)
    dummy.scale.set(w, h, d)
    dummy.rotation.set(rx, ry, 0, 'YXZ')
    dummy.updateMatrix()
    batch.get(mat).push([dummy.matrix.clone(), color])
  }
  function box(x, y, z, w, h, d, col, angle = 0, mat = diffuse) {
    shape(cube, mat, x, y, z, w, h, d, col, angle)
  }
  const silver = 0xe0aa5c,
    dark = 0x171717
  const shadeTex = texture(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, '#000e')
    r.addColorStop(0.62, '#000a')
    r.addColorStop(1, '#0000')
    g.fillStyle = r
    g.fillRect(0, 0, 128, 128)
  })
  const shade = new T.MeshBasicMaterial({ map: shadeTex, transparent: true, depthWrite: false })
  const patch = (x, z, w, d, y = 0.054) => shape(plane, shade, x, y, z, w, d, 1, 0xffffff, 0, -pi / 2)
  patch(0, -3.19, 6, 3.92)
  for (let i = 0; i < 5; i++) {
    const { x, z, aim } = seatPose(i)
    blocks.push([x - 0.38, z - 0.38, x + 0.38, z + 0.38])
    patch(x, z, 1.5, 1.5)
    for (const [r, y, h, col] of [
      [0.365, 0.09, 0.06, dark],
      [0.321, 0.128, 0.018, silver],
      [0.1, 0.26, 0.26, 0x494949],
      [0.34, 0.371, 0.062, silver],
      [0.378, 0.448, 0.108, 0x692233],
      [0.373, 0.496, 0.015, 0x767676],
    ]) {
      shape(disc, metal, x, y, z, r, h, r, col)
    }
    const back = spot(i, 2.991)
    box(back.x, 0.779, back.z, 0.71, 0.54, 0.11, 0x612837, aim)
    box(back.x, 1.046, back.z, 0.73, 0.034, 0.123, silver, aim, metal)
    for (let k of [-1, 1]) {
      const post = spot(i, 2.96, k * 0.315)
      box(post.x, 0.712, post.z, 0.046, 0.63, 0.054, silver, aim, metal)
    }
  }
  const pattern = texture(2048, 1024, felt)
  const table = new T.Mesh(new T.PlaneGeometry(4, 2), new T.MeshBasicMaterial({ map: pattern }))
  table.rotation.x = -pi / 2
  table.position.set(0, height, origin + 1)
  // Cut the printed felt exactly at the rail.
  const mask = pattern.image.getContext('2d')
  mask.globalCompositeOperation = 'destination-in'
  mask.beginPath()
  mask.arc(0, 0, 1.99, 0, pi)
  mask.fill()
  scene.add(table)
  for (const [r, y, h, col] of [
    [1.69, 0.181, 0.118, 0x191919],
    [1.71, 0.215, 0.022, silver],
    [1.645, 0.46, 0.53, 0x292929],
    [1.737, 0.681, 0.024, silver],
    [2, 0.758, 0.158, 0x161616],
    [2, 0.837, 0.026, silver],
    [1.984, 0.855, 0.025, 0x191919],
  ]) {
    const half = new T.CylinderGeometry(r, r, h, 80, 1, false, -pi / 2, pi)
    shape(half, diffuse, 0, y, origin, 1, 1, 1, col)
  }
  for (let i = 0; i < 56; i++) {
    const a = ((i + 0.5) * pi) / 56
    shape(cube, metal, 1.65 * Math.cos(a), 0.45, origin + 1.65 * Math.sin(a), 0.027, 0.39, 0.026, 0x626262)
  }
  for (const [r, d, y, col] of [
    [1.963, 0.091, 0.874, 0x202020],
    [1.868, 0.009, 0.883, silver],
    [2.046, 0.009, 0.874, silver],
  ]) {
    const rail = new T.TorusGeometry(r, d, 12, 96, pi)
    const obj = new T.Mesh(rail, new T.MeshStandardMaterial({ color: col, roughness: 0.46 }))
    obj.rotation.x = pi / 2
    obj.position.set(0, y, origin)
    scene.add(obj)
  }
  box(0, 0.818, origin - 0.09, 4.07, 0.124, 0.192, 0x191919)
  const dealer = makeActor(4, { hat: 3, mustache: 2, face: 0, accent: 1 })
  dealer.root.rotation.y = pi
  dealer.root.position.set(0, 0.14, -4.48)
  scene.add(dealer.root)
  const arms = []
  dealer.root.traverse((o) => {
    if (o.isGroup && Math.abs(Math.abs(o.position.x) - 0.406) < 0.001 && o.position.y === 0.56) arms.push(o)
  })
  const bright = new T.MeshBasicMaterial()
  const chipArt = new T.MeshBasicMaterial({
    map: texture(128, 128, (g) => {
      g.fillStyle = '#222'
      g.fillRect(0, 0, 128, 128)
      g.translate(64, 64)
      for (let j = 0; j < 12; j++) {
        g.rotate(pi / 6)
        g.fillStyle = 'white'
        g.fillRect(-7, -64, 14, 18)
      }
      g.lineWidth = 4
      g.strokeStyle = 'white'
      g.beginPath()
      g.arc(0, 0, 40, 0, pi * 2)
      g.stroke()
      g.fillStyle = 'white'
      g.font = '56px Georgia'
      g.textAlign = 'center'
      g.fillText('♠', 0, 83)
    }),
  })
  function stack(x, z, n, y = height) {
    patch(x, z, 0.215, 0.2, y + 0.001)
    const r = 0.073
    for (let k = 0; k < n; k++) {
      shape(disc, bright, x, y + 0.011, z, r, 0.022, r, k % 2 ? 0x191919 : 0xa42636)
      for (let a = 0; a < 2 * pi; a += pi / 4)
        shape(
          cube,
          bright,
          x + Math.sin(a) * r,
          y + 0.011,
          z + Math.cos(a) * r,
          0.028,
          0.019,
          0.004,
          0xeeeeee,
          a,
        )
      y += 0.023
    }
    shape(disc, chipArt, x, y, z, r, 0.002, r, 0xffffff)
  }
  for (let j = 0; j < 6; j++) stack(-1.275 + 0.16 * j, 0.137 + origin, 3 + ((j * 7) % 6))
  box(0.757, 0.93, origin + 0.15, 0.29, 0.117, 0.376, 0xdddddd)
  for (let i = 0; i < 9; i++) box(0.757, 0.884 + i * 0.012, origin + 0.15, 0.291, 0.002, 0.378, 0x555555)
  const backMat = new T.MeshBasicMaterial({ map: cardFace('?'), alphaTest: 0.25 })
  shape(plane, backMat, 0.757, 0.991, origin + 0.15, 0.276, 0.36, 1, 0xffffff, 0, -pi / 2)
  function flush() {
    const group = new T.Group()
    for (const [geo, b] of batches)
      for (const [mat, items] of b) {
        const mesh = new T.InstancedMesh(geo, mat, items.length)
        items.forEach(([m, color], j) => {
          mesh.setMatrixAt(j, m)
          mesh.setColorAt(j, new T.Color(color))
        })
        group.add(mesh)
      }
    batches.clear()
    scene.add(group)
    return group
  }
  flush()
  const cards = new Map(),
    faces = new Map(),
    bets = new Map()
  const seatLights = []
  for (let i = 0; i < 5; i++) {
    const light = new T.Mesh(
      new T.TorusGeometry(0.111, 0.008, 6, 32),
      new T.MeshBasicMaterial({ color: 0xffffff }),
    )
    const chip = spot(i, 1.47, -0.266)
    light.position.set(chip.x, height + 0.006, chip.z)
    light.rotation.x = pi / 2
    scene.add(light)
    seatLights.push(light)
  }
  function face(c) {
    if (c === '?') return backMat
    if (!faces.has(c)) faces.set(c, new T.MeshBasicMaterial({ map: cardFace(c), alphaTest: 0.25 }))
    return faces.get(c)
  }
  let last = null,
    latest = 0
  function refresh(t, state) {
    const players = state?.players || [],
      dealerHand = state?.dealer || [],
      keep = new Set()
    for (let i = 0; i < 5; i++) {
      const p = players.find((a) => a.seat === i)
      const amount = p ? p.bet + (state.phase === 'result' && p.net > 0 ? p.net : 0) : 0
      seatLights[i].visible = !!p && p.id === state.turn
      let bet = bets.get(i)
      if (amount === bet?.amount) {
        bet.lost = state.phase === 'result' && p.net < 0
        continue
      }
      if (bet) {
        scene.remove(bet.group)
        for (let m of bet.group.children) m.dispose()
        bets.delete(i)
      }
      if (amount) {
        const pos = spot(i, 1.47, -0.266)
        stack(pos.x, pos.z, Math.max(2, Math.min(12, 1 + Math.ceil(amount / 10))))
        bets.set(i, {
          amount,
          group: flush(),
          t,
          won: state.phase === 'result' && p.net > 0,
          x: pos.x,
          z: pos.z,
          aim: pos.aim,
          lost: state.phase === 'result' && p.net < 0,
        })
      }
    }
    function lay(id, hand, j, seat) {
      if (!hand?.[j]) return
      const key = state.round + '-' + id + '-' + j
      keep.add(key)
      const val = hand[j]
      const off =
        (j - (hand.length - 1) / 2) *
        Math.min(0.19, (id === 'house' ? 0.53 : 0.38) / Math.max(1, hand.length - 1))
      const loc = id === 'house' ? { x: off, z: origin + 0.312, aim: 0 } : spot(seat, 1.305, off + 0.053)
      let c = cards.get(key)
      if (!c) {
        const root = new T.Group(),
          front = new T.Mesh(plane, face(val)),
          back = new T.Mesh(plane, backMat)
        front.rotation.x = -pi / 2
        back.rotation.x = pi / 2
        front.scale.set(0.253, 0.364, 1)
        back.scale.copy(front.scale)
        root.add(front, back)
        scene.add(root)
        const shadow = new T.Mesh(plane, shade)
        shadow.scale.set(0.425, 0.528, 1)
        shadow.rotation.x = -pi / 2
        scene.add(shadow)
        const start = Math.max(t, latest)
        latest = start + 0.195
        c = { root, front, shadow, val, start, degree: j % 2 ? 0.055 : -0.043, loc, j }
        cards.set(key, c)
      }
      if (c.val !== val) {
        c.front.material = face(val)
        c.val = val
        c.flip = Math.max(c.start + 0.39, t)
      }
      c.loc = loc
    }
    for (let j = 0; j < 2; j++) {
      players.forEach((p) => lay(p.id, p.cards, j, p.seat))
      lay('house', dealerHand, j)
    }
    for (const p of players) for (let j = 2; j < p.cards.length; j++) lay(p.id, p.cards, j, p.seat)
    for (let j = 2; j < dealerHand.length; j++) lay('house', dealerHand, j)
    for (const [key, c] of cards)
      if (!keep.has(key)) {
        scene.remove(c.root, c.shadow)
        cards.delete(key)
      }
  }
  function update(t, state) {
    if (state !== last) {
      refresh(t, state)
      last = state
    }
    dealer.update(t, 0, '', false)
    let deal = 0,
      reach = 0
    for (const c of cards.values()) {
      const age = t - c.start
      c.root.visible = c.shadow.visible = age >= 0
      if (age < 0) continue
      if (!c.heard) {
        c.heard = true
        if (age < 0.4) fx('card')
      }
      const u = Math.min(1, age / 0.38),
        f = 1 - (1 - u) ** 3
      const { x, z, aim } = c.loc
      const up = Math.sin(pi * u)
      const flip = c.flip ? Math.min(1, Math.max(0, 1 - (t - c.flip) / 0.45)) : 0
      const rise = Math.sin(flip * pi) * 0.146
      c.root.position.set(
        0.757 + (x - 0.757) * f,
        1 + (height + 0.008 + 0.003 * c.j - 1) * f + up * 0.195 + rise,
        origin + 0.15 + (z - origin - 0.15) * f,
      )
      c.root.rotation.set(0, (aim + c.degree) * f, pi * (Math.max(0, 1 - 1.45 * u) + flip), 'YXZ')
      c.shadow.position.set(c.root.position.x, height + 0.002, c.root.position.z + 0.015)
      c.shadow.rotation.set(-pi / 2, aim, 0, 'YXZ')
      if (age < 0.38) {
        deal = Math.max(deal, Math.sin(pi * u))
        reach = x
      }
    }
    for (const [i, b] of bets) {
      const d = Math.max(0, 1 - (t - b.t) / 0.34) ** 2
      b.group.position.set(Math.sin(b.aim) * d * 0.4, d * 0.117, Math.cos(b.aim) * d * 0.4)
      if (b.lost && state.phase === 'result') {
        let s = Math.min(1, Math.max(0, 1 - (t - lastBets) * 2))
        b.group.visible = s > 0
        b.group.position.set((1 - s) * (-0.7 - b.x), Math.sin(pi * s) * 0.13, (1 - s) * (origin + 0.09 - b.z))
      } else if (b.won) {
        let s = Math.min(1, Math.max(0, 1 - (t - lastBets - 0.3) * 2.1))
        b.group.position.set(
          0.12 * (1 - s) * Math.sin(b.aim),
          0.03 * Math.sin(pi * s),
          0.12 * (1 - s) * Math.cos(b.aim),
        )
      }
      seatLights[i].scale.setScalar(1 + 0.06 * Math.sin(8 * t))
    }
    arms.forEach((a, i) => {
      const sign = i ? 1 : -1
      a.rotation.set(
        1.02 + 0.09 * Math.sin(t * 2.1 + i) + deal * (i ? 0.34 : 0.78),
        0,
        sign * 0.15 + (i ? 0 : deal * (0.22 - reach * 0.46)),
      )
    })
  }
  let lastBets = 0
  return {
    blocks,
    update(t, state) {
      const paying = state?.phase === 'result' && last?.phase !== 'result'
      update(t, state)
      if (paying) lastBets = Math.max(t + 0.8, latest + 0.35)
    },
  }
}
