// Moonrise roof. Coordinates are in metres. Voxel meshes batch by finish and motion.
import { surface, spill } from './materials.js'
import * as THREE from 'three'

export function buildRooftop(scene) {
  const blocks = [],
    lanterns = [],
    PI = Math.PI
  let seed = 60972
  function random() {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const pick = (a) => a[Math.floor(a.length * random())]
  const wall = '#633926',
    oak = '#925031',
    cut = '#ba7649',
    metal = '#343643',
    bright = '#f4bd72',
    ink = '#15141c',
    dark = '#321c1b',
    jet = '#101122',
    white = '#ffe3a9',
    steel = '#96a7b8',
    cream = '#f7d39b'
  const color = new THREE.Color()
  const batches = [0, 1].map(() => ({ p: [], n: [], c: [] }))
  let C = 1,
    S = 0,
    X = 0,
    Z = 0
  function local(x, z, a, task) {
    const saved = [X, Z, C, S]
    ;[X, Z] = world(x, z)
    C = Math.cos(a + Math.atan2(saved[3], saved[2]))
    S = Math.sin(a + Math.atan2(saved[3], saved[2]))
    task()
    ;[X, Z, C, S] = saved
  }
  function world(x, z) {
    return [X + x * C + z * S, Z - x * S + z * C]
  }
  function solid(x, z, w, d) {
    let [a, b] = world(x, z),
      rx = (Math.abs(w * C) + Math.abs(d * S)) / 2,
      rz = (Math.abs(w * S) + Math.abs(d * C)) / 2
    blocks.push([a - rx, b - rz, a + rx, b + rz])
  }
  const cube = new THREE.BoxGeometry().toNonIndexed(),
    v = cube.attributes.position.array,
    n = cube.attributes.normal.array
  function box(x, y, z, w, h, d, c, lit = false, roll = 0) {
    const out = batches[+lit],
      cx = Math.cos(roll),
      sx = Math.sin(roll)
    color.set(c)
    for (let i = 0; i < v.length; i += 3) {
      const a = x + w * v[i] * cx - h * v[i + 1] * sx,
        b = y + h * v[i + 1] * cx + w * v[i] * sx,
        k = z + d * v[i + 2]
      const nx = n[i] * cx - n[i + 1] * sx,
        ny = n[i + 1] * cx + n[i] * sx,
        nz = n[i + 2]
      out.p.push(X + a * C + k * S, b, Z - a * S + k * C)
      out.n.push(nx * C + nz * S, ny, nz * C - nx * S)
      const shade = lit
        ? 1
        : (ny < -0.5 ? 0.58 : ny > 0.5 ? 1.12 : Math.abs(nx) > 0.8 ? 0.86 : 1) *
          (0.57 + 0.43 * Math.min(1, Math.max(0, b * 1.8)))
      out.c.push(color.r * shade, color.g * shade, color.b * shade)
    }
  }
  function rod(x1, y1, x2, y2, z, w, d, c, lit = false) {
    box(
      (x1 + x2) / 2,
      (y1 + y2) / 2,
      z,
      Math.hypot(x2 - x1, y2 - y1),
      w,
      d,
      c,
      lit,
      Math.atan2(y2 - y1, x2 - x1),
    )
  }
  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat),
      [a, b] = world(x, z)
    m.position.set(a, y, b)
    m.rotation.y = Math.atan2(S, C)
    scene.add(m)
    return m
  }
  function paint(w, h, draw, pixel = false) {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const g = canvas.getContext('2d')
    g.imageSmoothingEnabled = false
    draw(g, w, h)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    if (pixel) tex.magFilter = THREE.NearestFilter
    tex.anisotropy = 4
    return tex
  }
  function art(x, y, z, w, h, map, floor = false, alpha = false) {
    const material = new THREE.MeshBasicMaterial({ map, transparent: alpha, depthWrite: !alpha })
    const m = mesh(new THREE.PlaneGeometry(w, h), material, x, y, z)
    if (floor) m.rotateX(-PI / 2)
    return m
  }
  function rect(g, c, x, y, w, h) {
    g.fillStyle = c
    g.fillRect(x, y, w, h)
  }
  function lettering(g, text, x, y, size, c, max, serif = true) {
    g.font =
      '900 ' +
      size +
      'px ' +
      (serif ? '"Rye","Rockwell","Georgia",serif' : '"Arial Black","Arial",sans-serif')
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = c
    g.fillText(text, x, y, max)
  }
  const soft = paint(96, 96, (g, w, h) => {
    const gr = g.createRadialGradient(48, 48, 0, 48, 48, 48)
    gr.addColorStop(0, '#fff')
    gr.addColorStop(0.23, '#ffffffa0')
    gr.addColorStop(0.66, '#ffffff24')
    gr.addColorStop(1, '#ffffff00')
    g.fillStyle = gr
    g.fillRect(0, 0, w, h)
  })
  const shadows = new THREE.MeshBasicMaterial({
    map: soft,
    color: 0x000000,
    transparent: true,
    depthWrite: false,
    opacity: 0.94,
  })
  function shadow(x, z, w, d, y = 0.019) {
    mesh(new THREE.PlaneGeometry(w, d), shadows, x, y, z).rotateX(-PI / 2)
  }
  function glow(x, y, z, size) {
    const a = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: soft,
        color: 0xff9d42,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    const [wx, wz] = world(x, z)
    a.position.set(wx, y, wz)
    a.scale.set(size, size, 1)
    scene.add(a)
    lanterns.push(a)
  }
  function bulb(x, y, z, power, range) {
    const a = new THREE.PointLight(0xffbb71, power, range, 1.45)
    a.position.set(x, y, z)
    scene.add(a)
  }
  function plank(horizontal) {
    const tex = paint(
      512,
      512,
      (g, w, h) => {
        rect(g, ink, 0, 0, w, h)
        for (let j = 0; j < 16; j++) {
          const y = j * 32,
            off = Math.floor(random() * 255)
          for (let i = off - 256; i < 512; i += 256) {
            const c = 55 + Math.floor(random() * 21)
            rect(g, 'rgb(' + c + ',' + (c - 6) + ',' + (c - 11) + ')', i, y, 254, 30)
            rect(g, '#ffffff20', i, y, 254, 1)
            for (let k = 0; k < 50; k++)
              rect(
                g,
                pick(['#ffffff0a', '#00000022', '#00000012']),
                i + random() * 215,
                y + random() * 29,
                2 + random() * 35,
                1,
              )
            for (let a of [5, 247]) for (let b of [6, 22]) rect(g, ink, i + a, y + b, 2, 2)
            const u = i + 20 + random() * 200
            rect(g, '#00000041', u, y + 13, 9, 2)
            rect(g, '#0000001b', u - 4, y + 11, 17, 1)
          }
        }
      },
      true,
    )
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(horizontal ? 5 : 3, horizontal ? 4.5 : 1.4)
    return tex
  }
  const floor = mesh(
    new THREE.PlaneGeometry(30, 26),
    new THREE.MeshStandardMaterial({
      map: plank(true),
      bumpMap: surface('wood', 6, 5),
      bumpScale: 0.09,
      color: 0xffd6bd,
      roughness: 0.65,
    }),
    0,
    0,
    0,
  )
  floor.rotation.x = -PI / 2
  function sign(x, y, z, width, height, title, sub = '', marquee = false) {
    const W = marquee ? 1024 : 512,
      H = Math.max(100, Math.round((W * height) / width))
    const map = paint(W, H, (g, w, h) => {
      rect(g, jet, 0, 0, w, h)
      for (let i = 0; i < h; i += 5) rect(g, pick(['#2b1717', '#321c18', '#291918']), 0, i, w, 5)
      for (const a of [4, 9]) {
        g.strokeStyle = a === 4 ? cut : bright
        g.lineWidth = 2
        g.strokeRect(a, a, w - 2 * a, h - 2 * a)
      }
      for (const a of [22, w - 22])
        for (const b of [22, h - 22]) {
          rect(g, bright, a - 3, b - 3, 6, 6)
          rect(g, oak, a - 1, b - 1, 3, 3)
        }
      const y = sub ? h * 0.417 : h * 0.53,
        sz = sub ? h * 0.62 : h * 0.69
      lettering(g, title, w / 2 + 2, y + 3, sz, oak, w * 0.84)
      lettering(g, title, w / 2, y, sz, white, w * 0.84)
      if (sub) lettering(g, sub, w / 2, h * 0.796, h * 0.153, bright, w * 0.81, false)
    })
    box(x, y, z, width + 0.24, height + 0.22, 0.19, ink)
    for (const s of [-1, 1]) {
      box(x, y + s * (height / 2 + 0.078), z + 0.06, width + 0.4, 0.11, 0.3, oak)
      box(x, y + s * (height / 2 + 0.126), z + 0.19, width + 0.41, 0.035, 0.035, cut)
      if (marquee)
        for (let i = -12; i <= 12; i++)
          box(x + (i * width) / 25, y + s * (height / 2 + 0.079), z + 0.222, 0.072, 0.072, 0.04, white, true)
    }
    art(x, y, z + 0.101, width, height, map)
  }
  function lightFixture(x, y, z, chain = 0) {
    if (chain > 0) box(x, y + 0.35 + chain / 2, z, 0.042, chain, 0.042, ink)
    box(x, y, z, 0.27, 0.45, 0.27, white, true)
    for (const s of [-1, 1]) {
      box(x, y + 0.26 * s, z, 0.42, 0.082, 0.42, ink)
      box(x, y + 0.31 * s, z, 0.25, 0.052, 0.25, cut)
      for (const a of [-1, 1]) box(x + 0.145 * s, y, z + 0.145 * a, 0.029, 0.45, 0.029, dark)
    }
    box(x, y + 0.4, z, 0.115, 0.166, 0.115, metal)
    glow(x, y, z, 2.1)
  }
  function octagon(x, y, z, r, h, c) {
    for (let i = 0; i < 2; i++)
      local(x, z, (i * PI) / 4, () => box(0, y + i * 0.0002, 0, r * 2, h, r * 0.83, c))
    for (let i = 0; i < 2; i++)
      local(x, z, (i * PI) / 4, () => box(0, y + i * 0.0002, 0, r * 0.83, h, r * 2, c))
  }
  // Independent batches let the cable car, steam train and telescope move as units.
  function bake() {
    const group = new THREE.Group()
    for (let i = 0; i < batches.length; i++) {
      const a = batches[i]
      if (!a.p.length) continue
      const geo = new THREE.BufferGeometry()
      for (const [name, values] of [
        ['position', a.p],
        ['normal', a.n],
        ['color', a.c],
      ]) {
        geo.setAttribute(name, new THREE.Float32BufferAttribute(values, 3))
        values.length = 0
      }
      const mat = i
        ? new THREE.MeshBasicMaterial({ vertexColors: true })
        : new THREE.MeshLambertMaterial({ vertexColors: true })
      group.add(new THREE.Mesh(geo, mat))
    }
    scene.add(group)
    return group
  }
  const TAU = PI * 2
  const sun = new THREE.DirectionalLight(0x99bfff, 1.62)
  sun.position.set(-5, 8, -7)
  scene.add(sun, new THREE.HemisphereLight(0x93beff, 0xb36c50, 1.12))
  bulb(0, 3.35, -2.7, 26, 10)
  bulb(-8, 3.45, 3, 23, 9)
  bulb(0, 3.15, 10, 13, 9)
  bulb(-11.3, 3.8, -9, 18, 8)
  bulb(11, 4, -8, 20, 8)
  const firelight = new THREE.PointLight(0xff8331, 18, 10, 1.45)
  firelight.position.set(8, 1.55, 3)
  scene.add(firelight)
  spill(scene, 8, 0.064, 3, 9, 8, 0.51).material.color.set(0xff6f0f)
  // The sky dome sits within the 100 m clip range even viewed from a roof corner.
  const dusk = paint(8, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h)
    for (const [y, c] of [
      [0, '#030817'],
      [0.27, '#081938'],
      [0.386, '#193967'],
      [0.45, '#735b91'],
      [0.49, '#f2a069'],
      [0.52, '#985472'],
      [0.57, '#291e39'],
      [1, '#131933'],
    ])
      gr.addColorStop(y, c)
    g.fillStyle = gr
    g.fillRect(0, 0, w, h)
  })
  mesh(
    new THREE.SphereGeometry(78, 48, 32),
    new THREE.MeshBasicMaterial({ map: dusk, side: THREE.BackSide }),
    0,
    0,
    0,
  )
  const twinkles = []
  for (let layer = 0; layer < 3; layer++) {
    const a = []
    for (let i = 0; i < [2350, 370, 160][layer]; i++) {
      const yaw = random() * TAU,
        pitch = random() * 1.48 + 0.065
      const r = 71 * Math.cos(pitch)
      a.push(Math.cos(yaw) * r, Math.sin(pitch) * 71, Math.sin(yaw) * r)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(a, 3))
    const o = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color: 0xfff4d8,
        size: [0.18, 0.32, 0.51][layer],
        opacity: 0.83,
        transparent: true,
        depthWrite: false,
      }),
    )
    scene.add(o)
    twinkles.push(o)
  }
  for (let i = 0; i < 60; i++) {
    const yaw = random() * TAU,
      py = 0.13 + random() * 0.8
    local(0, 0, yaw, () => {
      const x = 0,
        y = 64 * Math.sin(py),
        z = -64 * Math.cos(py)
      box(x, y, z, 0.17, 0.86, 0.17, white, true)
      box(x, y, z, 0.68, 0.17, 0.17, white, true)
    })
  }
  // Dithered full moon, high-contrast mare and impact craters.
  const moonMap = paint(
    140,
    140,
    (g, w, h) => {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const dx = (x - 70) / 68,
            dy = (y - 70) / 68,
            d = dx * dx + dy * dy
          if (d > 1) continue
          let c = 248 - 14 * d + 5 * dy
          for (const [u, v, r] of [
            [24, 42, 13],
            [43, 36, 9],
            [97, 26, 16],
            [96, 42, 10],
            [122, 60, 10],
            [82, 50, 6],
            [35, 84, 14],
            [49, 94, 9],
            [39, 71, 10],
            [75, 119, 10],
            [106, 101, 5],
            [67, 70, 8],
            [117, 72, 6],
          ]) {
            const a = Math.hypot(x - u, y - v)
            const edge = 1.88 * Math.cos(x * 0.35 + y * 0.18) + 2.46 * Math.sin(y * 0.51 - x * 0.25)
            if (a < r + edge + random() * 3) c -= a < r * 0.74 ? 23 : 13
          }
          if (random() < 0.04) c -= 11
          c = Math.round(c / 5) * 5
          rect(g, 'rgb(' + c + ',' + (c - 2) + ',' + (c - 12) + ')', x, y, 1, 1)
        }
    },
    true,
  )
  const moon = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: moonMap, alphaTest: 0.5, transparent: false }),
  )
  moon.position.set(-5, 21.6, -54)
  moon.scale.set(17.8, 17.8, 1)
  scene.add(moon)
  const aura = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: soft,
      color: 0x9ecaff,
      transparent: true,
      opacity: 0.47,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  )
  aura.scale.set(49, 49, 1)
  aura.position.set(-5, 21.7, -54.3)
  scene.add(aura)
  // Cumulus streamers and cut mesas in three receding strata.
  for (let i = 0; i < 23; i++) {
    local(0, 0, random() * TAU, () => {
      const h = 6.5 + random() * 7.55
      for (let j = 0; j < 6; j++) {
        const y = h + random() * 0.9
        box(
          random() * 8,
          y,
          -49 + random(),
          random() * 6 + 1,
          0.14 + random() * 0.29,
          1,
          pick(['#925266', '#ad6b6a', '#5e425e']),
          true,
        )
      }
    })
  }
  for (const [rad, step, base, tint] of [
    [62, 78, 6.5, '#824d62'],
    [53, 57, 4.2, '#513656'],
    [45, 53, 2, '#34263e'],
  ]) {
    for (let i = 0; i < step; i++)
      local(0, 0, (i * TAU) / step, () => {
        const w = (rad * TAU) / step + 1.7,
          h = base + random() * 2.4
        box(0, -8, -rad, w, 16 + h * 2, 7, tint, true)
        if (i % 5 === 0 || random() < 0.16) {
          const rise = 2 + random() * 5.5
          box(0, h + rise * 0.24, -rad, w * 0.85, rise * 0.53, 6, tint, true)
          box(0, h + rise * 0.61, -rad, w * 0.54, rise * 0.74, 4.3, tint, true)
          box(-0.6, h + rise, -rad, w * 0.47, rise * 0.21, 4, tint, true)
          for (let j = 0; j < 4; j++)
            box(
              random() * w * 0.5 - w * 0.25,
              h + 0.3 * rise,
              -rad + 2.23,
              0.36,
              random() * rise,
              0.3,
              tint,
              true,
            )
        }
      })
  }
  box(0, -11.6, 0, 130, 2, 130, '#343331', true)
  box(0, -5.2, 0, 30, 10.34, 26, dark)
  // Lantern-lit streets below the hotel. Complete four-sided blocks of shops.
  function hotel(x, z, width, depth, h, i) {
    const f = -10.5,
      top = f + h
    box(x, f + h / 2, z, width, h, depth, pick([metal, '#322e2a', '#51483d']))
    box(x, top, z, width + 0.28, 0.29, depth + 0.31, ink)
    box(x, top + 0.165, z, width + 0.33, 0.12, depth + 0.31, oak)
    for (const k of [-1, 1]) {
      box(x + k * (width / 2 - 0.1), top + 0.42, z, 0.18, 0.46, depth, dark)
      box(x + k * (width / 2 - 0.1), f + h / 2, z + depth / 2, 0.25, h, 0.24, ink)
    }
    box(x, top + 0.46, z + depth / 2 - 0.13, width, 0.53, 0.32, wall)
    box(x, top + 0.74, z + depth / 2 - 0.11, width + 0.2, 0.084, 0.41, cut)
    if (i % 3 === 0) {
      box(x - 1, top + 0.93, z, 0.76, 1.75, 0.73, wall)
      box(x - 1, top + 1.82, z, 0.85, 0.21, 0.84, ink)
    }
    for (let y = top - 1.35; y > f + 0.89; y -= 2.35) {
      box(x, y - 0.92, z + depth / 2 + 0.21, width, 0.12, 0.54, dark)
      for (let u = x - width / 2 + 1; u < x + width / 2 - 0.51; u += 1.45) {
        const c = pick(['#101014', '#201e1c', '#ffb039', '#d87428', '#ed9854'])
        box(u, y, z + depth / 2 + 0.025, 0.79, 1.17, 0.12, c, true)
        box(u, y, z + depth / 2 + 0.095, 0.068, 1.17, 0.044, ink)
        box(u, y, z + depth / 2 + 0.094, 0.81, 0.073, 0.042, ink)
      }
    }
    box(x, f + 1.09, z + depth / 2 + 0.15, 1.34, 2.16, 0.12, jet)
    box(x, f + 2.6, z + depth / 2 + 1.01, width, 0.22, 2.1, wall)
    for (let u = x - width / 2 + 0.29; u < x + width / 2; u += width / 4)
      box(u, f + 1.26, z + depth / 2 + 1.91, 0.13, 2.5, 0.13, ink)
    box(x, f + 0.15, z + depth / 2 + 1.32, width, 0.32, 3.2, oak)
  }
  function cactus(x, z, y = -10.5) {
    const h = 1.6 + random() * 2.9
    box(x, y + h / 2, z, 0.4, h, 0.39, ink)
    for (const a of [-1, 1]) {
      const t = y + h * (0.3 + random() * 0.3)
      box(x + 0.36 * a, t, z, 0.89, 0.24, 0.29, ink)
      box(x + 0.75 * a, t + 0.43, z, 0.31, 0.94, 0.31, ink)
    }
  }
  for (let s = 0; s < 4; s++)
    local(0, 0, (s * PI) / 2, () => {
      const dist = s % 2 ? 24 : 22
      for (let i = -3; i <= 3; i++) {
        const x = 7.6 * i
        hotel(x, -dist - 6.1, 5.95 + random(), 4.5, 3.7 + random() * 3.9, i)
        if (i % 2 !== 0) local(x, -dist + 4.2, PI, () => hotel(0, 0, 5.8, 3.1, 3.6 + random() * 3.1, i))
        cactus(x + 3.52, -dist - 1.6)
        box(x + 3.52, -8.96, -dist - 1.41, 0.16, 3.4, 0.17, ink)
        box(x + 3.52, -7.12, -dist - 1.41, 0.35, 0.51, 0.34, white, true)
      }
      box(0, -10.43, -dist, 52, 0.18, 5.15, '#494644', true)
      for (let i = 0; i < 42; i++) cactus((random() - 0.5) * 65, -dist - 11 - random() * 3)
      for (let i = -3; i < 4; i++) {
        const x = i * 8.9
        box(x, -5.69, -dist + 1, 0.18, 9.7, 0.21, ink)
        box(x, -1.48, -dist + 1, 1.74, 0.16, 0.12, ink)
        if (i < 3)
          for (let j = 0; j < 8; j++) {
            const y = (k) => -1.53 - 0.42 * Math.sin((k * PI) / 8)
            rod(x + j * 1.1125, y(j), x + (j + 1) * 1.1125, y(j + 1), -dist + 1, 0.041, 0.041, ink)
          }
      }
    })
  // Distant civic skyline: lit clock spires, a timber water tank and tall
  // stepped saloon facades. The centre of the rail viaduct stays visible.
  function tower(x, z, h) {
    const r = 1.42
    box(x, h / 2 - 4.9, z, 3, h + 9.8, 3, metal)
    for (const y of [h, h - 2.26, h - 5.02]) {
      box(x, y, z, 3.48, 0.2, 3.48, ink)
      box(x, y + 0.13, z, 3.54, 0.09, 3.54, cut)
    }
    for (let k = 0; k < 4; k++)
      local(x, z, (k * PI) / 2, () => {
        box(0, h - 1.05, r + 0.09, 1.56, 1.53, 0.12, jet)
        box(0, h - 1.05, r + 0.2, 1.21, 1.21, 0.13, bright, true)
        rod(0, h - 1.02, 0, h - 0.57, r + 0.29, 0.08, 0.12, jet)
        rod(0, h - 1.02, 0.41, h - 1.19, r + 0.29, 0.083, 0.12, jet)
        for (const j of [-0.8, -0.4, 0, 0.4, 0.8]) box(j, h - 3.5, r + 0.11, 0.26, 1.59, 0.14, oak, true)
        for (const s of [-1, 1]) box(s * 1.29, h - 2.4, r + 0.11, 0.18, 4.82, 0.21, dark)
      })
    for (let i = 0; i < 8; i++) box(x, h + 0.25 + 0.28 * i, z, 3.34 - i * 0.4, 0.3, 3.34 - i * 0.4, ink)
    box(x, h + 2.97, z, 0.11, 1.67, 0.11, steel)
    box(x, h + 3.69, z, 0.27, 0.27, 0.27, white, true)
  }
  tower(-24.8, -31.74, 3.12)
  tower(20.48, 31.1, 3.76)
  for (let k = 0; k < 4; k++)
    local(0, 0, (k * PI) / 2, () => {
      const z = k % 2 ? -30.1 : -28
      const roof = k === 0 ? [3] : [-2, 0, 2]
      for (const i of roof) {
        const u = i * 7.6,
          h = 1.09 + 1.21 * (1 + Math.cos(i * 2 + k * 1.3))
        box(u, h * 0.5 - 3, z, 6.1, 6 + h, 4.58, dark)
        for (let j = 0; j < 3; j++) {
          box(u, h - j * 0.41, z + 2.23, 3.9 + j * 1.38, 0.5, 0.49, wall)
          box(u, h + 0.21 - j * 0.41, z + 2.33, 4.08 + j * 1.38, 0.11, 0.53, cut)
        }
        for (let j = 0; j < 2; j++) {
          const y = h - 1.87 - 1.87 * j
          for (let u0 = -2; u0 <= 2; u0++) {
            box(u + u0 * 1.11, y, z + 2.321, 0.67, 1.06, 0.081, pick([ink, bright, steel, cream]), true)
            box(u + u0 * 1.11, y, z + 2.391, 0.09, 1.07, 0.08, ink)
          }
          box(u, y - 0.81, z + 2.49, 6.32, 0.19, 0.76, ink)
          box(u, y - 0.65, z + 2.58, 6.39, 0.08, 0.84, oak)
        }
        box(u + 2.28, h + 0.41, z - 0.22, 0.63, 2.51, 0.62, metal)
        box(u + 2.28, h + 1.69, z - 0.22, 0.86, 0.21, 0.83, ink)
      }
      const x = k === 0 ? 15.5 : -7.7
      for (const s of [-1, 1]) {
        box(x + 1.27 * s, -2.7, z, 0.22, 8.9, 0.21, wall)
        rod(x + s * 1.27, 1.43, x - s * 1.27, -3.12, z, 0.178, 0.17, dark)
      }
      box(x, 1.36, z, 3.93, 0.24, 3.92, dark)
      octagon(x, 2.7, z, 1.49, 2.58, wall)
      for (const h of [1.81, 2.68, 3.61, 3.99]) octagon(x, h, z, 1.55, 0.105, ink)
      for (let j = 0; j < 5; j++) octagon(x, 4.1 + j * 0.23, z, 1.83 - 0.34 * j, 0.24, metal)
    })
  // Narrow-gauge railway on a wooden trestle.
  const railZ = -36.5
  box(0, -3.38, railZ, 97, 0.39, 2.72, ink)
  for (let x = -47; x <= 47; x += 4) {
    for (let s of [-1, 1]) {
      box(x, -6.95, railZ + s, 0.29, 7.2, 0.29, wall)
      rod(x, -3.48, x + 4, -9.98, railZ + s, 0.24, 0.21, ink)
      rod(x, -9.98, x + 4, -3.48, railZ + s, 0.22, 0.23, dark)
    }
  }
  for (let i = -47; i < 48; i += 0.81) box(i, -3.1, railZ, 0.38, 0.2, 2.52, dark)
  for (const s of [-1, 1]) box(0, -2.95, railZ + s * 0.83, 96, 0.135, 0.14, steel)
  bake()
  // Engine, tender and four lit passenger carriages.
  for (let i = 0; i < 6; i++) {
    const x = -i * 5.9
    box(x, 0.52, 0, 5.86, 0.34, 2.11, ink)
    for (let j of [-2, -1.1, 1.1, 2])
      for (let k of [-1, 1]) {
        box(x + j, 0.42, 0.94 * k, 0.71, 0.71, 0.23, jet)
        box(x + j, 0.42, 1.072 * k, 0.31, 0.31, 0.09, steel, false, 0.78)
      }
    if (i === 0) {
      box(x + 0.8, 1.47, 0, 3.77, 1.3, 1.69, dark)
      for (let j = 0; j < 4; j++) box(x - 0.47 + j * 0.84, 1.47, 0, 0.1, 1.36, 1.8, metal)
      box(x - 1.8, 1.55, 0, 1.96, 2.1, 2.1, ink)
      box(x - 1.8, 2.54, 0, 2.31, 0.21, 2.38, steel)
      box(x - 1.8, 1.97, 1.07, 1.02, 0.64, 0.06, white, true)
      box(x + 1.85, 2.5, 0, 0.61, 1.11, 0.6, jet)
      box(x + 1.85, 3.05, 0, 0.93, 0.35, 0.97, dark)
      box(x + 2.79, 1.89, 0, 0.33, 0.55, 0.52, white, true)
      box(x + 2.81, 0.73, 0, 0.56, 0.9, 2.22, wall, false, 0.43)
    } else if (i === 1) {
      box(x, 1.34, 0, 5.35, 1.35, 2, wall)
      for (let j = 0; j < 16; j++)
        box(
          x + random() * 4.4 - 2.2,
          2,
          random() - 0.5,
          0.73,
          0.25 + random() * 0.42,
          0.69,
          jet,
          false,
          random(),
        )
    } else {
      box(x, 1.58, 0, 5.49, 2.08, 2.01, dark)
      box(x, 2.73, 0, 5.6, 0.28, 2.25, ink)
      for (let j = 0; j < 6; j++)
        box(x - 2.1 + j * 0.84, 1.96, 1.016, 0.59, 0.71, 0.071, pick([white, bright, oak]), true)
      box(x, 1.31, 1.03, 5.37, 0.07, 0.08, cream)
    }
  }
  const train = bake()
  // The observatory pivots on the north-east corner. Its brass tube looks up
  // and left towards the star field above the tracks.
  function axisTube(a, b, r, c) {
    rod(a, 0, b, 0, 0, 2 * r, 1.08 * r, c)
    rod(a, 0, b, 0, 0, 1.55 * r, 1.65 * r, c)
    rod(a, 0, b, 0, 0, 1.03 * r, 2 * r, c)
  }
  axisTube(-3.04, 0.1, 0.46, dark)
  axisTube(0.1, 1.98, 0.32, metal)
  axisTube(1.85, 2.67, 0.17, bright)
  for (const [a, r] of [
    [-3.13, 0.52],
    [-2.76, 0.52],
    [-1.41, 0.49],
    [-0.24, 0.52],
    [0.13, 0.48],
    [1.78, 0.38],
    [2.64, 0.22],
  ])
    axisTube(a - 0.08, a + 0.08, r, cut)
  axisTube(-3.24, -3.22, 0.395, ink)
  box(-3.269, 0.09, 0.15, 0.055, 0.19, 0.085, white, true)
  box(0.67, 0.5, 0, 1.23, 0.2, 0.24, ink)
  const telescope = bake()
  telescope.position.set(10.55, 5.03, -8.88)
  telescope.rotation.order = 'YXZ'
  // Tram on the west cable.
  box(0, 0.3, 0, 2.1, 1.19, 2.34, dark)
  box(0, -0.33, 0, 2.29, 0.16, 2.56, ink)
  box(0, 1.32, 0, 2, 1, 2.2, bright, true)
  box(0, 1.98, 0, 2.4, 0.27, 2.61, ink)
  for (let i = -1; i <= 1; i++)
    for (let a of [-1, 1]) {
      box(a * 1.02, 1.39, i * 1.09, 0.096, 1.09, 0.095, wall)
      box(i, 1.39, a * 1.104, 0.1, 1.1, 0.1, wall)
    }
  for (const s of [-1, 1]) {
    rod(0.94 * s, 2, 0, 3.12, 0, 0.14, 0.16, dark)
    box(0, 3.17, s * 0.26, 0.48, 0.31, 0.19, metal)
    box(s * 0.8, 0.33, 1.21, 0.2, 0.2, 0.12, white, true)
  }
  const tram = bake()
  // Upper deck. Heavy corner uprights with thick iron caps keep sightlines open.
  function post(x, z, h, w = 0.2) {
    box(x, h / 2, z, w, h, w, wall)
    box(x - 0.29 * w, h / 2, z + 0.5 * w, 0.092 * w, h, 0.07 * w, cut)
    for (const y of [0.09, h - 0.16]) {
      box(x, y, z, w + 0.072, 0.16, w + 0.072, ink)
      box(x, y + 0.1, z, w + 0.088, 0.033, w + 0.088, cut)
    }
  }
  for (let i = 0; i < 4; i++)
    local(0, 0, (i * PI) / 2, () => {
      const half = i % 2 ? 12.72 : 14.72,
        depth = i % 2 ? 14.72 : 12.72
      solid(0, -depth, half * 2, 0.27)
      for (let j = 0; j < 14; j++) {
        const x = ((j - 7) * half) / 7
        post(x, -depth, 1.11, 0.17)
        if (j === 3 || j === 11 || (i % 2 && j === 7)) lightFixture(x, 1.48, -depth)
      }
      for (const y of [0.12, 0.96]) box(0, y, -depth, half * 2, 0.13, 0.15, oak)
      box(0, 1.04, -depth, half * 2, 0.026, 0.161, cut)
      box(0, 0.028, -depth + 0.41, half * 2, 0.046, 0.112, metal)
    })
  for (const s of [-1, 1]) {
    // Strung lights, with real catenary sag between anchors.
    const points = [
      [s * 5.5, 10.7, 5.2],
      [s * 13.55, 6.5, 4.58],
      [s * 13.55, -4.75, 5.1],
      [s * 6.6, -11.94, 5.75],
    ]
    for (const [x, z, h] of points) {
      post(x, z, h + 0.25, 0.24)
      solid(x, z, 0.29, 0.29)
      shadow(x, z, 1, 0.97)
      lightFixture(x, h + 0.57, z)
    }
    for (let j = 0; j < points.length - 1; j++) {
      const [x, z, h] = points[j],
        [u, v, k] = points[j + 1]
      const span = Math.hypot(u - x, v - z),
        y = (t) => h + (k - h) * t - 1.29 * Math.sin(PI * t)
      local(x, z, Math.atan2(z - v, u - x), () => {
        for (let a = 0; a < 18; a++) {
          const t = a / 18
          rod(span * t, y(t), span * (t + 1 / 18), y(t + 1 / 18), 0, 0.046, 0.046, ink)
          if (a % 2 === 1) {
            box(span * t, y(t) - 0.09, 0, 0.084, 0.18, 0.084, dark)
            box(span * t, y(t) - 0.22, 0, 0.123, 0.19, 0.123, a % 4 === 1 ? white : bright, true)
          }
        }
      })
    }
  }
  // Riveted lift cage and destination panel.
  local(0, 12.63, PI, () => {
    for (const x of [-2, 2]) {
      post(x, 0, 4.67, 0.38)
      solid(x, 0, 0.5, 0.5)
      box(x, 2, 0.22, 0.097, 3.6, 0.096, steel)
      lightFixture(x, 2.88, 0.5)
      for (const z of [0.27, 0.48]) box(x, 4, z, 0.31, 0.56, 0.14, dark)
    }
    box(0, 2, -0.16, 3.91, 4.15, 0.36, dark)
    for (let i = 0; i < 20; i++) box(-1.78 + i * 0.186, 1.95, 0.067, 0.17, 3.9, 0.105, pick([wall, metal]))
    for (const s of [-1, 1]) {
      rod(0, 0.78, 1.8 * s, 2.83, 0.218, 0.074, 0.09, steel)
      rod(0, 2.83, 1.8 * s, 0.78, 0.208, 0.074, 0.082, steel)
      box(0.17 * s, 1.67, 0.29, 0.069, 0.55, 0.11, cream)
    }
    box(0, 2, 0.157, 0.085, 4, 0.16, ink)
    sign(0, 3.81, 0.34, 3.98, 1.06, 'LIFT', 'F L O O R   0 3')
    for (let i = 0; i < 3; i++) box(0, 0.023, 0.5 + 0.3 * i, 3.65, 0.028, 0.12, steel)
  })
  // Braced winding tower and tram cables
  const towerX = -10.8,
    towerZ = -9.6
  function cable(t) {
    return [towerX - 42 * t, 8.45 + 3 * t - 4.45 * Math.sin(PI * t), towerZ - 17 * t]
  }
  for (let i = 0; i < 40; i++) {
    const [x, y, z] = cable(i / 40),
      [u, v, w] = cable((i + 1) / 40)
    local(x, z, Math.atan2(z - w, u - x), () => {
      const len = Math.hypot(x - u, z - w)
      for (const k of [-0.17, 0.17]) rod(-0.01, y, len + 0.01, v, k, 0.073, 0.084, ink)
    })
  }
  local(towerX, towerZ, 0, () => {
    solid(0, 0, 3.95, 3.95)
    shadow(0, 0, 7.2, 7.2)
    for (let i = 0; i < 4; i++)
      local(0, 0, (i * PI) / 2, () => {
        post(-1.77, 1.77, 7.93, 0.28)
        for (let j = 0; j < 3; j++) {
          const y = j * 2.36 + 0.15
          box(0, y, 1.74, 3.55, 0.17, 0.21, ink)
          rod(-1.74, y, 1.73, y + 2.31, 1.72, 0.165, 0.16, wall)
          rod(-1.74, y + 2.31, 1.73, y, 1.83, 0.17, 0.16, oak)
          box(0, y + 1.14, 1.94, 0.33, 0.33, 0.088, metal, false, 0.79)
        }
      })
    box(0, 7.43, 0, 4.54, 0.34, 4.43, dark)
    box(0, 7.62, 0, 4.63, 0.08, 4.55, cut)
    for (let i = 0; i < 3; i++) {
      const z = i * 0.42
      for (let j = 0; j < 12; j++) {
        const a = (j * TAU) / 12
        box(0.86 * Math.cos(a), 8.24 + 0.86 * Math.sin(a), z, 0.128, 0.48, 0.197, metal, false, a)
        if (j % 2 === 0) rod(0, 8.24, 0.83 * Math.cos(a), 8.24 + 0.83 * Math.sin(a), z, 0.066, 0.086, oak)
      }
    }
    sign(0, 7.18, 2.21, 4.45, 1.2, 'MOONRISE', 'C A B L E   W O R K S', true)
    for (let s of [-1, 1]) lightFixture(s * 1.7, 2.61, 2.28)
    for (let k = 0; k < 17; k++) box(-1.25, 0.23 + k * 0.42, 1.99, 0.67, 0.067, 0.12, steel)
    for (let x of [-1.58, -0.92]) box(x, 3.61, 1.99, 0.078, 7.13, 0.085, steel)
  })
  // Drum observatory with opening slit, moon-phase bands and a telescope pier.
  local(10.55, -8.88, 0, () => {
    solid(0, 0, 4.07, 4.07)
    shadow(0, 0, 7.6, 7.6)
    for (const [r, y, h, c] of [
      [2.26, 0.18, 0.35, ink],
      [2.14, 0.43, 0.19, steel],
      [2, 1.67, 2.45, wall],
      [2.13, 2.88, 0.235, ink],
      [2.22, 3.05, 0.109, cut],
      [1.8, 3.31, 0.49, metal],
      [1.56, 3.64, 0.21, oak],
      [1.31, 3.85, 0.21, steel],
      [0.98, 4.08, 0.23, bright],
      [0.62, 4.47, 0.64, ink],
    ])
      octagon(0, y, 0, r, h, c)
    for (let i = 0; i < 8; i++)
      local(0, 0, (i * PI) / 4, () => {
        box(0.78, 1.7, 2.04, 0.149, 2.13, 0.17, steel)
        box(0, 1.7, 2.016, 1.14, 1.72, 0.061, dark)
        box(0, 2, 2.07, 0.91, 0.9, 0.041, bright, true)
        for (const j of [-1, 0, 1]) box(j * 0.27, 2, 2.115, 0.049, 0.91, 0.067, metal)
        box(0, 2, 2.11, 0.97, 0.062, 0.073, metal)
      })
    sign(0, 2.67, 2.46, 4.15, 0.76, 'OBSERVATORY')
    box(0, 1.19, 2.13, 1.4, 2.28, 0.12, jet)
    for (let i = 0; i < 7; i++) box(-0.57 + i * 0.19, 1.17, 2.21, 0.172, 2.13, 0.1, wall)
    box(0.45, 1.13, 2.29, 0.11, 0.12, 0.11, bright)
  })
  // Art deco lunar carpets inlaid with a sixteen-point compass rose.
  function compass(x, z, w, h, carpet = true) {
    const m = paint(
      512,
      512,
      (g, W, H) => {
        for (const [i, c] of [
          [0, jet],
          [3, cut],
          [8, metal],
          [12, ink],
          [34, bright],
          [37, wall],
          [43, ink],
          [48, '#2b2a2b'],
        ])
          rect(g, c, i, i, W - i * 2, H - i * 2)
        const disk = (x, y, r, color) => {
          g.fillStyle = color
          g.beginPath()
          g.arc(x, y, r, 0, TAU)
          g.fill()
        }
        for (let j = 0; j < 18; j++)
          for (let k = 0; k < 18; k++) rect(g, '#49433e', 53 + j * 23, 54 + k * 23, 3, 3)
        for (const a of [23, 489])
          for (let i = 0; i < 22; i++) {
            const b = 25 + 22 * i
            for (const [u, v] of [
              [a, b],
              [b, a],
            ]) {
              g.save()
              g.translate(u, v)
              g.rotate(0.785)
              rect(g, cut, -5, -5, 10, 10)
              rect(g, dark, -2, -2, 4, 4)
              g.restore()
            }
          }
        for (const [r, c] of [
          [185, oak],
          [182, ink],
          [168, cut],
          [162, metal],
          [159, ink],
          [130, bright],
          [127, wall],
          [121, ink],
        ])
          disk(256, 256, r, c)
        g.save()
        g.translate(256, 256)
        for (let j = 0; j < 64; j++) {
          g.rotate(TAU / 64)
          rect(g, bright, -1, 168, 2, j % 4 ? 5 : 13)
        }
        for (let j = 0; j < 16; j++) {
          g.rotate(TAU / 16)
          const size = j % 4 === 3 ? 155 : j % 2 === 1 ? 125 : 92
          for (const s of [-1, 1]) {
            g.fillStyle = s < 0 ? bright : oak
            g.beginPath()
            g.moveTo(0, 0)
            g.lineTo(s * 13, 52)
            g.lineTo(0, size)
            g.fill()
          }
        }
        for (let i = 0; i < 4; i++) {
          g.rotate(PI / 2)
          disk(157, 157, 29, ink)
          disk(157, 157, 19, bright)
          disk(164, 151, 17, ink)
        }
        g.restore()
        disk(256, 256, 61, metal)
        disk(256, 256, 57, cream)
        disk(266, 247, 46, ink)
        if (carpet) for (let j = 0; j < 256; j++) rect(g, '#0000001b', 0, j * 2, 512, 1)
      },
      true,
    )
    art(x, 0.009, z, w, h, m, true)
  }
  compass(0, -3, 8.66, 8.66)
  compass(-8, 3, 6.64, 6.64)
  compass(0, 6.11, 5.94, 7.84)
  function gameTable(x, z, dice) {
    if (dice) {
      solid(x, z, 3.44, 3.44)
      shadow(x, z, 6.7, 6.7)
      octagon(x, 0.099, z, 1.21, 0.18, ink)
      octagon(x, 0.23, z, 0.77, 0.16, oak)
      octagon(x, 0.49, z, 0.61, 0.42, dark)
      octagon(x, 0.72, z, 1.48, 0.18, metal)
      octagon(x, 0.812, z, 1.69, 0.084, cut)
      octagon(x, 0.906, z, 1.74, 0.115, ink)
      octagon(x, 0.979, z, 1.61, 0.043, '#282727')
      for (let a = 0; a < 8; a++)
        local(x, z, (a * PI) / 4, () => {
          box(0, 0.99, 1.683, 1.369, 0.14, 0.151, oak)
          box(0, 1.058, 1.67, 1.325, 0.018, 0.054, bright)
          box(0, 1.003, 1.475, 1.207, 0.017, 0.022, bright)
          box(0, 1.005, 0.84, 0.687, 0.017, 0.041, cut)
          if (!dice) {
            if (a % 2 === 0) {
              for (let j = 0; j < 3; j++)
                for (let i = 0; i < [4, 6, 3][j]; i++)
                  box(
                    j * 0.145 - 0.145,
                    1.018 + i * 0.034,
                    1.19,
                    0.131,
                    0.031,
                    0.131,
                    i % 3 ? pick([wall, metal, ink]) : cream,
                  )
            } else
              for (const s of [-1, 1])
                local(0.117 * s, 1.16, -0.2 * s, () => {
                  box(0, 1.021, 0, 0.207, 0.025, 0.313, cream)
                  box(0, 1.04, 0, 0.08, 0.014, 0.088, jet)
                  box(-0.073, 1.039, 0.098, 0.033, 0.015, 0.045, ink)
                })
          } else if (a % 2 === 0) {
            octagon(0, 1.25, 1.19, 0.206, 0.496, wall)
            octagon(0, 1.51, 1.19, 0.217, 0.066, cut)
            octagon(0, 1.55, 1.19, 0.171, 0.014, jet)
            octagon(0, 1.15, 1.19, 0.215, 0.048, ink)
          }
        })
      if (dice) {
        for (let i = 0; i < 5; i++)
          local(x + Math.cos((i * TAU) / 5) * 0.47, z + Math.sin((i * TAU) / 5) * 0.38, i * 0.7, () => {
            box(0, 1.151, 0, 0.285, 0.285, 0.285, cream)
            for (let k = 0; k <= i; k++)
              box(k % 2 ? 0.073 : -0.073, 1.3, (Math.floor(k / 2) - 0.75) * 0.078, 0.046, 0.012, 0.046, jet)
            for (let j of [-1, 0, 1]) box(j * 0.074, 1.151 + j * 0.074, 0.146, 0.046, 0.046, 0.016, jet)
          })
      } else {
        const ring = paint(
          192,
          192,
          (g, w, h) => {
            for (let i = 0; i < 16; i++) {
              g.strokeStyle = pick([white, cream, cut])
              g.lineWidth = 3
              g.beginPath()
              g.arc(96, 96, 67 + (i % 4) * 3, (i * PI) / 8, ((i + 1) * PI) / 8)
              g.stroke()
            }
            lettering(g, 'ECLIPSE', 96, 97, 24, white, 118)
          },
          true,
        )
        art(x, 1.014, z, 1.42, 1.42, ring, true, true)
      }
    } else shadow(x, z, 7, 7)
    const signZ = z - 1.65
    const width = dice ? 4.56 : 4.4
    for (const k of [-1, 1]) {
      const a = x + k * (dice ? 2.69 : 2.46)
      post(a, signZ, 4.09, 0.206)
      solid(a, signZ, 0.25, 0.25)
      box(a, 3.41, signZ + 0.25, 0.12, 0.12, 0.43, metal)
      box(a - 0.24 * k, 3.41, signZ, 0.56, 0.18, 0.16, oak)
      lightFixture(a, 3.41, signZ + 0.51)
      rod(a, 2.48, a - k * 0.77, 3.21, signZ, 0.134, 0.139, oak)
    }
    const title = dice ? 'DEAD MAN’S DICE' : 'ECLIPSE',
      subtitle = dice ? 'S O L O    •    D I C E' : '6 0   S E C O N D S'
    sign(x, 3.44, signZ + 0.076, width, 1.12, title, subtitle, true)
    local(x, signZ - 0.073, PI, () => sign(0, 3.44, 0, width, 1.12, title, subtitle))
  }
  gameTable(0, -3, false)
  gameTable(-8, 3, true)
  // Fire ring, saddled benches, tin cups and a battered instrument chest.
  function bench(x, z, angle) {
    local(x, z, angle, () => {
      solid(0, 0, 2.7, 0.72)
      shadow(0, 0, 4, 1.56)
      for (let i = 0; i < 3; i++) box(0, 0.54, i * 0.248 - 0.245, 2.7, 0.154, 0.236, i === 0 ? wall : oak)
      for (const a of [-1, 1]) {
        box(1.14 * a, 0.25, 0, 0.28, 0.46, 0.67, dark)
        for (const j of [-1, 1]) box(1.14 * a, 0.62, 0.23 * j, 0.066, 0.022, 0.052, steel)
      }
    })
  }
  bench(8, 5.4, 0)
  bench(10.45, 3, PI / 2)
  local(8, 3, 0, () => {
    solid(0, 0, 2, 2)
    shadow(0, 0, 4.7, 4.7)
    octagon(0, 0.066, 0, 0.9, 0.12, ink)
    for (let i = 0; i < 14; i++)
      local(0, 0, (i * TAU) / 14, () => {
        box(
          0,
          0.135,
          0.91,
          0.405,
          0.26 + random() * 0.17,
          0.339,
          pick([metal, steel, wall, cut]),
          false,
          random() * 0.21,
        )
        box(0, 0.21, 0.53, 0.09, 0.126, 0.36, bright, true)
      })
    for (let j = 0; j < 6; j++)
      local(0, 0, (j * PI) / 3, () => {
        box(0.31, 0.38, 0.075, 1.15, 0.23, 0.26, dark, false, -0.55)
        box(0.787, 0.08, 0.075, 0.068, 0.204, 0.214, cut, false, -0.55)
      })
  })
  function luggage(x, z) {
    shadow(x, z, 2.71, 2.32)
    solid(x, z, 1.44, 0.95)
    box(x, 0.46, z, 1.41, 0.88, 0.93, oak)
    box(x, 0.91, z, 1.43, 0.27, 0.98, wall)
    for (const j of [-1, 1]) box(x + j * 0.52, 0.549, z, 0.114, 1.11, 1.02, ink)
    box(x, 0.793, z + 0.51, 0.2, 0.21, 0.06, bright)
    box(x, 0.805, z + 0.55, 0.082, 0.112, 0.054, ink)
  }
  luggage(12.3, 8.7)
  luggage(-10.8, 10.43)
  for (let x of [-12, 11.08]) {
    const z = x > 0 ? 9.48 : 9.97
    octagon(x, 0.59, z, 0.49, 1.16, wall)
    for (const h of [0.11, 0.91, 1.13]) octagon(x, h, z, 0.51, 0.07, steel)
    solid(x, z, 1.1, 1.1)
    shadow(x, z, 2.42, 2.3)
    lightFixture(x, 1.52, z)
  }
  bake()
  // One draw per moving particle family, with looping lifetimes and wind drift.
  const stamp = new THREE.Object3D()
  function instances(n, c, opacity = 1) {
    const mat = new THREE.MeshBasicMaterial({
      color: c,
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity === 1,
    })
    const model = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat, n)
    model.frustumCulled = false
    model.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    scene.add(model)
    return model
  }
  const embers = instances(39, 0xff9528),
    flames = instances(19, 0xffbf55),
    soot = instances(16, 0x9e998f, 0.32)
  const chimney = instances(22, 0xc6c1bd, 0.5)
  // The hottest, palest tongues sit in the middle of the fire.
  for (let i = 0; i < flames.count; i++) {
    const a = 1 - i * 0.039
    flames.setColorAt(i, new THREE.Color(a, a * 0.92, a * 0.82))
  }
  const meteors = instances(12, 0xffffff)
  function item(o, i, x, y, z, w, h, d, rotation = 0) {
    stamp.position.set(x, y, z)
    stamp.scale.set(w, h, d)
    stamp.rotation.z = rotation
    stamp.updateMatrix()
    o.setMatrixAt(i, stamp.matrix)
  }
  const fireAura = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: soft,
      color: 0xff690f,
      opacity: 0.34,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  scene.add(fireAura)
  fireAura.position.set(8, 0.94, 3)
  fireAura.scale.set(4, 4, 1)
  const headlamp = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: soft,
      color: 0xffe9b7,
      opacity: 0.74,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  train.add(headlamp)
  headlamp.position.set(2.88, 1.91, 0.36)
  headlamp.scale.set(4, 4, 1)
  function update(t) {
    const streak = (t + 8) % 17
    for (let i = 0; i < 12; i++) {
      const progress = streak * 0.72 - i * 0.017
      const size = progress < 0 || progress > 1 ? 0 : 0.145 * Math.sin(progress * PI) * (1 - i / 12)
      item(meteors, i, 28 - 17 * progress, 27 - 10 * progress, -41, size * 2.7, size, size, 0.53)
    }
    train.position.set(((t * 6.1 + 52) % 131) - 46, -2.93, railZ)
    for (let i = 0; i < 22; i++) {
      const u = (t * 0.36 + i / 22) % 1,
        s = 0.48 + u * 1.42
      item(
        chimney,
        i,
        train.position.x + 1.85 - 19 * u,
        -0.03 + u * 5 + Math.sin(i * 3.32 + t) * u * 0.64,
        railZ + 0.72 * Math.cos(i),
        s,
        s,
        s,
        0.4 * Math.sin(i),
      )
    }
    for (let i = 0; i < 19; i++) {
      const a = i * 2.4,
        r = 0.56 * Math.sqrt(i / 19),
        h = (0.7 + 0.29 * Math.sin(t * 9 + i * 3.71) + 0.51 * Math.sin(t * 3.74 + i)) * (1.19 - r)
      const size = 0.17 + (1 - r) * 0.13
      item(
        flames,
        i,
        8 + r * Math.cos(a),
        0.44 + Math.abs(h) * 0.5,
        3 + r * Math.sin(a),
        size,
        0.15 + Math.abs(h),
        size,
        0.19 * Math.sin(i + t * 3),
      )
    }
    for (let i = 0; i < 39; i++) {
      const u = (t * 0.41 + i / 39) % 1,
        s = 0.045 * (1 - u)
      item(
        embers,
        i,
        8 + 0.66 * Math.sin(i * 19 + t * 0.65) * u + 0.72 * u * u,
        0.72 + u * (2.15 + Math.sin(i)),
        3 + 0.5 * Math.cos(i * 27),
        s,
        s * 2,
        s,
        0.31,
      )
    }
    for (let i = 0; i < 16; i++) {
      const u = (t * 0.28 + i / 16) % 1,
        s = 0.15 + 0.26 * Math.sin(u * PI)
      item(
        soot,
        i,
        8 + 0.31 * Math.sin(i * 42 + t * 0.71) + 1.66 * u * u,
        1.19 + u * 3.22,
        3 + 0.28 * Math.cos(i * 54),
        s,
        s,
        s,
        0.71 * u,
      )
    }
    for (const part of [embers, flames, soot, chimney]) part.instanceMatrix.needsUpdate = true
    firelight.intensity = 16 + 2.4 * Math.cos(t * 12.27) + 1.9 * Math.sin(t * 9.13)
    fireAura.material.opacity = 0.21 + 0.042 * Math.cos(t * 12.27)
    telescope.rotation.y = -0.61 + 0.42 * Math.sin(t * 0.14)
    telescope.rotation.z = -0.49 + 0.19 * Math.cos(t * 0.28)
    const [x, y, z] = cable(0.48 + 0.475 * Math.sin(0.173 * t - 0.81))
    tram.position.set(x, y - 3.23, z)
    tram.rotation.y = -Math.atan2(17, 42)
    for (let i = 0; i < twinkles.length; i++)
      twinkles[i].material.opacity = 0.72 + 0.25 * Math.sin(i * 18.7 + t * (i + 1))
    for (let i = 0; i < lanterns.length; i++)
      lanterns[i].material.opacity = 0.34 + 0.065 * Math.sin(t * 3.8 + i)
  }
  cube.dispose()
  update(0)
  return { blocks, update }
}
