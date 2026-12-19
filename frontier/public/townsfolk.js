import * as T from 'three'
import { makeActor } from './actors.js'
import { mount } from './horses.js'

const shade = new T.MeshBasicMaterial({
  color: 0x20161a,
  transparent: true,
  opacity: 0.38,
  depthWrite: false,
})
const footprint = new T.CircleGeometry(1, 16).rotateX(-Math.PI / 2)
const ease = (u) => u * u * (3 - 2 * u)

// Scenic actors stay out of player lists, matchmaking and collision data.
// Each lane is checked once against the finished street's prop footprints.
export function buildTownsfolk(scene, blocks) {
  const routes = []
  function lane(name, x, z, endX, endZ, speed, offset, skin, look, action = '') {
    const mounted = action === 'ride'
    const pad = mounted ? 1.65 : 0.66
    const dx = endX - x,
      dz = endZ - z
    const length = Math.hypot(dx, dz)
    const east = dx !== 0
    // Keep an alternate lane available when props move during town edits.
    const shift = [0, 0.65, -0.65, 1.25, -1.25].find((s) => {
      const a = x + (east ? 0 : s),
        b = z + (east ? s : 0)
      return !blocks.some(
        ([l, n, r, f]) => a - pad < r && a + dx + pad > l && b - pad < f && b + dz + pad > n,
      )
    })
    if (shift === undefined) return
    if (east) z += shift
    else x += shift
    const actor = makeActor(skin, look)
    const horse = mounted ? mount(1.16) : null
    const root = new T.Group()
    root.name = name
    root.add(actor.root)
    if (horse) root.add(horse.root)
    root.traverse((part) => {
      if (part.isMesh) part.castShadow = false
    })
    const shadow = new T.Mesh(footprint, shade)
    shadow.scale.set(horse ? 0.56 : 0.44, 1, horse ? 1.3 : 0.32)
    shadow.position.y = 0.024
    root.add(shadow)
    root.visible = false
    scene.add(root)
    const heading = Math.atan2(-dx, -dz)
    const ramp = horse ? 1.3 : 0.64
    const duration = length / speed + ramp
    const pause = horse ? 3.6 : 2.85
    let next = 0
    routes.push((t, px, pz) => {
      if (t < next) return
      const clock = (t + offset) % (2 * (duration + pause))
      const back = clock >= duration + pause
      const time = back ? clock - duration - pause : clock
      const remaining = Math.max(0, duration - time)
      const stride = Math.min(1, time / ramp, remaining / ramp)
      const distance =
        time < ramp
          ? (speed * time ** 2) / (2 * ramp)
          : remaining < ramp
            ? length - (speed * remaining ** 2) / (2 * ramp)
            : speed * (time - ramp / 2)
      const progress = back ? 1 - distance / length : distance / length
      const a = x + dx * progress,
        b = z + dz * progress
      const d2 = (a - px) ** 2 + (b - pz) ** 2
      root.visible = d2 > (horse ? 3.3 : 1.1) && d2 < 48 ** 2
      next = t + (d2 > 48 ** 2 ? 0.35 : d2 > 26 ** 2 ? 1 / 12 : d2 > 14 ** 2 ? 1 / 24 : 0)
      if (!root.visible) return
      const turn = ease(T.MathUtils.clamp((time - duration) / (pause * 0.68), 0, 1))
      root.position.set(a, 0, b)
      root.rotation.y = heading + Math.PI * (back ? 1 - turn : turn)
      if (horse) {
        horse.pose(t, stride)
        actor.root.position.y = 1.09 + horse.bounce
      }
      const greet = time > duration + 0.96 && time < duration + pause - 0.25
      actor.update(t, (stride * speed) / 2.28, action || (greet ? 'wave' : ''))
    })
  }
  lane('Deputy', -5.8, -23, -5.8, 24, 1.62, 22, 0, { accent: 1, mustache: 1 })
  lane('Depot porter', 5.85, -18, 5.85, 23, 1.26, 40, 2, { hat: 5, mustache: 2 }, 'carry')
  lane('Prospector', 1.4, -26, 1.4, 13, 1.45, 11, 3, { hat: 2, mustache: 5 })
  lane('Ranch courier', -42, -38, -42, 38, 3.9, 8, 1, { hat: 4, accent: 2 }, 'ride')
  lane('Ranch hand', -39, 3, -39, 29, 1.38, 3, 5, { hat: 2, mustache: 6 }, 'carry')
  lane('Shopkeeper', 42, -31, 42, 23, 1.38, 5, 4, { hat: 3, accent: 5 })
  lane('Stock clerk', 44, -15, 44, 31, 1.59, 21, 0, { hat: 5 }, 'carry')
  lane('North scout', -30, -47, 21, -47, 1.88, 10, 5, { hat: 4, accent: 3 })
  lane('Prospect foreman', -10, -53, 5.4, -53, 1.35, 4, 2, { hat: 4, mustache: 3 }, 'carry')
  lane('Conductor', -19, 66, 6, 66, 1.29, 13, 1, { hat: 2, accent: 2 })
  lane('Mail runner', -11, 59, 8, 59, 1.58, 18, 5, { hat: 1, mustache: 2 }, 'carry')
  lane('South scout', -24, 47, 34, 47, 1.69, 25, 2, { hat: 1, mustache: 7 })
  return (t, x, z) => {
    for (const tick of routes) tick(t, x, z)
  }
}
