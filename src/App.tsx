import { asset } from './assets'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  CircleHelp,
  Download,
  Upload,
  Check,
  LoaderCircle,
  AudioLines,
  Video,
} from 'lucide-react'
import { type Clip, loadDemo, demos } from './analysis/clip'
import { clamp, simulatedScore, stride } from './analysis/signals'
import { type Cue, formatTime } from './analysis/captions'
import { HelpDialog, ReportDialog, UploadDialog, type DialogName } from './components/Dialogs'
import { Player } from './components/Player'
import { Popover } from './components/Popover'
import { Insights } from './components/Insights'
import type { Shift } from './analysis/voice'
import { VoiceInsights } from './components/Voice'
import { Timeline } from './components/Timeline'

type Open = (name: DialogName) => void
const Header = memo(function Header({ open, voiceOnly }: { open: Open; voiceOnly: boolean }) {
  return (
    <header className="topbar">
      <div className="container">
        <img className="brand" src={asset('/brand/logo.svg')} width="674" height="91" alt="Talk Is Cheap" />
        <div className="product">{voiceOnly ? 'Voice analysis' : 'AI Lie Detector Simulator'}</div>
        <div className="actions">
          <button className="text-button" aria-label="How it works" onClick={() => open('help')}>
            <CircleHelp />
            <span>How it works</span>
          </button>
          <button className="primary" aria-label="Upload audio or video" onClick={() => open('upload')}>
            <Upload />
            <span>
              Upload<span className="upload-detail"> audio or video</span>
            </span>
          </button>
        </div>
      </div>
    </header>
  )
})

type ChooserProps = {
  clip: Clip
  local: Clip | null
  select: (id: string) => void
  open: Open
  voiceOnly: boolean
  setVoiceOnly: (value: boolean) => void
}
const TitleBar = memo(function TitleBar({
  clip,
  local,
  select,
  open,
  voiceOnly,
  setVoiceOnly,
}: ChooserProps) {
  const [visible, setVisible] = useState(false)
  const clips = local ? [local, ...demos] : demos
  return (
    <div className="titlebar">
      <div className="menu-wrap clips">
        <h1>
          <button
            className="chooser"
            title="Switch recording"
            aria-expanded={visible}
            onClick={() => setVisible(!visible)}
          >
            <span>{clip.title}</span> <ChevronDown />
          </button>
        </h1>
        {visible && (
          <Popover close={() => setVisible(false)}>
            <strong>Recordings</strong>
            {clips.map((item) => (
              <button
                key={item.id}
                className="menu-item"
                onClick={() => {
                  setVisible(false)
                  select(item.id)
                }}
              >
                {item.id === clip.id ? <Check /> : <span className="icon-space" />}
                <span>{item.title}</span>
                <time>{formatTime(Math.round(item.duration))}</time>
              </button>
            ))}
            <button
              className="menu-item new-clip"
              onClick={() => {
                setVisible(false)
                open('upload')
              }}
            >
              <Upload /> Upload audio or video
            </button>
          </Popover>
        )}
      </div>
      {clip.demo && <span className="demo">Demo</span>}
      {clip.kind === 'video' ? (
        <div className="mode-picker segmented" role="group" aria-label="Analysis mode">
          <button aria-pressed={!voiceOnly} onClick={() => setVoiceOnly(false)}>
            <Video />
            Video
          </button>
          <button
            aria-pressed={voiceOnly}
            onClick={() => setVoiceOnly(true)}
            disabled={!clip.audio.pitch.length}
            title={clip.audio.pitch.length ? 'Focus on voice pitch' : 'No readable audio track'}
          >
            <AudioLines />
            Voice only
          </button>
        </div>
      ) : (
        <span className="audio-label">
          <AudioLines />
          Voice only
        </span>
      )}
      <button
        className="secondary export"
        aria-label="Export report"
        title="Export report"
        onClick={() => open('report')}
      >
        <Download />
        <span>Export report</span>
      </button>
    </div>
  )
})

const initial = loadDemo(demos[0])
const initialVoice = new URLSearchParams(location.search).get('mode') === 'voice'
export default function App() {
  const [clip, setClip] = useState<Clip | null>(null)
  const [local, setLocal] = useState<Clip | null>(null)
  const [time, setTime] = useState(demos[0].initialTime as number)
  const [transcript, setTranscript] = useState(false)
  const [captions, setCaptions] = useState(false)
  const [dialog, setDialog] = useState<DialogName | null>(null)
  const [failed, setFailed] = useState(false)
  const [focusVoice, setFocusVoice] = useState(initialVoice)
  const voiceOnly = clip?.kind === 'audio' || focusVoice
  const media = useRef<HTMLMediaElement>(null)
  const stopAt = useRef<number | null>(null)
  const seq = useRef(0)

  const open = useCallback((name: DialogName) => {
    media.current?.pause()
    setDialog(name)
  }, [])
  const help = useCallback(() => open('help'), [open])
  const close = () => setDialog(null)
  const show = useCallback((next: Clip, voice = false) => {
    seq.current++
    media.current?.pause()
    stopAt.current = null
    setFocusVoice(voice)
    setClip(next)
    setTime(next.initialTime)
    setTranscript(false)
    setCaptions(false)
    setFailed(false)
    setDialog(null)
  }, [])
  useEffect(() => {
    document.title = 'Talk Is Cheap • ' + (voiceOnly ? 'Voice analysis' : 'AI Lie Detector Simulator')
  }, [voiceOnly])
  useEffect(() => {
    let live = true
    initial
      .then((first) => {
        if (live && seq.current === 0) show(first, initialVoice)
      })
      .catch(() => {
        if (live) setFailed(true)
      })
    return () => {
      live = false
    }
  }, [show])
  const select = useCallback(
    async (id: string) => {
      if (id === clip?.id) return
      if (local && id === local.id) return show(local)
      const version = ++seq.current
      try {
        const next = await loadDemo(demos.find((d) => d.id === id)!)
        if (seq.current === version) show(next)
      } catch {
        setFailed(true)
      }
    },
    [local, clip?.id, show],
  )
  function accept(next: Clip) {
    if (local) URL.revokeObjectURL(local.src)
    setLocal(next)
    show(next)
  }
  const seek = useCallback(
    (t: number) => {
      if (!media.current || !clip) return
      const next = clamp(t, 0, clip.duration)
      stopAt.current = null
      media.current.currentTime = next
      setTime(next)
    },
    [clip],
  )
  const playShift = useCallback(
    (shift: Shift) => {
      seek(shift.start - 0.45)
      stopAt.current = shift.end + 0.55
      void media.current?.play().catch(() => {
        stopAt.current = null
      })
    },
    [seek],
  )
  const syncTime = useCallback((t: number) => {
    if (stopAt.current !== null && t >= stopAt.current) {
      stopAt.current = null
      media.current?.pause()
    }
    setTime(t)
  }, [])
  function setCues(cues: Cue[]) {
    if (!clip || clip.demo) return
    const changed = { ...clip, cues }
    setClip(changed)
    setLocal(changed)
    setCaptions(true)
  }
  function toggleCaptions() {
    if (!clip?.cues.length) {
      if (document.fullscreenElement) void document.exitFullscreen()
      setTranscript(true)
      requestAnimationFrame(() => document.querySelector('.timeline')?.scrollIntoView({ block: 'nearest' }))
    } else setCaptions(!captions)
  }

  const index =
    clip?.kind === 'video'
      ? clamp(Math.round(time * clip.faces.fps), 0, clip.faces.data.length / stride - 1)
      : 0
  const active = clip?.cues.find((c) => time >= c.start && time < c.end)
  return (
    <>
      <Header open={open} voiceOnly={voiceOnly} />
      <main className="container">
        {failed && (
          <div className="loading" role="alert">
            Unable to load the demo.{' '}
            <button className="secondary" onClick={() => location.reload()}>
              Try again
            </button>
          </div>
        )}
        {!clip && !failed && (
          <div className="loading">
            <LoaderCircle className="spinner" aria-label="Loading recording" />
          </div>
        )}
        {clip && (
          <>
            <TitleBar
              clip={clip}
              local={local}
              select={select}
              open={open}
              voiceOnly={voiceOnly}
              setVoiceOnly={setFocusVoice}
            />
            <div className="workspace">
              <Player
                key={clip.id}
                media={media}
                voiceOnly={voiceOnly}
                onPause={() => {
                  stopAt.current = null
                }}
                clip={clip}
                time={time}
                index={index}
                seek={seek}
                active={active}
                captions={captions}
                toggleCaptions={toggleCaptions}
                onTime={syncTime}
              />
              {clip.kind === 'video' && !voiceOnly ? (
                <Insights
                  clip={clip}
                  score={Math.round(simulatedScore(time, clip.duration))}
                  index={index}
                  onHelp={help}
                />
              ) : (
                <VoiceInsights
                  key={'summary-' + clip.id}
                  clip={clip}
                  time={time}
                  onHelp={help}
                  onReplay={playShift}
                />
              )}
            </div>
            <Timeline
              voiceOnly={voiceOnly}
              key={clip.id}
              clip={clip}
              time={time}
              active={active}
              seek={seek}
              transcript={transcript}
              setTranscript={setTranscript}
              setCues={setCues}
            />
          </>
        )}
      </main>
      {dialog === 'help' && <HelpDialog voiceOnly={voiceOnly} close={close} />}
      {dialog === 'upload' && <UploadDialog close={close} accept={accept} />}
      {dialog === 'report' && clip && <ReportDialog voiceOnly={voiceOnly} clip={clip} close={close} />}
    </>
  )
}
