export function Waveform() {
  return (
    <svg
      width="32"
      height="28"
      viewBox="0 0 42 36"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
    >
      <path d="M3 14v8m9-12v16m9-23v30m9-22v14m9-10v6" />
    </svg>
  )
}

export function FiveSeconds({ forward = false }: { forward?: boolean }) {
  return (
    <svg
      viewBox="0 0 28 28"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      aria-hidden="true"
    >
      <g transform={forward ? 'translate(28 0) scale(-1 1)' : undefined}>
        <path d="M14 1.6 10.3 5 14 8.5" />
        <path d="M11 5.2a10.6 10.6 0 1 1-6.9 7" />
      </g>
      <path
        strokeWidth="1.6"
        d="M16.2 12h-4.1l-.4 3.7c1-.55 3.2-.69 4.18.44 1.37 1.58.3 4.3-1.95 4.3-1.19 0-2.04-.45-2.56-1.17"
      />
    </svg>
  )
}

export function TimelineIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m2 18 6-10 6 8 6-11m-5 0h5v5" />
      <g fill="currentColor" stroke="none">
        <circle cx="2.5" cy="17.5" r="2" />
        <circle cx="8" cy="8" r="2" />
        <circle cx="14" cy="16" r="2" />
      </g>
    </svg>
  )
}
