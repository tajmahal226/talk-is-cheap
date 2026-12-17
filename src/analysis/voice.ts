import { pitchRate } from './audio.ts'

export type Shift = { start: number; end: number; from: number; to: number; delta: number }
export type Voice = {
  median: number
  low: number
  high: number
  min: number
  max: number
  shifts: Shift[]
}

export function semitones(hz: number, reference: number) {
  return 12 * Math.log2(hz / reference)
}

export function signed(value: number) {
  const v = Math.round(value * 10) / 10
  return (v > 0 ? '+' : '') + v.toFixed(1)
}

export function atTime(pitch: number[], time: number) {
  return pitch[Math.floor(time * pitchRate + 1e-8)] || 0
}

// Compare estimates within each continuous run. Seekable events are local
// maxima in movement, not every sample that crosses the same threshold.
export function summarizeVoice(pitch: number[]): Voice {
  const sorted = pitch.filter((p) => p > 0).sort((a, b) => a - b)
  const percentile = (fraction: number) => {
    if (!sorted.length) return 0
    const i = (sorted.length - 1) * fraction
    const low = Math.floor(i)
    return sorted[low] + (sorted[Math.ceil(i)] - sorted[low]) * (i - low)
  }
  const shifts: Shift[] = []
  const window = Math.round(0.6 * pitchRate)
  let first = 0
  for (let i = 0; i < pitch.length; i++) {
    if (!pitch[i]) {
      first = i + 1
      continue
    }
    // Treat abrupt jumps of more than half an octave in 50 ms as a boundary.
    // They often come from octave errors or a change of speaker.
    if (i > first && Math.abs(semitones(pitch[i], pitch[i - 1])) > 6) first = i
    if (i - first < 3) continue
    let best = 0,
      start = i
    for (let j = i - 3; j >= Math.max(first, i - window); j--) {
      const diff = semitones(pitch[i], pitch[j])
      if (Math.abs(diff) > Math.abs(best)) {
        best = diff
        start = j
      }
    }
    if (Math.abs(best) < 2) continue
    const last = shifts.at(-1)
    if (last && i / pitchRate - last.end < 0.6) {
      if (Math.abs(last.delta) >= Math.abs(best)) continue
      shifts.pop()
    }
    shifts.push({
      start: start / pitchRate,
      end: i / pitchRate,
      from: pitch[start],
      to: pitch[i],
      delta: best,
    })
  }
  return {
    median: percentile(0.5),
    low: percentile(0.1),
    high: percentile(0.9),
    min: percentile(0),
    max: percentile(1),
    shifts,
  }
}

export type PitchPoint = { x: number; hz: number }

// x is a fraction of the visible window. Keep gaps between voiced passages.
// For long overviews, plot the lowest and highest estimates in each pixel.
export function pitchSeries(pitch: number[], start: number, span: number, width: number) {
  const runs: PitchPoint[][] = []
  const begin = Math.floor(start * pitchRate)
  const end = Math.min(pitch.length, Math.ceil((start + span) * pitchRate))
  const step = Math.max(1, Math.ceil((end - begin) / width))
  let run: PitchPoint[] | undefined
  for (let i = begin; i < end; i += step) {
    let low = -1,
      high = -1
    for (let j = i; j < Math.min(end, i + step); j++) {
      if (!pitch[j]) continue
      if (low < 0 || pitch[j] < pitch[low]) low = j
      if (high < 0 || pitch[j] > pitch[high]) high = j
    }
    if (low === -1) {
      run = undefined
      continue
    }
    if (!run) {
      run = []
      runs.push(run)
    }
    for (const index of low === high ? [low] : [Math.min(low, high), Math.max(low, high)]) {
      run.push({ x: Math.max(0, (index / pitchRate - start) / span), hz: pitch[index] })
    }
  }
  return runs
}

export function voiceCsv(pitch: number[], duration: number, voice: Voice) {
  const rows = [
    'Time (s),Pitch (Hz),From median (semitones),Shift start (s),Shift from (Hz),Shift change (semitones)',
  ]
  const shifts = new Map(voice.shifts.map((s) => [Math.round(s.end * pitchRate), s]))
  for (let i = 0; i < pitch.length && i / pitchRate < duration; i++) {
    const hz = pitch[i]
    const shift = shifts.get(i)
    rows.push(
      [
        (i / pitchRate).toFixed(2),
        hz || '',
        hz ? semitones(hz, voice.median).toFixed(2) : '',
        shift?.start.toFixed(2),
        shift?.from,
        shift?.delta.toFixed(2),
      ].join(','),
    )
  }
  return rows.join('\r\n')
}
