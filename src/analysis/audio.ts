export type AudioTrack = { envelope: number[]; pitch: number[] }
export const audioSampleRate = 12000
export const pitchRate = 10

// Normalized autocorrelation of a short mono window. Reject quiet / aperiodic audio.
function frequency(samples: Float32Array, offset: number) {
  const n = 480
  const minLag = 30
  const maxLag = 160
  if (samples.length < n + maxLag) return 0
  offset = Math.min(offset, samples.length - n - maxLag)
  let mean = 0,
    energy = 0
  for (let i = 0; i < n; i++) mean += samples[offset + i] / n
  for (let i = 0; i < n; i++) energy += (samples[offset + i] - mean) ** 2
  if (energy / n < 0.00004) return 0
  const ac = new Float32Array(maxLag + 2)
  for (let lag = minLag - 1; lag <= maxLag; lag++) {
    let dot = 0,
      delayed = 0
    for (let i = offset; i < offset + n; i++) {
      const value = samples[i + lag] - mean
      delayed += value * value
      dot += (samples[i] - mean) * value
    }
    ac[lag] = dot / Math.sqrt(energy * delayed || 1)
  }
  const threshold = Math.max(0.58, Math.max(...ac) * 0.88)
  for (let lag = minLag; lag < maxLag; lag++) {
    if (ac[lag] >= threshold && ac[lag] > ac[lag - 1] && ac[lag] >= ac[lag + 1])
      return Math.round(audioSampleRate / lag)
  }
  return 0
}

export function measureAudio(samples: Float32Array): AudioTrack {
  const envelope: number[] = [],
    pitch: number[] = []
  // Preserve the shape of quiet speech with log compression and robust normalization.
  const block = Math.max(120, Math.ceil(samples.length / 30000))
  for (let i = 0; i < samples.length; i += block) {
    let rms = 0
    // Pre-emphasis dampens bass and rumble that would otherwise mask speech.
    for (let j = i; j < Math.min(samples.length, i + block); j++)
      rms += (samples[j] - 0.98 * (samples[j - 1] ?? 0)) ** 2
    envelope.push(Math.sqrt(rms / block))
  }
  const ordered = [...envelope].sort((a, b) => a - b)
  const peak = ordered[Math.floor(ordered.length * 0.995)] || 1
  for (let i = 0; i < envelope.length; i++)
    envelope[i] = Math.round((Math.log1p(Math.min(1, envelope[i] / peak) * 28) / Math.log(29)) * 100)
  for (let n = 0; n < samples.length; n += audioSampleRate / pitchRate) pitch.push(frequency(samples, n))
  return { envelope, pitch }
}
