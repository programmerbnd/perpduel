// Peers are paired by ID. Both have to opt in. No microphone capture on load.
export function talk(send, notify) {
  const peers = new Map(),
    muted = new Set()
  let statTime = 0,
    stream = null,
    iceServers = [],
    who = '',
    allowed = new Set(),
    pending = false,
    generation = 0
  const cfg = fetch('/ice.json')
    .then((r) => r.json())
    .then((v) => {
      if (Array.isArray(v)) iceServers = v
    })
    .catch(() => {})
  function drop(id) {
    const e = peers.get(id)
    if (!e) return
    e.pc.close()
    e.audio.srcObject = null
    e.audio.remove()
    peers.delete(id)
  }
  function stop() {
    generation++
    stream?.getTracks().forEach((t) => t.stop())
    stream = null
    for (const id of peers.keys()) drop(id)
  }
  function make(id) {
    if (peers.has(id)) return peers.get(id)
    let pc = new RTCPeerConnection({ iceServers }),
      audio = new Audio()
    audio.autoplay = true
    audio.volume = 0
    audio.setAttribute('playsinline', '')
    document.body.append(audio)
    const e = { pc, audio, queue: [] }
    peers.set(id, e)
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) send('rtc', { to: id, data: { candidate } })
    }
    pc.ontrack = (ev) => {
      audio.srcObject = ev.streams[0]
      audio.play().catch(() => notify('Click to hear voice chat'))
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') notify('Voice link failed. Check TURN or rejoin voice.')
    }
    for (const track of stream.getAudioTracks()) pc.addTrack(track, stream)
    return e
  }
  document.addEventListener('click', () => {
    for (const { audio } of peers.values()) if (audio.paused && audio.srcObject) audio.play().catch(() => {})
  })
  async function signal(from, data) {
    if (!stream || !allowed.has(from) || from === who || !data) return
    const e = make(from),
      pc = e.pc
    try {
      if (data.sdp) {
        if (!['offer', 'answer'].includes(data.sdp.type)) return
        await pc.setRemoteDescription(data.sdp)
        for (const c of e.queue.splice(0)) await pc.addIceCandidate(c)
        if (data.sdp.type === 'offer') {
          await pc.setLocalDescription(await pc.createAnswer())
          send('rtc', { to: from, data: { sdp: pc.localDescription } })
        }
      } else if (data.candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(data.candidate)
        else if (e.queue.length < 48) e.queue.push(data.candidate)
      }
    } catch {
      if (pc.signalingState !== 'closed') notify('Voice negotiation failed. Toggle mic to retry.')
    }
  }
  async function sync(me, players) {
    who = me
    allowed = new Set([...players.values()].filter((v) => v.id !== me && v.voice).map((v) => v.id))
    for (const id of peers.keys()) if (!allowed.has(id)) drop(id)
    if (!stream) return
    for (const id of allowed)
      if (me < id && !peers.has(id)) {
        // The mic can be switched off while an earlier offer is being created.
        if (!stream) return
        const { pc } = make(id)
        try {
          await pc.setLocalDescription(await pc.createOffer())
          send('rtc', { to: id, data: { sdp: pc.localDescription } })
        } catch {
          drop(id)
        }
      }
  }
  async function toggle() {
    if (stream) {
      stop()
      send('voice', { on: false })
      return
    }
    if (pending) return
    if (!navigator.mediaDevices?.getUserMedia) return notify('Voice needs HTTPS or localhost.')
    let stamp = generation
    pending = true
    try {
      await cfg
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (stamp !== generation) {
        s.getTracks().forEach((t) => t.stop())
        return
      }
      stream = s
      stream.getAudioTracks()[0].onended = () => {
        stop()
        send('voice', { on: false })
      }
      send('voice', { on: true })
      notify('Mic live • nearby players with voice enabled can hear you')
    } catch {
      notify('Microphone unavailable. Check site permissions.')
    } finally {
      pending = false
    }
  }
  function update(x, z, ps, seat, floor, voicePos) {
    const now = performance.now(),
      check = now - statTime > 280
    if (check) statTime = now
    for (const [id, e] of peers) {
      let p = ps.get(id)
      if (!p) continue
      if (check && e.pc.connectionState === 'connected')
        e.pc
          .getStats()
          .then((stats) => {
            for (const v of stats.values())
              if (v.type === 'inbound-rtp' && v.kind === 'audio' && v.audioLevel > 0.012)
                e.talking = now + 420
          })
          .catch(() => {})
      const at = voicePos?.(id) ?? p
      let distance = Math.hypot(x - at.x, z - at.z)
      e.audio.volume =
        muted.has(id) || p.floor !== floor
          ? 0
          : seat >= 0 && p.table === seat
            ? 1
            : Math.min(1, Math.max(0, (13 - distance) / 10)) ** 1.5
    }
  }
  return {
    speaking: (id) => (peers.get(id)?.talking || 0) > performance.now(),
    sync,
    stop,
    toggle,
    signal,
    update,
    muted,
    get on() {
      return !!stream
    },
    get peers() {
      return peers.size
    },
  }
}
