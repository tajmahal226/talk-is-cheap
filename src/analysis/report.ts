import type { Clip, VideoClip } from './clip'
import { pitchSeries, signed, voiceCsv } from './voice'
import type { jsPDF } from 'jspdf'
import { asset } from '../assets'
import { type Signal, signals, simulatedScore, stride } from './signals'
import { formatTime } from './captions'

const warning =
  'Talk Is Cheap simulates the deception index. It cannot identify lies or establish credibility.'
const safeName = (clip: Clip, voiceOnly: boolean) =>
  'Talk-Is-Cheap-' +
  (voiceOnly || clip.kind === 'audio' ? 'Voice-' : '') +
  (clip.title.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 70) || 'report')

export function csv(clip: Clip, voiceOnly = false) {
  if (voiceOnly || clip.kind === 'audio') return voiceCsv(clip.audio.pitch, clip.duration, clip.voice)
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

export function saveCsv(clip: Clip, voiceOnly = false) {
  const url = URL.createObjectURL(new Blob([csv(clip, voiceOnly)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = safeName(clip, voiceOnly) + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

function summary(clip: VideoClip, id: Signal) {
  const values = clip.metrics.readings[id].filter((v) => v != null).sort((a, b) => a - b)
  return [values[Math.floor(values.length * 0.5)], values[0], values.at(-1)]
}

export async function savePdf(clip: Clip, voiceOnly = false) {
  const heading = voiceOnly || clip.kind === 'audio' ? 'Voice pitch report' : 'Video signal report'
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
  doc.setProperties({
    title:
      clip.title +
      (voiceOnly || clip.kind === 'audio'
        ? ' | Talk Is Cheap voice pitch report'
        : ' | Talk Is Cheap signal report'),
  })
  const title = clip.title.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, ' ').trim() || 'Uploaded recording'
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
  doc.setTextColor(255, 255, 255).setFont('helvetica', 'bold').setFontSize(16).text(heading, 36, 72)
  doc.setFont('helvetica', 'normal').setFontSize(11).text(title.slice(0, 64), 36, 96)
  doc.text(formatTime(Math.round(clip.duration)), 558, 96, { align: 'right' })
  if (voiceOnly || clip.kind === 'audio') {
    voiceReport(doc, clip)
    doc.save(safeName(clip, true) + '.pdf')
    return
  }
  doc.setTextColor(25, 35, 41).setFont('helvetica', 'bold').setFontSize(15).text('Signal breakdown', 36, 156)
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
    doc.setFont('helvetica', 'normal').text(formatTime(Math.round((i / 5) * clip.duration)), x, 580, {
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
  doc.save(safeName(clip, voiceOnly) + '.pdf')
}

function voiceReport(doc: jsPDF, clip: Clip) {
  const { median, low, high, min, max, shifts } = clip.voice
  const metrics = [
    ['Median pitch', median ? Math.round(median) + ' Hz' : 'N/A'],
    ['Typical range', median ? Math.round(low) + ' - ' + Math.round(high) + ' Hz' : 'N/A'],
    ['Pitch shifts', String(shifts.length)],
  ]
  const label = (text: string, y: number) =>
    doc.setTextColor(25, 35, 41).setFont('helvetica', 'bold').setFontSize(15).text(text, 36, y)
  metrics.forEach(([title, value], i) => {
    const x = 36 + 180 * i
    doc.setTextColor(70, 85, 93).setFont('helvetica', 'normal').setFontSize(11).text(title, x, 152)
    doc.setTextColor(6, 109, 93).setFont('helvetica', 'bold').setFontSize(19).text(value, x, 179)
  })
  label('Pitch over time (Hz)', 219)
  doc.setFontSize(10).setFont('helvetica', 'normal')
  if (median) {
    const bottom = Math.floor((min - 5) / 10) * 10
    const top = Math.ceil((max + 5) / 10) * 10
    const y = (hz: number) => 373 - ((hz - bottom) / (top - bottom)) * 125
    const x = (fraction: number) => 68 + fraction * 490
    for (let i = 0; i <= 4; i++) {
      const tick = Math.round(bottom + ((top - bottom) * i) / 4)
      doc.setDrawColor(215, 225, 229).setLineWidth(0.45).line(68, y(tick), 558, y(tick))
      doc.setTextColor(73, 88, 98).text(String(tick), 58, y(tick) + 3, { align: 'right' })
      const t = (clip.duration * i) / 4
      const time = clip.duration >= 8 ? formatTime(Math.round(t)) : t.toFixed(2) + 's'
      doc.text(time, x(i / 4), 392, { align: i === 0 ? 'left' : i === 4 ? 'right' : 'center' })
    }
    doc.setLineWidth(1.3).setDrawColor(7, 138, 119)
    for (const run of pitchSeries(clip.audio.pitch, 0, clip.duration, 980)) {
      if (run.length === 1) doc.setFillColor(7, 138, 119).circle(x(run[0].x), y(run[0].hz), 0.8, 'F')
      for (let i = 1; i < run.length; i++) {
        doc.line(x(run[i - 1].x), y(run[i - 1].hz), x(run[i].x), y(run[i].hz))
      }
    }
  } else {
    doc.text('No stable pitch detected in this recording.', 36, 267)
  }

  const strongest = [...shifts]
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 6)
    .sort((a, b) => a.start - b.start)
  label(shifts.length > 6 ? 'Six largest pitch shifts' : 'Pitch shifts', 434)
  doc.setFontSize(10)
  if (strongest.length) {
    const columns = [36, 166, 283, 407]
    for (const [i, title] of ['Start (s)', 'End (s)', 'Pitch (Hz)', 'Change (semitones)'].entries())
      doc.text(title, columns[i], 460)
    doc.setFont('helvetica', 'normal').setDrawColor(215, 225, 229).setLineWidth(0.6)
    strongest.forEach((s, i) => {
      const rowY = 485 + i * 24
      doc.line(36, rowY - 16, 558, rowY - 16)
      const cells = [s.start.toFixed(2), s.end.toFixed(2), s.from + ' to ' + s.to, signed(s.delta)]
      cells.forEach((c, j) => doc.text(c, columns[j], rowY))
    })
  } else doc.setFont('helvetica', 'normal').text('No qualifying pitch shifts detected.', 36, 464)

  doc.setFillColor(243, 247, 248).roundedRect(36, 640, 522, 152, 8, 8, 'F')
  doc.setFontSize(12).setFont('helvetica', 'bold').text('How to read this report', 50, 666)
  doc.setFontSize(10).setFont('helvetica', 'normal')
  const notes = [
    'Pitch cannot establish truthfulness or emotion. Music, noise and changes of speaker can affect the estimates.',
    'The typical range covers the middle 80% of pitch samples from all speakers. Gaps mean no clear pitch was detected. The app estimates pitch every 50 milliseconds.',
    'A marked rise or fall spans at least two semitones within 0.6 seconds. Nearby changes are grouped. The CSV includes all marked shifts and the underlying samples.',
  ]
  doc.text(doc.splitTextToSize(notes.join('\n\n'), 494), 50, 686)
}
