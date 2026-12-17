import { asset } from '../assets'
import { type AudioTrack, measureRecording, audioSampleRate } from './audio'
import { computeSignals, stride } from './signals'
import { summarizeVoice } from './voice'
import type { Clip } from './clip'

export const isAudioFile = (file: File) =>
  file.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|flac|oga|ogg|opus|weba|aiff?)$/i.test(file.name)

type Progress = (percent: number, label: string) => void

async function decode(file: File, progress: Progress, signal: AbortSignal) {
  const context = new OfflineAudioContext(1, 1, audioSampleRate)
  const bytes = await file.arrayBuffer()
  signal.throwIfAborted()
  const buffer = await context.decodeAudioData(bytes)
  signal.throwIfAborted()
  if (!buffer.duration) throw new Error('Empty recording')
  // Mix channels so speech recorded only on the right is included as well.
  const samples = buffer.getChannelData(0)
  const channels = buffer.numberOfChannels
  if (channels > 1) {
    const data = Array.from({ length: channels }, (_, i) => buffer.getChannelData(i))
    for (let i = 0; i < samples.length; i++) {
      let sum = 0
      for (const channel of data) sum += channel[i]
      samples[i] = sum / channels
    }
  }
  const track = await measureRecording(
    samples,
    (n) => progress(Math.floor(5 + n * 94), 'Measuring pitch'),
    signal,
  )
  return { duration: buffer.duration, track }
}

function waitFor(video: HTMLVideoElement, event: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const listeners = new AbortController()
    const options = { once: true, signal: listeners.signal }
    const timer = window.setTimeout(failed, 20000)
    function clean() {
      window.clearTimeout(timer)
      listeners.abort()
    }
    function failed() {
      clean()
      reject(new Error('This recording could not be decoded. Try a WAV, MP3 or H.264 MP4.'))
    }
    video.addEventListener('error', failed, options)
    video.addEventListener(
      event,
      () => {
        clean()
        resolve()
      },
      options,
    )
    signal.addEventListener('abort', failed, options)
  })
}

async function setup() {
  const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
  const files = await FilesetResolver.forVisionTasks('/vision/wasm')
  files.wasmLoaderPath = asset(files.wasmLoaderPath)
  files.wasmBinaryPath = asset(files.wasmBinaryPath)
  return FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: asset('/vision/face_landmarker.task'), delegate: 'CPU' },
    minFaceDetectionConfidence: 0.4,
    minTrackingConfidence: 0.45,
    runningMode: 'VIDEO',
    numFaces: 1,
  })
}

export async function inspectMedia(
  file: File,
  progress: Progress,
  signal: AbortSignal,
  voiceOnly = false,
): Promise<Clip> {
  const src = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true
  video.preload = 'auto'
  video.playsInline = true
  let model: Awaited<ReturnType<typeof setup>> | undefined
  const base = {
    id: src,
    src,
    demo: false,
    cues: [],
    initialTime: 0,
    title: file.name.replace(/\.[^./]+$/, '') || file.name,
  }
  try {
    // Containers like MP4 and WebM can have sound with no video frames.
    if (!voiceOnly && !isAudioFile(file)) {
      const ready = waitFor(video, 'loadeddata', signal)
      video.src = src
      await ready
    }
    signal.throwIfAborted()
    const { duration, videoWidth, videoHeight } = video
    if (!videoWidth) {
      progress(4, 'Reading audio')
      try {
        const { duration, track } = await decode(file, progress, signal)
        signal.throwIfAborted()
        return { ...base, kind: 'audio', duration, audio: track, voice: summarizeVoice(track.pitch) }
      } catch {
        signal.throwIfAborted()
        throw new Error('Could not read the audio. Try a WAV or MP3 file that plays in this browser.')
      }
    }
    if (!Number.isFinite(duration) || duration <= 0)
      throw new Error('This recording has no readable duration. Try a different file.')
    progress(2, 'Preparing video')
    // Unsupported or absent sound must not prevent video review.
    const sound: Promise<AudioTrack> = decode(file, () => {}, signal)
      .then(({ track }) => track)
      .catch(() => ({ envelope: [], pitch: [] }))
    try {
      model = await setup()
    } catch {
      throw new Error('Face tracking could not start. Try a browser with WebAssembly and reload the app.')
    }
    signal.throwIfAborted()
    progress(6, 'Tracking face and voice')
    // A single small analysis surface bounds memory even for high-resolution recordings.
    const aspect = videoWidth / videoHeight
    const canvas = document.createElement('canvas')
    canvas.width = Math.min(720, videoWidth)
    canvas.height = Math.round(canvas.width / aspect)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const fps = Math.min(12, 2400 / duration)
    const count = Math.ceil(duration * fps)
    const data = new Int16Array(count * stride)
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted()
      const seconds = i / fps
      if (i > 0) {
        const next = waitFor(video, 'seeked', signal)
        video.currentTime = seconds
        await next
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      const landmarks = model.detectForVideo(canvas, Math.round(seconds * 1000)).faceLandmarks[0]
      landmarks?.forEach(({ x, y, z }, idx) => {
        const p = i * stride + idx * 3
        data[p] = Math.round(x * 10000)
        data[p + 1] = Math.round(y * 10000)
        data[p + 2] = Math.round(z * 10000)
      })
      progress(Math.floor(6 + ((i + 1) * 93) / count), 'Tracking face and voice')
    }
    const audio = await sound
    signal.throwIfAborted()
    const faces = { data, aspect, fps }
    return {
      ...base,
      kind: 'video',
      duration,
      faces,
      audio,
      voice: summarizeVoice(audio.pitch),
      metrics: computeSignals(faces, audio),
    }
  } catch (e) {
    URL.revokeObjectURL(src)
    throw e
  } finally {
    model?.close()
    video.removeAttribute('src')
    video.load()
  }
}
