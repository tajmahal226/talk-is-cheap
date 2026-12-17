// Recompute the audio track with the exact same measurements used for local files.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { measureAudio, audioSampleRate } from '../src/analysis/audio.ts'

const path = 'public/demos/guide'
const pcm = execFileSync(
  'ffmpeg',
  [
    '-loglevel', 'error', '-i', path + '.mp4',
    '-ac', '1', '-ar', String(audioSampleRate), '-f', 'f32le', '-',
  ],
  { maxBuffer: 10_000_000 },
)
const data = measureAudio(new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4))
writeFileSync(path + '.json', JSON.stringify(data))
