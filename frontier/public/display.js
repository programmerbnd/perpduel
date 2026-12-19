// Apply the saved print before the intro paints, while the game modules load.
export const preferences = JSON.parse(localStorage.frontierSettings || '{}')

export function applyPrint(enabled) {
  document.documentElement.classList.toggle('monochrome', enabled)
  for (const control of document.querySelectorAll('.printMode')) {
    control.setAttribute('aria-pressed', String(enabled))
    control.querySelector('b').textContent = enabled ? 'On' : 'Off'
  }
}
applyPrint(preferences.monochrome === true)
