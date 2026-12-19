// In-world scoreboard. Server snapshots are authoritative for the clock, tape and result.
import * as THREE from 'three'

function leaders(q) {
  const final = q.phase === 'result'
  let rows = q.seats
    .filter((v) => v.traded)
    .map((v) => ({ label: v.name, pnl: v.pnl, won: q.winners.includes(v.id) }))
  if (q.id === 2) {
    rows = []
    for (let team = 0; team < 2; team++) {
      const players = q.seats.filter((v) => v.team === team)
      if (players.some((v) => v.traded))
        rows.push({
          label: team ? 'TEAM B' : 'TEAM A',
          pnl: players.reduce((sum, p) => sum + p.pnl, 0) / players.length,
          won: players.some((v) => q.winners.includes(v.id)),
        })
    }
  }
  if (final) rows = rows.filter((row) => row.won)
  rows.sort((a, b) => b.pnl - a.pnl)
  if (!rows.length) return [final ? 'NO WINNER' : 'AWAITING TRADES', '']
  const top = rows[0],
    tied = rows.length > 1 && (final || rows[1].pnl === top.pnl)
  const prefix = tied ? 'TIE' : final ? 'WIN' : 'LEAD'
  const name = tied
    ? rows
        .filter((v) => v.pnl === top.pnl || final)
        .map((v) => v.label)
        .join(' / ')
    : top.label
  return [prefix + '   ' + name, (top.pnl > 0 ? '+' : '') + top.pnl.toFixed(2) + '%']
}

function panel(g, q) {
  const light = '#fff2d7',
    mid = '#bcad98',
    black = '#100f0e',
    muted = '#675f56'
  const rect = (x, y, w, h, c) => {
    g.fillStyle = c
    g.fillRect(x, y, w, h)
  }
  function text(str, x, y, size, color, width, align = 'left') {
    g.fillStyle = color
    g.textBaseline = 'middle'
    g.textAlign = align
    g.font = 'bold ' + size + 'px "IBM",monospace'
    g.fillText(str, x, y, width)
  }
  g.clearRect(0, 0, 512, 192)
  const waiting = q.phase === 'waiting',
    counting = q.phase === 'countdown',
    final = q.phase === 'result'
  const lo = waiting ? 52 : 4,
    hi = 192 - lo
  rect(3, lo, 506, hi - lo, 'rgba(12,11,10,.94)')
  for (let y = lo + 3; y < hi; y += 4) rect(4, y, 504, 1, '#ffffff08')
  for (const s of [-1, 1])
    for (const v of [-1, 1]) {
      const x = s === 1 ? 510 : 2,
        y = v === 1 ? hi : lo
      rect(x, y, -s * 19, -v * 5, light)
      rect(x, y, -s * 5, -v * 19, light)
    }
  if (waiting) {
    text(q.seats.length + ' / ' + q.cap + ' SEATED', 25, 96, 34, light, 235)
    const full = q.seats.length >= q.cap
    rect(282, 69, 206, 54, full ? mid : light)
    text(full ? 'FULL' : 'JOIN  ›', 385, 96, 33, black, 179, 'center')
    return
  }
  text(counting ? 'DRAW IN' : final ? 'FINAL' : 'LIVE', 22, 31, 32, light, 161)
  if (q.id === 4 || q.id === 5) {
    if (!final) text(q.left + 's', 488, 31, 32, light, 110, 'right')
    text(q.name.toUpperCase(), 260, 31, 26, light, 225, 'center')
    const sorted = q.seats.slice().sort((a, b) => b.points - a.points)
    const lead = sorted[0]
    const stage = counting
      ? 'GET READY'
      : final
        ? q.winners.length === 1
          ? 'WINNER'
          : 'ROUND OVER'
        : q.id === 4
          ? q.shot
            ? 'TOSS IN FLIGHT'
            : q.seats.find((v) => v.id === q.turn)?.name + ' TO THROW'
          : 'ROUND ' + q.round + ' OF 7'
    text(stage, 256, 90, 32, light, 445, 'center')
    rect(21, 124, 470, 2, mid)
    text(counting ? q.seats.length + ' SEATED' : lead?.name || 'HOUSE', 24, 155, 27, mid, 346)
    if (!counting) text((lead?.points || 0) + ' PTS', 481, 155, 26, light, 113, 'right')
    return
  }
  text(q.price.toFixed(3), 259, 31, 33, light, 182, 'center')
  if (!final) text(q.left + 's', 488, 31, 35, light, 110, 'right')
  else text('CLOSED', 488, 31, 24, mid, 111, 'right')
  for (let y = 54; y <= 134; y += 40) rect(23, y, 466, 2, muted)
  for (let x = 23; x <= 489; x += 58) rect(x, 56, 2, 77, '#39352e')
  const tape = q.history.slice(-116)
  if (counting) {
    text('GET READY', 256, 95, 36, light, 380, 'center')
  } else {
    const low = Math.min(...tape),
      high = Math.max(...tape)
    const yy = (v) => (high === low ? 94 : Math.round(127 - (66 * (v - low)) / (high - low)))
    let x = 23,
      y = yy(tape[0])
    for (let j = 1; j < tape.length; j++) {
      const xx = 23 + Math.round((460 * j) / (tape.length - 1)),
        dy = yy(tape[j])
      rect(x, y, xx - x, 133 - y, '#d1c3aa25')
      rect(x - 2, y - 2, xx - x + 4, 4, light)
      rect(xx - 2, Math.min(y, dy) - 2, 4, Math.abs(dy - y) + 4, light)
      x = xx
      y = dy
    }
    rect(x - 6, y - 6, 12, 12, light)
  }
  const [lead, pnl] = counting ? [q.seats.length + ' SEATED', ''] : leaders(q)
  text(lead, 22, 160, 29, light, pnl ? 310 : 456)
  if (pnl) text(pnl, 490, 160, 31, light, 148, 'right')
}

export function makeSpectators(scene, tablesAt, floor = 0) {
  const signs = tablesAt.slice(0, 8).map(([x, z], i) => {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 192
    const g = c.getContext('2d'),
      map = new THREE.CanvasTexture(c)
    map.magFilter = THREE.NearestFilter
    map.colorSpace = THREE.SRGBColorSpace
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map, depthWrite: false, transparent: true, toneMapped: false }),
    )
    sprite.name = 'Table ticker ' + i
    sprite.position.set(x, 1.87, z)
    sprite.scale.set(2.96, 1.11, 1)
    sprite.visible = false
    scene.add(sprite)
    return { g, map, sprite, last: null }
  })
  return function tick(t, tables) {
    for (let i = 0; i < signs.length; i++) {
      const slot = signs[i],
        q = tables?.[i]
      const visible =
        (i === 4 || i === 5) && q && q.floor === floor && q.phase !== 'idle' && q.seats.length > 0
      slot.sprite.visible = Boolean(visible)
      if (!visible) {
        slot.last = null
        continue
      }
      slot.sprite.position.y = 1.87 + 0.034 * Math.sin(2.1 * t + i)
      if (slot.last !== q) {
        panel(slot.g, q)
        slot.map.needsUpdate = true
        slot.last = q
      }
    }
  }
}
