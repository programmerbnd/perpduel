import * as T from 'three'
import { finish, spill } from './materials.js'

// A parked 4-4-0, tender and night coaches. Everything except lettering,
// the stove glow and smoke is instanced by shape and surface.
export function buildRailway(scene, blocks, chimneys) {
  const tau = Math.PI * 2
  const iron = 0x32323b,
    brass = 0xe9a551,
    steel = 0x88939c,
    claret = 0x952d21
  const oak = 0x97552e,
    bone = 0xf1c581,
    soot = 0x1e1e27,
    jade = 0x29605b
  const unit = new T.Object3D()
  const timber = finish('wood', 0.41)
  const metal = new T.MeshStandardMaterial({ roughness: 0.45, metalness: 0.29 })
  const bulb = new T.MeshBasicMaterial()
  function batch(geom, mat) {
    const parts = []
    const emit = (c, x, y, z, w, h, d, roll = 0, pitch = 0, yaw = 0) => {
      unit.rotation.set(pitch, yaw, roll, 'YXZ')
      unit.position.set(x, y, z)
      unit.scale.set(w, h, d)
      unit.updateMatrix()
      parts.push([unit.matrix.clone(), new T.Color(c)])
    }
    emit.flush = () => {
      const m = new T.InstancedMesh(geom, mat, parts.length)
      parts.forEach(([matrix, c], i) => {
        m.setMatrixAt(i, matrix)
        m.setColorAt(i, c)
      })
      m.receiveShadow = mat !== bulb
      m.castShadow = mat !== bulb
      scene.add(m)
    }
    return emit
  }
  const cube = new T.BoxGeometry()
  const box = batch(cube, timber),
    beam = batch(cube, metal),
    light = batch(cube, bulb)
  const axle = batch(new T.CylinderGeometry(1, 1, 1, 24), metal)
  const band = batch(new T.TorusGeometry(1, 0.068, 6, 24), metal)
  const flare = batch(new T.CylinderGeometry(1, 0.45, 1, 16), metal)
  const obstacle = (x, z, w, d) => blocks.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2])
  const label = (word, x, y, z, w, h, ang = 0) => {
    const c = document.createElement('canvas')
    c.width = 768
    c.height = Math.round((768 * h) / w)
    const g = c.getContext('2d')
    g.fillStyle = '#341c14'
    g.fillRect(0, 0, c.width, c.height)
    g.lineWidth = 6
    g.strokeStyle = '#b77b35'
    g.strokeRect(9, 9, c.width - 18, c.height - 18)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = c.height * 0.56 + 'px Rye'
    g.fillStyle = '#ffe69a'
    g.fillText(word, 384, c.height / 2, 710)
    const map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map }))
    m.position.set(x, y, z)
    m.rotation.y = ang
    scene.add(m)
  }

  for (let x = -98; x <= 98; x += 0.68) {
    box(oak, x, 0.004, 72, 0.21, 0.085, 2.69)
    for (const z of [71, 73]) beam(iron, x, 0.065, z, 0.17, 0.085, 0.31)
  }
  for (const z of [71, 73]) {
    beam(iron, 0, 0.1, z, 196, 0.14, 0.092)
    beam(steel, 0, 0.18, z, 196, 0.048, 0.14)
  }
  for (let x = -81; x <= 81; x += 13.5) {
    box(oak, x, 3.8, 77, 0.24, 7.6, 0.24)
    box(iron, x, 7, 77, 0.18, 0.18, 2.5)
    obstacle(x, 77, 0.28, 0.28)
    for (const k of [-1, 1]) {
      axle(jade, x, 7.17, 77 + k, 0.11, 0.24, 0.11)
      if (x === 81) continue
      const sag = (u) => 7.24 - 2.85 * u * (1 - u)
      for (let j = 0; j < 12; j++) {
        const a = sag(j / 12),
          b = sag((j + 1) / 12)
        beam(
          soot,
          x + (j + 0.5) * 1.125,
          (a + b) / 2,
          77 + k,
          Math.hypot(1.125, b - a) + 0.01,
          0.037,
          0.037,
          Math.atan2(b - a, 1.125),
        )
      }
    }
  }

  function wheel(x, r, drive = false) {
    const y = r + 0.195
    axle(soot, x, y, 72, 0.13, 2.3, 0.13, 0, Math.PI / 2)
    for (const side of [-1, 1]) {
      const z = 72 + side
      axle(iron, x, y, z, r, 0.17, r, 0, Math.PI / 2)
      band(steel, x, y, z + side * 0.08, r, r, r)
      band(claret, x, y, z + side * 0.11, r * 0.81, r * 0.81, r * 0.81)
      for (let i = 0; i < 6; i++)
        beam(drive ? claret : steel, x, y, z + side * 0.12, r * 1.68, 0.086, 0.087, (i * tau) / 12)
      axle(brass, x, y, z + side * 0.14, r * 0.24, 0.16, r * 0.24, 0, Math.PI / 2)
    }
  }
  function frame(x, len) {
    beam(soot, x, 1.22, 72, len, 0.25, 2.76)
    beam(claret, x, 1.39, 72, len + 0.12, 0.12, 2.91)
    beam(iron, x, 0.92, 72, len + 1, 0.23, 0.4)
    obstacle(x, 72, len + 0.6, 2.92)
    spill(scene, x, 0.025, 72, len * 1.58, 6, 0.91, true)
  }
  // Firebox, saddle, smokestack and boiler, facing east.
  frame(8, 11)
  for (const x of [5.4, 8.05]) wheel(x, 1.06, true)
  for (const x of [10.55, 12.12]) wheel(x, 0.51)
  for (const side of [-1, 1]) {
    const z = 72 + 1.33 * side
    beam(steel, 6.73, 1.03, z, 3.09, 0.19, 0.14)
    beam(brass, 9.21, 1.18, z, 3.13, 0.13, 0.13, 0.101)
    axle(iron, 10.96, 1.29, z, 0.32, 1.6, 0.32, Math.PI / 2)
    for (const x of [5.4, 8.05]) axle(bone, x, 1.03, z, 0.16, 0.23, 0.16, 0, Math.PI / 2)
    beam(brass, 8.62, 2.45, 72 + 1.07 * side, 7.76, 0.065, 0.065)
    for (let i = 0; i < 8; i++) beam(brass, 5.7 + i * 0.88, 2.38, 72 + side, 0.05, 0.16, 0.27)
  }
  axle(iron, 8.78, 2.49, 72, 1.06, 7.5, 1.06, Math.PI / 2)
  for (const x of [5.8, 7.24, 9.36, 11.38, 12.51]) axle(brass, x, 2.49, 72, 1.086, 0.095, 1.086, Math.PI / 2)
  axle(soot, 12.57, 2.49, 72, 0.86, 0.23, 0.86, Math.PI / 2)
  axle(brass, 12.72, 2.49, 72, 0.35, 0.14, 0.35, Math.PI / 2)
  for (const x of [6.8, 9.2]) {
    axle(claret, x, 3.83, 72, 0.38, 0.73, 0.38)
    for (const h of [3.59, 4.12, 4.24]) axle(brass, x, h, 72, 0.41, 0.073, 0.41)
  }
  axle(soot, 11.52, 4.02, 72, 0.33, 1.19, 0.33)
  flare(iron, 11.52, 4.81, 72, 0.79, 0.89, 0.79)
  axle(brass, 11.52, 5.27, 72, 0.81, 0.105, 0.81)
  chimneys.push([11.52, 5.3, 72, 1.9])
  beam(brass, 12.83, 3.59, 72, 0.6, 0.69, 0.73)
  light(0xffedb5, 13.16, 3.59, 72, 0.12, 0.52, 0.56)
  obstacle(14, 72, 1.4, 2.9)
  for (let i = -6; i <= 6; i++)
    beam(claret, 13.91 - Math.abs(i) * 0.076, 0.73, 72 + i * 0.225, 1.66, 0.107, 0.126, -0.73)
  beam(iron, 3.98, 2.06, 72, 3.03, 1.24, 2.9)
  for (const side of [-1, 1]) {
    const z = 72 + side * 1.42
    for (const x of [2.55, 3.95, 5.4]) box(claret, x, 3.42, z, 0.14, 1.98, 0.17)
    for (const x of [3.22, 4.67]) light(0xffb662, x, 3.48, z, 1.25, 1.23, 0.083)
    label('No. 7', 3.97, 2.17, 72 + side * 1.46, 2.2, 0.68, side < 0 ? Math.PI : 0)
  }
  beam(iron, 3.98, 4.39, 72, 3.82, 0.26, 3.51)
  beam(brass, 3.98, 4.26, 72, 3.84, 0.067, 3.57)

  frame(-0.49, 5)
  wheel(-2, 0.53)
  wheel(1, 0.53)
  box(jade, -0.49, 2.14, 72, 4.76, 1.51, 2.7)
  for (let i = 0; i < 75; i++)
    beam(
      soot,
      -2.62 + (i % 15) * 0.31,
      2.91 + 0.19 * Math.sin(i * 53),
      71 + (i % 5) * 0.48,
      0.43,
      0.43,
      0.49,
      i,
    )
  for (let i = 0; i < 3; i++) {
    const x = -10.64 - 14.56 * i
    frame(x, 13.92)
    for (const d of [-5.47, -3.96, 3.96, 5.47]) wheel(x + d, 0.51)
    box(i === 1 ? claret : jade, x, 2.91, 72, 13.26, 2.99, 2.8)
    for (const d of [-1, 1]) {
      for (let j = -5; j <= 5; j++) {
        light(j % 4 === 0 ? 0xc57939 : 0xffbc60, x + 1.13 * j, 3.2, 72 + d * 1.41, 0.86, 1.27, 0.04)
        box(iron, x + 1.13 * j, 3.35, 72 + d * 1.46, 0.88, 0.08, 0.055)
      }
      for (const h of [1.73, 2.43, 3.95]) beam(brass, x, h, 72 + d * 1.42, 13.18, 0.062, 0.04)
      label('MERCY   •   PACIFIC', x, 2.09, 72 + d * 1.44, 4.76, 0.55, d < 0 ? Math.PI : 0)
    }
    beam(iron, x, 4.44, 72, 13.65, 0.22, 3.22)
    beam(soot, x, 4.68, 72, 12.44, 0.33, 2)
  }

  // Open-sided platform. Crossing points at both ends remain clear.
  for (let i = -50; i <= 50; i++) box(i % 2 ? oak : 0xa96e47, i * 0.3 - 7, 0.014, 66.1, 0.289, 0.128, 5.1)
  for (let i = -2; i <= 2; i++) {
    const x = i * 6.7 - 7
    for (const d of [-1, 1]) {
      box(oak, x, 2.57, 66 + 1.93 * d, 0.32, 5.2, 0.34)
      obstacle(x, 66 + d * 1.93, 0.36, 0.36)
      for (const k of [-1, 1]) box(bone, x + k * 0.68, 4.22, 66 + d * 1.93, 1.82, 0.12, 0.16, k * 0.78)
    }
    beam(soot, x, 4.75, 66, 0.16, 1.15, 0.18)
    light(0xffdb94, x, 4.06, 66, 0.42, 0.62, 0.42)
    spill(scene, x, 0.097, 66, 9, 7, 0.54)
  }
  for (const d of [-1, 1]) {
    box(jade, -7, 5.48, 66 + 1.51 * d, 30.54, 0.23, 3.34, 0, -0.31 * d)
    box(bone, -7, 4.92, 66 + 3.09 * d, 30.61, 0.15, 0.18)
    label('SOUTH STATION   /   TRACK 7', -7, 4.19, 66 + d * 2.7, 8.8, 1.16, d < 0 ? Math.PI : 0)
  }
  for (const b of [box, beam, light, axle, band, flare]) b.flush()
}
