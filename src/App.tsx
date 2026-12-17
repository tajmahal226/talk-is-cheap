import { asset } from './assets'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, CircleHelp, Download, Upload, Check, LoaderCircle } from 'lucide-react'
import { type Clip, loadDemo, demos } from './analysis/clip'
import { clamp, simulatedScore, stride } from './analysis/signals'
import { type Cue, formatTime } from './analysis/captions'
import { HelpDialog, ReportDialog, UploadDialog, type DialogName } from './components/Dialogs'
import { Player } from './components/Player'
import { Popover } from './components/Popover'
import { Insights } from './components/Insights'
import { Timeline } from './components/Timeline'

type Open = (name: DialogName) => void
const Header = memo(function Header({ open }: { open: Open }) {
  return (
    <header className="topbar">
      <div className="container">
        <div className="brand">
          <img src={asset('/talk-is-cheap.svg')} alt="" />
          Talk Is Cheap
        </div>
        <div className="product">AI Lie Detector Simulator</div>
        <div className="actions">
          <button className="text-button" aria-label="How it works" onClick={() => open('help')}>
            <CircleHelp />
            <span>How it works</span>
          </button>
          <button className="primary" onClick={() => open('upload')}>
            <Upload /> Upload video
          </button>
        </div>
      </div>
    </header>
  )
})

type ChooserProps = { clip: Clip; local: Clip | null; select: (id: string) => void; open: Open }
const TitleBar = memo(function TitleBar({ clip, local, select, open }: ChooserProps) {
  const [visible, setVisible] = useState(false)
  const clips = local ? [local, ...demos] : demos
  return (
    <div className="titlebar">
      <div className="menu-wrap clips">
        <h1>
          <button
            className="chooser"
            title="Switch video"
            aria-expanded={visible}
            onClick={() => setVisible(!visible)}
          >
            <span>{clip.title}</span> <ChevronDown />
          </button>
        </h1>
        {visible && (
          <Popover close={() => setVisible(false)}>
            <strong>Videos</strong>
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
              <Upload /> Upload video
            </button>
          </Popover>
        )}
      </div>
      {clip.demo && <span className="demo">Demo</span>}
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
export default function App() {
  const [clip, setClip] = useState<Clip | null>(null)
  const [local, setLocal] = useState<Clip | null>(null)
  const [time, setTime] = useState(demos[0].initialTime as number)
  const [transcript, setTranscript] = useState(false)
  const [captions, setCaptions] = useState(false)
  const [dialog, setDialog] = useState<DialogName | null>(null)
  const [failed, setFailed] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const seq = useRef(0)

  const open = useCallback((name: DialogName) => {
    video.current?.pause()
    setDialog(name)
  }, [])
  const help = useCallback(() => open('help'), [open])
  const close = () => setDialog(null)
  const show = useCallback((next: Clip) => {
    seq.current++
    video.current?.pause()
    setClip(next)
    setTime(next.initialTime)
    setTranscript(false)
    setCaptions(false)
    setFailed(false)
    setDialog(null)
  }, [])
  useEffect(() => {
    let live = true
    initial
      .then((first) => {
        if (live && seq.current === 0) show(first)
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
      if (!video.current || !clip) return
      const next = clamp(t, 0, clip.duration)
      video.current.currentTime = next
      setTime(next)
    },
    [clip],
  )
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

  const index = clip ? clamp(Math.round(time * clip.faces.fps), 0, clip.faces.data.length / stride - 1) : 0
  const active = clip?.cues.find((c) => time >= c.start && time < c.end)
  return (
    <>
      <Header open={open} />
      <main className="container">
        {failed && (
          <div className="loading" role="alert">
            Unable to load the video.{' '}
            <button className="secondary" onClick={() => location.reload()}>
              Try again
            </button>
          </div>
        )}
        {!clip && !failed && (
          <div className="loading">
            <LoaderCircle className="spinner" aria-label="Loading video" />
          </div>
        )}
        {clip && (
          <>
            <TitleBar clip={clip} local={local} select={select} open={open} />
            <div className="workspace">
              <Player
                key={clip.id}
                video={video}
                clip={clip}
                time={time}
                index={index}
                seek={seek}
                active={active}
                captions={captions}
                toggleCaptions={toggleCaptions}
                onTime={setTime}
              />
              <Insights
                clip={clip}
                score={Math.round(simulatedScore(time, clip.duration))}
                index={index}
                onHelp={help}
              />
            </div>
            <Timeline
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
      {dialog === 'help' && <HelpDialog close={close} />}
      {dialog === 'upload' && <UploadDialog close={close} accept={accept} />}
      {dialog === 'report' && clip && <ReportDialog clip={clip} close={close} />}
    </>
  )
}
