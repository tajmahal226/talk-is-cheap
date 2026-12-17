export type Cue = { start: number; end: number; text: string }

export function formatTime(seconds: number) {
  const n = Math.max(0, Math.floor(seconds))
  const parts = [Math.floor(n / 60) % 60, n % 60]
  if (n >= 3600) parts.unshift(Math.floor(n / 3600))
  return parts.map((v) => String(v).padStart(2, '0')).join(':')
}

const toSeconds = (value: string) =>
  value
    .replace(',', '.')
    .split(':')
    .reduce((s, str) => s * 60 + Number(str), 0)
export function parseCaptions(file: string, duration: number): Cue[] {
  const result: Cue[] = []
  for (const segment of file
    .replace(/\r/g, '')
    .trim()
    .split(/\n\s*\n/)) {
    const rows = segment.split('\n')
    const i = rows.findIndex((line) => line.includes('-->'))
    if (i === -1) continue
    const time = rows[i].match(/^\s*([\d:,.]+)\s*-->\s*([\d:,.]+)/)
    if (!time) continue
    const start = toSeconds(time[1]),
      end = Math.min(duration, toSeconds(time[2]))
    const text = rows
      .slice(i + 1)
      .join(' ')
      .replace(/<[^>]*>/g, '')
      .trim()
    if (start >= 0 && end > start && text.length) result.push({ start, end, text })
  }
  return result.sort((a, b) => a.start - b.start)
}
