export const floors = [
  {
    name: 'Bell’s Saloon',
    slug: 'saloon',
    index: '01',
    note: 'The first bell',
    text: 'Start a rivalry at High Noon, toss a cup in the west parlor or ask the bartender about her stopped watch.',
  },
  {
    name: 'The Undertow',
    slug: 'mine',
    index: 'B1',
    note: 'Under the tracks',
    text: 'Race six traders in a volatile 25-second round. Register a clan at the mine office.',
  },
  {
    name: 'Moonrise',
    slug: 'roof',
    index: '02',
    note: 'Above the smoke',
    text: 'Meet the last night watch by the fire. Eclipse gives two rivals a full minute to settle a score.',
  },
  {
    name: 'Main Street',
    index: '00',
    slug: 'avenue',
    text: 'Seven doors • follow the lanterns through town.',
  },
  { name: 'Silver Ace', index: '♠', slug: 'casino', text: 'Position blackjack, roulette and slot machines.' },
  {
    name: 'Dead Man’s Saloon',
    index: '★',
    slug: 'den',
    text: 'Challenge the sheriff or your friends to a showdown.',
  },
  { name: 'Outfitters', index: '✦', slug: 'shop', text: 'Hats, whiskers, companions and custom outfits.' },
  { name: 'Clan Hall', index: '⚑', slug: 'hall', text: 'Find your crew and fly your own crest.' },
]
export const tableFloor = (i) => (i === 6 ? 1 : i === 7 ? 2 : 0)
const newNode = (tag, cls, text) => {
  const n = document.createElement(tag)
  n.className = cls
  if (text != null) n.textContent = text
  return n
}
const button = (text, fn, cls = '') => {
  let b = newNode('button', cls, text)
  b.type = 'button'
  b.onclick = fn
  return b
}
function artwork(i) {
  const n = newNode('div', 'scenery ' + floors[i].slug)
  n.append(newNode('span', '', floors[i].index))
  return n
}
export function lift(body, current, people, go, seat) {
  body.append(newNode('p', '', 'Mercy Switch • Fast travel'))
  for (let f of [3, 4, 5, 0, 6, 7, 1, 2]) {
    const d = floors[f],
      count = [...people.values()].filter((v) => v.floor === f).length
    let b = button('', () => go(f), 'floorTile')
    b.disabled = f === current || seat >= 0
    const label = newNode('div', 'floorName', d.name)
    label.append(newNode('small', '', f === current ? 'You are here' : count + ' here  →'))
    b.append(artwork(f), label, newNode('p', '', d.text))
    body.append(b)
  }
  if (seat >= 0) body.prepend(newNode('p', 'note', 'Stand up to use the lift.'))
}
const quest = [
  {
    tag: 'The empty minute',
    title: 'A watch with no hands',
    to: 8,
    action: 'Meet Bell at the bar',
    where: 0,
    clue: 'Nobody at the saloon will order a drink at eleven fifty-nine. Ask the woman behind the bar why.',
    speech:
      '“The night my sister Ada went missing, every watch in Mercy Switch skipped a minute. The house kept the winnings. Somebody cut the last hand from the deck. Find it for me.”',
    next: 'Take the case',
  },
  {
    tag: 'The last hand',
    title: 'A mark on the ace',
    to: 5,
    action: 'Make a call at Ride the Bus',
    where: 0,
    clue: 'Bell says Ada marked the backs of the playing cards with a pin. Join Ride the Bus, ready up and call Higher or Lower. Watch the reveal.',
    entry: 'A tiny mine cart is pricked into the card. An old rail ticket is tucked beneath the felt.',
  },
  {
    tag: 'The carbon copy',
    title: 'Signed twice',
    to: 13,
    action: 'Search the clan desk',
    where: 1,
    clue: 'Take the lift down to the Undertow. The registry is left of the tracks. Look for Ada Bell in the night shift ledger.',
    speech:
      'The clerk turns a sheet toward the lamp. Ada signed out at midnight. Under her signature you find a second timestamp, 11:59, and a line in her handwriting. “They close the book before the final tick. Ride the cart to the end.”',
    next: 'Pocket the carbon copy',
  },
  {
    tag: 'The last tick',
    title: 'No early exits',
    to: 6,
    action: 'Finish a Mine Cart trade',
    where: 1,
    clue: 'Take a position on Mine Cart and stay for the result. Win or lose, you need the closing print. A house opponent counts.',
    entry: 'The printer coughs up a second slip. It says “Ada Bell, night watch, Moonrise.” She made it out.',
  },
  {
    tag: 'Night watch',
    title: 'The woman by the fire',
    to: 15,
    action: 'Find Ada on Moonrise',
    where: 2,
    clue: 'Ride the lift to Moonrise. Ada keeps watch beside the rooftop fire, to the right of Eclipse.',
    speech:
      '“My sister thinks I died down there. I stole the missing minute to prove the house was closing trades early. If you ring the bell, the whole town gets the proof. If you give me the book, I can get the miners out before the owners know.”',
  },
]
const endings = [
  {
    name: 'Bellringer',
    text: 'You pull the rope. Every window in town lights up. At the bar, Bell sets out a second glass. The last page of the ledger is nailed to the saloon doors.',
    reward: 'Ivory sunburst',
  },
  {
    name: 'Night courier',
    text: 'Ada slides the pages into her coat. The dawn train leaves with every miner aboard. That evening, two sisters close the bar together for the first time in years.',
    reward: 'Black moon',
  },
]
export function campaign({ notify, track, panel, fx }) {
  const key = 'frontier.case.v1'
  let data
  try {
    data = JSON.parse(localStorage[key])
  } catch {}
  data = data || { chapter: 0, end: null }
  const save = () => {
    try {
      localStorage[key] = JSON.stringify(data)
    } catch {}
    paint()
  }
  function paint() {
    const step = quest[data.chapter],
      outcome = endings[data.end]
    document.querySelector('#case').textContent = step ? '✧  ' + step.action : '★  ' + outcome.name
    document.body.dataset.ending = outcome ? String(data.end) : ''
  }
  function advance(choice = null) {
    if (data.chapter >= quest.length) return
    data.chapter++
    data.end = choice
    save()
    fx('win')
    notify(quest[data.chapter]?.action || 'Case closed • ' + endings[choice].name)
  }
  function record(q, me) {
    const v = q.seats.find((v) => v.id === me)
    if (!v) return
    if (data.chapter === 1 && q.id === 5 && q.reveal && v.picked) advance()
    if (data.chapter === 3 && q.id === 6 && q.phase === 'result' && q.feedStatus !== 'void' && v.traded)
      advance()
  }
  function render(body, near) {
    let step = quest[data.chapter]
    body.append(
      newNode('small', '', step ? 'CASE 01    /    ' + (data.chapter + 1) + ' OF 5' : 'CASE 01   /   CLOSED'),
    )
    const head = newNode('div', 'journalHeading', 'The Missing Minute')
    body.append(head, artwork(step?.where ?? 2))
    if (step) {
      const there = near === step.to && step.speech
      body.append(newNode('h3', '', step.title), newNode('p', 'storyText', there ? step.speech : step.clue))
      if (there && data.chapter === 4) {
        body.append(
          button(
            'Ring the bell',
            () => {
              advance(0)
              panel('Journal')
            },
            'primary',
          ),
          button('Trust Ada with the ledger', () => {
            advance(1)
            panel('Journal')
          }),
        )
      } else if (there)
        body.append(
          button(
            step.next,
            () => {
              advance()
              panel('Journal')
            },
            'primary',
          ),
        )
      else body.append(button('Track • ' + step.action, () => track(step.to), 'primary'))
    } else {
      let last = endings[data.end]
      body.append(
        newNode('h3', '', last.name),
        newNode('p', 'storyText', last.text),
        newNode('p', '', 'Unlocked the ' + last.reward + ' chip. Your choice changes the chip in your hand.'),
      )
      body.append(
        button('Replay the case', () => {
          if (confirm('Restart the mystery and reset your case chip?')) {
            data = { chapter: 0, end: null }
            save()
            panel('Journal')
          }
        }),
      )
    }
    for (const s of quest.slice(0, data.chapter).reverse()) {
      const n = newNode('details', 'record')
      n.append(newNode('summary', '', '✓ ' + s.tag), newNode('p', '', s.entry || s.speech))
      body.append(n)
    }
    body.append(newNode('small', '', 'Story progress saves on this device.'))
  }
  paint()
  return {
    record,
    render,
    get target() {
      return quest[data.chapter]?.to
    },
    get end() {
      return data.end
    },
  }
}
export function settings(container, options, apply) {
  for (const [label, key, lo, hi, step] of [
    ['Field of view', 'fov', 60, 95, 1],
    ['Look sensitivity', 'sensitivity', 0.3, 2.5, 0.1],
    ['Pixel density', 'quality', 0.5, 2, 0.25],
    ['Walking bounce', 'bob', 0, 1, 0.1],
    ['Effects volume', 'volume', 0, 1, 0.05],
  ]) {
    const n = newNode('label', 'slider', label),
      out = newNode('b', '', options[key]),
      input = newNode('input')
    Object.assign(input, { type: 'range', min: lo, max: hi, step, value: options[key] })
    input.oninput = () => {
      options[key] = Number(input.value)
      out.textContent = input.value
      apply()
    }
    n.append(out, input)
    container.append(n)
  }
  for (const [label, key] of [
    ['Show hands', 'hands'],
    ['Story hints', 'hints'],
    ['Show compass map', 'map'],
    ['Ambient sounds', 'ambient'],
  ]) {
    const b = button('', () => {
      options[key] = !options[key]
      paint()
      apply()
    })
    const paint = () => (b.textContent = label + '  /  ' + (options[key] ? 'On' : 'Off'))
    paint()
    container.append(b)
  }
}
