import * as T from 'three'
import { surface } from './materials.js'

// Arroyo country. The road paint, shoulders and collision-free strips all
// follow the same surveyed centerlines. The station and town supply their own props.
export function buildRange(scene, blocks) {
  let seed = 89171
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const between = (lo, hi) => lo + random() * (hi - lo)
  const { abs, sin, cos, PI, max, hypot } = Math
  const turn = 2 * PI
  const dirt = -0.035
  const routes = []
  function road(width, length, point) {
    const line = []
    for (let i = 0; i <= length; i++) line.push(point(i / length))
    routes.push({ width, line })
  }
  for (const sign of [-1, 1]) {
    road(7.5, 170, (u) => [sign * 42 + 0.35 * sin(u * 17), u * 162 - 98])
    road(7, 196, (u) => [u * 196 - 98, 47 * sign + 0.45 * sin(u * 14)])
    road(5.5, 196, (u) => [u * 196 - 98, 10 * sign + 0.18 * cos(20 * u)])
    road(3.9, 176, (u) => [sign * (76 + 4 * sin(u * 13) - 2 * sin(u * 18)), 176 * u - 88])
    road(3.5, 54, (u) => [sign * (42 + 36 * u), -47 - 32 * u + 2.4 * sin(7 * u)])
    road(3.5, 56, (u) => [sign * (42 + 35 * u), 47 + 34 * u - 5 * sin(u * PI)])
  }
  road(8, 166, (u) => [0, u * 164 - 100])
  road(4, 176, (u) => [176 * u - 88, -77 + 3.2 * sin(u * 15)])
  // Signed approximate distance to the shoulder at 0.5 m intervals.
  const verge = new Float32Array(401 * 401).fill(20)
  const cell = (v) => Math.round((v + 100) * 2)
  const edge = (x, z) => verge[cell(z) * 401 + cell(x)]
  for (const { line, width } of routes) {
    for (const [x, z] of line) {
      for (let i = max(0, cell(x) - 18); i <= 400 && i <= cell(x) + 18; i++) {
        for (let j = max(0, cell(z) - 18); j <= 400 && j <= cell(z) + 18; j++) {
          const d = Math.sqrt((i / 2 - 100 - x) ** 2 + (j / 2 - 100 - z) ** 2) - width / 2
          const k = j * 401 + i
          if (d < verge[k]) verge[k] = d
        }
      }
    }
  }

  // Bake dust, wheel impressions and contact shadows into a single terrain map.
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 2048
  const ctx = canvas.getContext('2d')
  ctx.translate(1024, 1024)
  ctx.scale(8, 8)
  ctx.fillStyle = '#957461'
  ctx.fillRect(-128, -128, 256, 256)
  function patch(x, z, w, h, color) {
    ctx.save()
    ctx.translate(x, z)
    ctx.scale(w, h)
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    grad.addColorStop(0, color)
    grad.addColorStop(1, color.slice(0, 7) + '00')
    ctx.fillStyle = grad
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  for (let i = 0; i < 1100; i++) {
    const s = 1 + 18 * random() ** 3
    patch(between(-116, 116), between(-116, 116), s * 1.8, s, ['#622c1b65', '#4b4d3598', '#fdcd9155'][i % 3])
  }
  ctx.lineJoin = ctx.lineCap = 'round'
  for (const [extra, color] of [
    [4, '#dfab7929'],
    [2, '#c497695c'],
    [0, '#d7b08ddb'],
    [-1.4, '#edc79551'],
  ]) {
    ctx.strokeStyle = color
    for (const { line, width } of routes) {
      ctx.lineWidth = width + extra
      ctx.beginPath()
      for (const [x, z] of line) ctx.lineTo(x, z)
      ctx.stroke()
    }
  }
  for (const { line, width } of routes) {
    for (const offset of width >= 7 ? [-2.4, -0.9, 0.9, 2.4] : [-0.75, 0.75]) {
      for (const [shift, color] of [
        [0.15, '#ffe2b463'],
        [0, '#71462f72'],
      ]) {
        ctx.beginPath()
        line.forEach(([x, z], i) => {
          const [a, b] = line[i + 1] || line[i - 1]
          const r = (offset + shift + 0.13 * sin(i * 0.28) + 0.22 * cos(i * 0.1)) / hypot(a - x, b - z)
          if (i < line.length - 1) ctx.lineTo(x + (b - z) * r, z - (a - x) * r)
        })
        ctx.strokeStyle = color
        ctx.lineWidth = 0.17
        ctx.stroke()
      }
    }
    for (const [x, z] of line) {
      for (let i = 0; i < 12; i++) {
        const r = between(0.18, 0.65) * width,
          a = random() * turn
        ctx.fillStyle = i % 2 ? '#63382942' : '#f8d7a353'
        ctx.fillRect(x + sin(a) * r, z + cos(a) * r, between(0.1, 0.52), between(0.1, 0.35))
      }
    }
  }
  const grade = new T.CanvasTexture(canvas)
  grade.colorSpace = T.SRGBColorSpace
  grade.anisotropy = 4
  grade.channel = 1
  const sand = surface('dirt', 9, 18)
  const land = new T.PlaneGeometry(460, 460, 92, 92)
  const uv = land.attributes.uv
  const uv1 = uv.clone()
  const pos = land.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = -pos.getY(i)
    const rim = max(0, max(abs(x), abs(z)) - 95)
    pos.setZ(i, Math.min(1, rim / 18) * (4 + 2 * cos(x * 0.17) + 2 * sin(z * 0.19) + random() * 1.8))
    uv1.setXY(i, 0.5 + x / 256, 0.5 - z / 256)
    uv.setXY(i, 0.5 + x / 36, 0.5 - z / 72)
  }
  land.setAttribute('uv1', uv1)
  land.computeVertexNormals()
  const ground = new T.Mesh(
    land,
    new T.MeshStandardMaterial({
      map: grade,
      bumpMap: sand,
      bumpScale: 0.23,
      roughness: 0.96,
    }),
  )
  // Match the avenue's four-metre gravel repeat and retain its fine albedo
  // detail even under the diffuse fill light of the night scene.
  ground.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       diffuseColor.rgb *= texture2D(bumpMap, vBumpMapUv).rgb * 1.18;`,
    )
  }
  ground.rotation.x = -PI / 2
  ground.position.y = dirt
  ground.receiveShadow = true
  scene.add(ground)

  // Each rock formation has its own eroded outline and bands of iron-rich stone.
  const vertices = [],
    colors = []
  function ledge(x, z, rx, rz, h, distant) {
    const sides = 12
    const radial = Array.from({ length: sides }, () => between(0.75, 1.1))
    const slope = between(-0.09, 0.09)
    const bands = [
      [0, 1.16, 0x844635],
      [0.26, 0.8, 0xb4603b],
      [0.33, 0.7, 0x844439],
      [0.39, 0.69, 0xdc8751],
      [0.42, 0.64, 0x844139],
      [0.78, 0.56, 0xc06341],
      [0.81, 0.52, 0x783c35],
      [0.92, 0.51, 0xa45536],
      [0.94, 0.54, 0xe59a57],
      [1, 0.49, 0xc57a4e],
      [1, 0, 0xe1a16d],
    ]
    let prev
    for (const [y, r, color] of bands) {
      const ring = radial.map((k, i) => {
        const a = (i / sides) * turn
        return [x + cos(a) * rx * r * k, -0.4 + (y + slope * cos(a) * r) * h, z + sin(a) * rz * r * k]
      })
      if (prev)
        for (let i = 0; i < sides; i++) {
          const j = (i + 1) % sides
          const c = new T.Color(color).multiplyScalar(between(0.81, 1.12))
          if (distant) c.lerp(new T.Color(0x575070), 0.66)
          for (const v of [prev[i], ring[i], prev[j], prev[j], ring[i], ring[j]]) {
            vertices.push(...v)
            colors.push(c.r, c.g, c.b)
          }
        }
      prev = ring
    }
  }
  for (let i = 0; i < 23; i++) {
    const a = ((i + random() * 0.45) * turn) / 23
    const r = between(166, 199)
    ledge(cos(a) * r, sin(a) * r, between(21, 43), between(19, 34), between(21, 55), true)
  }
  for (let i = 0; i < 16; i++) {
    const a = ((i + random() * 0.55) * turn) / 16
    const r = between(119, 130) / max(abs(cos(a)), abs(sin(a)))
    const x = cos(a) * r,
      z = sin(a) * r
    const h = between(15, 41)
    ledge(x, z, 17, 16, h)
    for (const side of [-1, 1]) {
      ledge(x - side * sin(a) * 13, z + side * cos(a) * 13, 6, 8, h * between(0.55, 1.16))
    }
  }
  const stone = new T.BufferGeometry()
  stone.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  stone.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  stone.computeVertexNormals()
  // Cross-bedded sandstone. Map by world height and azimuth to avoid UV
  // seams as the strata wrap around the eroded mesa silhouettes.
  const cliff = new T.MeshLambertMaterial({ vertexColors: true })
  cliff.onBeforeCompile = (shader) => {
    shader.uniforms.strata = { value: surface('dirt') }
    shader.vertexShader =
      'varying vec3 ridge;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n ridge=position;')
    shader.fragmentShader =
      'uniform sampler2D strata; varying vec3 ridge;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec2 uvRock = vec2(atan(ridge.x, ridge.z)*38.,ridge.y*.42+.075*ridge.x);
      float grain = texture2D(strata, uvRock).r + texture2D(strata, ridge.xz*.07).g;
      diffuseColor.rgb *= clamp(.45+grain*.78,.64,1.32);
      diffuseColor.rgb *= .91+.09*sin(ridge.y*4.8+.28*ridge.x+grain*3.);
    `,
      )
  }
  scene.add(new T.Mesh(stone, cliff))

  const transform = new T.Object3D()
  const batches = []
  function batch(geometry, material = new T.MeshLambertMaterial()) {
    const entries = []
    batches.push(() => {
      const mesh = new T.InstancedMesh(geometry, material, entries.length)
      entries.forEach(([matrix, color], i) => {
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, color)
      })
      scene.add(mesh)
    })
    return (x, y, z, w, h, d, color, yaw = 0, tilt = 0) => {
      transform.position.set(x, y, z)
      transform.rotation.set(0, yaw, tilt, 'YXZ')
      transform.scale.set(w, h, d)
      transform.updateMatrix()
      entries.push([transform.matrix.clone(), new T.Color(color).multiplyScalar(between(0.8, 1.12))])
    }
  }
  const rock = batch(new T.DodecahedronGeometry(1))
  const wood = batch(new T.CylinderGeometry(0.63, 1, 1, 7))
  const limb = batch(new T.CylinderGeometry(1, 1, 1, 8))
  const tuft = batch(new T.IcosahedronGeometry(1))
  const gravel = batch(new T.OctahedronGeometry(1))
  const clock = { value: 0 }
  const brush = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
  brush.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = clock
    shader.vertexShader =
      'uniform float windTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
       transformed.x += position.y * position.y * 0.17 *
          sin(windTime * 2.1 + instanceMatrix[3].x * 0.51 + instanceMatrix[3].z * 0.39);`,
      )
  }
  const blades = [],
    shades = []
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      x = 0.34 * sin(a),
      z = 0.34 * cos(a)
    blades.push(
      x - z * 0.18,
      0,
      z + x * 0.18,
      x + z * 0.18,
      0,
      z - x * 0.18,
      x * 2.1,
      between(0.52, 1.15),
      z * 2.1,
    )
    shades.push(0.3, 0.26, 0.21, 0.41, 0.37, 0.29, 1, 1, 1)
  }
  const grass = new T.BufferGeometry()
  grass.setAttribute('position', new T.Float32BufferAttribute(blades, 3))
  grass.setAttribute('color', new T.Float32BufferAttribute(shades, 3))
  grass.computeVertexNormals()
  const bunch = batch(grass, brush)
  function solid(x, z, radius) {
    blocks.push([x - radius, z - radius, x + radius, z + radius])
    patch(x, z, radius * 2.7, radius * 2.3, '#241512dd')
  }
  function pine(x, z, h) {
    const r = h * 0.027
    solid(x, z, r)
    wood(x, h * 0.49, z, r, h, r, 0x80472e)
    patch(x + h * 0.14, z + h * 0.28, h * 0.25, h * 0.45, '#281e20a8')
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4 + x,
        u = i / 16
      const y = h * (0.32 + u * 0.67),
        length = h * (0.22 - 0.16 * u) * between(0.7, 1.1)
      const dx = cos(a) * length,
        dz = -sin(a) * length
      if (i < 9) wood(x + dx * 0.44, y, z + dz * 0.44, r * 0.24, length, r * 0.24, 0x683824, a, -1.42)
      tuft(
        x + dx * 0.64,
        y + length * 0.16,
        z + dz * 0.64,
        length * 0.92,
        h * 0.09,
        length * 0.57,
        i < 5 ? 0x244136 : i < 12 ? 0x315846 : 0x557650,
        a,
        0.25,
      )
    }
  }
  function cactus(x, z, h) {
    const r = 0.06 * h,
      green = 0x56855b,
      yaw = between(0, PI)
    solid(x, z, r)
    limb(x, h / 2 - 0.02, z, r, h, r, green)
    tuft(x, h - 0.02, z, r, r, r, 0x77955d)
    for (const side of [-1, 1]) {
      const a = yaw + (side < 0 ? PI : 0)
      const dx = cos(a) * r * 3,
        dz = -sin(a) * r * 3
      const y = h * between(0.34, 0.58),
        rise = h * between(0.16, 0.32)
      limb(x + dx / 2, y, z + dz / 2, r * 0.65, 3 * r, r * 0.65, green, a, PI / 2)
      limb(x + dx, y + rise / 2, z + dz, r * 0.69, rise, r * 0.69, green)
      for (const height of [y, y + rise]) tuft(x + dx, height, z + dz, r * 0.7, r * 0.7, r * 0.7, green)
      if (random() < 0.44) tuft(x + dx, y + rise + r * 0.72, z + dz, 0.06, 0.075, 0.06, 0xe56946)
    }
  }
  const reserved = (x, z) => (abs(x) < 20 && abs(z) < 40) || (abs(x) < 64 && z >= 63 && z <= 81)
  const wild = (x, z) => abs(x) > 66 || z < -68 || z > 82
  for (let i = 0; i < 760; i++) {
    const x = between(-93, 93),
      z = between(-93, 93)
    if (!wild(x, z) || edge(x, z) < 2.4) continue
    if (blocks.some(([a, b, c, d]) => x > a - 2 && x < c + 2 && z > b - 2 && z < d + 2)) continue
    const v = random()
    if (v < 0.36) {
      const r = between(0.53, 2)
      rock(x, r * 0.22, z, r, r * between(0.6, 1.1), r * 0.91, 0xab7257, x, z)
      solid(x, z, r * 0.8)
    } else if (x < -65 || z < -68) pine(x, z, between(5.5, 13))
    else cactus(x, z, between(1.7, 4.1))
  }
  for (let i = 0; i < 2900; i++) {
    const x = between(-95, 95),
      z = between(-95, 95),
      d = edge(x, z)
    if (reserved(x, z) || d < 0.45 || (!wild(x, z) && d > 1.8)) continue
    const s = between(0.21, 0.58)
    const color = i % 3 ? 0xc19653 : 0x909153
    patch(x, z, s * 1.9, s, '#37231498')
    for (let j = 0; j < 3; j++) {
      bunch(x + j * 0.2, dirt, z + sin(i + j) * 0.21, s, s * between(0.52, 1.1), s, color, i + j)
    }
    if (i % 4 === 0) tuft(x, s * 0.3, z, s, s * 0.74, s * 0.82, 0x76804c, z)
  }
  for (let i = 0; i < 5200; i++) {
    const x = between(-92, 92),
      z = between(-92, 92)
    if (reserved(x, z)) continue
    const s = 0.035 + random() ** 3 * (edge(x, z) > 0 ? 0.18 : 0.055)
    gravel(x, dirt, z, s, s * 0.59, s * 0.81, i % 3 ? 0x926149 : 0x584640, x)
  }
  for (const flush of batches) flush()
  return function updateRange(t, x, z) {
    clock.value = t
  }
}
