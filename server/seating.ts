// At most six seats. Enumerating all candidates is bounded by 6! and avoids
// retrying random shuffles until one happens to satisfy the constraints.
export function seatingOptions(previous: string[], returning: string[]) {
  const size = returning.length
  // At a table of three, moving everyone merely rotates the same cycle.
  // Swap one pair instead, relative to the three players who are staying.
  if (size === 3) return [[0, 2, 1], [2, 1, 0], [1, 0, 2]]

  const options: number[][] = []
  const order: number[] = []
  function extend() {
    const seat = order.length
    if (seat === size) {
      if (order.every((index, i) => index === (order[0] + i) % size)) return
      options.push([...order])
      return
    }
    for (let i = 0; i < size; i++) {
      // If anyone sat out, avoid both the actual previous seat number and
      // the position after closing up the gaps for the animation.
      if (i === seat || previous[seat] === returning[i] || order.includes(i)) continue
      order.push(i)
      extend()
      order.pop()
    }
  }
  extend()
  return options
}

export function shuffleSeats<T extends { id: string }>(previous: string[], players: T[]) {
  const options = seatingOptions(previous, players.map(p => p.id))
  if (!options.length) throw new Error('No valid seating order')
  const limit = 2 ** 32 - (2 ** 32 % options.length)
  let sample: number
  do { sample = crypto.getRandomValues(new Uint32Array(1))[0] } while (sample >= limit)
  return options[sample % options.length].map(i => players[i])
}
