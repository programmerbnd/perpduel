// Apply the saved print before the intro paints, while the game modules load.
// Storage can be blocked (cookies off, sandboxed frames) or hold a damaged
// value. Either way the town still has to open, with settings kept in memory.
function openStore() {
  try {
    const s = window.localStorage
    s.setItem('frontier.probe', '1')
    s.removeItem('frontier.probe')
    return s
  } catch {
    return {}
  }
}
export const store = openStore()
export function saved(key, fallback) {
  try {
    const v = JSON.parse(store[key] || 'null')
    if (Array.isArray(fallback) ? Array.isArray(v) : v && typeof v === 'object' && !Array.isArray(v)) return v
  } catch {}
  return fallback
}
export const preferences = saved('frontierSettings', {})

export function applyPrint(enabled) {
  document.documentElement.classList.toggle('monochrome', enabled)
  for (const control of document.querySelectorAll('.printMode')) {
    control.setAttribute('aria-pressed', String(enabled))
    control.querySelector('b').textContent = enabled ? 'On' : 'Off'
  }
}
applyPrint(preferences.monochrome === true)
