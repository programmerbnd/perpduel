import * as T from 'three'
import { finish, spill } from './materials.js'

// North Cut, night shift. The fire is at (-6.6, 0.6, -56.2).
export function buildNorth(scene, blocks) {
  const { sin, cos, PI } = Math
  const obj = new T.Object3D(),
    cube = new T.BoxGeometry()
  const batches = []
  function batch(geometry, material) {
    const list = []
    batches.push(() => {
      const mesh = new T.InstancedMesh(geometry, material, list.length)
      list.forEach(([matrix, tint], i) => {
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, tint)
      })
      mesh.receiveShadow = !material.isMeshBasicMaterial
      scene.add(mesh)
    })
    return (x, y, z, w, h, d, color, roll = 0, yaw = 0, pitch = 0) => {
      obj.position.set(x, y, z)
      obj.rotation.set(pitch, yaw, roll, 'YXZ')
      obj.scale.set(w, h, d)
      obj.updateMatrix()
      list.push([obj.matrix.clone(), new T.Color(color)])
    }
  }
  const beam = batch(cube, finish('wood', 0.46))
  const steel = batch(cube, finish('metal', 0.5))
  const lit = batch(cube, new T.MeshBasicMaterial())
  const rock = batch(new T.DodecahedronGeometry(1), new T.MeshLambertMaterial())
  const drum = batch(new T.CylinderGeometry(1, 1, 1, 14), new T.MeshStandardMaterial())
  const oak = 0x91512c,
    pine = 0xd19250,
    iron = 0x413b3a,
    gold = 0xffc465
  const block = (x, z, w, d) => blocks.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2])
  function lantern(x, y, z) {
    lit(x, y, z, 0.18, 0.27, 0.18, 0xffda88)
    for (const k of [-1, 1]) {
      steel(x, y + k * 0.15, z, 0.25, 0.05, 0.25, iron)
      steel(x + k * 0.09, y, z + 0.09, 0.018, 0.29, 0.018, iron)
    }
    steel(x, y + 0.21, z, 0.13, 0.09, 0.13, iron)
  }
  function crate(x, z, y = 0) {
    beam(x, y + 0.38, z, 1, 0.76, 0.78, oak)
    for (const k of [-1, 1]) {
      beam(x + k * 0.46, y + 0.38, z, 0.11, 0.78, 0.85, pine)
      beam(x, y + 0.38 + k * 0.33, z, 1, 0.1, 0.85, pine)
      for (const j of [-1, 1]) steel(x + k * 0.46, y + 0.38 + j * 0.33, z + 0.43, 0.035, 0.035, 0.03, iron)
    }
    beam(x, y + 0.38, z + 0.409, 0.98, 0.09, 0.04, pine, 0.56)
    if (!y) block(x, z, 1, 0.8)
  }
  // Oilcloth wall tents. A hand-painted lantern falloff shines through stitched panels.
  const cloth = document.createElement('canvas')
  cloth.width = 512
  cloth.height = 384
  const ctx = cloth.getContext('2d')
  const glow = ctx.createRadialGradient(221, 240, 2, 221, 240, 317)
  for (const [stop, color] of [
    [0, '#ffdc87'],
    [0.35, '#e78c3a'],
    [0.78, '#87442b'],
    [1, '#412d2c'],
  ])
    glow.addColorStop(stop, color)
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 512, 384)
  for (let i = 0; i < 512; i += 4) {
    ctx.fillStyle = i % 128 ? '#320e0516' : '#320e0566'
    ctx.fillRect(i, 0, i % 128 ? 1 : 6, 384)
  }
  ctx.fillStyle = '#35160877'
  ctx.fillRect(0, 371, 512, 13)
  ctx.fillRect(0, 0, 512, 14)
  const clothMap = new T.CanvasTexture(cloth)
  clothMap.colorSpace = T.SRGBColorSpace
  const canvas = batch(cube, new T.MeshBasicMaterial({ map: clothMap }))
  for (const [x, z] of [
    [-6.9, -62],
    [-13, -60.7],
    [-18.1, -63.8],
  ]) {
    block(x, z, 4, 4.3)
    spill(scene, x, 0.01, z + 2.3, 5.2, 4.4, 0.45)
    beam(x, 3.04, z, 0.16, 0.16, 5, oak)
    for (const k of [-1, 1]) {
      canvas(x + k, 1.48, z, 0.055, 3.66, 4.48, 0xffe6c6, k * 0.59)
      beam(x, 1.48, z + k * 2.25, 0.11, 3.05, 0.11, oak)
      beam(x + k * 2, 0.06, z, 0.14, 0.17, 4.6, oak)
      for (const j of [-1, 1]) {
        const face = z + j * 2.18
        beam(x + k, 1.48, face, 0.09, 3.66, 0.1, pine, k * 0.59)
        for (let i = 0; i < 22; i++) {
          const w = 1.94 * (1 - i / 22),
            gap = j > 0 ? Math.max(0, 0.69 - i * 0.045) : 0
          const light = 1 - Math.abs(i - 8) / 15
          const amber = new T.Color(0x743c26).lerp(new T.Color(0xfca64e), light * light)
          lit(x + (k * (w + gap)) / 2, i * 0.134 + 0.06, face, w - gap, 0.14, 0.04, amber)
        }
      }
    }
    lantern(x, 1.97, z + 2.42)
    drum(x - 0.6, 2.45, z - 1.15, 0.09, 2.18, 0.09, iron)
    drum(x - 0.6, 3.56, z - 1.15, 0.16, 0.05, 0.16, iron)
  }
  crate(-10.2, -57.6)
  crate(-11.29, -57.6)
  crate(-10.65, -57.6, 0.78)
  lantern(-11.35, 0.96, -57.6)
  for (const x of [-14, -15, -16]) {
    block(x, -56, 0.74, 0.74)
    drum(x, 0.53, -56, 0.39, 1.08, 0.39, oak)
    for (const y of [0.08, 0.33, 0.77, 1.04]) drum(x, y, -56, 0.406, 0.05, 0.406, iron)
  }

  // Cable headframe and the trestle carrying ore down to the sorting bins.
  const hx = 7.6,
    hz = -61
  block(hx, hz, 4.5, 4.4)
  block(14.5, hz, 9.5, 2.6)
  for (const k of [-1, 1]) {
    for (const j of [-1, 1]) {
      beam(hx + k * 1.6, 4.24, hz + j * 1.57, 0.43, 8.86, 0.43, oak, k * 0.14, 0, -j * 0.14)
      for (let i = 0; i < 3; i++) {
        const r = 1.95 - i * 0.36,
          y = 1.33 + i * 2.59
        beam(
          hx,
          y,
          hz + k * r,
          0.18,
          Math.hypot(r * 2, 2.5),
          0.18,
          pine,
          j * Math.atan2(r * 2, 2.5),
          0,
          -k * 0.14,
        )
      }
    }
    for (let i = 0; i <= 3; i++) {
      const r = 2.25 - i * 0.36,
        y = 0.1 + i * 2.59
      beam(hx, y, hz + k * r, r * 2 + 0.7, 0.29, 0.3, pine)
      beam(hx + k * r, y, hz, 0.3, 0.29, r * 2 + 0.7, oak)
      for (const j of [-1, 1]) steel(hx + j * r, y, hz + k * (r + 0.17), 0.19, 0.19, 0.06, iron)
    }
    beam(hx + k * 1.04, 9.42, hz, 2.45, 0.19, 3.7, 0x9d4628, -k * 0.42)
    lantern(hx + k * 1.18, 8.22, hz + 1.33)
    steel(hx + k * 0.67, 4.35, hz + 1.64, 0.035, 8.68, 0.035, iron)
    steel(hx + 6.4, 2.89, hz + k * 0.6, 11.4, 0.13, 0.12, iron)
  }
  for (let i = 0; i < 37; i++) {
    const x = 8.36 + i * 0.308
    beam(x, 2.72, hz, 0.29, 0.2, 2.56, pine)
    if (i % 9 === 0)
      for (const k of [-1, 1]) {
        beam(x, 1.32, hz + k, 0.25, 2.74, 0.25, oak)
        if (i < 36) beam(x + 1.39, 1.35, hz + k, 0.15, 3.75, 0.16, pine, 0.84)
      }
  }
  for (const x of [12, 16]) {
    beam(x, 3.7, hz, 2.22, 1, 1.58, oak)
    for (const k of [-1, 1]) {
      steel(x, 3.7 + k * 0.42, hz, 2.31, 0.14, 1.64, iron)
      drum(x + k * 0.72, 3.15, hz, 0.27, 1.7, 0.27, iron, 0, 0, PI / 2)
    }
    for (let i = 0; i < 21; i++)
      rock(
        x + sin(i) * 0.74,
        4.2 + 0.09 * cos(i * 5),
        hz + cos(i * 3) * 0.55,
        0.29,
        0.25,
        0.29,
        i % 5 ? 0x4c4946 : 0xe7a735,
        i,
      )
  }
  const wheel = new T.Group()
  wheel.position.set(hx, 8.63, hz + 1.64)
  const ironMat = new T.MeshStandardMaterial({ color: 0x7d5037 })
  wheel.add(new T.Mesh(new T.TorusGeometry(0.67, 0.081, 7, 32), ironMat))
  for (let i = 0; i < 4; i++) {
    const bar = new T.Mesh(cube, ironMat)
    bar.scale.set(1.33, 0.07, 0.09)
    bar.rotation.z = (i * PI) / 4
    wheel.add(bar)
  }
  scene.add(wheel)
  const sign = document.createElement('canvas')
  sign.width = 768
  sign.height = 200
  const g = sign.getContext('2d')
  g.fillStyle = '#44221a'
  g.fillRect(0, 0, 768, 200)
  g.strokeStyle = g.fillStyle = '#f9c87a'
  g.lineWidth = 5
  g.strokeRect(9, 9, 750, 182)
  g.textAlign = 'center'
  g.font = '92px Rye, Georgia, serif'
  g.fillText('NORTH CUT', 384, 111, 692)
  g.font = 'bold 34px monospace'
  g.fillText('★  ORE & ASSAY  •  SHAFT 07  ★', 384, 163)
  const map = new T.CanvasTexture(sign)
  map.colorSpace = T.SRGBColorSpace
  const plaque = new T.Mesh(new T.PlaneGeometry(4.4, 1.15), new T.MeshBasicMaterial({ map }))
  plaque.position.set(hx, 5.4, hz + 1.88)
  beam(hx, 5.4, hz + 1.78, 4.56, 1.26, 0.17, oak)
  scene.add(plaque)
  crate(6, -57.3)
  crate(7.1, -57.6)
  lantern(6, 0.95, -57.3)
  const fx = -6.6,
    fz = -56.2
  block(fx, fz, 1.55, 1.55)
  const pool = spill(scene, fx, 0.016, fz, 6, 5, 0.7)
  for (let i = 0; i < 16; i++) {
    const a = (i * PI) / 8
    rock(fx + 0.75 * cos(a), 0.1, fz + 0.75 * sin(a), 0.2, 0.18 + 0.05 * sin(i), 0.21, 0x856353, i)
    lit(fx + cos(i) * 0.39, 0.11, fz + sin(i * 4) * 0.31, 0.14, 0.11, 0.15, 0xff4b11, i)
    if (i < 5) drum(fx, 0.18, fz, 0.1, 1.19, 0.1, 0x482615, 1.4, i)
  }
  for (const flush of batches) flush()
  const fire = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial(), 74)
  fire.frustumCulled = false
  for (let i = 0; i < fire.count; i++) fire.setColorAt(i, new T.Color([0xff5114, 0xffac20, 0xffed86][i % 3]))
  scene.add(fire)
  function animate(t, x, z) {
    wheel.rotation.z = 2.3 * sin(t * 0.62)
    pool.material.opacity = 0.61 + 0.08 * sin(t * 13) + 0.07 * sin(t * 7.4)
    for (let i = 0; i < fire.count; i++) {
      if (i < 17) {
        const h = 0.42 + 0.13 * sin(t * 13 + i) + 0.08 * cos(i * 4 + t * 9)
        obj.position.set(fx + 0.29 * sin(i), 0.14 + h * 0.77, fz + 0.28 * cos(i * 3))
        obj.scale.set(0.14, h, 0.16)
      } else {
        const u = (t * (0.32 + (i % 7) * 0.053) + i * 0.618) % 1
        obj.position.set(fx + 0.35 * sin(i + u * 6) + u ** 2, 0.4 + u * 2.45, fz + 0.34 * cos(i + u * 5))
        obj.scale.setScalar(0.026 * (1 - u))
      }
      obj.rotation.set(0, i, 0.23 * sin(t * 9 + i))
      obj.updateMatrix()
      fire.setMatrixAt(i, obj.matrix)
    }
    fire.instanceMatrix.needsUpdate = true
  }
  animate(0)
  return animate
}
