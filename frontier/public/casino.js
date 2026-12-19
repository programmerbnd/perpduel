import { silverWheel } from './wheel.js'
import { finish } from './materials.js'
import * as T from 'three'

export function buildCasino(scene) {
  const blocks = [],
    pi = Math.PI,
    white = 0xffda87,
    silver = 0xe2a25f,
    iron = 0x895449,
    ink = 0x101622,
    slate = 0x233847
  let crystalRef = null
  const batches = new Map(),
    bulb = new T.MeshBasicMaterial(),
    diffuse = finish('metal', 0.4),
    cube = new T.BoxGeometry(),
    pivot = new T.Object3D()
  function box(x, y, z, w, h, d, c, lit = false, rz = 0, ry = 0, parent = scene) {
    pivot.position.set(x, y, z)
    pivot.scale.set(w, h, d)
    pivot.rotation.set(0, ry, rz)
    pivot.updateMatrix()
    if (!batches.has(parent)) batches.set(parent, [[], []])
    batches
      .get(parent)
      [+lit].push([pivot.matrix.clone(), new T.Color(parent === crystalRef && c === silver ? 0x83d2ed : c)])
  }
  function solid(x, z, w, d) {
    blocks.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2])
  }
  function paint(w, h, draw) {
    const can = document.createElement('canvas')
    can.width = w
    can.height = h
    draw(can.getContext('2d'), w, h)
    const tex = new T.CanvasTexture(can)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 4
    return tex
  }
  function art(x, y, z, w, h, map, ry = 0, flat = false, alpha = false) {
    const plane = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map, transparent: alpha, depthWrite: !alpha }),
    )
    plane.position.set(x, y, z)
    plane.rotation.y = ry
    if (flat) plane.rotateX(-pi / 2)
    scene.add(plane)
    return plane
  }
  function lettering(text, font = 'Rye', light = false) {
    return paint(768, 180, (g, w, h) => {
      g.fillStyle = light ? '#ffe1a0' : '#111'
      g.fillRect(0, 0, w, h)
      g.fillStyle = g.strokeStyle = light ? '#421c1a' : '#ffcf81'
      g.lineWidth = 4
      g.strokeRect(8, 8, w - 16, h - 16)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = '118px ' + font + ',serif'
      g.fillText(text, w / 2, h * 0.54, w - 58)
    })
  }
  function sign(x, y, z, w, text, hang = true) {
    let h = w * 0.23
    box(x, y, z, w + 0.24, h + 0.24, 0.2, iron)
    box(x, y, z + 0.09, w + 0.19, h + 0.18, 0.09, ink)
    art(x, y, z + 0.145, w, h, lettering(text))
    for (let s of [-1, 1]) {
      if (hang) box(x + s * w * 0.37, (y + 7) / 2, z, 0.056, 7 - y, 0.056, silver)
      for (let i = -8; i <= 8; i++)
        box(x + (w * i) / 16, y + s * (h / 2 + 0.05), z + 0.15, 0.065, 0.06, 0.063, white, true)
    }
  }
  const carpet = paint(256, 256, (g, w, h) => {
    g.fillStyle = '#381321'
    g.fillRect(0, 0, w, h)
    g.translate(128, 128)
    g.rotate(pi / 4)
    g.strokeStyle = '#823839'
    g.lineWidth = 3
    for (let r of [14, 79, 88]) g.strokeRect(-r, -r, 2 * r, 2 * r)
    g.fillStyle = '#dc9360'
    g.fillRect(-6, -6, 12, 12)
  })
  carpet.wrapS = carpet.wrapT = T.RepeatWrapping
  carpet.repeat.set(20, 16)
  art(0, 0, 0, 30, 24, carpet, 0, true)
  const pool = paint(256, 256, (g) => {
    const c = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    c.addColorStop(0, 'rgba(255,164,66,.36)')
    c.addColorStop(1, 'rgba(255,238,204,0)')
    g.fillStyle = c
    g.fillRect(0, 0, 256, 256)
  })
  box(0, 7.3, 0, 30, 0.5, 24, ink)
  const suits = ['♠', '♣', '♥', '♦'].map((s) =>
    paint(240, 410, (g, w, h) => {
      g.fillStyle = '#142a32'
      g.fillRect(0, 0, w, h)
      g.strokeStyle = '#b57743'
      g.lineWidth = 3
      g.strokeRect(10, 10, w - 20, h - 20)
      g.font = '152px serif'
      g.textAlign = 'center'
      g.fillStyle = '#ffe4b5'
      g.fillText(s, 120, 252)
      for (let a of [60, 350]) for (let i = -3; i <= 3; i++) g.fillRect(118 + i * 18, a, 5, 6)
    }),
  )
  for (let s of [-1, 1]) {
    box(0, 3.5, s * 11.86, 30, 7, 0.38, slate)
    box(14.85 * s, 3.5, 0, 0.38, 7, 24, slate)
    for (let i = -3; i <= 3; i++) art(i * 4, 3.12, s * 11.59, 3.1, 4.8, suits[(i + 3) & 3], s === 1 ? pi : 0)
    for (let i = -2; i <= 2; i++) art(s * 14.59, 3.12, i * 4, 3.1, 4.8, suits[i + 2], (-s * pi) / 2)
    for (let y of [0.23, 0.4, 5.8, 6.2, 6.38]) {
      box(0, y, 11.54 * s, 30, 0.078, 0.14, silver, true)
      box(14.53 * s, y, 0, 0.14, 0.078, 24, silver, true)
    }
    for (let i = -3; i <= 3; i++) box(i * 4, 7, 0, 0.13, 0.11, 23, silver, true)
    for (let i = 0; i < 3; i++)
      box(s * (2.15 + i * 0.13), 0.015, 2, 0.06, 0.02, 19, i === 1 ? iron : silver, true)
    for (let i = 0; i < 13; i++) box(s * 1.86, 0.018, i * 1.5 - 7, 0.11, 0.016, 0.11, silver, true, 0, 0.785)
    // Reeded piers with illuminated capitals
    for (let z of [-8, -2, 6]) {
      let x = s * (z === -8 ? 6 : 11)
      solid(x, z, 1.2, 1.2)
      box(x, 3.5, z, 1.02, 7, 1.02, ink)
      for (let j of [-1, 1])
        for (let k = -2; k <= 2; k++) {
          box(x + k * 0.19, 3.4, z + j * 0.52, 0.065, 6.3, 0.07, k === 0 ? white : iron, k === 0)
          box(x + j * 0.52, 3.4, z + k * 0.19, 0.07, 6.3, 0.065, k === 0 ? white : iron, k === 0)
        }
      for (let i = 0; i < 5; i++) {
        let w = 1.28 + i * 0.18
        box(x, 6 + i * 0.22, z, w, 0.21, w, i % 2 ? ink : silver, i % 2 === 0)
        box(x, 0.1 + i * 0.13, z, 1.56 - i * 0.1, 0.13, 1.56 - i * 0.1, i === 2 ? silver : ink, i === 2)
      }
      art(x, 0.03, z, 5, 5, pool, 0, true, true)
    }
    // Wing banquettes
    for (let z of [-7, 0, 7]) {
      let x = s * 13.35
      solid(x, z, 1.95, 4.4)
      box(x, 0.3, z, 1.9, 0.58, 4.4, ink)
      box(x + s * 0.69, 1, z, 0.5, 1.46, 4.4, slate)
      for (let i = -3; i <= 3; i++) {
        box(x, 0.63, z + i * 0.6, 1.6, 0.18, 0.57, iron)
        box(x + s * 0.48, 1.14, z + i * 0.6, 0.23, 0.88, 0.57, iron)
        box(x + s * 0.35, 1.14, z + i * 0.6, 0.06, 0.1, 0.1, silver)
      }
    }
  }
  // The fan above the cashier desk
  for (let i = -13; i <= 13; i++) {
    let a = i * 0.105,
      d = i % 2 ? 4.65 : 5.7
    box(
      (-Math.sin(a) * d) / 2,
      1.02 + (Math.cos(a) * d) / 2,
      -10.95,
      0.12,
      d,
      0.1,
      i % 2 ? iron : white,
      i % 2 === 0,
      a,
    )
  }
  sign(0, 3.95, -10.6, 7.8, 'SILVER ACE', false)
  art(0, 2.37, -10.55, 3.9, 0.77, lettering('C A S I N O', 'Pixel', true))
  box(0, 0.66, -10.25, 9, 1.32, 1.5, ink)
  solid(0, -10.25, 9, 1.5)
  for (let i = -20; i <= 20; i++) box(i * 0.21, 0.62, -9.45, 0.06, 0.91, 0.09, iron)
  box(0, 1.31, -10.25, 9.2, 0.1, 1.8, silver, true)
  // Crystal chandelier
  const crystals = new T.Group()
  crystalRef = crystals
  scene.add(crystals)
  crystals.position.set(0, 6.74, 1.75)
  for (let j = 0; j < 4; j++) {
    let r = 2.45 - j * 0.58
    for (let i = 0; i < 36; i++) {
      let a = (i * pi) / 18,
        x = Math.cos(a) * r,
        z = Math.sin(a) * r
      box(x, -j * 0.52, z, r * 0.18, 0.14, 0.1, iron, false, 0, pi / 2 - a, crystals)
      box(
        x,
        -j * 0.52 - 0.37,
        z,
        0.091,
        i % 2 ? 0.47 : 0.72,
        0.105,
        i % 2 ? silver : white,
        true,
        0,
        -a,
        crystals,
      )
    }
  }
  function table(x, z, w, d) {
    solid(x, z, w, d)
    art(x, 0.032, z, 9, 7, pool, 0, true, true)
    for (let [y, h, inset, c] of [
      [0.1, 0.2, 0.2, ink],
      [0.54, 0.76, 0.43, slate],
      [0.82, 0.08, 0.4, silver],
      [0.95, 0.19, 0, ink],
      [1.05, 0.06, 0.02, silver],
      [1.1, 0.065, 0.12, slate],
    ]) {
      box(x, y, z, w - inset, h, d - inset, c, c === silver)
    }
    for (let j = -4; j <= 4; j++) box(x + j * w * 0.088, 0.49, z + d / 2 - 0.19, 0.058, 0.51, 0.08, iron)
  }
  function stool(x, z) {
    solid(x, z, 0.52, 0.52)
    for (let [y, h, w, c] of [
      [0.09, 0.1, 0.56, ink],
      [0.38, 0.54, 0.14, iron],
      [0.58, 0.06, 0.55, silver],
      [0.69, 0.16, 0.61, slate],
    ])
      box(x, y, z, w, h, w, c)
  }
  // Roulette wheel and numbered layout
  sign(-8, 3.2, 2, 3.94, 'ROULETTE')
  table(-8, 2, 3.34, 1.7)
  const spinWheel = silverWheel(scene, paint, art)
  for (const x of [-9.25, -8, -6.75]) stool(x, 3.66)
  sign(8, 3.2, 2, 3.94, 'SLOTS')
  solid(8, 2, 3.4, 1.35)
  const reelPlaces = []
  const symbols = ['♠', '★', '♦', '☾', '♣', '7'].map((s) =>
    paint(128, 128, (g) => {
      g.fillStyle = '#ffe7b0'
      g.fillRect(0, 0, 128, 128)
      g.fillStyle = '#812625'
      g.font = 'bold 94px serif'
      g.textAlign = 'center'
      g.fillText(s, 64, 98)
    }),
  )
  const faces = ['7', '♦', '♠'].map((s) =>
    paint(128, 128, (g) => {
      g.fillStyle = '#ffe7b0'
      g.fillRect(0, 0, 128, 128)
      g.fillStyle = '#612220'
      g.font = 'bold 100px serif'
      g.textAlign = 'center'
      g.fillText(s, 64, 98)
    }),
  )
  for (let i = -1; i <= 1; i++) {
    let x = 8 + i * 1.15
    box(x, 1.06, 2, 1.09, 2.12, 1.1, ink)
    box(x, 1.01, 2.46, 1.06, 0.12, 0.48, silver, true)
    box(x, 1.44, 2.55, 0.98, 0.54, 0.06, iron)
    for (let j = -1; j <= 1; j++)
      reelPlaces.push(art(x + j * 0.304, 1.44, 2.59, 0.27, 0.39, faces[i === 0 ? 0 : (j + i + 3) % 3]))
    art(x, 1.93, 2.56, 1, 0.25, lettering('JACKPOT', 'Pixel', true))
    for (let j = -3; j <= 3; j++) box(x + j * 0.145, 2.17, 2.49, 0.068, 0.077, 0.09, white, true)
    box(x, 0.46, 2.55, 0.64, 0.16, 0.07, slate)
    stool(x, 3.68)
  }
  for (const [parent, sets] of batches)
    sets.forEach((list, i) => {
      if (!list.length) return
      let mesh = new T.InstancedMesh(cube, i ? bulb : diffuse, list.length)
      list.forEach(([matrix, color], k) => {
        mesh.setMatrixAt(k, matrix)
        mesh.setColorAt(k, color)
      })
      parent.add(mesh)
    })
  return {
    blocks,
    update(t, chair, data, jack) {
      for (let i = 0; i < 9; i++) {
        const seat = 8 + Math.floor(i / 3)
        const rider = jack?.seats.find((a) => a.seat === seat)
        const machine = chair === seat ? data?.wallet : data?.slots?.find((s) => s.id === rider?.id)
        const index =
          machine && machine.spin <= Date.now()
            ? machine.reels[i % 3]
            : (Math.floor(t * (machine ? 19 : 0.9)) + i * 5) % 6
        reelPlaces[i].material.map = symbols[index]
      }

      crystals.rotation.y = t * 0.077
      spinWheel(t, data)
    },
  }
}
