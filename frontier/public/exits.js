export function exitOrders(send, fx) {
  const dialog = document.createElement('dialog')
  dialog.id = 'paperExits'
  dialog.innerHTML = `<form>
 <header><h2>Exit orders</h2><button type="button" data-close aria-label="Close">×</button></header>
 <p data-mark></p>
 <label>Take profit<input type="number" min="0" step="any" inputmode="decimal" name="take" placeholder="Optional trigger price"></label>
 <label>Stop loss<input type="number" min="0" step="any" inputmode="decimal" name="stop" placeholder="Optional trigger price"></label>
 <div data-options></div>
 <p>When a trigger is reached, your entire position closes at the next sampled price and the other order is canceled. Fills can differ from the trigger.</p>
 <small role="alert"></small>
 <footer><button type="button" data-clear>Clear both</button><button type="submit">Set exits</button></footer></form>`
  document.body.append(dialog)
  const form = dialog.querySelector('form'),
    mark = dialog.querySelector('[data-mark]'),
    alert = dialog.querySelector('small')
  let q, v
  const fmt = (n) => Number(n.toPrecision(9))
  for (const n of [0.1, 0.5, 1, 2]) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = '± ' + n + '%'
    button.onclick = () => {
      form.take.value = fmt(q.price * (1 + n * 0.01 * v.side))
      form.stop.value = fmt(q.price * (1 - n * 0.01 * v.side))
    }
    dialog.querySelector('[data-options]').append(button)
  }
  dialog.querySelector('[data-close]').onclick = () => dialog.close()
  dialog.querySelector('[data-clear]').onclick = () => {
    send('bracket', { take: null, stop: null })
    dialog.close()
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    const stop = form.stop.value ? Number(form.stop.value) : null,
      take = form.take.value ? Number(form.take.value) : null
    if (!stop && !take) return (alert.textContent = 'Enter a trigger price or clear both exits.')
    if (stop !== null && ((stop - q.price) * v.side >= 0 || (stop - v.liqPrice) * v.side <= 0))
      return (alert.textContent = 'Place your stop between the current and liquidation prices.')
    if (take !== null && ((take - q.price) * v.side <= 0 || take <= 0))
      return (alert.textContent = 'Place your target above market for a long or below for a short.')
    send('bracket', { stop, take })
    dialog.close()
    fx('ready')
  }
  return {
    open() {
      if (!v?.side) return
      form.take.value = v.take ?? ''
      form.stop.value = v.stop ?? ''
      alert.textContent = ''
      dialog.showModal()
    },
    close() {
      dialog.close()
    },
    update(table, mine) {
      q = table
      v = mine
      if (!v?.side || q.feedStatus === 'paused' || q.phase !== 'live') {
        if (dialog.open) dialog.close()
        return
      }
      mark.textContent =
        q.coin +
        '  /  ' +
        v.leverage +
        '× ' +
        (v.side > 0 ? 'LONG' : 'SHORT') +
        '  •  ' +
        fmt(q.price) +
        '   /   Liq. ' +
        fmt(v.liqPrice)
    },
  }
}
