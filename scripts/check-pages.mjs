// Git ignores local demos, but Vite copies every file under public/ into dist/.
// Check the actual site before publishing it.
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const expected = new Set([
  '.nojekyll',
  'index.html',
  'third-party-licenses.md',
  'brand/logo.svg',
  'brand/logo-on-light.svg',
  'brand/symbol.svg',
  'brand/favicon.svg',
  'brand/apple-touch-icon.png',
  'licenses/Inter.txt',
  'licenses/JetBrains-Mono.txt',
  'licenses/MediaPipe.txt',
  ...['bin', 'cues.json', 'jpg', 'json', 'mp4'].map((ext) => 'demos/guide.' + ext),
  'vision/face_landmarker.task',
  ...['', '_nosimd'].flatMap((variant) =>
    ['js', 'wasm'].map((ext) => 'vision/wasm/vision_wasm' + variant + '_internal.' + ext),
  ),
])
const files = readdirSync('dist', { withFileTypes: true, recursive: true })
for (const entry of files) {
  if (entry.isDirectory()) continue
  const name = relative('dist', join(entry.parentPath, entry.name)).replaceAll('\\', '/')
  const builtAsset = /^assets\/[\w.-]+-[\w-]{8}\.(?:js|woff2|css)$/.test(name)
  if (!entry.isFile() || (!expected.delete(name) && !builtAsset))
    throw new Error('Unexpected file in the public site: ' + name)
}
if (expected.size) throw new Error('Missing public files: ' + [...expected].join(', '))
if (/\b(?:src|href)=["']\//.test(readFileSync('dist/index.html', 'utf8')))
  throw new Error('The GitHub Pages site requires relative asset URLs.')
console.log('Verified the release file list and relative URLs.')
