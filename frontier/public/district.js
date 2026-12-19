export { buildHouse } from './houses.js'
const signs = ['♠', '★', '♦', '☾', '♣', '7']
const cash = (n) => (n > 0 ? '+' + n : String(n))
export function sidePanel(root, title, data, id, send, sound) {
  const { wallet: p, draw, wheel } = data
  const slot = title === 'Silver slots',
    duel = title === 'Showdown',
    game = duel ? draw : wheel
  const el = (t, v = '', cls = '') => {
    let n = document.createElement(t)
    n.className = cls
    n.textContent = v
    return n
  }
  const action = (txt, a, b = {}, off = false) => {
    let n = el('button', txt)
    n.disabled = off
    n.onclick = () => send({ action: a, ...b })
    return n
  }
  const stage = el('section', '', 'midway')
  const banner = el(
    'div',
    duel ? 'DEAD MAN’S   /   FIRST TO DRAW' : 'SILVER ACE   /   ' + p.bank + ' PLAY CHIPS',
    'mast',
  )
  const row = el('div', '', 'choices')
  const timer = el('span')
  const players = game.players,
    mine = players.find((a) => a.id === id)
  const until = slot ? p.spin : game.until
  function countdown() {
    timer.textContent = until > Date.now() ? '   •   ' + Math.ceil((until - Date.now()) / 1000) + 's' : ''
  }
  countdown()
  const interval = setInterval(countdown, 250)
  banner.append(timer)
  stage.append(banner)
  let timeout, hot
  if (slot) {
    const rolling = p.spin > Date.now()
    const reels = el('div', '', 'reels')
    for (let r of p.reels) reels.append(el('b', signs[r]))
    const outcome = el('h2', p.spin ? cash(p.last) + ' chips' : 'Three of a kind')
    const spin = action('Pull lever   /   10', 'spin', {}, rolling || p.bank < 10)
    if (rolling) {
      reels.classList.add('rolling')
      sound('roll')
      outcome.textContent = 'Rolling…'
      timeout = setTimeout(() => {
        reels.classList.remove('rolling')
        spin.disabled = p.bank < 10
        outcome.textContent = cash(p.last) + ' chips'
        sound(p.last > 0 ? 'win' : 'click')
      }, p.spin - Date.now())
    }
    row.append(spin)
    stage.append(
      reels,
      outcome,
      row,
      el(
        'p',
        'Three 7s pay 500. Other triples pay 150. A pair returns your 10. Each reel has six equally likely symbols.',
      ),
    )
  } else if (duel) {
    const active = game.stage === 'fire' || game.stage === 'wait'
    const label = { open: 'Join the line', wait: 'Hold…', fire: 'DRAW!', result: game.result }[game.stage]
    const board = el(
      'button',
      mine?.time === -1 ? 'Too early' : mine?.time != null && active ? mine.time + ' ms' : label,
      'reaction ' + game.stage,
    )
    board.disabled = game.stage === 'result' || (active ? !mine || mine.time !== null : !!mine)
    board.onpointerdown = () => {
      if (active && !board.disabled) send({ action: 'fire' })
    }
    board.onclick = (e) => {
      if (!active) send({ action: 'ready' })
      else if (!e.detail) board.onpointerdown()
    }
    hot = (e) => {
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault()
        if (!board.disabled) board.click()
      }
    }
    addEventListener('keydown', hot)
    if (game.stage === 'fire') sound('roll')
    stage.append(
      board,
      el(
        'p',
        'Join with friends or face the sheriff alone. Wait for DRAW, then tap or hit Space. An early shot disqualifies you. Lowest server time wins. Connection latency counts.',
      ),
    )
  } else {
    const ball = el(
      'div',
      game.stage === 'result' ? String(game.result) : game.stage === 'spin' ? '✦' : '♠',
      'ball ' + game.stage,
    )
    stage.append(
      ball,
      el(
        'h2',
        game.stage === 'result'
          ? game.color.toUpperCase()
          : game.stage === 'spin'
            ? 'No more bets'
            : mine
              ? 'On ' + mine.pick
              : 'Place your chips',
      ),
    )
    if (game.stage === 'spin') sound('roll')
    for (const pick of ['black', 'ivory', 'zero'])
      row.append(
        action(pick.toUpperCase(), 'wheel', { pick }, !!mine || p.bank < 10 || game.stage !== 'open'),
      )
    stage.append(
      row,
      el(
        'p',
        '10 chips per spin. Black covers even numbers 2–36, ivory covers odd numbers 1–35. Both pay 2×. Zero pays 36×. One shared spin per round.',
      ),
    )
  }
  if (!slot)
    for (const a of players) {
      let line = el('div', a.name + (a.id === id ? ' • YOU' : ''), 'scoreline')
      line.append(
        el(
          'span',
          duel
            ? a.time === null
              ? 'Ready'
              : a.time < 0
                ? 'Early'
                : a.time + ' ms'
            : a.pick + (a.net == null ? '' : '   ' + cash(a.net)),
        ),
      )
      stage.append(line)
    }
  if (!duel) {
    if (p.bank < 10 && !wheel.players.some((a) => a.id === id))
      stage.append(action('Refill practice chips', 'refill'))
    stage.append(
      el(
        'small',
        'Slots and roulette share a practice balance in this lobby. Blackjack has its own chips. No cash value.',
      ),
    )
  }
  root.replaceChildren(stage)
  return () => {
    clearTimeout(timeout)
    clearInterval(interval)
    if (hot) removeEventListener('keydown', hot)
  }
}
