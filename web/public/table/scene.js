// Bell's Saloon and High Noon, adapted from Frontier world.js and desks.js.
// Room geometry stays in its original coordinate frame. Offset by +3 along Z
// so everything on the felt shares the chart and camera's local origin.
import * as T from 'three'
import { surface, spill, finish, feltMaterial, canvasMap, mapsLoaded } from './materials.js'
import { makeActor } from './actors.js'

function buildWorld(scene) {
  for (let x of [-18, 0, 18])
    for (let z of [-7, 6]) spill(scene, x, 0.057, z, 8, 7, 0.16).material.color.set(0xff8a2e)
  const blocks = [],
    flicker = [],
    lanterns = [],
    PI = Math.PI
  let seed = 248173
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
  const color = new T.Color()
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
  const cube = new T.BoxGeometry().toNonIndexed(),
    v = cube.attributes.position.array,
    n = cube.attributes.normal.array
  function box(x, y, z, w, h, d, c, lit = false, roll = 0) {
    if (Math.abs(X + x * C + z * S) > 13 + w / 2 + d / 2) return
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
    const m = new T.Mesh(geo, mat),
      [a, b] = world(x, z)
    m.position.set(a, y, b)
    m.rotation.y = Math.atan2(S, C)
    if (Math.abs(a) <= 13) scene.add(m)
    return m
  }
  function paint(w, h, draw, pixel = false) {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const g = canvas.getContext('2d')
    g.imageSmoothingEnabled = false
    draw(g, w, h)
    const tex = new T.CanvasTexture(canvas)
    tex.colorSpace = T.SRGBColorSpace
    if (pixel) tex.magFilter = T.NearestFilter
    tex.anisotropy = 4
    return tex
  }
  function art(x, y, z, w, h, map, floor = false, alpha = false) {
    const material = new T.MeshBasicMaterial({ map, transparent: alpha, depthWrite: !alpha })
    const m = mesh(new T.PlaneGeometry(w, h), material, x, y, z)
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
  const shadows = new T.MeshBasicMaterial({
    map: soft,
    color: 0x000000,
    transparent: true,
    depthWrite: false,
    opacity: 0.94,
  })
  function shadow(x, z, w, d, y = 0.019) {
    mesh(new T.PlaneGeometry(w, d), shadows, x, y, z).rotateX(-PI / 2)
  }
  function glow(x, y, z, size) {
    const a = new T.Sprite(
      new T.SpriteMaterial({
        map: soft,
        color: 0xff9d42,
        transparent: true,
        opacity: 0.28,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    const [wx, wz] = world(x, z)
    // Place the bloom just in front of the lantern's glass, toward High Noon.
    const scale = .28 / Math.max(1, Math.hypot(wx, wz + 3))
    a.position.set(wx * (1 - scale), y, wz - (wz + 3) * scale)
    a.scale.set(size * 1.18, size * 1.18, 1)
    if (Math.abs(wx) <= 13) { scene.add(a); lanterns.push(a) }
  }
  function bulb(x, y, z, power, range) {
    const a = new T.PointLight(0xffbb71, power, range, 1.45)
    a.position.set(x, y, z)
    scene.add(a)
    flicker.push([a, power])
  }
  scene.add(new T.HemisphereLight(0xd2e5ff, 0xa16655, .91))
  const key = new T.DirectionalLight(0xffdbaf, 1.05)
  key.position.set(4, 8, 7)
  key.intensity = .69
  scene.add(key)
  // The key over High Noon is a shadow-casting lamp.
  bulb(0, 3.15, -9.25, 22, 11)
  // Broad pine planks with knots, worn grain and square iron nail heads.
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
    tex.wrapS = tex.wrapT = T.RepeatWrapping
    tex.repeat.set(horizontal ? 9 : 3, horizontal ? 4.5 : 1.4)
    return tex
  }
  const floor = mesh(
    new T.PlaneGeometry(55, 27),
    new T.MeshStandardMaterial({
      map: plank(true),
      bumpMap: surface('wood', 9, 5),
      bumpScale: 0.09,
      roughness: 0.64,
    }),
    0,
    0,
    0,
  )
  floor.rotation.x = -PI / 2
  box(0, 8.57, 0, 55, 0.2, 27, dark)
  const side = new T.MeshStandardMaterial({
    map: surface('wood', 3, 1.4),
    color: 0x9e6041,
    roughness: 0.85,
  })
  function wallRun(x, z, angle, width) {
    local(x, z, angle, () => {
      box(0, 4.2, -0.18, width, 8.5, 0.35, wall)
      solid(0, -0.125, width, 0.25)
      mesh(new T.PlaneGeometry(width, 8.43), side, 0, 4.22, 0.005)
      for (let i = 0; i < width - 0.2; i += 0.64) {
        const a = i + 0.32 - width / 2
        box(a, 1, 0.068, 0.619, 2, 0.11, pick([metal, dark, '#37332f', '#443b33']))
        box(a - 0.28, 1, 0.123, 0.026, 2, 0.02, oak)
      }
      for (const [y, h, d, c] of [
        [0.2, 0.4, 0.2, dark],
        [0.4, 0.06, 0.232, cut],
        [2, 0.13, 0.19, oak],
        [2.12, 0.08, 0.21, cut],
        [5.92, 0.24, 0.22, dark],
        [6.1, 0.09, 0.28, cut],
        [8, 0.4, 0.35, ink],
      ])
        box(0, y, d / 2, width, h, d, c)
      const count = Math.round(width / 4.75)
      for (let i = 0; i <= count; i++) pillar((i / count - 0.5) * width, 0.12, 8.45, 0.32)
      shadow(0, 0.1, width * 1.65, 2.5, 0.011)
    })
  }
  function pillar(x, z, h, w) {
    box(x, h / 2, z, w, h, w, dark)
    box(x - w * 0.35, h / 2, z + w * 0.48, 0.055, h, 0.035, oak)
    for (const y of [0.17, 0.65, h - 0.74, h - 0.37]) {
      box(x, y, z, w + 0.13, 0.17, w + 0.13, ink)
      box(x, y + 0.1, z, w + 0.14, 0.04, w + 0.14, cut)
    }
  }
  wallRun(0, -13, 0, 22)
  wallRun(0, 13, PI, 22)
  for (const s of [-1, 1]) {
    wallRun(27 * s, 0, (-s * PI) / 2, 22)
    wallRun(19 * s, -11, 0, 16)
    wallRun(19 * s, 11, PI, 16)
    for (const d of [-1, 1]) {
      wallRun(11 * s, d * 8.38, (-s * PI) / 2, 9.25)
      wallRun(11.42 * s, d * 7.38, (s * PI) / 2, 7.25)
    }
  }
  // Thick roof joists, iron tie plates and mortised king-post trusses.
  for (const center of [-19, 0, 19]) {
    const w = center ? 16 : 22
    for (const z of [-9, -4, 1, 6, 10]) {
      box(center, 7.56, z, w, 0.38, 0.35, ink)
      box(center, 7.35, z, w, 0.05, 0.34, oak)
      for (const s of [-1, 1]) {
        const end = center + s * (w / 2 - 0.2)
        rod(end, 5.92, end - s * 2.2, 7.5, z, 0.31, 0.32, dark)
        rod(center, 8.36, center + s * 3.8, 7.65, z, 0.17, 0.22, oak)
        box(end - s * 2.18, 7.55, z, 0.35, 0.52, 0.42, metal)
      }
      box(center, 7.91, z, 0.28, 1.1, 0.32, wall)
    }
    for (let j = 0; j < w; j += 1.65) box(center + j - w / 2, 8.34, 0, 0.16, 0.26, center ? 22 : 26, ink)
  }
  // Hand-painted mountainous night views behind glazed sash windows.
  const views = []
  for (let k = 0; k < 3; k++)
    views.push(
      paint(
        240,
        180,
        (g, w, h) => {
          for (let j = 0; j < h; j++) {
            let c = Math.round(19 + 1.02 * j)
            rect(
              g,
              'rgb(' + Math.floor(c * 0.65) + ',' + Math.floor(c * 0.9) + ',' + (c + 46) + ')',
              0,
              j,
              w,
              1,
            )
          }
          for (let j = 0; j < 120; j++) rect(g, '#f4e9d2', random() * w, random() * 93, 1, 1)
          if (k === 0) {
            for (let y = -15; y <= 15; y++) {
              const v = Math.round(Math.sqrt(225 - y * y))
              rect(g, white, 60 - v, 45 + y, 2 * v, 1)
            }
          } else {
            for (let y = 0; y < 22; y++)
              rect(g, '#ffffff15', random() * w, 30 + random() * 55, 10 + random() * 47, 2)
          }
          for (let i = 0; i < 3; i++) {
            for (let x = 0; x < w; x++) {
              const phase = x + k * 113 + i * 43,
                top = 87 + 24 * i + Math.floor(9 * Math.cos(phase * 0.06) + 14 * Math.cos(phase * 0.021))
              rect(
                g,
                ['#464169', '#272d55', '#111e35'][i],
                x,
                top + (Math.sin(phase * 0.1) > 0.3 ? -16 : 0),
                1,
                110,
              )
            }
          }
          for (let x = 0; x < w; x += 10) {
            let n = 5 + Math.floor(random() * 13)
            rect(g, '#151515', x, 153 - n, 9, n + 13)
            rect(g, '#dccbaa', x + 4, 155 - n, 2, 4)
          }
          if (k === 1) {
            // Railway water tower, strongly silhouetted against a ridge.
            for (const x of [130, 164]) rect(g, ink, x, 86, 4, 70)
            for (let i = 0; i < 32; i++) {
              rect(g, ink, 131 + i, 108 + i, 3, 3)
              rect(g, ink, 131 + i, 140 - i, 3, 3)
            }
            rect(g, ink, 123, 72, 51, 34)
            for (let i = 0; i < 15; i++) rect(g, ink, 119 + 2 * i, 72 - i, 58 - i * 4, 1)
            for (let x = 125; x < 173; x += 4) rect(g, '#2c2826', x, 76, 2, 28)
            for (const y of [79, 97]) rect(g, ink, 122, y, 53, 2)
          }
          if (k === 2) {
            for (const x of [63, 187]) {
              rect(g, ink, x, 72, 4, 88)
              for (const y of [76, 84]) rect(g, ink, x - 10, y, 24, 3)
            }
            for (let i = 0; i < 124; i++) {
              const sag = Math.floor(11 * Math.sin((i * PI) / 124))
              for (const h of [75, 83]) rect(g, ink, 64 + i, h + sag, 1, 1)
            }
          }
          for (const x of [13, 44, 177, 207]) {
            const y = Math.floor(115 + random() * 33)
            rect(g, ink, x, y, 5, 66)
            rect(g, ink, x - 5, y + 11, 15, 4)
            rect(g, ink, x - 7, y + 5, 4, 9)
            rect(g, ink, x + 8, y, 4, 14)
          }
          rect(g, ink, 0, 161, w, 20)
        },
        true,
      ),
    )
  function windowPane(x, wide = 4, view = 1 + Math.floor(random() * 2)) {
    const y = 3.77,
      h = 3.11
    box(x, y, 0.29, wide + 0.39, h + 0.38, 0.24, ink)
    art(x, y, 0.435, wide, h, views[view])
    for (const s of [-1, 0, 1]) {
      box(x + s * wide * 0.5, y, 0.48, s ? 0.14 : 0.085, h + 0.14, 0.105, dark)
      box(x, y + s * h * 0.5, 0.49, wide + 0.3, s ? 0.16 : 0.08, 0.105, dark)
    }
    box(x, y - h * 0.5 - 0.15, 0.43, wide + 0.56, 0.16, 0.65, oak)
    for (const s of [-1, 1])
      for (let j = 0; j < 4; j++)
        box(
          x + s * (wide * 0.5 + 0.16 - 0.13 * j),
          y + 0.08 * j,
          0.56,
          0.18,
          h + 0.24 - j * 0.2,
          0.18,
          j % 2 ? metal : '#211c1a',
        )
  }
  // Painted rugs. Diamond-dyed trims and a sheriff star woven into the centre.
  function rug(x, z, w, h, variant = 0) {
    const m = paint(
      256,
      256,
      (g, W, H) => {
        const c = variant ? ['#73312b', '#331820', '#cd914e'] : ['#1c4b51', '#15141c', '#db9d61']
        for (let a of [0, 2, 6, 8, 11, 23, 26, 28])
          rect(g, c[{ 0: 1, 2: 2, 6: 0, 8: 2, 11: 1, 23: 2, 26: 1, 28: 0 }[a]], a, a, W - a * 2, H - a * 2)
        function diamond(x, y, r, color) {
          for (let i = -r; i <= r; i++)
            rect(g, color, x - r + Math.abs(i), y + i, (r - Math.abs(i)) * 2 + 1, 1)
        }
        for (let j = 17; j < 248; j += 16) {
          for (let k of [17, 238])
            for (let [a, b] of [
              [k, j],
              [j, k],
            ]) {
              diamond(a, b, 5, c[2])
              diamond(a, b, 2, c[0])
            }
        }
        for (let i = 37; i < 229; i += 15) for (let j = 37; j < 229; j += 15) diamond(i, j, 2, '#a76e42')
        for (let r of [94, 90, 87, 75, 72, 67, 58]) diamond(128, 128, r, c[r % 2 ? 1 : 0])
        for (let a of [55, 201])
          for (let b of [55, 201]) {
            diamond(a, b, 16, c[1])
            diamond(a, b, 12, c[2])
            diamond(a, b, 9, c[0])
            diamond(a, b, 3, c[1])
          }
        for (const [radius, tone] of [
          [56, c[2]],
          [53, c[1]],
          [48, c[0]],
        ]) {
          g.beginPath()
          g.arc(128, 128, radius, 0, 2 * PI)
          g.fillStyle = tone
          g.fill()
        }
        for (const [r, tone] of [
          [45, c[2]],
          [36, c[0]],
          [20, c[2]],
        ]) {
          g.beginPath()
          for (let k = 0; k < 10; k++) {
            const d = k % 2 ? 0.44 * r : r
            g.lineTo(
              Math.round(128 + d * Math.sin((k * PI) / 5)),
              Math.round(128 - d * Math.cos((k * PI) / 5)),
            )
          }
          g.fillStyle = tone
          g.closePath()
          g.fill()
        }
        for (let j = 0; j < 128; j++) rect(g, '#0000001c', 0, j * 2, 256, 1)
      },
      true,
    )
    art(x, 0.009, z, w, h, m, true)
  }
  rug(0, -3, 8.8, 8.7)
  rug(-18, -4, 8, 8, 1)
  rug(18, -4, 8, 8)
  rug(18, 5, 7, 7, 1)
  rug(0, 6.5, 4.6, 10.8, 1)
  // Woodcut lettering, ticket borders and glass marquee lights.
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
  function chandelier(x, z, radius, y) {
    box(x, y + (8.45 - y) / 2, z, 0.12, 8.45 - y, 0.12, metal)
    for (let i = 0; i < 8; i++)
      local(x, z, (i * PI) / 4, () => {
        box(0, y, radius, radius * 0.84, 0.18, 0.16, dark)
        box(0, y + 0.082, radius, radius * 0.83, 0.04, 0.175, bright)
        if (i % 2 === 0) {
          box(0, y, radius / 2, 0.11, 0.12, radius, metal)
          local(0, 0, -PI / 2, () => rod(0, y + 1.2, radius, y + 0.02, 0, 0.06, 0.065, steel))
        }
        lightFixture(0, y + 0.42, radius)
      })
  }
  chandelier(0, 6.5, 1.92, 5.38)
  chandelier(-18, -4, 1.84, 5.66)
  chandelier(18, 0, 2.1, 5.4)
  // Western tavern entrance and arched parlor passages.
  for (const s of [-1, 1]) {
    local(11.2 * s, 0, (-s * PI) / 2, () => {
      box(0, 6.91, 0, 8, 3.1, 0.55, dark)
      for (const a of [-1, 1]) {
        pillar(a * 3.8, 0, 6.1, 0.58)
        solid(a * 3.8, 0, 0.63, 0.67)
        for (let i = 0; i < 5; i++) {
          box(a * (3.54 - i * 0.28), 4.85 + i * 0.23, 0, 0.34, 1.8, 0.59, wall)
          box(a * (3.54 - i * 0.28), 3.91 + i * 0.23, 0, 0.36, 0.15, 0.67, cut)
        }
        box(a * 3.78, 3.33, 0.39, 0.14, 0.14, 0.64, metal)
        lightFixture(a * 3.78, 3.34, 0.74)
      }
      box(0, 5.39, 0, 5.1, 0.16, 0.68, oak)
      sign(0, 6.19, 0.44, 5.75, 1.1, s < 0 ? 'THE PIT' : 'CLAN HALL')
      local(0, -0.44, PI, () => sign(0, 6.19, 0.025, 5.75, 1.1, 'MAIN SALOON'))
    })
  }
  local(0, 13, PI, () => {
    windowPane(-6, 5.25)
    windowPane(6, 5.25)
    box(0, 1.99, 0.15, 4.1, 4, 0.36, jet)
    for (const s of [-1, 1]) {
      pillar(s * 2.12, 0.4, 4.2, 0.46)
      for (let i = 0; i < 12; i++) {
        const h = 2.76 + 0.25 * Math.cos(i * 0.35)
        box(s * (i * 0.161 + 0.107), 0.25 + h / 2, 0.38, 0.152, h, 0.19, pick([oak, wall]))
      }
      for (const y of [0.63, 2.54]) box(s, y, 0.51, 1.86, 0.14, 0.15, cut)
      for (let j = 0; j < 8; j++) box(s, 1.08 + j * 0.16, 0.521, 1.52, 0.115, 0.11, dark)
    }
    sign(0, 4.35, 0.49, 4.32, 0.92, 'FRONTIER')
  })
  // Back bar. Glass, pewter tankards, turned balusters and a trophy rack.
  function bottle(x, y, z, h) {
    const u = h * 0.3
    box(x, y + h * 0.34, z, u, h * 0.68, u, pick(['#154d46', '#482631', '#7a4322', metal]))
    box(x, y + h * 0.83, z, u * 0.43, h * 0.35, u * 0.43, metal)
    box(x, y + h, z, u * 0.55, 0.034, u * 0.55, cut)
    box(x, y + h * 0.32, z + u * 0.51, u * 0.84, h * 0.23, 0.014, pick([oak, bright, steel]))
    box(x - 0.36 * u, y + h * 0.53, z + 0.51 * u, u * 0.08, h * 0.18, 0.015, cream)
  }
  function mug(x, y, z) {
    box(x, y + 0.147, z, 0.211, 0.29, 0.211, cut)
    box(x, y + 0.31, z, 0.23, 0.06, 0.23, cream)
    box(x + 0.144, y + 0.155, z, 0.13, 0.16, 0.066, metal)
    box(x + 0.14, y + 0.155, z, 0.058, 0.076, 0.075, dark)
  }
  function counter(x, z, w) {
    box(x, 0.6, z, w, 1.19, 1.18, wall)
    solid(x, z, w + 0.17, 1.3)
    shadow(x, z, w * 1.55, 3.75)
    const n = Math.floor(w / 1.36)
    for (let i = 0; i < n; i++) {
      const a = x + ((i + 0.5 - n / 2) * w) / n
      box(a, 0.62, z + 0.61, w / n - 0.11, 0.95, 0.078, dark)
      box(a, 0.62, z + 0.66, w / n - 0.23, 0.81, 0.055, oak)
      box(a, 0.62, z + 0.69, w / n - 0.3, 0.75, 0.016, wall)
      box(a, 0.62, z + 0.71, 0.33, 0.33, 0.043, dark, false, PI / 4)
      box(a, 0.62, z + 0.74, 0.21, 0.21, 0.05, cut, false, PI / 4)
      box(a, 0.22, z + 0.76, 0.08, 0.075, 0.37, dark)
    }
    box(x, 0.22, z + 0.915, w, 0.07, 0.065, bright)
    box(x, 1.184, z, w + 0.32, 0.17, 1.51, oak)
    box(x, 1.276, z, w + 0.35, 0.055, 1.54, cut)
    box(x, 1.105, z + 0.71, w + 0.28, 0.064, 0.08, ink)
  }
  counter(0, -10.38, 13.8)
  for (const a of [-1, 1]) {
    local(a * 8.78, -13, 0, () => windowPane(0, 3.05, a < 0 ? 0 : 1))
    for (const i of [1, 2]) {
      const x = a * (i * 2.68)
      box(x, 2.01, -12.52, 2.68, 4, 0.42, ink)
      for (const y of [1.04, 1.9, 2.76, 3.62]) {
        box(x, y, -12.12, 2.68, 0.112, 0.69, oak)
        box(x, y - 0.013, -11.76, 2.66, 0.04, 0.04, cut)
        if (y < 3)
          for (let j = 0; j < 9; j++)
            if (random() < 0.9) bottle(x - 1.04 + j * 0.26, y + 0.06, -12.015, 0.39 + 0.34 * random())
      }
      for (const k of [-1, 1]) pillar(x + k * 1.33, -12.1, 4.1, 0.16)
    }
    for (const k of [1.83, 4.6, 6.14]) {
      bottle(a * k, 1.31, -10.48, 0.59)
      mug(a * (k + 0.37), 1.305, -10.17)
    }
    for (const k of [2.05, 5.13]) {
      const x = a * k,
        z = -8.93
      solid(x, z, 0.73, 0.73)
      shadow(x, z, 1.72, 1.64)
      box(x, 0.42, z, 0.18, 0.84, 0.18, ink)
      box(x, 0.06, z, 0.64, 0.12, 0.64, dark)
      box(x, 0.38, z, 0.42, 0.055, 0.42, steel)
      box(x, 0.816, z, 0.76, 0.13, 0.72, oak)
      box(x, 0.916, z, 0.7, 0.095, 0.67, dark)
    }
    lightFixture(a * 5.69, 3.47, -10.45, 4.62)
  }
  sign(0, 6.47, -11.91, 11.7, 1.95, 'PERPDUEL', 'P  v  P    F O R    P E R P S', true)
  function antlers(x, y, z, size) {
    const s = size
    box(x, y, z, 0.78 * s, 1 * s, 0.12, ink, false, PI / 4)
    box(x, y, z + 0.12, 0.65 * s, 0.57 * s, 0.41, cream)
    box(x, y - 0.34 * s, z + 0.18, 0.36 * s, 0.47 * s, 0.32, bright)
    for (const a of [-1, 1]) {
      box(x + 0.2 * s * a, y, z + 0.337, 0.14 * s, 0.14 * s, 0.075, jet, false, 0.32)
      box(x + 0.083 * s * a, y - 0.473 * s, z + 0.355, 0.042 * s, 0.13 * s, 0.055, dark)
      const poses = [
        [0.27, 0.16],
        [0.67, 0.23],
        [1, 0.46],
        [1.31, 0.87],
        [1.56, 0.99],
      ]
      for (let j = 0; j < 4; j++) {
        const [m, n] = poses[j],
          [u, v] = poses[j + 1]
        rod(
          x + a * s * m,
          y + s * n,
          x + a * s * u,
          y + s * v,
          z + 0.16,
          (0.146 - 0.02 * j) * s,
          0.13,
          bright,
        )
        if (j < 3)
          rod(
            x + a * s * u,
            y + s * v,
            x + a * s * (u - 0.11),
            y + s * (v + 0.31),
            z + 0.16,
            0.07 * s,
            0.112,
            cream,
          )
      }
    }
  }
  antlers(0, 2.78, -12.05, 1.05)
  function windowPaneAt(x, z, a, w) {
    local(x, z, a, () => windowPane(0, w))
  }
  for (const s of [-1, 1]) {
    for (const z of [-6.58, 6.58]) {
      windowPaneAt(s * 27, z, (-s * PI) / 2, 5.83)
      local(s * 11, z, (-s * PI) / 2, () => windowPane(0, 3.6))
    }
    windowPaneAt(s * 20, -11, 0, 6.3)
    windowPaneAt(s * 20, 11, PI, 6.35)
  }
  // Tournament tables, eight-sided inlaid felt with chip stacks, cards and brass rails.
  function octagon(x, y, z, r, h, c) {
    for (let i = 0; i < 2; i++)
      local(x, z, (i * PI) / 4, () => box(0, y + i * 0.0002, 0, r * 2, h, r * 0.83, c))
    for (let i = 0; i < 2; i++)
      local(x, z, (i * PI) / 4, () => box(0, y + i * 0.0002, 0, r * 0.83, h, r * 2, c))
  }
  function table(x, z, name, mode, num) {
    if (num >= 5) {
      const y = 1.005
      solid(x, z, 3.44, 3.44)
      shadow(x, z, 6.8, 6.8)
      octagon(x, 0.09, z, 1.09, 0.18, dark)
      octagon(x, 0.43, z, 0.61, 0.8, wall)
      octagon(x, 0.75, z, 1.53, 0.12, ink)
      octagon(x, 0.84, z, 1.68, 0.1, cut)
      octagon(x, 0.92, z, 1.75, 0.14, dark)
      octagon(x, 0.985, z, 1.56, 0.028, '#22544a')
      for (let i = 0; i < 8; i++)
        local(x, z, (PI * i) / 4, () => {
          box(0, 0.99, 1.67, 1.359, 0.09, 0.17, oak)
          box(0, 1.011, 1.54, 1.258, 0.032, 0.021, bright)
          box(0, 1.012, 1.22, 1.01, 0.015, 0.024, cream)
          box(0, 1.02, 1.39, 0.081, 0.012, 0.08, cream, false)
          if (num === 5) return
          if (i % 2 === 0)
            for (let j = 0; j < 3; j++) {
              for (let k = 0; k < [4, 3, 6][j]; k++)
                box(
                  j * 0.15 - 0.16,
                  1.026 + k * 0.033,
                  0.983,
                  0.125,
                  0.03,
                  0.125,
                  k % 3 === 0 ? cream : j === 2 ? steel : ink,
                )
            }
          if (i % 2 === 1) {
            for (let j = 0; j < 2; j++)
              local((j - 0.5) * 0.18, 0.86, (j - 0.5) * 0.25, () => {
                box(0, y + 0.009, 0, 0.186, 0.015, 0.265, cream)
                box(0, y + 0.024, 0, 0.076, 0.013, 0.074, jet)
                box(0.055, y + 0.024, 0.095, 0.045, 0.01, 0.04, dark)
              })
          }
        })
      const stamp = paint(256, 128, (g, w, h) => {
        rect(g, '#322f2a', 0, 0, w, h)
        rect(g, cut, 0, 0, w, 4)
        rect(g, cut, 0, h - 4, w, 4)
        lettering(g, 'Nº  0' + num, 128, 38, 31, bright, 220)
        lettering(g, name, 128, 85, 39, cream, 228)
      })
      if (num === 5) {
        art(x, 1.014, z, 0.82, 0.41, stamp, true)
        // Opposed six-cup racks, two spare balls and a frosted pitcher.
        for (const dir of [-1, 1]) {
          for (let row = 0; row < 3; row++)
            for (let i = 0; i <= row; i++) {
              const a = x + (i - row * 0.5) * 0.315,
                b = z + (0.49 + row * 0.31) * dir
              octagon(a, 1.12, b, 0.093, 0.24, dir > 0 ? steel : cut)
              octagon(a, 1.2, b, 0.119, 0.18, dir > 0 ? bright : wall)
              octagon(a, 1.28, b, 0.134, 0.042, cream)
              octagon(a, 1.301, b, 0.107, 0.009, ink)
            }
          octagon(x - 0.93, 1.078, z + dir * 0.12, 0.068, 0.118, white)
        }
        octagon(x + 1.05, 1.27, z, 0.224, 0.53, steel)
        octagon(x + 1.05, 1.34, z, 0.23, 0.18, cut)
        octagon(x + 1.05, 1.54, z, 0.259, 0.047, cream)
        octagon(x + 1.05, 1.566, z, 0.21, 0.018, wall)
        box(x + 1.36, 1.34, z, 0.065, 0.34, 0.078, bright)
        for (const a of [-1, 1]) box(x + 1.3, 1.34 + a * 0.153, z, 0.18, 0.064, 0.078, bright)
        box(x + 1.05, 1.37, z + 0.23, 0.08, 0.246, 0.023, cream)
      } else if (num === 6) {
        const card = (value, suit) =>
          paint(128, 180, (g, w, h) => {
            rect(g, cream, 0, 0, w, h)
            rect(g, ink, 4, 4, w - 8, h - 8)
            rect(g, white, 7, 7, w - 14, h - 14)
            for (const s of [0, 1]) {
              g.save()
              if (s) {
                g.translate(w, h)
                g.rotate(PI)
              }
              lettering(g, value, 25, 29, 33, ink, 28)
              lettering(g, suit, 24, 57, 24, ink, 26)
              g.restore()
            }
            lettering(g, suit, 64, 92, 63, jet, 72)
          })
        for (const s of [-1, 1]) {
          const a = x + s * 0.234
          box(a, 1.377, z, 0.447, 0.624, 0.063, dark)
          const face = card(s > 0 ? 'K' : '4', s > 0 ? '♠' : '♦')
          art(a, 1.38, z + 0.034, 0.431, 0.605, face)
          local(a, z, PI, () => art(0, 1.38, 0.034, 0.431, 0.605, face))
        }
        box(x, 1.064, z, 1.13, 0.107, 0.26, cut)
        for (let i = 0; i < 9; i++)
          box(x - 0.67, 1.02 + i * 0.025, z + 0.36, 0.28, 0.023, 0.42, i % 2 ? bright : cream)
        art(x - 0.67, 1.237, z + 0.36, 0.28, 0.42, card('A', '♣'), true)
      } else art(x, 1.014, z, 1.2, 0.6, stamp, true)
    } else shadow(x, z, 7.3, 7.3)
    const w = 3.92,
      hook = num === 1 ? 3.16 : 3.54
    for (const s of [-1, 1]) {
      box(x + s * 1.52, 5.92, z, 0.039, 4.94, 0.039, metal)
      box(x + s * 1.53, hook + 0.49, z, 0.18, 0.22, 0.19, cut)
    }
    sign(x, hook, z, w, 1.05, name, mode)
    local(x, z, PI, () => sign(0, hook, 0.024, w - 0.01, 1.018, name, mode))
    for (const s of [-1, 1]) lightFixture(x + s * 2.42, hook, z, 8.1 - hook)
  }
  table(0, -3, 'HIGH NOON', '1   V   1', 1)
  table(-18, -4, 'THE PIT', 'F R E E   F O R   A L L', 2)
  table(18, -4, 'CLAN WAR', 'T E A M   V   T E A M', 3)
  table(18, 5, 'QUICKDRAW', '1   V   1', 4)
  rug(-18, 4, 7.4, 7.25, 1)
  rug(6, 4.37, 6.55, 5.94, 1)
  table(-18, 4, 'CUP PONG', 'S I X   C U P S', 5)
  table(6, 4, 'HIGHER / LOWER', 'C A R D S', 6)
  // Handbills have different hat, scarf, hatband and paper tones in each district.
  function poster(x, y, z, title, num) {
    const t = paint(
      184,
      256,
      (g, w, h) => {
        rect(g, num % 2 ? '#b7aa94' : '#d5cab7', 0, 0, w, h)
        for (let i = 0; i < 900; i++) rect(g, '#331e1319', random() * w, random() * h, 1 + random() * 3, 2)
        g.strokeStyle = dark
        g.lineWidth = 2
        g.strokeRect(6, 6, w - 12, h - 12)
        lettering(g, 'WANTED', 92, 34, 35, ink, 156)
        rect(g, wall, 15, 54, 154, 135)
        for (let i = 0; i < 20; i++) rect(g, '#ffffff08', 15, 54 + i * 7, 154, 3)
        rect(g, jet, 65, 95, 58, 59)
        rect(g, jet, 115, 129, 14, 12)
        for (let j = 0; j < 8; j++) rect(g, ink, 60 - 5 * j, 141 + j * 6, 65 + 10 * j, 6)
        for (let j = 0; j < 5; j++) rect(g, num % 2 ? cream : steel, 67 - 6 * j, 143 + 6 * j, 51, 8)
        rect(g, white, 105, 113, 9, 8)
        rect(g, num % 2 ? cream : ink, 54, 72, 74, 35)
        rect(g, num % 2 ? dark : cut, 54, 90, 74, 9)
        rect(g, num % 2 ? cream : ink, 29, 100, 126, 11)
        rect(g, jet, 28, 111, 127, 3)
        lettering(g, title, 92, 209, 21, jet, 154)
        lettering(g, 'THE FRONTIER', 92, 232, 14, dark, 143, false)
      },
      true,
    )
    box(x, y, z, 1.58, 2.1, 0.08, ink)
    art(x, y, z + 0.043, 1.46, 2.01, t)
    box(x, y + 0.93, z + 0.062, 0.065, 0.065, 0.035, metal)
  }
  function cask(x, z, s = 1) {
    solid(x, z, 1.12 * s, 1.12 * s)
    shadow(x, z, 2.65 * s, 2.5 * s)
    octagon(x, 0.71 * s, z, 0.536 * s, 1.41 * s, oak)
    for (const y of [0.13, 0.34, 1.13, 1.36]) octagon(x, y * s, z, 0.562 * s, 0.076 * s, metal)
    octagon(x, 1.42 * s, z, 0.467 * s, 0.024 * s, wall)
    box(x + 0.18 * s, 1.46 * s, z, 0.09, 0.06, 0.09, ink)
  }
  function crate(x, z, s) {
    solid(x, z, s, s)
    shadow(x, z, s * 2.1, s * 2.1)
    box(x, s * 0.5, z, s, s, s, wall)
    for (let i = 0; i < 4; i++)
      local(x, z, (i * PI) / 2, () => {
        for (const a of [-1, 1]) {
          box(a * s * 0.424, s * 0.5, s * 0.51, 0.112, s, 0.064, oak)
          box(0, (0.5 + a * 0.414) * s, s * 0.51, s, 0.112, 0.06, oak)
        }
        rod(-s * 0.4, s * 0.08, s * 0.4, s * 0.89, s * 0.515, 0.119, 0.05, cut)
      })
  }
  function booth(x, z, width) {
    shadow(x, z, width * 1.4, 2.1)
    solid(x, z, width, 1.17)
    box(x, 0.31, z, width, 0.59, 1.02, dark)
    box(x, 0.622, z, width, 0.19, 1.1, wall)
    box(x, 1, z - 0.475, width, 1.18, 0.22, ink)
    for (let i = 0; i < 6; i++)
      box(x + (width * (i - 2.5)) / 6, 1.11, z - 0.365, width / 6 - 0.054, 0.84, 0.19, wall)
    for (const s of [-1, 1]) box(x + s * (width / 2 - 0.1), 0.787, z, 0.25, 0.24, 1.1, cut)
  }
  for (const s of [-1, 1]) {
    local(11 * s, 0, (-s * PI) / 2, () => {
      poster(-9.73, 3.38, 0.46, s < 0 ? 'THE BANDIT' : 'THE KID', 1)
      poster(9.73, 3.38, 0.46, s < 0 ? 'THE SHARK' : 'THE ACE', 2)
      for (const z of [-6.6, 6.6]) booth(z, 0.88, 4.19)
    })
    local(27 * s, 0, (-s * PI) / 2, () => {
      for (const z of [-6.5, 6.5]) booth(z, 1.06, 4.59)
      poster(-2, 3.61, 0.43, s < 0 ? 'RED JACK' : 'THE VIPER', 4)
      poster(2, 3.61, 0.43, s < 0 ? 'THE JUDGE' : 'SILVER FOX', 5)
    })
    for (const z of [-10.8, 10.8]) {
      cask(s * 9.23, z, 0.94)
      crate(s * 8.02, z + 0.46, 1.02)
    }
    local(11.4 * s, 0, (s * PI) / 2, () => {
      windowPane(-7.35, 4.36)
      windowPane(7.35, 4.36)
    })
  }
  // Honky-tonk stage and live tournament trophy dais in the west parlor.
  local(-18, 9.39, PI, () => {
    solid(0, 0.056, 6.62, 2.75)
    shadow(0, 0.1, 9, 5)
    box(0, 0.14, 0.1, 6.5, 0.28, 2.6, wall)
    box(0, 0.28, 0.1, 6.64, 0.094, 2.69, cut)
    box(0, 1.42, -0.34, 3.72, 2.2, 1.02, ink)
    box(0, 1.51, 0.38, 3.86, 0.16, 0.82, oak)
    box(0, 2.1, 0.2, 3.35, 0.58, 0.07, wall)
    for (let i = 0; i < 31; i++) {
      box((i - 15) * 0.112, 1.63, 0.55, 0.104, 0.09, 0.37, cream)
      if (i % 7 !== 2 && i % 7 !== 6) box((i - 14.5) * 0.112, 1.704, 0.45, 0.056, 0.079, 0.23, jet)
    }
    for (const s of [-1, 1]) {
      box(s * 1.72, 0.927, 0.45, 0.198, 1.16, 0.32, dark)
      for (let i = 0; i < 6; i++)
        box(s * (2.27 + i * 0.18), 2.58, -0.56, 0.215, 4.86, 0.26, i % 2 ? wall : dark)
      lightFixture(s * 2.55, 2.71, 0.59, 5.48)
    }
    sign(0, 3.7, 0.1, 3.88, 0.89, 'HONKY TONK')
    for (let i = 0; i < 3; i++) box((i - 1) * 0.17, 0.42, 0.412, 0.09, 0.048, 0.31, bright)
  })
  local(-27, 0, PI / 2, () => {
    counter(0, 1.1, 4.77)
    for (let j = 0; j < 3; j++) {
      const x = j * 1.19 - 1.19,
        h = j === 1 ? 0.4 : 0
      box(x, 1.36 + h / 2, 1.1, 0.69, 0.12 + h, 0.61, ink)
      box(x, 1.64 + h, 1.1, 0.13, 0.5, 0.14, bright)
      for (let i = 0; i < 4; i++)
        box(x, 1.82 + h + i * 0.11, 1.1, 0.35 + i * 0.11, 0.12, 0.35 + i * 0.11, cream)
      for (const s of [-1, 1]) box(x + s * 0.38, 2.04 + h, 1.1, 0.08, 0.23, 0.09, cut)
    }
    sign(0, 4.91, 0.52, 6.1, 1.1, 'HALL OF FAME')
    antlers(0, 3.57, 0.45, 0.82)
  })
  // Clan hall: two standards and a large riveted bank vault.
  local(27, 0, -PI / 2, () => {
    for (const s of [-1, 1]) {
      const x = s * 3.29
      box(x, 4.19, 0.83, 0.93, 3.31, 0.07, ink)
      box(x, 5.88, 0.85, 1.34, 0.08, 0.13, cut)
      for (let i = 0; i < 6; i++) box(x, 2.51 - i * 0.08, 0.86, 0.93 - i * 0.15, 0.09, 0.072, dark)
      box(x, 4.28, 0.91, 0.53, 0.53, 0.08, cream, false, PI / 4)
      box(x, 4.28, 0.96, 0.23, 0.23, 0.08, wall, false, PI / 4)
    }
    counter(0, 1.22, 4.36)
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 4 - Math.abs(i - 2); j++)
        box((i - 2) * 0.49, 1.37 + 0.129 * j, 1.25, 0.46, 0.12, 0.27, bright)
    sign(0, 5.15, 0.49, 5.24, 0.97, 'PRIZE VAULT')
    box(0, 3.2, 0.36, 2.53, 2.58, 0.31, metal)
    box(0, 3.2, 0.54, 2.23, 2.23, 0.16, steel)
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4
      box(0.94 * Math.cos(a), 3.2 + 0.94 * Math.sin(a), 0.66, 0.22, 0.814, 0.13, dark, false, a)
      rod(0, 3.2, 0.78 * Math.cos(a), 3.2 + 0.78 * Math.sin(a), 0.76, 0.045, 0.12, ink)
      box(0.77 * Math.cos(a), 3.2 + 0.77 * Math.sin(a), 0.812, 0.08, 0.09, 0.19, bright)
    }
    box(0, 3.2, 0.88, 0.32, 0.32, 0.21, ink, false, PI / 4)
  })
  for (const s of [-1, 1]) {
    cask(s * 24.7, -9.5)
    crate(s * 23.31, -9.56, 1.1)
    local(s * 15, -11, 0, () => poster(0, 3.69, 0.46, s < 0 ? 'THE DEALER' : 'THE CHIEF', 2))
    local(s * 19.5, -11, 0, () => sign(0, 5.96, 0.52, 6.26, 0.92, s < 0 ? 'THE PIT' : 'CLAN HALL'))
  }
  // Bake and upload once.
  // End the two side parlors with wood screens behind their arches.
  for (const s of [-1, 1]) {
    local(s * 12.9, 0, -s * PI / 2, () => {
      wallRun(0, 0, 0, 22)
      windowPane(0, 3.3)
      poster(3.7, 2.5, 0.35, s > 0 ? 'SILVER FOX' : 'RED JACK', 2)
    })
  }
  for (const [i, a] of batches.entries()) {
    const geo = new T.BufferGeometry()
    for (const [name, values] of [
      ['position', a.p],
      ['normal', a.n],
      ['color', a.c],
    ])
      geo.setAttribute(name, new T.Float32BufferAttribute(values, 3))
    const mat = i
      ? new T.MeshBasicMaterial({ vertexColors: true })
      : new T.MeshLambertMaterial({ vertexColors: true })
    mesh(geo, mat, 0, 0, 0)
    a.p.length = a.n.length = a.c.length = 0
  }
  cube.dispose()
  const motes = new T.BufferGeometry(),
    dust = new Float32Array(960)
  for (let i = 0; i < dust.length; i += 3) {
    dust[i] = random() * 50 - 25
    dust[i + 1] = random() * 6 + 0.7
    dust[i + 2] = random() * 21 - 11
  }
  motes.setAttribute('position', new T.BufferAttribute(dust, 3))
  const specks = new T.Points(
    motes,
    new T.PointsMaterial({
      size: 0.024,
      color: 0xffedca,
      transparent: true,
      depthWrite: false,
      opacity: 0.42,
    }),
  )
  scene.add(specks)
  function update(t) {
    for (let i = 0; i < flicker.length; i++)
      flicker[i][0].intensity =
        flicker[i][1] * (1 + 0.021 * Math.sin(5 * t + i) + 0.012 * Math.sin(t * 13.6 + i * 6))
    for (let i = 0; i < lanterns.length; i++)
      lanterns[i].material.opacity = 0.38 + 0.048 * Math.sin(t * 5.75 + i * 23)
    specks.position.x = 0.42 * Math.sin(t * 0.25)
    specks.position.y = 0.24 * Math.sin(t * 0.44)
  }
  return { blocks, update }
}

const pi = Math.PI
const tau = 2 * pi
const { sin, cos } = Math
const box = new T.BoxGeometry()
const leg = new T.CylinderGeometry(0.8, 1, 1, 10)
const hub = new T.CylinderGeometry(1, 1, 1, 160)
const stud = new T.SphereGeometry(1, 6, 4)
const ink = 0x131313,
  silver = 0xdcab6f,
  oak = 0x65432b,
  ivory = 0xeeeeee
const alloy = finish('metal', 0xffffff, 0.37, 0.64)
const light = new T.MeshBasicMaterial()
const wood = finish('wood', 0xffbd86, 0.42, 0.06)
const hide = finish('fabric', 0x92684a, 0.58, 0)
const trim = finish('metal', 0xf3c888, 0.31, 0.66)

function makeDesk(scene, x, z, cap) {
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
  ring(1.023, 1.934, 0.014, 0xffffff, feltMaterial())
  const wire = (r, h, tone, thickness) => {
    const m = new T.Mesh(new T.TorusGeometry(r, thickness, 24, 256), tone)
    m.rotation.x = pi / 2
    m.position.y = h
    m.receiveShadow = true
    root.add(m)
  }
  wire(
    2.045,
    1.011,
    finish('fabric', 0x532c21, 0.49, 0, 12, 1),
    0.076,
  )
  wire(1.939, 1.034, trim, 0.012)
  wire(1.663, 1.031, new T.MeshBasicMaterial({ color: 0xaaaaaa }), 0.004)
  for (let j = 0; j < 120; j++) {
    a = (j * tau) / 120
    add(box, light, j % 5 ? 0x777777 : ivory, 0, 1.032, 1.706, 0.012, 0.003, j % 5 ? 0.036 : 0.077)
    for (const side of [-1, 1])
      add(box, light, 0xc59561, 0, 1.078, 2.045 + side * 0.038, 0.066, 0.004, 0.005)
    if (j % 3 === 0) {
      add(stud, alloy, silver, 0, 0.899, 2.003, 0.027, 0.027, 0.017)
      add(box, wood, 0xaaaaaa, 0, 0.455, 0.777, 0.063, 0.42, 0.087)
    }
  }

  for (let i = 0; i < cap; i++) {
    a = i * pi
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
  }
  for (const [geo, group] of batches)
    for (const [mat, items] of group) {
      const mesh = new T.InstancedMesh(geo, mat, items.length)
      items.forEach(([m, c], i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, new T.Color(c))
      })
      mesh.receiveShadow = true
      root.add(mesh)
    }
  return root
}

// Silver Ace's printed cards and edge-striped game chips, scaled for the near
// side of High Noon. Purely scenery, never game state or a spendable balance.
function dressDesk(root) {
  const at = (geometry, material, x,y,z) => {
    const mesh = new T.Mesh(geometry,material)
    mesh.position.set(x,y,z)
    mesh.castShadow = !material.transparent
    mesh.receiveShadow = true
    root.add(mesh)
    return mesh
  }
  const patch = (x,z,w,h) => spill(root,x,1.0314,z,w,h,.9,true)
  const plate = new T.CircleGeometry(.087,64).rotateX(-pi/2)
  // Rounded clay edges catch a thin highlight instead of a flat cylinder.
  const edge = new T.LatheGeometry([[.084,-.01],[.088,-.009],[.089,-.007],
    [.089,.007],[.088,.009],[.084,.01]].map(([x,y])=>new T.Vector2(x,y)),64)
  const stock = finish('felt',0xffffff,.81,0,.42,.42)
  const grain = { roughnessMap:stock.roughnessMap, normalMap:stock.normalMap,
    normalScale:new T.Vector2(.11,.11) }
  function stack(x,z,n,col) {
    const side = new T.MeshStandardMaterial({map:canvasMap(512,64,(g)=>{
      g.fillStyle = col
      g.fillRect(0,0,512,64)
      for(let i=0;i<8;i++) {
        g.fillStyle='#fff2d1'
        g.fillRect(i*64+19,0,22,64)
      }
      g.fillStyle='#29181870'
      g.fillRect(0,0,512,5)
      g.fillStyle='#fff3de55'
      g.fillRect(0,57,512,7)
    }),...grain,roughness:.71})
    const face = new T.MeshStandardMaterial({map:canvasMap(256,256,(g)=>{
      g.translate(128,128)
      g.fillStyle=col
      g.fillRect(-128,-128,256,256)
      g.fillStyle='#fff2d5'
      for (let j=0;j<8;j++) {
        g.rotate(pi/4)
        g.fillRect(-17,-128,34,25)
      }
      for(const r of [69,83,99]){
        g.strokeStyle='#ffebc4'
        g.lineWidth=r===83?4:2
        g.beginPath()
        g.arc(0,0,r,0,tau)
        g.stroke()
      }
      g.font='110px Georgia'
      g.textAlign='center'
      g.fillText('♠',0,36)
    }),...grain,roughness:.66})
    const rims = new T.InstancedMesh(edge,side,n)
    const caps = new T.InstancedMesh(plate,face,n)
    const m = new T.Matrix4()
    for(let i=0;i<n;i++){
      const y = 1.031 + i*.0202
      m.makeRotationY(.194*i)
      m.setPosition(x+sin(i*4)*.003, y+.01, z+cos(i*2)*.003)
      rims.setMatrixAt(i,m)
      m.elements[13] += .01
      caps.setMatrixAt(i,m)
    }
    rims.castShadow = caps.castShadow = true
    rims.receiveShadow = caps.receiveShadow = true
    root.add(rims,caps)
    patch(x + n * .003,z + n * .005,.39,.38 + n * .012)
  }
  stack(-1.21,1.03,7,'#a52637')
  stack(-1.005,1.05,4,'#184544')
  stack(-1.125,1.214,3,'#282232')
  stack(-.905,1.285,1,'#b23831')
  stack(.762,-1.33,4,'#b23831')

  function card(x,z,i,angle,suit,rank,color) {
    const map=canvasMap(320,448,(g,w,h)=>{
      g.fillStyle='#f9ebd3'
      g.beginPath()
      g.roundRect(0,0,w,h,15)
      g.fill()
      g.strokeStyle='#b99b72'
      g.lineWidth=4
      g.stroke()
      g.strokeStyle='#ae8052'
      g.lineWidth=3
      g.strokeRect(12,12,w-24,h-24)
      g.fillStyle=color
      g.textAlign='center'
      for(let j=0;j<2;j++){
        g.font='bold 77px Georgia'
        g.fillText(rank,52,78)
        g.font='66px Georgia'
        g.fillText(suit,52,134)
        g.translate(w,h)
        g.rotate(pi)
      }
      g.font='238px Georgia'
      g.fillText(suit,w/2,298)
    })
    const paper = new T.MeshStandardMaterial({map, ...grain, alphaTest:.52,
      roughness:.87, color:0xf2f2ed})
    paper.shadowSide=T.DoubleSide
    const card = at(new T.PlaneGeometry(.22,.308),paper,x,1.035+i*.003,z)
    card.rotation.set(-pi/2,angle,0,'YXZ')
    patch(x+.017,z+.009,.433,.537)
  }
  card(.985,1.119,0,.24,'♦','A','#a02726')
  card(1.11,1.157,1,-.18,'♠','A','#171319')
  const crystal=finish('glass',0xdbeaf6,.085,.52)
  crystal.transparent=true
  crystal.opacity=.045
  crystal.depthWrite=false
  crystal.side=T.DoubleSide
  // Window and lamp highlights use the view vector. Only the small glass
  // surfaces pay for this approximation, with no second refraction pass.
  crystal.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 eye = normalize(vViewPosition);
      vec3 reflected = reflect(-eye,normal);
      float edges = pow(1.0-clamp(abs(dot(eye,normal)),0.,1.),3.);
      float warm = 1.-smoothstep(.02,.12,abs(reflected.x-.45));
      float cool = 1.-smoothstep(.015,.078,abs(reflected.x+.71));
      float notch = 1.-smoothstep(.01,.031,abs(reflected.x-.21));
      float gleam = warm*.54 + cool*.44 + notch*.75;
      outgoingLight += vec3(1.,.76,.46)*(warm+notch) + vec3(.52,.8,1.)*cool;
      diffuseColor.a += min(.76,edges*.38+gleam*.59);
      #include <opaque_fragment>
    `)
  }
  const liquid = new T.MeshStandardMaterial({color:0x9e430f,roughness:.16,metalness:.09,
    emissive:0x451601})
  const gloss = new T.MeshBasicMaterial({color:0xffecca,transparent:true,opacity:.59})
  function tumbler(x,z) {
    const y=1.031
    const section = [[.001,0],[.093,0],[.11,.007],[.118,.019],[.134,.274],
      [.133,.281],[.128,.284],[.123,.279],[.109,.046],[.104,.032],[.001,.032]]
    const glass = at(new T.LatheGeometry(section.map(([r,h])=>new T.Vector2(r,h)),72),crystal,x,y,z)
    glass.renderOrder=2
    const rim=at(new T.TorusGeometry(.128,.002,8,72),gloss,x,y+.282,z)
    rim.rotation.x=pi/2
    const base=at(new T.TorusGeometry(.113,.003,8,72),gloss,x,y+.024,z)
    base.rotation.x=pi/2
    at(new T.CylinderGeometry(.114,.106,.108,72),liquid,x,y+.089,z)
    const lip=at(new T.TorusGeometry(.113,.0021,8,64),gloss,x,y+.144,z)
    lip.rotation.x=pi/2
    patch(x+.051,z+.026,.57,.48)
  }
  tumbler(1.51,.981)
  tumbler(-1.392,-1.003)
  // Warm polished lip catches the overhead light at grazing angles.
  for(const [r,y] of [[2.004,.83],[2.004,.94],[1.967,1.028]]) {
    const wire=at(new T.TorusGeometry(r,.008,8,192),trim,0,y,0)
    wire.rotation.x=pi/2
  }
}

function patrons(room) {
  const crowd = [
    [-3.81,-7.91,-1.67,2,2,1],
    [-5.29,-7.96,1.48,5,3,2],
    [4.78,-7.38,1.99,4,0,6],
    [3.4,-7.95,-1.47,1,4,0],
    [-4.25,-4.24,-2.08,1,0,3],
    [4.45,-3.32,1.7,3,0,2],
    [-.7,-11.27,3.14,3,3,2]
  ].map(([x,z,yaw,skin,hat,mustache])=>{
    const person=makeActor(skin,{hat,mustache,accent:skin%3})
    person.root.position.set(x,0,z)
    person.root.rotation.y=yaw
    person.root.traverse(p=>{ p.castShadow=false })
    room.add(person.root)
    spill(room,x,.055,z,1.36,1.2,.87,true)
    return person
  })
  let last=-1
  return (t,high)=>{
    if (t - last < (high ? .04 : .08)) return
    last=t
    for(let i=0;i<crowd.length;i++){
      const u=t+i*1.843
      const speaking=sin(u*1.26)>.4
      const gesture=i<4 && cos(u*.69)>.81 ? (i%2?'wave':'drink') : ''
      crowd[i].update(u,0,gesture,speaking)
    }
  }
}

export function buildScene(scene,renderer) {
  scene.background=new T.Color(0x231525)
  scene.fog=new T.FogExp2(0x24121c,.026)
  const room=new T.Group()
  room.position.z=3
  scene.add(room)
  const saloon=buildWorld(room)
  const animateCrowd=patrons(room)
  dressDesk(makeDesk(scene,0,0,2))

  const lamp=new T.SpotLight(0xffdaab,73,12,.79,.72,2)
  lamp.position.set(-1.72,4.67,-.39)
  lamp.target.position.set(-.12,.94,-.19)
  lamp.castShadow=true
  lamp.shadow.mapSize.set(1024,1024)
  lamp.shadow.bias=-.00032
  lamp.shadow.normalBias=.0035
  lamp.shadow.radius=3
  lamp.shadow.camera.near=.4
  lamp.shadow.camera.far=10
  scene.add(lamp,lamp.target)
  const rim=new T.DirectionalLight(0xffc383,.89)
  rim.position.set(1.8,2.52,-4.56)
  scene.add(rim)
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.shadowMap.enabled=true
  const fx=film(renderer,scene)
  return {
    ready: mapsLoaded(),
    update(t,lean=0,player,high=true) {
      saloon.update(t)
      animateCrowd(t,high)
      lamp.intensity=73 + .33*sin(t*6.9)+.17*sin(t*9.14)
      renderer.shadowMap.enabled=!!high
      fx.clock.value=t
      fx.lean.value=lean
    },
    render(camera,high=true) {
      if(high) fx.draw(camera)
      else renderer.render(scene,camera)
    }
  }
}

// One depth-aware pass. Keep the entire playable table and rival sharp;
// only distant glass, woodwork and lamp halos receive optical defocus.
function film(renderer,scene) {
  const size = new T.Vector2()
  const target = new T.WebGLRenderTarget(1,1,{
    depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),
    samples: 2,
    colorSpace:T.SRGBColorSpace
  })
  const screen = new T.Scene()
  const ortho = new T.OrthographicCamera(-1,1,1,-1,0,1)
  const clock={value:0},lean={value:0},limits={value:new T.Vector2()}
  const shader=new T.ShaderMaterial({
    depthTest:false, depthWrite:false, toneMapped:false,
    uniforms:{
      source:{value:target.texture}, zBuffer:{value:target.depthTexture},
      resolution:{value:size}, clock, lean, limits
    },
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      uniform sampler2D source,zBuffer;
      uniform vec2 resolution,limits;
      uniform float clock,lean;
      float depthAt(vec2 uv){
        float z=texture2D(zBuffer,uv).x;
        return limits.x*limits.y/(limits.y-z*(limits.y-limits.x));
      }
      float random(vec2 st){
        vec3 v=fract(vec3(st.xyx)*.1031);
        v+=dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      void main(){
        vec2 pixel=1./resolution;
        vec3 original=texture2D(source,coord).rgb;
        float d=depthAt(coord);
        float off=smoothstep(5.1-lean*1.8,10.4-lean*3.0,d);
        float scale=clamp(resolution.y/820.,.6,1.8);
        float occlusion=0.;
        vec3 blur=original;
        float weight=1.;
        vec3 glow=vec3(0.);
        for (int i=0; i<8;i++) {
          float n=float(i);
          vec2 ray=vec2(cos(n*2.4),sin(n*2.4))*pixel*scale;
          // Nearby occluders darken small creases, never distant silhouettes.
          float gap=d-depthAt(coord+ray*(3.+mod(n,3.)*2.7));
          occlusion+=smoothstep(.016,.095,gap)*(1.-smoothstep(.12,.42,gap));
          if(off>.01){
            vec2 sampleAt=coord+ray*(.9+.24*n)*off;
            float w=smoothstep(4.6-lean*1.7,5.6-lean*1.7,depthAt(sampleAt));
            blur+=texture2D(source,sampleAt).rgb*w;
            weight+=w;
          }
          vec3 halo=texture2D(source,coord+ray*(1.75+n*1.32)).rgb;
          glow+=halo*smoothstep(.65,.97,max(halo.r,max(halo.g,halo.b)));
        }
        vec3 rgb=mix(original,blur/weight,off);
        rgb*=1.-occlusion*.060;
        rgb+=glow*(.008+.011*off);
        vec2 c=coord-.5;
        rgb*=1.-.49*dot(c,c);
        rgb+=.008*(random(gl_FragCoord.xy+floor(clock*24.))-.5)*sqrt(rgb+.015);
        gl_FragColor=vec4(rgb,1.);
        #include <colorspace_fragment>
      }`
  })
  screen.add(new T.Mesh(new T.PlaneGeometry(2,2),shader))
  return {
    clock,lean,
    draw(camera) {
      renderer.getDrawingBufferSize(size)
      target.setSize(size.x,size.y)
      limits.value.set(camera.near,camera.far)
      renderer.setRenderTarget(target)
      renderer.render(scene,camera)
      renderer.setRenderTarget(null)
      renderer.render(screen,ortho)
    }
  }
}
