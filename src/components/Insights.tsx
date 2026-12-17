import { memo } from 'react'
import { Eye, EyeClosed, Info, Scan } from 'lucide-react'
import type { VideoClip } from '../analysis/clip'
import { level, signals, type Reading } from '../analysis/signals'
import { FaceGraphic } from './FaceGraphics'
import { Waveform } from './Glyphs'

const icons = { pitch: Waveform, gaze: Eye, blink: EyeClosed, motion: Scan }
function Sparkline({ trace, index, fps }: { trace: Reading[]; index: number; fps: number }) {
  const history = Math.max(2, Math.round(fps * 5))
  const start = Math.max(0, index - history)
  const data = trace.slice(start, start + history + 1)
  const values = data.filter((v) => v != null)
  const sorted = [...values].sort((a, b) => a - b)
  const max = sorted[Math.floor(sorted.length * 0.95)],
    min = sorted[Math.floor(sorted.length * 0.05)]
  const range = max - min || 1
  const x = (i: number) => 3 + (i * 171) / Math.max(1, data.length - 1)
  const y = (p: number) => Math.max(3, Math.min(23, 13 - ((p - (max + min) / 2) / range) * 14))
  const path: string[] = []
  let last = -1
  const current = data[index - start]
  for (let i = 0; i < data.length; i++) {
    const v = data[i]
    if (v === null) continue
    path.push((last < 0 || i - last > fps * 0.8 ? 'M' : 'L') + x(i).toFixed(1) + ' ' + y(v).toFixed(1))
    last = i
  }
  return (
    <svg className="spark" viewBox="0 0 180 26" preserveAspectRatio="none" aria-hidden="true">
      <path
        d={path.join(' ')}
        stroke="currentColor"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {current != null && <circle cx={x(index - start)} cy={y(current)} r="3.15" fill="currentColor" />}
      {last < 0 && <path d="M0 13h175" stroke="currentColor" opacity=".4" strokeDasharray="2 4" />}
    </svg>
  )
}

export const Insights = memo(function Insights({
  clip,
  index,
  score,
  onHelp,
}: {
  clip: VideoClip
  index: number
  score: number
  onHelp: () => void
}) {
  return (
    <section className="insights panel" aria-label="Analysis">
      <div className="score-block">
        <div className="score-copy">
          <h2>
            Deception index
            <button
              type="button"
              className="info icon-button"
              aria-label="About the simulated score"
              title="About the simulated score"
              onClick={onHelp}
            >
              <Info />
            </button>
          </h2>
          <div className="score">
            <strong>{score}%</strong>
            <span>{level(score)}</span>
          </div>
          <div className="meter" aria-hidden="true">
            <div style={{ width: score + '%' }} />
          </div>
          <div className="simulated">Simulated score</div>
        </div>
        <FaceGraphic track={clip.faces} index={index} />
      </div>
      <div className="breakdown">
        <h2>Signal breakdown</h2>
        {signals.map(({ id, name, unit, color, decimals }) => {
          const Icon = icons[id],
            v = clip.metrics.readings[id][index]
          return (
            <div className="signal-row" key={id} style={{ color }}>
              <div className="signal-name">
                <Icon aria-hidden="true" />
                <span>{name}</span>
              </div>
              <Sparkline trace={clip.metrics.traces[id]} index={index} fps={clip.faces.fps} />
              <span className="number">{v == null ? '—' : v.toFixed(decimals) + unit}</span>
            </div>
          )
        })}
      </div>
    </section>
  )
})
