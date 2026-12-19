import { surface, finish } from './materials.js'
import { buildBorough } from './borough.js'
import { buildRange } from './range.js'
import { buildNorth } from './north.js'
import { buildRailway } from './railway.js'
import { nightWatch } from './night.js'
import * as T from 'three'

// Mercy Switch • Boardwalks, a gaslit midway, and the last tram to Moonrise.
export function buildAvenue(scene) {
  const blocks = [],
    pi = Math.PI,
    tau = pi * 2,
    lamps = [],
    solids = [[], []],
    obj = new T.Object3D()
  let seed = 11706
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const gray = (v) => Math.floor(v) * 65793
  let frontage = 1,
    X = 0,
    Z = 0,
    Yaw = 0
  const place = (x, z, yaw = 0) => {
    X = x
    Z = z
    Yaw = yaw
  }
  const loc = (x, z) => [
    X + x * frontage * Math.cos(Yaw) + z * Math.sin(Yaw),
    Z - x * frontage * Math.sin(Yaw) + z * Math.cos(Yaw),
  ]
  let facade = -1
  const lacquer = [0xd66042, 0x519e9d, 0x913f42, 0x6187a5, 0xad8c48, 0xa54f2b, 0x5c7780]
  const inks = ['#6a201d', '#163836', '#5e1624', '#152938', '#4d231d', '#653321', '#183245']
  function finishColor(v, lit, h, y, z) {
    if (lit) {
      if (v > 210) return new T.Color(0xffde94).lerp(new T.Color(0xfff3ce), (v - 210) / 45)
      if (v > 90) return new T.Color(0xff973a).multiplyScalar((v / 234) ** 2)
      return new T.Color(gray(v)).multiply(new T.Color(0x91afdf))
    }
    const siding = facade >= 0 && (h > 2.95 || (y > 3.8 && h > 0.18))
    const trim = v > 112
    const paint = trim ? 0xeac790 : siding ? lacquer[facade] : 0xb3784b
    const col = new T.Color(paint).multiplyScalar((v / (siding ? 127 : 164)) ** 1.75)
    if (facade >= 0 && y < 3.6 && z > 0) col.lerp(new T.Color(0xe48a42), 0.075 * (v / 105) ** 2)
    return col
  }
  function box(x, y, z, w, h, d, v, lit = false, rot = 0) {
    const [px, pz] = loc(x, z)
    obj.position.set(px, y, pz)
    obj.rotation.set(0, Yaw, rot, 'YXZ')
    obj.scale.set(w * frontage, h, d)
    obj.updateMatrix()
    solids[+lit].push([obj.matrix.clone(), finishColor(v, lit, h, y, z)])
  }
  function block(x, z, w, d) {
    let [a, b] = loc(x, z)
    w *= frontage
    if (Math.abs(Math.sin(Yaw)) > 0.5) [w, d] = [d, w]
    blocks.push([a - w / 2, b - d / 2, a + w / 2, b + d / 2])
  }
  function paint(w, h, draw) {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const g = c.getContext('2d')
    draw(g, w, h)
    const map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    map.magFilter = T.LinearFilter
    map.anisotropy = 4
    return map
  }
  function plane(map, x, y, z, w, h, angle = 0, opts = {}) {
    const [px, pz] = loc(x, z)
    const a = new T.Mesh(
      new T.PlaneGeometry(angle === 0 ? w * frontage : w, h),
      new T.MeshBasicMaterial({ map, ...opts }),
    )
    a.position.set(px, y, pz)
    a.rotation.y = Yaw + angle
    scene.add(a)
    return a
  }
  function sign(title, subtitle, x, y, z, w, h, angle = 0, light = false) {
    const map = paint(1024, Math.round((1024 * h) / w), (g, W, H) => {
      const ink = light ? inks[facade] || '#352019' : '#fff0c2',
        dark = light ? '#f6c879' : inks[facade] || '#35211e'
      g.fillStyle = dark
      g.fillRect(0, 0, W, H)
      const shade = g.createLinearGradient(0, 0, 0, H)
      shade.addColorStop(0, '#ffce811a')
      shade.addColorStop(0.6, '#0000')
      shade.addColorStop(1, '#170a047a')
      g.fillStyle = shade
      g.fillRect(0, 0, W, H)
      for (let i = 0; i < 890; i++) {
        g.fillStyle = i % 3 ? '#ffefbc15' : '#2010081a'
        g.fillRect((i * 61.873) % W, (i * 15.182) % H, 2 + (i % 23), 1)
      }
      g.strokeStyle = light ? ink : '#eaad54'
      g.lineWidth = 5
      g.strokeRect(9, 9, W - 18, H - 18)
      g.lineWidth = 2
      g.strokeRect(18, 18, W - 36, H - 36)
      g.fillStyle = ink
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = H * (subtitle ? 0.52 : 0.78) + 'px Rye'
      g.fillText(title, W / 2, H * (subtitle ? 0.39 : 0.52), W - 90)
      if (subtitle) {
        g.font = H * 0.19 + 'px Pixel'
        g.fillText(subtitle, W / 2, H * 0.786, W - 150)
      }
      for (const i of [35, 989]) for (const j of [35, H - 35]) g.fillRect(i - 5, j - 5, 10, 10)
    })
    return plane(map, x, y, z, w, h, angle)
  }
  const halo = paint(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, '#fff')
    r.addColorStop(0.16, '#fff6')
    r.addColorStop(0.52, '#fff1')
    r.addColorStop(1, '#fff0')
    g.fillStyle = r
    g.fillRect(0, 0, 128, 128)
  })
  function glow(x, y, z, size) {
    let [a, b] = loc(x, z)
    const s = new T.Sprite(
      new T.SpriteMaterial({
        map: halo,
        color: size > 25 ? 0x84bfff : 0xff8928,
        blending: T.AdditiveBlending,
        depthWrite: false,
        opacity: 0.52,
        fog: false,
      }),
    )
    s.position.set(a, y, b)
    s.scale.set(size * 1.42, size * 1.42, 1)
    scene.add(s)
    lamps.push(s)
    return s
  }
  function lamp(x, y, z) {
    box(x, y, z, 0.26, 0.42, 0.26, 250, true)
    for (const k of [-1, 1]) {
      box(x, y + k * 0.23, z, 0.37, 0.075, 0.37, 26)
      for (const j of [-1, 1]) box(x + k * 0.13, y, z + j * 0.13, 0.03, 0.47, 0.03, 50)
    }
    box(x, y + 0.31, z, 0.25, 0.11, 0.25, 40)
    glow(x, y, z + 0.19, 3.75)
  }

  // Tile low-frequency surface light separately from tire marks and pebble relief.
  function turbulence(w, h) {
    return paint(w, h, (g) => {
      g.fillStyle = '#777'
      g.fillRect(0, 0, w, h)
      for (let i = 8; i <= w; i *= 2) {
        const tmp = document.createElement('canvas')
        tmp.width = i
        tmp.height = (i * h) / w
        const ctx = tmp.getContext('2d'),
          a = ctx.createImageData(i, tmp.height)
        for (let j = 0; j < a.data.length; j += 4) {
          const v = rnd() * 255
          a.data[j] = a.data[j + 1] = a.data[j + 2] = v
          a.data[j + 3] = 255
        }
        ctx.putImageData(a, 0, 0)
        g.globalAlpha = Math.pow(8 / i, 0.49)
        g.drawImage(tmp, 0, 0, w, h)
      }
    }).image
  }
  const clouds = turbulence(1024, 512)
  const grade = paint(1024, 2048, (g, w, h) => {
    g.fillStyle = '#666'
    g.fillRect(0, 0, w, h)
    g.globalCompositeOperation = 'overlay'
    g.drawImage(clouds, 0, 0, w, h)
    g.globalCompositeOperation = 'source-over'
    g.scale(w / 36, h / 72)
    g.translate(18, 36)
    function spot(x, z, r, depth, c) {
      g.save()
      g.translate(x, z)
      g.scale(r, depth)
      let a = g.createRadialGradient(0, 0, 0, 0, 0, 1)
      a.addColorStop(0, c)
      a.addColorStop(1, '#1110')
      g.fillStyle = a
      g.fillRect(-1, -1, 2, 2)
      g.restore()
    }
    for (let d of [-1, 1]) {
      for (let z of [-20, 0, 20]) {
        spot(d * 10, z - 5, 3.4, 1, '#0009')
        spot(d * 11, z + 4, 3.8, 1, '#0009')
        spot(d * 13, z, 7, 12, '#090909ff')
        spot(d * 10.5, z, 6, 6, '#ffffffe0')
        for (let j of [-5, -3, 3, 5]) spot(d * 13, z + j, 2, 0.61, '#000e')
      }
      for (let z of [-30, -10, 10, 30]) {
        spot(d * 9, z, 5, 4, '#fff9')
        spot(d * 8, z, 1.5, 2.6, '#000e')
      }
    }
    for (let i = 0; i < 9800; i++) {
      const x = rnd() * 24 - 12,
        z = rnd() * 72 - 36
      g.fillStyle = rnd() < 0.4 ? '#0002' : '#fff2'
      g.fillRect(x, z, rnd() * 0.28, rnd() * 0.12)
    }
    for (let p of [-4, -1, 1, 4]) {
      for (let i = 0; i < 2048; i++) {
        let x = p + 0.27 * Math.sin(i * 0.008 + p * 0.06) + 0.09 * rnd()
        g.fillStyle = '#18181860'
        g.fillRect(x, (i * 72) / 2048 - 36, 0.18, 0.053)
        g.fillStyle = '#fff3'
        g.fillRect(x - 0.07, (i * 72) / 2048 - 36, 0.056, 0.05)
      }
    }
  })
  const sand = surface('dirt', 9, 18)
  const ground = new T.PlaneGeometry(36, 72)
  ground.setAttribute('uv1', ground.attributes.uv)
  grade.channel = 1
  const road = new T.Mesh(
    ground,
    new T.MeshStandardMaterial({
      map: sand,
      color: 0xd9b498,
      bumpMap: sand,
      bumpScale: 0.28,
      aoMap: grade,
      aoMapIntensity: 1,
      roughness: 0.78,
    }),
  )
  road.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <aomap_fragment>',
      'reflectedLight.directDiffuse *= texture2D(aoMap,vAoMapUv).rgb*2.1; reflectedLight.indirectDiffuse *= texture2D(aoMap,vAoMapUv).rgb*2.1;',
    )
  }
  road.rotation.x = -pi / 2
  road.position.y = -0.014
  road.receiveShadow = true
  scene.add(road)
  // Rare wet patches collect in the compressed wagon ruts. A roughness map
  // lets the actual moving lantern highlights catch on the damp stones.
  const damp = paint(512, 1024, (g, w, h) => {
    g.fillStyle = '#fff'
    g.fillRect(0, 0, w, h)
    for (const track of [-5, -4, -1, 1, 4, 5]) {
      for (let j = 0; j < 20; j++) {
        const u = ((track + 18) * w) / 36 + 4 * Math.sin(j + track),
          v = (j * 73 + track * 247 + 3200) % h
        for (let l = 0; l < 12; l++) {
          g.fillStyle = 'rgba(0,0,0,.32)'
          g.beginPath()
          g.ellipse(u + Math.cos(l * 5) * 3, v + Math.sin(l * 8) * 13, 3 + 2 * Math.cos(l * j), 9, 0, 0, tau)
          g.fill()
        }
      }
    }
  })
  damp.colorSpace = T.NoColorSpace
  damp.channel = 1
  road.material.roughnessMap = damp
  const shadeRoad = road.material.onBeforeCompile
  road.material.onBeforeCompile = (shader) => {
    shadeRoad(shader)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      float dampness = 1.0 - smoothstep(0.14, 0.72, roughnessFactor);
      diffuseColor.rgb *= 1.0 - dampness * .43;
      roughnessFactor = max(0.23, roughnessFactor);
    `,
    )
  }
  const gravel = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshLambertMaterial(), 2700)
  for (let i = 0; i < 2700; i++) {
    const s = 0.012 + rnd() ** 4 * 0.084
    obj.position.set((rnd() - 0.5) * 26, -0.011, rnd() * 70 - 35)
    obj.scale.set(s, s * 0.47, s * 0.83)
    obj.rotation.set(0, rnd() * pi, 0)
    obj.updateMatrix()
    gravel.setMatrixAt(i, obj.matrix)
    gravel.setColorAt(i, new T.Color(gray(35 + rnd() * 66)))
  }
  scene.add(gravel)
  // Batched amber light pools with radial falloff across the boardwalk and gravel.
  const pools = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      map: halo,
      color: 0xff981f,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      fog: false,
      opacity: 0.53,
    }),
    26,
  )
  let nPools = 0
  function pool(x, z, w, d, y = 0.03) {
    obj.position.set(x, y, z)
    obj.rotation.set(-pi / 2, 0, 0)
    obj.scale.set(w, d, 1)
    obj.updateMatrix()
    pools.setMatrixAt(nPools++, obj.matrix)
  }
  for (const k of [-1, 1]) {
    for (const z of [-30, -10, 10, 30]) pool(k * 8, z, 13, 13)
    for (const z of [-20, 0, 20]) {
      pool(k * 11, z, 16, 22)
      pool(k * 14, z, 5, 17, 0.064)
      pool(k * 5.8, z, 11, 16)
    }
  }
  scene.add(pools)
  const sky = paint(2048, 1024, (g, w, h) => {
    let a = g.createLinearGradient(0, 0, 0, h * 0.55)
    a.addColorStop(0, '#02071b')
    a.addColorStop(0.55, '#0f2753')
    a.addColorStop(0.735, '#204677')
    a.addColorStop(0.831, '#76688a')
    a.addColorStop(0.91, '#de8b63')
    a.addColorStop(1, '#563e57')
    g.fillStyle = a
    g.fillRect(0, 0, w, h)
    for (let i = 0; i < 3600; i++) {
      g.fillStyle = i % 5 ? '#fff7' : 'white'
      g.fillRect(rnd() * w, rnd() * h * 0.48, rnd() * 1.75, 1)
    }
    g.globalCompositeOperation = 'overlay'
    // Mirror the noise across the longitude seam instead of cutting the sky.
    g.globalAlpha = 0.68
    g.drawImage(clouds, 0, h * 0.24, w / 2, h * 0.26)
    g.translate(w, 0)
    g.scale(-1, 1)
    g.drawImage(clouds, 0, h * 0.24, w / 2, h * 0.26)
  })
  const dome = new T.Mesh(
    new T.SphereGeometry(300, 64, 32),
    new T.MeshBasicMaterial({ map: sky, side: T.BackSide, fog: false }),
  )
  scene.add(dome)
  dome.material.depthWrite = false
  dome.renderOrder = -10
  const moon = paint(512, 512, (g) => {
    g.beginPath()
    g.arc(256, 256, 248, 0, tau)
    g.clip()
    g.fillStyle = '#e6f6ff'
    g.fillRect(0, 0, 512, 512)
    g.globalAlpha = 0.54
    g.drawImage(clouds, 0, 0, 512, 512)
    for (let i = 0; i < 360; i++) {
      const x = rnd() * 512,
        y = rnd() * 512,
        r = 1 + Math.pow(rnd(), 5) * 24
      g.beginPath()
      g.arc(x, y, r, 0, tau)
      g.fillStyle = '#5552'
      g.fill()
      g.strokeStyle = '#fff9'
      g.lineWidth = r * 0.13
      g.stroke()
    }
  })
  // The moon follows the viewer like a distant object, even at the county edge.
  const lunar = new T.Group()
  const disk = plane(moon, -26, 93, -233, 32, 32, 0, { transparent: true, fog: false, depthWrite: false })
  disk.lookAt(0, 0, 0)
  disk.renderOrder = -2
  const bloom = glow(-25.8, 92.4, -231, 123)
  bloom.renderOrder = -3
  lunar.add(disk, bloom)
  scene.add(lunar)

  const barrelMat = finish('wood', 0.82)
  const iron = new T.MeshStandardMaterial({ color: 0x333333, roughness: 0.52, metalness: 0.48 })
  const drum = new T.LatheGeometry(
    [
      [0.36, 0],
      [0.41, 0.14],
      [0.45, 0.57],
      [0.42, 0.95],
      [0.36, 1.1],
      [0, 1.1],
    ].map(([x, y]) => new T.Vector2(x, y)),
    24,
  )
  const vessels = [],
    hoops = []
  function barrel(x, z) {
    const [u, v] = loc(x, z)
    vessels.push([u, v])
    for (const [radius, h] of [
      [0.39, 0.05],
      [0.44, 0.26],
      [0.44, 0.86],
      [0.394, 1.06],
    ])
      hoops.push([u, h, v, radius])
    block(x, z, 0.89, 0.89)
  }
  function wagonWheel(x, z) {
    let [u, v] = loc(x, z)
    const tyre = new T.Mesh(new T.TorusGeometry(0.66, 0.065, 7, 32), iron)
    tyre.rotation.y = Yaw
    tyre.position.set(u, 0.71, v)
    scene.add(tyre)
    for (let i = 0; i < 7; i++) box(x, 0.71, z, 1.27, 0.038, 0.07, 126, false, (i * pi) / 7)
    box(x, 0.71, z, 0.17, 0.17, 0.23, 48)
  }
  function crate(x, z) {
    box(x, 0.44, z, 0.92, 0.88, 0.92, 81)
    for (let s of [-1, 1]) {
      box(x + s * 0.4, 0.44, z, 0.1, 0.9, 0.99, 119)
      box(x, 0.44 + s * 0.36, z, 0.8, 0.1, 0.99, 110)
    }
    box(x, 0.44, z + 0.49, 0.95, 0.1, 0.08, 130, false, 0.78)
    block(x, z, 0.95, 0.92)
  }

  const glass = paint(512, 384, (g, w, h) => {
    let a = g.createRadialGradient(250, 135, 5, 256, 170, 325)
    a.addColorStop(0, '#fff')
    a.addColorStop(0.42, '#ccc')
    a.addColorStop(1, '#563e57')
    g.fillStyle = a
    g.fillRect(0, 0, w, h)
    g.globalAlpha = 0.18
    g.drawImage(clouds, 0, 0, w, h)
    g.globalAlpha = 1
    for (let side of [-1, 1])
      for (let j = 0; j < 9; j++) {
        g.fillStyle = j % 2 ? '#0007' : '#000a'
        g.beginPath()
        let x = 256 + side * (98 + j * 15)
        g.moveTo(x, 0)
        g.quadraticCurveTo(x + side * 110, 155, x + side * 30, h)
        g.lineTo(x + side * 45, h)
        g.quadraticCurveTo(x + side * 125, 155, x + side * 16, 0)
        g.fill()
      }
    g.fillStyle = '#111'
    g.fillRect(252, 0, 7, 100)
    g.fillRect(233, 80, 46, 16)
    g.beginPath()
    g.arc(256, 119, 34, Math.PI, Math.PI * 2)
    g.fill()
    g.fillStyle = 'white'
    g.fillRect(244, 119, 24, 9)
    for (let j = 0; j < 14; j++) {
      let x = rnd() * w,
        y = 300 + rnd() * 60
      g.fillStyle = '#121212e5'
      g.fillRect(x, y, 16, 110)
      g.fillRect(x + 5, y - 21, 6, 22)
    }
  })
  function windowpane(x, y, z, w, h, lit) {
    box(x, y, z - 0.11, w + 0.23, h + 0.23, 0.19, 23)
    plane(glass, x, y, z, w, h, 0, { color: lit ? 0xffb956 : 0x6483a1 })
    for (let j of [-1, 0, 1]) box(x + (j * w) / 4, y, z + 0.047, 0.057, h, 0.048, 33)
    for (let j of [-1, 1]) {
      box(x, y + (j * h) / 6, z + 0.04, w, 0.059, 0.05, 40)
      box(x, y + j * h * 0.54, z - 0.05, w + 0.55, 0.14, 0.44, 107)
    }
  }
  const chimneys = []
  function venue(side, z, title, tag, shingle, index) {
    facade = index
    frontage = side ? 0.77 : 1
    const end = !side,
      casino = index === 3
    place(side * 16, z, (-side * pi) / 2)
    const wall = [62, 94, 50, 34, 91, 65, 55][index],
      top = [7.5, 6.2, 8.4, 9.5, 7.2, 6.8, 8.3][index]

    // Deep buildings with two-sided cornices and rear service doors, leaving
    // carriage alleys between venues. The original entrances stay in place.
    box(0, top / 2, -3.4, 19.85, top, 6.8, wall)
    block(0, -3.17, 19.85, 7.34)
    box(0, top + 0.1, -3.38, 20.25, 0.27, 7.22, 42)
    box(0, top + 0.26, -3.38, 20.36, 0.09, 7.3, 104)
    for (const k of [-1, 1]) {
      box(k * 9.95, top * 0.5, -3.38, 0.1, top, 0.35, 122)
      for (const pz of [-1.4, -5.3]) {
        box(k * 9.96, 2.45, pz, 0.1, 1.94, 1.5, 33)
        for (const u of [-1, 1])
          for (const v of [-1, 1])
            box(k * 10.02, 2.45 + u * 0.4, pz + v * 0.33, 0.053, 0.74, 0.56, index % 2 ? 152 : 111, true)
      }
      for (const j of [3.8, 7.6]) {
        box(k * j, 2.17, -6.86, 2.32, 2.27, 0.13, 30)
        for (const u of [-1, 1])
          for (const v of [-1, 1])
            box(k * j + u * 0.5, 2.17 + v * 0.49, -6.96, 0.9, 0.92, 0.08, j > 4 ? 72 : 136, true)
      }
      box(k * 0.77, 1.51, -6.89, 1.49, 3.02, 0.14, 53)
      box(k * 0.82, 1.48, -7, 2.96, 0.13, 0.1, 103, false, k * 1.09)
      for (let j = 0; j < 5; j++) box(k * (1.72 + j * 1.79), top / 2, -6.87, 0.18, top, 0.22, 76)
    }
    const flue = index % 2 ? -4.7 : 4.7
    box(flue, top + 1, -4.8, 1.01, 2.3, 0.8, 57)
    for (let j = 0; j < 3; j++) box(flue, top + 1.91 + j * 0.14, -4.8, 1.27, 0.11, 0.98, 97 - j * 17)
    const [sx, sz] = loc(flue, -4.8)
    chimneys.push([sx, top + 2.25, sz])
    for (let x of [-1, 1]) {
      const high = top + (index % 3 === 0 ? 2.1 : -1.5)
      const bx = 7.82 * x
      box(bx, high / 2, -3, 3.92, high, 7.1, wall * 0.85)
      for (let j = 0; j < 14; j++)
        box(bx + (j - 6.5) * 0.274, high / 2, 0.59, 0.26, high, 0.083, wall + rnd() * 35)
      for (let y of [1.92, high - 1.5]) {
        windowpane(bx, y, 0.78, 2.22, 1.98, y < 3)
        for (let j of [-1, 1]) {
          box(bx + j * 1.52, y, 0.71, 0.53, 2.1, 0.14, 46)
          for (let m = -8; m <= 8; m++) box(bx + j * 1.52, y + m * 0.11, 0.8, 0.47, 0.061, 0.08, 84)
        }
      }
      box(bx, high, 0.74, 4.3, 0.18, 0.75, 32)
      box(bx, high + 0.28, 0.74, 4.1, 0.34, 0.62, 98)
      for (let i = -7; i <= 7; i++) box(bx + i * 0.26, high - 0.25, 0.92, 0.13, 0.4, 0.26, 145)
      for (let j = 0; j < 12; j++) box(bx + (j - 5.5) * 0.344, 0.006, 1.64, 0.33, 0.09, 3.34, 68 + rnd() * 38)
      box(bx, 0.02, 3.33, 4, 0.13, 0.12, 96)
      for (let j of [-1, 1]) box(bx + j * 1.91, high / 2, 0.72, 0.16, high, 0.26, 54)
      if (index % 2 === 1) {
        for (let j = 0; j < 13; j++) {
          const px = bx + (j - 6) * 0.319
          box(px, 3.15, 1.64, 0.318, 0.13, 1.9, j % 2 ? 144 : 54)
          box(px, 2.99, 2.54, 0.318, 0.38, 0.092, j % 2 ? 144 : 54)
        }
      }
      if (index === 3 || index === 0) {
        for (let j of [-1, 1]) {
          box(bx + j * 1.7, high / 2, 0.92, 0.2, high, 0.19, 23)
          for (let y = 0.18; y < high; y += 0.28) box(bx + j * 1.7, y, 1.03, 0.079, 0.079, 0.084, 235, true)
        }
        box(bx, high + 1, 0.67, 3.8, 0.16, 0.72, 80)
        for (let j of [-1, 1]) box(bx + j * 1.6, high + 0.75, 0.67, 0.12, 0.66, 0.16, 65)
      }
      for (let i = 0; i < 4; i++) box(x * (5.62 - i * 0.19), 4.08, 3.32, 0.08, 1.12, 0.09, 84)
      box(x * 5.26, 4.68, 3.32, 1.3, 0.12, 0.19, 107)
      if (index !== 3) {
        for (let i = 0; i < 9; i++) box(x * (1.69 + i * 0.41), top - 0.48, 0.71, 0.24, 0.41, 0.35, 121)
        box(x * 3.37, top - 0.22, 0.65, 5.12, 0.26, 0.77, 72)
      }
      if (index === 4 || index === 2 || index === 0) {
        box(x * 3.0, top + 1.14, 0.35, 6.32, 0.21, 0.21, 135, false, -x * 0.34)
        box(x * 3.0, top + 0.85, 0.32, 6.32, 0.11, 0.21, 79, false, -x * 0.34)
        for (let j = 0; j < 17; j++)
          box(x * (0.17 + j * 0.35), top, 0.088, 0.316, 4.13 - j * 0.244, 0.19, Math.floor(wall + rnd() * 16))
      }
    }
    if ([4, 2, 0].includes(index))
      sign(['EST. 1871', '', 'WHISKEY', '', 'CHARTER'][index], null, 0, top + 0.4, 0.4, 4.34, 0.88)
    for (let j = 0; j < 28; j++) box((j - 13.5) * 0.41, 3.14, 1.65, 0.086, 0.23, 3.42, 48)
    for (let k of [-1, 1]) {
      box(1.12 * k, 1.45, 0.35, 0.06, 2.85, 0.085, 155)
      for (let h of [0.5, 1.16, 2.12, 2.73]) box(0.98 * k, h, 0.42, 0.32, 0.08, 0.04, 24)
    }

    for (let i = 0; i < 42; i++) box(i * 0.275 - 5.64, top / 2, 0, 0.254, top, 0.09, wall + rnd() * 16)
    for (const h of [0.2, 1, 3.3, top - 0.3, top]) box(0, h, 0.1, 11.83, 0.14, 0.29, wall + 31)
    for (let i = 0; i < 4; i++)
      box(0, top + 0.2 + i * 0.25, 0.1, 10.8 - i * 1.56, 0.26, 0.19, i % 2 ? wall : wall + 29)
    for (let i = 0; i < 34; i++) box(i * 0.35 - 5.78, 0.003, 1.67, 0.338, 0.09, 3.3, 75 + rnd() * 26)
    box(0, 0.01, 3.33, 11.94, 0.11, 0.12, 119)
    for (const k of [-1, 1]) {
      for (let j of [1.32, 5.54]) box(k * j, top / 2, 0.14, 0.2, top, 0.31, wall + 52)
      for (let j of [2.75, 5.17]) {
        const x = k * j
        box(x, 1.68, 2.91, 0.19, 3.38, 0.21, 45)
        block(x, 2.91, 0.17, 0.2)
        box(x, 0.27, 2.91, 0.29, 0.54, 0.3, 62)
        box(x, 2.95, 2.91, 1.12, 0.13, 0.17, 94, false, 0.78 * k)
      }
      for (let j = 0; j < 8; j++) box(k * (j * 0.3 + 2.86), 0.52, 2.92, 0.08, 0.83, 0.09, 66)
      box(k * 3.97, 0.98, 2.91, 2.6, 0.14, 0.18, 119)
      block(k * 3.97, 2.91, 2.53, 0.15)
      for (let j = 0; j < 2; j++) {
        const y = j ? top - 1.13 : 1.93,
          x = k * 3.46,
          w = j ? 2.2 : 3.2
        windowpane(x, y, 0.23, w, 1.6, !j || rnd() > 0.38)
        if (!j) for (let q = 0; q < 4; q++) box(x, y + 0.75 - q * 0.077, 0.3, w, 0.025, 0.06, 74)
      }
      box(k * 0.59, 1.5, 0.16, 1.13, 3, 0.2, 21)
      for (let row of [2.21, 2.54, 2.87])
        for (let j of [0, 1, 2])
          box(k * (0.21 + j * 0.35), row, 0.293, 0.29, 0.27, 0.035, 145 + 60 * rnd(), true)
      for (let j = 0; j < 5; j++) box(k * (0.15 + j * 0.22), 1.4, 0.29, 0.205, 1.25, 0.1, 77 + j * 4)
      for (let y of [0.83, 1.9]) box(k * 0.6, y, 0.35, 1.13, 0.12, 0.1, 136)
      box(k * 0.17, 1.34, 0.4, 0.07, 0.23, 0.07, 213, true)
      lamp(1.53 * k, 2.44, 0.54)
    }
    box(0, 3.33, 1.7, 11.8, 0.19, 3.53, 46)
    box(0, 3.46, 3.43, 11.93, 0.2, 0.12, 108)
    for (let i = 0; i < 42; i++)
      box((i - 20.5) * 0.276, 3.31, 3.54, 0.079, 0.077, 0.08, casino || i % 2 ? 245 : 118, true)
    const sy = 4.41
    box(0, sy, 3.09, 8.45, 1.88, 0.33, 18)
    sign(title, tag, 0, sy, 3.271, 8.3, 1.8, 0, casino || index === 1)
    for (let k of [-1, 1])
      for (let i = 0; i < 29; i++) box((i - 14) * 0.304, sy + k * 0.985, 3.13, 0.11, 0.105, 0.11, 240, true)
    if (casino || end) {
      for (let i = 0; i < 5; i++) box(0, 5 + i * 0.58, 1.5, 6 - i, 0.6, 0.24, 40 + i * 15)
      box(0, 6.25, 1.79, 1.58, 1.58, 0.2, 250, true, pi / 4)
      box(0, 6.25, 1.93, 1.22, 1.22, 0.2, 25, true, pi / 4)
      box(0, 6.25, 2.06, 0.88, 0.88, 0.2, 250, true, pi / 4)
      glow(0, 6.25, 2.26, 4)
    }
    if (!end) {
      const x = index < 2 ? -side * 4.62 : side * 5.16
      box(x, 4.24, 4.66, 0.12, 0.13, 3.03, 76)
      for (let z of [3.74, 5.73]) box(x, 3.88, z, 0.057, 0.73, 0.057, 48)
      box(x, 3.08, 4.78, 0.14, 1.55, 2.84, 25)
      for (let k of [-1, 1]) sign(shingle, null, x + k * 0.08, 3.08, 4.78, 2.8, 1.5, (k * pi) / 2, casino)
      lamp(x, 4.58, 5.98)
    }
    barrel(4.39, 1.58)
    crate(-4.42, 1.57)
    wagonWheel(-4.42, 2.14)
    barrel(-6.94, 2.14)
    // Slatted gallery rails and coloured tile caps on the taller balconies.
    if ([0, 2, 3, 4].includes(index)) {
      for (const k of [-1, 1]) {
        for (let j = 0; j < 9; j++) box(k * (4.38 + j * 0.3), 4.01, 3.06, 0.08, 1.1, 0.08, 76)
        box(k * 5.59, 4.61, 3.06, 2.62, 0.13, 0.21, 136)
        for (const v of [4.42, 6.78]) {
          box(k * v, 4.03, 3.05, 0.16, 1.27, 0.16, 89)
          box(k * v, 4.73, 3.05, 0.29, 0.15, 0.28, 145)
        }
      }
    }
    frontage = 1
  }
  venue(-1, 20, 'BELL’S SALOON', '★   THE ORIGINAL   ★', 'BELL’S', 0)
  venue(1, 20, 'OUTFITTERS', 'HATS   •   COATS   •   PETS', 'TAILOR', 1)
  venue(-1, 0, 'DEAD MAN’S', 'SALOON   •   COLD BEER', 'SALOON', 2)
  venue(1, 0, 'SILVER ACE', '★   CASINO   ★', 'CASINO', 3)
  venue(-1, -20, 'CLAN HALL', 'MERCY SWITCH   •   CHAPTER 01', 'CLANS', 4)
  venue(1, -20, 'UNDERTOW', 'MINE   •   BELOW THE TRACKS', 'MINE', 5)
  venue(0, -35, 'MOONRISE', 'EXPRESS   •   ROOFTOP', '', 6)
  facade = -1
  for (let k of [-1, 1])
    for (let z of [-30, -10, 10, 30]) {
      place(k * 10, z, (-k * pi) / 2)
      for (let j of [-1, 1]) box(j * 1.68, 0.6, 0, 0.15, 1.28, 0.17, 79)
      box(0, 1, 0, 3.67, 0.13, 0.19, 102)
      block(0, 0, 3.43, 0.16)
      box(0, 3.73, 0, 0.2, 7.5, 0.2, 46)
      box(0, 7.35, 0, 0.21, 0.18, 2.1, 65)
      box(0, 4.25, 0.43, 0.2, 0.11, 1.04, 62)
      lamp(0, 3.88, 0.82)
    }
  place(0, 0)
  for (let z of [-30, -10, 10, 30]) {
    for (let i = -20; i <= 20; i++) {
      const x = i * 0.49,
        y = 5.68 + 1.69 * (i / 20) ** 2
      box(x, y, z, 0.52, 0.032, 0.032, 23, false, i * 0.0267)
      if (i % 2 === 0) {
        box(x, y - 0.11, z, 0.04, 0.19, 0.043, 22)
        box(x, y - 0.25, z, 0.115, 0.157, 0.115, 255, true)
      }
    }
  }
  box(0, 4.62, 10, 7.6, 1.88, 0.21, 22)
  sign('MERCY SWITCH', '★   MAIN STREET   ★', 0, 4.62, 10.116, 7.5, 1.81)
  for (let k of [-1, 1]) box(k * 3.24, 5.76, 10, 0.05, 0.64, 0.054, 31)
  // Road signs mark the open routes that replaced the old scenery walls.
  for (const side of [-1, 1]) {
    place(side * 5.6, 32, pi)
    box(0, 1.68, 0, 0.14, 3.38, 0.14, 53)
    block(0, 0, 0.17, 0.17)
    box(0, 2.79, 0.13, 3.08, 0.64, 0.14, 42)
    sign('SOUTH STATION', null, 0, 2.79, 0.21, 3, 0.59)
    lamp(0, 3.62, 0)
  }
  // Hang the wayfinding signs across the side alleys, clear of the main marquees.
  for (const side of [-1, 1]) {
    for (const z of [-10, 10]) {
      place(side * 16.8, z, (-side * pi) / 2)
      box(0, 4.37, 0, 5.3, 0.16, 0.19, 53)
      for (const k of [-1, 1]) box(k * 1.14, 4.05, 0, 0.06, 0.67, 0.08, 32)
      box(0, 3.64, 0, 3.53, 0.84, 0.09, 49)
      for (const f of [0, pi])
        sign(side < 0 ? 'SPUR RANGE' : 'LANTERN ROW', null, 0, 3.64, f ? -0.07 : 0.07, 3.4, 0.74, f)
    }
  }
  place(0, 0)

  // Freight waiting on the late train and benches along the platform.
  for (const px of [-19, -13, -7, -1, 5]) {
    place(px, 64.35)
    for (const leg of [-1, 1]) {
      box(1.09 * leg, 0.38, 0, 0.15, 0.65, 0.62, 49)
      box(1.09 * leg, 0.83, -0.28, 0.12, 1.15, 0.13, 69)
    }
    for (let i = 0; i < 4; i++) box(0, 0.69, i * 0.16 - 0.21, 2.67, 0.085, 0.144, 91 + i * 6)
    for (let i = 0; i < 3; i++) box(0, 0.89 + i * 0.18, -0.28, 2.67, 0.155, 0.07, 86 + i * 12)
    block(0, 0, 2.65, 0.68)
  }
  for (const [x, z] of [
    [-16, 68],
    [20, 68],
    [-34, 68],
    [13, 54],
    [-12, 52],
    [8, -53],
  ]) {
    place(x, z, pi)
    crate(0, 0)
    crate(1.08, 0)
    barrel(-1.06, 0)
    box(0.55, 1.31, 0, 0.98, 0.85, 0.91, 82)
    for (const k of [-1, 1]) box(0.55 + 0.38 * k, 1.31, 0, 0.1, 0.9, 0.98, 131)
  }
  place(0, 0)
  const casks = new T.InstancedMesh(drum, barrelMat, vessels.length)
  vessels.forEach(([u, v], i) => {
    casks.setMatrixAt(i, new T.Matrix4().makeTranslation(u, 0.04, v))
    casks.setColorAt(i, new T.Color(0x9a5834))
  })
  const rings = new T.InstancedMesh(new T.CylinderGeometry(1, 1, 0.08, 24), iron, hoops.length)
  hoops.forEach(([x, y, z, r], i) =>
    rings.setMatrixAt(i, new T.Matrix4().makeScale(r, 1, r).setPosition(x, y + 0.04, z)),
  )
  rings.castShadow = casks.castShadow = true
  scene.add(rings, casks)
  const cube = new T.BoxGeometry()
  solids.forEach((list, i) => {
    const mat = i ? new T.MeshBasicMaterial() : finish('wood', 0.34)
    const mesh = new T.InstancedMesh(cube, mat, list.length)
    list.forEach(([mat, v], n) => {
      mesh.setMatrixAt(n, mat)
      mesh.setColorAt(n, v.multiplyScalar(i ? 1 : 1.34))
    })
    if (!i) {
      mesh.castShadow = true
      mesh.receiveShadow = true
    }
    scene.add(mesh)
  })
  const flecks = new T.InstancedMesh(
    cube,
    new T.MeshBasicMaterial({ color: 0xffce8a, transparent: true, opacity: 0.61, depthWrite: false }),
    190,
  )
  flecks.frustumCulled = false
  scene.add(flecks)
  const range = buildRange(scene, blocks)
  const borough = buildBorough(scene, blocks)
  buildRailway(scene, blocks, chimneys)
  const north = buildNorth(scene, blocks)
  const watch = nightWatch(scene, chimneys, lamps)
  function update(t, x = 0, z = 26) {
    dome.position.set(x, 0, z)
    lunar.position.copy(dome.position)
    range(t, x, z)
    borough(t, x, z)
    watch(t, x, z)
    north(t, x, z)
    for (let i = 0; i < lamps.length; i++)
      lamps[i].material.opacity = 0.51 + 0.063 * Math.sin(t * 4.6 + i * 1.7)
    for (let i = 0; i < 190; i++) {
      const u = (t * 0.094 + i * 0.07905) % 1
      obj.position.set(
        -7 + ((t * 0.61 + i * 37.134) % 14),
        u * 7,
        Math.sin(i * 32.31) * 20 + Math.sin(i + t * 0.6),
      )
      obj.rotation.set(0, t + i, t * 0.6 + i)
      obj.scale.setScalar((0.015 + 0.009 * Math.sin(i)) * Math.sin(pi * u))
      obj.updateMatrix()
      flecks.setMatrixAt(i, obj.matrix)
    }
    flecks.instanceMatrix.needsUpdate = true
  }
  update(0)
  return { blocks, update }
}
