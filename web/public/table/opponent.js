import * as T from 'three'
import { makeActor } from './actors.js'

// Frontier's rider, with independently posed wrists. All distances are in metres
// in the chair frame. -Z is forward and the rail lies 53.5 cm from the chair.
const down = new T.Vector3(0, -1, 0)
const clamp = (f) => Math.min(1, Math.max(0, f))
const curve = (f) => clamp(f) ** 2 * (3 - 2 * clamp(f))
const gesture = (t, enter, hold, exit) => curve(t / enter) * (1 - curve((t - hold) / exit))

// Bevel each part before batching into a single geometry per animated joint.
function leatherwork(parent, name, assemble) {
  const positions = [], normals = [], colors = [], indices = []
  const sample = new T.BoxGeometry(1, 1, 1, 5, 5, 5)
  const a = new T.Vector3(), p = new T.Vector3(), n = new T.Vector3(), rot = new T.Euler(), tint = new T.Color()
  const edge = (f, size, r) => Math.sign(f) * (size / 2 - r * Math.min(1, (0.5 - Math.abs(f)) * 2.5))
  function part(color, x, y, z, w, h, d, rad, pitch = 0, yaw = 0, roll = 0) {
    const base = positions.length / 3
    const r = Math.min(rad, w * 0.48, h * 0.48, d * 0.48)
    tint.set(color)
    rot.set(pitch, yaw, roll)
    for (let i = 0; i < sample.attributes.position.count; i++) {
      p.fromBufferAttribute(sample.attributes.position, i)
      p.set(edge(p.x, w, r), edge(p.y, h, r), edge(p.z, d, r))
      n.set(Math.sign(p.x) * (w / 2 - r), Math.sign(p.y) * (h / 2 - r), Math.sign(p.z) * (d / 2 - r))
      a.copy(n)
      n.subVectors(p, a).normalize()
      if (!n.lengthSq()) n.fromBufferAttribute(sample.attributes.normal, i)
      p.copy(a).addScaledVector(n, r).applyEuler(rot)
      n.applyEuler(rot)
      positions.push(p.x + x, p.y + y, p.z + z)
      normals.push(n.x, n.y, n.z)
      colors.push(tint.r, tint.g, tint.b)
    }
    for (let i = 0; i < sample.index.count; i++) indices.push(base + sample.index.getX(i))
  }
  assemble(part)
  sample.dispose()
  const g = new T.BufferGeometry()
  for (const [key, values] of [['position',positions],['color',colors],['normal',normals]])
    g.setAttribute(key, new T.Float32BufferAttribute(values, 3))
  g.setIndex(indices)
  const mesh = new T.Mesh(g, new T.MeshStandardMaterial({vertexColors:true, roughness:0.61}))
  mesh.name = name
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function makeGlove(frame, s) {
  const upper = leatherwork(frame, 'Cuff', (part) => {
    part(0x273946,0,-0.153,0,0.178,0.36,0.158,0.05)
    part(0xb24c27,0,-0.287,0,0.188,0.077,0.174,0.021)
    for (const y of [-0.318,-0.257]) part(0xefac4d,0,y,0,0.19,0.01,0.175,0.006)
  })
  const hand = leatherwork(frame, 'Riding glove', (part) => {
    part(0x553128,0,0,-0.043,0.195,0.116,0.171,0.047)
    part(0x84513c,0,0.034,-0.042,0.17,0.067,0.139,0.03)
    part(0x3b2220,0,0.005,0.017,0.207,0.137,0.057,0.022)
    part(0xf2b85b,0,0.072,0.015,0.052,0.014,0.033,0.005)
    part(0x945637,-s*0.091,-0.013,-0.083,0.055,0.062,0.125,0.025,-0.28,0.45*s)
    for (let i=0;i<4;i++) {
      const x = (i-1.5)*0.044*s
      const len = [0.112,0.122,0.111,0.085][i]
      part(0x8e5f48,x,0.012,-0.119,0.044,0.076,0.086,0.019,-0.26)
      part(0x5a3429,x,-0.022,-0.105-len/2,0.042,0.064,len,0.019,-0.44)
    }
  })
  return {upper,hand}
}

export function createOpponent(scene, options={}) {
  const frame = new T.Group()
  frame.name = 'High Noon opponent'
  frame.position.set(options.x ?? 0, options.y ?? 0, options.z ?? -2.58)
  frame.rotation.y = options.yaw ?? Math.PI
  scene.add(frame)
  const actor = makeActor(options.style ?? 3, options.look ?? { mustache:1, accent:1 })
  const root = actor.root
  root.scale.setScalar(1.155)
  root.position.y = -0.074
  frame.add(root)
  // Same shoulder pivots used by the original felt dealer. Keep the original
  // seated legs, torso, outfit, hat and expression layers.
  const hips = root.children[0]
  const body = hips.children[0]
  const head = body.children[0]
  const eyes = head.children.find(o => o.isMesh && o.position.y===0.197)
  const mouth = head.children.find(o => o.isMesh && o!==eyes && o.material.isMeshBasicMaterial)
  const brim = head.children.find(o => o.isGroup)
  const limbs = body.children.filter(o => o.isGroup && o.position.y===0.56).map(arm => {
    const sign = Math.sign(arm.position.x)
    arm.children.find(o => o.isGroup).visible = false
    const sleeve = arm.children.find(o => o.isMesh)
    return {arm, sleeve, sign, ...makeGlove(frame,sign)}
  })

  const shoulder = new T.Vector3(), elbow = new T.Vector3(), wrist = new T.Vector3()
  const vec = new T.Vector3(), orientation = new T.Quaternion()
  let last = 'idle', previousSide=0, tradeTime=-10, started=0
  let gaze=0, win=0, loss=0, draw=0
  function update(dt, t, bot, phase='idle', outcome='draw') {
    const side = bot?.side ?? 0
    if (last !== phase) started = t
    if (side !== previousSide && phase==='live') tradeTime = t
    last = phase
    previousSide = side
    const since = t-started
    const tapAge = t-tradeTime
    const tap = gesture(tapAge,0.22,0.3,0.35)
    const lift = gesture(tapAge,0.095,0.107,0.117) + 0.55*gesture(tapAge-0.3,0.15,0.16,0.19)
    const result = phase==='result'
    const ease = 1-Math.exp(-Math.min(dt,0.1)*7)
    win += (Number(result && outcome==='win')-win)*ease
    loss += (Number(result && outcome==='loss')-loss)*ease
    draw += (Number(result && outcome==='draw')-draw)*ease
    const pump = win * gesture(since,0.3,0.86,0.51)
    const glance = curve((Math.sin(1.39*t+0.6*Math.sin(t*0.84))+0.33)*1.6)
    const target = phase==='live' ? Math.max(tap,glance) : phase==='countdown' ? 0.86 : 0
    gaze += (target-gaze)*ease
    actor.update(t,0,'sit')
    body.rotation.x += 0.14*win - 0.15*loss - 0.047*tap
    body.rotation.z = 0.023*Math.sin(t*1.2) + 0.069*pump - 0.048*loss
    body.position.y += 0.044*pump - 0.06*loss + 0.032*draw
    head.rotation.x += 0.21 - 0.25*gaze - 0.23*loss + 0.084*pump
    head.rotation.y += 0.152*gaze*Math.sin(t*1.74) + loss*0.22*Math.sin(since*7.8)*Math.exp(-since*0.95)
    head.rotation.z = -0.18*draw - 0.081*win + 0.036*Math.sin(t*1.85)
    brim.rotation.x += 0.044+0.07*pump
    eyes.position.y = 0.197-0.019*gaze+0.01*win
    eyes.scale.y *= 1-0.36*loss+0.22*pump
    mouth.visible = win>0.3
    mouth.scale.set(1.58,0.66+0.32*pump,1)
    body.updateMatrix()
    root.updateMatrix()
    hips.updateMatrix()
    orientation.copy(body.quaternion).invert()
    for(const {arm,sleeve,sign:s,upper,hand} of limbs) {
      const active = s === (side===-1 ? 1 : -1)
      const move = active ? tap : 0
      const cheer = s===-1 ? pump : 0
      const raise = (active ? lift*0.112 : 0) + draw*0.099
      shoulder.copy(arm.position).applyMatrix4(body.matrix).applyMatrix4(hips.matrix).applyMatrix4(root.matrix)
      elbow.set(s*(0.483+cheer*0.187),1.224+raise*0.4+cheer*0.289,-0.335-0.08*move+cheer*0.113)
      wrist.set(s*(0.396-move*(side===0?0.264:0.073)+cheer*0.306),1.151+raise+cheer*0.705,-0.643-0.111*move+cheer*0.3)
      vec.subVectors(elbow,shoulder)
      sleeve.scale.y = vec.length()/(0.274*root.scale.y)
      arm.quaternion.setFromUnitVectors(down,vec.normalize()).premultiply(orientation)
      vec.subVectors(wrist,elbow)
      upper.position.copy(elbow)
      upper.scale.y = vec.length()/0.334
      upper.quaternion.setFromUnitVectors(down,vec.normalize())
      hand.position.copy(wrist)
      hand.rotation.set(-0.085-0.122*move+cheer*1.25+raise*0.34,s*(0.34+move*0.39),s*(0.019+0.34*draw+0.44*cheer),'YXZ')
    }
  }
  update(0,0,null)
  return {root:frame,update}
}
