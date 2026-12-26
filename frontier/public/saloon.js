let pongModule
const $ = (id) => document.getElementById(id)
function el(type, text, css = '') {
  const o = document.createElement(type)
  o.textContent = text
  o.className = css
  return o
}
const rank = (c) => (c ? { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }[c.rank] || String(c.rank) : '?')
const suits = ['♠', '♥', '♦', '♣']
function playing(c, cls = '') {
  const a = el('div', '', 'playing ' + cls)
  if (c) {
    const s = suits[c.suit]
    a.append(el('b', rank(c)), el('strong', s), el('b', rank(c)))
  } else a.append(el('strong', '★'))
  return a
}
function cards(container, q, mine, send, sfx) {
  let reveal = q.reveal || q.phase === 'result',
    isLive = q.phase === 'live'
  let id = q.round + '-' + q.phase + '-' + reveal + '-' + mine.picked
  if (container.dataset.key === id) return
  if (container.dataset.key && isLive) sfx(reveal ? (mine.correct ? 'win' : 'roll') : 'click')
  container.dataset.key = id
  const hand = el('div', '', 'hand'),
    history = el('div', '', 'past'),
    buttons = el('div', '', 'bets')
  let c = q.card
  const turn = el('div', 'ROUND ' + (q.round || 1) + ' / 7', 'subhead')
  if (isLive || reveal)
    for (let h of (q.history || []).slice(-8)) history.append(el('span', rank(h) + suits[h.suit]))
  hand.append(
    playing(reveal ? q.prev : c),
    el('span', '→'),
    playing(reveal ? c : null, reveal ? 'flip' : 'back'),
  )
  const locked = mine.picked || mine.guess
  for (let g of ['higher', 'lower']) {
    const button = el('button', g === 'higher' ? '▲ Higher' : '▼ Lower', mine.guess === g ? 'selected' : '')
    button.disabled = !isLive || !!locked || reveal
    button.onclick = () => {
      sfx('click')
      send('guess', { guess: g })
    }
    buttons.append(button)
  }
  container.replaceChildren(turn, hand, history, buttons)
}
export function party(q, me, send, sfx) {
  let pane = $('party'),
    mine = q.seats.find((v) => v.id === me),
    bus = q.id === 5
  if (pane.dataset.id !== String(q.id)) {
    pane.replaceChildren()
    pane.dataset.key = ''
    pane.dataset.id = q.id
  }
  pane.className = bus ? 'bus' : 'pong'
  const live = q.phase === 'live',
    done = q.phase === 'result'
  $('timer').textContent = live || q.phase === 'countdown' ? q.left + 's' : q.phase
  let msg = 'Wait for friends, or ready up for a house opponent.'
  if (q.seats.length > 1) msg = 'Everyone at the table must ready up.'
  if (q.phase === 'countdown') msg = 'Get ready…'
  if (live && bus) {
    msg = q.reveal
      ? mine.correct === true
        ? 'Correct! +1 point'
        : mine.correct === false
          ? 'Missed this one.'
          : mine.picked
            ? 'Equal ranks. Push.'
            : 'No guess this round.'
      : mine.picked
        ? 'Locked in. Waiting for the reveal…'
        : 'Will the next card be higher or lower?'
  }
  if (live && !bus)
    msg = q.shot
      ? 'Ball in play…'
      : q.turn === me
        ? 'Your throw! Aim for an open cup.'
        : 'Your rival is aiming…'
  if (done)
    msg =
      q.winners.length > 1
        ? 'Tie game'
        : q.winners.includes(me)
          ? '★ You won'
          : q.winners.length
            ? q.seats.find((v) => v.id === q.winners[0])?.name + ' won'
            : 'No winner'
  $('result').textContent = msg
  $('terms').textContent = bus
    ? 'Seven draws. Ace high. Equal cards push. Each correct call earns one point.'
    : 'Click a cup or drag and release. Clear the rack or lead after 12 throws each. Virtual cups only.'
  $('seats').replaceChildren(
    ...q.seats.map((v) => {
      const r = el('div', '', v.id === me ? 'seat mine' : 'seat')
      let label = el('span', v.name)
      let note = v.ready ? 'Ready' : 'Waiting'
      if (done) note = 'Final'
      else if (live)
        note = bus
          ? q.reveal
            ? v.guess || 'Passed'
            : v.picked
              ? 'Locked'
              : 'Thinking'
          : v.id === q.turn
            ? 'Throwing'
            : 'On deck'
      label.append(el('small', note))
      r.append(label, el('b', (v.points || 0) + (bus ? ' pts' : ' / 6')))
      return r
    }),
  )
  if (bus) cards(pane, q, mine, send, sfx)
  else {
    pongModule ??= import('./pong.js')
    pongModule
      .then(({ renderPong }) => {
        if (pane.dataset.id === '4' && !pane.hidden) renderPong(pane, q, me, send, sfx)
      })
      .catch(() => {
        // A failed download is retried on the next table update.
        pongModule = null
      })
  }
}
