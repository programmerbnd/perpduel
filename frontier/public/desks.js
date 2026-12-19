import * as T from 'three'
import { place } from './places.js'
import { surface, spill } from './materials.js'

const pi = Math.PI
const tau = 2 * pi
const { sin, cos } = Math
const box = new T.BoxGeometry()
const leg = new T.CylinderGeometry(0.8, 1, 1, 10)
const hub = new T.CylinderGeometry(1, 1, 1, 64)
const stud = new T.SphereGeometry(1, 6, 4)
const face = new T.PlaneGeometry()
const ink = 0x131313,
  silver = 0xdcab6f,
  oak = 0x65432b,
  ivory = 0xeeeeee
const alloy = new T.MeshStandardMaterial({ metalness: 0.42, roughness: 0.27 })
const light = new T.MeshBasicMaterial()
const shadow = new T.MeshBasicMaterial({
  color: 0x000000,
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
})
const wood = new T.MeshStandardMaterial({ map: surface('wood'), roughness: 0.56 })
const hide = new T.MeshStandardMaterial({
  map: surface('fabric'),
  bumpMap: surface('fabric'),
  bumpScale: 0.008,
  roughness: 0.58,
})
const trim = new T.MeshStandardMaterial({ color: 0x565656, roughness: 0.31, metalness: 0.35 })
const post = new T.BoxGeometry(0.055, 0.12, 0.056)
const pad = new T.BoxGeometry(1, 1, 0.042)

function board() {
  const c = document.createElement('canvas')
  c.width = 640
  c.height = 200
  const g = c.getContext('2d')
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  map.generateMipmaps = false
  map.minFilter = T.LinearFilter
  const screen = new T.Mesh(face, new T.MeshBasicMaterial({ map }))
  const frame = new T.Mesh(pad, trim)
  screen.position.z = 0.023
  frame.add(screen)
  let last = ''
  function draw(q, p, index, self) {
    const done = q.phase === 'result',
      won = done && q.winners?.includes(p.id)
    const live = q.phase === 'live'
    const voided = q.feedStatus === 'void'
    const side = voided
      ? 'VOID'
      : p.liquidated
        ? 'LIQUIDATED'
        : !live && !done
          ? p.ready
            ? 'READY'
            : 'WAITING'
          : done
            ? won
              ? '★ WIN'
              : p.traded
                ? 'CLOSED'
                : 'NO TRADE'
            : p.side === 1
              ? '▲ LONG'
              : p.side === -1
                ? '▼ SHORT'
                : 'FLAT'
    const leverage = (p.leverage || 1) + '×'
    const number = voided ? '—' : live || done ? (p.pnl > 0 ? '+' : '') + p.pnl.toFixed(2) + '%' : leverage
    const label =
      (q.id === 2 ? (p.team ? 'B  /  ' : 'A  /  ') : '') + (p.tag ? '[' + p.tag + '] ' : '') + p.name
    const key = [side, number, label, self, won, leverage].join('|')
    if (key === last) return
    last = key
    const reverse = !!won || self
    const text = reverse ? '#151515' : '#fffdf1'
    const bg = reverse ? '#fffcf2' : '#0c0c0c'
    g.fillStyle = bg
    g.fillRect(0, 0, 640, 200)
    g.strokeStyle = text
    g.lineWidth = 4
    g.strokeRect(6, 6, 628, 188)
    g.fillStyle = text
    g.textBaseline = 'middle'
    g.textAlign = 'left'
    if (!self) {
      g.font = 'bold 64px IBM,monospace'
      g.fillText(label, 27, 55, 460)
      g.font = 'bold 43px IBM,monospace'
      g.textAlign = 'right'
      g.fillText(live || done ? leverage : '0' + (index + 1), 615, 55, 110)
      g.fillRect(25, 96, 590, 3)
    }
    const y = self ? 107 : 146
    g.textAlign = 'left'
    g.font = (self ? 'bold 90px' : 'bold 65px') + ' IBM,monospace'
    g.fillText(self && (live || done) && !voided ? leverage + ' ' + side : side, 24, y, self ? 301 : 282)
    g.textAlign = 'right'
    if (live || done)
      g.fillStyle =
        p.pnl < 0 ? (reverse ? '#ac3029' : '#ff927f') : p.pnl > 0 ? (reverse ? '#01614e' : '#67ffc8') : text
    g.fillText(number, 616, y, self ? 268 : 292)
    map.needsUpdate = true
  }
  return { frame, draw }
}

export function makeDesk(scene, x, z, cap) {
  const root = new T.Group()
  root.position.set(x, 0, z)
  root.name = 'Trading desk'
  scene.add(root)
  const blocks = []
  // A stepped collision footprint follows the round rim without blocking the aisles.
  for (let i = -5; i <= 5; i++) {
    const w = Math.sqrt(2.12 ** 2 - (i * 0.38) ** 2)
    blocks.push([x - w, z + i * 0.38 - 0.19, x + w, z + i * 0.38 + 0.19])
  }
  const batches = new Map(),
    dummy = new T.Object3D()
  let a = 0
  function add(geo, m, c, u, y, r, w, h, d, t = 0, rx = 0) {
    dummy.position.set(sin(a) * r + cos(a) * u, y, cos(a) * r - sin(a) * u)
    dummy.rotation.set(rx, a + t, 0, 'YXZ')
    dummy.scale.set(w, h, d)
    dummy.updateMatrix()
    if (!batches.has(geo)) batches.set(geo, new Map())
    const group = batches.get(geo)
    if (!group.has(m)) group.set(m, [])
    group.get(m).push([dummy.matrix.clone(), c])
  }
  function ring(y, r, h, c, m = alloy) {
    add(hub, m, c, 0, y, 0, r, h, r)
  }
  spill(root, 0, 0.064, 0, 6.7, 6.7, 0.94, true)
  ring(0.09, 1.12, 0.145, ink)
  ring(0.175, 1.04, 0.03, silver)
  ring(0.22, 0.94, 0.08, 0x3b3b3b)
  ring(0.46, 0.78, 0.48, 0x777777, wood)
  ring(0.68, 0.88, 0.09, silver)
  ring(0.742, 1.62, 0.09, ink)
  ring(0.794, 1.88, 0.045, silver)
  ring(0.886, 2, 0.15, 0x888888, wood)
  ring(0.959, 2.065, 0.025, 0x555555)
  ring(0.993, 2.12, 0.036, 0x252525)
  ring(1.014, 2.094, 0.024, 0x777777, hide)
  ring(1.023, 1.93, 0.014, 0x474747, hide)
  const wire = (r, h, tone, thickness) => {
    const m = new T.Mesh(new T.TorusGeometry(r, thickness, 6, 112), tone)
    m.rotation.x = pi / 2
    m.position.y = h
    root.add(m)
  }
  wire(
    2.045,
    1.011,
    new T.MeshStandardMaterial({ color: 0x292929, roughness: 0.63, map: surface('fabric', 5, 1) }),
    0.076,
  )
  wire(1.939, 1.034, trim, 0.012)
  wire(1.663, 1.031, new T.MeshBasicMaterial({ color: 0xaaaaaa }), 0.004)
  for (let j = 0; j < 120; j++) {
    a = (j * tau) / 120
    add(box, light, j % 5 ? 0x777777 : ivory, 0, 1.032, 1.706, 0.012, 0.003, j % 5 ? 0.036 : 0.077)
    add(box, light, 0x828282, 0, 1.087, 2.045, 0.062, 0.005, 0.005)
    if (j % 3 === 0) {
      add(stud, alloy, silver, 0, 0.899, 2.003, 0.027, 0.027, 0.017)
      add(box, wood, 0xaaaaaa, 0, 0.455, 0.777, 0.063, 0.42, 0.087)
    }
  }
  const panels = []
  for (let i = 0; i < cap; i++) {
    a = place(i, cap)
    const px = sin(a) * 2.58,
      pz = cos(a) * 2.58
    blocks.push([x + px - 0.38, z + pz - 0.38, x + px + 0.38, z + pz + 0.38])
    spill(root, px, 0.063, pz, 1.74, 1.74, 0.9, true)
    // Saddle leather chairs with turned legs, cross rails, copper nailheads and a crest.
    for (const s of [-1, 1]) {
      for (const v of [-1, 1]) {
        const r = 2.58 + 0.27 * v
        add(leg, wood, 0x858585, s * 0.272, 0.237, r, 0.042, 0.446, 0.042)
        add(leg, alloy, silver, s * 0.272, 0.084, r, 0.043, 0.036, 0.043)
        add(stud, wood, oak, s * 0.272, 0.344, r, 0.054, 0.067, 0.054)
      }
      add(box, alloy, oak, s * 0.27, 0.166, 2.58, 0.033, 0.03, 0.57)
      add(box, wood, 0x7a7a7a, s * 0.304, 0.776, 2.916, 0.06, 0.82, 0.06, 0, 0.112)
      add(stud, alloy, silver, s * 0.305, 1.19, 2.958, 0.046, 0.055, 0.046)
    }
    add(box, alloy, oak, 0, 0.182, 2.31, 0.58, 0.032, 0.033)
    add(box, wood, 0x898989, 0, 0.399, 2.58, 0.717, 0.066, 0.708)
    add(box, hide, 0x4b4b4b, 0, 0.47, 2.58, 0.691, 0.08, 0.673)
    add(box, wood, 0x757575, 0, 0.915, 2.94, 0.621, 0.432, 0.089, 0, 0.112)
    add(box, hide, 0x545454, 0, 0.918, 2.875, 0.557, 0.364, 0.065, 0, 0.112)
    for (let j = -4; j <= 4; j++) {
      add(stud, alloy, silver, 0.068 * j, 1.086, 2.835, 0.012, 0.012, 0.012)
      add(stud, alloy, silver, 0.068 * j, 0.913, 2.983, 0.009, 0.009, 0.009)
    }
    add(box, alloy, silver, 0, 1.156, 2.96, 0.569, 0.021, 0.084)
    // Recessed position console socket.
    add(box, alloy, ink, 0, 1.039, 1.813, 0.915, 0.017, 0.196)
    for (const side of [-1, 1]) {
      add(box, alloy, silver, 0.424 * side, 1.053, 1.81, 0.034, 0.023, 0.172)
      add(box, light, 0x999999, 0.518 * side, 1.032, 1.804, 0.054, 0.006, 0.054, pi / 4)
    }
    const panel = board()
    panel.frame.position.set(sin(a) * 1.81, 1.225, cos(a) * 1.81)
    panel.stand = new T.Mesh(post, trim)
    panel.stand.position.set(sin(a) * 1.81, 1.164, cos(a) * 1.81)
    root.add(panel.frame, panel.stand)
    panel.frame.visible = panel.stand.visible = false
    panels.push(panel)
  }
  for (const [geo, group] of batches)
    for (const [mat, items] of group) {
      const mesh = new T.InstancedMesh(geo, mat, items.length)
      items.forEach(([m, c], i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, new T.Color(c))
      })
      root.add(mesh)
    }
  let snapshot, viewer, rotation, overhead
  function update(t, q, me, angle = 0, zoom = false) {
    if (q === snapshot && viewer === me && rotation === angle && overhead === zoom) return
    overhead = zoom
    snapshot = q
    viewer = me
    rotation = angle
    for (let i = 0; i < cap; i++) {
      const seat = q?.seats?.[i],
        p = panels[i]
      p.frame.visible = !!seat && !zoom
      p.stand.visible = false
      if (!seat || zoom) continue
      const self = seat.id === me
      const theta = place(i, cap)
      const diff = Math.atan2(sin(angle - theta), cos(angle - theta))
      const delta = Math.abs(diff)
      const close = self || delta < 0.37
      const width = self || close ? 0.85 : delta > 2.2 ? 1.285 : 1.045
      const height = self ? 0.168 : close ? 0.254 : delta > 2.2 ? 0.404 : 0.332
      // Pivot the displays toward the viewer without cutting into the central chart.
      const facing = theta + (close ? 0 : Math.sign(diff) * (pi - (delta < 1.8 ? 0.29 : 0.12)))
      p.frame.rotation.set(close ? -0.83 : -0.205, facing, 0, 'YXZ')
      p.frame.scale.set(width, height, 1)
      p.frame.position.y = close ? 1.07 + height * 0.38 : (delta > 1.8 ? 1.19 : 1.08) + height * 0.52
      p.frame.position.x = sin(theta) * (self ? 1.744 : 1.81)
      p.frame.position.z = cos(theta) * (self ? 1.744 : 1.81)
      p.stand.position.y = delta > 1.8 ? 1.112 : 1.056
      p.stand.scale.y = delta > 1.8 ? 1.32 : 0.4
      if (q.seats.length <= 2 && delta > 2.8) {
        const k = theta - 0.68
        p.frame.position.set(sin(k) * 1.81, 1.445, cos(k) * 1.81)
        p.frame.rotation.set(-0.15, angle - 0.22, 0, 'YXZ')
        p.stand.position.set(p.frame.position.x, 1.153, p.frame.position.z)
        p.stand.scale.y = 2.12
      }
      if (q.seats.length > 2 && !close) {
        const side = delta < 1.98
        const radius = delta < 1.15 ? 1.62 : side ? 1.84 : 1.92
        p.frame.position.set(
          sin(theta) * radius,
          delta < 1.15 ? 1.206 : side ? 1.255 : 1.293,
          cos(theta) * radius,
        )
        p.stand.position.set(p.frame.position.x, side ? 1.086 : 1.111, p.frame.position.z)
        p.stand.scale.y = side ? 0.84 : 1.36
        const yaw = Math.atan2(2.58 * sin(angle) - p.frame.position.x, 2.58 * cos(angle) - p.frame.position.z)
        p.frame.rotation.set(side ? -0.41 : -0.21, yaw, 0, 'YXZ')
        p.frame.scale.set(
          delta < 1.15 ? 0.54 : delta < 1.98 ? 0.84 : 1.02,
          delta < 1.15 ? 0.2 : side ? 0.28 : 0.31,
          1,
        )
      }
      p.stand.visible = !close
      p.draw(q, seat, i, self)
    }
  }
  return { update, blocks }
}
