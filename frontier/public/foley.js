// Original object and room sounds. Synthesize at the device sample rate once,
// then play from a pool of independent strikes with tiny speed variations.
export function foley(ctx) {
  const rate = ctx.sampleRate,
    bank = new Map(),
    last = new Map()
  const rand = (a, b) => a + Math.random() * (b - a)
  const room = ctx.createConvolver(),
    tail = ctx.createBuffer(2, Math.ceil(rate * 0.57), rate)
  for (let c = 0; c < 2; c++) {
    const a = tail.getChannelData(c)
    for (let i = 0; i < a.length; i++) {
      const t = i / rate
      if (t > 0.014) a[i] = rand(-1, 1) * Math.exp(-11 * t) * 0.066
    }
    for (let delay of [0.009, 0.023, 0.041, 0.063, 0.087])
      a[Math.floor(rate * (delay + rand(0, 0.004)))] += rand(0.25, 0.44) * Math.exp(-14 * delay)
  }
  room.buffer = tail
  const wet = ctx.createGain(),
    bus = ctx.createGain()
  wet.gain.value = 0.12
  bus.gain.value = 0.74
  bus.connect(ctx.destination)
  bus.connect(room)
  room.connect(wet).connect(ctx.destination)
  const level = {
    click: 0.135,
    step: 0.32,
    wood: 0.3,
    hoof: 0.49,
    door: 0.53,
    shot: 0.96,
    whistle: 0.38,
    win: 0.45,
    bell: 0.42,
    card: 0.21,
    chips: 0.26,
    chat: 0.18,
    liquidated: 0.58,
  }
  function render(key) {
    const duration =
      {
        shot: 1.45,
        bell: 1.55,
        win: 1.02,
        door: 0.93,
        roll: 0.78,
        drawer: 0.68,
        whistle: 0.54,
        liquidated: 0.81,
        invite: 0.52,
        mug: 0.5,
      }[key] ?? 0.38
    const buf = ctx.createBuffer(1, Math.ceil(duration * rate), rate),
      y = buf.getChannelData(0)
    // White noise passed through a moving resonant band. The transient
    // length is kept independent of the resonant body's ring time.
    function rub(at, len, amp, from, to = from, q = 0.7, attack = 0.001, decay = 5) {
      let z = 0,
        previous = 0
      for (let i = 0, j = Math.round(at * rate); i < len * rate && j < y.length; i++, j++) {
        const u = i / (len * rate),
          f = from * Math.pow(to / from, u),
          w = Math.min(2.9, (6.283185 * f) / rate)
        const a = Math.sin(w) / (2 * q),
          v = (rand(-1, 1) + 2 * Math.cos(w) * z - (1 - a) * previous) / (1 + a)
        const sample = (v - previous) * a
        previous = z
        z = v
        y[j] += amp * sample * Math.min(1, i / (attack * rate)) * Math.exp(-u * decay)
      }
    }
    function ring(at, len, amp, f, drop = 1) {
      let phase = 0
      for (let i = 0, j = Math.round(at * rate); i < len * rate && j < y.length; i++, j++) {
        const u = i / (len * rate)
        phase += (6.283185 * f * (drop + (1 - drop) * Math.exp(-8 * u))) / rate
        y[j] += amp * Math.sin(phase) * Math.exp(-6 * u) * Math.min(1, i / (rate * 0.0008))
      }
    }
    function knock(at, a, f) {
      rub(at, 0.04, a, 2200, 460)
      ring(at, 0.088, a * 0.23, f, 0.82)
      ring(at, 0.054, a * 0.1, f * 2.46, 0.89)
    }
    function brass(t, a, f, d = 0.16) {
      rub(t, 0.013, 0.8 * a, 5600)
      for (const [r, g, s] of [
        [1, 0.23, 1],
        [1.493, 0.12, 0.76],
        [2.13, 0.092, 0.55],
        [3.49, 0.048, 0.19],
        [4.314, 0.022, 0.08],
      ])
        ring(t, d * s, g * a, f * r * rand(0.994, 1.006))
    }
    switch (key) {
      case 'step':
      case 'wood': {
        const dirt = key === 'step'
        const f = rand(115, 157)
        knock(0, 0.73, f)
        ring(0.01, 0.22, 0.25, 89, 0.55)
        knock(rand(0.046, 0.079), 0.44, f * 1.1)
        rub(0.014, 0.21, 0.84, dirt ? 520 : 290, 120, 0.79, 0.015)
        if (dirt) {
          rub(0.019, 0.25, 0.32, 4900, 1750, 0.57, 0.048)
          for (let i = 0; i < 24; i++)
            rub(rand(0.008, 0.149), rand(0.01, 0.04), rand(0.02, 0.13), rand(2200, 7600))
        } else {
          ring(0.016, 0.21, 0.14, f * 2.65)
          rub(0.064, 0.22, 0.11, 950, 1370, 7, 0.022)
        }
        break
      }
      case 'hoof':
        knock(0, 1, rand(280, 340))
        knock(rand(0.044, 0.082), 0.75, 235)
        ring(0.014, 0.22, 0.22, 139, 0.69)
        rub(0.042, 0.21, 0.5, 800, 145)
        brass(0.069, 0.18, 1640, 0.12)
        break
      case 'door':
      case 'drawer': {
        const door = key === 'door',
          close = door ? 0.53 : 0.32
        brass(0, 0.45, 1320)
        knock(0.022, 0.55, 301)
        rub(0.035, close, 0.74, 310, 112, 1, 0.075, 1.6)
        rub(0.079, close * 0.87, 0.4, door ? 775 : 400, door ? 481 : 260, 14, 0.063, 1.9)
        for (let i = 0; i < 9; i++) knock(0.06 + (i * 0.73 * close) / 9, rand(0.03, 0.12), rand(304, 512))
        knock(close, 1.45, 156)
        ring(close, 0.29, 0.42, 91, 0.77)
        brass(close + 0.03, 0.26, 1570)
        break
      }
      case 'shot':
        rub(0, 0.096, 3, 6300, 1000)
        rub(0.005, 0.31, 3.6, 530, 125)
        ring(0.002, 0.18, 0.82, 163, 0.39)
        rub(0.018, 0.49, 2.25, 228, 79, 0.52, 0.012)
        for (let at of [0.109, 0.201, 0.336, 0.541])
          rub(at, 0.89, 0.84 * Math.exp(-2 * at), 1340, 190, 0.64, 0.009)
        break
      case 'whistle':
        rub(0, 0.52, 0.83, 4050, 431, 18, 0.14, 2)
        rub(0.032, 0.44, 0.34, 1720, 210, 0.88, 0.147, 3)
        break
      case 'cock':
      case 'ready':
      case 'long':
      case 'short':
      case 'flat': {
        const pitch = key === 'short' ? 313 : key === 'long' ? 477 : 362
        const gap = key === 'cock' ? 0.132 : 0.052
        knock(0, 0.56, pitch)
        rub(0.015, gap, 0.38, 4500, 950, 0.83, 0.018)
        knock(gap, 0.92, pitch * 0.66)
        brass(gap + 0.004, 0.41, 1940, 0.095)
        break
      }
      case 'bell':
        brass(0.001, 1.1, 786, 1.5)
        ring(0.003, 1.2, 0.095, 791)
        break
      case 'mug':
        knock(0, 0.6, 171)
        brass(0.011, 0.94, 1197, 0.465)
        break
      case 'card':
        rub(0, 0.162, 0.41, 1400, 4500, 0.5, 0.063, 2.3)
        rub(0.136, 0.041, 0.48, 5000, 810)
        knock(0.145, 0.29, 660)
        break
      case 'roll':
      case 'chips':
      case 'win': {
        const len = key === 'chips' ? 0.14 : key === 'win' ? 0.57 : 0.48
        for (let i = 0; i < 20; i++) {
          const u = i / 20,
            at = len * u * u,
            a = rand(0.31, 0.88) * (1 - 0.74 * u)
          if (key === 'roll') knock(at, a, rand(330, 790))
          else brass(at, a, rand(1360, 2880), rand(0.043, 0.158))
        }
        if (key === 'win') brass(0.007, 0.87, 1010, 0.99)
        break
      }
      case 'liquidated':
        rub(0, 0.72, 1.65, 1570, 110, 1.6, 0.02)
        ring(0, 0.65, 0.43, 189, 0.24)
        knock(0.19, 0.9, 103)
        break
      case 'join':
      case 'invite':
      case 'chat':
      case 'alert':
        knock(0, 0.43, 490)
        brass(0.003, 0.72, key === 'alert' ? 1610 : 1090, key === 'chat' ? 0.098 : 0.37)
        break
      default:
        knock(0, 0.67, 426)
        rub(0.022, 0.024, 0.29, 5100)
    }
    let peak = 0.01
    for (const v of y) peak = Math.max(peak, Math.abs(v))
    for (let i = 0; i < y.length; i++)
      y[i] = Math.tanh((y[i] * 1.54) / peak) * Math.min(1, (y.length - i) / (0.018 * rate))
    return buf
  }
  const known = new Set(
    'click step wood hoof door roll card chips win long short flat liquidated join invite ready alert chat mug shot cock whistle bell drawer'.split(
      ' ',
    ),
  )
  return function play(key = 'click', volume = 1) {
    if (!known.has(key)) key = 'click'
    if (!Number.isFinite(volume) || volume <= 0 || ctx.state === 'closed') return
    if (!bank.has(key)) bank.set(key, [])
    const variants = bank.get(key)
    const count = ['step', 'wood', 'hoof'].includes(key) ? 6 : ['chips', 'card'].includes(key) ? 3 : 1
    let i = variants.length
    if (i >= count)
      i = count === 1 ? 0 : (last.get(key) + 1 + Math.floor(Math.random() * (count - 1))) % count
    else variants.push(render(key))
    last.set(key, i)
    const node = ctx.createBufferSource(),
      gain = ctx.createGain()
    node.buffer = variants[i]
    node.playbackRate.value = rand(0.954, 1.042)
    gain.gain.value = (level[key] ?? 0.31) * Math.min(volume, 1)
    node.connect(gain).connect(bus)
    node.start()
  }
}
