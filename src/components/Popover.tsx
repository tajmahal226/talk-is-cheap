import { type ReactNode, useEffect, useRef } from 'react'

export function Popover({
  children,
  close,
  className = '',
}: {
  children: ReactNode
  close: () => void
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!
    const parent = el.parentElement!
    function outside(event: Event) {
      if (!parent.contains(event.target as Node)) close()
    }
    function keyboard(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        close()
        parent.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', keyboard)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', keyboard)
    }
  }, [close])
  return (
    <div className={'popover ' + className} ref={ref}>
      {children}
    </div>
  )
}
