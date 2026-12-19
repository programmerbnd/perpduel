import { randomBytes } from 'node:crypto'

// Rosters and applications have one source of truth. Account XP and wins are
// summed at read time so changing rosters cannot duplicate a player's record.
export function clanRegistry(records, { accounts, sessions, summary, clean }) {
  const groups = new Map(),
    membership = new Map(),
    pending = new Map()
  for (const c of records) {
    groups.set(c.id, c)
    for (const id of c.members) membership.set(id, c)
    for (const id of c.requests) pending.set(id, c)
  }
  const fields = (id) => {
    const clan = membership.get(id)
    return { clanId: clan?.id ?? null, tag: clan?.tag ?? '' }
  }
  const player = (id) => summary(accounts.get(id))
  function ladder() {
    return [...groups.values()]
      .map((c) => {
        const { id, name, tag, emblem, motto, open, leader } = c
        const members = c.members.map(player)
        const xp = members.reduce((n, m) => n + m.xp, 0)
        const wins = members.reduce((n, m) => n + m.wins, 0)
        return { id, name, tag, emblem, motto, open, leader, members, xp, wins }
      })
      .sort((a, b) => b.xp - a.xp || b.wins - a.wins || a.name.localeCompare(b.name))
  }
  function social(id) {
    const clan = membership.get(id)
    return {
      clanId: clan?.id ?? null,
      clanPending: pending.get(id)?.id ?? null,
      clanRequests: clan?.leader === id ? clan.requests.map(player) : [],
    }
  }
  function cancel(id) {
    const c = pending.get(id)
    if (c) c.requests = c.requests.filter((p) => p !== id)
    pending.delete(id)
  }
  function add(c, id) {
    cancel(id)
    c.members.push(id)
    membership.set(id, c)
  }
  function drop(c, id) {
    c.members = c.members.filter((p) => p !== id)
    membership.delete(id)
    if (!c.members.length) {
      for (const app of c.requests) pending.delete(app)
      groups.delete(c.id)
    } else if (c.leader === id) c.leader = c.members[0]
  }
  const locked = (id) => sessions.get(id)?.table === 2
  const lockMessage = 'Leave the Clan War table before changing membership.'
  const leaderOnly = 'Only your clan leader can do that.'
  function act(id, m) {
    const c = membership.get(id),
      to = m.to
    switch (m.action) {
      case 'create':
      case 'edit': {
        if (m.action === 'create') {
          if (c) return 'Leave your current clan first.'
          if (locked(id)) return lockMessage
        } else if (c?.leader !== id) return leaderOnly
        const name = clean(m.name ?? c?.name, 25)
        const tag = clean(m.tag ?? c?.tag, 6).toUpperCase()
        const motto = clean(m.motto ?? c?.motto, 80)
        const emblem = m.emblem ?? c?.emblem ?? 0
        const open = m.open ?? c?.open ?? true
        if (name.length < 2 || name.length > 24) return 'Clan name must be 2–24 characters.'
        if (!/^[A-Z0-9]{2,5}$/.test(tag)) return 'Use 2–5 letters or digits for the tag.'
        if (!Number.isInteger(emblem) || emblem < 0 || emblem > 7 || typeof open !== 'boolean')
          return 'Invalid clan settings.'
        for (const other of groups.values()) {
          if (other === c) continue
          if (other.tag === tag) return 'That clan tag is taken.'
          if (other.name.toLowerCase() === name.toLowerCase()) return 'That clan name is taken.'
        }
        const data = { name, tag, motto, emblem, open }
        if (c) Object.assign(c, data)
        else {
          const clan = { ...data, id: randomBytes(10).toString('hex'), leader: id, members: [], requests: [] }
          groups.set(clan.id, clan)
          add(clan, id)
        }
        break
      }
      case 'join': {
        const next = groups.get(m.id)
        if (c) return 'Leave your current clan first.'
        if (!next) return 'Clan not found.'
        if (locked(id)) return lockMessage
        if (next.members.length >= 32) return 'That clan is full.'
        if (next.open) add(next, id)
        else {
          if (next.requests.length >= 100) return 'That clan has too many requests.'
          cancel(id)
          pending.set(id, next)
          next.requests.push(id)
        }
        break
      }
      case 'accept':
      case 'reject':
        if (c?.leader !== id) return leaderOnly
        if (pending.get(to) !== c) return 'Request no longer available.'
        if (m.action === 'accept') {
          if (locked(to)) return 'That rider is seated at Clan War.'
          if (c.members.length >= 32) return 'Your clan is full.'
          add(c, to)
        } else cancel(to)
        break
      case 'transfer':
      case 'remove':
        if (c?.leader !== id) return leaderOnly
        if (membership.get(to) !== c || to === id) return 'Choose another clan member.'
        if (m.action === 'transfer') c.leader = to
        else {
          if (locked(to)) return 'That rider is seated at Clan War.'
          drop(c, to)
        }
        break
      case 'leave':
        if (!c) return 'You are not in a clan.'
        if (locked(id)) return lockMessage
        drop(c, id)
        break
      case 'cancel':
        cancel(id)
        break
      default:
        return 'Unknown clan action.'
    }
    return null
  }

  // Keep existing team numbers stable if the last rider on one side leaves.
  function side(seats, id) {
    const humans = seats.filter((v) => !v.bot)
    const current = fields(id).clanId
    const same = humans.find((v) => fields(v.id).clanId === current)
    const first = humans[0]
    if (first && !!fields(first.id).clanId !== !!current)
      return 'Clan War seats two clans or two groups of unaffiliated riders. Mixing is disabled.'
    const n = humans.filter((v) => v.team === 0).length
    if (!current) return n > humans.length - n ? 1 : 0
    const team = same ? same.team : first ? 1 - first.team : 0
    if (!same && humans.some((v) => v.team === team)) return 'Two clans are already seated.'
    if (humans.filter((v) => v.team === team).length >= 4) return 'Four riders per side.'
    return team
  }
  return { act, fields, social, ladder, side, records: () => [...groups.values()] }
}
