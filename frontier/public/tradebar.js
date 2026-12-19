// Persistent controls keep pointer targets and focus intact through price updates.
const make = (tag, text = '', cls = '') => {
  const n = document.createElement(tag)
  n.className = cls
  n.textContent = text
  return n
}
const set = (n, value) => {
  if (n.textContent !== value) n.textContent = value
}
const signed = (n) => (n > 0 ? '+' : '') + n.toFixed(2) + '%'
const position = (v) => (v.side === 1 ? 'Long' : v.side === -1 ? 'Short' : 'Flat')
const usd = (n) =>
  Number.isFinite(n) ? n.toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : '—'
const price = (n) =>
  Number.isFinite(n) && n > 0 ? n.toLocaleString('en-US', { maximumSignificantDigits: 7 }) : '—'
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const ticker = (q) => q.coin || 'PDX'
const local = (q) => ticker(q) === 'PDX'
const equity = (q, v) => v.equity ?? Math.max(0, (q.startBalance || 1000) * (1 + v.pnl / 100))
const team = (n) => (n ? 'B' : 'A')

export function tradeBar({ trade, send, invite, center, inspect, exits }) {
  let snapshot,
    viewer,
    opened = '',
    previous = ''
  const root = make('section')
  root.id = 'tradeHud'
  root.hidden = true
  document.getElementById('hud').append(root)
  const nav = make('nav', '', 'broker-nav')
  const dock = make('div', '', 'broker-dock')
  const summary = make('div', '', 'broker-line')
  const drawer = make('div', '', 'broker-sheet')
  const title = make('strong')
  const detail = make('span')
  const timer = make('b')
  const actions = make('div', '', 'broker-keys')
  const trades = make('div', '', 'broker-keys')
  trades.classList.add('liveKeys')
  const roster = make('div')
  const rules = make('div')
  const confirm = make('div')
  const button = (target, txt, fn, id) => {
    const b = make('button', txt)
    if (id) b.id = id
    b.type = 'button'
    b.onclick = fn
    target.append(b)
    return b
  }
  let tape = []
  const rail = make('div', '', 'broker-market')
  const market = button(rail, '', () => toggle('market'), 'tradeMarket')
  const risk = button(rail, '', () => toggle('risk'), 'tradeLeverage')
  const balance = make('span', '', 'paper-balance')
  const stream = make('small')
  const funds = make('strong')
  balance.append(stream, funds)
  rail.append(balance)
  root.append(rail)
  const picker = make('div')
  const pickerTop = make('div', '', 'quote-heading')
  pickerTop.append(make('h3', 'Perpetuals'))
  const closeMarket = button(pickerTop, '×', () => open(''))
  closeMarket.setAttribute('aria-label', 'Close markets')
  const hint = make('p')
  const search = make('input')
  search.placeholder = 'Search by symbol'
  search.setAttribute('aria-label', 'Search by symbol')
  search.autocomplete = 'off'
  search.type = 'search'
  search.oninput = () => quotes()
  const quoteLabels = make('div', '', 'quote-head')
  for (const t of ['Asset', 'Price', '24h', 'Volume']) quoteLabels.append(make('span', t))
  const quoteBody = make('div')
  const empty = make('p')
  const practice = button(picker, 'PDX   /   Local practice', () => choose('PDX'), 'practiceMarket')
  practice.dataset.coin = 'PDX'
  picker.append(pickerTop, hint, search, quoteLabels, quoteBody, empty, practice)
  const choices = new Map()
  const locked = () => !['waiting', 'result'].includes(snapshot.phase)
  const isHost = () => snapshot.seats[0]?.id === viewer
  function choose(coin) {
    if (locked() || !isHost()) return
    if (coin !== ticker(snapshot)) send('market', { coin })
    open('')
  }
  function quotes() {
    const canPick = isHost() && !locked()
    const query = search.value.trim().toUpperCase()
    set(
      hint,
      locked()
        ? 'Market locked until the round ends.'
        : isHost()
          ? 'Choose one market for the entire table. Paper fills only.'
          : snapshot.seats[0].name + ' chooses the table market.',
    )
    const seen = new Set()
    let count = 0,
      live = 0
    for (const m of tape) {
      if (!m.coin || m.coin === 'PDX') continue
      seen.add(m.coin)
      let row = choices.get(m.coin)
      if (!row) {
        row = button(quoteBody, '', () => choose(m.coin))
        row.dataset.coin = m.coin
        for (let i = 0; i < 4; i++) row.append(make(i === 0 ? 'strong' : 'span'))
        choices.set(m.coin, row)
      }
      const fresh = m.price > 0 && Number.isFinite(m.price) && m.fresh === true
      if (fresh) live++
      const cells = row.children
      set(cells[0], m.coin)
      set(cells[1], fresh ? price(m.price) : 'Offline')
      row.dataset.move = fresh && Number.isFinite(m.change) ? Math.sign(m.change) : 0
      set(cells[2], fresh && Number.isFinite(m.change) ? signed(m.change) : '—')
      set(cells[3], fresh && Number.isFinite(m.volume) ? '$' + compact.format(m.volume) : '—')
      row.setAttribute('aria-pressed', String(ticker(snapshot) === m.coin))
      row.disabled = !canPick || !fresh
      row.hidden = !m.coin.includes(query)
      if (!row.hidden) count++
    }
    for (const [symbol, row] of choices) if (!seen.has(symbol)) row.hidden = true
    practice.disabled = !canPick
    practice.setAttribute('aria-pressed', String(local(snapshot)))
    empty.hidden = live > 0 && count > 0
    set(empty, !live ? 'Waiting for Hyperliquid quotes. PDX uses simulated prices.' : 'No matching symbols.')
  }
  const sizing = make('div')
  const riskTop = make('div', '', 'quote-heading')
  riskTop.append(make('h3', 'Your leverage'))
  button(riskTop, '×', () => open('')).setAttribute('aria-label', 'Close leverage')
  const sizingHint = make('p'),
    steps = make('div', '', 'sizing-steps')
  const riskStats = make('div', '', 'sizing-stats')
  const riskText = make('p')
  sizing.append(riskTop, sizingHint, steps, riskStats, riskText)
  const levels = [1, 2, 3, 5, 10, 15, 20].map((leverage) => {
    const b = button(steps, leverage + '×', () => {
      if (snapshot.phase === 'live') return
      send('leverage', { leverage })
    })
    b.dataset.leverage = leverage
    return b
  })
  function sizingInfo() {
    const q = snapshot,
      v = q.seats.find((a) => a.id === viewer)
    if (!v) return
    const lev = v.leverage || 1,
      cap = q.maxLeverage || 20
    for (const b of levels) {
      b.disabled = q.phase === 'live' || +b.dataset.leverage > cap
      b.setAttribute('aria-pressed', String(+b.dataset.leverage === lev))
    }
    set(
      sizingHint,
      ticker(q) +
        '  •  ' +
        cap +
        '× max  •  ' +
        (q.phase === 'live' ? 'Locked for this round' : 'Personal setting'),
    )
    const stake = q.startBalance || 1000
    const rows = [
      ['Paper equity', usd(equity(q, v))],
      ['Starting notional', usd(stake * lev)],
      ['Opening fee', usd(stake * lev * 0.0003)],
      ['1% move on entry', '±' + usd(stake * lev * 0.01)],
    ]
    if (v.side && Number.isFinite(v.entry)) rows.push(['Entry', price(v.entry)])
    if (v.side && v.size > 0) rows.push(['Position', price(v.size) + ' ' + ticker(q)])
    if (Number.isFinite(v.fees)) rows.push(['Fees paid', usd(v.fees)])
    if (v.side && v.take) rows.push(['Take profit', price(v.take)])
    if (v.side && v.stop) rows.push(['Stop loss', price(v.stop)])
    if (v.side && v.liqPrice > 0) rows.push(['Liquidation', price(v.liqPrice)])
    riskStats.replaceChildren(
      ...rows.map(([a, b]) => {
        const r = make('div')
        r.append(make('span', a), make('b', b))
        return r
      }),
    )
    set(
      riskText,
      'Leverage increases gains, losses and fees. Liquidation ends your trading for the round. All amounts are simulated.',
    )
  }
  drawer.append(picker, sizing)
  function markets(list) {
    tape = Array.isArray(list) ? list : []
    if (opened === 'market') quotes()
  }
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && opened) {
      e.stopPropagation()
      open('')
    }
  })
  const chart = button(
    nav,
    'Chart view',
    () => {
      open('')
      inspect?.()
    },
    'tradeChart',
  )
  chart.title = 'Toggle overhead view (Q)'
  chart.append(make('kbd', 'Q'))
  button(
    nav,
    'Center',
    () => {
      open('')
      center()
    },
    'tradeCenter',
  ).title = 'Reset first-person view'
  const exitBtn = button(
    nav,
    'Exits',
    () => {
      open('')
      exits?.()
    },
    'tradeExits',
  )
  const scores = button(nav, 'Scores', () => toggle('scores'), 'tradeScores')
  const help = button(nav, 'Rules', () => toggle('rules'), 'tradeRules')
  button(nav, 'Leave', () => (snapshot.phase === 'live' ? toggle('leave') : send('leave')), 'tradeLeave')
  confirm.append(make('p', 'Leave this round and give up your score?'))
  button(confirm, 'Stay', () => open(''))
  button(confirm, 'Leave round', () => send('leave'))
  drawer.append(roster, rules, confirm)
  const inviteBtn = button(
    actions,
    'Invite',
    () => {
      open('')
      invite()
    },
    'tradeInvite',
  )
  const ready = button(
    actions,
    'Ready',
    () => {
      open('')
      send('ready')
    },
    'tradeReady',
  )
  const keys = [1, 0, -1].map((side, i) => {
    const b = button(trades, ['▲ Long', 'Flat', '▼ Short'][i], () => trade(side))
    b.dataset.trade = String(side)
    b.append(make('kbd', String(i + 1)))
    return b
  })
  timer.setAttribute('role', 'timer')
  summary.append(title, detail, timer)
  dock.append(summary, actions, trades)
  root.append(nav, drawer, dock)
  function toggle(name) {
    open(opened === name ? '' : name)
  }
  function open(name) {
    if (name === 'market' && opened !== name) search.value = ''
    opened = name
    picker.hidden = name !== 'market'
    sizing.hidden = name !== 'risk'
    drawer.classList.toggle('market-sheet', !picker.hidden || !sizing.hidden)
    market.setAttribute('aria-expanded', String(!picker.hidden))
    risk.setAttribute('aria-expanded', String(!sizing.hidden))
    if (!picker.hidden) quotes()
    if (!sizing.hidden) sizingInfo()
    drawer.hidden = !name
    scores.setAttribute('aria-expanded', String(name === 'scores'))
    help.setAttribute('aria-expanded', String(name === 'rules'))
    roster.hidden = name !== 'scores'
    rules.hidden = name !== 'rules'
    confirm.hidden = name !== 'leave'
    drawer.scrollTop = 0
    if (name === 'scores') renderScores()
    if (name === 'rules')
      rules.replaceChildren(
        make('h3', snapshot.name + '  /  ' + snapshot.duration + 's'),
        make(
          'p',
          'Everyone readies up to start. Invite friends before you ready up alone or you’ll face the house.',
        ),
        make(
          'p',
          'Paper trading only. PDX uses simulated prices. Other symbols use Hyperliquid data. Long gains when it rises. Short gains when it falls. Flat closes your position.',
        ),
        make(
          'p',
          'A stale feed pauses trading after 8 seconds. If prices do not recover in 20 seconds, the round is void.',
        ),
        make(
          'p',
          'Each leg costs 0.03% of notional. Reversing costs two legs. Maintenance margin is 0.5% of notional. Any open position closes at the bell.',
        ),
        make(
          'p',
          snapshot.id === 2
            ? 'Best team average wins. Every seat counts toward the average. Only active traders qualify.'
            : 'Highest net return wins. Open a position to qualify.',
        ),
        make(
          'p',
          'Click a key on the table or press 1, 2 or 3 to go Long, Flat or Short. Drag to look around. Press Q for a closer view.',
        ),
        make(
          'p',
          'Solid candles closed higher or unchanged. Hollow candles closed lower. The dashed lines show entries. Your fills appear below the candles.',
        ),
      )
  }
  function renderScores() {
    const q = snapshot
    const rows = [make('h3', q.name + '  /  ' + q.seats.length + ' of ' + q.cap)]
    for (const n of q.id === 2 ? [0, 1] : [null]) {
      const list = q.seats.filter((v) => n === null || v.team === n).sort((a, b) => b.pnl - a.pnl)
      if (n !== null)
        rows.push(
          make(
            'b',
            'Team ' +
              team(n) +
              '  /  ' +
              (list.length ? signed(list.reduce((s, v) => s + v.pnl, 0) / list.length) : '—'),
          ),
        )
      for (const v of list) {
        const row = make('div', '', 'broker-row')
        const name = make('span', (q.winners.includes(v.id) ? '★ ' : '') + (v.id === viewer ? 'You' : v.name))
        const entry = Number.isFinite(v.entry) && v.side ? ' @ ' + price(v.entry) : ''
        name.append(
          make(
            'small',
            (v.leverage || 1) +
              '×  ' +
              (v.liquidated
                ? 'Liquidated'
                : q.phase === 'live'
                  ? position(v) + entry
                  : q.phase === 'result'
                    ? v.traded
                      ? 'Closed'
                      : 'No trades'
                    : v.ready
                      ? 'Ready'
                      : 'Waiting'),
          ),
        )
        row.append(name, make('b', signed(v.pnl)))
        rows.push(row)
      }
    }
    roster.replaceChildren(...rows)
  }
  function hide() {
    root.hidden = true
    previous = ''
    open('')
  }
  function update(q, me) {
    const v = q?.seats.find((p) => p.id === me)
    if (!v) return hide()
    snapshot = q
    viewer = me
    root.hidden = false
    const waiting = q.phase === 'waiting',
      done = q.phase === 'result',
      live = q.phase === 'live'
    if (previous !== q.phase) open('')
    previous = q.phase
    if (opened === 'scores') renderScores()
    if (opened === 'market') quotes()
    if (opened === 'risk') sizingInfo()
    const status = q.feedStatus || (local(q) ? 'practice' : 'stale')
    const stop = ['stale', 'paused', 'void'].includes(status)
    exitBtn.hidden = !live || !v.side || !!v.liquidated
    exitBtn.disabled = stop
    set(exitBtn, v.take || v.stop ? 'Exits •' : 'Exits')
    const label =
      status === 'void'
        ? 'Void'
        : status === 'paused'
          ? 'Paused'
          : status === 'stale'
            ? 'Stale'
            : local(q)
              ? 'Practice'
              : 'Live'
    root.dataset.direction = live ? v.side : 0
    root.dataset.stream = status
    set(market, ticker(q) + ' ▾')
    set(risk, (v.leverage || 1) + '× ▾')
    market.setAttribute('aria-label', 'Market ' + ticker(q))
    risk.setAttribute('aria-label', 'Leverage ' + (v.leverage || 1) + '×')
    set(stream, 'PAPER  /  ' + label.toUpperCase())
    set(funds, usd(equity(q, v)))
    market.title = 'Select market'
    risk.title = 'Personal leverage and account'
    balance.classList.toggle('frozen', stop)
    const flag = q.id === 2 ? 'Team ' + team(v.team) + '  ·  ' : ''
    set(title, q.name)
    set(timer, waiting ? q.duration + 's' : done ? signed(v.pnl) : q.left + 's')
    trades.hidden = !live
    actions.hidden = !(waiting || done)
    inviteBtn.hidden = !waiting || q.seats.length >= q.cap
    ready.disabled = (waiting && v.ready) || (!done && stop)
    set(ready, done ? 'Rematch' : v.ready ? 'Ready ✓' : q.seats.length === 1 ? 'Ready vs house' : 'Ready up')
    if (live) {
      set(title, stop ? label : ticker(q) + ' ' + price(q.price))
      set(
        detail,
        v.liquidated ? 'Liquidated' : stop ? 'Orders frozen' : flag + position(v) + '  ' + signed(v.pnl),
      )
      for (const b of keys) b.disabled = !!v.liquidated || stop
      keys.forEach((b, i) => b.setAttribute('aria-pressed', String(v.side === 1 - i)))
    } else if (done) {
      const winners = q.seats.filter((p) => q.winners.includes(p.id))
      const draw = q.id === 2 ? new Set(winners.map((p) => p.team)).size > 1 : winners.length > 1
      const result = !winners.length
        ? 'No winner'
        : draw
          ? 'Draw'
          : q.id === 2
            ? 'Team ' + team(winners[0].team) + ' won'
            : q.winners.includes(me)
              ? 'You won'
              : winners[0].name + ' won'
      set(detail, status === 'void' ? 'Round void' : v.liquidated ? 'Liquidated' : result)
    } else
      set(
        detail,
        stop
          ? 'Feed unavailable'
          : flag + (waiting ? q.seats.length + ' / ' + q.cap + ' seated' : 'Trading starts in'),
      )
  }
  return { update, hide, markets }
}
