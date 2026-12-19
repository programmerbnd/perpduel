// All quantities are virtual. Fixed base units until the position is closed.
export const START = 1000
export const LEVERS = [1, 2, 3, 5, 10, 15, 20]
const fee = 0.0003,
  maintenance = 0.005
export const initial = () => ({
  leverage: 1,
  equity: START,
  cash: START,
  fees: 0,
  liquidated: false,
  liqPrice: null,
  size: 0,
  stop: null,
  take: null,
  exitReason: null,
})
function update(v, price) {
  v.equity = Math.max(0, v.cash + (v.side ? (price - v.entry) * v.size * v.side : 0))
  v.pnl = (v.equity / START - 1) * 100
  v.liqPrice = v.side ? Math.max(0, (v.entry * v.side - v.cash / v.size) / (v.side - maintenance)) : null
}
export function fill(g, v, side, reason = 'manual') {
  if (v.liquidated || side === v.side) return false
  const price = g.price
  if (v.side) {
    const cost = fee * price * v.size
    v.cash = Math.max(0, v.cash + (price - v.entry) * v.side * v.size - cost)
    v.fees += cost
  }
  v.take = v.stop = null
  v.entry = null
  v.side = 0
  v.size = 0
  if (side && v.cash > 0) {
    v.side = side
    v.entry = price
    v.size = (v.cash * v.leverage) / price
    const cost = fee * v.size * price
    v.cash -= cost
    v.fees += cost
  }
  v.liquidated = reason === 'liquidation' || v.cash <= 0
  v.exitReason = v.liquidated ? 'liquidation' : v.side ? null : reason
  v.traded = true
  v.last = g.history.length
  update(v, price)
  g.trades.push({ id: v.id, side: v.side, price, tick: v.last - 1 })
  if (g.trades.length > 48) g.trades.shift()
  return true
}
export function mark(g, v) {
  if (!v.side) return
  const p = g.price
  update(v, p)
  if (v.equity <= v.size * p * maintenance) return fill(g, v, 0, 'liquidation')
  if (v.stop !== null && (p - v.stop) * v.side <= 0) return fill(g, v, 0, 'stop')
  if (v.take !== null && (p - v.take) * v.side >= 0) return fill(g, v, 0, 'target')
}
export function bracket(g, v, m) {
  if (!v.side || v.liquidated) return 'Open a position first.'
  const { stop, take } = m
  for (const n of [stop, take])
    if (n !== null && (!Number.isFinite(n) || n <= 0)) return 'Enter positive trigger prices.'
  if (stop !== null && ((stop - g.price) * v.side >= 0 || (stop - v.liqPrice) * v.side <= 0))
    return 'Set the stop between the current and liquidation prices.'
  if (take !== null && (take - g.price) * v.side <= 0)
    return 'The target must be on the profitable side of the current price.'
  v.stop = stop
  v.take = take
}
