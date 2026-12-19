// Original object and room sounds. Synthesize at the device sample rate once,
// then play from a pool of independent strikes with tiny speed variations.
function foley(ctx, output) {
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
  bus.connect(output)
  bus.connect(room)
  room.connect(wet).connect(output)
  const level = { chip: 0.31, bell: 0.42, tick: 0.12 }
  function render(key) {
    const duration = key === 'bell' ? 1.55 : 0.24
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
    if (key === 'bell') {
      brass(0.001, 1.1, 786, 1.5)
      ring(0.003, 1.2, 0.095, 791)
    } else if (key === 'tick') {
      knock(0, 0.64, 684)
      rub(0.002, 0.018, 0.22, 4700, 1100)
    } else {
      knock(0, 0.71, 417)
      for (const t of [0, 0.018, 0.047]) brass(t, 0.73 - t * 9, rand(1450,2590), 0.115)
    }
    let peak = 0.01
    for (const v of y) peak = Math.max(peak, Math.abs(v))
    for (let i = 0; i < y.length; i++)
      y[i] = Math.tanh((y[i] * 1.54) / peak) * Math.min(1, (y.length - i) / (0.018 * rate))
    return buf
  }
  return function play(key) {
    if (!Object.hasOwn(level, key) || ctx.state === 'closed') return
    const t = ctx.currentTime
    if (t - (last.get(key) ?? -1) < 0.055) return
    last.set(key, t)
    if (!bank.has(key)) bank.set(key, render(key))
    const node = ctx.createBufferSource()
    const gain = ctx.createGain()
    node.buffer = bank.get(key)
    node.playbackRate.value = key === 'chip' ? rand(0.91, 1.07) : 1
    gain.gain.value = level[key]
    node.connect(gain).connect(bus)
    node.start()
  }
}

// Low room murmur, timber creaks and a few dry fireplace pops. Offset loops
// with different lengths keep the two walls from sounding identical.
function saloon(ctx, output) {
  const rate = 16000
  for (let k = 0; k < 2; k++) {
    const space = ctx.createBuffer(1, rate * (11 + 6 * k), rate)
    const samples = space.getChannelData(0)
    let air = 0, wall = 0, pop = 0, wood = 0, creak = 0
    for (let i = 0; i < samples.length; i++) {
      const noise = Math.random() * 2 - 1
      air += 0.13 * (noise - air)
      wall += 0.036 * (air - wall)
      wood += 0.22 * (noise - wood)
      if (Math.random() < 0.00018) pop = Math.random() * 0.046
      if (Math.random() < 0.000025) creak = Math.random() * 0.104
      pop *= 0.988
      creak *= 0.9992
      const blend = Math.min(1, i / 1200, (samples.length - i) / 1200)
      samples[i] = blend * ((air - wall) * 0.036 + wall * 0.034 + pop * noise + wood * creak)
    }
    const node = ctx.createBufferSource()
    node.buffer = space
    node.loop = true
    const pan = ctx.createStereoPanner?.()
    if (pan) {
      pan.pan.value = k ? 0.67 : -0.67
      node.connect(pan).connect(output)
    } else node.connect(output)
    node.start()
  }
}

export function createSound() {
  let ctx, output, strike, muted = false
  function mute(value) {
    muted = Boolean(value)
    if (output) output.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.009)
  }
  // Called only in the initial user gesture or on an explicit sound toggle.
  async function unlock() {
    try {
      if (!ctx) {
        const Context = window.AudioContext || window.webkitAudioContext
        if (!Context) return false
        ctx = new Context()
        output = ctx.createGain()
        output.gain.value = 0
        output.connect(ctx.destination)
        strike = foley(ctx, output)
        saloon(ctx, output)
        mute(muted)
      }
      if (ctx.state !== 'running') await ctx.resume()
      return ctx.state === 'running'
    } catch {
      return false
    }
  }
  function play(key) {
    if (!muted && strike) strike(key)
  }
  return { unlock, mute, play }
}
