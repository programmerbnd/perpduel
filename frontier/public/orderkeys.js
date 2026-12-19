import * as T from 'three'
// A local control surface, illuminated only by confirmed position changes.
const box = new T.BoxGeometry(),
  face = new T.PlaneGeometry(),
  ray = new T.Raycaster()
const edge = new T.MeshStandardMaterial({ color: 0x666666, metalness: 0.58, roughness: 0.32 })
const dark = new T.MeshStandardMaterial({ color: 0x151515 })
function stamp(text, hot) {
  const c = document.createElement('canvas')
  c.width = 416
  c.height = 168
  const g = c.getContext('2d')
  g.fillStyle = hot
    ? text.includes('LONG')
      ? '#71ffd1'
      : text.includes('SHORT')
        ? '#ff937a'
        : '#fffdf4'
    : '#111'
  g.fillRect(0, 0, 416, 168)
  g.strokeStyle = hot ? '#191919' : '#aaa'
  g.lineWidth = 4
  g.strokeRect(6, 6, 404, 156)
  g.fillStyle = g.strokeStyle
  g.textBaseline = 'middle'
  g.font = 'bold 60px IBM'
  g.textAlign = 'center'
  g.fillText(text, 208, 87, 364)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshBasicMaterial({ map })
}
let paints
export function makeKeys(scene, x, z) {
  const origin = new T.Group(),
    deck = new T.Group()
  origin.position.set(x, 0, z)
  scene.add(origin)
  origin.add(deck)
  deck.position.set(0, 1.122, 1.235)
  deck.rotation.x = -0.95
  const part = (parent, geo, mat, x, y, z, w, h, d) => {
    const mesh = new T.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    parent.add(mesh)
    return mesh
  }
  part(deck, box, edge, 0, 0, -0.037, 1.502, 0.248, 0.071)
  part(deck, box, dark, 0, 0, 0, 1.484, 0.233, 0.02)
  paints ??= ['1  LONG', '2  FLAT', '3  SHORT'].map((v) => [stamp(v, false), stamp(v, true)])
  const keys = paints.map((m, i) => {
    const o = new T.Group()
    deck.add(o)
    o.position.x = (i - 1) * 0.49
    const body = part(o, box, edge, 0, 0, 0.021, 0.465, 0.203, 0.046)
    body.userData.side = 1 - i
    const top = part(o, face, m[0], 0, 0, 0.045, 0.45, 0.187, 1)
    return { body, top, o }
  })
  const targets = keys.map((k) => k.body)
  origin.visible = false
  let hot = null,
    pressed = null,
    when = 0
  function hit(camera, element, e) {
    if (!origin.visible) return null
    const r = element.getBoundingClientRect()
    ray.setFromCamera(
      { x: ((e.clientX - r.left) * 2) / r.width - 1, y: 1 - ((e.clientY - r.top) * 2) / r.height },
      camera,
    )
    return ray.intersectObjects(targets, false)[0]?.object.userData.side ?? null
  }
  return {
    hit,
    hover: (v) => (hot = v),
    press(side) {
      when = performance.now()
      pressed = side
    },
    update(q, me, angle, visible) {
      const v = q?.seats.find((s) => s.id === me)
      origin.visible =
        visible &&
        q?.phase === 'live' &&
        !!v &&
        !v.liquidated &&
        !['void', 'paused', 'stale'].includes(q.feedStatus)
      if (!origin.visible) {
        hot = null
        return
      }
      origin.rotation.y = angle

      keys.forEach(({ o, top }, i) => {
        const side = 1 - i
        top.material = paints[i][+(v?.side === side)]
        const age = (performance.now() - when) / 165
        o.position.z =
          (hot === side ? 0.014 : 0) - (side === pressed && age < 1 ? 0.031 * Math.sin(age * Math.PI) : 0)
      })
    },
  }
}
