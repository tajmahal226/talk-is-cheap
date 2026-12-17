import { asset } from '../assets'
import type { AudioTrack } from './audio'
import type { Cue } from './captions'
import { computeSignals, type FaceTrack } from './signals'

export type Clip = {
  id: string
  title: string
  src: string
  duration: number
  demo: boolean
  audio: AudioTrack
  faces: FaceTrack
  metrics: ReturnType<typeof computeSignals>
  cues: Cue[]
  initialTime: number
}

export const demos = [
  {
    id: 'guide',
    title: 'Synthetic face and voice',
    duration: 22,
    initialTime: 5.6,
    aspect: 16 / 9,
  },
] as const

export async function loadDemo(demo: (typeof demos)[number]): Promise<Clip> {
  const path = '/demos/' + demo.id
  const get = async (ext: string) => {
    const res = await fetch(asset(path + ext))
    if (!res.ok) throw new Error('Cannot load demo data')
    return res
  }
  const [data, audio, cues] = await Promise.all([
    get('.bin').then((r) => r.arrayBuffer()),
    get('.json').then((r) => r.json() as Promise<AudioTrack>),
    get('.cues.json').then((r) => r.json() as Promise<Cue[]>),
  ])
  const faces = { data: new Int16Array(data), fps: 15, aspect: demo.aspect }
  return {
    ...demo,
    src: asset(path + '.mp4'),
    faces,
    audio,
    demo: true,
    cues,
    metrics: computeSignals(faces, audio),
  }
}
