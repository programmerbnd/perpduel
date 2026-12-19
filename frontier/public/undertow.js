import { finish, spill } from './materials.js'
import * as T from 'three'

// A flooded silver mine turned speakeasy. Local north is -Z.
export function buildUndertow(scene) {
  const blocks = [],
    PI = Math.PI,
    two = 2 * PI,
    sides = [-1, 1],
    sin = Math.sin,
    cos = Math.cos
  let seed = 87429
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const pick = (a) => a[Math.floor(rand() * a.length)]
  const white = 0xffda97,
    silver = 0x91bbd4,
    dust = 0x997a61,
    brass = 0xce8742,
    oak = 0x995530,
    wood = 0x532b1b,
    ink = 0x081721,
    coal = 0x142536,
    stone = 0x284455
  const lit = new T.MeshBasicMaterial({ toneMapped: false }),
    rough = finish('stone', 0.21)
  const cube = new T.BoxGeometry(),
    tmp = new T.Object3D(),
    tint = new T.Color()
  let batch = [[], []]
  function box(x, y, z, w, h, d, c, light = 0, rz = 0, ry = 0, rx = 0) {
    tmp.position.set(x, y, z)
    tmp.scale.set(w, h, d)
    tmp.rotation.set(rx, ry, rz, 'YXZ')
    tmp.updateMatrix()
    batch[+light].push([tmp.matrix.clone(), c])
  }
  function flush(group) {
    batch.forEach((src, j) => {
      if (!src.length) return
      const m = new T.InstancedMesh(cube, j ? lit : rough, src.length)
      src.forEach(([mat, c], i) => {
        m.setMatrixAt(i, mat)
        m.setColorAt(i, tint.set(c))
      })
      group.add(m)
    })
    batch = [[], []]
  }
  const solid = (x, z, w, d) => blocks.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2])
  const rod = (x, y, X, Y, z, w, c, glow = 0) =>
    box((x + X) / 2, (y + Y) / 2, z, Math.hypot(x - X, y - Y), w, w, c, glow, Math.atan2(Y - y, X - x))
  const beam = (x, y, z, X, Z, w, h, c) =>
    box((x + X) / 2, y, (z + Z) / 2, Math.hypot(X - x, Z - z), h, w, c, 0, 0, Math.atan2(z - Z, X - x))
  const group = () => {
    const o = new T.Group()
    scene.add(o)
    return o
  }
  const light = (x, y, z, power, reach) => {
    const q = new T.PointLight(0xffad52, power, reach, 1.65)
    q.position.set(x, y, z)
    scene.add(q)
    return q
  }
  const glowTex = document.createElement('canvas')
  glowTex.width = glowTex.height = 96
  const ctx = glowTex.getContext('2d'),
    g = ctx.createRadialGradient(48, 48, 1, 48, 48, 48)
  g.addColorStop(0, '#fff')
  g.addColorStop(0.28, '#ffffff66')
  g.addColorStop(1, '#ffffff00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 96, 96)
  const aura = new T.SpriteMaterial({
    map: new T.CanvasTexture(glowTex),
    blending: T.AdditiveBlending,
    transparent: true,
    opacity: 0.27,
    depthWrite: false,
  })
  function glow(x, y, z, r) {
    const o = new T.Sprite(aura)
    o.position.set(x, y, z)
    o.scale.set(r, r, 1)
    scene.add(o)
  }
  function lamp(x, y, z, s = 1) {
    for (const k of sides) box(x, y + k * 0.234 * s, z, 0.36 * s, 0.083 * s, 0.36 * s, ink)
    box(x, y, z, 0.23 * s, 0.41 * s, 0.23 * s, white, 1)
    for (const k of sides)
      for (const j of sides) box(x + k * 0.142 * s, y, z + j * 0.142 * s, 0.024 * s, 0.42 * s, 0.024 * s, ink)
    box(x, y + 0.31 * s, z, 0.16 * s, 0.127 * s, 0.15 * s, brass)
    glow(x, y, z, 2.3 * s)
  }
  function sign(x, y, z, w, h, label, sub = '', angle = 0) {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = Math.round((1024 * h) / w)
    const c = canvas.getContext('2d'),
      H = canvas.height
    c.fillStyle = '#102631'
    c.fillRect(0, 0, 1024, H)
    c.strokeStyle = '#e4a560'
    c.lineWidth = 5
    c.strokeRect(8, 8, 1008, H - 16)
    c.lineWidth = 2
    c.strokeRect(17, 17, 990, H - 34)
    for (const a of [35, 989]) {
      c.fillStyle = '#d4cdbf'
      c.fillRect(a - 7, H / 2 - 7, 14, 14)
    }
    c.fillStyle = '#ffe1ab'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = Math.floor(H * (sub ? 0.42 : 0.63)) + 'px Rye,serif'
    c.fillText(label, 512, H * (sub ? 0.39 : 0.53), 896)
    if (sub) {
      c.font = Math.floor(H * 0.19) + 'px Pixel,monospace'
      c.fillStyle = '#cecbbf'
      c.fillText(sub, 512, H * 0.767, 876)
    }
    const tex = new T.CanvasTexture(canvas)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 4
    const o = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex }))
    o.position.set(x, y, z)
    o.rotation.y = angle
    scene.add(o)
    box(x - 0.085 * sin(angle), y, z - 0.085 * cos(angle), w + 0.097, h + 0.095, 0.15, ink, 0, 0, angle)
  }
  const rim = new T.DirectionalLight(0x8de7ff, 1.48)
  rim.position.set(-6, 14, 4)
  scene.add(new T.HemisphereLight(0x98caff, 0xaa7057, 1.42), rim)
  scene.fog = new T.FogExp2(0x081927, 0.021)
  scene.background = new T.Color(ink)
  // Timber platform, engraved inlay, and a casino carpet leading from the lift.
  for (const s of sides) {
    solid(15.08 * s, 0, 0.24, 27)
    solid(0, 13.08 * s, 31, 0.24)
  }
  box(0, -0.16, 0, 31, 0.27, 27, ink)
  for (let k = -28; k < 28; k++) {
    let x = -15.2 - rand() * 3.5
    while (x < 15) {
      const len = 2.4 + rand() * 3.5
      box(
        x + len / 2,
        -0.061,
        k * 0.47 + 0.235,
        len - 0.021,
        0.12,
        0.453,
        pick([wood, 0x4b4643, 0x504c48, 0x474342]),
      )
      for (const s of sides)
        box(x + 0.083, 0.001, k * 0.47 + 0.235 + s * 0.12, 0.035, 0.008, 0.035, s > 0 ? oak : ink)
      x += len
    }
  }
  function rug(x, z, w, d) {
    box(x, 0.012, z, w, 0.024, d, coal)
    for (const s of sides)
      for (const t of [0.104, 0.224]) {
        box(x + s * (w / 2 - t), 0.028, z, 0.052, 0.014, d - 0.18, t < 0.2 ? dust : oak)
        box(x, 0.03, z + s * (d / 2 - t), w - 0.18, 0.016, 0.052, t < 0.2 ? dust : oak)
      }
    for (let X = x - w / 2 + 0.6; X < x + w / 2 - 0.4; X += 0.72)
      for (let Z = z - d / 2 + 0.6; Z < z + d / 2 - 0.4; Z += 0.72)
        box(X, 0.026, Z, 0.19, 0.009, 0.19, wood, 0, 0, PI / 4)
  }
  rug(0, 2.86, 5.75, 16.6)
  for (const s of sides) rug(8 * s, 3, 6.8, 5.4)
  for (const s of sides)
    for (let j = 0; j < 24; j++)
      box(s * 2.35, 0.04, 10.6 - j * 0.67, 0.17, 0.01, 0.17, j % 2 ? dust : brass, 0, 0, PI / 4)
  // Overlapping jagged strata and deep arching ceiling.
  const shale = [0x2b2a2b, 0x333335, 0x242325, 0x3a393a, 0x4a4847]
  for (const s of sides)
    for (let a = 0; a < 2; a++) {
      for (let y = 0; y < 15; y += 1.52) {
        const inner = y > 7 ? (y - 7) * 0.87 : 0
        for (let k = -16; k < 16; k += 1.17 + rand()) {
          const r = (a ? 16 : 14) - inner - rand() * 0.88 + (!a && s > 0 && Math.abs(k) < 4 && y < 5 ? 3 : 0)
          box(
            a ? s * r : k,
            y,
            a ? k : s * r,
            2.1 + rand(),
            1.94 + rand(),
            1.9 + rand(),
            pick(shale),
            0,
            (rand() - 0.5) * 0.43,
            rand() * 0.78,
          )
        }
      }
    }
  box(0, 14, 0, 32, 1, 28, ink)
  for (let j = 0; j < 85; j++) {
    const x = (rand() - 0.5) * 25,
      z = (rand() - 0.5) * 22,
      y = 8 + rand() * 4
    for (let k = 0; k < 4; k++) box(x, y + k * 1.29, z, 0.22 + k * 0.6, 1.4, 0.22 + k * 0.59, pick(shale))
  }
  for (const s of sides) {
    solid(14.18 * s, 0, 1.9, 26)
    solid(0, -12.27, 28, 2.29)
    solid(s * 7.72, 12, 11.2, 2.1)
  }
  // Trestles and angled crossbraces, with fluted collars and raised nail heads.
  function post(x, z, height) {
    box(x, height / 2, z, 0.39, height, 0.4, oak)
    box(x - 0.109, height / 2, z + 0.209, 0.041, height, 0.022, wood)
    for (const y of [0.29, 1.46, height - 0.49]) {
      box(x, y, z, 0.468, 0.21, 0.464, coal)
      for (const s of sides) box(x + s * 0.139, y, z + 0.242, 0.055, 0.055, 0.035, silver)
    }
    box(x, 0.22, z, 0.613, 0.44, 0.605, stone)
    solid(x, z, 0.56, 0.58)
  }
  for (const z of [-8.8, -1.7, 7.9]) {
    box(0, 7.1, z, 27, 0.47, 0.55, wood)
    for (const s of sides) {
      post(s * 12.19, z, 7)
      rod(s * 12.19, 4.85, s * 9.48, 7, z, 0.316, oak)
      rod(s * 12.19, 6.91, s * 6.13, 9.1, z, 0.37, wood)
      box(s * 12.19, 6.9, 0, 0.44, 0.42, 23, oak)
      lamp(s * 12.19, 2.55, z + 0.44)
    }
  }
  // Back wall ore branch, fractured and inlaid with light.
  for (let j = 0; j < 8; j++) {
    let x = -12 + rand() * 5,
      y = 6.5 + rand() * 4
    for (let k = 0; k < 16; k++) {
      const u = x + rand() * 1.42 + 0.31,
        v = y + rand() * 1.6 - 0.8
      rod(x, y, u, v, -10.77, 0.15 + rand() * 0.28, 0x838383)
      rod(x, y, u, v, -10.47, 0.035 + rand() * 0.075, pick([0xa9f6ff, 0x46d1ed]), 1)
      if (rand() > 0.4) rod(x, y, x - 0.34, y + 0.49, -10.5, 0.04, white, 1)
      x = u
      y = v
    }
  }
  // Mine waterfall, translucent streaks and spray.
  solid(8.3, -9.53, 8.76, 4.62)
  box(8.5, 0.14, -9.69, 8.38, 0.28, 4.46, 0x14697c)
  for (let i = 0; i < 138; i++)
    box(
      4.32 + rand() * 7.9,
      0.288,
      -11 + rand() * 3.49,
      0.12 + rand() * 0.7,
      0.012,
      0.027,
      pick([silver, stone, 0x5abacf]),
    )
  for (let k = 0; k < 38; k++) {
    const x = 4.46 + rand() * 7.99,
      z = k % 4 === 1 ? -8.18 - rand() * 2.99 : -7.49
    box(
      k % 4 === 1 ? 4.59 : x,
      0.17,
      z,
      0.44 + rand() * 0.6,
      0.4 + rand() * 0.54,
      0.61,
      pick(shale),
      0,
      0.23 * rand(),
      rand(),
    )
  }
  const falls = []
  for (let i = 0; i < 34; i++) {
    const h = 6.1 + rand() * 1.53,
      x = 6.53 + i * 0.126,
      z = -9.79 + rand() * 0.43
    box(x, h / 2, z, 0.17, h, 0.16, pick([0x0d576e, 0x63bbc7, 0x318ba7, 0x8be4de]), 1)
    box(x, 0.39, z + 0.28, 0.55, 0.35 + rand() * 0.49, 0.69, pick([0x399bba, white]), 1, rand() * 0.7)
    for (let j = 0; j < 4; j++) falls.push([x, h, z, rand(), 0.19 + rand() * 0.76])
  }

  const stream = new T.InstancedMesh(cube, new T.MeshBasicMaterial({ color: 0xa0ebff }), falls.length)
  stream.frustumCulled = false
  scene.add(stream)
  for (const x of [7, 8.6, 10]) glow(x, 1, -9, 5.5)
  light(8, 2, -8, 19, 8).color.set(0x27f5ff)
  // Raised track and animated silver cart, behind station.
  const rail = -6.85
  for (let i = -12; i <= 12; i += 0.6) box(i, 4.81, rail, 0.22, 0.2, 1.63, oak)
  for (const s of sides) {
    box(0, 4.68, rail + s * 0.56, 26, 0.273, 0.185, wood)
    box(0, 4.965, rail + s * 0.46, 26, 0.115, 0.103, brass)
    for (const x of [4.19, 11.99]) {
      post(s * x, rail, 4.68)
      rod(s * x, 3.11, s * (x - 1.53), 4.68, rail, 0.21, oak)
      rod(s * x, 3.11, s * (x + 1.53), 4.68, rail, 0.21, oak)
    }
  }
  // Circular safe built out of layered steel plates.
  const vx = -8.24,
    vy = 2.41
  solid(vx, -9.21, 6.08, 4.11)
  box(vx, 2.39, -10, 5.7, 4.78, 3.96, coal)
  for (let j = 0; j < 6; j++) box(vx, vy, -7.98, 4.47, 1.246, 0.259, oak, 0, (j * PI) / 6)
  for (let j = 0; j < 32; j++) {
    const a = (j * PI) / 16
    for (const [r, w, d, c] of [
      [2.13, 0.48, 0.245, brass],
      [1.78, 0.38, 0.19, ink],
      [1.52, 0.33, 0.39, stone],
      [0.7, 0.17, 0.145, silver],
    ]) {
      box(vx + r * cos(a), vy + r * sin(a), -7.778, w, d, 0.301, c, 0, a + PI / 2)
    }
    box(
      vx + 2.13 * cos(a),
      vy + 2.13 * sin(a),
      -7.594,
      0.102,
      0.102,
      0.084,
      j % 4 ? coal : white,
      j % 4 === 0,
      a,
    )
  }
  for (let k = 0; k < 4; k++) box(vx, vy, -7.53, 1.63, 0.091, 0.119, brass, 0, (k * PI) / 4)
  box(vx, vy, -7.44, 0.47, 0.47, 0.199, ink, 0, 0.785)
  for (let j = 0; j < 3; j++) box(vx - 2.25, 0.87 + 1.48 * j, -7.64, 0.59, 0.37, 0.46, dust)
  sign(vx, vy, -7.29, 0.58, 0.31, 'VII')
  // Hand-built hanging marquee and a cut crystal chandelier.
  sign(0, 5.25, -5.62, 7.18, 1.64, 'THE UNDERTOW', 'SILVER MINE   •   LEVEL  07')
  for (const s of sides) {
    for (let j = 0; j < 29; j++)
      box(-3.56 + 0.254 * j, 5.25 + s * 0.89, -5.62, 0.083, 0.088, 0.096, j % 3 ? silver : white, 1)
    box(s * 3.05, 7.49, -5.69, 0.043, 2.94, 0.058, brass)
    lamp(s * 3.89, 5.26, -5.53, 1.38)
  }
  for (let i = 0; i < 18; i++) {
    const a = (i * two) / 18,
      x = 2.51 * cos(a),
      z = 2.51 * sin(a) + 2.44
    box(x, 6.67, z, 0.94, 0.17, 0.205, brass, 0, 0, -a + PI / 2)
    box(x, 6.46, z, 0.23, 0.37, 0.218, white, 1)
    box(x, 6.17, z, 0.119, i % 2 ? 0.41 : 0.22, 0.116, silver)
    if (i % 3 === 0) {
      glow(x, 6.47, z, 1.5)
      box(x, 8.42, z, 0.027, 3.5, 0.027, dust)
    }
  }
  light(0, 5, 2.4, 33, 10)
  spill(scene, 8, 0.33, -8.5, 8, 4, 0.54).material.color.set(0x10adf6)
  // Stations: custom baize, carved footrails, scalloped rails, individual props.
  function chips(x, z, j) {
    for (let i = 0; i < j; i++) {
      box(x, 1.116 + 0.041 * i, z, 0.169, 0.034, 0.169, i % 2 ? white : coal, 0, 0, 0.1 * i)
      box(x, 1.123 + 0.041 * i, z, 0.196, 0.018, 0.099, silver, 0, 0, 0.1 * i)
    }
  }
  function die(x, z, v, ang) {
    box(x, 1.28, z, 0.39, 0.39, 0.39, white, 0, 0, ang)
    for (const [i, j] of [
      [-1, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [0, 0],
      [1, 0],
    ].slice(0, v)) {
      const X = x + i * 0.112 * cos(ang) + 0.201 * sin(ang),
        Z = z + 0.201 * cos(ang) - i * 0.112 * sin(ang)
      box(X, 1.28 + j * 0.112, Z, 0.056, 0.054, 0.018, ink, 0, 0, ang)
      box(x + j * 0.109, 1.482, z + i * 0.109, 0.061, 0.016, 0.057, ink)
    }
  }
  for (const s of [-1, 0, 1]) {
    const x = s * 8,
      z = s ? 3 : -3,
      w = s ? 3.43 : 4.96
    if (s === 0) {
      sign(x, 3.24, z - 0.709, w, 0.746, 'MINE CART')
      for (const k of sides) box(x + k * 2.16, 5.23, z - 0.78, 0.036, 3.65, 0.036, coal)
      light(x, 2, z + 1, 6, 5)
      continue
    }
    solid(x, z, w, 1.91)
    box(x, 0.061, z, w + 0.46, 0.08, 2.32, 0x211f20)
    box(x, 0.536, z, w * 0.85, 0.85, 1.49, wood)
    for (let j = 0; j < 16; j++)
      box(x + (j - 7.5) * w * 0.05, 0.518, z + 0.754, w * 0.041, 0.76, 0.073, j % 2 ? oak : wood)
    for (const k of sides) {
      box(x, 0.38, z + k * 0.951, w, 0.066, 0.063, brass)
      for (const u of sides) {
        box(x + k * w * 0.414, 0.55, z + u * 0.767, 0.164, 0.986, 0.153, coal)
        box(x + k * w * 0.414, 0.304, z + u * 0.874, 0.11, 0.124, 0.176, dust)
      }
      box(x, 0.963, z + k * 0.911, w + 0.079, 0.21, 0.151, oak)
      box(x, 1.072, z + k * 0.91, w + 0.078, 0.041, 0.146, brass)
      box(x + k * w * 0.488, 1.015, z, 0.167, 0.179, 1.76, brass)
      lamp(x + k * (w * 0.5 - 0.21), 1.42, z - 0.711, 0.93)
      box(x + k * (w * 0.481), 5.09, z - 0.78, 0.022, 3.65, 0.022, coal)
    }
    box(x, 1, z, w, 0.175, 1.78, coal)
    const name = s === 0 ? 'MINE CART' : s === 1 ? 'LIAR’S DICE' : 'CLAN REGISTRY'
    sign(x, 2.994, z - 0.709, w, 0.746, name)
    sign(x, 0.599, z + 0.817, w * 0.63, 0.361, name)
    if (s) sign(x - s * (w / 2 + 0.035), 0.61, z, 1.43, 0.412, name, '', (-s * PI) / 2)
    sign(x, 0.617, z - 0.873, w * 0.64, 0.38, name, '', PI)
    for (let j = 0; j < 5; j++)
      chips(x - w * 0.38 + 0.191 * j, z - 0.29 + rand() * 0.19, 2 + Math.floor(rand() * 6))
    if (!s) {
      for (let j = -10; j <= 10; j++) {
        const h = 0.15 + 0.096 * sin(j * 1.42) + 0.012 * j
        box(j * 0.133, 1.096, z - h, 0.087, 0.016, Math.max(0.058, h * 2), j % 4 ? dust : white, 1)
      }
      for (const k of sides) box(x, 1.094, z + k * 0.621, w - 0.728, 0.008, 0.028, silver)
      light(x, 2, z + 1, 6, 5)
    } else if (s > 0) {
      die(x + 0.06, z + 0.092, 5, -0.22)
      die(x + 0.67, z - 0.054, 3, 0.32)
      box(x - 0.656, 1.305, z + 0.311, 0.291, 0.427, 0.298, oak)
      box(x - 0.656, 1.51, z + 0.311, 0.334, 0.057, 0.334, brass)
      box(x - 0.656, 1.544, z + 0.311, 0.246, 0.022, 0.246, ink)
    } else {
      for (const j of sides) {
        box(x + 0.263 * j, 1.138, z, 0.523, 0.09, 0.742, oak)
        box(x + 0.257 * j, 1.203, z, 0.483, 0.051, 0.679, white)
        for (let k = 0; k < 6; k++)
          box(x + 0.259 * j, 1.237, z - 0.21 + k * 0.074, 0.243 + rand() * 0.17, 0.012, 0.019, coal)
      }
      box(x + 0.813, 1.198, z - 0.071, 0.19, 0.219, 0.19, ink)
      rod(x + 0.82, 1.259, x + 1.209, 1.992, z - 0.071, 0.04, brass)
      box(x + 1.126, 1.879, z - 0.07, 0.141, 0.45, 0.034, white, 0, -0.47)
    }
  }
  // Treasury wall: silver bullion, deposit boxes and gilt mullions.
  solid(0, -10, 7.08, 2.52)
  box(0, 2.21, -9.84, 7.06, 4.445, 1.48, wood)
  for (let j = 0; j <= 4; j++) box(0, 0.28 + j * 0.96, -9, 7.05, 0.142, 0.58, brass)
  for (let j = -3; j <= 3; j++) {
    box(j * 1.108, 2.21, -9.03, 0.121, 4.333, 0.373, oak)
    if (j === 3) continue
    for (let row = 0; row < 4; row++) {
      const x = j * 1.108 + 0.554,
        y = 0.43 + row * 0.96
      if ((j + row + 3) % 3) {
        for (let slot = 0; slot < 3; slot++) {
          box(x, y + 0.135 + slot * 0.269, -8.96, 0.93, 0.228, 0.197, stone)
          box(x, y + 0.139 + slot * 0.269, -8.843, 0.252, 0.089, 0.091, silver)
        }
      } else {
        for (let level = 0; level < 3; level++)
          for (let k = 0; k < 3 - level; k++) {
            const X = x + (k - 1 + level * 0.5) * 0.307
            box(X, y + 0.024 + level * 0.21, -8.95, 0.273, 0.198, 0.418, pick([silver, brass, white]))
            box(X, y + 0.092 + level * 0.21, -8.735, 0.235, 0.035, 0.014, white, 1)
          }
      }
    }
  }
  for (const s of sides) {
    lamp(3.32 * s, 2.53, -8.56)
    box(s * 1.21, 1.477, 12.14, 0.075, 2.86, 0.093, brass)
  }
  for (const x of [-0.85, 0, 0.85]) box(x, 2.771, 12.076, 0.59, 0.117, 0.103, white, 1)
  light(0, 2, -7.97, 8, 5)
  // Side walls: ore bins, lamps, barrel racks and gang banners.
  for (const s of sides) {
    for (const z of [-4, 1, 5, 10]) {
      for (let k = 0; k < 4; k++) {
        const x = s * (11.95 + (k % 2) * 0.74),
          Z = z + Math.floor(k / 2) * 0.82
        for (let j = 0; j < 4; j++) box(x, 0.51, Z, 0.644, 1, 0.446, pick([oak, wood]), 0, 0, j * PI * 0.25)
        for (const y of [0.17, 0.78])
          for (let j = 0; j < 3; j++) box(x, y, Z, 0.722, 0.095, 0.476, coal, 0, 0, (j * PI) / 3)
      }
      solid(s * 12.33, z + 0.4, 1.57, 1.69)
      lamp(s * 11.96, 1.36, z)
    }
    for (let j = 0; j < 7; j++) {
      const X = s * (4 + j * 1.131),
        y = 0.98 + rand() * 0.32
      for (let k = 0; k < (j % 3 === 1 ? 2 : 1); k++) {
        box(X, y * 0.5 + k * y, 10.63, 1.105, y, 1.169, wood)
        for (const u of sides) {
          box(X + u * 0.466, y * 0.5 + k * y, 10.024, 0.095, y, 0.105, oak)
          box(X, y * 0.5 + k * y + u * y * 0.417, 10.021, 1.097, 0.104, 0.109, oak)
          box(X, y * 0.5 + k * y, 9.946, 0.089, 1.23, 0.096, dust, 0, u * 0.75)
        }
      }
    }
    solid(7.33 * s, 10.65, 7.994, 1.375)
    post(s * 1.81, 11.08, 5.1)
    lamp(s * 1.81, 2.04, 10.69)
    // Weighted ore lift riding behind a steel grille.
    box(s * 1.57, 1.42, 11.765, 0.097, 2.86, 1.7, coal)
  }
  // Keep the lift threshold reachable from the centre aisle.
  box(0, 1.87, 12.98, 3.26, 3.79, 0.16, ink)
  box(0, 0.05, 11.8, 3.206, 0.09, 1.87, dust)
  for (let j = -4; j <= 4; j++) {
    box(j * 0.317, 1.541, 12.699, 0.073, 3.015, 0.092, brass)
    if (Math.abs(j) < 4)
      for (const s of sides) box(j * 0.347, 1.59, 12.518, 0.048, 3.15, 0.089, oak, 0, 0.28 * s)
  }
  box(0, 3.388, 11.117, 3.48, 0.893, 0.545, oak)
  sign(0, 3.39, 10.801, 3.39, 0.765, 'SURFACE LIFT', 'BACK TO THE SALOON', PI)
  // Cornice banners and carved mine supports.
  for (const s of sides) {
    for (const z of [2.8, -4.7]) {
      box(13.177 * s, 3.7, z, 0.17, 4.12, 2.527, coal)
      for (const a of sides) box(13.043 * s, 3.69, z + a * 1.087, 0.058, 4.06, 0.076, silver)
      sign(
        12.97 * s,
        3.755,
        z,
        2,
        1.29,
        z < 0 ? (s < 0 ? 'VII' : 'PD') : s < 0 ? 'CLAN' : 'DICE',
        s < 0 ? 'GANG CAMP' : 'SILVER CLUB',
        (-s * PI) / 2,
      )
    }
    for (let k = 0; k < 34; k++) {
      const x = s * (5 + rand() * 5.46),
        z = -5.47 - rand() * 0.21
      box(x, 0.2, z, 0.47, 0.16 + rand() * 0.48, 0.439, stone, 0, rand(), rand())
      box(x, 0.63, z, 0.096, rand() * 0.83 + 0.18, 0.11, pick([silver, white, dust]), 1, rand() - 0.5)
    }
    solid(s * 7.85, -5.547, 5.943, 0.61)
  }
  flush(scene)
  // Cart uses its own shared local transform.
  const cart = group()
  box(0, 0.298, 0, 1.52, 0.224, 0.95, ink)
  for (const s of sides) {
    for (const u of sides) {
      for (let k = 0; k < 3; k++) box(s * 0.543, 0.202, u * 0.501, 0.422, 0.244, 0.148, coal, 0, (k * PI) / 3)
      box(s * 0.543, 0.202, u * 0.598, 0.139, 0.142, 0.088, brass)
    }
    for (let j = 0; j < 4; j++)
      box(0, 0.472 + j * 0.16, s * 0.516, 1.518 + j * 0.123, 0.149, 0.08, j % 2 ? oak : wood)
    box(0.828 * s, 0.686, 0, 0.082, 0.724, 1.077, brass, 0, -s * 0.182)
    box(0, 1.07, s * 0.516, 2, 0.104, 0.14, dust)
  }
  for (let j = 0; j < 28; j++)
    box(
      (rand() - 0.5) * 1.489,
      1.08 + rand() * 0.212,
      rand() - 0.5,
      0.203,
      0.28,
      0.208,
      pick([white, brass, silver]),
      1,
      rand(),
      rand(),
    )
  flush(cart)
  const motes = new T.BufferGeometry(),
    points = new Float32Array(1440)
  for (let j = 0; j < points.length; j += 3) {
    points[j] = (rand() - 0.5) * 25
    points[j + 1] = rand() * 8
    points[j + 2] = (rand() - 0.5) * 20
  }
  motes.setAttribute('position', new T.BufferAttribute(points, 3))
  const specks = new T.Points(
    motes,
    new T.PointsMaterial({ size: 0.027, color: white, transparent: true, opacity: 0.48, depthWrite: false }),
  )
  scene.add(specks)
  function update(t) {
    cart.position.set(((t * 2.72 + 21) % 28) - 14, 5.039 + 0.014 * sin(t * 19), rail)
    aura.opacity = 0.234 + 0.023 * sin(t * 5.4) + 0.016 * sin(t * 11)
    specks.position.set(0.35 * sin(t * 0.38), 0.29 * cos(t * 0.5), 0.27 * sin(t * 0.29))
    falls.forEach(([x, h, z, r, len], i) => {
      const u = (t * 0.822 + r) % 1
      tmp.position.set(x, h * (1 - u * u) + 0.265, z + 0.106 + 0.545 * u * u)
      tmp.scale.set(0.033 + 0.031 * r, len * (0.19 + u), 0.06)
      tmp.rotation.set(-0.08, 0, 0)
      tmp.updateMatrix()
      stream.setMatrixAt(i, tmp.matrix)
    })
    stream.instanceMatrix.needsUpdate = true
  }
  update(0)
  return { blocks, update }
}
