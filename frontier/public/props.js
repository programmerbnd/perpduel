import * as T from 'three'
import { spill } from './materials.js'
// Original Sketchfab exports and CC BY 4.0 credits in public/props/credits.html.
// Only the two bundled assets use this narrow loader: tightly packed buffer
// views, U32 indices, one triangle list and one embedded JPEG. Both are Z-up.
async function readProp(key) {
  const response = await fetch('/props/' + key + '.glb')
  if (!response.ok) throw Error('Missing ' + key)
  const bytes = await response.arrayBuffer(),
    dv = new DataView(bytes)
  const size = dv.getUint32(12, true),
    start = 28 + size
  const data = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, size)))
  const mesh = data.meshes[0].primitives[0]
  const view = (i) => start + (data.bufferViews[i].byteOffset || 0)
  function attribute(i, dim, ctor = Float32Array) {
    const a = data.accessors[i],
      offset = view(a.bufferView) + (a.byteOffset || 0)
    return new T.BufferAttribute(new ctor(bytes, offset, a.count * dim), dim)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', attribute(mesh.attributes.POSITION, 3))
  geo.setAttribute('normal', attribute(mesh.attributes.NORMAL, 3))
  geo.setAttribute('uv', attribute(mesh.attributes.TEXCOORD_0, 2))
  geo.setIndex(attribute(mesh.indices, 1, Uint32Array))
  const tex = data.images[0]
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(bytes, view(tex.bufferView), data.bufferViews[tex.bufferView].byteLength)], {
      type: tex.mimeType,
    }),
  )
  let map
  try {
    map = await new T.TextureLoader().loadAsync(url)
  } finally {
    URL.revokeObjectURL(url)
  }
  map.flipY = false
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  geo.rotateX(-Math.PI / 2)
  geo.center()
  geo.computeBoundingBox()
  const dims = geo.boundingBox.getSize(new T.Vector3())
  geo.translate(0, dims.y / 2, 0)
  const template = new T.Mesh(geo, new T.MeshStandardMaterial({ map, roughness: 0.75 }))
  template.name = data.asset.extras.title
  return { template, dims }
}
export function addProps(scene, floor, blocks = []) {
  if (floor !== 3) return
  const add = async (key, places) => {
    const { template, dims } = await readProp(key)
    for (const [x, z, h, yaw] of places) {
      const mesh = template.clone()
      mesh.position.set(x, 0.008, z)
      mesh.rotation.y = yaw
      mesh.scale.setScalar(h / dims.y)
      mesh.castShadow = mesh.receiveShadow = true
      scene.add(mesh)
      const w = (dims.x * h) / dims.y,
        d = (dims.z * h) / dims.y
      const shade = spill(scene, x, 0.032, z, w * 1.43, d * 1.51, 0.8, true)
      shade.rotation.order = 'YXZ'
      shade.rotation.y = yaw
      const { min, max } = new T.Box3().setFromObject(mesh)
      blocks.push([min.x, min.z, max.x, max.z])
    }
  }
  return Promise.allSettled([
    add('cart', [
      [47.1, 25.6, 1.46, 0.16],
      [-46.7, -25.4, 1.44, -0.23],
      [-25.5, 64.5, 1.56, 1.28],
      [-8, 14.42, 1.48, -Math.PI / 2 + 0.035],
      [8, -5.65, 1.38, -Math.PI / 2],
    ]),
    add('barrel', [
      [48.3, 24.7, 1.07, 0.14],
      [-24.3, 65.8, 1.14, 1.28],
      [-23.3, 65.3, 0.85, 0.22],
      [-9.83, 15.55, 1.18, 0.2],
      [-9.83, 14.35, 1.1, -0.42],
      [9.75, -4.58, 1.2, 1.43],
      [9.9, -5.86, 1, 0.21],
      [-8.9, -14, 1.14, 0.1],
      [8.7, 14.02, 1.2, 0.58],
    ]),
  ]).then((results) => {
    for (const r of results)
      if (r.status === 'rejected') console.warn('Skipping unavailable street prop', r.reason)
  })
}
