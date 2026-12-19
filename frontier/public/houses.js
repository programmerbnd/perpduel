import { finish } from './materials.js'
import * as T from 'three'
export function buildHouse(scene, n) {
  const blocks = [],
    batch = [[], []],
    bar = n === 5,
    shop = n === 6,
    hall = n === 7
  const dark = 24,
    wood = 64,
    silver = 162,
    ivory = 222
  let seed = 21
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  function b(x, y, z, w, h, d, c = wood, r = 0, lit = false) {
    batch[+lit].push([x, y, z, w, h, d, Math.floor(c), r])
  }
  function solid(x, z, w, d) {
    blocks.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2])
  }
  function sign(x, y, z, w, h, title, sub = '', rev = false) {
    const a = document.createElement('canvas')
    a.width = 1024
    a.height = Math.round((1024 * h) / w)
    const g = a.getContext('2d'),
      H = a.height
    g.fillStyle = bar ? '#45191e' : shop ? '#173739' : '#1c2639'
    g.fillRect(0, 0, 1024, H)
    g.strokeStyle = '#dfad68'
    g.lineWidth = 5
    g.strokeRect(7, 7, 1010, H - 14)
    g.lineWidth = 2
    g.strokeRect(16, 16, 992, H - 32)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#ffe1ab'
    g.font = '900 ' + Math.floor(H * (sub ? 0.51 : 0.67)) + 'px Georgia,serif'
    g.fillText(title, 512, H * (sub ? 0.4 : 0.52), 932)
    if (sub) {
      g.font = 'bold ' + Math.floor(H * 0.17) + 'px monospace'
      g.fillText(sub, 512, H * 0.78, 912)
    }
    const map = new T.CanvasTexture(a)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    const p = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map }))
    p.position.set(x, y, z)
    if (rev) p.rotation.y = Math.PI
    scene.add(p)
  }
  b(0, -0.15, 0, 20, 0.2, 22, dark)
  for (let i = 0; i < 44; i++)
    for (let j = -2; j <= 2; j++)
      b(j * 4, -0.061, i * 0.5 - 10.75, 3.98, 0.12, 0.488, (hall ? 107 : 68) + rnd() * 30)
  b(0, 6.7, 0, 20, 0.3, 22, 34)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 40; i++) {
      let c = (shop ? 90 : 48) + rnd() * 19
      b(i * 0.5 - 9.75, 3.2, side * 11.15, 0.49, 6.6, 0.4, c)
      b(side * 9.95, 3.2, i * 0.55 - 10.725, 0.36, 6.6, 0.543, c)
    }
    for (const y of [0.2, 1.2, 5.8, 6.4]) {
      b(0, y, side * 10.9, 20, 0.19, 0.2, dark)
      b(side * 9.7, y, 0, 0.2, 0.19, 22, dark)
    }
    for (let i = -8; i <= 8; i += 4) {
      b(side * 9.4, 3.2, i, 0.5, 6.4, 0.5, 36)
      b(side * 9.37, 5.65, i, 0.8, 0.32, 0.78, 101)
      b(side * 9.37, 0.52, i, 0.72, 1, 0.72, 48)
      b(side * 8.8, 5.5, i, 2.8, 0.35, 0.32, 58, -side * 0.75)
      if (side === 1) b(0, 6.12, i, 20, 0.56, 0.46, dark)
    }
    for (const z of [-6, -2, 2, 6]) {
      b(side * 9.65, 3.38, z, 0.16, 3.35, 2.7, dark)
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          b(side * 9.54, 3.38 + i, z + j * 0.78, 0.1, 0.9, 0.7, 130 + i * 39, 0, true)
      b(side * 9.42, 1.66, z, 0.68, 0.16, 2.9, 108)
    }
    for (let i = 0; i < 2; i++) b(side * (1.85 - i * 0.22), 0.018, 3, 0.08, 0.016, 12, ivory)
  }
  b(0, 0.008, 3, 4.1, 0.015, 12, hall ? 16 : 33)
  for (let i = 0; i < 8; i++) {
    let z = -1.7 + i * 1.4
    for (const a of [-1, 1])
      for (let j = -4; j <= 4; j++)
        b(a * (1.02 - 0.14 * Math.abs(j)), 0.023, z + 0.14 * j, 0.17, 0.016, 0.15, hall ? 201 : 124)
  }
  b(0, 1.75, 10.88, 3.8, 3.5, 0.2, dark)
  for (let i = -4; i <= 4; i++) b(i * 0.38, 1.56, 10.75, 0.36, 3.1, 0.1, 80)
  sign(0, 3.65, 10.68, 3.8, 0.86, 'MAIN STREET', 'EXIT', true)
  const header = bar ? 'DEAD MAN’S' : shop ? 'OUTFITTERS' : 'CLAN HALL'
  sign(
    0,
    4.26,
    -4.8,
    8,
    1.82,
    header,
    bar
      ? '★   SALOON   •   EST. 1887   ★'
      : shop
        ? '★   HATS   •   COATS   •   BOOTS   ★'
        : '★   MERCY SWITCH   •   REGISTRY   ★',
  )
  for (const s of [-1, 1]) {
    b(3.36 * s, 5.57, -4.87, 0.09, 1.4, 0.09, 103)
    b(s * 3.9, 2, -4.95, 0.24, 4, 0.24, 42)
    for (let i = 0; i < 14; i++) b(i * 0.56 - 3.63, 4.26 + 0.96 * s, -4.8, 0.11, 0.11, 0.1, 244, 0, true)
  }
  function desk(x, z, w) {
    solid(x, z, w, 1.28)
    b(x, 0.5, z, w - 0.2, 1, 1.13, 33)
    for (let i = 0; i < w - 1; i++) b(x - (w - 2) / 2 + i, 0.54, z + 0.59, 0.88, 0.74, 0.08, 78)
    b(x, 1, z, w, 0.17, 1.28, 125)
    b(x, 0.15, z + 0.73, w, 0.09, 0.09, 164)
  }
  desk(0, -3, 7)
  sign(0, 0.59, -2.33, 3.5, 0.74, bar ? 'QUICKDRAW' : shop ? 'WARDROBE' : 'REGISTRY')
  function lamp(x, y, z) {
    b(x, y + 0.27, z, 0.26, 0.51, 0.26, 232, 0, true)
    for (const h of [0, 0.56]) b(x, y + h, z, 0.38, 0.09, 0.38, 32)
    for (const s of [-1, 1]) b(x + 0.14 * s, y + 0.27, z, 0.04, 0.52, 0.3, 52)
  }
  for (const s of [-1, 1]) {
    lamp(3 * s, 1.1, -3)
    for (let i = 0; i < 4; i++) b(s * 1.85, 1.12 + i * 0.065, -3, 0.41, 0.06, 0.48, i % 2 ? 61 : 190)
  }
  for (const x of [-6, 0, 6]) {
    solid(x, -10, 5, 1.28)
    b(x, 2.5, -10.35, 5, 5, 0.8, 25)
    for (let i = 0; i < 5; i++) {
      const y = 0.6 + i * 0.91
      b(x, y, -10, 5, 0.14, 1.27, 93)
      for (let j = -4; j <= 4; j++) {
        const a = x + j * 0.51,
          c = 50 + rnd() * 134
        if (bar) {
          b(a, y + 0.33, -9.78, 0.26, 0.52, 0.24, c)
          b(a, y + 0.66, -9.78, 0.12, 0.2, 0.14, c)
          b(a, y + 0.32, -9.78, 0.28, 0.19, 0.26, 194)
        } else if (hall) {
          b(a, y + 0.41, -9.78, 0.48, 0.65, 0.62, c)
          b(a, y + 0.43, -9.45, 0.27, 0.1, 0.03, 208)
        } else if (j % 3 === 0) {
          b(a, y + 0.18, -9.85, 1.22, 0.12, 0.9, c)
          b(a, y + 0.46, -9.85, 0.75, 0.49, 0.7, c)
          b(a, y + 0.31, -9.85, 0.79, 0.14, 0.73, 237 - c)
        }
      }
    }
  }
  for (const s of [-1, 1]) {
    for (const z of [-5, 5]) {
      const x = s * 7.14
      solid(x, z, 2.4, 1.38)
      if (shop) {
        b(x, 2.36, z, 2.38, 0.09, 0.1, 185)
        for (const k of [-1, 1]) b(x + k * 1.14, 1.2, z, 0.11, 2.4, 0.13, 52)
        for (let i = -3; i <= 3; i++) {
          const a = x + i * 0.29,
            c = 43 + rnd() * 124
          b(a, 2.2, z, 0.07, 0.3, 0.08, 180)
          b(a, 1.35, z, 0.27, 1.5, 0.86, c)
          b(a, 1.6, z, 0.27, 0.66, 1.23, c)
          b(a, 1.02, z, 0.28, 0.18, 0.89, 28)
        }
      } else if (hall) {
        b(x, 3, z, 0.14, 6, 0.14, 175)
        b(x, 3.6, z, 2, 3, 0.12, 22)
        for (let k = -5; k <= 5; k++)
          b(x, 3.72 + k * 0.16, z + 0.09, 1.52 - Math.abs(k) * 0.25, 0.17, 0.08, 215)
        b(x, 3.72, z + 0.16, 0.44, 0.45, 0.08, 42, 0.785)
        b(x, 0.3, z, 2, 0.6, 1.2, 62)
      } else {
        desk(x, z, 2.4)
        lamp(x, 1.11, z)
      }
    }
  }
  if (bar) {
    desk(-6, 2, 2.6)
    sign(-6, 0.61, 2.68, 2.4, 0.64, 'LIAR’S DICE')
    for (let i = -1; i <= 1; i++) {
      b(-6 + i * 0.32, 1.2, 2, 0.21, 0.21, 0.21, 220)
      b(-6 + i * 0.32, 1.2, 2.11, 0.066, 0.066, 0.02, 24)
    }
  }
  const fixture = new T.Group()
  scene.add(fixture)
  const cube = new T.BoxGeometry()
  for (let i = 0; i < 2; i++) {
    const mesh = new T.InstancedMesh(
      cube,
      i ? new T.MeshBasicMaterial() : finish('wood', 0.31),
      batch[i].length,
    )
    batch[i].forEach(([x, y, z, w, h, d, c, r], j) => {
      const o = new T.Object3D()
      o.position.set(x, y, z)
      o.scale.set(w, h, d)
      o.rotation.z = r
      o.updateMatrix()
      mesh.setMatrixAt(j, o.matrix)
      const paint = i
        ? c < 180
          ? 0x68a7d4
          : 0xffc068
        : h > 4
          ? hall
            ? 0x53679f
            : shop
              ? 0x469387
              : 0xab4834
          : y > 0 && y < 0.05
            ? hall
              ? 0x693347
              : shop
                ? 0x175c5d
                : 0x952e22
            : c > 145
              ? 0xffcd84
              : 0xad6540
      mesh.setColorAt(j, new T.Color(paint).multiplyScalar((c / (i ? 208 : 155)) ** 1.72))
    })
    scene.add(mesh)
  }
  fixture.position.set(0, 6.4, 2)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2,
      p = new T.Mesh(cube, new T.MeshLambertMaterial({ color: 0x814427 }))
    p.scale.set(2.36, 0.14, 0.52)
    p.rotation.y = a
    p.position.set(1.15 * Math.cos(a), -1.65, -1.15 * Math.sin(a))
    fixture.add(p)
  }
  const rod = new T.Mesh(cube, new T.MeshLambertMaterial({ color: 0x704b2d }))
  rod.scale.set(0.2, 1.76, 0.2)
  rod.position.y = -0.88
  fixture.add(rod)
  return {
    blocks,
    update(t) {
      fixture.rotation.y = t * 0.83
    },
  }
}
