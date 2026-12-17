import { guideAsset } from '../assets'
import {
  type RefObject,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import {
  Check,
  ChevronDown,
  Layers,
  Maximize,
  Minimize,
  Pause,
  Play,
  Volume1,
  Volume2,
  VolumeX,
  RotateCcw,
} from 'lucide-react'
import { formatTime, type Cue } from '../analysis/captions'
import { clamp, frameAt } from '../analysis/signals'
import { type Clip } from '../analysis/clip'
import { PitchChart } from './Voice'
import { FaceGraphic, type Layers as OverlayLayers } from './FaceGraphics'
import { FiveSeconds } from './Glyphs'
import { Popover } from './Popover'

type Props = {
  clip: Clip
  time: number
  index: number
  active?: Cue
  captions: boolean
  media: RefObject<HTMLMediaElement | null>
  voiceOnly: boolean
  onPause: () => void
  onTime: (t: number) => void
  seek: (seconds: number) => void
  toggleCaptions: () => void
}

export function Player({
  clip,
  time,
  index,
  active,
  media,
  voiceOnly,
  onPause,
  onTime,
  seek,
  captions,
  toggleCaptions,
}: Props) {
  const root = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(false)
  const [fullscreen, setFull] = useState(false)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [layers, setLayers] = useState<OverlayLayers>({
    mesh: true,
    frame: true,
    status: true,
  })
  const [menu, setMenu] = useState<'layers' | 'speed' | null>(null)
  const [failed, setFailed] = useState(false)
  const tracked = clip.kind === 'video' && !voiceOnly && !!frameAt(clip.faces, index)
  const end = time >= clip.duration - 0.03
  const cover = clip.demo && !fullscreen

  useEffect(() => {
    const el = media.current!
    let raf: number
    const sync = () => {
      if (!el.seeking) onTime(clamp(el.currentTime, 0, clip.duration))
      if (!el.paused) raf = requestAnimationFrame(sync)
    }
    const start = () => {
      setPlaying(true)
      cancelAnimationFrame(raf)
      sync()
    }
    const stop = () => {
      setPlaying(false)
      cancelAnimationFrame(raf)
      if (!el.seeking) onTime(clamp(el.currentTime, 0, clip.duration))
    }
    el.addEventListener('play', start)
    el.addEventListener('pause', stop)
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('play', start)
      el.removeEventListener('pause', stop)
    }
  }, [media, onTime, clip.duration])

  useEffect(() => {
    const change = () => setFull(document.fullscreenElement === root.current)
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])

  function togglePlay() {
    const el = media.current!
    if (menu) {
      setMenu(null)
      return
    }
    if (el.paused) {
      if (el.ended || el.currentTime >= clip.duration - 0.03) seek(0)
      el.play().catch((e) => {
        if (e.name !== 'AbortError') setFailed(true)
      })
    } else el.pause()
  }

  function changeVolume(amount: number) {
    const el = media.current!
    el.volume = amount
    setVolume(amount)
    el.muted = amount === 0
    setMuted(el.muted)
  }

  function toggleSound() {
    const el = media.current!
    if (!el.volume) changeVolume(1)
    else {
      el.muted = !el.muted
      setMuted(el.muted)
    }
  }

  async function expand() {
    const el = root.current!
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (fullscreen) setFull(false)
    else if (el.requestFullscreen) {
      try {
        await el.requestFullscreen()
      } catch {
        setFull(true)
      }
    } else setFull(true)
  }

  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        document.querySelector('dialog[open]') ||
        (e.target as HTMLElement)?.matches('input, textarea, select') ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey
      )
        return
      if (e.key === 'Escape' && fullscreen && !document.fullscreenElement) setFull(false)
      if (e.code === 'Space' && !(e.target as HTMLElement)?.closest('button')) {
        e.preventDefault()
        togglePlay()
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        seek(media.current!.currentTime + (e.key === 'ArrowLeft' ? -5 : 5))
      }
      if (e.key.toLowerCase() === 'm') toggleSound()
      if (e.key.toLowerCase() === 'f') void expand()
    }
    document.addEventListener('keydown', keys)
    return () => document.removeEventListener('keydown', keys)
  }, [fullscreen, seek, menu])

  const Sound = muted || !volume ? VolumeX : volume < 0.5 ? Volume1 : Volume2
  const playTitle = playing ? 'Pause' : end ? 'Replay' : 'Play'
  const PlayIcon = playing ? Pause : end ? RotateCcw : Play
  const showMenu = (which: typeof menu) => setMenu(menu === which ? null : which)
  const label = muted ? 'Unmute' : 'Mute'
  const bind = useCallback(
    (el: HTMLMediaElement | null) => {
      media.current = el
    },
    [media],
  )
  const playback = {
    ref: bind,
    src: clip.src,
    preload: 'auto',
    onLoadedMetadata: (e: SyntheticEvent<HTMLMediaElement>) => {
      if (clip.initialTime) e.currentTarget.currentTime = clip.initialTime
    },
    onSeeked: (e: SyntheticEvent<HTMLMediaElement>) =>
      onTime(clamp(e.currentTarget.currentTime, 0, clip.duration)),
    onError: () => setFailed(true),
    onEnded: () => onTime(clip.duration),
    onPause,
    'aria-label': clip.title,
  }
  return (
    <div
      ref={root}
      className={'player panel' + (fullscreen ? ' fullscreen' : '') + (voiceOnly ? ' voice-mode' : '')}
    >
      {clip.kind === 'audio' ? (
        <audio {...playback} />
      ) : (
        <video
          {...playback}
          playsInline
          style={{ objectFit: cover ? 'cover' : 'contain' }}
          poster={clip.demo ? guideAsset('/demos/' + clip.id + '.jpg') : undefined}
          onClick={togglePlay}
        />
      )}
      {voiceOnly || clip.kind === 'audio' ? (
        <PitchChart clip={clip} time={time} seek={seek} />
      ) : (
        <>
          <FaceGraphic track={clip.faces} index={index} layers={layers} cover={cover} />
          {layers.status && !failed && (
            <div className="tracking video-chip">
              <span className={tracked ? 'tracked' : ''} />
              {clip.demo ? 'Synthetic face' : tracked ? 'Face tracked' : 'No face detected'}
            </div>
          )}
          <div className="overlay-menu menu-wrap">
            <button
              className="video-chip"
              aria-label="Tracking overlays"
              title="Tracking overlays"
              aria-expanded={menu === 'layers'}
              onClick={() => showMenu('layers')}
            >
              <Layers />
              <ChevronDown />
            </button>
            {menu === 'layers' && (
              <Popover close={() => setMenu(null)}>
                <strong>Tracking overlays</strong>
                {(
                  [
                    ['mesh', 'Face mesh'],
                    ['frame', 'Tracking frame'],
                    ['status', 'Tracking status'],
                  ] as const
                ).map(([id, text]) => (
                  <button
                    key={id}
                    className="menu-item"
                    aria-pressed={layers[id]}
                    onClick={() => setLayers({ ...layers, [id]: !layers[id] })}
                  >
                    {text} <span className="switch" />
                  </button>
                ))}
              </Popover>
            )}
          </div>
        </>
      )}
      {failed && (
        <div className="video-error">
          Playback failed. Try {voiceOnly ? 'a WAV or MP3' : 'an MP4 or WebM'} supported by your browser.
        </div>
      )}
      {captions && active && (
        <div className="caption">
          <span>{active.text}</span>
        </div>
      )}
      <div className="controls">
        <input
          aria-label={voiceOnly ? 'Seek audio' : 'Seek video'}
          className="range seek"
          type="range"
          min={0}
          max={clip.duration}
          step=".01"
          style={{ '--fill': (time / clip.duration) * 100 + '%' } as CSSProperties}
          value={time}
          onChange={(e) => seek(+e.target.value)}
          aria-valuetext={
            formatTime(end ? Math.round(clip.duration) : time) +
            ' of ' +
            formatTime(Math.round(clip.duration))
          }
        />
        <div className="transport">
          <button
            className="icon-button"
            aria-label={playTitle}
            title={playTitle + ' (Space)'}
            onClick={togglePlay}
          >
            <PlayIcon fill={end ? 'none' : 'currentColor'} strokeWidth={end ? 2 : 1} />
          </button>
          <button
            className="icon-button skip"
            aria-label="Back 5 seconds"
            title="Back 5 seconds"
            onClick={() => seek(time - 5)}
          >
            <FiveSeconds />
          </button>
          <button
            className="icon-button skip"
            aria-label="Forward 5 seconds"
            title="Forward 5 seconds"
            onClick={() => seek(time + 5)}
          >
            <FiveSeconds forward />
          </button>
          <div className="volume">
            <button className="icon-button" title={label + ' (M)'} aria-label={label} onClick={toggleSound}>
              <Sound />
            </button>
            <div className="volume-adjust">
              <input
                type="range"
                aria-label="Volume"
                min="0"
                max="1"
                step=".01"
                value={muted ? 0 : volume}
                onChange={(e) => changeVolume(+e.target.value)}
                className="range"
                style={{ '--fill': (muted ? 0 : volume * 100) + '%' } as CSSProperties}
              />
            </div>
          </div>
          <span className="timecode">
            {formatTime(end ? Math.round(clip.duration) : time)}
            <span>/</span>
            {formatTime(Math.round(clip.duration))}
          </span>
          <div className="menu-wrap speeds">
            <button
              className="speed"
              title="Playback speed"
              aria-label="Playback speed"
              aria-expanded={menu === 'speed'}
              onClick={() => showMenu('speed')}
            >
              {speed}×
            </button>
            {menu === 'speed' && (
              <Popover close={() => setMenu(null)}>
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                  <button
                    className="menu-item"
                    key={rate}
                    onClick={() => {
                      media.current!.playbackRate = rate
                      setSpeed(rate)
                      setMenu(null)
                    }}
                  >
                    {rate}× {speed === rate && <Check />}
                  </button>
                ))}
              </Popover>
            )}
          </div>
          <button
            className="icon-button cc"
            aria-label="Captions"
            title="Captions"
            aria-pressed={captions}
            onClick={toggleCaptions}
          >
            <span>CC</span>
          </button>
          <button
            className="icon-button"
            title="Full screen (F)"
            aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}
            onClick={expand}
          >
            {fullscreen ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
    </div>
  )
}
