import { pitchRate, type AudioTrack } from './audio.ts'

export const stride = 478 * 3
const degrees = 180 / Math.PI
export type FaceTrack = { data: Int16Array; fps: number; aspect: number }

export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))

export function frameAt(track: FaceTrack, index: number) {
  const start = clamp(index, 0, track.data.length / stride - 1) * stride
  return track.data[start] ? track.data.subarray(start, start + stride) : null
}

// The amber track is an animation keyed ONLY to playback position. It never
// accepts landmarks, audio, demographics, transcript, or any truth label.
const profile = [
  20, 34, 23, 28, 31, 41, 43, 56, 68, 70, 62, 56, 47, 36, 41, 31, 43, 46, 62, 57, 72, 58, 50, 68, 36, 46,
  65, 76, 73, 89, 80, 65, 70, 58, 49, 53,
]
export function simulatedScore(seconds: number, duration: number) {
  const u = clamp(seconds / duration, 0, 1) * (profile.length - 1)
  const k = Math.min(Math.floor(u), profile.length - 2)
  const f = u - k
  const t = seconds + duration * 0.13
  const ripple =
    2.4 * Math.sin(t * 5.3) + 1.6 * Math.cos(t * 9.7) + 1.2 * Math.sin(t * 21) + Math.sin(t * 41)
  return profile[k] + (profile[k + 1] - profile[k]) * f + ripple
}
export function level(score: number) {
  return score >= 80 ? 'High' : score >= 60 ? 'Elevated' : score >= 40 ? 'Moderate' : 'Low'
}
export type Reading = number | null
export type Signal = 'pitch' | 'gaze' | 'blink' | 'motion'
export const signals: { id: Signal; name: string; unit: string; color: string; decimals: number }[] = [
  { id: 'pitch', name: 'Voice pitch', unit: ' Hz', color: '#5aefd7', decimals: 0 },
  { id: 'gaze', name: 'Gaze shift', unit: '°', color: '#acb8ff', decimals: 1 },
  { id: 'blink', name: 'Blink rate', unit: ' /min', color: '#64caff', decimals: 0 },
  { id: 'motion', name: 'Head motion', unit: '°/s', color: '#ffc7a2', decimals: 1 },
]

const mean = (items: number[]) => items.reduce((a, b) => a + b, 0) / items.length

function pose(sample: Int16Array, aspect: number) {
  const x = (i: number) => sample[i * 3]
  const y = (i: number) => sample[i * 3 + 1] / aspect
  const z = (i: number) => sample[i * 3 + 2]
  const distance = (a: number, b: number) => Math.hypot(x(a) - x(b), y(a) - y(b)) || 1
  const eyeSpan = (a: number, b: number, iris: number) =>
    ((x(iris) - x(a)) * (x(b) - x(a)) + (y(iris) - y(a)) * (y(b) - y(a))) / distance(a, b) ** 2
  const center = (eyeSpan(33, 133, 468) + eyeSpan(362, 263, 473)) / 2
  // An approximate horizontal rotation based on iris displacement, not a calibrated gaze vector.
  const gaze = Math.abs(Math.asin(clamp((center - 0.5) * 2.4, -1, 1))) * degrees
  const openness = (distance(159, 145) / distance(33, 133) + distance(386, 374) / distance(362, 263)) / 2
  const yaw = Math.atan2(z(454) - z(234), x(454) - x(234))
  const roll = Math.atan2(y(263) - y(33), x(263) - x(33))
  const pitch = Math.atan2(z(152) - z(10), y(152) - y(10))
  return { gaze, openness, yaw, roll, pitch, nose: x(1), faceWidth: distance(234, 454) }
}

export function computeSignals(track: FaceTrack, audio: AudioTrack) {
  const count = track.data.length / stride
  const fps = track.fps
  const readings: Record<Signal, Reading[]> = { pitch: [], gaze: [], motion: [], blink: [] }
  const eyelids: Reading[] = []
  const poses = Array.from({ length: count }, (_, i) => {
    const sample = frameAt(track, i)
    return sample && pose(sample, track.aspect)
  })
  const windowSize = Math.max(1, Math.round(fps * 15))
  const open = poses.flatMap((p) => (p ? [p.openness] : [])).sort((a, b) => a - b)
  const normal = open[Math.floor(open.length * 0.75)] || 0.25
  const closures: number[] = []
  let closedAt = -1
  for (let i = 0; i < count; i++) {
    const sound = Math.floor((i / fps) * pitchRate)
    const voiced = audio.pitch
      .slice(Math.max(0, sound - Math.round(0.4 * pitchRate)), sound + 1)
      .filter(Boolean)
    readings.pitch.push(voiced.length ? mean(voiced) : null)
    const p = poses[i]
    if (!p) {
      readings.gaze.push(null)
      readings.blink.push(null)
      readings.motion.push(null)
      eyelids.push(null)
      closedAt = -1
      continue
    }
    // Closed eyes and implausible projections do not yield meaningful angles.
    readings.gaze.push(p.openness > normal * 0.45 && p.gaze < 50 ? p.gaze : null)
    eyelids.push(1 - p.openness)
    if (p.openness < normal * 0.65 && closedAt === -1) closedAt = i
    if (p.openness > normal * 0.72 && closedAt !== -1) {
      if ((i - closedAt) / fps <= 0.55 && (i - (closures.at(-1) ?? -fps)) / fps > 0.18) closures.push(i)
      closedAt = -1
    }
    while (closures.length && i - closures[0] >= windowSize) closures.shift()
    const elapsed = Math.min((i + 1) / fps, 15)
    readings.blink.push(elapsed >= 2 && fps >= 5 ? (closures.length * 60) / elapsed : null)
    const interval = Math.max(1, Math.round(fps * 0.2))
    const before = poses[i - interval]
    const continuous =
      before &&
      Math.abs(p.nose - before.nose) < p.faceWidth * 0.45 &&
      Math.abs(p.faceWidth - before.faceWidth) < p.faceWidth * 0.32
    const speed = continuous
      ? (Math.hypot(p.yaw - before.yaw, p.roll - before.roll, p.pitch - before.pitch) * degrees * fps) /
        interval
      : null
    readings.motion.push(speed != null && speed < 180 ? speed : null)
  }
  return { readings, traces: { ...readings, blink: eyelids } }
}
