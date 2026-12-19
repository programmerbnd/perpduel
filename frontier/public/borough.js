import * as T from 'three'
import { finish } from './materials.js'

// Every lot has its own street-facing frame. Local +z points out of the doorway.
export function buildBorough(scene, blocks) {
  const tau = Math.PI * 2,
    sides = [-1, 1]
  const ink = 0x36232a,
    oak = 0x945630,
    straw = 0xe7ac54,
    ivory = 0xffdd9d,
    zinc = 0x495363
  const pine = 0x38766e,
    brick = 0xa43e31,
    blue = 0x456482,
    gold = 0xd89540
  const cube = new T.BoxGeometry(),
    plane = new T.PlaneGeometry()
  const timber = finish('wood', 0.39),
    lit = new T.MeshBasicMaterial()
  const drum = new T.CylinderGeometry(1, 1, 1, 20)
  const dummy = new T.Object3D(),
    batches = new Map()
  let X, Z, face, mill
  let seed = 193
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  function lot(x, z) {
    X = x + (Math.abs(x) === 55 ? 0.48 * Math.sign(x) : 0)
    Z = z
    face = Math.sign(x) * (Math.abs(x) < 42 ? 1 : -1)
  }
  function position(x, z) {
    return [X + face * z, Z - face * x]
  }
  function wall(x, z, w, d) {
    const [a, b] = position(x, z)
    blocks.push([a - d / 2, b - w / 2, a + d / 2, b + w / 2])
  }
  function draw(x, y, z, w, h, d, c, roll = 0, kind = 'wood', pitch = 0) {
    const [a, b] = position(x, z)
    const key = Math.sign(X) + ':' + Math.round(Z / 38) + ':' + kind
    if (!batches.has(key)) batches.set(key, { kind, parts: [] })
    dummy.position.set(a, y, b)
    dummy.rotation.set(pitch, (face * Math.PI) / 2, roll, 'YXZ')
    dummy.scale.set(w, h, d)
    dummy.updateMatrix()
    batches.get(key).parts.push([dummy.matrix.clone(), new T.Color(c)])
  }
  function cylinder(x, y, z, r, h, c) {
    draw(x, y, z, r, h, r, c, 0, 'drum')
  }
  function solid(x, z, w, h, d, c) {
    draw(x, h / 2, z, w, h, d, c)
    wall(x, z, w, d)
  }
  function canvas(w, h) {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c.getContext('2d')
  }
  // One shared lettering atlas, with all signs and interior clues in one draw.
  const pen = canvas(2048, 2048),
    vertices = [],
    uv = []
  let count = 0
  function sign(title, sub, x, y, z, w, h, paper = '#442022') {
    const col = count % 4,
      row = Math.floor(count++ / 4)
    pen.save()
    pen.translate(col * 512, row * 128)
    pen.fillStyle = paper
    pen.fillRect(0, 0, 512, 128)
    pen.strokeStyle = '#eab866'
    pen.lineWidth = 3
    pen.strokeRect(6, 6, 500, 116)
    pen.lineWidth = 1
    pen.strokeRect(11, 11, 490, 106)
    pen.fillStyle = '#ffe2a8'
    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
    pen.font = '61px Rye,serif'
    pen.fillText(title, 256, 51, 452)
    pen.font = 'bold 23px monospace'
    pen.fillText(sub, 256, 96, 450)
    for (const a of [23, 489]) for (const b of [23, 105]) pen.fillRect(a - 3, b - 3, 6, 6)
    pen.restore()
    draw(x, y, z - 0.09, w + 0.13, h + 0.13, 0.16, ink)
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ]) {
      const [a, b] = position(x + (i - 0.5) * w, z)
      vertices.push(a, y + (j - 0.5) * h, b)
      uv.push((col * 512 + 2 + i * 508) / 2048, 1 - (row * 128 + 126 - 124 * j) / 2048)
    }
  }
  const shade = canvas(64, 64)
  const fade = shade.createRadialGradient(32, 32, 1, 32, 32, 32)
  fade.addColorStop(0, 'white')
  fade.addColorStop(0.42, '#ffffff8f')
  fade.addColorStop(1, '#ffffff00')
  shade.fillStyle = fade
  shade.fillRect(0, 0, 64, 64)
  const map = new T.CanvasTexture(shade.canvas)
  const pool = (dark) =>
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      opacity: dark ? 0.86 : 0.46,
      depthWrite: false,
      blending: dark ? T.NormalBlending : T.AdditiveBlending,
    })
  const types = {
    wood: [cube, timber],
    drum: [drum, new T.MeshStandardMaterial({ roughness: 0.77 })],
    light: [cube, lit],
    shadow: [plane, pool(true)],
    spill: [plane, pool(false)],
  }
  function shadow(x, z, w, d, y = 0.052) {
    draw(x, y, z, w, d, 1, 0, 0, 'shadow', -Math.PI / 2)
  }
  function lamp(x, y, z, ground = 0.132) {
    draw(x, y, z, 0.23, 0.36, 0.23, 0xffde8a, 0, 'light')
    for (const k of sides) {
      draw(x, y + k * 0.21, z, 0.34, 0.07, 0.34, ink)
      for (const j of sides) draw(x + k * 0.119, y, z + j * 0.119, 0.025, 0.4, 0.025, ink)
    }
    draw(x, y + 0.36, z, 0.045, 0.31, 0.045, ink)
    draw(x, ground, z, 5.6, 4.7, 1, 0xff922c, 0, 'spill', -Math.PI / 2)
  }
  function barrel(x, z) {
    cylinder(x, 0.6, z, 0.43, 1.04, oak)
    for (const y of [0.2, 0.95, 1.09]) cylinder(x, y, z, 0.449, 0.065, zinc)
    wall(x, z, 0.88, 0.88)
    shadow(x, z, 2, 2, 0.135)
  }
  function sash(x, y, z, w) {
    draw(x, y, z, w + 0.24, 2, 0.16, ink)
    draw(x, y, z + 0.092, w, 1.78, 0.05, random() > 0.34 ? 0xffbc66 : 0xc6773d, 0, 'light')
    for (const k of [-1, 0, 1]) {
      draw(x + (k * w) / 2, y, z + 0.14, 0.071, 1.87, 0.08, oak)
      draw(x, y + k * 0.91, z + 0.15, w + 0.13, 0.074, 0.08, oak)
    }
    draw(x, y - 1, z + 0.1, w + 0.48, 0.11, 0.43, ivory)
    draw(x, y + 1, z + 0.1, w + 0.39, 0.14, 0.22, ivory)
  }
  function gable(w, y, color) {
    const slope = 0.5
    for (const k of sides) {
      draw((k * w) / 4, y + (w * slope) / 4, 0, w * 0.56 + 0.6, 0.25, 9.3, zinc, -k * Math.atan(slope))
      draw((k * w) / 4, y + (w * slope) / 4, 4.68, w * 0.56 + 0.6, 0.26, 0.14, ivory, -k * Math.atan(slope))
    }
    for (let i = 0; i < 10; i++) draw(0, y + ((i + 0.5) * w) / 40, 0, w * (1 - i / 10), w / 40, 8.35, color)
    draw(0, y + w / 4, 0, 0.36, 0.29, 9.42, ink)
  }
  function clock(y) {
    draw(0, y, 1, 3.3, 4, 3.3, brick)
    for (const h of [-1.57, 1.63, 2]) draw(0, y + h, 1, 3.7, 0.18, 3.7, ivory)
    for (let i = 0; i < 6; i++) draw(0, y + 2.18 + i * 0.23, 1, 3.7 - i * 0.56, 0.25, 3.7 - i * 0.56, zinc)
    cylinder(0, y + 3.99, 1, 0.09, 1.47, gold)
    for (let i = 0; i < 24; i++) {
      const a = (i * tau) / 24
      draw(1.33 * Math.sin(a), y + 1.33 * Math.cos(a), 2.72, 0.37, 0.16, 0.13, gold, -a)
      if (i % 2 === 0) draw(1.09 * Math.sin(a), y + 1.09 * Math.cos(a), 2.79, 0.075, 0.23, 0.06, ink, -a)
    }
    for (let i = 0; i < 10; i++) draw(0, y, 2.69, 2.63, 0.44, 0.04, 0xffdb94, (i * Math.PI) / 10, 'light')
    draw(-0.4, y + 0.23, 2.82, 1.15, 0.086, 0.08, ink, -Math.PI / 6)
    draw(0.23, y + 0.23, 2.83, 0.8, 0.12, 0.07, ink, Math.PI / 4)
  }
  // An uninterrupted center aisle keeps the open doors usable on horseback.
  function house(title, sub, color, style, clue, small = false) {
    const barn = style === 'barn',
      tall = ['hotel', 'depot'].includes(style)
    const w = small ? 8.3 : 9.6,
      h = tall ? 7.2 : barn ? 5 : 4.7,
      half = w / 2
    const paper = color === brick ? '#5c2019' : color === gold ? '#493124' : '#18333a'
    shadow(0, 0, w + 6, 15)
    draw(0, 0.05, 0.95, w, 0.1, 10.6, oak)
    for (let i = 0; i < 24; i++) draw(0, 0.107, 6 - i * 0.44, w, 0.021, 0.42, i % 2 ? 0xa5744a : 0xbf8656)
    solid(0, -4, w, h, 0.24, color)
    for (const k of sides) {
      solid(k * (half - 0.11), 0, 0.22, h, 8.1, color)
      solid(k * (half / 2 + 0.7), 4, half - 1.4, h, 0.26, color)
      for (const j of sides) draw(k * half, h / 2, j * 4, 0.27, h, 0.42, ivory)
      for (const z of [-2.7, -1.3, 0, 1.3, 2.7]) draw(k * half, 1.99, z, 0.37, 4, 0.12, oak)
      for (const y of [0.37, 3.68, h - 0.11]) draw(k * half, y, 0, 0.33, 0.19, 8.37, ivory)
      draw(k * 1.41, 1.86, 4.1, 0.23, 3.7, 0.37, ivory)
      if (barn) {
        for (const j of sides) draw(k * 3.04, 1.88, 4.21, 4.27, 0.19, 0.17, ivory, j * 0.8)
        for (let i = 0; i < 3; i++) {
          const z = 2 - i * 2.35
          solid(k * (half - 1.16), z, 2.13, 1.29, 0.16, oak)
          draw(k * (half - 2.16), 1.01, z, 0.16, 2, 0.18, ivory)
          draw(k * (half - 1.19), 0.49, z - 0.72, 1.65, 0.89, 1.06, straw)
        }
      } else {
        sash((k * (half + 1.4)) / 2, 1.99, 4.19, half - 2.18)
        if (tall) sash(k * 2.99, 5.46, 4.21, 1.48)
        solid(k * (half - 0.56), -0.1, 0.79, 1.04, 5.83, ink)
        draw(k * (half - 0.56), 1.09, -0.1, 1.02, 0.13, 5.98, gold)
        for (let i = 0; i < 8; i++) {
          const ht = 0.22 + random() * 0.49
          draw(
            k * (half - 0.49),
            1.15 + ht / 2,
            i * 0.64 - 2.3,
            0.43,
            ht,
            0.46,
            [brick, pine, straw, blue][i % 4],
          )
        }
      }
      const post = k * (half - 0.35)
      solid(post, 5.86, 0.19, 3.46, 0.19, oak)
      draw(post, 0.49, 5.86, 0.32, 0.8, 0.32, ivory)
      draw(post - k * 0.43, 3.01, 5.86, 1.27, 0.14, 0.14, ivory, -k * 0.78)
      lamp(k * 2.7, 2.86, 5.86)
      draw(k * 2.7, 0.06, 6.12, 6, 6, 1, 0xff9a47, 0, 'spill', -Math.PI / 2)
    }
    draw(0, (h + 3.47) / 2, 4, 2.84, h - 3.47, 0.29, color)
    draw(0, 3.46, 4, w, 0.21, 0.48, ivory)
    draw(0, 3.58, 5.12, w + 0.44, 0.18, 2.46, zinc, 0, 'wood', 0.15)
    draw(0, 3.39, 6.29, w + 0.46, 0.21, 0.19, ivory)
    draw(0, 3.73, 0, w, 0.18, 8.1, ink)
    draw(0, 3.24, 0, 0.05, 0.8, 0.05, ink)
    lamp(0, 2.71, 0)
    if (barn || style === 'depot') gable(w, h, color)
    else {
      draw(0, h, 0, w + 0.46, 0.29, 8.5, zinc)
      draw(0, h + 0.28, 4, w, 0.83, 0.3, color)
      draw(0, h + 0.73, 4, w + 0.4, 0.21, 0.55, ivory)
      for (let i = -5; i <= 5; i++) draw((i * w) / 12, h + 0.51, 4.21, 0.19, 0.24, 0.32, ivory)
      draw(half - 1, h + 0.64, -2.36, 0.83, 1.79, 0.84, brick)
      draw(half - 1, h + 1.53, -2.36, 1.04, 0.19, 1.02, ink)
    }
    if (style === 'depot') clock(h + 3.33)
    sign(
      title,
      sub,
      0,
      tall ? 5.59 : barn ? 5.08 : 4.46,
      4.45,
      tall ? 4.03 : w - 1.64,
      tall ? 1.86 : 1.28,
      paper,
    )
    sign(clue[0], clue[1], 0, 2.12, -3.65, 4.1, 1.17, paper)
    if (!barn) {
      solid(0, -2.6, 4, 1.06, 0.85, oak)
      draw(0, 1.12, -2.6, 4.2, 0.14, 1.05, ivory)
      draw(0, 1.21, -2.52, 0.55, 0.04, 0.4, brick, 0, 'light')
    }
    // Distinct storefront silhouettes. A striped valance, plank shutters
    // and little boxes of merchandise turn the awning into a working shop.
    if (!barn && style !== 'depot') {
      const hue = color === brick ? brick : color === pine ? pine : blue
      for (let i = -9; i <= 9; i++) {
        const u = (w + 0.36) / 19
        draw(i * u, 3.715, 5.16, u - 0.008, 0.075, 2.53, i % 2 ? hue : ivory, 0, 'wood', 0.15)
        draw(i * u, 3.236, 6.41, u - 0.009, 0.39 - 0.027 * (i % 2), 0.053, i % 2 ? hue : ivory)
      }
      for (const s of [-1, 1]) {
        const left = (s * (half + 1.4)) / 2
        for (let l = -4; l <= 4; l++) draw(left + s * 1.48, 1.96 + l * 0.18, 4.43, 0.46, 0.137, 0.13, hue)
        for (let l = 0; l < 3; l++) draw(left, 1.71 + 0.13 * l, 4.39, half - 2.27, 0.064, 0.055, oak)
        // Interior hanging shutters and a display of long-neck bottles.
        for (let j = 0; j < 8; j++) {
          const sx = left + (j - 3.5) * 0.24
          const h = 0.16 + 0.41 * Math.abs(Math.sin(j * 13 + Z))
          draw(sx, 1.13 + h / 2, 4.4, 0.168, h, 0.09, ink)
          draw(sx, 1.16 + h, 4.4, 0.075, 0.17, 0.09, ink)
        }
      }
      for (const j of [-1, 1]) {
        draw(j * (half - 0.45), 3.94, 5.78, 0.17, 1.16, 0.22, oak)
        draw(j * (half - 0.45), 4.24, 5.34, 0.23, 0.18, 1.2, oak)
      }
    }
    barrel(half - 0.86, 4.86)
    shadow(0, -3, w + 1, 4, 0.126)
    // The backs of the inner lots greet riders arriving from Main Street.
    face *= -1
    for (const k of sides) {
      sash(k * (half - 1.6), 2.02, 4.18, 1.28)
      if (tall) sash(k * (half - 1.6), 5.41, 4.18, 1.28)
      draw(k * 0.94, 1.61, 4.23, 0.15, 3.2, 0.2, oak)
      draw(k * 0.48, 1.54, 4.19, 0.91, 2.95, 0.14, ink)
      for (let j = 0; j < 4; j++) draw(k * (0.14 + j * 0.21), 1.52, 4.27, 0.196, 2.83, 0.08, oak)
      draw(k * 0.48, 1.58, 4.34, 2.64, 0.115, 0.06, ivory, k * 1.29)
      draw(k * 0.47, 1.42, 4.4, 0.81, 0.085, 0.08, zinc)
    }
    draw(0, 3.22, 4.59, 2.72, 0.14, 1.21, zinc, 0, 'wood', 0.17)
    lamp(0, 2.67, 4.82, 0.055)
    if (Math.abs(X) < 42) sign(title, 'FRONT ENTRANCE ON THE OTHER SIDE', 0, 4.05, 4.38, 5.51, 1.13, paper)
    face *= -1
  }
  function tower(water) {
    shadow(0, 0, 10, 10)
    const span = water ? 2.16 : 1.55
    for (const k of sides) {
      for (const j of sides) {
        solid(k * span, j * span, 0.28, 8.52, 0.28, oak)
        for (let i = 0; i < 2; i++) {
          const y = 2.16 + i * 4.18
          draw(0, y, k * span, Math.hypot(4.18, span * 2), 0.17, 0.15, oak, j * Math.atan2(4.18, span * 2))
          draw(
            k * span,
            y,
            0,
            0.15,
            0.17,
            Math.hypot(4.18, span * 2),
            oak,
            0,
            'wood',
            j * Math.atan2(4.18, span * 2),
          )
        }
      }
      draw(0, 4.2, k * span, span * 2 + 0.5, 0.23, 0.25, ivory)
    }
    wall(0, 0, span * 2, span * 2)
    draw(0, 8.44, 0, span * 2 + 1, 0.29, span * 2 + 1, ink)
    if (water) {
      cylinder(0, 10.64, 0, 2.77, 4.16, oak)
      for (let i = 0; i < 5; i++) cylinder(0, 8.75 + i * 0.94, 0, 2.82, 0.12, zinc)
      for (let i = 0; i < 10; i++) cylinder(0, 12.84 + i * 0.17, 0, 3.11 - i * 0.29, 0.18, zinc)
      sign('MERCY SWITCH', 'RAILROAD   •   No. 7', 0, 10.65, 2.89, 4.4, 1.58)
    } else {
      draw(0, 9.2, 0, 0.52, 2.22, 0.52, zinc)
      const [a, b] = position(0, 2.22)
      draw(0, 10, 0, 0.34, 0.34, 4.6, zinc)
      mill = new T.InstancedMesh(cube, new T.MeshStandardMaterial(), 36)
      mill.position.set(a, 10, b)
      mill.rotation.order = 'YXZ'
      mill.rotation.y = (face * Math.PI) / 2
      for (let i = 0; i < 12; i++) {
        const angle = (i * tau) / 12
        for (const [j, r, w, h, c] of [
          [0, 1.56, 0.087, 3.17, ink],
          [1, 2.27, 0.84, 1.41, ivory],
          [2, 3.12, 0.98, 0.34, brick],
        ]) {
          dummy.position.set(r * Math.sin(angle), r * Math.cos(angle), j * 0.037)
          dummy.rotation.set(0, j ? 0.36 : 0, -angle, 'ZXY')
          dummy.scale.set(w, h, 0.09)
          dummy.updateMatrix()
          mill.setMatrixAt(i * 3 + j, dummy.matrix)
          mill.setColorAt(i * 3 + j, new T.Color(c))
        }
      }
      scene.add(mill)
      sign('WIND PUMP', 'DRY CREEK   •   1882', 0, 4.24, 2.01, 3.78, 1.09, '#153536')
      solid(0, 3.46, 4.95, 0.77, 1.56, oak)
      draw(0, 0.79, 3.46, 4.65, 0.045, 1.32, 0x538995, 0, 'light')
    }
    for (const k of sides) {
      draw(0, 3.31, k * span, span * 2, 0.19, 0.19, ink)
      lamp(0, 2.8, k * span, 0.06)
    }
  }
  function farm(crop) {
    for (const k of sides) {
      for (let i = -1; i <= 1; i++) {
        solid(k * 4.18, i * 4.49, 0.22, 1.46, 0.22, ivory)
        if (i === 0 && k < 0) solid(0, -4.49, 0.19, 1.45, 0.2, oak)
      }
      for (const y of [0.43, 1.06]) {
        draw(k * 4.18, y, 0, 0.15, 0.12, 9.2, oak)
        if (k < 0) draw(0, y, -4.49, 8.54, 0.12, 0.16, oak)
        draw(k * 3.23, y, 4.49, 2.1, 0.12, 0.15, ivory)
      }
      solid(k * 2.18, 4.49, 0.21, 1.39, 0.21, oak)
      wall(k * 4.18, 0, 0.2, 9)
      wall(k * 3.23, 4.49, 2.1, 0.17)
      if (k < 0) wall(0, -4.49, 8.54, 0.2)
    }
    if (crop) {
      for (const k of [-3, -2, 2, 3]) {
        draw(k, 0.058, 0, 0.86, 0.11, 7.4, 0x71412c)
        for (let i = 0; i < 19; i++) {
          const h = 0.46 + random() * 0.52,
            x = k + random() * 0.28,
            z = i * 0.39 - 3.54
          draw(x, h / 2, z, 0.054, h, 0.055, 0x849044)
          draw(x, h, z, 0.15, 0.41, 0.16, straw, random() - 0.5)
          draw(x - 0.09, h * 0.66, z, 0.38, 0.071, 0.19, 0x838348, -0.65)
        }
      }
    } else {
      for (const k of [-1, 1]) {
        solid(k * 2.7, -1, 1.82, 0.83, 4, straw)
        draw(k * 2.7, 1.26, -1, 1.82, 0.83, 2, 0xce8d38)
        for (const j of sides) draw(k * 2.7 + j * 0.53, 1.26, -1, 0.052, 0.86, 2.04, oak)
        shadow(k * 2.7, -1, 4, 6)
      }
    }
  }
  const plan = [
    [-30, -56],
    [-55, -56, 'HAY & GRAIN', 'BALING   •   SEED', gold, 'barn', ['FEED BILL', 'TWO BAGS   /   SPUR LIVERY']],
    [
      -30,
      -35,
      'RED HEN FARM',
      'EGGS   •   FRESH MILK',
      brick,
      'barn',
      ['MISSING HEN', 'LAST SEEN BY THE WIND PUMP'],
    ],
    [-55, -35],
    [-30, -21],
    [-55, -21, 'DRY CREEK', 'RANCH HOUSE', pine, 'store', ['BRAND BOOK', 'DOUBLE DIAMOND   /   WEST RANGE']],
    [-30, 0, 'wind'],
    [
      -55,
      0,
      'SPUR LIVERY',
      'HORSES   •   TACK   •   STALLS',
      brick,
      'barn',
      ['NIGHT SHIFT', 'BRING THE BAY TO TRACK SEVEN'],
    ],
    [-30, 21, 'FARRIER', 'IRONWORK   •   SHOES', blue, 'barn', ['WORK ORDER', 'RESHOD   /   ONE BAY MARE']],
    [-55, 21],
    [-30, 35],
    [
      -55,
      35,
      'COOPER’S MILL',
      'FLOUR   •   CORN MEAL',
      pine,
      'barn',
      ['FREIGHT WAYBILL', '12 SACKS   /   EASTBOUND'],
    ],
    [
      -30,
      56,
      'CIDER PRESS',
      'DRY CREEK ORCHARD',
      gold,
      'store',
      ['FIRST PRESS', 'APPLE   /   PEAR   /   QUINCE'],
    ],
    [-55, 56],
    [30, -56, 'COAL & ICE', 'COLD STORAGE', blue, 'barn', ['TANK REPORT', 'WATER TOWER   /   FULL']],
    [55, -56, 'water'],
    [
      30,
      -35,
      'PRINT WORKS',
      'THE MORNING STAR',
      brick,
      'store',
      ['LATE EDITION', 'CLOCK STOPS AT TEN TO TWO'],
    ],
    [
      55,
      -35,
      'PARCEL POST',
      'LETTERS   •   MONEY ORDERS',
      gold,
      'store',
      ['RETURN TO SENDER', 'H. COOPER   /   WEST OF TOWN'],
    ],
    [
      30,
      -21,
      'APOTHECARY',
      'HERBS   •   TONICS',
      pine,
      'store',
      ['SHOP NOTICE', 'SAGE GATHERED AT DRY CREEK'],
    ],
    [
      55,
      -21,
      'FREIGHT',
      'MERCHANDISE   •   EXPRESS',
      brick,
      'barn',
      ['UNCLAIMED', '12 SACKS FROM COOPER’S MILL'],
    ],
    [
      30,
      0,
      'TELEGRAPH',
      'NIGHT OPERATOR   •   WIRE SERVICE',
      blue,
      'store',
      ['WIRE   /   01:50', 'HOLD THE TRAIN FOR THE BAY MARE'],
    ],
    [55, 0, 'DEPOT', 'MERCY SWITCH', brick, 'depot', ['TRACK SEVEN', '01:50   /   EASTBOUND DELAYED']],
    [
      30,
      21,
      'WATCHMAKER',
      'CLOCKS   •   REPAIRS',
      gold,
      'store',
      ['REPAIR TICKET', 'DEPOT CLOCK   /   SPRING BROKEN'],
    ],
    [55, 21, 'CHINA & TEA', 'DRY GOODS', pine, 'store', ['JUST UNPACKED', 'CEYLON   /   4 CHESTS']],
    [
      30,
      35,
      'LANTERN',
      'HOTEL   •   BATHS',
      brick,
      'hotel',
      ['GUEST BOOK', 'ROOM 7   /   THE NIGHT OPERATOR'],
    ],
    [
      55,
      35,
      'CARRIAGES',
      'WHEELS   •   AXLES',
      blue,
      'barn',
      ['SHOP NOTICE', 'SPARE WHEELS SENT TO THE FARM'],
    ],
    [
      30,
      56,
      'DINING ROOM',
      'SERVED ALL NIGHT',
      pine,
      'store',
      ['TODAY’S SPECIAL', 'RED HEN EGGS   /   CORN BREAD'],
    ],
    [
      55,
      56,
      'SADDLERY',
      'BRIDLES   •   HARNESS',
      gold,
      'store',
      ['COLLECTION', 'NIGHT RIDER   /   ONE SADDLE'],
    ],
  ]
  for (const [x, z, title, sub, color, style, clue] of plan) {
    lot(x, z)
    if (!title) farm(x === -30 || z === -35)
    else if (!sub) tower(title === 'water')
    else house(title, sub, color, style, clue, Math.abs(z) === 56)
  }
  // Street-spanning garlands above Lantern Row.
  for (const cross of [-35, 0, 21, 35, 56]) {
    lot(42, cross)
    for (let i = -16; i <= 16; i++) {
      const u = i / 16,
        height = 5.1 + 1.7 * u * u
      draw(0, height, u * 6.8, 0.045, 0.05, 0.48, ink, 0, 'wood', -0.5 * u)
      if (i % 2 === 0) {
        draw(0, height - 0.12, u * 6.8, 0.06, 0.24, 0.06, ink)
        draw(0, height - 0.34, u * 6.8, 0.16, 0.24, 0.16, i % 4 ? ivory : 0xff9a42, 0, 'light')
      }
    }
    for (const k of sides) {
      draw(0, 5.06, k * 6.8, 0.16, 3.9, 0.16, oak)
      draw(0, 6.93, k * 6.8, 0.28, 0.14, 0.28, gold)
    }
  }
  const letters = new T.BufferGeometry()
  letters.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  letters.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  const atlas = new T.CanvasTexture(pen.canvas)
  atlas.colorSpace = T.SRGBColorSpace
  atlas.anisotropy = 4
  scene.add(new T.Mesh(letters, new T.MeshBasicMaterial({ map: atlas })))
  for (const { kind, parts } of batches.values()) {
    const [geometry, material] = types[kind]
    const mesh = new T.InstancedMesh(geometry, material, parts.length)
    parts.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, color)
    })
    mesh.castShadow = mesh.receiveShadow = kind === 'wood'
    scene.add(mesh)
  }
  return function updateBorough(t, x, z) {
    if (Math.hypot(x + 30, z) < 125) mill.rotation.z = -t * 0.52 - 0.19 * Math.sin(t * 0.83)
  }
}
