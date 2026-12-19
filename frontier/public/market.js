import { makeKeys } from './orderkeys.js'
import * as T from 'three'
import { makeExchange } from './exchange.js'
import { makeDesk } from './desks.js'
import { makeActor } from './actors.js'
import { place } from './places.js'
const capacities = [2, 8, 8, 2, 0, 0, 6, 2]
export const tradingSeat = (i) => Boolean(capacities[i])
export function traderPose(q, id, locations) {
  if (!q || !tradingSeat(q.id)) return null
  const i = q.seats.findIndex((v) => v.id === id)
  if (i < 0) return null
  const angle = place(i, q.cap),
    [cx, cz] = locations[q.id]
  return { angle, cx, cz, x: cx + Math.sin(angle) * 2.58, z: cz + Math.cos(angle) * 2.58 }
}
export function marketFloor(area, world, indices, locations) {
  const items = indices.map((i) => {
    const [x, z, name] = locations[i]
    const desk = makeDesk(area, x, z, capacities[i]),
      board = makeExchange(area, x, z)
    world.blocks.push(...desk.blocks)
    const empty = {
      id: i,
      name,
      seats: [],
      cap: capacities[i],
      phase: 'idle',
      history: [100],
      price: 100,
      winners: [],
    }
    return { i, x, z, desk, board, pad: makeKeys(area, x, z), empty, bots: new Map() }
  })
  world.pads = new Map(items.map((item) => [item.i, item.pad]))
  return (t, tables, me, seat, x, z, inspect) => {
    for (const item of items) {
      const { i, desk, board, bots } = item,
        q = tables[i] ?? item.empty
      const angle =
        seat === i ? (traderPose(q, me, locations)?.angle ?? 0) : Math.atan2(x - item.x, z - item.z)
      // Keep both ends readable. A spectator reads from the closest edge.
      const orient = seat === i ? angle : (Math.round(angle / (Math.PI / 2)) * Math.PI) / 2
      board.update(t, q, me, orient, i === seat && inspect)
      desk.update(t, q, me, orient, i === seat && inspect)
      item.pad.update(q, me, orient, i === seat && !inspect)
      for (const [id, n] of bots) n.root.visible = false
      for (const [k, p] of q.seats.entries()) {
        if (!p.bot) continue
        let n = bots.get(p.id)
        if (!n) {
          n = makeActor((k + i + 2) % 6, { mustache: 2 + (k % 4), hat: 1 + (k % 3), face: k % 3, accent: 1 })
          area.add(n.root)
          bots.set(p.id, n)
        }
        const a = traderPose(q, p.id, locations)
        n.root.visible = true
        n.root.position.set(a.x, 0, a.z)
        n.root.rotation.y = a.angle
        n.update(t + k, 0, 'sit', false)
      }
    }
  }
}
const target = new T.Vector3()
export function setTradingCamera(cam, pose, dt, zoom, pan, tilt) {
  const a = pose.angle
  const ease = 1 - Math.exp(-11 * dt)
  const portrait = cam.aspect < 1
  const dist = zoom ? 0.55 : 2.58
  const h = zoom ? 2.51 : 1.87
  target.set(pose.cx + Math.sin(a) * dist, h, pose.cz + Math.cos(a) * dist)
  cam.position.lerp(target, ease)
  const yaw = cam.rotation.y,
    diff = a + pan - yaw
  cam.rotation.set(
    T.MathUtils.lerp(cam.rotation.x, (zoom ? -1.23 : -0.39) + tilt, ease),
    yaw + Math.atan2(Math.sin(diff), Math.cos(diff)) * ease,
    0,
    'YXZ',
  )
  const fov = zoom
    ? Math.max(74, (2 * Math.atan(1.2 / cam.aspect) * 180) / Math.PI)
    : portrait
      ? Math.min(112, (2 * Math.atan(0.93 / cam.aspect) * 180) / Math.PI)
      : 68
  cam.fov = T.MathUtils.lerp(cam.fov, fov, ease)
  cam.updateProjectionMatrix()
}
