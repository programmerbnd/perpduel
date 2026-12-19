import * as T from 'three'
const sources = {
  dirt: 'gravelly_sand',
  wood: 'wood_planks_dirt',
  stone: 'cobblestone_floor_08',
  metal: 'metal_plate_02',
  fabric: 'leather_white',
}
const base = new Map()
export function surface(type, x = 1, y = 1) {
  const key = type + ' ' + x + ' ' + y
  if (base.has(key)) return base.get(key)
  const tex = new T.TextureLoader().load('/surfaces/' + sources[type] + '.jpg', (t) => {
    const c = document.createElement('canvas')
    c.width = t.image.width
    c.height = t.image.height
    const g = c.getContext('2d', { willReadFrequently: true })
    g.drawImage(t.image, 0, 0)
    const frame = g.getImageData(0, 0, c.width, c.height),
      p = frame.data
    let sum = 0
    for (let i = 0; i < p.length; i += 4) {
      sum += 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]
    }
    const mean = (sum * 4) / p.length
    for (let i = 0; i < p.length; i += 4) {
      const l = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]
      for (let j = 0; j < 3; j++) p[i + j] = 165 + (l - mean) * 1.16 + (p[i + j] - l) * 0.66
    }
    g.putImageData(frame, 0, 0)
    t.image = c
    t.needsUpdate = true
  })
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.repeat.set(x, y)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  base.set(key, tex)
  return tex
}
// World-space grain on the large batches keeps building surfaces in scale.
export function finish(type, scale = 0.28) {
  const m = new T.MeshStandardMaterial({
    roughness: type === 'metal' ? 0.36 : 0.78,
    metalness: type === 'metal' ? 0.34 : 0.02,
  })
  const map = surface(type)
  m.onBeforeCompile = (s) => {
    s.uniforms.grainMap = { value: map }
    s.vertexShader =
      'varying vec2 timber;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
 vec3 point=(instanceMatrix*vec4(transformed,1.)).xyz;
 vec3 face=abs(mat3(instanceMatrix)*normal);
 timber=(face.y>face.x&&face.y>face.z?point.xz:face.x>face.z?point.zy:point.xy)*${scale.toFixed(3)};
 #include <project_vertex>`,
      )
    s.fragmentShader =
      'uniform sampler2D grainMap; varying vec2 timber;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
 diffuseColor.rgb *= clamp(texture2D(grainMap,timber).rgb*2.45,vec3(.2),vec3(1.8));`,
      )
  }
  m.customProgramCacheKey = () => type + scale
  return m
}
export function spill(s, x, y, z, w, h, alpha = 0.4, dark = false) {
  const map = glow()
  const o = new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({
      map,
      color: dark ? 0 : 0xffad5a,
      transparent: true,
      opacity: alpha,
      blending: dark ? T.NormalBlending : T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  o.rotation.x = -Math.PI / 2
  o.position.set(x, y, z)
  s.add(o)
  return o
}
let mist
function glow() {
  if (mist) return mist
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d'),
    v = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  v.addColorStop(0, '#fff')
  v.addColorStop(0.36, '#ffffff83')
  v.addColorStop(1, '#ffffff00')
  g.fillStyle = v
  g.fillRect(0, 0, 128, 128)
  return (mist = new T.CanvasTexture(c))
}
export function lamps(scene, level) {
  const hall = level === 4
  const points = hall
    ? [
        [-5, -5],
        [5, -5],
        [-9, 5],
        [9, 5],
      ]
    : [
        [-4, -2],
        [4, -2],
        [-4, 6],
        [4, 6],
      ]
  const metal = new T.MeshStandardMaterial({ color: 0x999999, roughness: 0.22, metalness: 0.68 })
  const lit = new T.MeshBasicMaterial({ color: 0xffd793 })
  for (const [x, z] of points) {
    function tube(r, b, h, y, m) {
      const o = new T.Mesh(new T.CylinderGeometry(r, b, h, 32), m)
      o.position.set(x, y, z)
      scene.add(o)
    }
    tube(0.019, 0.019, 3.72, 5.8, metal)
    tube(0.09, 0.37, 0.24, 4.24, metal)
    tube(0.31, 0.25, 0.51, 3.87, lit)
    tube(0.28, 0.16, 0.12, 3.56, metal)
    const l = new T.Sprite(
      new T.SpriteMaterial({
        map: glow(),
        color: 0xffad56,
        transparent: true,
        opacity: 0.31,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    )
    l.position.set(x, 3.86, z)
    l.scale.set(3.5, 3.5, 1)
    scene.add(l)
    spill(scene, x, 0.045, z, 7, 7, 0.23)
  }
  const light = new T.PointLight(0xffb467, hall ? 20 : 26, 12, 2)
  light.position.set(0, 4.6, -2)
  scene.add(light)
  if (hall) {
    spill(scene, 0, 0.035, -3, 8, 6, 0.68, true)
    for (const side of [-1, 1])
      for (let i = 0; i < 3; i++) spill(scene, side * 12, 0.04, -7 + i * 7, 4, 6, 0.6, true)
  }
}
