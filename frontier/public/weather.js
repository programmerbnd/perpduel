import * as T from 'three'
import { plotCounty } from './county.js'
function sprite(text, x, y, z, scale, scene) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 124
  const g = c.getContext('2d')
  g.fillStyle = '#121212'
  g.fillRect(0, 0, 512, 124)
  g.strokeStyle = '#dbc'
  g.lineWidth = 5
  g.strokeRect(5, 5, 502, 114)
  g.fillStyle = '#faf6ec'
  g.font = '54px Rye'
  g.textAlign = 'center'
  g.fillText(text, 256, 78, 474)
  const m = new T.CanvasTexture(c)
  m.colorSpace = T.SRGBColorSpace
  const s = new T.Mesh(new T.PlaneGeometry(scale, (scale * 124) / 512), new T.MeshBasicMaterial({ map: m }))
  s.position.set(x, y, z)
  s.rotation.y = Math.PI
  scene.add(s)
}
export function visuals(s, f) {
  if (f !== 0) return
  s.fog = new T.FogExp2(0x251521, 0.016)
  const group = new T.Group()
  s.add(group)
  const cube = new T.BoxGeometry(),
    mats = new Map()
  function box(x, y, z, w, h, d, color) {
    if (!mats.has(color)) mats.set(color, new T.MeshBasicMaterial({ color }))
    const obj = new T.Mesh(cube, mats.get(color))
    obj.position.set(x, y, z)
    obj.scale.set(w, h, d)
    group.add(obj)
    return obj
  }
  box(0, 1.95, 12.33, 3.54, 3.9, 0.16, 0x151515)
  for (let i = -1; i <= 1; i += 2) {
    box(i * 1.6, 1.85, 12.09, 0.22, 3.7, 0.3, 0x525252)
    box(i * 0.72, 1.66, 12.2, 1.39, 3.32, 0.08, 0x393939)
    for (let j = 0; j < 7; j++) box(i * (j * 0.2 + 0.1), 1.7, 12.12, 0.047, 3.21, 0.13, 0x181818)
    for (let j = 0; j < 4; j++) box(i * 0.72, 0.14 + j * 1.02, 12.06, 1.39, 0.085, 0.12, 0x858585)
    box(i * 0.18, 1.68, 11.94, 0.082, 0.72, 0.12, 0xececec)
  }
  box(0, 3.9, 12.05, 3.83, 0.98, 0.17, 0x1e1e1e)
  sprite('◆   LIFT   ◆', 0, 3.9, 11.89, 3.5, s)
  for (let i = -4; i <= 4; i++) box(i * 0.35, 4.55, 12, 0.12, 0.12, 0.12, 0xfff9dd)
  // Light falls across the planks at the door.
  const c = document.createElement('canvas')
  c.width = c.height = 256
  let g = c.getContext('2d')
  const fall = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  fall.addColorStop(0, 'rgba(255,244,225,.25)')
  fall.addColorStop(1, 'rgba(255,244,225,0)')
  g.fillStyle = fall
  g.fillRect(0, 0, 256, 256)
  const map = new T.CanvasTexture(c),
    mat = new T.MeshBasicMaterial({ map, blending: T.AdditiveBlending, transparent: true, depthWrite: false })
  for (let [x, z] of [
    [0, 11],
    [0, -8.8],
    [-5.5, -8.8],
    [5.5, -8.8],
    [-11, 0],
    [11, 0],
    [18, 0.6],
    [-18, 0],
  ]) {
    const glow = new T.Mesh(new T.PlaneGeometry(5, 5), mat)
    glow.rotation.x = -Math.PI / 2
    glow.position.set(x, 0.06, z)
    s.add(glow)
  }
}
export function mapDraw(canvas, x, z, yaw, floor, all, id, stops, levels, target, blocks) {
  const g = canvas.getContext('2d')
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.fillStyle = '#101010df'
  g.fillRect(0, 0, 336, 202)
  g.translate(168, 101)
  const k = floor === 3 ? 3.2 : floor ? 6.95 : 5.93
  g.scale(k, k)
  g.strokeStyle = '#e4e4dd'
  g.lineWidth = 0.18
  g.fillStyle = '#393939'
  if (!floor) {
    g.fillRect(-27, -11, 54, 22)
    g.fillRect(-11, -13, 22, 26)
  } else if (floor === 3) plotCounty(g, x, z)
  else g.fillRect(-15, -13, 30, 26)
  g.fillStyle = floor === 3 ? '#110e17' : '#161616'
  for (const [a, b, c, d] of blocks) g.fillRect(a, b, c - a, d - b)
  stops.forEach(([a, b], i) => {
    if (levels[i] !== floor) return
    if (i === target) {
      g.strokeStyle = 'white'
      g.beginPath()
      g.arc(a, b, 2.4, 0, Math.PI * 2)
      g.stroke()
    }
    g.fillStyle = i === target ? 'white' : '#b1b1b1'
    g.font = floor === 3 ? 'bold 4.5px monospace' : 'bold 2.8px monospace'
    g.textAlign = 'center'
    g.fillText(i >= 16 ? (i >= 19 && i <= 25 ? '◆' : '•') : i < 8 ? i + 1 : '•', a, b + 0.87)
  })
  for (let v of all.values())
    if (v.id !== id && v.floor === floor) {
      g.fillStyle = '#fafafa'
      g.beginPath()
      g.arc(v.x, v.z, 0.76, 0, 2 * Math.PI)
      g.fill()
    }
  g.translate(x, z)
  g.rotate(-yaw)
  g.beginPath()
  g.moveTo(0, -2.05)
  g.lineTo(1.18, 1.42)
  g.lineTo(0, 0.95)
  g.lineTo(-1.18, 1.42)
  g.closePath()
  g.fillStyle = '#fff'
  g.strokeStyle = '#000'
  g.lineWidth = 0.37
  g.stroke()
  g.fill()
}
export function ambience() {
  let ctx,
    channels = [],
    last = 0
  return {
    start(ac) {
      if (ctx) return
      ctx = ac
      for (let freq of [220, 920, 465]) {
        let clip = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate),
          d = clip.getChannelData(0)
        for (let j = 0; j < d.length; j++) d[j] = (Math.random() - 0.5) * 2
        let src = ctx.createBufferSource(),
          low = ctx.createBiquadFilter(),
          v = ctx.createGain()
        src.buffer = clip
        src.loop = true
        low.type = 'lowpass'
        low.frequency.value = freq
        v.gain.value = 0
        src.connect(low).connect(v).connect(ctx.destination)
        src.start()
        channels.push(v)
      }
    },
    update(t, f, settings, enabled) {
      if (!ctx || t - last < 0.15) return
      last = t
      const level = enabled && settings.ambient ? settings.volume : 0
      channels.forEach((n, i) =>
        n.gain.setTargetAtTime(
          i === (f === 3 ? 2 : f > 3 ? 0 : f)
            ? level * (0.055 + 0.023 * Math.sin(t * 0.91) + 0.013 * Math.sin(t * 1.45))
            : 0,
          ctx.currentTime,
          0.32,
        ),
      )
    },
  }
}
