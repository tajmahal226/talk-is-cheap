// Produce one offline HTML file with the synthetic demo, fonts, model, WASM and JS included.
import { build } from 'vite'
import { gzipSync } from 'node:zlib'
import { extname, join } from 'node:path'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const built = await build({
  build: {
    write: false,
    assetsInlineLimit: 200000,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
})
const chunk = built.output.find((out) => out.type === 'chunk' && out.isEntry)
const css = built.output.find((out) => out.fileName.endsWith('.css'))
const shell = readFileSync('index.html', 'utf8')
  .replace(/^.*<link .+$/gm, '')
  .replace(/<script.*?<\/script>/, '')
const files = []
const mimes = {
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.mp4': 'video/mp4',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
}
const pack = (data) => gzipSync(data, { level: 9 }).toString('base64')
for (const key of readdirSync('public', { recursive: true, withFileTypes: true })) {
  if (!key.isFile()) continue
  const path = join(key.parentPath, key.name).replaceAll('\\', '/')
  files.push([
    path.slice('public'.length),
    mimes[extname(path)] ?? 'application/octet-stream',
    pack(readFileSync(path)),
  ])
}
files.push(['main', 'text/javascript', pack(chunk.code)])
const bootstrap = `
<script type="module">
const assets = window.talkIsCheapAssets = {};
try {
 const packed = ${JSON.stringify(files)};
 for (const [name,type,data] of packed) {
   const raw = atob(data);
   const buffer = new Uint8Array(raw.length);
   for (let i=0; i<raw.length; i++) buffer[i] = raw.charCodeAt(i);
   const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
   const bytes = await new Response(stream).arrayBuffer();
   assets[name] = URL.createObjectURL(new Blob([bytes],{type}));
 }
 const icon = document.createElement('link');
 icon.rel = 'icon';
 icon.href = assets['/brand/favicon.svg'];
 document.head.append(icon);
 await import(assets.main);
} catch (error) {
 document.getElementById('root').textContent='Could not start Talk Is Cheap. Open this file in a current version of Chrome or Edge.';
 console.error(error);
}
</script>`
const html = shell
  .replace('</head>', () => '<style>' + css.source + '</style></head>')
  .replace('</body>', () => bootstrap + '</body>')
  .replace('<div id="root"></div>', '<div id="root"><div class="loading">Opening Talk Is Cheap…</div></div>')
const output = process.argv[2] ?? 'Talk-Is-Cheap.html'
writeFileSync(output, html)
console.log('Created ' + output + ' (' + (Buffer.byteLength(html) / 1048576).toFixed(1) + ' MiB)')
