import * as T from 'three'

export const pets = ['None', 'Armadillo', 'Ghost', 'Raccoon', 'Crow']
const cube = new T.BoxGeometry(),
  palette = new T.MeshLambertMaterial({ vertexColors: true })
const library = new Map(),
  black = 0x17161b,
  ash = 0xa8a5a2,
  snow = 0xfff8e9,
  gray = 0x666369,
  dark = 0x353337,
  sides = [-1, 1]
// Bake all of each rigid part's cuboids into a shared paint-by-vertex mesh.
function part(parent, key, x, y, z, paint) {
  if (!library.has(key)) {
    const p = [],
      n = [],
      c = [],
      ix = [],
      color = new T.Color()
    paint((shade, X, Y, Z, w, h, d) => {
      color.setHex(shade)
      const start = p.length / 3,
        { position: v, normal: m } = cube.attributes
      for (let k = 0; k < v.count; k++) {
        p.push(X + w * v.getX(k), Y + h * v.getY(k), Z + d * v.getZ(k))
        n.push(m.getX(k), m.getY(k), m.getZ(k))
        c.push(color.r, color.g, color.b)
      }
      for (const j of cube.index.array) ix.push(j + start)
    })
    const g = new T.BufferGeometry()
    for (const [id, data] of [
      ['position', p],
      ['normal', n],
      ['color', c],
    ])
      g.setAttribute(id, new T.Float32BufferAttribute(data, 3))
    g.setIndex(ix)
    library.set(key, g)
  }
  const m = new T.Mesh(library.get(key), palette)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
export function makePet(type = 0) {
  const root = new T.Group()
  if (!Number.isInteger(type) || type < 1 || type >= pets.length) return { root, update() {} }
  root.name = pets[type]
  const shell = type === 1,
    ghost = type === 2,
    coon = type === 3,
    bird = type === 4
  const height = ghost ? 0.406 : bird ? 0.297 : 0.251
  const body = part(root, type + 'b', 0, height, 0, (b) => {
    if (shell) {
      b(gray, 0, -0.041, 0, 0.454, 0.274, 0.662)
      for (let j = -3; j <= 3; j++) {
        const r = 0.235 - 0.011 * j * j
        b(j % 2 ? ash : 0x888381, 0, 0.023, j * 0.09, r * 2 + 0.043, r * 1.52, 0.082)
        b(j % 2 ? 0xc9c4be : ash, 0, r * 0.79, j * 0.09, r * 1.62, 0.071, 0.08)
      }
    } else if (ghost) {
      b(snow, 0, -0.055, 0, 0.414, 0.357, 0.351)
      b(0xe0ded8, 0, -0.215, 0, 0.449, 0.097, 0.366)
      for (let j = -2; j <= 2; j++) b(snow, j * 0.088, -0.253, 0, 0.076, j % 2 ? 0.112 : 0.056, 0.37)
    } else if (coon) {
      b(gray, 0, 0, 0, 0.404, 0.331, 0.506)
      b(ash, 0, -0.077, 0.021, 0.349, 0.21, 0.532)
      b(dark, 0, 0.071, 0, 0.317, 0.217, 0.53)
    } else {
      b(black, 0, 0, 0, 0.317, 0.362, 0.328)
      b(dark, 0, -0.015, -0.117, 0.235, 0.223, 0.133)
      b(ash, 0, 0.061, -0.164, 0.217, 0.066, 0.074)
    }
  })
  const head = part(
    body,
    type + 'h',
    0,
    shell ? 0.067 : ghost ? 0.055 : 0.166,
    bird ? -0.074 : ghost ? 0 : -0.242,
    (b) => {
      const tone = shell ? 0xbcb3a8 : ghost ? snow : bird ? black : ash
      b(tone, 0, 0, 0, 0.44, 0.337, 0.36)
      for (const s of sides) {
        if (coon || shell) {
          b(shell ? gray : black, s * 0.151, 0.189, 0, 0.104, shell ? 0.188 : 0.12, 0.091)
          b(shell ? ash : 0xbebab4, s * 0.151, 0.196, -0.049, 0.059, shell ? 0.124 : 0.067, 0.016)
        }
        if (coon) b(black, s * 0.126, 0.005, -0.184, 0.189, 0.107, 0.041)
        if (coon || bird) b(snow, s * 0.108, 0.012, -0.204, 0.089, 0.092, 0.021)
        b(0x09090c, s * 0.108, 0.006, -0.216, 0.061, 0.084, 0.014)
        b(snow, s * 0.108 + 0.012, 0.025, -0.225, 0.022, 0.022, 0.007)
        if (ghost || shell) b(ash, s * 0.163, -0.062, -0.186, 0.052, 0.027, 0.015)
      }
      if (ghost) {
        b(black, 0, -0.059, -0.185, 0.052, 0.038, 0.019)
        b(dark, 0, 0.16, 0, 0.589, 0.048, 0.481)
        b(black, 0, 0.22, 0, 0.329, 0.148, 0.28)
        b(ash, 0, 0.208, 0, 0.338, 0.042, 0.293)
        for (const s of sides) b(dark, s * 0.282, 0.2, 0, 0.057, 0.069, 0.372)
        b(snow, 0, 0.207, -0.152, 0.059, 0.05, 0.022)
      } else if (bird) {
        b(ash, 0, -0.067, -0.235, 0.148, 0.064, 0.14)
        b(gray, 0, -0.11, -0.214, 0.123, 0.033, 0.095)
        b(dark, 0.028, 0.176, 0.025, 0.105, 0.071, 0.167)
        b(black, 0.064, 0.218, 0.08, 0.06, 0.029, 0.075)
      } else {
        b(snow, 0, -0.078, -0.21, 0.167, 0.094, shell ? 0.198 : 0.1)
        b(black, 0, -0.057, shell ? -0.313 : -0.267, 0.081, 0.055, 0.051)
        b(0xeee9db, 0, -0.153, 0, 0.316, 0.049, 0.294)
      }
    },
  )
  const tail = ghost
    ? null
    : part(body, type + 't', 0, 0.005, bird ? 0.143 : 0.243, (b) => {
        const len = bird ? 3 : 6
        for (let j = 0; j < len; j++) {
          const r = coon ? 0.175 + Math.sin(j * 0.61) * 0.071 : shell ? 0.134 - j * 0.018 : 0.152
          b(
            coon ? (j % 2 ? black : ash) : bird ? black : gray,
            0,
            j * (coon ? 0.056 : -0.019),
            0.06 + j * 0.072,
            r,
            bird ? 0.052 : r,
            0.088,
          )
        }
      })
  const limbs = [],
    wings = []
  for (const s of sides) {
    if (bird || ghost)
      wings.push(
        part(body, type + 'w', s * 0.181, 0.076, 0, (b) => {
          b(ghost ? snow : dark, 0, -0.084, 0, 0.117, 0.186, 0.205)
          if (bird)
            for (let j = 0; j < 3; j++)
              b(black, 0, -0.141 - j * 0.029, -0.065 + j * 0.073, 0.107, 0.167, 0.062)
        }),
      )
    if (!ghost)
      for (const side of bird ? [0] : sides) {
        const leg = part(
          root,
          bird ? 'talon' : 'paw',
          s * (bird ? 0.086 : 0.149),
          0.149,
          side * 0.153,
          (b) => {
            b(bird ? gray : dark, 0, -0.06, 0, 0.068, 0.131, 0.083)
            b(bird ? ash : black, 0, -0.12, -0.036, 0.107, 0.058, 0.142)
            b(ash, 0, -0.112, -0.105, 0.071, 0.026, 0.018)
          },
        )
        limbs.push([leg, side ? s * side : s])
      }
  }
  let then = null,
    phase = 0
  function update(t, speed = 0) {
    const run = Math.max(0, Math.min(1, speed))
    if (then !== null) phase += Math.max(0, Math.min(t - then, 0.16)) * (9 + run * 7)
    then = t
    const hop = (bird ? 0.087 : 0.043) * run * Math.abs(Math.sin(phase))
    body.position.y = height + hop + Math.sin(t * (ghost ? 3.4 : 4)) * (ghost ? 0.043 : 0.008)
    body.rotation.z = Math.sin(t * 3 + type) * 0.048 + run * 0.061 * Math.sin(phase)
    head.rotation.y = 0.25 * Math.sin(t * 1.65 + type) * (1 - run)
    head.rotation.x = 0.059 * Math.sin(t * 3.22) + hop
    head.rotation.z = 0.119 * Math.pow(Math.max(0, Math.sin(t * 1.78)), 5) * (1 - run)
    if (tail) {
      tail.rotation.y = (coon ? 0.47 : 0.23) * Math.sin(t * 3.93)
      tail.rotation.x = 0.135 * Math.sin(t * 4.8)
    }
    for (const [leg, s] of limbs) {
      leg.rotation.x = 0.71 * run * s * Math.sin(phase)
      leg.position.y = 0.149 + Math.max(0, s * Math.cos(phase)) * run * 0.052 + (bird ? hop : 0)
    }
    wings.forEach(
      (w, j) =>
        (w.rotation.z =
          (2 * j - 1) *
          (ghost ? 0.76 + 0.27 * Math.sin(t * 4) : 0.13 + run * (0.99 + 0.86 * Math.sin(phase)))),
    )
  }
  update(0)
  then = null
  return { root, update }
}
