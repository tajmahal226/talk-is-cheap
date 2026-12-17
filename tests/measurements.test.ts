import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { computeSignals, frameAt, level, simulatedScore, stride } from '../src/analysis/signals.ts'
import { parseCaptions, formatTime } from '../src/analysis/captions.ts'
import { measureAudio, audioSampleRate, pitchRate } from '../src/analysis/audio.ts'

test('Pitch estimates are tied to audio, and silence produces no pitch', () => {
  const sine = Float32Array.from(
    { length: audioSampleRate },
    (_, i) => Math.sin((2 * Math.PI * 200 * i) / audioSampleRate) * 0.1,
  )
  const { pitch, envelope } = measureAudio(sine)
  assert.equal(pitch.length, pitchRate)
  assert.ok(pitch.every((n) => Math.abs(n - 200) < 2))
  assert.ok(envelope.every((n) => n > 0 && n <= 100))
  const silence = measureAudio(new Float32Array(audioSampleRate))
  assert.ok([...silence.pitch, ...silence.envelope].every((n) => n === 0))
})

test('Unreadable or absent measurements stay null', () => {
  const empty = { data: new Int16Array(stride * 5), aspect: 1, fps: 10 }
  assert.equal(frameAt(empty, 0), null)
  const data = computeSignals(empty, { pitch: [], envelope: [] })
  for (const samples of Object.values(data.readings))
    assert.deepEqual(samples, [null, null, null, null, null])
})

test('The simulated curve depends only on the playback clock and stays in bounds', () => {
  assert.equal(Math.round(simulatedScore(5.6, 22)), 75)
  for (const duration of [1, 12, 50, 130, 600]) {
    for (let i = 0; i <= 1000; i++) {
      const value = simulatedScore((duration * i) / 1000, duration)
      assert.ok(value > 0 && value < 100)
    }
  }
  assert.deepEqual([15, 48, 61, 81].map(level), ['Low', 'Moderate', 'Elevated', 'High'])
})

test('The guide has synchronized synthetic landmarks, speech and captions', () => {
  const duration = 22
  const fps = 15
  const file = readFileSync('public/demos/guide.bin')
  const data = new Int16Array(file.buffer, file.byteOffset, file.byteLength / 2)
  const track = { data, fps, aspect: 16 / 9 }
  const audio = JSON.parse(readFileSync('public/demos/guide.json', 'utf8'))
  assert.equal(data.length / stride, duration * fps)
  assert.ok(Math.abs(audio.pitch.length / pitchRate - duration) < 0.2)
  const { readings } = computeSignals(track, audio)
  for (const values of Object.values(readings)) {
    assert.equal(values.length, data.length / stride)
    assert.ok(values.filter((v) => v != null).length > (data.length / stride) * 0.35)
    assert.ok(values.every((v) => v == null || (Number.isFinite(v) && v >= 0)))
    assert.ok(values[Math.round(5.6 * fps)] != null)
  }
  const cues = JSON.parse(readFileSync('public/demos/guide.cues.json', 'utf8'))
  let end = 0
  assert.ok(cues.length > 0)
  for (const cue of cues) {
    assert.ok(cue.start >= end && cue.end > cue.start && cue.end <= duration)
    assert.ok(cue.text.trim().length > 0)
    end = cue.end
  }
})

test('Caption import handles WebVTT, SRT, mixed line endings and out-of-range cues', () => {
  assert.deepEqual(parseCaptions('WEBVTT\n\n00:01.200 --> 00:02.700 position:50%\n<b>First</b>\nline', 2), [
    { start: 1.2, end: 2, text: 'First line' },
  ])
  assert.deepEqual(
    parseCaptions(
      '1\r\n00:00:00,122 --> 00:00:01,002\r\nHi!\r\n\r\n2\r\n00:02:00,000 --> 00:03:01,002\r\nLate',
      3,
    ),
    [{ start: 0.122, end: 1.002, text: 'Hi!' }],
  )
  assert.deepEqual(parseCaptions('no times', 8), [])
  assert.equal(formatTime(3812.7), '01:03:32')
})
