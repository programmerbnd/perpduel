const sigils = ['♠', '♜', '☾', '♣', '♞', '✶', '♦', '⚒']
export function clanPanel({ body, me, social, send, node, btn, panel, track, toast }, edit = false) {
  const all = social.clans || [],
    my = all.find((c) => c.id === social.clanId),
    lead = my?.leader === me
  const ask = (action, extra = {}) => send('clan', { action, ...extra })
  const title = (t) => node('h3', t),
    desc = (t) => node('p', t)
  function crest(c) {
    const item = node('div', undefined, 'crest'),
      text = node('span', c.name)
    text.append(
      node(
        'small',
        '[' +
          c.tag +
          '] • ' +
          c.members.length +
          (c.members.length === 1 ? ' rider • ' : ' riders • ') +
          c.wins +
          ' wins',
      ),
    )
    item.append(node('b', sigils[c.emblem]), text, node('strong', c.xp + ' XP'))
    return item
  }
  if (edit) {
    const field = (label, value, max, placeholder) => {
      const n = node('label', label, 'clanField'),
        e = node('input')
      e.maxLength = max
      e.value = value || ''
      e.placeholder = placeholder
      n.append(e)
      body.append(n)
      return e
    }
    const name = field('Clan name', my?.name, 24, 'Midnight Riders'),
      tag = field('Tag / 2–5 letters or digits', my?.tag, 5, 'MNR'),
      motto = field('Motto', my?.motto, 80, 'Last ones at the table.')
    let emblem = my?.emblem || 0,
      open = my?.open ?? true
    const icons = node('div', undefined, 'sigils')
    function select(i) {
      emblem = i
      Array.from(icons.children).forEach((e, n) => e.classList.toggle('selected', i === n))
    }
    sigils.forEach((s, i) => icons.append(btn(s, () => select(i))))
    select(emblem)
    const toggle = btn('', () => {
      open = !open
      paint()
    })
    const paint = () => (toggle.textContent = open ? 'Membership • Open' : 'Membership • Approval required')
    paint()
    body.append(
      title('Choose a crest'),
      icons,
      toggle,
      btn(
        my ? 'Save changes' : 'Found clan',
        () => {
          if (!/^[A-Za-z0-9]{2,5}$/.test(tag.value.trim()) || name.value.trim().length < 2)
            return toast('Use a clan name and a 2–5 character tag.')
          ask(my ? 'edit' : 'create', {
            name: name.value.trim(),
            tag: tag.value.trim().toUpperCase(),
            motto: motto.value.trim(),
            emblem,
            open,
          })
        },
        'primary',
      ),
      btn('Back', () => panel('Clans')),
    )
    return
  }
  if (my) {
    body.append(crest(my))
    if (my.motto) body.append(desc(my.motto))
    body.append(btn('Track Clan War', () => track(2), 'primary'))
    if (lead) body.append(btn('Edit clan', () => panel('Clan editor')))
    if (lead && social.clanRequests?.length) {
      body.append(title('Applications'))
      for (const m of social.clanRequests) {
        const row = node('div', undefined, 'item')
        row.append(
          node('span', m.name),
          btn('Accept', () => ask('accept', { to: m.id })),
          btn('Pass', () => ask('reject', { to: m.id })),
        )
        body.append(row)
      }
    }
    body.append(title('Roster'))
    for (const m of my.members) {
      const row = node('div', undefined, 'item'),
        name = node('span', (m.id === my.leader ? '★ ' : '') + m.name)
      name.append(node('small', (m.online ? 'Online' : 'Offline') + ' / ' + m.xp + ' XP'))
      row.append(name)
      if (lead && m.id !== me)
        row.append(
          btn('Lead', () => {
            if (confirm('Transfer leadership to ' + m.name + '?')) ask('transfer', { to: m.id })
          }),
          btn('Remove', () => {
            if (confirm('Remove ' + m.name + '?')) ask('remove', { to: m.id })
          }),
        )
      body.append(row)
    }
    body.append(
      btn('Leave clan', () => {
        if (
          confirm(
            my.members.length === 1
              ? 'You are the last rider. Dissolve this clan?'
              : 'Leave ' + my.name + '?',
          )
        )
          ask('leave')
      }),
    )
  } else if (social.clanPending) {
    body.append(
      desc(
        'Application pending • ' +
          (all.find((c) => c.id === social.clanPending)?.name || 'Awaiting approval'),
      ),
      btn('Withdraw application', () => ask('cancel')),
    )
  } else
    body.append(
      desc(
        'Found a crew or join one. Wear its tag at every table. Two clans can battle for the best average return in the east parlor.',
      ),
      btn('+ Create a clan', () => panel('Clan editor'), 'primary'),
    )
  body.append(title('Clan standings'), desc('Ranked by total XP of current members.'))
  if (!all.length) body.append(desc('No crews yet. Be the first to sign the ledger.'))
  for (const c of all) {
    const row = node('div', undefined, 'clanRow')
    row.append(crest(c))
    if (c.motto) row.append(desc(c.motto))
    if (!my && !social.clanPending)
      row.append(btn(c.open ? 'Join [' + c.tag + ']' : 'Request to join', () => ask('join', { id: c.id })))
    body.append(row)
  }
}
