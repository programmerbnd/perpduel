import { seatPose } from './felt.js'
export function chairPose(i) {
  if (i < 5) return seatPose(i)
  if (i < 8) return { x: -8 + (i - 6) * 1.25, z: 3.66, aim: (i - 6) * 0.44 }
  return { x: 8 + (i - 9) * 1.15, z: 3.68, aim: 0 }
}
const el = (tag, txt, cl = '') => {
  const n = document.createElement(tag)
  n.textContent = txt
  n.className = cl
  return n
}
export function controls(send, invite, look, fx) {
  const root = document.createElement('section')
  root.id = 'feltHud'
  document.getElementById('hud').append(root)
  let prior,
    bet = 10,
    side = 'long',
    active = false,
    help = false,
    countTo = 0,
    clock,
    next,
    previous,
    prevWallet,
    settled,
    lastPhase
  const act = (action, rest = {}) => send('jack', { action, ...rest })
  function tick() {
    if (!active) return
    const left = Math.ceil((countTo - Date.now()) / 1000)
    if (clock) clock.textContent = left > 0 ? left + 's' : ''
    if (next && Date.now() >= next) {
      next = 0
      settled?.()
    }
  }
  function paint(i, s, d) {
    if (
      i != null &&
      i < 5 &&
      prior === i &&
      s.phase === 'open' &&
      previous?.phase === 'open' &&
      !s.players.some((a) => a.id === s.me) &&
      previous !== s &&
      root.querySelector('.coin')
    ) {
      previous = s
      countTo = s.until
      tick()
      return
    }
    prior = i
    active = i != null
    document.body.classList.toggle('atFelt', active)
    root.hidden = !active
    root.replaceChildren()
    if (!active) {
      previous = prevWallet = next = null
      help = false
      return
    }
    const redraw = () => paint(i, i < 5 ? previous : s, d)
    const bar = el('div', '', 'purse'),
      b = el('div', '', 'wagers'),
      nav = el('div', '', 'feltNav')
    const button = (row, text, fn, on = false, off = false) => {
      const o = el('button', text, on ? 'on' : '')
      o.onclick = fn
      o.disabled = off
      row.append(o)
      return o
    }
    const title = i < 5 ? 'Blackjack' : i < 8 ? 'Roulette' : 'Silver slots'
    root.append(nav, bar, b)
    nav.append(el('strong', title))
    if (i < 5) button(nav, 'Invite', invite)
    button(nav, 'Center view', look)
    button(nav, 'Rules', () => {
      help = !help
      redraw()
    })
    button(nav, 'Leave seat', () => act('leave'))
    const mine = s.players.find((a) => a.id === s.me)
    let text = '',
      bank = i < 5 ? s.bank : d?.wallet.bank
    countTo = 0
    next = 0
    if (i < 5) {
      countTo = s.until
      if (previous && s.phase === 'play' && previous.phase === 'open') fx('roll')
      if (previous && s.phase === 'result' && previous.phase !== 'result') fx(mine?.net > 0 ? 'win' : 'click')
      previous = s
      if (s.phase === 'open' && !mine) {
        text = 'Choose a position'
        if (bank < 10) {
          countTo = s.refillAt
          button(b, 'Refill', () => act('refill'))
        } else {
          if (bank < bet) bet = 10
          for (const n of [10, 20, 50, 100])
            button(
              b,
              String(n),
              () => {
                bet = n
                redraw()
              },
              bet === n,
              bank < n,
            ).classList.add('coin')
          for (const a of ['long', 'short'])
            button(
              b,
              a === 'long' ? '▲ Long' : '▼ Short',
              () => {
                side = a
                redraw()
              },
              side === a,
            )
          button(b, 'Bet ' + bet, () => act('bet', { side, bet }), true)
        }
      } else if (s.phase === 'open') {
        text = 'Bets open  ·  ' + s.players.length + ' in'
        b.append(el('span', mine.bet + ' ON ' + mine.side.toUpperCase() + '   /   WAITING FOR DEAL'))
      } else if (s.phase === 'result') {
        text = mine ? mine.status + '   ' + (mine.net > 0 ? '+' : '') + mine.net : 'Hand over'
        b.append(
          el(
            'span',
            'Dealer ' + s.total + (mine ? '   /   You ' + mine.total : '') + '   /   PDX 100 → ' + s.price,
          ),
        )
      } else {
        const turn = s.players.find((p) => p.id === s.turn)
        text = (mine ? 'You ' + mine.total + '    /    ' : '') + 'Dealer ' + s.total
        if (s.turn === s.me) {
          button(b, 'Hit', () => act('hit'), true)
          button(b, 'Stand', () => act('stand'))
          button(b, 'Double', () => act('double'), false, mine.cards.length !== 2 || bank < mine.bet)
        } else b.append(el('span', (turn?.name || 'Dealer') + ' to play'))
      }
    } else if (d) {
      const wheel = d.wheel,
        p = d.wallet
      if (i < 8) {
        countTo = wheel.until
        const wager = wheel.players.find((a) => a.id === s.me)
        text =
          wheel.stage === 'result'
            ? wheel.result + ' ' + wheel.color + '  ' + (wager ? (wager.net > 0 ? '+' : '') + wager.net : '')
            : wheel.stage === 'spin'
              ? 'Spinning…'
              : wager
                ? '10 on ' + wager.pick
                : '10 per spin'
        for (const pick of ['black', 'ivory', 'zero'])
          button(
            b,
            pick.toUpperCase(),
            () => send('midway', { action: 'wheel', pick }),
            pick === wager?.pick,
            !!wager || wheel.stage !== 'open' || bank < 10,
          )
        if (lastPhase !== wheel.stage && wheel.stage === 'spin') fx('roll')
        lastPhase = wheel.stage
      } else {
        const rolling = p.spin > Date.now()
        if (rolling) {
          next = p.spin
          settled = redraw
          if (prevWallet !== p.spin) fx('roll')
        }
        prevWallet = p.spin
        text = rolling ? 'Rolling…' : p.spin ? (p.last > 0 ? '+' : '') + p.last + ' chips' : 'Three of a kind'
        button(b, 'Pull lever   /   10', () => send('midway', { action: 'spin' }), true, rolling || bank < 10)
      }
      if (bank < 10) button(b, 'Refill', () => send('midway', { action: 'refill' }))
    }
    clock = el('b', '')
    bar.append(el('span', (bank ?? '—') + ' PLAY CHIPS'), el('strong', text), clock)
    if (help)
      root.append(
        el(
          'p',
          i < 5
            ? 'Dealer stands on soft 17. Blackjack pays 3:2. A random tick moves PDX from 100 to 99 or 101, adding or subtracting 20% of the bet even on losses or pushes. Leaving before the deal refunds your bet. After the deal you stand. Drag to look around.'
            : i < 8
              ? 'One shared spin. Black covers even numbers from 2–36 and ivory covers odd numbers from 1–35. Both return 2×. Zero returns 36×.'
              : 'A pair returns 10 chips, triples return 150 and three sevens return 500. Slots and roulette use a shared practice balance.',
          'feltHelp',
        ),
      )
    tick()
  }
  return { paint, tick }
}
