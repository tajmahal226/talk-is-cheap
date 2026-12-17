import { memo, useLayoutEffect, useRef } from 'react'
import { clamp, type FaceTrack, frameAt } from '../analysis/signals'
import { dense, points, sparse } from '../analysis/topology.json'

export type Layers = { mesh: boolean; frame: boolean; status: boolean }
type GraphicProps = { track: FaceTrack; index: number; layers?: Layers; cover?: boolean }
type Point = { x: number; y: number; z: number }
type Context = CanvasRenderingContext2D
const tau = Math.PI * 2

function dot(c: Context, x: number, y: number, radius: number) {
  c.moveTo(x + radius, y)
  c.arc(x, y, radius, 0, tau)
}

function drawOverlay(
  c: Context,
  face: Int16Array,
  aspect: number,
  w: number,
  h: number,
  layers: Layers,
  cover: boolean,
) {
  const width = (cover ? Math.max : Math.min)(w, h * aspect)
  const height = width / aspect
  const coords = (v: number) => ({
    x: (w - width) / 2 + (face[v * 3] * width) / 10000,
    y: (h - height) / 2 + (face[v * 3 + 1] * height) / 10000,
  })
  const vertices = new Map(points.map((i) => [i, coords(i)]))
  const scale = clamp(width / 835, 0.64, 1.45)
  if (layers.mesh) {
    c.beginPath()
    c.lineWidth = scale * 0.95
    c.strokeStyle = 'rgba(153,255,230,.39)'
    for (const [a, b] of sparse) {
      const p = vertices.get(a)!,
        q = vertices.get(b)!
      c.moveTo(p.x, p.y)
      c.lineTo(q.x, q.y)
    }
    c.stroke()
    c.beginPath()
    c.fillStyle = '#dcfff7'
    c.shadowColor = '#37ffd8'
    c.shadowBlur = 3 * scale
    for (const { x, y } of vertices.values()) dot(c, x, y, 1.8 * scale)
    c.fill()
    c.shadowBlur = 0
  }
  if (layers.frame) {
    const x = [...vertices.values()].map((p) => p.x),
      y = [...vertices.values()].map((p) => p.y)
    const left = clamp(Math.min(...x) - 13 * scale, 8, w - 8)
    const right = clamp(Math.max(...x) + 13 * scale, 8, w - 8)
    const top = clamp(Math.min(...y) - 10 * scale, 9, h - 9)
    const bottom = clamp(Math.max(...y) + 10 * scale, 9, h - 9)
    const len = Math.min(25 * scale, (right - left) * 0.21)
    c.strokeStyle = '#67ffe1'
    c.lineWidth = 2.3 * scale
    c.lineCap = 'round'
    c.beginPath()
    for (const X of [left, right])
      for (const Y of [top, bottom]) {
        c.moveTo(X + (X === left ? len : -len), Y)
        c.lineTo(X, Y)
        c.lineTo(X, Y + (Y === top ? len : -len))
      }
    c.stroke()
  }
}

// A second view of the same 3D landmarks, rotated a little to reveal the depth.
// Depth-weighted edges and intermediate points clarify the mesh without WebGL.
function drawScope(c: Context, face: Int16Array | null, aspect: number, w: number, h: number) {
  const size = Math.min(w, h)
  c.translate(w / 2, h / 2)
  c.scale(size / 230, size / 230)
  c.lineCap = 'round'
  const glow = c.createRadialGradient(0, 0, 5, 0, 0, 118)
  glow.addColorStop(0, 'rgba(20, 138, 137, .12)')
  glow.addColorStop(1, 'rgba(18,95,90,0)')
  c.fillStyle = glow
  c.fillRect(-118, -118, 236, 236)
  for (let i = 0; i < 60; i++) {
    const a = (i * tau) / 60,
      major = i % 15 === 0
    const r = major ? 101 : i % 5 === 0 ? 104 : 109
    c.lineWidth = major ? 1.5 : 1.12
    c.strokeStyle = major ? '#d7e4e6' : 'rgba(208,225,229,.74)'
    c.beginPath()
    c.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    c.lineTo(Math.cos(a) * 112, Math.sin(a) * 112)
    c.stroke()
  }
  if (!face) {
    c.fillStyle = '#8b969f'
    c.font = '15px Inter, sans-serif'
    c.textAlign = 'center'
    c.fillText('No face', 0, 4)
    return
  }
  const verts: Point[] = []
  const angle = 0.4,
    cos = Math.cos(angle),
    sin = Math.sin(angle)
  for (let i = 0; i < 468; i++) {
    const x = face[i * 3],
      z = face[i * 3 + 2]
    const y = face[i * 3 + 1] / aspect + z * 0.055
    verts.push({ x: x * cos + z * sin, y, z: z * cos - x * sin })
  }
  const x = verts.map((v) => v.x),
    y = verts.map((v) => v.y),
    z = verts.map((v) => v.z)
  const cx = (Math.min(...x) + Math.max(...x)) / 2,
    cy = (Math.min(...y) + Math.max(...y)) / 2
  const scale = 185 / Math.max(Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y), 1)
  const front = Math.min(...z),
    depth = Math.max(...z) - front || 1
  for (const p of verts) {
    p.x = (p.x - cx) * scale
    p.y = (p.y - cy) * scale
    p.z = (p.z - front) / depth
  }

  c.strokeStyle = '#1adbc8'
  c.lineWidth = 0.72
  c.fillStyle = '#42ffeb'
  const divisions: Point[] = []
  for (const [i, j] of dense) {
    const a = verts[i],
      b = verts[j]
    const strength = 1 - (a.z + b.z) * 0.5
    c.globalAlpha = 0.06 + strength * 0.57
    c.beginPath()
    c.moveTo(a.x, a.y)
    c.lineTo(b.x, b.y)
    c.stroke()
    const subdivisions = Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) / 5.6)
    for (let k = 1; k < subdivisions; k++) {
      divisions.push({
        x: a.x + ((b.x - a.x) * k) / subdivisions,
        y: a.y + ((b.y - a.y) * k) / subdivisions,
        z: 1 - strength,
      })
    }
  }
  c.beginPath()
  for (const p of divisions) dot(c, p.x, p.y, 0.95 - p.z * 0.38)
  c.globalAlpha = 0.6
  c.fill()
  for (const p of verts) {
    c.globalAlpha = 0.24 + (1 - p.z) * 0.76
    c.beginPath()
    dot(c, p.x, p.y, 0.89 + (1 - p.z) * 0.48)
    c.fill()
  }
  c.globalAlpha = 1
}

export const FaceGraphic = memo(function FaceGraphic({
  track,
  index,
  layers,
  cover = false,
}: GraphicProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const rerender = useRef<() => void>(() => {})
  useLayoutEffect(() => {
    const el = canvas.current!
    const context = el.getContext('2d')!
    rerender.current = () => {
      const w = el.clientWidth,
        h = el.clientHeight
      if (!w || !h) return
      const dpr = Math.min(3, Math.max(2, window.devicePixelRatio))
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr)
        el.height = Math.round(h * dpr)
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      context.clearRect(0, 0, w, h)
      const frame = frameAt(track, index)
      if (!layers) drawScope(context, frame, track.aspect, w, h)
      else if (frame) drawOverlay(context, frame, track.aspect, w, h, layers, cover)
    }
    rerender.current()
  }, [track, index, layers, cover])
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => rerender.current())
    observer.observe(canvas.current!)
    return () => observer.disconnect()
  }, [])
  return <canvas aria-hidden="true" ref={canvas} className={layers ? 'mesh' : 'scope'} />
})
