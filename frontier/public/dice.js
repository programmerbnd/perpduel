// Each hand is independent. The bartender sees only its own cup and the bids.
const dots = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]
function face(n) {
  const marks = dots[n]
    .map(
      (k) =>
        '<rect width="3" height="3" x="' + (3 + (k % 3) * 5) + '" y="' + (3 + Math.floor(k / 3) * 5) + '"/>',
    )
    .join('')
  return (
    '<svg aria-hidden="true" viewBox="0 0 19 20" shape-rendering="crispEdges"><path fill="#74716c" d="M2 2H17V4H19V18H17V20H2V18H0V4H2Z"/><path fill="' +
    (n ? '#fff6e2' : '#39393d') +
    '" d="M2 0H17V2H19V16H17V18H2V16H0V2H2Z"/>' +
    (n
      ? '<g fill="#151418">' + marks + '</g>'
      : '<path fill="#aaa9a5" d="M6 4H13V6H14V9H12V10H11V11H8V9H10V8H11V6H8V7H5V5H6ZM8 13H11V15H8Z"/>') +
    '</svg>'
  )
}
const count = (a, x) => a.filter((d) => d === x).length
const deal = () => Array.from({ length: 5 }, () => 1 + Math.floor(Math.random() * 6))
const claim = ({ n, f }) => n + ' × ' + f
const legal = (n, f, last) => n <= 10 && (!last || n > last.n || (n === last.n && f > last.f))
function bartender(cup, last, prior) {
  // P(at least k successes in five unseen fair dice).
  const chance = (n, f) =>
    [1, 4651 / 7776, 1526 / 7776, 276 / 7776, 26 / 7776, 1 / 7776, 0][
      Math.min(6, Math.max(0, n - count(cup, f)))
    ]
  if (last) {
    const faith = chance(last.n, last.f) + (prior === last.f ? 0.19 : 0.045)
    if (faith < 0.15 + Math.random() * 0.27) return null
  }
  let choice = null,
    best = -Infinity
  const bluff = Math.random() < 0.19
  for (let f = 1; f <= 6; f++) {
    const min = last ? last.n + Number(f <= last.f) : 1
    const n = Math.max(min, Math.min(3, count(cup, f) + (bluff ? 1 : 0)))
    if (!legal(n, f, last)) continue
    const score =
      chance(n, f) +
      (f === last?.f ? 0.18 : 0) +
      Math.random() * (bluff ? 0.75 : 0.28) -
      n * 0.085 -
      f * 0.017
    if (score > best) {
      choice = { n, f }
      best = score
    }
  }
  if (last && best < -0.06 && !bluff) return null
  return choice
}
const theme = `
.ld-frontier{display:grid;gap:12px;line-height:1.43;min-width:0;color:#f9f3e7;font:14px/1.42 IBM,monospace}
.ld-frontier .ld-row{display:flex;justify-content:space-between;align-items:center;gap:6px}
.ld-frontier .ld-label{font:12px Pixel,monospace;letter-spacing:.035em}
.ld-frontier .ld-score{font:21px Rye,serif;white-space:nowrap}
.ld-frontier summary{cursor:pointer;font:12px Pixel,monospace;padding:7px 0}
.ld-frontier details{color:#d7d5d0;border-bottom:1px solid #474747;padding-bottom:5px;font-size:13px}
.ld-frontier .ld-tray{background:#1c1c1e;border:1px solid #565554;box-shadow:inset 0 0 0 3px #141414;padding:13px;display:grid;gap:10px}
.ld-frontier .ld-dice{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:7px;justify-items:center}
.ld-frontier svg{display:block;width:100%;max-width:43px}
.ld-frontier .ld-match svg{filter:drop-shadow(0 0 5px #f1dda56b)}
.ld-frontier .ld-note{font-size:13px;color:#e0dbd1}
.ld-frontier .ld-lead{font:19px Rye,serif;margin-bottom:3px}
.ld-frontier .ld-turn{padding:10px 0;border-block:1px dashed #666;min-height:63px}
.ld-frontier .ld-die{padding:3px;min-width:0;border-bottom:3px solid transparent}
.ld-frontier .ld-match{border-color:#fff2d3}
.ld-frontier .ld-controls{display:grid;gap:10px}
.ld-frontier .ld-faces{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px}
.ld-frontier .ld-actions{display:grid;grid-template-columns:3fr 2fr;gap:8px}
.ld-frontier .ld-n{font:21px Rye,serif;min-width:28px;text-align:center}
.ld-frontier.ld-frontier button{display:grid;place-items:center;min-width:0;padding:8px 5px;text-align:center;font:13px Pixel,monospace}
.ld-frontier.ld-frontier button:focus-visible,.ld-frontier summary:focus-visible{outline:2px solid #fff;outline-offset:3px}
.ld-frontier .ld-faces button{padding:5px;display:grid;place-items:center}
.ld-frontier .ld-faces button[aria-pressed=true]{background:#9f9689;border-color:white;box-shadow:0 0 0 1px #fff}
.ld-frontier .ld-step{width:42px}.ld-frontier .ld-controls .ld-row{gap:4px}.ld-frontier .ld-controls .ld-label{font-size:11px}
.ld-frontier .ld-main{background:#f5ebd7;color:#111}
.ld-frontier .ld-main:hover{background:#d8c9ad;color:#070708}
.ld-frontier .ld-roll svg{animation:ld-fall .32s ease-out both}
@keyframes ld-fall{from{transform:translateY(-7px) rotate(-18deg);opacity:.4}to{transform:none;opacity:1}}
@media(prefers-reduced-motion:reduce){.ld-frontier .ld-roll svg{animation:none}}
`
export function openDice(container, fx = () => {}) {
  container.innerHTML =
    '<section class="ld-frontier" aria-label="Liar’s Dice"><style>' +
    theme +
    '</style><div class="ld-top"></div><details><summary>How to play</summary>Five dice each. No wilds. Bid the minimum number of one face across all ten dice. A bid of 3 × 4 means at least three fours. Raise the count, or keep the count and raise the face. Call “Liar!” if the bartender’s bid is too high. A true bid wins for the bidder. A false bid wins for the caller. First to two rounds wins.</details><div class="ld-tray"></div><div role="status" aria-live="polite" aria-atomic="true" class="ld-turn"></div><div class="ld-controls"></div></section>'
  const host = container.querySelector('.ld-frontier'),
    q = (c) => host.querySelector('.ld-' + c)
  let score = [0, 0],
    cup,
    bot,
    last,
    prev,
    n,
    f,
    mode,
    won,
    final,
    actual,
    timer
  function row(a, name, secret) {
    return (
      '<div class="ld-label">' +
      name +
      '</div><div class="ld-dice" role="img" aria-label="' +
      name +
      ': ' +
      (secret ? 'Hidden' : a.join(', ')) +
      '">' +
      a
        .map(
          (d) =>
            '<div class="ld-die ' +
            (!secret && mode === 'reveal' && last.f === d ? 'ld-match' : '') +
            '">' +
            face(secret ? 0 : d) +
            '</div>',
        )
        .join('') +
      '</div>'
    )
  }
  function btn(id, label, extra = '') {
    return '<button type="button" data-do="' + id + '" ' + extra + '>' + label + '</button>'
  }
  function selectBid() {
    f = 1
    n = last ? last.n : 1
    let value = -Infinity
    for (let j = 1; j <= 6; j++) {
      const k = last ? last.n + Number(j <= last.f) : 1
      if (k <= 10 && count(cup, j) - k > value) {
        value = count(cup, j) - k
        n = k
        f = j
      }
    }
  }
  function show(rolled = false, focus = '') {
    q('top').innerHTML =
      '<div class="ld-row"><span class="ld-label">You</span><span class="ld-score">' +
      score[0] +
      ' : ' +
      score[1] +
      '</span><span class="ld-label">Bartender</span></div><div class="ld-note">First to two rounds · No wilds</div>'
    q('tray').classList.toggle('ld-roll', rolled)
    q('tray').innerHTML = row(bot, 'Bartender', mode !== 'reveal') + row(cup, 'Your dice', false)
    const status = q('turn'),
      panel = q('controls')
    const headline = (s) => '<div class="ld-lead">' + s + '</div>'
    if (mode === 'reveal') {
      status.innerHTML =
        headline(
          final
            ? won
              ? 'You win the match'
              : 'Bartender wins the match'
            : won
              ? 'You take the round'
              : 'Bartender takes the round',
        ) +
        (last.mine ? 'Bartender called your ' : 'You called the bartender’s ') +
        claim(last) +
        '. Found ' +
        actual +
        ' of face ' +
        last.f +
        '.'
      panel.innerHTML = btn('again', final ? 'Play again' : 'Roll next round', 'class="ld-main"')
    } else if (mode === 'thinking') {
      status.innerHTML =
        headline(last ? 'You bid ' + claim(last) : 'Bartender opens') + 'Bartender is thinking…'
      panel.innerHTML = ''
    } else {
      status.innerHTML =
        headline(last ? 'Bartender bids ' + claim(last) : 'Make the first bid') +
        (last ? 'Raise the bid or call “Liar!”' : 'Count a face across both hands. You can bluff.')
      if (last && last.n === 10 && last.f === 6) {
        status.innerHTML = headline('Bartender bids 10 × 6') + 'Maximum bid. Call to reveal.'
        panel.innerHTML = btn('call', 'Liar!', 'class="ld-main"')
      } else {
        panel.innerHTML =
          '<div class="ld-row"><span class="ld-label">At least</span>' +
          btn('minus', '−', 'aria-label="Lower count" class="ld-step"') +
          '<span class="ld-n" aria-live="polite">' +
          n +
          '</span>' +
          btn('plus', '+', 'aria-label="Raise count" class="ld-step"') +
          '<span class="ld-label">of face</span></div>' +
          '<div class="ld-faces" role="group" aria-label="Choose face">' +
          [1, 2, 3, 4, 5, 6]
            .map((j) => btn('f' + j, face(j), 'aria-label="Face ' + j + '" aria-pressed="' + (j === f) + '"'))
            .join('') +
          '</div>' +
          '<div class="ld-actions">' +
          btn('bid', 'Bid ' + n + ' × ' + f, 'class="ld-main"') +
          btn('call', 'Liar!') +
          '</div>'
        const disable = (id, test) => {
          panel.querySelector('[data-do="' + id + '"]').disabled = test
        }
        disable('minus', n <= 1 || !legal(n - 1, f, last))
        disable('plus', n >= 10)
        disable('call', !last)
        for (let j = 1; j <= 6; j++) disable('f' + j, !legal(10, j, last))
      }
    }
    if (focus)
      (
        panel.querySelector('[data-do="' + focus + '"]:not(:disabled)') ||
        panel.querySelector('button:not(:disabled)')
      )?.focus({ preventScroll: true })
  }
  function reveal() {
    actual = count(cup, last.f) + count(bot, last.f)
    won = actual >= last.n === last.mine
    final = ++score[won ? 0 : 1] === 2
    mode = 'reveal'
    fx(won ? 'win' : 'roll')
    show(true, 'again')
  }
  function think() {
    mode = 'thinking'
    show(!last)
    timer = setTimeout(() => {
      if (!container.contains(host)) return
      const bid = bartender(bot, last, prev)
      if (!bid) {
        reveal()
        return
      }
      prev = last?.f
      last = { ...bid, mine: false }
      mode = 'play'
      selectBid()
      fx('click')
      show(false, 'bid')
    }, 710)
  }
  function start() {
    if (final) score = [0, 0]
    final = false
    cup = deal()
    bot = deal()
    last = null
    prev = null
    fx('roll')
    if (score[0] + score[1] === 1) think()
    else {
      mode = 'play'
      selectBid()
      show(true)
    }
  }
  host.addEventListener('click', (e) => {
    const button = e.target.closest('button[data-do]')
    if (!button || button.disabled) return
    const action = button.dataset.do
    if (mode === 'reveal' && action === 'again') {
      start()
      return
    }
    if (mode !== 'play') return
    if (action === 'call' && last) {
      reveal()
      return
    }
    fx('click')
    if (action === 'bid') {
      last = { n, f, mine: true }
      think()
      return
    }
    if (action === 'plus') n++
    if (action === 'minus') n--
    if (action.startsWith('f')) {
      f = Number(action[1])
      if (!legal(n, f, last)) n++
    }
    show(false, action)
  })
  start()
  return () => clearTimeout(timer)
}
