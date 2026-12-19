import * as T from 'three'
// Original quarter horse with separate shoulder, knee and pastern pivots.
const { sin, cos, PI } = Math
const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.77, side: T.DoubleSide })
const models = new Map()
function sculpt(tone) {
  const root = new T.Group(),
    pieces = new Map()
  function joint(name, parent = root, x = 0, y = 0, z = 0) {
    const g = new T.Group()
    g.name = name
    parent.add(g)
    g.position.set(x, y, z)
    pieces.set(g, { pos: [], colors: [], faces: [] })
    return g
  }
  const trunk = joint('trunk')
  const neck = joint('neck', trunk, 0, 1.32, -0.56)
  const tail = joint('tail', trunk, 0, 1.42, 0.935)
  let host = trunk,
    seed = 12457
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const coat = 121 * tone,
    hair = 37 * tone
  const shade =
    tone > 1.2
      ? [1.22, 1.12, 0.92]
      : tone > 1.1
        ? [1.56, 0.92, 0.44]
        : tone < 0.7
          ? [0.58, 0.66, 0.84]
          : [1.55, 0.61, 0.29]
  let blanket = false
  function push(x, y, z, v) {
    const tint = v > 160 ? [1.2, 0.96, 0.61] : blanket ? [0.43, 1.69, 1.66] : v < 56 ? [1, 0.59, 0.43] : shade
    const data = pieces.get(host)
    v = (v / 255) ** 2.2
    data.pos.push(x - host.position.x, y - host.position.y, z - host.position.z)
    data.colors.push(v * tint[0], v * tint[1], v * tint[2])
  }
  function append(g, v) {
    const d = pieces.get(host),
      base = d.pos.length / 3
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) push(p.getX(i), p.getY(i), p.getZ(i), v)
    if (g.index) for (const i of g.index.array) d.faces.push(base + i)
    else for (let i = 0; i < p.count; i++) d.faces.push(base + i)
  }
  function bulb(x, y, z, w, h, d, v, rx = 0, rz = 0) {
    append(new T.SphereGeometry(1, 12, 9).scale(w, h, d).rotateX(rx).rotateZ(rz).translate(x, y, z), v)
  }
  function line(v, r, ...points) {
    append(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(points.map((a) => new T.Vector3(...a))),
        Math.max(6, points.length * 3),
        r,
        5,
        false,
      ),
      v,
    )
  }
  // Smooth cross sections in either the horizontal or vertical plane.
  function shape(v, rings, alongZ = false, off = 0, n = 20) {
    const data = pieces.get(host)
    const curve = rings.map(([a, b]) => new T.Vector3(a, b, 0))
    const center = new T.CatmullRomCurve3(curve)
    const size = new T.CatmullRomCurve3(rings.map(([, , w, d]) => new T.Vector3(w, d, 0)))
    const steps = 3 * (rings.length - 1)
    for (let k = 0; k <= steps; k++) {
      let { x: a, y: b } = center.getPoint(k / steps),
        { x: w, y: d } = size.getPoint(k / steps)
      const base = data.pos.length / 3
      for (let i = 0; i < n; i++) {
        const angle = (i * 2 * PI) / n
        const c = b + sin(angle) * d
        push(
          off + w * cos(angle),
          alongZ ? c : a,
          alongZ ? a : c,
          v * (1 + 0.08 * sin(angle) + (rand() - 0.5) * 0.066),
        )
        if (k) {
          let f = base + i,
            s = base + ((i + 1) % n)
          if (alongZ) data.faces.push(f - n, s - n, f, s - n, s, f)
          else data.faces.push(f - n, f, s - n, s - n, f, s)
        }
      }
    }
  }
  shape(
    coat,
    [
      [-0.94, 1.17, 0.001, 0.001],
      [-0.85, 1.15, 0.233, 0.25],
      [-0.6, 1.17, 0.341, 0.4],
      [-0.3, 1.15, 0.35, 0.394],
      [0, 1.12, 0.394, 0.404],
      [0.35, 1.15, 0.332, 0.36],
      [0.68, 1.19, 0.373, 0.4],
      [0.89, 1.17, 0.246, 0.32],
      [1.01, 1.21, 0.001, 0.001],
    ],
    true,
  )
  host = neck
  shape(coat * 1.04, [
    [1.05, -0.62, 0.05, 0.1],
    [1.23, -0.635, 0.259, 0.27],
    [1.47, -0.686, 0.247, 0.303],
    [1.71, -0.808, 0.195, 0.281],
    [1.96, -0.944, 0.158, 0.219],
    [2.111, -1.12, 0.141, 0.177],
    [2.16, -1.19, 0.068, 0.073],
    [2.18, -1.2, 0.005, 0.001],
  ])
  for (let i = 0; i < 42; i++) {
    const t = i / 42,
      x = 0.12 + 0.1 * (1 - t),
      z = -0.324 - 0.54 * t - 0.23 * t * t,
      y = 1.45 + 1.23 * t - 0.49 * t * t
    const l = 0.18 + rand() * 0.23
    line(
      hair + rand() * 18,
      0.016,
      [0, y, z],
      [0.09, y + 0.018, z + 0.016],
      [x, y - l * 0.4, z + 0.09],
      [x + 0.047, y - l, z + 0.133 + rand() * 0.06],
    )
  }
  // Jaw, forehead, muzzle, nostrils, blaze.
  shape(
    coat * 1.05,
    [
      [-1.76, 1.627, 0.001, 0.001],
      [-1.707, 1.647, 0.102, 0.091],
      [-1.607, 1.665, 0.109, 0.137],
      [-1.513, 1.765, 0.1, 0.119],
      [-1.37, 1.9, 0.151, 0.199],
      [-1.24, 1.974, 0.175, 0.223],
      [-1.155, 1.969, 0.149, 0.188],
      [-1.04, 1.98, 0.001, 0.001],
    ],
    true,
  )
  bulb(0, 1.643, -1.652, 0.118, 0.108, 0.12, coat * 0.72)
  bulb(0, 1.572, -1.621, 0.09, 0.057, 0.105, coat * 0.75)
  line(
    212,
    0.025,
    [0, 2.115, -1.34],
    [0, 2, -1.444],
    [0, 1.877, -1.527],
    [0, 1.824, -1.594],
    [0, 1.761, -1.66],
  )
  for (const s of [-1, 1]) {
    const X = (d) => d * s
    bulb(X(0.084), 1.674, -1.728, 0.032, 0.022, 0.029, 18, -0.41)
    line(21, 0.007, [0, 1.589, -1.751], [X(0.08), 1.594, -1.72], [X(0.12), 1.586, -1.62])
    bulb(X(0.142), 2.012, -1.369, 0.022, 0.029, 0.036, 15)
    bulb(X(0.161), 2.021, -1.375, 0.008, 0.008, 0.008, 248)
    bulb(X(0.146), 2.053, -1.347, 0.021, 0.025, 0.067, coat * 1.18, -0.35)
    bulb(X(0.092), 2.219, -1.222, 0.043, 0.14, 0.048, coat, -0.31, -s * 0.26)
    bulb(X(0.096), 2.255, -1.265, 0.024, 0.084, 0.023, hair, -0.28, -s * 0.26)
    // crownpiece, cheek, noseband and bit
    line(
      28,
      0.018,
      [0, 2.169, -1.18],
      [X(0.162), 2.045, -1.244],
      [X(0.179), 1.934, -1.322],
      [X(0.129), 1.706, -1.569],
      [X(0.108), 1.586, -1.61],
    )
    line(
      40,
      0.018,
      [0, 1.856, -1.563],
      [X(0.107), 1.773, -1.531],
      [X(0.125), 1.68, -1.557],
      [0, 1.584, -1.532],
    )
    line(49, 0.018, [0, 2.115, -1.345], [X(0.133), 2.106, -1.287], [X(0.165), 2.045, -1.244])
    for (const [x, y, z] of [
      [0.171, 2.037, -1.254],
      [0.182, 1.937, -1.316],
      [0.137, 1.709, -1.567],
    ])
      bulb(X(x), y, z, 0.013, 0.023, 0.023, 201)
    append(new T.TorusGeometry(0.049, 0.008, 5, 18).rotateY(PI / 2).translate(X(0.123), 1.619, -1.572), 193)
    line(
      31,
      0.009,
      [X(0.125), 1.618, -1.538],
      [X(0.297), 1.406, -1.152],
      [X(0.336), 1.429, -0.579],
      [X(0.135), 1.65, -0.281],
    )
  }
  host = trunk
  // Woven saddlecloth follows the curve of the ribs.
  for (const s of [-1, 1]) {
    blanket = true
    const cloth = (x, y, z) => [s * x, y, z]
    for (let i = 0; i < 39; i++) {
      const z = -0.384 + i * 0.022
      line(
        i % 31 === 5 ? 207 : i % 31 === 3 ? 125 : 61,
        0.016,
        cloth(0, 1.532, z),
        cloth(0.283, 1.414, z),
        cloth(0.393, 1.238, z),
        cloth(0.409, 1.028, z),
      )
    }
    for (let j = 0; j < 3; j++)
      line(
        j === 1 ? 29 : 179,
        0.014,
        cloth(0.419, 1.04 + j * 0.03, -0.381),
        cloth(0.426, 1.04 + j * 0.03, 0),
        cloth(0.419, 1.04 + j * 0.03, 0.45),
      )
    for (let i = 0; i < 8; i++) {
      let z = 0.399 - i * 0.029
      line(
        169,
        0.006,
        cloth(0.398, 1.047, z),
        cloth(0.413, 1.016, z),
        cloth(0.422, 0.946 + rand() * 0.025, z),
      )
    }
    blanket = false
    bulb(s * 0.365, 1.295, 0.002, 0.085, 0.169, 0.275, 44, 0, s * 0.43)
    line(
      39,
      0.038,
      cloth(0.266, 1.375, -0.194),
      cloth(0.426, 1.164, -0.194),
      cloth(0.335, 0.908, -0.194),
      cloth(0, 0.721, -0.194),
    )
    line(33, 0.024, cloth(0.38, 1.31, -0.058), cloth(0.463, 1.091, -0.069), cloth(0.47, 0.837, -0.124))
    line(
      162,
      0.014,
      cloth(0.47, 0.844, -0.124),
      cloth(0.47, 0.747, -0.212),
      cloth(0.47, 0.662, -0.19),
      cloth(0.47, 0.662, -0.062),
      cloth(0.47, 0.747, -0.039),
      cloth(0.47, 0.844, -0.124),
    )
    for (let i = 0; i < 8; i++) bulb(0.44 * s, 1.3, -0.175 + i * 0.05, 0.016, 0.015, 0.015, 165)
  }
  bulb(0, 1.519, 0, 0.318, 0.077, 0.39, 34)
  bulb(0, 1.612, 0.296, 0.309, 0.145, 0.088, 38, 0.27)
  bulb(0, 1.59, -0.259, 0.236, 0.125, 0.087, 50)
  line(43, 0.036, [0, 1.62, -0.266], [0, 1.722, -0.269], [0, 1.767, -0.297])
  bulb(0, 1.758, -0.294, 0.067, 0.03, 0.068, 168)
  host = tail
  shape(hair, [
    [0.22, 1.173, 0.001, 0.005],
    [0.55, 1.198, 0.095, 0.067],
    [0.93, 1.141, 0.083, 0.068],
    [1.31, 1.063, 0.104, 0.085],
    [1.471, 0.873, 0.056, 0.035],
  ])
  for (let i = 0; i < 21; i++) {
    let x = (rand() - 0.5) * 0.16
    line(
      hair + rand() * 12,
      0.014,
      [x, 1.446, 0.93],
      [x, 1.32, 1.108],
      [x, 0.788, 1.18 + rand() * 0.08],
      [x * 1.54, 0.189 + rand() * 0.26, 1.14 + rand() * 0.13],
    )
  }
  for (let i = 0; i < 4; i++) {
    const x = i % 2 ? 0.206 : -0.206,
      back = i > 1,
      z = back ? 0.66 : -0.645
    host = joint('leg' + i, trunk, x, 1.208, z)
    const k = back ? 0.101 : 0.021
    shape(
      coat,
      [
        [0.478, z + k, 0.056, 0.061],
        [0.594, z + k, 0.077, 0.089],
        [0.729, z + (back ? -0.028 : 0.036), 0.086, 0.115],
        [0.967, z + (back ? -0.092 : 0), 0.133, 0.221],
        [1.215, z, 0.155, 0.257],
        [1.399, z, 0.099, 0.167],
        [1.471, z, 0.001, 0.001],
      ],
      false,
      x,
      14,
    )
    host = joint('knee' + i, host, 0, -0.67, k)
    // below knee, local to upper leg
    host.position.set(x, 0.538, z + k)
    shape(
      coat * 0.69,
      [
        [0.133, z - 0.01, 0.049, 0.059],
        [0.203, z + 0.03, 0.062, 0.067],
        [0.3, z + 0.031, 0.044, 0.052],
        [0.476, z + k, 0.052, 0.06],
        [0.55, z + k, 0.069, 0.069],
        [0.62, z + k, 0.001, 0.001],
      ],
      false,
      x,
      12,
    )
    shape(
      i % 3 === 0 ? 197 : coat * 0.61,
      [
        [0.06, z - 0.04, 0.062, 0.071],
        [0.109, z - 0.015, 0.062, 0.082],
        [0.2, z + 0.027, 0.064, 0.067],
        [0.237, z + 0.029, 0.051, 0.059],
      ],
      false,
      x,
      12,
    )
    shape(
      42,
      [
        [0.008, z - 0.057, 0.081, 0.103],
        [0.048, z - 0.05, 0.077, 0.094],
        [0.103, z - 0.021, 0.063, 0.074],
      ],
      false,
      x,
      12,
    )
    host.position.set(0, -0.67, k)
  }
  for (const [part, { pos, colors, faces }] of pieces) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.setIndex(faces)
    g.computeVertexNormals()
    const m = new T.Mesh(g, material)
    m.castShadow = m.receiveShadow = true
    part.add(m)
  }
  return root
}
let serial = 0
export function mount(tone = 1) {
  if (!models.has(tone)) models.set(tone, sculpt(tone))
  const root = models.get(tone).clone()
  const part = (n) => root.getObjectByName(n)
  const legs = Array.from({ length: 4 }, (_, i) => part('leg' + i)),
    knees = legs.map((_, i) => part('knee' + i))
  const trunk = part('trunk'),
    neck = part('neck'),
    tail = part('tail'),
    offset = serial++ * 3.17
  function pose(t, speed) {
    speed = T.MathUtils.clamp(speed, 0, 1)
    const idle = t + offset,
      phase = t * 8,
      rest = 1 - speed,
      scan = Math.max(0, sin(0.47 * idle)) ** 6,
      flick = Math.max(0, cos(0.91 * idle)) ** 12
    trunk.position.y = 0.065 * speed * Math.abs(sin(phase))
    trunk.rotation.x = 0.026 * sin(phase * 2 - 0.35) * speed
    trunk.rotation.z = 0.011 * cos(phase) * speed
    neck.rotation.x =
      0.028 * sin(idle * 1.7) +
      0.062 * speed * sin(2 * phase - 0.8) -
      0.39 * scan * rest +
      0.054 * flick * rest * sin(12 * idle)
    neck.rotation.y = (0.092 * sin(idle * 0.75) + 0.125 * scan) * rest
    neck.rotation.z = rest * (0.04 * sin(idle * 0.82) + 0.068 * flick * sin(13 * idle))
    trunk.scale.x = 1 + 0.009 * sin(2.16 * idle)
    tail.rotation.z = 0.126 * sin(idle * 2.8) + 0.236 * sin(idle * 5.2) * Math.pow(Math.max(0, sin(idle)), 6)
    tail.rotation.x = -0.293 * speed + 0.045 * sin(idle * 3.2) - 0.12 * flick
    for (let i = 0; i < 4; i++) {
      // Diagonal trot. Fore knees tuck back, rear hocks fold forward.
      // Lift during the forward swing, with the hind pair trailing slightly.
      const p = phase + (i === 1 || i === 2 ? PI : 0) - (i > 1 ? 0.12 : 0)
      const lift = Math.max(0, cos(p))
      const bend = lift * speed * (i > 1 ? 0.71 : -0.91)
      legs[i].rotation.x = sin(p) * 0.47 * speed - bend * 0.46
      knees[i].rotation.x = bend
      // Extend the supporting leg to meet the road as the saddle rises.
      const stance = 1 - lift
      legs[i].scale.y = 1 + stance * (0.055 * speed * Math.abs(sin(phase)) + 0.107 * (speed * sin(p)) ** 2)
    }
  }
  pose(0, 0)
  return {
    root,
    pose,
    get bounce() {
      return trunk.position.y
    },
  }
}
