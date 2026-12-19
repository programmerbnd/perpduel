import * as THREE from 'three'

// The axes of each chunk are its animation pivots. Static blocks share one
// indexed geometry per pivot and skin, including the embroidery and boot trim.
const cache = new Map()
const cloth = new THREE.MeshLambertMaterial({ vertexColors: true })
const ink = new THREE.MeshBasicMaterial({ vertexColors: true })
const chalk = 0xfff0cd,
  pewter = 0xb7c6d5,
  soot = 0x211922,
  night = 0x0c1020,
  coal = 0x45343a,
  brass = 0xf5bc62,
  garnet = 0xb12f41,
  jade = 0x46cabe
const looks = [
  // crown, ribbon, poncho, trim, scarf, denim
  [chalk, 0x713d2d, 0xeee0b9, 0x226373, 0xd34d38, 0x334969],
  [0x242035, 0xc08449, 0x8e2936, 0xffce7a, 0x321e29, 0x282642],
  [0xad6b3b, 0x492f28, 0xb6532c, 0xffde97, 0x55c6b6, 0x374875],
  [0xeabc77, 0x673325, 0x236461, 0xc7ebba, 0xe48a31, 0x213b51],
  [0x352746, 0xd29547, 0x734077, 0xffd39a, 0xe5b248, 0x1a1c38],
  [0x83503b, 0x422838, 0x2e4274, 0x72c9d2, 0xed5c45, 0x2d2636],
]
const cube = new THREE.BoxGeometry(),
  pos = cube.attributes.position,
  normal = cube.attributes.normal
function blocks(key, build) {
  if (cache.has(key)) return cache.get(key)
  const xyz = [],
    norm = [],
    rgb = [],
    ix = []
  const v = new THREE.Vector3(),
    col = new THREE.Color(),
    rot = new THREE.Euler()
  function box(c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    const start = xyz.length / 3
    col.setHex(c)
    rot.set(rx, ry, rz)
    for (let j = 0; j < pos.count; j++) {
      v.fromBufferAttribute(pos, j)
      v.set(v.x * w, v.y * h, v.z * d).applyEuler(rot)
      xyz.push(x + v.x, y + v.y, z + v.z)
      v.fromBufferAttribute(normal, j).applyEuler(rot)
      norm.push(v.x, v.y, v.z)
      rgb.push(col.r, col.g, col.b)
    }
    for (let j = 0; j < cube.index.count; j++) ix.push(start + cube.index.getX(j))
  }
  build(box)
  const g = new THREE.BufferGeometry()
  for (const [name, arr] of [
    ['position', xyz],
    ['normal', norm],
    ['color', rgb],
  ])
    g.setAttribute(name, new THREE.Float32BufferAttribute(arr, 3))
  g.setIndex(ix)
  g.computeBoundingSphere()
  cache.set(key, g)
  return g
}
function group(parent, x = 0, y = 0, z = 0) {
  const a = new THREE.Group()
  parent.add(a)
  a.position.set(x, y, z)
  return a
}
function mesh(parent, key, build, lit = true) {
  const a = new THREE.Mesh(blocks(key, build), lit ? cloth : ink)
  a.castShadow = lit
  a.receiveShadow = lit
  parent.add(a)
  return a
}
const S = [-1, 1],
  lim = (x) => Math.max(0, Math.min(1, x)),
  skin = (s) => (((s | 0) % 6) + 6) % 6
function star(b, c, x, y, z, r) {
  b(c, x, y, z, r * 0.35, r, 0.012)
  b(c, x, y, z - 0.001, r, r * 0.35, 0.012)
  b(c, x, y, z - 0.003, r * 0.61, r * 0.61, 0.012)
}
export const wardrobe = {
  mustache: [
    'Clean',
    'Handlebar',
    'Walrus',
    'Pencil',
    'Horseshoe',
    'Prospector',
    'Duelist',
    'Imperial',
    'Sideburns',
  ],
  hat: ['Original', 'High roller', 'Flatland', 'Bowler', 'Rodeo', 'Rail boss'],
  face: ['Original', 'Shades', 'Monocle', 'Dust goggles', 'Eyepatch', 'Claw marks'],
  accent: ['Original', 'Marshal', 'Neckerchief', 'Bolo tie', 'Lucky aces', 'Rose'],
}
const silver = 0xe0e1e4,
  ivory = 0xfff3ce,
  ash = 0xb6b9bf
// One independent geometry per choice. Different skin and accessory combinations
// reuse the same chunks rather than growing the cache for every permutation.
function whiskers(b, n) {
  const main = [0, ivory, silver, ash, chalk, silver, ivory, ash, chalk][n]
  for (const s of S) {
    const tuft = (x, y, w, h, z = 0.303, c = main, tilt = 0) =>
      b(c, x * s, y, -z, w, h, 0.043, 0, 0, s * tilt)
    if (n === 1) {
      tuft(0.08, 0.082, 0.16, 0.056)
      tuft(0.196, 0.057, 0.093, 0.055, 0.305)
      tuft(0.249, 0.089, 0.047, 0.102, 0.309)
      tuft(0.217, 0.138, 0.065, 0.036, 0.307)
    } else if (n === 2) {
      tuft(0.09, 0.075, 0.18, 0.081)
      tuft(0.178, 0.046, 0.091, 0.089, 0.307)
      tuft(0.105, 0.017, 0.17, 0.066, 0.311)
      tuft(0.152, 0.003, 0.021, 0.068, 0.335, ash)
    } else if (n === 3) {
      tuft(0.092, 0.071, 0.166, 0.029, 0.309, main, 0.093)
      tuft(0.184, 0.093, 0.052, 0.019, 0.307)
    } else if (n === 4) {
      tuft(0.079, 0.081, 0.158, 0.055)
      tuft(0.163, 0.005, 0.059, 0.192, 0.31)
      tuft(0.176, -0.086, 0.079, 0.049, 0.315, ash)
    } else if (n === 5) {
      tuft(0.224, 0.034, 0.078, 0.215)
      tuft(0.164, -0.041, 0.112, 0.176, 0.317)
      tuft(0.081, -0.083, 0.162, 0.199, 0.322)
      tuft(0.036, -0.173, 0.072, 0.121, 0.319)
      tuft(0.094, 0.074, 0.186, 0.066, 0.35, ivory)
      tuft(0.143, 0.041, 0.103, 0.051, 0.355, ivory)
      tuft(0.049, -0.1, 0.029, 0.123, 0.346, ash)
    } else if (n === 6) {
      tuft(0.102, 0.086, 0.194, 0.05, 0.315, main, -0.205)
      tuft(0.082, 0.061, 0.098, 0.029)
      tuft(0.019, -0.024, 0.038, 0.09, 0.311)
      tuft(0.022, -0.077, 0.044, 0.042, 0.314, ash)
    } else if (n === 7) {
      tuft(0.06, 0.079, 0.119, 0.057)
      tuft(0.147, 0.06, 0.079, 0.057, 0.307)
      tuft(0.223, 0.077, 0.086, 0.049, 0.312)
      tuft(0.284, 0.112, 0.061, 0.051, 0.317)
      tuft(0.334, 0.154, 0.049, 0.068, 0.321)
      tuft(0.315, 0.192, 0.056, 0.035, 0.319, ivory)
    } else if (n === 8) {
      tuft(0.237, 0.084, 0.074, 0.232, 0.266)
      tuft(0.202, 0.007, 0.099, 0.131, 0.299)
      tuft(0.153, -0.023, 0.077, 0.084, 0.301)
      tuft(0.255, 0.006, 0.032, 0.143, 0.318, ash)
      b(ash, s * 0.283, 0.117, -0.197, 0.04, 0.158, 0.142)
    }
  }
}
function eyewear(b, n) {
  if (n === 1 || n === 3) {
    b(pewter, 0, 0.223, -0.303, 0.152, 0.032, 0.025)
    for (const s of S) {
      const big = n === 3
      b(big ? pewter : coal, s * 0.14, 0.213, -0.289, 0.237, big ? 0.161 : 0.119, 0.047)
      b(soot, s * 0.14, 0.21, -0.315, 0.193, big ? 0.117 : 0.11, 0.017)
      b(big ? 0x629ea6 : 0x27272a, s * 0.14, 0.211, -0.325, 0.158, big ? 0.091 : 0.085, 0.01)
      b(chalk, s * 0.14 + 0.029, 0.219, -0.333, 0.022, 0.081, 0.008, 0, 0, -0.52)
      b(silver, s * 0.14 - 0.021, 0.216, -0.333, 0.014, 0.06, 0.007, 0, 0, -0.52)
      b(big ? ash : pewter, s * 0.282, 0.235, -0.139, 0.035, big ? 0.084 : 0.027, 0.326)
    }
  } else if (n === 2) {
    for (const s of S) {
      b(ivory, 0.127 + s * 0.089, 0.203, -0.29, 0.025, 0.124, 0.036)
      b(ivory, 0.127, 0.203 + s * 0.076, -0.29, 0.153, 0.027, 0.033)
    }
    b(ivory, 0.211, 0.114, -0.343, 0.012, 0.122, 0.012)
    b(ash, 0.23, 0.031, -0.344, 0.014, 0.066, 0.014)
    b(ivory, 0.231, -0.009, -0.345, 0.031, 0.029, 0.014)
  } else if (n === 4) {
    b(0x424248, -0.121, 0.211, -0.283, 0.196, 0.152, 0.032)
    b(soot, -0.122, 0.213, -0.304, 0.161, 0.118, 0.024)
    b(pewter, -0.244, 0.25, -0.272, 0.097, 0.031, 0.024, 0, 0, -0.54)
    b(pewter, -0.032, 0.256, -0.271, 0.124, 0.027, 0.023, 0, 0, 0.56)
    star(b, chalk, -0.12, 0.218, -0.325, 0.074)
  } else if (n === 5) {
    for (let k = 0; k < 3; k++)
      b(0xad9985, -0.205 + k * 0.046, 0.192, -0.274, 0.021, 0.166 - k * 0.012, 0.013, 0, 0, -0.385)
  }
}
function accessory(b, n) {
  if (n === 1) {
    const x = 0.175,
      y = 0.512
    b(soot, x, y, -0.363, 0.159, 0.159, 0.019, 0, 0, 0.785)
    b(brass, x, y, -0.38, 0.155, 0.155, 0.023, 0, 0, 0.785)
    star(b, brass, x, y, -0.398, 0.25)
    for (const s of S) for (const k of S) b(silver, x + s * 0.095, y + k * 0.095, -0.394, 0.046, 0.046, 0.021)
    star(b, coal, x, y, -0.415, 0.115)
  } else if (n === 2) {
    b(soot, 0, 0.691, -0.307, 0.591, 0.107, 0.078)
    for (let j = 0; j < 5; j++)
      b(j === 2 ? brass : garnet, 0, 0.681 - 0.046 * j, -0.349 - j * 0.008, 0.524 - 0.098 * j, 0.047, 0.036)
    for (const s of S) b(coal, 0.135 * s, 0.637, -0.378, 0.032, 0.032, 0.017, 0, 0, 0.785)
  } else if (n === 3) {
    for (const s of S) {
      b(coal, s * 0.103, 0.642, -0.374, 0.032, 0.252, 0.029, 0, 0, -s * 0.808)
      b(ivory, s * 0.044, 0.405, -0.383, 0.031, 0.313, 0.023, 0, 0, s * 0.09)
      b(ash, s * 0.059, 0.262, -0.387, 0.043, 0.079, 0.028)
    }
    b(silver, 0, 0.556, -0.394, 0.152, 0.152, 0.045, 0, 0, 0.785)
    b(jade, 0, 0.556, -0.421, 0.112, 0.112, 0.02, 0, 0, 0.785)
    star(b, chalk, 0, 0.556, -0.438, 0.097)
  } else if (n === 4) {
    b(ash, 0.195, 0.519, -0.368, 0.135, 0.19, 0.018, 0, 0, -0.38)
    b(ivory, 0.126, 0.518, -0.386, 0.135, 0.19, 0.019, 0, 0, 0.11)
    b(soot, 0.126, 0.522, -0.4, 0.06, 0.06, 0.009, 0, 0, 0.897)
    b(soot, 0.124, 0.556, -0.401, 0.029, 0.04, 0.01)
    b(coal, 0.17, 0.43, -0.414, 0.249, 0.052, 0.036)
  } else if (n === 5) {
    b(soot, 0.155, 0.446, -0.38, 0.027, 0.186, 0.022, 0, 0, 0.26)
    b(0x619165, 0.216, 0.412, -0.385, 0.069, 0.041, 0.024, 0, 0, 0.633)
    b(garnet, 0.155, 0.549, -0.38, 0.174, 0.12, 0.036)
    b(0xe65858, 0.155, 0.549, -0.401, 0.11, 0.163, 0.034)
    b(0xc23a44, 0.155, 0.549, -0.42, 0.133, 0.116, 0.023, 0, 0, 0.785)
    b(coal, 0.155, 0.549, -0.437, 0.063, 0.061, 0.016)
    b(0xe65858, 0.155, 0.549, -0.451, 0.028, 0.028, 0.013)
  }
}
function crown(b, n) {
  if (n === 1) {
    b(soot, 0, 0.029, 0, 0.93, 0.077, 0.708)
    b(coal, 0, 0.033, 0, 0.789, 0.063, 0.815)
    b(coal, 0, 0.268, 0, 0.601, 0.445, 0.548)
    b(soot, 0, 0.488, 0, 0.657, 0.066, 0.592)
    b(ivory, 0, 0.133, 0, 0.62, 0.114, 0.57)
    b(night, 0.203, 0.168, -0.308, 0.123, 0.147, 0.036, 0, 0, 0.18)
    b(chalk, 0.203, 0.168, -0.33, 0.098, 0.124, 0.016, 0, 0, 0.18)
    b(soot, 0.203, 0.168, -0.344, 0.053, 0.053, 0.014, 0, 0, 0.965)
  } else if (n === 2) {
    for (let j = 0; j < 5; j++)
      b(
        j === 0 ? soot : 0xcc864d,
        0,
        0.027 + j * 0.001,
        0,
        1.45 - j * 0.144,
        0.074 - j * 0.003,
        0.556 + 0.148 * j,
      )
    b(0xcc864d, 0, 0.19, 0, 0.711, 0.309, 0.602)
    b(coal, 0, 0.151, 0, 0.727, 0.091, 0.631)
    b(pewter, 0, 0.15, -0.337, 0.127, 0.088, 0.04)
    b(soot, 0, 0.15, -0.364, 0.082, 0.044, 0.013)
  } else if (n === 3) {
    b(coal, 0, 0.03, 0, 0.889, 0.076, 0.674)
    b(coal, 0, 0.033, 0, 0.715, 0.067, 0.752)
    for (let j = 0; j < 4; j++)
      b(soot, 0, 0.116 + j * 0.083, 0, 0.682 - j * j * 0.035, 0.089, 0.617 - j * j * 0.035)
    b(garnet, 0, 0.121, 0, 0.695, 0.086, 0.636)
    for (const s of S) b(coal, s * 0.432, 0.082, 0, 0.078, 0.101, 0.553)
  } else if (n === 4) {
    b(chalk, 0, 0.034, 0, 1.046, 0.081, 0.84)
    b(chalk, 0, 0.033, 0, 0.757, 0.069, 1.02)
    b(chalk, 0, 0.263, 0, 0.664, 0.419, 0.595)
    b(0x21666b, 0, 0.173, 0, 0.686, 0.104, 0.618)
    for (const s of S) {
      b(chalk, s * 0.532, 0.119, 0, 0.142, 0.218, 0.703)
      b(chalk, s * 0.594, 0.222, 0, 0.101, 0.171, 0.519)
      b(chalk, s * 0.221, 0.481, 0, 0.174, 0.081, 0.473)
      b(soot, s * 0.569, 0.228, -0.284, 0.069, 0.062, 0.039)
    }
    star(b, coal, 0, 0.321, -0.316, 0.175)
  } else if (n === 5) {
    b(0x566e94, 0, 0.032, 0, 0.708, 0.074, 0.695)
    b(soot, 0, 0.025, -0.36, 0.589, 0.058, 0.303, -0.076)
    b(coal, 0, 0.193, 0, 0.678, 0.274, 0.643)
    b(0x566e94, 0, 0.351, 0, 0.697, 0.114, 0.665)
    b(soot, 0, 0.129, 0, 0.687, 0.06, 0.653)
    for (let j = -3; j <= 3; j++) b(pewter, j * 0.087, 0.233, -0.327, 0.023, 0.142, 0.015)
    b(ivory, 0, 0.226, -0.352, 0.154, 0.158, 0.043, 0, 0, 0.785)
    star(b, soot, 0, 0.226, -0.38, 0.136)
  }
}
function mug(b) {
  b(0x785b3d, 0, 0, 0, 0.262, 0.301, 0.219)
  b(0x927355, 0, 0.002, 0, 0.213, 0.299, 0.262)
  for (const s of S) {
    b(ash, 0, 0.104 * s, 0, 0.281, 0.048, 0.242)
    b(silver, 0, 0.104 * s, 0, 0.236, 0.046, 0.276)
    b(pewter, 0.18, 0.08 * s, 0, 0.112, 0.034, 0.051)
  }
  b(pewter, 0.222, 0, 0, 0.042, 0.175, 0.051)
  b(ivory, 0, 0.164, 0, 0.273, 0.083, 0.268)
  b(chalk, 0.042, 0.214, 0.022, 0.14, 0.058, 0.162)
  b(chalk, -0.073, 0.198, -0.036, 0.086, 0.062, 0.12)
  b(chalk, -0.071, 0.134, -0.139, 0.057, 0.126, 0.038)
  b(chalk, -0.14, 0.122, 0.04, 0.041, 0.098, 0.07)
}
let actorSerial = 0
export function makeActor(style = 0, look = {}) {
  const i = skin(style),
    [hat, band, coat, trim, scarf, pants] = looks[i]
  const item = (key) => {
    const n = look?.[key]
    return Number.isInteger(n) && n >= 0 && n < wardrobe[key].length ? n : 0
  }
  const whisk = item('mustache'),
    crownId = item('hat'),
    face = item('face'),
    accent = item('accent')
  const oldPatch = i === 3 && face === 0,
    oldWhisk = (i === 2 || i === 5) && look?.mustache === undefined
  const root = new THREE.Group()
  root.name = 'Frontier rider ' + i
  root.scale.y = i === 2 || i === 5 ? 0.973 : 0.992
  const hips = group(root, 0, 0.62),
    body = group(hips),
    head = group(body, 0, 0.81)
  const legs = [],
    knees = [],
    boots = [],
    arms = [],
    elbows = []
  mesh(body, 'coat' + i, (b) => {
    b(coat, 0, 0.29, 0, 0.611, 0.54, 0.437)
    b(soot, 0, 0.016, 0, 0.605, 0.119, 0.449)
    b(brass, 0, 0.02, -0.23, 0.158, 0.092, 0.032)
    b(coal, 0, 0.02, -0.25, 0.102, 0.049, 0.01)
    b(chalk, 0, 0.02, -0.258, 0.044, 0.025, 0.012)
    // Woven pointed serape, trimmed on both faces.
    for (const s of S) {
      for (let j = 0; j < 6; j++) {
        const w = 0.768 - j * 0.073,
          y = 0.626 - 0.089 * j,
          z = 0.235 + j * 0.006
        b(coat, 0, y, s * z, w, 0.09, 0.056)
        if (i === 0 || i === 2 || i === 4) {
          const x = (j - 2.8) * 0.085 * s
          b(trim, x, y, s * (z + 0.033), 0.135, 0.089, 0.016)
          b(trim, x + 0.113 * s, y, s * (z + 0.032), 0.021, 0.088, 0.011)
        } else if (j === 3 || j === 5) b(trim, 0, y, s * (z + 0.035), w, 0.036, 0.016)
      }
      b(coat, s * 0.313, 0.539, 0, 0.136, 0.21, 0.459)
      b(trim, s * 0.327, 0.446, 0, 0.122, 0.044, 0.457)
    }
    for (let j = -2; j <= 2; j++)
      b(trim, 0.078 * j, 0.104, 0.27, 0.04, 0.073 + (j % 2 === 0 ? 0.027 : 0), 0.026)
    b(scarf, 0, 0.71, 0, 0.574, 0.101, 0.52)
    b(trim, 0, 0.673, -0.017, 0.535, 0.037, 0.535)
    b(scarf, -0.25, 0.724, 0.237, 0.163, 0.108, 0.124)
    b(scarf, -0.274, 0.6, 0.315, 0.111, 0.257, 0.058, -0.16, 0, -0.25)
    b(scarf, -0.177, 0.629, 0.323, 0.074, 0.218, 0.076, -0.19, 0, 0.32)
    if (i === 1) star(b, chalk, -0.212, 0.52, -0.285, 0.139)
    if (i === 3 || i === 5) {
      for (let j = 0; j < 6; j++) {
        const x = 0.221 - j * 0.092
        b(soot, x, 0.62 - j * 0.078, -0.31, 0.095, 0.119, 0.04)
        b(brass, x, 0.611 - j * 0.078, -0.336, 0.054, 0.081, 0.028)
      }
    }
    if (i === 4) b(soot, 0, 0.763, -0.277, 0.489, 0.088, 0.04)
  })
  if (accent) mesh(body, 'accent' + accent, (b) => accessory(b, accent))
  if (whisk) mesh(head, 'whisk' + whisk, (b) => whiskers(b, whisk))
  if (face) mesh(head, 'face' + face, (b) => eyewear(b, face))
  mesh(head, 'head' + i + Number(oldWhisk) + Number(oldPatch), (b) => {
    b(night, 0, 0.177, 0, 0.558, 0.4, 0.496)
    b(soot, 0, 0.17, 0.224, 0.518, 0.36, 0.091)
    for (const s of S) {
      b(coal, s * 0.272, 0.153, 0.084, 0.076, 0.218, 0.175)
      b(soot, s * 0.277, 0.226, 0.149, 0.083, 0.147, 0.149)
      b(coal, s * 0.191, 0.056, 0.263, 0.096, 0.132, 0.062)
    }
    if (oldWhisk) {
      for (const s of S) {
        b(i === 2 ? pewter : coal, s * 0.078, 0.058, -0.263, 0.16, 0.044, 0.045)
        b(i === 2 ? pewter : coal, s * 0.163, 0.032, -0.264, 0.055, 0.049, 0.044)
      }
    }
    if (oldPatch) {
      b(0x37363b, 0.125, 0.18, -0.26, 0.161, 0.135, 0.043)
      b(pewter, 0.199, 0.259, -0.253, 0.033, 0.108, 0.022, 0, 0, -0.6)
    }
    if (i === 4) for (const s of S) b(0x69666a, s * 0.232, 0.018, 0.223, 0.134, 0.296, 0.155)
  })
  const eyes = mesh(
    head,
    'eyes' + Number(oldPatch),
    (b) => {
      for (const s of S)
        if (!oldPatch || s === -1) {
          // Angular, half-lidded like the banner character.
          b(chalk, s * 0.126, 0, -0.254, 0.098, 0.043, 0.014)
          b(chalk, s * 0.126, -0.025, -0.254, 0.055, 0.021, 0.014)
          b(night, s * 0.126, 0.014, -0.264, 0.045, 0.032, 0.012)
        }
    },
    false,
  )
  eyes.position.y = 0.197
  const mouth = mesh(head, 'voice', (b) => b(chalk, 0, 0, -0.26, 0.079, 0.046, 0.013), false)
  mouth.position.y = whisk ? 0.018 : 0.074
  mouth.position.z = whisk ? -0.086 : 0
  const brim = group(head, 0, 0.311)
  if (crownId) mesh(brim, 'custom-hat' + crownId, (b) => crown(b, crownId))
  else
    mesh(brim, 'hat' + i, (b) => {
      const wide = [1, 0.96, 1.11, 1.02, 0.89, 1.07][i]
      b(hat, 0, 0.032, 0, 0.926 * wide, 0.085, 0.817)
      b(hat, 0, 0.033, 0, 1.13 * wide, 0.08, 0.641)
      b(hat, 0, 0.036, 0, 0.651 * wide, 0.069, 0.907)
      for (const s of S) {
        b(hat, s * 0.562 * wide, 0.094, 0, 0.127 * wide, 0.095, 0.543)
        if (i !== 2) b(hat, s * 0.597 * wide, 0.155, 0, 0.076 * wide, 0.066, 0.388)
        b(band, s * 0.328, 0.163, 0, 0.038, 0.08, 0.49)
      }
      b(hat, 0, 0.227, 0, 0.64, 0.342, 0.577)
      b(hat, 0, 0.398, 0, 0.57, 0.087, 0.492)
      for (const s of S) b(hat, s * 0.182, 0.456, 0, 0.176, 0.071, 0.38)
      b(band, 0, 0.159, 0, 0.663, 0.102, 0.607)
      b(trim, 0, 0.159, -0.316, 0.117, 0.088, 0.033)
      if (i === 1 || i === 4) star(b, chalk, 0, 0.271, -0.309, 0.175)
      if (i === 2 || i === 5) {
        b(band, -0.36, 0.283, 0.025, 0.054, 0.32, 0.054, 0, 0, 0.32)
        b(chalk, -0.411, 0.388, 0.03, 0.094, 0.167, 0.043, 0, 0, 0.32)
        b(pewter, -0.46, 0.476, 0.03, 0.063, 0.103, 0.037, 0, 0, 0.32)
      }
    })
  for (const s of S) {
    const leg = group(hips, s * 0.161, 0, 0)
    legs.push(leg)
    const knee = group(leg, 0, -0.25),
      boot = group(knee, 0, -0.25)
    knees.push(knee)
    boots.push(boot)
    mesh(leg, 'thigh' + i, (b) => {
      b(pants, 0, -0.126, 0, 0.253, 0.311, 0.296)
      b(trim, 0, -0.13, 0, 0.256, 0.256, 0.026)
    })
    mesh(knee, 'shin' + i, (b) => {
      b(pants, 0, -0.027, 0, 0.248, 0.166, 0.292)
      b(soot, 0, -0.162, 0, 0.257, 0.195, 0.31)
      b(band, 0, -0.095, 0, 0.278, 0.056, 0.331)
    })
    mesh(boot, 'boot', (b) => {
      b(soot, 0, -0.019, -0.047, 0.27, 0.143, 0.452)
      b(night, 0, -0.093, -0.045, 0.282, 0.054, 0.464)
      b(0x777574, 0, 0.034, 0.197, 0.054, 0.082, 0.09)
      b(pewter, 0, 0.019, 0.25, 0.078, 0.074, 0.04)
    })
    const arm = group(body, s * 0.406, 0.56, 0)
    arms.push(arm)
    mesh(arm, 'arm' + i, (b) => {
      b(coat, 0, -0.121, 0, 0.194, 0.337, 0.284)
      b(trim, 0, -0.201, 0, 0.198, 0.06, 0.294)
    })
    const elbow = group(arm, 0, -0.274)
    elbows.push(elbow)
    mesh(elbow, 'glove' + i, (b) => {
      b(pants, 0, -0.055, 0, 0.174, 0.17, 0.252)
      b(scarf, 0, -0.144, 0, 0.208, 0.075, 0.262)
      b(soot, 0, -0.26, -0.009, 0.19, 0.165, 0.232)
      b(coal, 0, -0.236, -0.129, 0.117, 0.09, 0.055)
    })
  }
  const tankard = mesh(body, 'tankard', mug)
  const offset = (actorSerial++ * 2.39996) % 17
  let box
  let prev = null,
    p = offset,
    k = 0,
    blink = 0,
    sipTime = 0
  const w = { wave: 0, dance: 0, cheer: 0, sit: 0, drink: 0, ride: 0, carry: 0 }
  function update(t, speed = 0, emote = '', speaking = false) {
    const dt = prev === null ? 0 : Math.max(0, Math.min(t - prev, 0.15))
    const lerp = prev === null ? 1 : 1 - Math.exp(-dt * 16)
    prev = t
    for (const e in w) w[e] += ((emote === e ? 1 : 0) - w[e]) * lerp
    sipTime = emote === 'drink' || w.drink > 0.02 ? sipTime + dt : 0
    const sip =
      w.drink *
      (0.5 - 0.5 * Math.cos(Math.min(1, sipTime * 1.55) * Math.PI)) *
      (0.94 + 0.06 * Math.cos(sipTime * 5))
    const seated = lim(w.sit + w.ride)
    k += (lim(speed) * (1 - seated) - k) * lerp
    p += dt * (4.4 + 7.8 * k)
    const idle = t + offset,
      breath = Math.sin(idle * 2.12),
      glance = Math.sin(idle * 0.89) * Math.max(0, Math.sin(idle * 0.52)) ** 2,
      swing = Math.cos(p),
      stride = Math.sin(p) * Math.sqrt(k),
      reach = 0.294 * stride,
      standing = (1 - k) * (1 - seated),
      dance = w.dance,
      cheer = w.cheer,
      beat = Math.sin(t * 8),
      bob = Math.abs(beat)
    blink = idle % (3.4 + 0.11 * i)
    // Drop the pelvis at heel strike. The supporting boot stays flat while
    // the opposite knee folds and its toe clears the ground.
    const drop = Math.sqrt(0.25 - reach * reach)
    hips.position.y = 0.12 + drop + dance * bob * 0.083 + cheer * bob * 0.155 + w.sit * 0.034 - w.ride * 0.026
    hips.position.x = dance * 0.098 * beat - 0.031 * swing * k + 0.018 * standing * Math.sin(idle)
    hips.rotation.y = -0.09 * stride
    body.position.y = 0.009 * breath * (1 - k)
    body.rotation.set(
      -0.13 * k + 0.019 * breath - 0.115 * seated - 0.033 * w.sit * Math.sin(idle * 1.6),
      0.215 * stride + 0.28 * dance * beat + 0.073 * glance,
      0.134 * dance * beat + 0.045 * swing * k - 0.024 * standing * Math.sin(idle),
    )
    head.rotation.set(
      0.19 * sip -
        0.128 * w.sit +
        0.085 * k +
        0.034 * Math.sin(idle * 3.11) +
        0.136 * bob * (dance + cheer) +
        0.046 * Math.sin(t * 17) * Number(!!speaking),
      0.066 * Math.sin(idle * 1.48) + (0.32 - 0.19 * k) * glance - 0.103 * stride,
      -0.108 * w.wave - 0.032 * swing * k,
    )
    brim.rotation.x = 0.026 + 0.017 * Math.cos(idle * 4) + 0.039 * k * Math.sin(2 * p - 0.38)
    eyes.scale.y = 0.06 + 0.94 * lim(Math.abs(blink - 1) / 0.087)
    mouth.visible = !!speaking
    mouth.scale.y = 0.34 + 0.88 * Math.abs(Math.sin(t * 16))
    for (let j = 0; j < 2; j++) {
      const s = j * 2 - 1,
        step = s * stride
      const lift = Math.max(0, swing * s) ** 2 * k,
        down = drop - 0.132 * lift,
        bend = Math.acos(lim(2 * Math.hypot(down, reach))),
        thigh = Math.atan2(s * reach, down) + bend
      legs[j].position.x = s * (0.161 + w.ride * 0.098)
      legs[j].position.z = -0.094 * w.sit
      legs[j].rotation.set(
        thigh + w.sit * 1.49 + w.ride * 0.88 + 0.26 * s * dance * beat,
        0,
        s * (0.07 * (dance + w.sit) + 0.82 * w.ride),
        'ZXY',
      )
      knees[j].rotation.x = -2 * bend - 1.38 * w.sit - 0.99 * w.ride
      knees[j].rotation.z = -s * 0.72 * w.ride
      boots[j].rotation.x = 2 * bend - thigh - 0.21 * lift - 0.11 * w.sit + 0.19 * w.ride
      const wave = j ? w.wave : 0
      const reachOut = lim(seated + w.carry)
      elbows[j].rotation.x =
        (0.22 + 0.51 * k + 0.1 * breath) * (1 - reachOut) * (1 - w.drink) +
        0.97 * w.sit +
        0.7 * w.ride +
        1.21 * w.carry
      arms[j].rotation.set(
        (-step * 0.68 - 0.05 - 0.22 * k) * (1 - reachOut) +
          w.sit * (0.56 + s * 0.037 * breath) +
          0.61 * w.ride +
          0.34 * w.carry +
          wave * 0.22 +
          dance * (0.62 + beat * s * 0.59) +
          cheer * 0.38,
        0,
        s *
          (0.092 -
            0.23 * w.carry -
            0.28 * w.ride +
            0.03 * breath +
            wave * (2.35 + 0.44 * Math.sin(t * 10)) +
            cheer * (2.51 + 0.15 * beat) +
            dance * (1.42 + 0.71 * s * beat)),
      )
    }
    if (w.carry > 0.01 && !box) {
      box = mesh(body, 'freight', (b) => {
        b(0x91512d, 0, 0, 0, 0.69, 0.43, 0.41)
        for (const s of S) {
          b(0xe4aa64, 0, s * 0.184, 0, 0.735, 0.072, 0.46)
          b(0xbf8147, s * 0.308, 0, -0.21, 0.08, 0.334, 0.044)
          b(coal, s * 0.305, 0.18, -0.234, 0.03, 0.03, 0.01)
        }
        b(0xe4aa64, 0, 0, -0.211, 0.58, 0.066, 0.042, 0, 0, 0.46)
        b(ivory, -0.143, 0.073, -0.218, 0.15, 0.09, 0.02)
      })
      box.position.set(0, 0.357, -0.531)
      box.castShadow = false
    }
    if (box) box.visible = w.carry > 0.01
    tankard.visible = w.drink > 0.01
    if (tankard.visible) {
      const arm = arms[1]
      arm.rotation.x += (1.03 + 1.055 * sip - arm.rotation.x) * w.drink
      arm.rotation.z += (-0.19 * sip - arm.rotation.z) * w.drink
      const a = arm.rotation.x,
        z = arm.rotation.z
      tankard.position.set(
        0.406 + 0.511 * Math.sin(z) - 0.212,
        0.56 - 0.511 * Math.cos(z) * Math.cos(a),
        -0.511 * Math.cos(z) * Math.sin(a),
      )
      tankard.rotation.x = 0.78 * sip
      tankard.scale.setScalar(Math.min(1, w.drink * 2.4))
    }
  }
  update(0)
  prev = null
  return { root, update }
}

export function makeHands(camera, style = 0) {
  const i = skin(style),
    [, band, coat, trim, scarf] = looks[i]
  const root = group(camera),
    wrists = []
  root.name = 'Chip and gloves'
  for (const s of S) {
    const hand = group(root)
    wrists.push(hand)
    mesh(hand, 'sleeve' + i + ':' + s, (b) => {
      b(coat, 0, -0.037, 0.202, 0.135, 0.146, 0.306, 0.33)
      b(trim, 0, -0.015, 0.125, 0.14, 0.151, 0.044, 0.33)
      b(trim, 0, -0.007, 0.098, 0.14, 0.151, 0.009, 0.33)
      b(scarf, 0, 0.006, 0.047, 0.145, 0.145, 0.047, 0.33)
      b(band, 0, 0.012, 0.028, 0.15, 0.148, 0.011, 0.33)
      b(coal, 0, 0.029, -0.037, 0.131, 0.123, 0.111, 0.18)
      b(soot, 0, 0.045, -0.099, 0.124, 0.094, 0.043)
      for (let j = -1; j < 3; j++) b(0x65463a, (j - 0.5) * 0.031, 0.078, -0.088, 0.027, 0.044, 0.044)
      b(soot, -s * 0.055, 0.067, -0.039, 0.061, 0.075, 0.077, 0.15, 0.18 * s)
    })
  }
  const chip = group(wrists[1], -0.035, 0.126, -0.07)
  mesh(chip, 'poker-chip', (b) => {
    const r = 0.065
    for (let j = 0; j < 16; j++) {
      let a = (j * Math.PI) / 8
      b(j % 2 ? garnet : chalk, r * Math.cos(a), r * Math.sin(a), 0, 0.017, 0.028, 0.023, 0, 0, a)
    }
    for (let j = -6; j <= 6; j++) {
      const y = j * 0.0096,
        wide = Math.sqrt(0.061 ** 2 - y * y)
      b(chalk, 0, y, 0, 2 * wide, 0.0097, 0.021)
      if (Math.abs(j) < 5) b(soot, 0, y, 0.011, 2 * Math.sqrt(0.047 ** 2 - y * y), 0.0097, 0.003)
    }
    star(b, brass, 0, 0, 0.023, 0.057)
  })
  const sun = mesh(
    chip,
    'chip-sun',
    (b) => {
      b(0x151515, 0, 0, 0.038, 0.071, 0.071, 0.008)
      for (let i = 0; i < 8; i++) {
        let a = (i * Math.PI) / 4
        b(chalk, 0.033 * Math.sin(a), 0.033 * Math.cos(a), 0.045, 0.007, 0.02, 0.009, 0, 0, -a)
      }
      b(chalk, 0, 0, 0.047, 0.035, 0.035, 0.008, 0, 0, 0.785)
    },
    false,
  )
  const moon = mesh(
    chip,
    'chip-moon',
    (b) => {
      b(0x151515, 0, 0, 0.038, 0.073, 0.073, 0.008)
      for (let i = -4; i <= 4; i++) b(chalk, -0.019 + i * i * 0.0013, i * 0.0075, 0.045, 0.022, 0.009, 0.008)
    },
    false,
  )
  const badge = mesh(wrists[0], 'earned-star', (b) => star(b, ivory, 0, 0.116, -0.044, 0.078), false)
  badge.visible = false
  const cup = mesh(root, 'tankard', mug)
  cup.visible = false
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false
      o.receiveShadow = false
    }
  })
  function update(t, speed = 0, action = 0, sip = 0) {
    const a = lim(action),
      swing = Math.sin(a * Math.PI),
      bob = lim(speed)
    const ratio = Math.min(1, (camera.aspect || 1) / 1.42)
    for (let j = 0; j < 2; j++) {
      const s = j * 2 - 1,
        f = j ? swing : 0,
        walk = Math.sin(t * 10) * bob * s
      wrists[j].position.set(
        (s * 0.353 - 0.21 * f) * ratio,
        -0.351 - 0.022 * (1 - j) + 0.007 * Math.sin(t * 2.2) + walk * 0.024 + 0.157 * f,
        -0.511 - 0.145 * f + 0.031 * walk,
      )
      wrists[j].rotation.set(0.038 + 0.067 * walk - 0.24 * f, -0.43 * s - 0.21 * f, -0.18 * s - 0.38 * f)
    }
    cup.visible = sip > 0
    chip.visible = !cup.visible
    if (cup.visible) {
      const lift = Math.sin(Math.PI * sip) ** 0.72
      const w = wrists[1]
      w.position.set(0.36 * ratio - lift * 0.19, -0.4 + lift * 0.2, -0.53 + 0.14 * lift)
      cup.scale.setScalar(0.66)
      cup.position.copy(w.position)
      cup.position.x -= 0.105 * ratio
      cup.position.y += 0.067
      cup.rotation.x = 0.62 * lift
    }
    chip.rotation.set(0.11, 0.13 + 0.12 * Math.cos(t * 2.25), t * 0.24 + a * 2 * Math.PI)
  }
  update(0)
  return { root, update, badge, sun, moon }
}
