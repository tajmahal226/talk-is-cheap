import { test } from 'node:test'
import assert from 'node:assert/strict'
import { audioSampleRate, measureAudio, measureRecording, pitchRate } from '../src/analysis/audio.ts'
import { atTime, pitchSeries, summarizeVoice, voiceCsv } from '../src/analysis/voice.ts'

function glide(from: number, to: number) {
  let phase = 0
  return Float32Array.from({ length: audioSampleRate * 1.6 }, (_, i) => {
    const f = from + (to - from) * Math.min(1, Math.max(0, (i / audioSampleRate - 0.5) * 2))
    phase += (2 * Math.PI * f) / audioSampleRate
    return 0.3 * Math.sin(phase)
  })
}

test('A measured rise and fall follow the known pitch of two glides', () => {
  for (const [from, to] of [
    [140, 210],
    [210, 140],
  ]) {
    const { pitch } = measureAudio(glide(from, to))
    const { shifts, low, high } = summarizeVoice(pitch)
    assert.equal(low, 140)
    assert.equal(high, 210)
    assert.equal(shifts.length, 1)
    assert.ok(Math.abs(shifts[0].delta - (to > from ? 7.02 : -7.02)) < 0.15)
    assert.ok(shifts[0].start >= 0.35 && shifts[0].end <= 1.1)
    assert.equal(shifts[0].from, from)
    assert.equal(shifts[0].to, to)
  }
})

test('No shifts in a steady tone, a short sound, silence or deterministic noise', () => {
  const stable = measureAudio(glide(180, 180))
  assert.deepEqual(summarizeVoice(stable.pitch).shifts, [])
  let seed = 17
  const noise = Float32Array.from({ length: audioSampleRate }, () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647 - 0.5
  })
  for (const samples of [noise, new Float32Array(240), new Float32Array(audioSampleRate)]) {
    const { pitch } = measureAudio(samples)
    const voice = summarizeVoice(pitch)
    assert.equal(voice.median, 0)
    assert.equal(voice.shifts.length, 0)
    assert.equal(atTime(pitch, 0), 0)
  }
})

test('No cross-gap shift, path or artificial zero Hz in export', () => {
  const pitch = [120, 120, 120, 120, 0, 240, 240, 240, 240]
  const duration = pitch.length / pitchRate
  const voice = summarizeVoice(pitch)
  assert.equal(voice.median, 180)
  assert.deepEqual(voice.shifts, [])
  assert.equal(atTime(pitch, 0.2), 0)
  assert.equal(pitchSeries(pitch, 0, duration, 400).length, 2)
  const csv = voiceCsv(pitch, duration, voice).split('\r\n')
  assert.equal(csv[5], '0.20,,,,,')
  assert.equal(csv.length, pitch.length + 1)
})

test('Voice data gives timing and magnitude at the shift endpoint and respects duration', () => {
  const pitch = [110, 110, 132, 168, 220, 220]
  const report = voiceCsv(pitch, 0.25, summarizeVoice(pitch))
  const lines = report.split('\r\n')
  assert.equal(lines.length, 6)
  assert.match(lines[5], /^0.20,220,.*,0.05,110,12.00$/)
  assert.doesNotMatch(report, /face|index|deception|NaN|Infinity/i)
})

test('Long recordings yield and can be cancelled before the next batch', async () => {
  const controller = new AbortController()
  const progress: number[] = []
  const job = measureRecording(
    new Float32Array(audioSampleRate * 15),
    (value) => {
      progress.push(value)
      controller.abort()
    },
    controller.signal,
  )
  await assert.rejects(job, { name: 'AbortError' })
  assert.equal(progress.length, 1)
})

test('A shared period between notes does not create a phantom bass pitch or shift', () => {
  const mixed = Float32Array.from({ length: audioSampleRate }, (_, i) => {
    const x = (i * 2 * Math.PI * 70) / audioSampleRate
    return 0.3 * Math.sin(2 * x) + 0.4 * Math.sin(3 * x)
  })
  const { pitch } = measureAudio(mixed)
  assert.ok(pitch.every((n) => !n || n > 100))
  assert.deepEqual(summarizeVoice([185, 185, 184, 185, 95, 95, 95, 94]).shifts, [])
})
