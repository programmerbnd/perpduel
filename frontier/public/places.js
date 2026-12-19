// Occupy opposing chairs first, then the open pairs around the rim.
export function place(index, cap) {
  const order = cap === 6 ? [0, 3, 1, 4, 5, 2] : cap === 8 ? [0, 4, 2, 6, 1, 5, 7, 3] : [0, 1]
  return ((order[index] ?? 0) * 2 * Math.PI) / cap
}
