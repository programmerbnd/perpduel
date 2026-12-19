import assert from 'node:assert/strict'
import { initial, fill, mark, bracket } from './paper.mjs'
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
const make = (leverage) => ({ ...initial(), id: 'ace', side: 0, entry: null, pnl: 0, leverage })
const table = () => ({ price: 100, history: [100], trades: [] })
function tick(g, v, p) {
  g.price = p
  g.history.push(p)
  mark(g, v)
}
{
  const g = table(),
    v = make(5)
  fill(g, v, 1)
  near(v.equity, 998.5)
  near(v.size, 50)
  tick(g, v, 101)
  near(v.equity, 1048.5)
  near(v.pnl, 4.85)
  tick(g, v, 100)
  near(v.equity, 998.5)
  fill(g, v, -1)
  near(v.fees, 1.5 + 1.5 + 997 * 5 * 0.0003)
  assert.equal(v.side, -1)
  near(v.size, 49.85)
  tick(g, v, 99)
  fill(g, v, 0)
  near(v.equity, 1000 - v.fees + 49.85)
  const frozen = v.equity
  tick(g, v, 115)
  near(v.equity, frozen)
}
for (const side of [1, -1]) {
  const v = make(20),
    g = table()
  fill(g, v, side)
  assert.ok(v.liqPrice > 0)
  tick(g, v, v.liqPrice - side * 0.0001)
  assert.ok(v.liquidated)
  assert.equal(v.side, 0)
  assert.equal(fill(g, v, side), false)
  const z = make(20)
  g.price = 100
  fill(g, z, side)
  tick(g, z, 100 - 10 * side)
  near(z.equity, 0)
  for (const direction of [1, -1]) {
    const t = make(10),
      m = table()
    fill(m, t, side)
    assert.ok(bracket(m, t, { stop: 100 + side, take: null }))
    assert.ok(bracket(m, t, { stop: 100 - 20 * side, take: null }))
    assert.ok(bracket(m, t, { stop: 'x', take: 102 }))
    assert.equal(bracket(m, t, { stop: 100 - side, take: 100 + side }), undefined)
    tick(m, t, 100 + direction * side * 1.5)
    assert.equal(t.side, 0)
    assert.equal(t.stop, null)
    assert.equal(t.take, null)
    assert.equal(t.exitReason, direction === 1 ? 'target' : 'stop')
    near(t.equity, 1000 + direction * 150 - t.fees)
  }
}
console.log('Paper positions, fees, reversal, margin and bracket triggers passed')
