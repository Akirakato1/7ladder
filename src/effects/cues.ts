import regions from './regions.json'

export const SAMPLE_RATE = 48_000
export type Cue = keyof typeof regions

// Positions are in milliseconds, so Web Audio can resample the bank to the
// native output rate without shifting any of the boundaries.
export function createCueSequence() {
  const cursors = new Map<Cue, number>()
  return (id: Cue) => {
    const clips = regions[id]
    const index = cursors.get(id) ?? 0
    cursors.set(id, (index + 1) % clips.length)
    const [offsetMs, durationMs] = clips[index]
    return { offsetMs, durationMs }
  }
}
