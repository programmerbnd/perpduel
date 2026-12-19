import * as T from 'three'

// Adapted from Frontier's desks.js. Only upload a texture when the text changes.
const face = new T.PlaneGeometry()
const pad = new T.BoxGeometry(1, 1, 0.042)
const trim = new T.MeshStandardMaterial({color: 0xb08c5d, roughness: 0.32, metalness: 0.42})
function board() {
  const c = document.createElement('canvas')
  c.width = 640
  c.height = 200
  const g = c.getContext('2d')
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  map.generateMipmaps = false
  map.minFilter = T.LinearFilter
  const screen = new T.Mesh(face, new T.MeshBasicMaterial({ map, toneMapped: false }))
  const frame = new T.Mesh(pad, trim)
  screen.position.z = 0.023
  frame.add(screen)
  let last = ''
  function draw(q, p, self) {
    const done = q.phase === 'result'
    const live = q.phase === 'live'
    const voided = q.feedStatus === 'void'
    const won = done && (q.outcome ? q.outcome === (self ? 'win' : 'loss') : q.winners?.includes(p.id))
    const side = voided ? 'VOID'
      : p.liquidated ? 'LIQUIDATED'
      : done ? won ? 'WIN' : p.traded === false ? 'NO TRADE' : q.outcome === 'draw' ? 'DRAW' : 'CLOSED'
      : !live ? q.phase === 'countdown' || !self ? 'READY' : 'WAITING'
      : p.side === 1 ? '▲ LONG' : p.side === -1 ? '▼ SHORT' : 'FLAT'
    const leverage = (p.leverage || 1) + '×'
    const pnl = Math.abs(p.pnl ?? 0) < 0.005 ? 0 : p.pnl
    const number = voided ? '—' : live || done ? (pnl > 0 ? '+' : '') + pnl.toFixed(2) + '%' : self ? leverage : '—'
    const label = self ? 'YOU' : (p.name || 'Rider').toUpperCase() + ' / BOT'
    const key = [side, number, label, self, won, leverage].join('|')
    if (key === last) return
    last = key
    const reverse = !!won || self
    const text = reverse ? '#151515' : '#fffdf1'
    const bg = reverse ? '#fffcf2' : '#0c0c0c'
    g.fillStyle = bg
    g.fillRect(0, 0, 640, 200)
    g.strokeStyle = text
    g.lineWidth = 4
    g.strokeRect(6, 6, 628, 188)
    g.fillStyle = text
    g.textBaseline = 'middle'
    g.textAlign = 'left'
    if (!self) {
      g.font = 'bold 64px IBM,monospace'
      g.fillText(label, 27, 55, 460)
      g.font = 'bold 43px IBM,monospace'
      g.textAlign = 'right'
      g.fillText(leverage, 615, 55, 110)
      g.fillRect(25, 96, 590, 3)
    }
    const y = self ? 107 : 146
    g.textAlign = 'left'
    g.font = (self ? 'bold 90px' : 'bold 65px') + ' IBM,monospace'
    g.fillText(self && (live || done) && !voided ? leverage + ' ' + side : side, 24, y, self ? 301 : 282)
    g.textAlign = 'right'
    if (live || done)
      g.fillStyle =
        pnl < 0 ? (reverse ? '#ac3029' : '#ff927f') : pnl > 0 ? (reverse ? '#01614e' : '#67ffc8') : text
    g.fillText(number, 616, y, self ? 268 : 292)
    map.needsUpdate = true
  }
  return { frame, draw }
}

export function makePlates(scene) {
  const player = board()
  const opponent = board()
  const stand = new T.Mesh(new T.BoxGeometry(0.055, 0.255, 0.056), trim)
  player.frame.position.set(0, 1.134, 1.744)
  player.frame.rotation.x = -0.83
  player.frame.scale.set(0.85, 0.168, 1)
  opponent.frame.position.set(1.137, 1.445, -1.407)
  opponent.frame.rotation.set(-0.15, -0.22, 0, 'YXZ')
  opponent.frame.scale.set(1.285, 0.404, 1)
  stand.position.set(1.137, 1.153, -1.407)
  scene.add(player.frame, opponent.frame, stand)
  return {
    update(round, lean, seated) {
      player.frame.visible = seated && !lean
      opponent.frame.visible = stand.visible = !lean
      if (lean) return
      player.draw(round, round.player, true)
      opponent.draw(round, round.bot, false)
    },
  }
}
