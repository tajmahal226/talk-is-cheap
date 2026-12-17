import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FileText, FileSpreadsheet, ChevronRight, LockKeyhole, Upload, X, LoaderCircle } from 'lucide-react'
import type { Clip } from '../analysis/clip'
import { inspectVideo } from '../analysis/upload'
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
export function HelpDialog({ close }: CloseProps) {
  return (
    <Modal title="How it works" close={close}>
      <div className="help">
        <div className="notice">
          <h3>Deception index</h3>
          <p>
            The score is a simulation driven by playback time. It cannot tell whether someone is lying.
            Facial movements and voice patterns don’t establish truthfulness.
          </p>
        </div>
        <h3>Signal breakdown</h3>
        <p>
          The demo uses a 3D model and a synthesized voice. For your videos, Talk Is Cheap tracks the
          most prominent face and analyzes audio on your device. The readings are estimates. They may
          include different speakers, background music and camera movement.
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
        <h3>Review a moment</h3>
        <p>
          Drag the playhead, choose a transcript line or press the arrow keys to move five seconds. Use the
          layers menu to change the tracking overlay. Uploaded videos support SRT and VTT caption files.
        </p>
      </div>
    </Modal>
  )
}

export function UploadDialog({ close, accept }: CloseProps & { accept: (clip: Clip) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const controller = useRef<AbortController | null>(null)
  const [progress, setProgress] = useState(0)
  const [drag, setDrag] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  useEffect(() => () => controller.current?.abort(), [])
  async function open(file: File) {
    if (controller.current) return
    setError('')
    if (file.type && !file.type.startsWith('video/')) {
      setError('Please choose a video file.')
      return
    }
    const job = new AbortController()
    controller.current = job
    setName(file.name)
    setProgress(1)
    try {
      const clip = await inspectVideo(file, setProgress, job.signal)
      if (!job.signal.aborted) accept(clip)
    } catch (e) {
      if (job.signal.aborted) return
      setProgress(0)
      setError(e instanceof Error ? e.message : 'Could not process the clip. Try a different video.')
    } finally {
      controller.current = null
    }
  }
  function cancel() {
    controller.current?.abort()
    close()
  }
  return (
    <Modal title="Upload video" close={cancel}>
      {progress ? (
        <div className="processing">
          <LoaderCircle className="spinner" />
          <h3>{progress < 6 ? 'Preparing video' : 'Tracking face and voice'}</h3>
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
              Drop a video here or <span>choose a file</span>
            </strong>
            <small>MP4, WebM or another browser-supported video</small>
          </button>
          <input
            ref={input}
            hidden
            type="file"
            accept="video/*,.mp4,.mov,.webm"
            onChange={(e) => {
              if (e.currentTarget.files?.[0]) void open(e.currentTarget.files[0])
              e.currentTarget.value = ''
            }}
          />
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p className="local">
        <LockKeyhole />
        Video processing stays on this device. The deception score is simulated.
      </p>
    </Modal>
  )
}

export function ReportDialog({ clip, close }: CloseProps & { clip: Clip }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function download(pdf: boolean) {
    setBusy(true)
    try {
      if (pdf) await savePdf(clip)
      else saveCsv(clip)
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
          PDF report<small>Signal summary and timeline</small>
        </span>
        <ChevronRight />
      </button>
      <button className="export-option" disabled={busy} onClick={() => download(false)}>
        <FileSpreadsheet />
        <span>
          CSV data<small>Measurements for each sampled frame</small>
        </span>
        <ChevronRight />
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p className="local">Both files label the deception index as simulated.</p>
    </Modal>
  )
}
