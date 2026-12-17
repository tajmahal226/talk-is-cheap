import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FileText, FileSpreadsheet, ChevronRight, LockKeyhole, Upload, X, LoaderCircle } from 'lucide-react'
import type { Clip } from '../analysis/clip'
import { inspectMedia, isAudioFile } from '../analysis/upload'
import { saveCsv, savePdf } from '../analysis/report'

export type DialogName = 'upload' | 'help' | 'report'
type ModalProps = { title: string; children: ReactNode; close: () => void }

function Modal({ title, children, close }: ModalProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialog-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modal-inner">
        <header>
          <h2 id="dialog-title">{title}</h2>
          <button className="icon-button" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

type CloseProps = { close: () => void }
type ModeProps = CloseProps & { voiceOnly: boolean }
export function HelpDialog({ close, voiceOnly }: ModeProps) {
  if (voiceOnly)
    return (
      <Modal title="How voice analysis works" close={close}>
        <div className="help">
          <div className="notice">
            <h3>Listen for changes in pitch</h3>
            <p>
              Pitch can change with emphasis, a question or a change of speaker. It can’t tell you whether
              someone is lying or how they feel.
            </p>
          </div>
          <h3>Read the chart</h3>
          <p>
            Every 50 milliseconds, the app estimates pitch on your device. Gaps mark silence or sound without
            a clear pitch. Music, noise and overlapping voices can affect the readings.
          </p>
          <ul>
            <li>
              <b>Hz</b> measures vibrations per second. Higher numbers mean a higher pitch.
            </li>
            <li>
              <b>Semitones (st)</b> show the distance above or below the recording’s median pitch. An octave
              spans 12 semitones.
            </li>
            <li>
              <b>Typical range</b> covers the middle 80% of measured pitches across all speakers.
            </li>
          </ul>
          <h3>Replay a shift</h3>
          <p>
            Choose a rise or fall to hear the surrounding second of audio. The list highlights changes of at
            least two semitones within 0.6 seconds and groups nearby changes. Drag across the chart to seek.
          </p>
          <p>Open Transcript to add timed SRT or VTT captions to your recording.</p>
        </div>
      </Modal>
    )
  return (
    <Modal title="How it works" close={close}>
      <div className="help">
        <div className="notice">
          <h3>Deception index</h3>
          <p>
            The score is a simulation driven by playback time. It cannot tell whether someone is lying. Facial
            movements and voice patterns don’t establish truthfulness.
          </p>
        </div>
        <h3>Signal breakdown</h3>
        <p>
          The demo uses a 3D model and a synthesized voice. For your videos, Talk Is Cheap tracks the most
          prominent face and analyzes audio on your device. The readings are estimates. They may include
          different speakers, background music and camera movement.
        </p>
        <ul>
          <li>
            <b>Voice pitch</b> estimates the frequency of periodic sounds.
          </li>
          <li>
            <b>Gaze shift</b> estimates horizontal eye rotation from iris position.
          </li>
          <li>
            <b>Blink rate</b> counts closures over the last 15 seconds, scaled to a minute. The graph shows
            eyelid movement.
          </li>
          <li>
            <b>Head motion</b> estimates how fast the face turns.
          </li>
        </ul>
        <h3>Voice only</h3>
        <p>
          Upload an audio file or choose Voice only above a video to chart pitch and replay rises and falls.
          Audio files skip face tracking.
        </p>
        <h3>Review a moment</h3>
        <p>
          Drag the playhead, choose a transcript line or press the arrow keys to move five seconds. Use the
          layers menu to change the tracking overlay. Uploaded recordings support SRT and VTT caption files.
        </p>
      </div>
    </Modal>
  )
}

export function UploadDialog({ close, accept }: CloseProps & { accept: (clip: Clip) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const controller = useRef<AbortController | null>(null)
  const [progress, setProgress] = useState(0)
  const [stage, setStage] = useState('')
  const [soundOnly, setSoundOnly] = useState(false)
  const [drag, setDrag] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  useEffect(() => () => controller.current?.abort(), [])
  async function open(file: File) {
    if (controller.current) return
    setError('')
    if (
      file.type &&
      !isAudioFile(file) &&
      !file.type.startsWith('video/') &&
      !/\.(mp4|webm|mov|m4v)$/i.test(file.name)
    ) {
      setError('Please choose an audio or video file.')
      return
    }
    const job = new AbortController()
    controller.current = job
    setName(file.name)
    setStage('Opening recording')
    setProgress(1)
    try {
      const clip = await inspectMedia(
        file,
        (percent, label) => {
          setProgress(percent)
          setStage(label)
        },
        job.signal,
        soundOnly,
      )
      if (!job.signal.aborted) accept(clip)
    } catch (e) {
      if (job.signal.aborted) return
      setProgress(0)
      setError(e instanceof Error ? e.message : 'Could not process the clip. Try a different recording.')
    } finally {
      controller.current = null
    }
  }
  function cancel() {
    controller.current?.abort()
    close()
  }
  return (
    <Modal title="Upload audio or video" close={cancel}>
      {progress ? (
        <div className="processing">
          <LoaderCircle className="spinner" />
          <h3>{stage}</h3>
          <p>{name}</p>
          <progress max="100" value={progress} />
          <span>{progress}%</span>
          <button className="secondary" onClick={cancel}>
            Cancel
          </button>
        </div>
      ) : (
        <>
          <button
            className={'dropzone' + (drag ? ' dragging' : '')}
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDrag(false)
              const f = e.dataTransfer.files[0]
              if (f) void open(f)
            }}
            onClick={() => input.current?.click()}
          >
            <Upload />
            <strong>
              Drop a recording here or <span>choose a file</span>
            </strong>
            <small>MP3, WAV, M4A, MP4, WebM and more</small>
          </button>
          <input
            ref={input}
            hidden
            type="file"
            accept="audio/*,video/*,.wav,.mp3,.m4a,.flac,.aac,.ogg,.opus,.mp4,.mov,.webm"
            onChange={(e) => {
              if (e.currentTarget.files?.[0]) void open(e.currentTarget.files[0])
              e.currentTarget.value = ''
            }}
          />
          <p className="upload-tip">
            Audio files open in <b>Voice only</b>.
          </p>
          <label className="sound-only">
            <input type="checkbox" checked={soundOnly} onChange={(e) => setSoundOnly(e.target.checked)} /> Use
            only the audio from a video
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p className="local">
        <LockKeyhole />
        Your recording stays on this device. Supported formats depend on your browser.
      </p>
    </Modal>
  )
}

export function ReportDialog({ clip, close, voiceOnly }: ModeProps & { clip: Clip }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function download(pdf: boolean) {
    setBusy(true)
    try {
      if (pdf) await savePdf(clip, voiceOnly)
      else saveCsv(clip, voiceOnly)
      close()
    } catch {
      setError('The file could not be created. Please try again.')
      setBusy(false)
    }
  }
  return (
    <Modal title="Export report" close={close}>
      <p className="export-title">{clip.title}</p>
      <button className="export-option" disabled={busy} onClick={() => download(true)}>
        <FileText />
        <span>
          PDF report
          <small>
            {voiceOnly ? 'Pitch summary, chart and largest shifts' : 'Signal summary and timeline'}
          </small>
        </span>
        <ChevronRight />
      </button>
      <button className="export-option" disabled={busy} onClick={() => download(false)}>
        <FileSpreadsheet />
        <span>
          CSV data
          <small>
            {voiceOnly ? 'Pitch every 50 ms and all marked shifts' : 'Measurements for each sampled frame'}
          </small>
        </span>
        <ChevronRight />
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p className="local">
        {voiceOnly
          ? 'Pitch changes cannot establish truthfulness.'
          : 'Both files label the deception index as simulated.'}
      </p>
    </Modal>
  )
}
