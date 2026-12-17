import { memo, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { FileText, Upload, ZoomIn, ZoomOut } from 'lucide-react'
import { formatTime, parseCaptions, type Cue } from '../analysis/captions'
import { clamp, simulatedScore } from '../analysis/signals'
import { type Clip } from '../analysis/clip'
import { PitchLines } from './Voice'
import { TimelineIcon } from './Glyphs'

type View = { clip: Clip; voiceOnly: boolean; start: number; span: number; width: number }

function tickLabel(time: number, span: number) {
  if (span >= 10) return formatTime(Math.round(time))
  const units = Math.round(time * 10)
  return formatTime(units / 10) + '.' + (units % 10)
}

function tickMarks({ start, span, width, clip }: View) {
  const interval =
    [1, 2, 5, 10, 15, 20, 30, 60, 120, 300, 600, 1200, 1800, 3600].find(
      (n) => n >= span / (width / (width > 690 ? 82 : 66)),
    ) ?? 7200
  const ticks = [start]
  for (
    let t = Math.ceil(start / interval) * interval;
    t <= Math.min(start + span, clip.duration);
    t += interval
  ) {
    if (
      ((t - start) * width) / span > 56 &&
      ((start + span - t) * width) / span > 56 &&
      (span < 10 || (t !== Math.round(start) && t !== Math.round(start + span)))
    )
      ticks.push(t)
  }
  ticks.push(start + span)
  return ticks
}

const Tracks = memo(function Tracks(view: View) {
  const { clip, start, span, width, voiceOnly } = view
  const wave = clip.audio.envelope
  const n = Math.max(24, Math.floor(width / 3.25))
  const path: string[] = []
  const count = Math.ceil(width / 2)
  if (!voiceOnly)
    for (let i = 0; i <= count; i++) {
      const v = simulatedScore(start + (span * i) / count, clip.duration)
      path.push((i ? 'L' : 'M') + ((i * width) / count).toFixed(2) + ',' + (100 - v * 0.93).toFixed(2))
    }
  const curve = path.join(' ')
  const activity: string[] = []
  for (let i = 0; i < n; i++) {
    const index = (wave.length * (start + (span * i) / n)) / clip.duration
    const length = (wave.length * span) / n / clip.duration
    const values = wave.slice(Math.floor(index), Math.max(Math.floor(index) + 1, Math.floor(index + length)))
    const strength = values.length ? values.reduce((p, v) => p + v * v, 0) / values.length / 10000 : 0
    const height = Math.max(1, Math.pow(strength, 0.73) * 42)
    activity.push(
      `M${(((i + 0.5) * width) / n).toFixed(1)},${(50 - height).toFixed(1)}v${(2 * height).toFixed(1)}`,
    )
  }
  return (
    <>
      {tickMarks(view).map((t) => (
        <div className="tick" key={t} style={{ left: ((t - start) * 100) / span + '%' }}>
          <span>{tickLabel(t, span)}</span>
        </div>
      ))}
      <svg className="curve" viewBox={`0 0 ${width} 100`} aria-hidden="true" preserveAspectRatio="none">
        {voiceOnly ? (
          <PitchLines
            clip={clip}
            start={start}
            span={span}
            width={width}
            y={(hz) =>
              50 -
              ((hz - (clip.voice.min + clip.voice.max) / 2) * 84) /
                Math.max(1, clip.voice.max - clip.voice.min)
            }
          />
        ) : (
          <>
            <defs>
              <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#fab451" stopOpacity=".24" />
                <stop offset="1" stopColor="#fab451" stopOpacity=".008" />
              </linearGradient>
            </defs>
            <path d={curve + ` L${width},100 L0,100 Z`} fill="url(#fill)" />
            <path
              d={curve}
              fill="none"
              stroke="#ffbf5d"
              strokeWidth="2"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}
      </svg>
      <svg className="wave" viewBox={`0 0 ${width} 100`} aria-hidden="true" preserveAspectRatio="none">
        <path
          d={activity.join('')}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </>
  )
})

type TimelineProps = {
  voiceOnly: boolean
  clip: Clip
  time: number
  seek: (seconds: number) => void
  transcript: boolean
  setTranscript: (transcript: boolean) => void
  active?: Cue
  setCues: (cues: Cue[]) => void
}

function Transcript({ clip, seek, active, setCues }: TimelineProps) {
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('.is-active')
    const box = list.current
    if (row && box) box.scrollTop = row.offsetTop - (box.clientHeight - row.offsetHeight) / 2
  }, [active])
  async function importFile(file: File) {
    try {
      const cues = parseCaptions(await file.text(), clip.duration)
      if (cues.length === 0) throw Error()
      setCues(cues)
      setError('')
    } catch {
      setError('No matching captions found. Choose an SRT or WebVTT file timed to this recording.')
    }
  }
  return (
    <div ref={list} className="transcript">
      {!clip.cues.length && (
        <div className="no-cues">
          <p>Add timed captions to jump to a line in your recording.</p>
          <button className="secondary" onClick={() => input.current?.click()}>
            <Upload /> Import SRT or VTT
          </button>
          <input
            type="file"
            accept=".srt,.vtt"
            hidden
            ref={input}
            onChange={(e) => {
              if (e.target.files?.length) void importFile(e.target.files[0])
              e.target.value = ''
            }}
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
      {clip.cues.map((row, i) => (
        <button
          key={i}
          className={'line' + (active === row ? ' is-active' : '')}
          onClick={() => seek(row.start)}
        >
          <time>{formatTime(row.start)}</time>
          <span>{row.text}</span>
        </button>
      ))}
    </div>
  )
}

export function Timeline(props: TimelineProps) {
  const { clip, time, seek, transcript, setTranscript, voiceOnly } = props
  const [zoom, setZoom] = useState(0)
  const chart = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(900)
  const [hover, setHover] = useState<number | null>(null)
  const [anchor, setAnchor] = useState(time)
  const [dragging, setDragging] = useState(false)
  const span = clip.duration / 2 ** zoom
  const start = clamp(anchor - span / 2, 0, clip.duration - span)
  const maxZoom = Math.max(0, Math.min(5, Math.log2(clip.duration / 2)))
  const position = clamp((time - start) / span, 0, 1)

  useEffect(() => {
    if (!dragging && zoom && (time < start || time > start + span)) setAnchor(time)
  }, [time, start, span, zoom, dragging])
  useLayoutEffect(() => {
    if (!chart.current) return
    const observer = new ResizeObserver((entries) =>
      setWidth(Math.max(10, Math.round(entries[0].contentRect.width))),
    )
    observer.observe(chart.current)
    return () => observer.disconnect()
  }, [transcript])

  function pointer(e: PointerEvent, moving = false) {
    const rect = e.currentTarget.getBoundingClientRect()
    const at = clamp((e.clientX - rect.left) / rect.width, 0, 1)
    setHover(at)
    if (moving || e.currentTarget.hasPointerCapture(e.pointerId)) seek(start + span * at)
  }
  function changeZoom(value: number) {
    setAnchor(time)
    setZoom(clamp(value, 0, maxZoom))
  }
  return (
    <section
      className={'timeline panel' + (voiceOnly ? ' voice-timeline' : '')}
      aria-label={voiceOnly ? 'Audio timeline' : 'Video timeline'}
    >
      <div className="timeline-header">
        <div role="group" aria-label="Timeline view" className="tabs">
          <button aria-pressed={!transcript} onClick={() => setTranscript(false)}>
            <TimelineIcon />
            Signal timeline
          </button>
          <button aria-pressed={transcript} onClick={() => setTranscript(true)}>
            <FileText />
            Transcript
          </button>
        </div>
        {!transcript && maxZoom > 0 && (
          <div className="zoom">
            <button
              className="icon-button"
              aria-label="Zoom out"
              disabled={zoom === 0}
              onClick={() => changeZoom(zoom - 0.5)}
            >
              <ZoomOut />
            </button>
            <input
              type="range"
              aria-label="Timeline zoom"
              className="range"
              min={0}
              max={maxZoom}
              step="any"
              value={zoom}
              aria-valuetext={(2 ** zoom).toFixed(1) + ' times'}
              onChange={(e) => changeZoom(+e.target.value)}
              onDoubleClick={() => changeZoom(0)}
            />
            <button
              className="icon-button"
              aria-label="Zoom in"
              disabled={zoom === maxZoom}
              onClick={() => changeZoom(zoom + 0.5)}
            >
              <ZoomIn />
            </button>
          </div>
        )}
      </div>
      {transcript ? (
        <Transcript {...props} />
      ) : (
        <div className="timeline-body">
          <div className="track-names">
            <span>{voiceOnly ? 'Pitch' : 'Deception index'}</span>
            <span>{voiceOnly ? 'Waveform' : clip.audio.envelope.length ? 'Voice activity' : 'No audio'}</span>
          </div>
          <div
            ref={chart}
            className="plot"
            role="slider"
            tabIndex={0}
            aria-label="Timeline position"
            aria-valuemin={0}
            aria-valuemax={clip.duration}
            aria-valuenow={time}
            aria-valuetext={formatTime(time)}
            onKeyDown={(e) => {
              if (e.key === 'Home' || e.key === 'End') {
                e.preventDefault()
                seek(e.key === 'Home' ? 0 : clip.duration)
              }
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              setDragging(true)
              pointer(e, true)
            }}
            onPointerMove={(e) => pointer(e)}
            onLostPointerCapture={() => {
              setDragging(false)
              setHover(null)
            }}
            onPointerLeave={() => setHover(null)}
          >
            <Tracks voiceOnly={voiceOnly} start={start} span={span} width={width} clip={clip} />
            <div className="playhead" style={{ left: position * 100 + '%' }} />
            {hover !== null && (
              <div className="hover-line" style={{ left: hover * 100 + '%' }}>
                <span>{tickLabel(start + span * hover, span)}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
