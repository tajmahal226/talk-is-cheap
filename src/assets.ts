// The single-file build supplies Blob URLs. The regular site uses same-origin files.
declare global {
  interface Window {
    talkIsCheapAssets?: Record<string, string>
  }
}
export function asset(path: string) {
  return (
    window.talkIsCheapAssets?.[path] ??
    new URL(import.meta.env.BASE_URL + path.replace(/^\//, ''), document.baseURI).href
  )
}
