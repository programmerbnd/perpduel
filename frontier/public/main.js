import { addProps } from './props.js'
import { marketFloor, tradingSeat, traderPose, setTradingCamera } from './market.js'
import { tradeBar } from './tradebar.js'
let deskIndex = -1,
  zoom = false
function recenter() {
  zoom = false
  lookX = lookY = 0
}
function inspect() {
  zoom = !zoom
  lookX = lookY = 0
  canvas.style.cursor = 'grab'
}
function deskMotion(t, dt) {
  const at = traderPose(tables[seat], me, tablesAt)
  if (!at) return
  setTradingCamera(cam, at, dt, zoom, lookX, lookY)
  document.body.classList.toggle('directOrders', !zoom && Math.abs(lookX) < 0.24 && Math.abs(lookY) < 0.16)

  avatar.root.visible = hands.root.visible = false
  if (companion) companion.root.visible = false
  if (t >= delay) {
    delay = t + 0.12
    voice.update(at.x, at.z, people, seat, floor, voicePos)
  }
}
import { buildAvenue } from './avenue.js'
import { buildTownsfolk } from './townsfolk.js'
import { roadName, trailGuide, streetLimit } from './county.js'
import { buildFelt } from './felt.js'
import { mount } from './horses.js'
import { controls, chairPose } from './seat.js'
import { lamps, spill } from './materials.js'
const ponies = [],
  patrons = []
let chair = null,
  felt,
  seatView,
  lookX = 0,
  lookY = 0
const seated = (id) => jackState?.seats.find((a) => a.id === id)?.seat
// Reused every frame by the camera, crowd and pets.
const scratch = new T.Vector3()
const tableHud = controls(
  (...args) => send(...args),
  () => panel('Players'),
  () => {
    lookX = lookY = 0
  },
  (k) => sound(k),
)
function voicePos(id) {
  const other = people.get(id)
  if (tradingSeat(other?.table)) return traderPose(tables[other.table], id, tablesAt)
  const index = seated(id)
  return index == null ? null : chairPose(index)
}
function syncChair() {
  const n = floor === 4 ? (seated(me) ?? null) : null
  if (chair !== n) {
    chair = n
    unlock()
    lookX = lookY = 0
    if (n != null) {
      dismiss()
      seatView = chairPose(n)
      $('invitation').hidden = true
      jump = up = 0
    } else {
      seatView = null
      cam.fov = cfg.fov
      cam.updateProjectionMatrix()
    }
    sound('door')
  }
  tableHud.paint(chair, jackState, sideState)
}
function sitCamera(t, dt) {
  const { x: a, z: b, aim: r } = seatView
  const factor = 1 - Math.exp(-dt * 10)
  cam.position.lerp(scratch.set(a, (chair < 5 ? 1.62 : 1.85) + 0.005 * Math.sin(t * 2), b), factor)
  const target = r + (chair < 5 ? (2 - chair) * 0.078 : 0) + lookX
  const yaw = cam.rotation.y
  cam.rotation.set(
    T.MathUtils.lerp(cam.rotation.x, (chair < 5 ? -0.34 : chair < 8 ? -0.49 : -0.23) + lookY, factor),
    yaw + Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw)) * factor,
    0,
    'YXZ',
  )
  cam.fov = T.MathUtils.lerp(cam.fov, cam.aspect < 1 ? 86 : chair < 5 ? 70 : 72, factor)
  cam.updateProjectionMatrix()
  avatar.root.visible = hands.root.visible = false
  if (companion) companion.root.visible = false
  tableHud.tick()
  if (t >= delay) {
    delay = t + 0.12
    voice.update(a, b, people, seat, floor, voicePos)
  }
}
import { buildCasino } from './casino.js'
import { buildHouse, sidePanel } from './district.js'
let jackState,
  sideState,
  riding = false,
  steed
function ride() {
  if (floor !== 3 || !connected || busy() || editing) return
  riding = !riding
  $('ride').textContent = riding ? 'R　Dismount' : 'R　Ride'
  sound('door')
  if (riding) toast('Mounted • V for chase camera • R to dismount')
}
const targets = [0, 6, 7, 22, 26, 29, 31, 32]
const doors = [0, 6, 5, 4, 7, 1, 2]
import { pets, makePet } from './companions.js'
import * as T from 'three'
import { campaign, settings, tableFloor, lift, floors } from './frontier.js'
import { clanPanel } from './clans.js'
import { buildUndertow } from './undertow.js'
import { buildRooftop } from './rooftop.js'
import { visuals, mapDraw, ambience } from './weather.js'
import { buildWorld } from './world.js'
import { party } from './saloon.js'
import { makeSpectators } from './spectate.js'
import { makeActor, makeHands, wardrobe } from './actors.js'
import { preferences, applyPrint, store, saved } from './display.js'
import { talk } from './voice.js'
const $ = (id) => document.getElementById(id),
  canvas = $('game')
const on = (id, cb) => ($(id).onclick = cb)
const styleNames = ['Ghost', 'Outlaw', 'Dusty', 'Ranger', 'Dealer', 'Bandit']
let avatar = null,
  companion = null,
  samplePet = null,
  performanceUntil = 0,
  perform = '',
  third = store.viewCamera === 'chase'
let look = { pet: 0, mustache: 0, hat: 0, face: 0, accent: 0, ...saved('look', {}) },
  stash,
  editing = false,
  spinAngle = 0,
  spinStart = 0
for (const k in look) if (!Number.isInteger(look[k]) || look[k] < 0) look[k] = 0
let skin = (((Number(store.skin) | 0) % 6) + 6) % 6,
  skinModel,
  hands,
  connected = false,
  me = '',
  room = '',
  isPrivate = false,
  ws,
  seat = -1,
  view = '',
  social = {},
  people = new Map(),
  tables = [],
  crowd = new Map(),
  locals = [],
  goal = 0,
  focus = -1,
  aim = 0,
  pitch = 0,
  x = 0,
  z = 10,
  jump = 0,
  up = 0,
  pulse = 0,
  moving = 0,
  delay = 0,
  track = 0,
  hop = 0
let floor = 0,
  roomName = '',
  owner = null,
  nextGoal = -1,
  editorAction = false,
  arriveTimer,
  selectedVenue = 0
const defaults = {
  fov: 75,
  sensitivity: 1,
  quality: 1.5,
  bob: 1,
  volume: 0.7,
  hands: true,
  hints: true,
  map: true,
  ambient: true,
  monochrome: false,
}
const cfg = { ...defaults, ...preferences }
// A damaged setting (wrong type, NaN) would reach the renderer as a zero-size canvas.
for (const k in defaults)
  if (typeof cfg[k] !== typeof defaults[k] || Number.isNaN(cfg[k])) cfg[k] = defaults[k]
const tablesAt = [
  [0, -3, 'High Noon', '1v1 duel'],
  [-18, -4, 'The Pit', 'Free for all'],
  [18, -4, 'Clan War', 'Team battle'],
  [18, 5, 'Quickdraw', 'Speed duel'],
  [-18, 4, 'Cup Pong', 'Six cup showdown'],
  [6, 4, 'Ride the Bus', 'Higher or lower'],
  [0, -3, 'Mine Cart', 'Volatile • 6 players'],
  [0, -3, 'Eclipse', 'Moonrise duel'],
  [0, -9.7, 'Bartender', 'Liar’s Dice'],
  [-25.6, 0, 'Hall of Fame', 'Standings'],
  [25.6, 0, 'Prize Vault', 'Badges'],
  [-18, 8.5, 'Honky Tonk', 'Emotes'],
  [8, 3, 'Pit boss', 'Dice'],
  [-8, 3, 'Registry', 'Clans'],
  [-8, 3, 'Dead Man’s Dice', 'Dice'],
  [8, 3, 'Ada’s fire', 'Journal'],
  [0, 12.1, 'Lift', 'Lift'],
  [0, 12.1, 'Lift', 'Lift'],
  [0, 12.1, 'Lift', 'Lift'],
  ...[
    [-15, 20],
    [15, 20],
    [-15, 0],
    [15, 0],
    [-15, -20],
    [15, -20],
    [0, -34],
  ].map(([a, b], i) => [a, b, floors[doors[i]].name, 'Enter ' + floors[doors[i]].name]),
  [0, -3, 'Blackjack', 'Position blackjack'],
  [-8, 2, 'Roulette', 'Roulette'],
  [8, 2, 'Slots', 'Silver slots'],
  [0, -3, 'Showdown', 'Showdown'],
  [-6, 2, 'Liar’s Dice', 'Dice'],
  [0, -3, 'Outfitters', 'Change outfit'],
  [0, -3, 'Registry', 'Clans'],
  ...[4, 5, 6, 7].map(() => [0, 10.9, 'Main Street', 'Exit to Main Street']),
]
const send = (t, data = {}) => {
  if (ws?.readyState === 1) ws.send(JSON.stringify({ t, ...data }))
}
const levels = [
  0, 0, 0, 0, 0, 0, 1, 2, 0, 0, 0, 0, 1, 1, 2, 2, 0, 1, 2, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 5, 5, 6, 7, 4, 5, 6,
  7,
]
const story = campaign({ notify: toast, track: follow, panel, fx: sound })
const wind = ambience()
function follow(i) {
  if (seat >= 0) return toast('Stand up before tracking a destination.')
  goal = i
  if (levels[i] !== floor) {
    nextGoal = i
    travel(levels[i])
    return
  }
  dismiss()
  toast('Follow the arrow to ' + tablesAt[i][2])
}
function travel(n) {
  if (seat >= 0) return toast('Stand up before using the lift.')
  dismiss()
  closeChat()
  unlock()
  if (n !== floor) send('floor', { floor: n })
}
function switchFloor(n, announce = true, arrived = null) {
  floor = n
  jackState = sideState = null
  syncChair()
  riding = !!arrived?.riding
  $('ride').hidden = n !== 3
  $('ride').textContent = riding ? 'R　Dismount' : 'R　Ride'
  if (steed) steed.root.visible = false
  if (!places[n]) {
    const area = new T.Scene()
    area.background = new T.Color(0x101011)
    if (n >= 3) {
      const sun = new T.DirectionalLight(n === 3 ? 0xb6d5ff : 0xffdda4, n === 3 ? 1.54 : 1.25)
      sun.position.set(-9, 16, 7)
      if (n === 3) {
        sun.position.set(-16, 43, -35)
        area.add(sun.target)
        sun.castShadow = true
        Object.assign(sun.shadow.camera, { left: -30, right: 30, bottom: -30, top: 30, near: 0.5, far: 115 })
        sun.shadow.camera.updateProjectionMatrix()
        sun.shadow.mapSize.set(2048, 2048)
        sun.shadow.bias = -0.00035
        sun.shadow.normalBias = 0.045
      }
      area.add(
        new T.HemisphereLight(
          n === 3 ? 0x97beff : 0xffdfc5,
          n === 3 ? 0x956555 : 0x7c7181,
          n === 3 ? 1.28 : 1.65,
        ),
        sun,
      )
      area.fog = new T.FogExp2(n === 3 ? 0x344471 : 0x221727, n === 3 ? 0.0071 : 0.024)
    }
    const model = [
      null,
      buildUndertow,
      buildRooftop,
      buildAvenue,
      buildCasino,
      buildHouse,
      buildHouse,
      buildHouse,
    ][n](area, n)
    if (n >= 4) lamps(area, n)
    if (n === 3) {
      model.mount = (tone) => {
        const h = mount(tone)
        shadows(h.root)
        return h
      }
      addProps(area, n, model.blocks)
      for (const [px, pz, tone, dir] of [
        [-48.0, 3.08, 1.04, -1.26],
        [-47.5, -3.4, 0.87, 1.6],
        [-8, 10, 0.81, 0],
        [8.1, 10, 1.16, Math.PI],
        [8, -10, 0.66, 0],
        [-8, -10, 1.28, Math.PI],
      ]) {
        const h = model.mount(tone)
        h.root.position.set(px, 0, pz)
        h.root.rotation.y = dir + 0.08
        area.add(h.root)
        ponies.push(h)
        const [hw, hd] = Math.abs(Math.sin(dir)) > 0.5 ? [1.52, 0.5] : [0.5, 1.52]
        model.blocks.push([px - hw, pz - hd, px + hw, pz + hd])
        spill(area, px, 0.075, pz, hw * 2 + 1.2, hd * 2 + 1.2, 0.85, true)
      }
      model.townsfolk = buildTownsfolk(area, model.blocks)
    }
    if (n === 4) {
      felt = buildFelt(area, sound)
      model.blocks.push(...felt.blocks)
    }
    places[n] = { area, model, tick: n < 3 ? makeSpectators(area, tablesAt, n) : () => {} }
    if (n === 1 || n === 2) places[n].market = marketFloor(area, model, [n === 1 ? 6 : 7], tablesAt)
    scene = area
    if (n === 1) {
      npc(-8, 1.4, Math.PI, 4, 'wave', 'CLAN REGISTRY')
      npc(8, 1.4, Math.PI, 5, 'drink', 'DICE')
      npc(-4.5, -4, -1.85, 1)
      npc(4.5, -3.8, 1.8, 3, 'cheer')
    } else if (n === 2) {
      npc(8, 0.8, Math.PI, 3, '', 'ADA BELL')
      npc(-8, 1.13, Math.PI, 2, 'drink', 'DICE')
      npc(-4.3, -4, -1.8, 4)
      npc(4.3, -4, 2, 2, 'wave')
    }
    if (n === 3) {
      for (const [a, b, r] of [
        [-4, 8, -1.6],
        [-2.6, 8, 1.6],
        [4, -4, 1.6],
        [2.5, -4, -1.6],
        [-4, -10, -1.6],
        [4, 3, 1.6],
      ])
        npc(a, b, r, locals.length % 6, locals.length % 2 ? 'drink' : 'wave')
    } else if (n === 4) {
      for (let i = 0; i < 4; i++) patrons.push(npc(0, 0, 0, i + 1))
      npc(-2, -10.95, Math.PI, 3, 'wave')
      npc(2, -10.95, Math.PI, 2)
      npc(-4, -6.6, -1.57, 2, 'drink')
      npc(-2.7, -6.55, 1.57, 5, 'cheer')
      npc(4.7, -7, -1.57, 0, 'wave')
      npc(3.6, -7, 1.57, 3, 'drink')
      npc(-8, 0.6, Math.PI, 3, 'cheer')
      npc(9.5, 1, -0.3, 2)
    } else if (n >= 5) {
      npc(0, -4.45, Math.PI, n === 5 ? 3 : 4, 'wave')
      if (n === 5) npc(-6, 0.8, Math.PI, 1, 'drink')
      npc(4, 1, 1.5, 5, 'cheer')
      npc(2.6, 1, -1.5, 3, 'drink')
    }
    visuals(area, n)
  }
  const place = places[n]
  scene = place.area
  world = place.model
  spectate = place.tick
  scene.add(cam)
  for (let a of crowd.values()) scene.add(a.root)
  jump = up = aim = pitch = 0
  x = 0
  z = n === 3 ? 26 : 9.5
  if (arrived) {
    x = arrived.x
    z = arrived.z
    aim = arrived.a
  }
  $('streetExit').hidden = n === 3
  lastMove = ''
  focus = -1
  goal = levels[nextGoal] === n ? nextGoal : targets[n]
  nextGoal = -1
  if (announce) {
    sound('door')
    const e = $('arrive')
    e.hidden = false
    e.replaceChildren(node('small', floors[n].index + ' / MERCY SWITCH'), node('h2', floors[n].name))
    clearTimeout(arriveTimer)
    arriveTimer = setTimeout(() => (e.hidden = true), 1620)
  }
}
let toastTimer
function toast(t) {
  $('toast').textContent = t
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('toast').textContent = ''), 3300)
}
const voice = talk(send, toast)
import { foley } from './foley.js'
import { exitOrders } from './exits.js'
let ac,
  play,
  sfx = store.sound !== 'off'
function shadows(group) {
  group.traverse((m) => {
    if (m.isMesh && !m.material?.transparent) m.castShadow = true
  })
}
function resume() {
  if (!window.AudioContext) return
  if (!ac) {
    ac = new AudioContext()
    play = foley(ac)
  }
  if (ac.state === 'suspended') ac.resume()
  wind.start(ac)
}
function sound(k = 'click') {
  if (sfx && play) play(k === 'step' && floor !== 3 ? 'wood' : k, cfg.volume)
}
let introAudio,
  introTimers = []
window.introStopSound = () => {
  introTimers.forEach(clearTimeout)
  if (introAudio && introAudio.state !== 'closed') introAudio.close().catch(() => {})
  introAudio = null
}
window.introSound = () => {
  window.introStopSound()
  introAudio = new AudioContext()
  introAudio.resume()
  const cue = foley(introAudio)
  cue('cock', cfg.volume)
  introTimers = [
    setTimeout(() => cue('shot', cfg.volume), 580),
    setTimeout(() => cue('whistle', cfg.volume), 860),
    setTimeout(window.introStopSound, 3800),
  ]
}
document.addEventListener('keydown', () => {
  if (!ac) resume()
})
document.addEventListener('pointerdown', (e) => {
  resume()
  if (e.target.closest('button'))
    sound(
      e.target.closest('#tradeReady,#ready')
        ? 'ready'
        : e.target.closest('#tradeLeverage,#tradeMarket,#tradeExits,#lift,#clans')
          ? 'drawer'
          : 'click',
    )
})
window.introStage?.('Lighting the street…', 22)
let scene = new T.Scene(),
  cam = new T.PerspectiveCamera(cfg.fov, innerWidth / innerHeight, 0.045, 340)
scene.background = new T.Color(0x171717)
const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
gl.shadowMap.enabled = cfg.quality >= 1 && !matchMedia('(pointer:coarse)').matches
gl.shadowMap.type = T.PCFShadowMap
function updatePrint() {
  applyPrint(cfg.monochrome)
  // Lift the midtones under the street lamps, retaining the depth of the night sky.
  canvas.style.filter = cfg.monochrome ? 'brightness(1.16) contrast(1.05)' : 'contrast(1.035) saturate(1.07)'
}
function togglePrint() {
  cfg.monochrome = !cfg.monochrome
  updatePrint()
  store.frontierSettings = JSON.stringify(cfg)
}
on('monoToggle', togglePrint)
updatePrint()
scene.add(cam)
// A font that fails to download falls back to the system face. It must not stop the town loading.
await Promise.all(['Rye', 'Pixel', 'IBM'].map((f) => document.fonts.load('20px ' + f).catch(() => [])))
window.introStage?.('Opening the saloon…', 47)
let world = buildWorld(scene),
  spectate = makeSpectators(scene, tablesAt)
const places = [{ model: world, area: scene, tick: spectate }]
places[0].market = marketFloor(scene, world, [0, 1, 2, 3], tablesAt)
visuals(scene, 0)
function applySettings() {
  store.frontierSettings = JSON.stringify(cfg)
  gl.shadowMap.enabled = cfg.quality >= 1 && !matchMedia('(pointer:coarse)').matches
  cam.fov = cfg.fov
  resize()
}
function resize() {
  gl.setPixelRatio(Math.min(cfg.quality, Math.max(devicePixelRatio, 1)))
  gl.setSize(innerWidth, innerHeight, false)
  cam.aspect = innerWidth / innerHeight
  cam.updateProjectionMatrix()
}
window.onresize = resize
resize()
const veil = new T.Scene(),
  curtain = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
veil.add(
  new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({
      color: 0x000000,
      opacity: 0.28,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  ),
)
const stage = new T.Scene(),
  previewCam = new T.PerspectiveCamera(35, cam.aspect, 0.01, 40)
previewCam.position.set(0, 1.18, 6.1)
stage.add(new T.HemisphereLight(0xffffff, 0x777777, 1.75))
let rim = new T.DirectionalLight(0xffffff, 2.55)
rim.position.set(3, 7, 5)
stage.add(rim)
let platform = new T.Group()
for (const [r, y, col] of [
  [1.17, -0.11, 0x151515],
  [1.16, -0.065, 0xa5a5a5],
  [1.15, -0.027, 0x393939],
]) {
  let mesh = new T.Mesh(new T.CylinderGeometry(r, r, 0.05, 12), new T.MeshStandardMaterial({ color: col }))
  mesh.position.y = y
  platform.add(mesh)
}
stage.add(platform)
function updatePet(p, root, t, px, pz, angle, run, snap = false) {
  if (!p) return
  const target = scratch.set(
    px - 1.05 * Math.cos(angle) + 0.64 * Math.sin(angle),
    0.07,
    pz + 1.05 * Math.sin(angle) + 0.64 * Math.cos(angle),
  )
  if (blocked(target.x, target.z)) target.set(px, 0.09, pz)
  if (p.root.parent !== root) {
    root.add(p.root)
    snap = true
  }
  let v = p.root.position,
    distance = v.distanceTo(target)
  if (snap || distance > 7) v.copy(target)
  else v.lerp(target, Math.min(1, 0.11 + (p.dt || 0.016) * 1.8))
  p.root.rotation.y = distance > 0.14 ? Math.atan2(v.x - target.x, v.z - target.z) : angle
  p.update(t, Math.min(1, distance * 1.3 + run * 0.3))
}
function outfit(n) {
  skin = (n + 6) % 6
  if (!editing) store.skin = String(skin)
  if (skinModel) stage.remove(skinModel.root)
  avatar?.root.removeFromParent()
  companion?.root.removeFromParent()
  samplePet?.root.removeFromParent()
  avatar = makeActor(skin, look)
  shadows(avatar.root)
  companion = look.pet ? makePet(look.pet) : null
  samplePet = look.pet ? makePet(look.pet) : null
  if (samplePet) stage.add(samplePet.root)
  skinModel = makeActor(skin, look)
  stage.add(skinModel.root)
  if (hands) cam.remove(hands.root)
  hands = makeHands(cam, skin)
  hands.root.visible = false
  $('skinName').textContent = styleNames[skin]
  $('dots').textContent = styleNames.map((_, i) => (skin === i ? '■' : '▫')).join(' ')
}
outfit(skin)
on('prev', () => outfit(skin - 1))
on('next', () => outfit(skin + 1))
const shade = new T.MeshBasicMaterial({
  color: 0x000000,
  opacity: 0.58,
  transparent: true,
  depthWrite: false,
})
const shadeDisc = new T.CircleGeometry(0.58, 12)
function actor(style, custom) {
  let a = makeActor(style, custom)
  shadows(a.root)
  scene.add(a.root)
  let shadow = new T.Mesh(shadeDisc, shade)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.022
  a.root.add(shadow)
  return a
}
function label(name) {
  let c = document.createElement('canvas')
  c.width = 512
  c.height = 76
  let g = c.getContext('2d')
  g.font = 'bold 35px monospace'
  g.textAlign = 'center'
  let w = Math.min(512, g.measureText(name).width + 36)
  g.fillStyle = '#070707db'
  g.fillRect(256 - w / 2, 8, w, 59)
  g.fillStyle = 'white'
  g.fillText(name, 256, 50, 485)
  let map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  let sp = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false }))
  sp.scale.set(3.9, 0.58, 1)
  sp.position.y = 2.65
  return sp
}
function relabel(a, name) {
  if (a.tag) {
    a.root.remove(a.tag)
    a.tag.material.map.dispose()
    a.tag.material.dispose()
  }
  a.tag = label(name)
  a.root.add(a.tag)
}
function remove(id) {
  const a = crowd.get(id)
  if (a) {
    if (a.words) {
      a.words.material.map.dispose()
      a.words.material.dispose()
    }
    a.horse?.root.removeFromParent()
    a.pet?.root.removeFromParent()
    a.root.removeFromParent()
    a.tag.material.map.dispose()
    a.tag.material.dispose()
    crowd.delete(id)
  }
  people.delete(id)
}
function upsert(q) {
  people.set(q.id, q)
  if (q.id === me) return
  let a = crowd.get(q.id)
  const signature = JSON.stringify([q.skin, q.look])
  if (a && a.signature !== signature) {
    if (a.words) {
      a.words.material.map.dispose()
      a.words.material.dispose()
    }
    a.horse?.root.removeFromParent()
    a.pet?.root.removeFromParent()
    a.root.removeFromParent()
    a.tag.material.map.dispose()
    a.tag.material.dispose()
    a = null
  }
  if (!a) {
    a = actor(q.skin, q.look)
    a.signature = signature
    a.pet = q.look?.pet ? makePet(q.look.pet) : null
    a.root.position.set(q.x, 0, q.z)
    crowd.set(q.id, a)
  }
  relabel(a, (q.voice ? '◉ ' : '') + (q.tag ? '[' + q.tag + '] ' : '') + q.name)
}
function npc(x, z, a, skin, act = '', who = '') {
  const n = actor(skin, {
    mustache: (locals.length + 2) % 9,
    hat: locals.length % 6,
    face: locals.length % 5,
    accent: locals.length % 6,
  })
  n.root.position.set(x, 0, z)
  n.root.rotation.y = a
  if (who) relabel(n, who)
  n.act = act
  locals.push(n)
  return n
}
npc(0, -11, Math.PI, 3, '', 'DICE • BARTENDER')
npc(-4.2, -4.3, -2.1, 1)
npc(4.3, -3.1, 1.57, 2)
npc(-5.6, -8.43, -1.65, 5)
npc(-4.1, -8.45, 1.6, 2, 'wave')
npc(-22.15, -4, -1.55, 4)
npc(-14.6, -8.1, 2.8, 3, 'cheer')
npc(-14.3, -1.9, 0.44, 5)
npc(21.92, -3.04, 1.12, 4)
npc(14.7, -8.03, -2.74, 2, 'dance')
npc(21.94, 5, 1.57, 5)
npc(14.98, 8.02, -0.45, 3)
const stars = [],
  found = new Set(saved('badges', []))
for (const [i, [x0, z0]] of [
  [-7, 6],
  [7, -6],
  [-22, 3],
  [22, 0],
  [0, 1],
].entries()) {
  const shape = new T.Shape()
  for (let k = 0; k < 10; k++) {
    let a = Math.PI / 2 + (k * Math.PI) / 5,
      r = k % 2 ? 0.168 : 0.335
    shape[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r)
  }
  shape.closePath()
  let m = new T.Mesh(
    new T.ExtrudeGeometry(shape, { depth: 0.042, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 }),
    new T.MeshBasicMaterial({ color: 0xfffbee }),
  )
  m.position.set(x0, 1, z0)
  m.visible = !found.has(i)
  scene.add(m)
  stars.push(m)
}
const keys = new Set()
let joyX = 0,
  joyY = 0,
  drag = null,
  walkTime = 0,
  sendAt = 0,
  tipTime = 0
const clamp = (x, a, b) => Math.max(a, Math.min(x, b)),
  unlocked = () => !document.pointerLockElement
const busy = () => !!view || !$('chat').hidden
function unlock() {
  document.exitPointerLock?.()
  keys.clear()
  joyX = joyY = 0
}
function lock() {
  if (!connected || seat >= 0 || busy() || matchMedia('(pointer:coarse)').matches) return
  canvas.requestPointerLock?.()?.catch(() => {})
}
function rotate(dx, dy) {
  if (tradingSeat(seat)) {
    lookX = clamp(lookX - dx * 0.0025 * cfg.sensitivity, zoom ? -0.24 : -1.6, zoom ? 0.24 : 1.6)
    lookY = clamp(lookY - dy * 0.0025 * cfg.sensitivity, zoom ? -0.2 : -0.82, zoom ? 0.2 : 1)
    return
  }
  if (chair != null) {
    lookX = clamp(lookX - dx * 0.003, -1.65, 1.65)
    lookY = clamp(lookY - dy * 0.003, -0.83, 0.93)
    return
  }
  aim -= dx * 0.0025 * cfg.sensitivity
  pitch = clamp(pitch - dy * 0.0025 * cfg.sensitivity, -1.26, 1.24)
}
document.onmousemove = (e) => {
  if (!unlocked() && seat < 0 && !busy()) rotate(e.movementX, e.movementY)
}
let pick = null
function pickSide(e) {
  if (!tradingSeat(seat) || busy() || zoom) return null
  return world.pads?.get(seat)?.hit(cam, canvas, e) ?? null
}
canvas.onpointerdown = (e) => {
  const side = pickSide(e)
  if (side != null) {
    pick = { id: e.pointerId, x: e.clientX, y: e.clientY, side }
    canvas.setPointerCapture(e.pointerId)
    return
  }
  if (!connected || editing || (seat >= 0 && !tradingSeat(seat)) || busy()) return
  if (e.pointerType === 'touch' || unlocked()) {
    drag = [e.clientX, e.clientY, e.pointerId]
    canvas.setPointerCapture(e.pointerId)
    if (e.pointerType === 'mouse' && chair == null) lock()
  } else {
    pulse = 0.42
    interact()
  }
}
canvas.onpointermove = (e) => {
  if (tradingSeat(seat)) {
    const side = pickSide(e)
    canvas.style.cursor = side == null ? 'grab' : 'pointer'
    world.pads?.get(seat)?.hover(side)
  }
  if (unlocked() && drag?.[2] === e.pointerId) {
    rotate((e.clientX - drag[0]) * 1.75, (e.clientY - drag[1]) * 1.75)
    drag = [e.clientX, e.clientY, e.pointerId]
  }
}
canvas.onpointerup = (e) => {
  if (
    pick &&
    e.pointerId === pick.id &&
    pick.side === pickSide(e) &&
    Math.hypot(pick.x - e.clientX, pick.y - e.clientY) < 12
  )
    trade(pick.side)
  drag = pick = null
}
canvas.onpointercancel = () => {
  drag = pick = null
}
let stick = $('stick')
stick.onpointerdown = (e) => {
  stick.setPointerCapture(e.pointerId)
  stick.onpointermove(e)
}
stick.onpointermove = (e) => {
  if (!stick.hasPointerCapture(e.pointerId)) return
  let r = stick.getBoundingClientRect()
  joyX = clamp((e.clientX - r.left - 53) / 43, -1, 1)
  joyY = clamp((e.clientY - r.top - 53) / 43, -1, 1)
  stick.firstChild.style.transform = 'translate(' + joyX * 32 + 'px,' + joyY * 32 + 'px)'
}
stick.onpointerup = stick.onpointercancel = () => {
  joyX = joyY = 0
  stick.firstChild.style.transform = ''
}
function leap() {
  if (!jump && seat < 0 && !busy()) {
    up = 5.76
    sound('step')
  }
}
on('jump', leap)
function blocked(x, z) {
  let r = 0.33
  return (
    Math.abs(z) > (floor === 3 ? streetLimit : floor >= 4 ? 10.6 : 12.57) ||
    Math.abs(x) >
      (floor === 3 ? streetLimit : floor >= 5 ? 9.4 : floor === 4 ? 13.6 : floor ? 14.5 : 26.54) ||
    (!floor && Math.abs(x) > 10.65 && Math.abs(z) > 10.5) ||
    world.blocks.some(([a, b, c, d]) => x > a - r && x < c + r && z > b - r && z < d + r)
  )
}
function motion(t, dt) {
  let h = 0,
    f = 0
  if (!busy() && seat < 0) {
    h = Number(keys.has('KeyD')) - Number(keys.has('KeyA')) + joyX
    f = Number(keys.has('KeyW')) - Number(keys.has('KeyS')) - joyY
  }
  let m = Math.hypot(h, f),
    speed = riding ? 9.6 : keys.has('ShiftLeft') || keys.has('ShiftRight') ? 7 : 4.35
  let u = (dt * speed) / Math.max(1, m)
  let nx = x + u * (h * Math.cos(aim) - f * Math.sin(aim)),
    nz = z - u * (h * Math.sin(aim) + f * Math.cos(aim))
  if (!blocked(nx, z)) x = nx
  if (!blocked(x, nz)) z = nz
  moving += (Math.min(1, m) - moving) * Math.min(1, dt * 14)
  walkTime += dt * speed * 2.5
  if (m > 0 && !jump && t > hop) {
    hop = t + 1.56 / speed
    sound(riding ? 'hoof' : 'step')
  }
  up -= 16 * dt
  jump = Math.max(0, jump + up * dt)
  if (jump === 0) up = 0
  cam.position.set(x, 1.8 + jump + Math.sin(walkTime) * 0.033 * moving * cfg.bob, z)
  cam.rotation.set(pitch, aim, 0, 'YXZ')
  if (avatar.root.parent !== scene) scene.add(avatar.root)
  avatar.root.visible = false
  let liftY = 0
  if (riding) {
    if (!steed) {
      steed = world.mount()
      scene.add(steed.root)
    }
    steed.root.visible = true
    steed.root.position.set(x, jump, z)
    steed.root.rotation.y = aim
    steed.pose(t, moving)
    liftY = 1.09 + steed.bounce
    cam.position.y += liftY
  } else if (steed) steed.root.visible = false
  if (third && seat < 0) {
    let gap = 0
    for (let k = 0.2; k <= (riding ? 5.1 : 3.9); k += 0.15) {
      if (blocked(x + Math.sin(aim) * k, z + Math.cos(aim) * k)) break
      gap = k
    }
    if (gap > 1.05) {
      avatar.root.visible = true
      avatar.root.position.set(x, jump + liftY, z)
      avatar.root.rotation.y = aim
      avatar.update(t, riding ? 0 : moving, riding ? 'ride' : t < performanceUntil ? perform : '', false)
      cam.position.set(x + gap * Math.sin(aim), jump + liftY + 1.8 + gap * 0.32, z + gap * Math.cos(aim))
      cam.rotation.set(pitch - (riding ? 0.31 : 0.24), aim, 0, 'YXZ')
    }
  }
  if (companion) companion.root.visible = true
  updatePet(companion, scene, t, x, z, aim, moving)
  hands.root.visible = seat < 0 && cfg.hands && !avatar.root.visible
  hands.sun.visible = story.end === 0
  hands.moon.visible = story.end === 1
  hands.badge.visible = found.size === 5
  hands.update(
    t,
    moving,
    pulse > 0 ? 1 - pulse / 0.42 : 0,
    drinking > t ? Math.max(0, 1 - (drinking - t) / 2.6) : 0,
  )
  pulse -= dt
  if (t >= sendAt) {
    sendAt = t + 0.061
    const key = [x, z, riding, jump, aim, m > 0.01].join('/')
    if (key !== lastMove) {
      send('move', { x, z, riding, y: jump, a: aim, run: m > 0.01 })
      lastMove = key
    }
  }
  if (t >= delay) {
    delay = t + 0.125
    nearby()
    voice.update(x, z, people, seat, floor, voicePos)
  }
}
function nearby() {
  let best = 4.1
  focus = -1
  tablesAt.forEach(([a, b], i) => {
    if (levels[i] !== floor) return
    const len = Math.hypot(x - a, z - b)
    if (i >= 33 && len > 1.07) return
    if (i >= 16 && i <= 18 && len > 1.95) return
    if (i >= 19 && i <= 25 && len > 3.2) return
    if (len < best) {
      focus = i
      best = len
    }
  })
  stars.forEach((v, i) => {
    if (floor === 0 && v.visible && Math.hypot(v.position.x - x, v.position.z - z) < 1.23) {
      v.visible = false
      found.add(i)
      store.badges = JSON.stringify([...found])
      sound('win')
      toast(
        found.size === 5
          ? '★ All five stars found • Frontier Sheriff'
          : '★ Sheriff star ' + found.size + ' / 5',
      )
    }
  })
  let q = tablesAt[focus],
    pr = $('prompt')
  if (!q || seat >= 0 || busy() || editing) {
    pr.hidden = true
  } else {
    pr.hidden = false
    let info =
      focus === story.target && focus >= 8 ? 'Investigate • ' + q[2] : focus >= 8 ? q[3] : 'Sit at ' + q[2]
    if (pr.dataset.id !== info) {
      pr.dataset.id = info
      pr.replaceChildren(btn('E  /  ' + info, interact))
    }
  }
  let target = tablesAt[goal],
    a = target[0] - x,
    b = target[1] - z,
    ang = Math.atan2(a, -b) + aim
  $('tools').hidden = seat >= 0
  $('case').hidden = !cfg.hints
  $('radar').hidden = !cfg.map || seat >= 0
  if (cfg.map && seat < 0)
    mapDraw($('radar'), x, z, aim, floor, people, me, tablesAt, levels, goal, world.blocks)
  $('where').textContent =
    floor === 3
      ? roadName(x, z)
      : floor
        ? floors[floor].name
        : x < -11
          ? 'West parlor'
          : x > 11
            ? 'East parlor'
            : 'The Saloon'
  $('tracker').textContent =
    seat >= 0 || goal === focus || (floor === 3 && goal === targets[3] && roadName(x, z) !== floors[3].name)
      ? ''
      : '↑↗→↘↓↙←↖'[((Math.round((ang * 4) / Math.PI) % 8) + 8) % 8] +
        '  ' +
        target[2] +
        '  ' +
        Math.round(Math.hypot(a, b)) +
        'm'
}
function interact() {
  if (seat >= 0 || busy() || editing) return
  if (focus >= 19 && focus <= 25) return travel(doors[focus - 19])
  if (focus >= 33) return travel(3)
  if (floor === 4 && [26, 27, 28].includes(focus)) {
    unlock()
    send('jack', { action: 'seat', station: focus })
    return
  }
  if (focus === 31) return tailor()
  if (focus >= 8) {
    if (focus === story.target) panel('Journal')
    else panel(focus === 8 ? 'Dice' : tablesAt[focus][3])
    return
  }
  if (focus >= 0) {
    send('sit', { table: focus })
    unlock()
  }
}
function preview(t) {
  hands.root.visible = false
  avatar.root.visible = false
  if (companion) companion.root.visible = false
  cam.position.set(floor === 3 ? Math.sin(t * 0.12) * 1.4 : -3.7, 2.1, floor === 3 ? 26 : 8.55)
  cam.lookAt(0, 2.3, -7.5)
  gl.render(scene, cam)
  gl.autoClear = false
  gl.render(veil, curtain)
  gl.autoClear = false
  gl.clearDepth()
  const narrow = innerWidth < 691 && innerHeight > innerWidth
  previewCam.aspect = cam.aspect
  previewCam.updateProjectionMatrix()
  let hh = editing ? (narrow ? 0.3 : 0.75) : narrow ? 0.205 : 0.49,
    sc = (hh * 3.85) / 2.25,
    sy = editing ? (narrow ? 0.188 : 0.475) : narrow ? 0.3 : 0.424
  platform.scale.setScalar(sc)
  skinModel.root.scale.setScalar(sc)
  let yy = 1.18 + (0.5 - sy) * 3.85 - sc * 1.12
  platform.position.set(narrow ? 0 : 0.25 * 3.85 * cam.aspect, yy, 0)
  if (samplePet) {
    samplePet.root.position.copy(platform.position)
    samplePet.root.position.x -= sc * 0.79
    samplePet.root.position.z += 0.18 * sc
    samplePet.root.position.y += 0.04 * sc
    samplePet.root.scale.setScalar(sc * 0.93)
    samplePet.root.rotation.y = Math.PI - 0.12
    samplePet.update(t, 0)
  }
  skinModel.root.position.copy(platform.position)
  skinModel.root.rotation.y = Math.PI + (editing ? spinAngle : 0.32 + 0.14 * Math.sin(t * 0.74))
  skinModel.update(t, 0, !editing && Math.sin(t * 0.87) > 0.82 ? 'wave' : '', false)
  gl.render(stage, previewCam)
  gl.autoClear = true
}
let lastMove = '',
  drinking = 0
const walkers = [npc(-9, 0, 0, 1), npc(8, 1, 0, 3), npc(1, 6, 0, 4)]
function movement(t) {
  const path = [
    [-15, 1, -3, 1],
    [3.5, 0, 19, 0],
    [-6, 7.75, 9, 7.75],
  ]
  walkers.forEach((n, i) => {
    const [a, b, c, d] = path[i],
      u = t * 0.218 + i * 2.09,
      l = Math.min(1, Math.max(0, 0.5 + 0.55 * Math.sin(u)))
    const tx = a + l * (c - a),
      tz = b + l * (d - b)
    n.root.position.set(tx, 0, tz)
    n.root.rotation.y = Math.cos(u) > 0 ? -Math.PI / 2 : Math.PI / 2
    n.update(t, Math.abs(Math.cos(u)) * 0.85, l === 0 || l === 1 ? 'drink' : '', false)
  })
}
let last = performance.now()
function animate(now) {
  let t = now / 1000,
    dt = Math.min(0.055, (now - last) / 1000)
  last = now
  wind.update(t, floor, cfg, sfx && connected)
  if (floor === 3) {
    const px = connected && !editing ? x : 0,
      pz = connected && !editing ? z : 26
    world.update(t, px, pz)
    world.townsfolk(t, px, pz)
    ponies.forEach((p, i) => {
      const at = p.root.position
      p.root.visible = Math.hypot(px - at.x, pz - at.z) < 52
      if (p.root.visible) p.pose(t + i * 2, 0)
    })
  } else world.update(t, chair, sideState, jackState)
  places[floor].market?.(t, tables, me, seat, x, z, zoom)
  if (floor === 4) {
    felt.update(t, jackState)
    patrons.forEach((p, i) => {
      const a = t * 0.18 + i * 1.76,
        u = Math.sin(a),
        v = Math.cos(a)
      if (i < 2) {
        p.root.position.set(i ? 5.4 : -5.4, 0, 7 * u)
        p.root.rotation.y = v > 0 ? Math.PI : 0
      } else {
        p.root.position.set(7 * u, 0, i === 2 ? -8 : 6)
        p.root.rotation.y = v > 0 ? -Math.PI / 2 : Math.PI / 2
      }
      p.update(t + i, Math.abs(v), Math.abs(v) < 0.14 ? 'drink' : '', false)
    })
  }
  spectate(t, connected ? tables : [])
  stars.forEach((s, i) => {
    s.rotation.y = t * 1.6 + i
    s.position.y = 1.1 + 0.15 * Math.sin(t * 2 + i)
  })
  if (!floor) movement(t)
  locals.forEach(
    (n, i) =>
      n.root.parent === scene &&
      !walkers.includes(n) &&
      !patrons.includes(n) &&
      n.update(t + i, 0, n.act && Math.cos(t * 0.85 + i) > 0.47 ? n.act : '', false),
  )
  for (const n of locals) if (n.tag) n.tag.visible = !tradingSeat(seat)
  for (const n of locals)
    if (n.root.parent === scene)
      n.root.visible =
        !connected ||
        editing ||
        Math.hypot(n.root.position.x - cam.position.x, n.root.position.z - cam.position.z) > 1.27
  if (!connected || editing) preview(t)
  else {
    if (tradingSeat(seat)) deskMotion(t, dt)
    else if (chair != null) sitCamera(t, dt)
    else motion(t, dt)
    for (let [id, a] of crowd) {
      let q = people.get(id)
      if (!q) continue
      a.root.visible = (q.floor || 0) === floor
      if (a.pet) a.pet.root.visible = a.root.visible
      if (a.horse) a.horse.root.visible = false
      if (!a.root.visible) continue
      const mounted = floor === 3 && q.riding
      if (mounted) {
        if (!a.horse) {
          a.horse = world.mount()
          scene.add(a.horse.root)
        }
        a.horse.root.visible = true
        a.horse.pose(t, q.run ? 1 : 0)
      }
      let tx = q.x,
        ty = (q.y || 0) + (mounted ? 1.09 + a.horse.bounce : 0),
        tz = q.z,
        ta = q.a || 0
      const pos = floor === 4 ? seated(id) : null
      if (a.tag) {
        a.tag.position.y = pos != null ? 2.34 : 2.65
        a.tag.scale.setScalar(1)
        a.tag.scale.set(pos != null ? 2.35 : 3.9, pos != null ? 0.35 : 0.58, 1)
      }
      const trader = traderPose(tables[q.table], id, tablesAt)
      if (a.tag) a.tag.visible = !trader
      if (trader) {
        tx = trader.x
        tz = trader.z
        ty = 0
        ta = trader.angle
        if (a.pet) a.pet.root.visible = false
      } else if (pos != null) {
        const at = chairPose(pos)
        tx = at.x
        tz = at.z
        ta = at.aim
        ty = pos < 5 ? 0 : 0.24
        if (a.pet) a.pet.root.visible = false
      } else if (q.table >= 0 && tablesAt[q.table]) {
        const idx = Math.max(
          0,
          tables[q.table].seats.findIndex((v) => v.id === id),
        )
        const angle = ([0, 4, 1, 5, 2, 6, 3, 7][idx] * Math.PI) / 4
        tx = tablesAt[q.table][0] + 2.35 * Math.sin(angle)
        tz = tablesAt[q.table][1] + 2.35 * Math.cos(angle)
        ty = 0.17
        ta = angle
      }
      a.root.position.lerp(scratch.set(tx, ty, tz), Math.min(1, dt * 13))
      a.root.rotation.y = ta
      if (mounted) {
        a.horse.root.position.copy(a.root.position)
        a.horse.root.position.y -= 1.09 + a.horse.bounce
        a.horse.root.rotation.y = ta
      }
      if (pos == null && !trader) updatePet(a.pet, scene, t, tx, tz, ta, q.run ? 1 : 0)
      a.update(
        t,
        q.run ? 1 : 0,
        mounted ? 'ride' : pos != null ? 'sit' : a.until > now ? a.act : q.table >= 0 ? 'sit' : '',
        q.voice && voice.speaking(id),
      )
      // Doorways and fast travel can put a second hat inside the camera.
      // Keep tracking the rider so they reappear as soon as the view clears.
      if (
        pos == null &&
        !trader &&
        Math.hypot(a.root.position.x - cam.position.x, a.root.position.z - cam.position.z) < 0.85
      ) {
        a.root.visible = false
        if (a.horse) a.horse.root.visible = false
        if (a.pet) a.pet.root.visible = false
      }
      if (a.words && a.expires < now) {
        a.root.remove(a.words)
        a.words.material.map.dispose()
        a.words.material.dispose()
        a.words = null
      }
    }
    gl.render(scene, cam)
  }
  requestAnimationFrame(animate)
}
import { openDice } from './dice.js'
function node(tag, str, klass) {
  let e = document.createElement(tag)
  if (str !== undefined) e.textContent = str
  if (klass) e.className = klass
  return e
}
function btn(str, cb, klass) {
  let b = node('button', str, klass)
  b.onclick = cb
  return b
}
const body = $('contents')
let cleanup = null
function dismiss() {
  if (typeof cleanup === 'function') cleanup()
  cleanup = null
  view = ''
  $('panel').classList.remove('wide', 'travel')
  $('panel').hidden = true
  body.replaceChildren()
}
function renderGame() {
  if (view === 'Showdown' && sideState) {
    cleanup?.()
    cleanup = sidePanel(body, view, sideState, me, (data) => send('midway', data), sound)
  }
}
function panel(title) {
  dismiss()
  unlock()
  closeChat()
  view = title
  $('panel').hidden = false
  $('panelTitle').textContent = title === 'Dice' ? 'Liar’s Dice' : title
  const add = (...a) => body.append(...a),
    para = (t) => node('p', t),
    head = (t) => node('h3', t)
  function item(person, ...buttons) {
    let e = node('div', '', 'item'),
      n = node('span', person.name)
    n.append(node('small', person.wins + ' wins / ' + person.xp + ' XP'))
    e.append(n, ...buttons)
    add(e)
  }
  $('panel').scrollTop = 0
  if (title === 'Showdown') {
    $('panel').classList.add('wide')
    renderGame()
    return
  }
  if (title === 'Lift') {
    $('panelTitle').textContent = 'Town guide'
    $('panel').classList.add('travel')
    if (floor === 3 && seat < 0) {
      trailGuide(body, (px, pz, yaw, name) => {
        if (blocked(px, pz)) return toast('Trail blocked')
        dismiss()
        x = px
        z = pz
        aim = yaw
        jump = up = pitch = 0
        sendAt = delay = 0
        goal = targets[3]
        toast(name)
      })
    }
    lift(body, floor, people, travel, seat)
    return
  }
  if (title === 'Journal') {
    story.render(body, focus)
    if (focus === 8) add(btn('Play Liar’s Dice', () => panel('Dice')))
    if (focus === 13) add(btn('Open registry', () => panel('Clans')))
    return
  }
  if (title === 'Settings') {
    const print = $('monoToggle').cloneNode(true)
    print.id = 'monoSettings'
    print.onclick = togglePrint
    add(print)
    settings(body, cfg, applySettings)
    return
  }
  if (title === 'Clans' || title === 'Clan editor') {
    clanPanel(
      {
        body,
        me,
        social,
        send: (t, d) => {
          editorAction = title === 'Clan editor'
          send(t, d)
        },
        node,
        btn,
        panel,
        track: follow,
        toast,
      },
      title === 'Clan editor',
    )
    return
  }
  if (title === 'Lobbies') {
    add(head('Public rooms'), para('Each lobby has a full town and its own tables.'))
    const list = node('div', '', 'lobbyList')
    add(list)
    fetch('/lobbies.json')
      .then((r) => r.json())
      .then((rows) => {
        for (let l of rows) {
          const el = btn(
            l.name,
            () => {
              dismiss()
              join(l.code)
            },
            'venue',
          )
          el.append(node('small', l.count + ' / 32' + (room === l.code ? ' • here' : ' →')))
          el.disabled = connected && l.code === room
          list.append(el)
        }
      })
      .catch(() => list.append(para('Server unavailable.')))
    add(
      btn('Create private lobby', () => {
        dismiss()
        join('create')
      }),
    )
    return
  }
  if (title === 'Dice') {
    cleanup = openDice(body, sound)
    return
  }
  if (title === 'Field guide') {
    add(
      head('01 / Pick a table'),
      para(
        'Go inside Bell’s Saloon for a duel. The Pit is west. Clan War and Quickdraw are east. Press E near a table, then ready up. Wait for your friends before starting, or play the house.',
      ),
      head('02 / Call the market'),
      para(
        'The first seat picks a coin. Choose leverage before the bell. Trade $1,000 in paper equity. Long and Short open positions, Flat closes them. Each leg costs 0.03% of notional. Use Exits to set triggers.',
      ),
      head('03 / Explore'),
      para(
        'Press E at any door or L for fast travel. K opens clans and N opens your journal. Meet Bell inside her saloon. Your crew can skip the story and explore freely.',
      ),
      para(
        'Collect five spinning sheriff stars. Visit the bartender behind High Noon for Liar’s Dice. Your guest record follows this browser.',
      ),
      head('Party games'),
      para(
        'Visit the west parlor to toss cups. By the east arch, guess Higher or Lower. Challenge the bartender to solo dice. G raises a virtual mug. No real drinks or wagers.',
      ),
      head('Controls'),
      para(
        'WASD to move, Shift to run, Space to jump. Click the scene to lock your mouse. Esc releases it. Drag to look on touchscreens.',
      ),
      para(
        'V camera • C customize • E interact • T chat • B emotes • P players • M mic • Tab menu • 1 / 2 / 3 trade.',
      ),
      head('Voice & privacy'),
      para(
        'Microphone starts off. Enabling proximity chat connects you to other voice participants via WebRTC. Distance changes playback volume, not who receives the audio. Use private rooms with trusted friends. Turn the mic off to disconnect.',
      ),
      para(
        'Live Hyperliquid prices with paper orders. PDX is simulated practice. No wallet, deposits or real trades.',
      ),
    )
  } else if (title === 'Menu') {
    add(
      btn('The Missing Minute • Journal', () => panel('Journal')),
      btn('Town guide', () => panel('Lift')),
      btn('Clans', () => panel('Clans')),
      btn('Settings', () => panel('Settings')),
      btn('Customize character', tailor),
      btn(third ? 'Camera • Third person' : 'Camera • First person', () => {
        toggleCam()
        dismiss()
      }),
      btn('Find a table', () => panel('Tables'), 'primary'),
      btn('Players & friends', () => panel('Players')),
      btn('Lobby & invites', () => panel('Lobby')),
      btn('Leaderboard', () => panel('Standings')),
      btn('Badges & progress', () => panel('Badges')),
      btn('Emotes', () => panel('Emotes')),
      btn('Field guide', () => panel('Field guide')),
      btn('Art credits', () => window.open('/props/credits.html', '_blank', 'noopener')),
      btn('Sound effects  /  ' + (sfx ? 'On' : 'Off'), () => {
        sfx = !sfx
        store.sound = sfx ? 'on' : 'off'
        panel('Menu')
      }),
      btn('Return to title', () => {
        location.href = '/'
      }),
    )
    add(
      head('Star hunt  ' + found.size + '/5'),
      para(
        found.size === 5
          ? 'Frontier Sheriff • All stars collected.'
          : 'Search all three parlors for spinning stars.',
      ),
    )
  } else if (title === 'Tables') {
    for (let i of [26, 27, 28, 29, 30, 31, 32, 0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 6, 12, 13, 7, 14, 15]) {
      if ([26, 29, 31, 32, 0, 6, 7].includes(i)) add(head(floors[levels[i]].name))
      const [u, v, n, mode] = tablesAt[i],
        q = tables[i],
        line = node('div', '', 'item'),
        label = node('span', n)
      label.append(node('small', mode + (q ? ' / ' + q.duration + 's / ' + q.seats.length + ' seated' : '')))
      line.append(
        label,
        btn('Track', () => {
          follow(i)
        }),
      )
      add(line)
    }
    add(
      para(
        'Turn until the arrow points up, then walk forward. The bartender runs solo dice games. Press G to raise a mug.',
      ),
    )
  } else if (title === 'Lobby') {
    add(
      head(roomName),
      btn('Browse public rooms', () => panel('Lobbies')),
    )
    if (owner === me && isPrivate)
      add(
        btn('Rename my lobby', () => {
          const name = prompt('Name your saloon', roomName)
          if (name?.trim()) send('rename', { name })
        }),
      )
    add(
      head(isPrivate ? 'Invite code / ' + room : 'Public saloon'),
      para(
        isPrivate
          ? 'Share this code with friends on the same server.'
          : 'Anyone connected to this server can join.',
      ),
    )
    if (isPrivate)
      add(
        btn('Copy invite', async () => {
          let url = location.origin + '/?room=' + room
          try {
            await navigator.clipboard.writeText(url)
            toast('Invite copied')
          } catch {
            prompt('Invite link', url)
          }
        }),
      )
    add(
      btn('Create private lobby', () => join('create')),
      btn('Join by code', () => {
        let c = prompt('Six-character lobby code')
        if (c && /^[A-Z0-9]{6}$/i.test(c.trim())) join(c.trim())
      }),
      btn('Enter town', () => join('public')),
    )
    add(
      para(
        'Switching rooms leaves your table. A localhost invite only works on this computer. Friends need your server address.',
      ),
    )
  } else if (title === 'Emotes') {
    for (let name of ['Wave', 'Drink', 'Dance', 'Cheer', 'Sit'])
      add(
        btn(name, () => {
          send('emote', { emote: name.toLowerCase() })
          dismiss()
        }),
      )
  } else if (title === 'Players') {
    const has = (list, id) => social[list]?.some((a) => a.id === id)
    if (social.requests?.length) add(head('Incoming'))
    for (let q of social.requests || [])
      item(
        q,
        btn('Accept', () => send('friend', { to: q.id })),
        btn('Decline', () => send('unfriend', { to: q.id })),
      )
    add(head('This room / ' + people.size))
    for (let q of people.values()) {
      const actions = [],
        id = q.id
      if (id !== me) {
        if (chair != null && chair < 5 && q.table < 0 && seated(id) == null)
          actions.push(
            btn('Invite', () => {
              send('invite', { to: id, table: 26 })
              dismiss()
            }),
          )
        if (seat >= 0 && tables[seat].phase === 'waiting' && q.table < 0)
          actions.push(btn('Invite', () => send('invite', { to: id })))
        if (!has('friends', id) && !has('requests', id))
          actions.push(
            btn(has('sent', id) ? 'Cancel' : 'Add', () =>
              send(has('sent', id) ? 'unfriend' : 'friend', { to: id }),
            ),
          )
        actions.push(
          btn(voice.muted.has(id) ? 'Unmute' : 'Mute', () => {
            voice.muted.has(id) ? voice.muted.delete(id) : voice.muted.add(id)
            panel(title)
          }),
        )
      }
      item(
        {
          ...q,
          name:
            (q.tag ? '[' + q.tag + '] ' : '') +
            q.name +
            ' • ' +
            floors[q.floor || 0].name +
            (id === me ? ' (you)' : '') +
            (q.voice ? ' ◉' : ''),
        },
        ...actions,
      )
    }
    add(head('Friends'))
    if (!social.friends?.length) add(para('Invite a friend to your room, then press Add next to their name.'))
    for (let q of social.friends || []) {
      let a = []
      if (q.room && q.room !== room) a.push(btn('Join', () => join(q.room)))
      a.push(btn('Remove', () => send('unfriend', { to: q.id })))
      item({ ...q, name: q.name + (q.online ? ' • online' : ' • offline') }, ...a)
    }
    add(
      para(
        'Your guest identity is saved on this browser only. Accepted friends can see and join your lobby.',
      ),
    )
  } else if (title === 'Badges') {
    const rider = people.get(me) || { xp: 0, wins: 0 }
    const level = Math.floor(rider.xp / 100) + 1
    add(
      head('Level ' + level + ' • ' + rider.xp + ' XP'),
      para(
        100 -
          (rider.xp % 100) +
          ' XP to level ' +
          (level + 1) +
          '. Earn 20 XP by competing or 50 XP for a win.',
      ),
    )
    for (let [label, num, need] of [
      ['First draw', rider.xp, 20],
      ['First win', rider.wins, 1],
      ['Three wins', rider.wins, 3],
      ['Ten wins', rider.wins, 10],
      ['Table regular', rider.xp, 500],
      ['Frontier Sheriff', found.size, 5],
    ]) {
      const e = node('div', '', 'item')
      e.append(
        node('span', (num >= need ? '★ ' : '☆ ') + label),
        node('b', num >= need ? 'Earned' : num + ' / ' + need),
      )
      add(e)
    }
    add(para('Find all five floor stars to wear a sheriff star on your glove. Badges have no cash value.'))
  } else if (title === 'Standings') {
    add(head('Frontier leaderboard'))
    for (let [i, q] of (social.board || []).entries()) item({ ...q, name: i + 1 + '. ' + q.name })
    if (!social.board?.length) add(para('Complete your first round to start the board.'))
  }
}
on('browse', () => panel('Lobbies'))
on('ride', ride)
on('streetExit', () => travel(3))
on('lift', () => panel('Lift'))
on('clans', () => panel('Clans'))
on('case', () => panel('Journal'))
on('close', dismiss)
on('menu', () => panel('Menu'))
on('room', () => panel('Lobby'))
on('people', () => panel('Players'))
on('how', () => panel('Field guide'))
on('mic', async () => {
  await voice.toggle()
  voice.sync(me, people)
  micState()
})
function micState() {
  $('mic').textContent = voice.on ? '◉ Mic on' : 'Mic off'
  $('mic').classList.toggle('selected', voice.on)
}
function feed(t) {
  let e = node('div', t)
  $('feed').append(e)
  if ($('feed').children.length > 4) $('feed').firstChild.remove()
  setTimeout(() => e.remove(), 7200)
}
function closeChat() {
  $('chat').hidden = true
  $('say').hidden = false
  $('message').blur()
}
function chat() {
  unlock()
  dismiss()
  $('chat').hidden = false
  $('say').hidden = true
  $('message').focus()
}
on('say', chat)
$('chat').onsubmit = (e) => {
  e.preventDefault()
  let text = $('message').value.trim()
  if (text) send('chat', { text })
  $('message').value = ''
  closeChat()
}
window.addEventListener('keydown', (e) => {
  if (document.getElementById('paperExits')?.open) return
  if (editing) {
    if (e.code === 'Escape') finish(false)
    return
  }
  if (e.code === 'Escape') {
    if (view) dismiss()
    else if (tradingSeat(seat) && $('chat').hidden) recenter()
    else closeChat()
    return
  }
  if (e.target.matches('input,textarea,select') || (view && e.code !== 'Tab')) return
  if (!connected || !$('chat').hidden || e.repeat || e.defaultPrevented) return
  if (chair != null && !view) {
    if (e.code === 'KeyM') $('mic').click()
    if (e.code === 'KeyT') chat()
    if (e.code === 'KeyP') panel('Players')
    if (e.code === 'KeyE') send('jack', { action: 'leave' })
    return
  }
  if (tradingSeat(seat) && !view) {
    if (e.code === 'KeyQ') inspect()
    if (e.code === 'KeyP') panel('Players')
    if (e.code === 'KeyM') $('mic').click()
    if (e.code === 'KeyT') chat()
    if (['Digit1', 'Digit2', 'Digit3'].includes(e.code)) trade(2 - Number(e.code.at(-1)))
    return
  }
  if (e.code === 'Tab') {
    e.preventDefault()
    view ? dismiss() : panel('Menu')
    return
  }
  if (view) return
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight'].includes(e.code)) keys.add(e.code)
  if (e.code === 'Space' && seat < 0) {
    e.preventDefault()
    leap()
  }
  if (e.code === 'KeyT' || (e.code === 'Enter' && document.activeElement.tagName !== 'BUTTON')) {
    e.preventDefault()
    chat()
  }
  if (e.code === 'KeyJ' && !$('invitation').hidden) $('acceptInvite').click()
  if (e.code === 'KeyX' && floor !== 3) travel(3)
  if (e.code === 'KeyL') panel('Lift')
  if (e.code === 'KeyN') panel('Journal')
  if (e.code === 'KeyK') panel('Clans')
  if (e.code === 'KeyP') panel('Players')
  if (e.code === 'KeyV') toggleCam()
  if (e.code === 'KeyF' && seat < 0) panel('Tables')
  if (e.code === 'KeyB') panel('Emotes')
  if (e.code === 'KeyC') tailor()
  if (e.code === 'KeyG') send('emote', { emote: 'drink' })
  if (e.code === 'KeyR') ride()
  if (e.code === 'KeyM') $('mic').click()
  if (e.code === 'KeyE') interact()
  if (seat >= 0 && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) trade(2 - Number(e.code.at(-1)))
})
window.onkeyup = (e) => keys.delete(e.code)
window.onblur = () => {
  keys.clear()
  joyX = joyY = 0
}
const exits = exitOrders(send, sound)
const controls3D = tradeBar({
  exits: exits.open,
  trade,
  send,
  invite: () => panel('Players'),
  center: recenter,
  inspect,
})
on('call', () => panel('Players'))
let previous = ''
function gameUI() {
  const q = tables[seat],
    mine = q?.seats.find((v) => v.id === me)
  const active = tradingSeat(seat) && !!mine
  const partyGame = !!mine && !active
  $('station').hidden = !partyGame
  $('party').hidden = !partyGame
  $('left').hidden = true
  for (const k of ['cross', 'where', 'guide', 'touch']) $(k).hidden = !!mine
  document.body.classList.toggle('trading', active)
  if (!active) {
    exits.close()
    controls3D.hide()
    if (deskIndex !== -1) {
      cam.fov = cfg.fov
      cam.updateProjectionMatrix()
      recenter()
      deskIndex = -1
      lastMove = ''
      delay = 0
      canvas.style.cursor = ''
      document.body.classList.remove('directOrders')
    }
  }
  if (!mine) {
    previous = ''
    return
  }
  if (active && deskIndex !== seat) {
    recenter()
    deskIndex = seat
    unlock()
    $('prompt').hidden = true
    $('radar').hidden = true
    $('tools').hidden = true
    $('tracker').textContent = ''
  }
  const won = q.phase === 'result' && q.winners.includes(me)
  if (previous !== q.phase) {
    if (won) celebrate()
    sound(won ? 'win' : active && q.phase === 'live' ? 'bell' : 'roll')
    previous = q.phase
  }
  if (active) {
    exits.update(q, mine)
    controls3D.update(q, me)
    return
  }
  $('station').classList.toggle('won', won)
  $('tableName').textContent = q.name
  $('format').textContent = tablesAt[seat][3] + ' / ' + q.duration + 's'
  $('timer').textContent = ['live', 'countdown'].includes(q.phase) ? q.left + 's' : q.phase
  $('call').hidden = q.phase !== 'waiting' || q.seats.length >= q.cap
  $('ready').hidden = !['waiting', 'result'].includes(q.phase)
  $('ready').disabled = mine.ready && q.phase !== 'result'
  $('ready').textContent =
    q.phase === 'result'
      ? 'Rematch'
      : mine.ready
        ? 'Ready ✓'
        : q.seats.length === 1
          ? 'Ready vs house'
          : 'Ready up'
  $('partyTime').hidden = false
  $('partyTime').textContent = $('timer').textContent
  party(q, me, send, sound)
}
function trade(side) {
  if (seat === 4 || seat === 5) return
  if (tables[seat]?.phase === 'live') {
    const g = tables[seat],
      v = g.seats.find((a) => a.id === me)
    if (!v || v.liquidated || v.side === side || !['practice', 'live'].includes(g.feedStatus)) return
    world.pads?.get(seat)?.press(side)
    send('trade', { side })
  }
}
for (const b of document.querySelectorAll('[data-side]')) b.onclick = () => trade(Number(b.dataset.side))
on('ready', () => send('ready'))
on('leave', () => send('leave'))
let targetRoom = 'public',
  retry = 0,
  retryDelay = 1350,
  rejoining = false
function showTitle(message) {
  connected = rejoining = false
  clearTimeout(retry)
  dismiss()
  // The outfitters stay open over the title. Closing them reveals it.
  $('home').hidden = editing
  $('hud').hidden = true
  $('msg').textContent = message
}
function join(target, again = false) {
  clearTimeout(retry)
  rejoining = again
  targetRoom = target
  store.alias = $('alias').value.trim() || 'Rider'
  const hello = () => send('join', { room: targetRoom, name: store.alias, skin, look, token: store.guest })
  if (ws?.readyState === 1) {
    hello()
    return
  }
  if (ws?.readyState === 0) return
  $('msg').textContent = 'Connecting…'
  const socket = new WebSocket(
    (location.protocol === 'https:' ? 'wss' : 'ws') + '://' + location.host + '/ws',
  )
  ws = socket
  socket.onopen = hello
  socket.onmessage = (e) => {
    if (ws !== socket) return
    let m
    try {
      m = JSON.parse(e.data)
    } catch {
      return
    }
    if (m && typeof m.t === 'string') receive(m)
  }
  socket.onclose = (ev) => {
    if (ws !== socket) return
    voice.stop()
    micState()
    unlock()
    if (ev.code === 4001) return showTitle('This character joined another window.')
    if (connected) {
      toast('Lost connection. Rejoining…')
      // Back off with jitter so a server restart is not met by every rider at once.
      retry = setTimeout(() => join(room, true), retryDelay * (0.85 + Math.random() * 0.3))
      retryDelay = Math.min(15000, retryDelay * 1.7)
    } else $('msg').textContent = 'Server unavailable. Try again.'
  }
}
function receive(m) {
  const id = m.id,
    q = people.get(id)
  switch (m.t) {
    case 'jack':
      if (m.state.players.length > (jackState?.players?.length ?? 0)) sound('chips')
      jackState = m.state
      syncChair()
      break
    case 'midway':
      sideState = m.state
      if (chair != null && chair >= 5) syncChair()
      else renderGame()
      break
    case 'markets':
      controls3D.markets(m.markets)
      break
    case 'welcome': {
      controls3D.markets(m.markets ?? [])
      $('invitation').hidden = true
      voice.stop()
      for (let k of [...crowd.keys()]) remove(k)
      people.clear()
      dismiss()
      closeChat()
      $('feed').replaceChildren()
      me = id
      room = m.room
      isPrivate = m.private
      roomName = m.roomName
      owner = m.owner
      tables = m.tables
      social = m
      connected = true
      rejoining = false
      retryDelay = 1350
      store.guest = m.token
      $('home').hidden = true
      $('hud').hidden = editing
      $('msg').textContent = ''
      for (let p of m.players) upsert(p)
      lastMove = ''
      const own = people.get(me)
      switchFloor(own.floor || 0, false, own)
      seat = own.table
      x = own.x
      z = own.z
      aim = own.a || 0
      pitch = 0
      jump = 0
      goal = targets[floor]
      $('room').textContent = isPrivate ? '★ ' + room : '★ ' + roomName
      micState()
      gameUI()
      sound('door')
      tipTime = performance.now()
      toast(
        isPrivate
          ? 'Invite code ' + room + ' • Click the code to share'
          : 'Follow the street to Silver Ace • E at a door • L for town',
      )
      break
    }
    case 'lobby':
      roomName = m.roomName
      owner = m.owner
      if (view === 'Lobby') panel('Lobby')
      return
    case 'notice':
      toast(m.message)
      return
    case 'invite': {
      if (seat >= 0 || chair != null || editing || voice.muted.has(m.from)) return
      sound('invite')
      const el = $('invitation'),
        name = tablesAt[m.table][2]
      el.hidden = false
      const reply = btn('Join [J]', () => {
        el.hidden = true
        if (m.table === 26 && seat < 0 && chair == null) {
          dismiss()
          closeChat()
          unlock()
          if (floor !== 4) send('floor', { floor: 4 })
          send('jack', { action: 'seat', station: 26 })
          return
        }
        if (seat >= 0 || people.get(m.from)?.table !== m.table)
          return toast('That seat is no longer available.')
        dismiss()
        closeChat()
        unlock()
        if (tableFloor(m.table) !== floor) {
          nextGoal = m.table
          send('floor', { floor: tableFloor(m.table) })
        }
        goal = m.table
        const [u, v] = tablesAt[m.table]
        x = u
        z = v + (tradingSeat(m.table) ? 3.75 : 2.8)
        aim = 0
        pitch = 0
        send('sit', { table: m.table })
      })
      reply.id = 'acceptInvite'
      const decline = btn('×', () => (el.hidden = true))
      decline.setAttribute('aria-label', 'Dismiss invite')
      el.replaceChildren(
        node('span', m.name + ' • ' + name),
        reply,
        decline,
      )
      setTimeout(() => {
        if (el.contains(reply)) el.hidden = true
      }, 18000)
      return
    }
    case 'error':
      editorAction = false
      // The room filled or closed while we were away. No session exists on
      // this socket, so return to the title instead of a frozen town.
      if (rejoining) {
        showTitle(m.message)
        return
      }
      if (connected) toast(m.message)
      else $('msg').textContent = m.message
      break
    case 'player':
      if (!people.has(m.player.id)) {
        sound('join')
        feed(m.player.name + ' walked in.')
      }
      upsert(m.player)
      if (m.player.id === me && m.player.floor !== floor) switchFloor(m.player.floor || 0, true, m.player)
      if (me === m.player.id && seat !== m.player.table) {
        seat = m.player.table
        if (seat >= 0) {
          unlock()
          $('invitation').hidden = true
        }
        gameUI()
      }
      break
    case 'gone':
      if (q) feed(q.name + ' left.')
      remove(id)
      break
    case 'move':
      if (q) Object.assign(q, m)
      return
    case 'emote': {
      if (m.emote === 'drink' && (id === me || q?.floor === floor)) sound('mug')
      let a = crowd.get(id)
      if (a) {
        a.act = m.emote
        a.until = performance.now() + 3400
      } else if (id === me) {
        performanceUntil = performance.now() / 1000 + 3.4
        perform = m.emote
        if (m.emote === 'drink') drinking = performance.now() / 1000 + 2.6
        pulse = 0.42
        toast(m.emote === 'drink' ? 'Cheers!' : 'Emote • ' + m.emote)
      }
      return
    }
    case 'chat': {
      if (voice.muted.has(id)) return
      if (id !== me) sound('chat')
      feed(m.name + '  /  ' + m.text)
      const a = crowd.get(id)
      if (a) {
        if (a.words) {
          a.root.remove(a.words)
          a.words.material.map.dispose()
          a.words.material.dispose()
        }
        a.words = label(m.text.slice(0, 40))
        a.words.position.y = 3.16
        a.root.add(a.words)
        a.expires = performance.now() + 5600
      }
      return
    }
    case 'voice':
      if (q) {
        q.voice = m.on
        if (id !== me) upsert(q)
      }
      micState()
      break
    case 'rtc':
      voice.signal(m.from, m.data)
      return
    case 'social':
      if (m.requests.length > (social.requests?.length || 0)) toast('New friend request • Press P')
      social = m
      if (view === 'Clans' || (view === 'Clan editor' && editorAction)) {
        editorAction = false
        panel('Clans')
      }
      break
    case 'table': {
      const g = m.table
      if (g.id === seat && tradingSeat(seat)) {
        const prev = tables[seat],
          old = prev?.seats.find((a) => a.id === me),
          v = g.seats.find((a) => a.id === me)
        if (v && old) {
          if (g.feedStatus === 'paused' && prev.feedStatus !== 'paused') {
            sound('alert')
            toast('Price feed paused • orders frozen')
          } else if (g.feedStatus === 'void' && prev.feedStatus !== 'void')
            toast('Round void • no XP or winner')
          else if (v.liquidated && !old.liquidated) {
            sound('liquidated')
            toast('Liquidated • paper position closed')
          } else if (g.phase === 'live' && old.side !== v.side) {
            sound(v.side === 1 ? 'long' : v.side === -1 ? 'short' : 'flat')
            if (v.exitReason === 'stop' || v.exitReason === 'target')
              toast(v.exitReason === 'stop' ? 'Stop loss filled' : 'Take profit filled')
          }
        }
      }
      tables[g.id] = g
      story.record(m.table, me)
      if (m.table.id === seat) gameUI()
      return
    }
  }
  voice.sync(me, people)
  $('people').textContent = 'Players ' + people.size + (social.requests?.length ? ' •' : '')
  let own = people.get(me)
  if (own)
    $('stats').textContent =
      'LV ' + (Math.floor(own.xp / 100) + 1) + '  /  ' + own.wins + ' W   /   ' + own.xp + ' XP'
  if (view === 'Players' || view === 'Standings') panel(view)
}
$('alias').value =
  store.alias ||
  ['Lucky', 'Rook', 'Ace', 'Scout', 'Dust'][Math.floor(Math.random() * 5)] +
    Math.floor(100 + Math.random() * 900)
$('join').onsubmit = (e) => {
  e.preventDefault()
  $('codeForm').hidden ? join('public') : $('go').click()
}
on('host', () => join('create'))
on('codeBtn', () => {
  $('codeForm').hidden = !$('codeForm').hidden
  if (!$('codeForm').hidden) $('code').focus()
})
on('go', () => {
  let c = $('code').value.trim()
  if (!/^[a-z0-9]{6}$/i.test(c)) $('msg').textContent = 'Enter the six-character code.'
  else join(c)
})
let code = new URLSearchParams(location.search).get('room')
if (code && /^[A-Z0-9]{6}$/i.test(code)) {
  $('codeForm').hidden = false
  $('code').value = code
  $('enter').textContent = 'Join lobby ' + code
}
window.introStage?.('Saddling up…', 75)
switchFloor(3, false)
window.introStage?.('Setting the tables…', 94)
animate(performance.now())
requestAnimationFrame(() => {
  document.body.classList.add('loaded')
  window.introReady?.()
})

function toggleCam() {
  third = !third
  store.viewCamera = third ? 'chase' : 'first'
  toast(third ? 'Third person • V to switch' : 'First person • V to switch')
}
function tailor() {
  if (seat >= 0) return toast('Stand up before changing your outfit.')
  dismiss()
  unlock()
  editing = true
  spinAngle = 0
  stash = { look: { ...look }, skin }
  $('studio').hidden = false
  $('hud').hidden = true
  $('home').hidden = true
  let box = $('parts')
  box.replaceChildren()
  for (const [key, items] of Object.entries({ outfit: styleNames, ...wardrobe, pet: pets })) {
    const wrap = node('div', '', 'part'),
      line = node('div'),
      val = node('span', items[key === 'outfit' ? skin : look[key]])
    function change(by) {
      let next = ((key === 'outfit' ? skin : look[key]) + items.length + by) % items.length
      if (key === 'outfit') skin = next
      else look[key] = next
      val.textContent = items[next]
      outfit(skin)
      spinAngle = 0
    }
    let left = btn('‹', () => change(-1)),
      right = btn('›', () => change(1))
    left.setAttribute('aria-label', 'Previous ' + key)
    right.setAttribute('aria-label', 'Next ' + key)
    line.append(left, val, right)
    wrap.append(node('small', key), line)
    box.append(wrap)
  }
}
function finish(save) {
  if (!save) {
    look = stash.look
    skin = stash.skin
  } else {
    store.look = JSON.stringify(look)
    store.skin = skin
    if (connected) send('look', { look, skin })
  }
  editing = false
  $('studio').hidden = true
  $('hud').hidden = !connected
  $('home').hidden = connected
  outfit(skin)
}
on('tailor', tailor)
on('apply', () => finish(true))
on('cancel', () => finish(false))
on('random', () => {
  const prev = stash
  look.pet = Math.floor(Math.random() * pets.length)
  for (const key of Object.keys(wardrobe)) look[key] = Math.floor(Math.random() * wardrobe[key].length)
  outfit(Math.floor(Math.random() * 6))
  tailor()
  stash = prev
})
$('spin').onpointerdown = (e) => {
  spinStart = e.clientX
  $('spin').setPointerCapture(e.pointerId)
}
$('spin').onpointermove = (e) => {
  if ($('spin').hasPointerCapture(e.pointerId)) {
    spinAngle += (e.clientX - spinStart) * 0.018
    spinStart = e.clientX
  }
}
on('tracker', () => panel('Tables'))

function celebrate() {
  const shower = node('div')
  shower.id = 'prize'
  for (let k = 0; k < 35; k++) {
    const star = node('i', k % 3 === 0 ? '★' : '▪')
    star.style.left = Math.random() * 100 + '%'
    star.style.animationDelay = Math.random() * 0.72 + 's'
    star.style.setProperty('--dx', (Math.random() - 0.5) * 250 + 'px')
    shower.append(star)
  }
  document.body.append(shower)
  setTimeout(() => shower.remove(), 2800)
}
