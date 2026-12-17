export type AudioTrack = { envelope: number[]; pitch: number[] }
export const audioSampleRate = 12000
export const pitchRate = 20
const step = audioSampleRate / pitchRate
const windowSize = 480 // 40 ms
const minLag = 30
const maxLag = 184

// Different notes can share a period even when their implied fundamental is
// absent. Use a Hann window and the Goertzel recurrence to check that the
// proposed pitch accounts for at least 1% of the energy in this frame.
const hann = Float32Array.from({ length: windowSize }, (_, i) => 1 - Math.cos((2 * Math.PI * i) / windowSize))
function supportsPitch(samples: Float32Array, offset: number, n: number, mean: number, hz: number) {
  const coefficient = 2 * Math.cos((2 * Math.PI * hz) / audioSampleRate)
  let a = 0,
    b = 0,
    energy = 0
  for (let i = 0; i < n; i++) {
    const value = samples[offset + i] - mean
    const next = value * hann[i] + coefficient * a - b
    b = a
    a = next
    energy += hann[i] * value * value
  }
  return 2 * (a * a + b * b - coefficient * a * b) >= 0.01 * n * energy
}

// Normalized autocorrelation, with a parabolic fit around the first strong peak.
// A zero means no reliable periodic sound. It is never a pitch of zero hertz.
function frequency(samples: Float32Array, offset: number, ac: Float32Array) {
  const n = Math.min(windowSize, samples.length - maxLag - 1)
  if (n < 300) return 0
  offset = Math.min(offset, samples.length - n - maxLag - 1)
  let mean = 0,
    energy = 0
  for (let i = 0; i < n; i++) mean += samples[offset + i] / n
  for (let i = 0; i < n; i++) energy += (samples[offset + i] - mean) ** 2
  if (energy / n < 0.00001) return 0
  let peak = 0
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let dot = 0,
      delayed = 0
    for (let i = offset; i < offset + n; i++) {
      const value = samples[i + lag] - mean
      delayed += value * value
      dot += (samples[i] - mean) * value
    }
    ac[lag] = dot / Math.sqrt(energy * delayed || 1)
    peak = Math.max(peak, ac[lag])
  }
  const threshold = Math.max(0.65, peak * 0.9)
  for (let lag = minLag; lag <= maxLag; lag++) {
    const left = ac[lag - 1],
      center = ac[lag],
      right = ac[lag + 1]
    if (center >= threshold && center > left && center >= right) {
      const adjustment = (left - right) / (2 * (left - 2 * center + right))
      const hz = Math.round(audioSampleRate / (lag + adjustment))
      if (supportsPitch(samples, offset, n, mean, hz)) return hz
    }
  }
  return 0
}

function* analyze(samples: Float32Array): Generator<number, AudioTrack> {
  const envelope: number[] = [],
    pitch: number[] = []
  const block = Math.max(120, Math.ceil(samples.length / 30000))
  const ac = new Float32Array(maxLag + 2)
  // Assemble a bounded waveform while computing pitch. Yield between batches
  // so the browser can paint progress and respond to cancellation.
  let cursor = 0
  for (let offset = 0; offset < samples.length; offset += step) {
    while (cursor < Math.min(samples.length, offset + step)) {
      let energy = 0
      const end = Math.min(samples.length, cursor + block)
      for (let j = cursor; j < end; j++) energy += (samples[j] - 0.98 * (samples[j - 1] ?? 0)) ** 2
      envelope.push(Math.sqrt(energy / (end - cursor)))
      cursor = end
    }
    pitch.push(frequency(samples, offset, ac))
    if (pitch.length % 100 === 0) yield offset / samples.length
  }
  const ordered = [...envelope].sort((a, b) => a - b)
  const peak = ordered[Math.floor(ordered.length * 0.995)] || 1
  for (let i = 0; i < envelope.length; i++)
    envelope[i] = Math.round((Math.log1p(Math.min(1, envelope[i] / peak) * 28) / Math.log(29)) * 100)

  // Suppress single-frame octave errors without extending pitch into pauses.
  const filtered = pitch.map((p, i) => {
    if (!p) return 0
    const a = pitch[i - 1],
      b = pitch[i + 1]
    if (!a || !b) return a || b ? p : 0
    return Math.max(Math.min(a, b), Math.min(Math.max(a, b), p))
  })
  return { envelope, pitch: filtered }
}

export function measureAudio(samples: Float32Array) {
  const work = analyze(samples)
  let result = work.next()
  while (!result.done) result = work.next()
  return result.value
}

export async function measureRecording(
  samples: Float32Array,
  progress: (fraction: number) => void,
  signal: AbortSignal,
) {
  const work = analyze(samples)
  for (;;) {
    signal.throwIfAborted()
    const result = work.next()
    if (result.done) return result.value
    progress(result.value)
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}
