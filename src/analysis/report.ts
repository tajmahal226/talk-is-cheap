import { type Clip } from './clip'
import { asset } from '../assets'
import { type Signal, signals, simulatedScore, stride } from './signals'
import { formatTime } from './captions'

const warning =
  'Talk Is Cheap simulates the deception index. It cannot identify lies or establish credibility.'
const safeName = (clip: Clip) =>
  'Talk-Is-Cheap-' + (clip.title.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 70) || 'report')

export function csv(clip: Clip) {
  const rows = [
    'Time (s),Face tracked,Voice pitch (Hz),Gaze shift (deg),Blink rate (/min),Head motion (deg/s),Simulated index (%) - animation only',
  ]
  const { data, fps } = clip.faces
  for (let i = 0; i < data.length / stride; i++) {
    const time = i / fps
    const columns = signals.map((s) => clip.metrics.readings[s.id][i]?.toFixed(s.decimals) ?? '')
    rows.push(
      [
        time.toFixed(3),
        data[i * stride] ? 'yes' : 'no',
        ...columns,
        Math.round(simulatedScore(time, clip.duration)),
      ].join(','),
    )
  }
  return rows.join('\r\n')
}

export function saveCsv(clip: Clip) {
  const url = URL.createObjectURL(new Blob([csv(clip)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = safeName(clip) + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

function summary(clip: Clip, id: Signal) {
  const values = clip.metrics.readings[id].filter((v) => v != null).sort((a, b) => a - b)
  return [values[Math.floor(values.length * 0.5)], values[0], values.at(-1)]
}

export async function savePdf(clip: Clip) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
  doc.setProperties({ title: clip.title + ' | Talk Is Cheap signal report' })
  const title = clip.title.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, ' ').trim() || 'Uploaded video'
  doc.setFillColor(15, 23, 28).rect(0, 0, 596, 118, 'F')
  // Render the same outlined lettering used in the app at print resolution.
  try {
    const logo = new Image()
    logo.src = asset('/brand/logo.svg')
    await logo.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 1348
    canvas.height = 182
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.drawImage(logo, 0, 0, canvas.width, canvas.height)
    doc.addImage(canvas, 'PNG', 36, 21, canvas.width / 8, canvas.height / 8)
  } catch {
    doc.setTextColor(90, 239, 215).setFont('helvetica', 'bold').setFontSize(22).text('Talk Is Cheap', 36, 40)
  }
  doc.setTextColor(255, 255, 255).setFont('helvetica', 'bold').setFontSize(16).text('Video signal report', 36, 72)
  doc.setFont('helvetica', 'normal').setFontSize(11).text(title.slice(0, 64), 36, 96)
  doc.text(formatTime(Math.round(clip.duration)), 558, 96, { align: 'right' })
  doc
    .setTextColor(25, 35, 41)
    .setFont('helvetica', 'bold')
    .setFontSize(15)
    .text('Signal breakdown', 36, 156)
  doc.setFontSize(10)
  for (const [i, name] of ['Signal', 'Median', 'Minimum', 'Maximum'].entries())
    doc.text(name, [36, 270, 372, 478][i], 186)
  doc.setDrawColor(214, 222, 226)
  for (const [i, s] of signals.entries()) {
    const y = 214 + i * 30
    doc.line(36, y - 18, 558, y - 18)
    doc.setFont('helvetica', 'normal').text(s.name, 36, y)
    summary(clip, s.id).forEach((v, j) =>
      doc.text(v == null ? 'N/A' : v.toFixed(s.decimals) + s.unit, [270, 372, 478][j], y),
    )
  }
  doc.setFont('helvetica', 'bold').setFontSize(15).text('Signal timeline', 36, 356)
  doc.setFontSize(10).text('Simulated index - for illustration only', 36, 382)
  for (let i = 0; i <= 5; i++) {
    const x = 36 + i * 104.4
    doc.setDrawColor(221, 228, 231).line(x, 397, x, 565)
    doc
      .setFont('helvetica', 'normal')
      .text(formatTime(Math.round((i / 5) * clip.duration)), x, 580, {
        align: i === 0 ? 'left' : i === 5 ? 'right' : 'center',
      })
  }
  doc.text('Voice activity', 36, 488)
  let prev = 463
  const wave = clip.audio.envelope
  for (let i = 0; i <= 400; i++) {
    const x = 36 + (i / 400) * 522
    const y = 462 - 0.65 * simulatedScore((clip.duration * i) / 400, clip.duration)
    if (i)
      doc
        .setDrawColor(207, 122, 6)
        .setLineWidth(1.2)
        .line(x - 522 / 400, prev, x, y)
    prev = y
    const amplitude = (wave[Math.floor(((wave.length - 1) * i) / 400)] ?? 0) * 0.31
    doc
      .setDrawColor(13, 153, 133)
      .setLineWidth(0.85)
      .line(x, 530 - amplitude, x, 530 + amplitude)
  }
  doc.setFillColor(243, 247, 248).roundedRect(36, 610, 522, 150, 8, 8, 'F')
  doc.setFontSize(12).setFont('helvetica', 'bold').text('How to read this report', 50, 635)
  doc.setFontSize(10).setFont('helvetica', 'normal')
  const notes = [
    warning,
    'Readings describe the audio track and the most prominent face in each frame. They can include multiple speakers. Music, camera cuts, lighting and movement can affect the estimates.',
    'Gaze shift estimates horizontal eye rotation. Head motion is an angular speed estimate. Blink rate uses a rolling window of up to 15 seconds. Missing readings are omitted from the summary.',
  ]
  doc.text(doc.splitTextToSize(notes.join('\n\n'), 494), 50, 654)
  doc.save(safeName(clip) + '.pdf')
}
