import { useMemo, useState, type PointerEvent } from 'react'
import { ArrowDownRight, ArrowUpRight, AudioLines, Info, Play } from 'lucide-react'
import type { Clip } from '../analysis/clip'
import { formatTime } from '../analysis/captions'
import { clamp } from '../analysis/signals'
import { atTime, pitchSeries, semitones, signed, type Shift, type Voice } from '../analysis/voice'

type ChartProps = {
  clip: Clip
  time: number
  seek: (time: number) => void
}

function fineTime(seconds: number) {
  const n = Math.round(seconds * 100)
  return formatTime(n / 100) + '.' + String(n % 100).padStart(2, '0')
}

export function PitchLines({
  clip,
  start,
  span,
  width,
  y,
  fill,
}: {
  clip: Clip
  start: number
  span: number
  width: number
  y: (hz: number) => number
  fill?: boolean
}) {
  const { line, area } = useMemo(() => {
    const runs = pitchSeries(clip.audio.pitch, start, span, width)
    let line = '',
      area = ''
    for (const run of runs) {
      const x = (i: number) => (run[i].x * width).toFixed(2)
      const path = run.map((p, i) => (i ? 'L' : 'M') + x(i) + ',' + y(p.hz).toFixed(2)).join('')
      line += run.length > 1 ? path : path + 'h0.01'
      if (fill) area += path + 'L' + x(run.length - 1) + ',100L' + x(0) + ',100Z'
    }
    return { line, area }
  }, [clip.audio.pitch, start, span, width, y, fill])
  return (
    <>
      {fill && (
        <>
          <defs>
            <linearGradient id="pitch-gradient" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
              <stop offset="0" stopColor="#5af1d6" stopOpacity=".32" />
              <stop offset="1" stopColor="#5af1d6" stopOpacity=".015" />
            </linearGradient>
          </defs>
          <path d={area} fill="url(#pitch-gradient)" />
        </>
      )}
      <path
        d={line}
        stroke="var(--mint)"
        strokeWidth={fill ? 2.6 : 2}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        vectorEffect="non-scaling-stroke"
      />
    </>
  )
}

function pitchScale({ min, max, median }: Voice, relative: boolean) {
  const convert = (n: number) => (relative && median ? semitones(n, median) : n)
  const bottom = convert(min),
    top = convert(max)
  const step =
    [1, 2, 3, 4, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 125].find(
      (n) => n >= (relative ? 1 : 5) && n * 3 >= top - bottom,
    ) ?? 125
  const center = Math.round((top + bottom) / 2 / step) * step
  const lower = Math.max(relative ? -Infinity : 0, center - 2 * step)
  const upper = lower + step * 4
  const y = (hz: number) => ((upper - convert(hz)) / (4 * step)) * 100
  return { y, labels: [upper, upper - step, upper - step * 2, lower + step, lower] }
}

export function PitchChart({ clip, time, seek }: ChartProps) {
  const [relative, setRelative] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const [dragStart, setDragStart] = useState<number | null>(null)
  const { voice, audio, duration } = clip
  const segment = Math.floor(time / 8) * 8
  // Include a short tail in the preceding window to avoid a final page of silence.
  const start = dragStart ?? (duration - segment < 2 ? Math.max(0, segment - 8) : segment)
  const span = duration - start < 10 ? duration - start : 8
  const { y, labels } = useMemo(() => pitchScale(voice, relative), [voice, relative])
  const hz = atTime(audio.pitch, time)
  const value = (n: number) => (relative ? signed(semitones(n, voice.median)) + ' st' : n + ' Hz')
  const hoverTime = start + span * (hover ?? 0)
  const hoverHz = atTime(audio.pitch, hoverTime)
  function pointer(e: PointerEvent<HTMLDivElement>, dragging = false) {
    const rect = e.currentTarget.getBoundingClientRect()
    const p = clamp((e.clientX - rect.left) / rect.width, 0, 1)
    setHover(p)
    if (dragging || e.currentTarget.hasPointerCapture(e.pointerId)) seek(start + span * p)
  }
  return (
    <section className="pitch-chart" aria-label="Pitch contour">
      <header>
        <h2>
          <AudioLines />
          Pitch contour
        </h2>
        {!!voice.median && <span className="median-key">Median</span>}
        {!!voice.median && (
          <div className="segmented unit-choice" role="group" aria-label="Pitch units">
            <button aria-pressed={!relative} onClick={() => setRelative(false)}>
              Hz
            </button>
            <button
              title="Semitones from median"
              aria-label="Semitones"
              aria-pressed={relative}
              onClick={() => setRelative(true)}
            >
              st
            </button>
          </div>
        )}
      </header>
      {voice.median ? (
        <div
          className="pitch-plot"
          role="slider"
          tabIndex={0}
          aria-label="Pitch chart position"
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={time}
          aria-valuetext={fineTime(time) + (hz ? ', ' + value(hz) : ', no clear pitch')}
          onKeyDown={(e) => {
            const targets: Record<string, number> = {
              Home: 0,
              End: duration,
              ArrowLeft: time - 0.05,
              ArrowRight: time + 0.05,
            }
            if (Object.hasOwn(targets, e.key)) {
              e.stopPropagation()
              e.preventDefault()
              seek(targets[e.key])
            }
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            setDragStart(start)
            pointer(e, true)
          }}
          onPointerMove={(e) => pointer(e)}
          onLostPointerCapture={() => {
            setDragStart(null)
            setHover(null)
          }}
          onPointerLeave={() => setHover(null)}
        >
          {labels.map((n, i) => (
            <div className="pitch-guide" key={i} style={{ top: i * 25 + '%' }}>
              <span>
                {relative && n > 0 ? '+' : ''}
                {n}
              </span>
            </div>
          ))}
          {[0, 1, 2, 3, 4].map((i) => {
            const tick = start + (span * i) / 4
            return (
              <div className={'pitch-tick tick-' + i} key={i} style={{ left: i * 25 + '%' }}>
                <span>{Number.isInteger(tick) ? formatTime(tick) : fineTime(tick)}</span>
              </div>
            )
          })}
          <div className="median-line" style={{ top: y(voice.median) + '%' }} />
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
            <PitchLines clip={clip} span={span} start={start} width={1000} y={y} fill />
          </svg>
          <div className="pitch-cursor" style={{ left: ((time - start) / span) * 100 + '%' }}>
            {!!hz && <span style={{ top: y(hz) + '%' }} />}
          </div>
          {hover !== null && (
            <div className="pitch-hover" style={{ left: hover * 100 + '%' }}>
              <span
                style={{
                  transform: hover < 0.25 ? 'none' : hover > 0.75 ? 'translateX(-100%)' : 'translateX(-50%)',
                }}
              >
                {fineTime(hoverTime)} · {hoverHz ? value(hoverHz) : '—'}
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="pitch-empty">
          <AudioLines />
          <h3>No stable pitch detected</h3>
          <p>Try a recording with one clear voice.</p>
        </div>
      )}
    </section>
  )
}

type InsightProps = {
  clip: Clip
  time: number
  onReplay: (shift: Shift) => void
  onHelp: () => void
}

export function VoiceInsights({ clip, time, onReplay, onHelp }: InsightProps) {
  const { median, low, high, shifts } = clip.voice
  const hz = atTime(clip.audio.pitch, time)
  const [limit, setLimit] = useState(100)
  const difference = hz ? semitones(hz, median) : 0
  return (
    <section className="panel voice-insights" aria-label="Voice measurements">
      <div className="pitch-summary">
        <div className="live-pitch">
          <h2>
            Current pitch{' '}
            <button className="icon-button info" aria-label="About pitch shifts" onClick={onHelp}>
              <Info />
            </button>
          </h2>
          <div className="hz-reading">
            {hz || '—'} <span>Hz</span>
          </div>
          <span className="pitch-diff">
            {hz ? signed(difference) + ' st from median' : 'No clear pitch here'}
          </span>
        </div>
        <dl>
          <div>
            <dt>Median pitch</dt>
            <dd>{median ? Math.round(median) + ' Hz' : '—'}</dd>
          </div>
          <div>
            <dt>Typical range</dt>
            <dd>{median ? Math.round(low) + '–' + Math.round(high) + ' Hz' : '—'}</dd>
          </div>
        </dl>
      </div>
      <div className="shift-head">
        <h2>
          Pitch shifts <span>{shifts.length}</span>
        </h2>
        {!!shifts.length && <span>Select to replay</span>}
      </div>
      <div className="shift-list">
        {shifts.slice(0, limit).map((shift) => {
          const up = shift.delta > 0
          const Arrow = up ? ArrowUpRight : ArrowDownRight
          return (
            <button
              className={'shift ' + (up ? 'rise' : 'fall')}
              key={shift.end}
              aria-current={time >= shift.start && time < shift.end + 0.05}
              onClick={() => onReplay(shift)}
              aria-label={
                'Replay ' +
                (up ? 'rise' : 'fall') +
                ' at ' +
                fineTime(shift.start) +
                ', ' +
                shift.from +
                ' to ' +
                shift.to +
                ' Hz, ' +
                signed(shift.delta) +
                ' semitones'
              }
            >
              <Play fill="currentColor" />
              <time>{fineTime(shift.start)}</time>
              <span className="shift-hz">
                {shift.from} → {shift.to} Hz
              </span>
              <span className="shift-change">
                <Arrow />
                {signed(shift.delta)} st
              </span>
            </button>
          )
        })}
        {shifts.length > limit && (
          <button className="more-shifts" onClick={() => setLimit(limit + 100)}>
            Show more shifts
          </button>
        )}
        {!shifts.length && (
          <p className="no-shifts">
            {median
              ? 'No shifts of two semitones or more within 0.6 seconds.'
              : 'A clear stretch of pitched sound is needed to measure a shift.'}
          </p>
        )}
      </div>
    </section>
  )
}
