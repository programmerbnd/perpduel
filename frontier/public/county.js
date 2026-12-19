// Street coordinates are in metres. Only the outdoor floor spans this square.
export const streetLimit = 90

const routes = [
  ['Main Street', 0, 26, 0],
  ['Spur Livery', -42, 8, 1.08],
  ['Lantern Row', 42, 42, 0.53],
  ['North Cut', 0, -47, 0.08],
  ['South Station', 19, 62, 2.37],
]

export function roadName(x, z) {
  if (z > 60 && Math.abs(x) < 60) return 'South Station'
  if (z < -46 && Math.abs(x) < 23) return 'North Cut'
  if (Math.abs(x) > 65 || Math.abs(z) > 68) return 'The Badlands'
  if (x < -21) return 'Spur Range'
  if (x > 21) return 'Lantern Row'
  return z > 36 ? 'Depot Road' : 'Main Street'
}

export function trailGuide(body, ride) {
  const section = document.createElement('section')
  section.className = 'trail-guide'
  const heading = document.createElement('h3')
  heading.textContent = 'Stagecoach stops'
  section.append(heading)
  for (const [label, x, z, yaw] of routes) {
    const button = document.createElement('button')
    button.textContent = label
    button.onclick = () => ride(x, z, yaw, label)
    section.append(button)
  }
  body.append(section)
}

// The pocket map follows the rider instead of shrinking the county to fit.
export function plotCounty(g, x, z) {
  g.translate(-x, -z)
  g.fillStyle = '#4d4037'
  g.fillRect(-90, -90, 180, 180)
  g.fillStyle = '#8b6947'
  for (const u of [-42, 0, 42]) g.fillRect(u - 4, -68, 8, 136)
  for (const v of [-47, -10, 10, 47]) g.fillRect(-64, v - 2, 128, 4)
  g.fillRect(-12, -34, 24, 68)
  g.fillStyle = '#b39670'
  for (const v of [71, 73]) g.fillRect(-90, v, 180, 0.4)
  for (const [, u, v] of routes) g.fillRect(u - 0.7, v - 0.7, 1.4, 1.4)
  g.textAlign = 'center'
  g.font = 'bold 4px IBM, monospace'
  for (const [label, u, v] of [
    ['SPUR', -42, -10],
    ['LANTERN', 42, 10],
    ['DEPOT', 0, 67],
    ['NORTH CUT', 0, -48],
  ]) {
    if (Math.abs(u - x) < 40 && Math.abs(v - z) < 28 && Math.hypot(u - x, v - z) > 6) {
      g.fillStyle = '#291d16'
      g.fillRect(u - 12, v - 3.5, 24, 4.7)
      g.fillStyle = '#ffe5ae'
      g.fillText(label, u, v, 22)
    }
  }
}
