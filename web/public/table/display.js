// Frontier's root filter also covers the 3D framebuffer and the HUD.
export function applyPrint(enabled) {
  document.documentElement.classList.toggle('monochrome', enabled)
}
