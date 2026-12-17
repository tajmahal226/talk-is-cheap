import { asset } from '../assets'
import { type AudioTrack, measureAudio, audioSampleRate } from './audio'
import { computeSignals, stride } from './signals'
import type { Clip } from './clip'

async function getAudio(file: File, signal: AbortSignal): Promise<AudioTrack> {
  try {
    const context = new OfflineAudioContext(1, 1, audioSampleRate)
    const audio = await context.decodeAudioData(await file.arrayBuffer())
    signal.throwIfAborted()
    return measureAudio(audio.getChannelData(0))
  } catch {
    // A silent clip or unsupported audio codec can still have a visual track.
    return { envelope: [], pitch: [] }
  }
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
      reject(new Error('This video could not be decoded. Try an H.264 MP4 or WebM file.'))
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

export async function inspectVideo(
  file: File,
  progress: (n: number) => void,
  signal: AbortSignal,
): Promise<Clip> {
  const src = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true
  video.preload = 'auto'
  video.playsInline = true
  let model: Awaited<ReturnType<typeof setup>> | undefined
  try {
    const ready = waitFor(video, 'loadeddata', signal)
    video.src = src
    await ready
    const { duration, videoWidth, videoHeight } = video
    if (!Number.isFinite(duration) || duration <= 0 || !videoWidth)
      throw new Error('This file has no readable video track. Try a different recording.')
    signal.throwIfAborted()
    progress(2)
    const sound = getAudio(file, signal)
    try {
      model = await setup()
    } catch {
      throw new Error('Face tracking could not start. Try a browser with WebAssembly and reload the app.')
    }
    signal.throwIfAborted()
    progress(6)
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
      progress(Math.floor(6 + ((i + 1) * 93) / count))
    }
    const audio = await sound
    signal.throwIfAborted()
    const faces = { data, aspect, fps }
    return {
      id: src,
      src,
      duration,
      faces,
      audio,
      demo: false,
      cues: [],
      initialTime: 0,
      title: file.name.replace(/\.[^./]+$/, '') || file.name,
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
