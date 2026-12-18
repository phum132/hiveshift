// Run from the repository root. Node is optional for normal use.
import { build } from 'esbuild'
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const dep = (s) => join(here, 'node_modules', s)
const text = (path) => readFile(path, 'utf8')
const b64 = async (path) => (await readFile(path)).toString('base64')
await build({
  entryPoints: [join(here, 'vendor.mjs')],
  bundle: true,
  format: 'esm',
  minify: true,
  outfile: 'web/vendor.js',
})
await copyFile(
  dep('@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2'),
  'web/display.woff2',
)
await copyFile(
  dep('@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2'),
  'web/mono.woff2',
)
const notices = []
for (const pkg of [
  'three',
  'lucide',
  '@fontsource-variable/manrope',
  '@fontsource/ibm-plex-mono',
]) {
  notices.push(pkg + '\n' + (await text(dep(pkg + '/LICENSE'))))
}
await writeFile('THIRD_PARTY_NOTICES.txt', notices.join('\n\n'))
const js = (
  await build({
    entryPoints: ['web/app.js'],
    bundle: true,
    format: 'iife',
    write: false,
    minify: true,
  })
).outputFiles[0].text
let css = await text('web/style.css')
for (const n of ['mono', 'display'])
  css = css.replace(
    new RegExp('url\\(["\']?' + n + '\\.woff2["\']?\\)'),
    'url(data:font/woff2;base64,' + (await b64('web/' + n + '.woff2')) + ')',
  )
const html = await text('web/index.html')
const worker = (
  await build({
    entryPoints: ['web/worker.mjs'],
    bundle: true,
    format: 'iife',
    write: false,
    minify: true,
  })
).outputFiles[0].text
const pre =
  'window.HIVE_WORKER=' +
  JSON.stringify(worker).replaceAll('<', '\\u003c') +
  '; window.HIVE_RESULT=' +
  (await text('web/benchmark.json')) +
  ';'
const result = html
  .replace(/<link rel="stylesheet" href="style.css"\s*\/?>/, () => '<style>' + css + '</style>')
  .replace(
    /<script type="module" src="app.js"><\/script>/,
    () => '<script>' + pre + js.replace(/<\/script/gi, '<\\\\/script') + '</script>',
  )
if (!result.includes('window.HIVE_WORKER=') || !result.includes('<style>'))
  throw new Error('Could not inline demo')
await mkdir('dist', { recursive: true })
await writeFile(
  'dist/HiveShift.html',
  result + '\n<!-- ' + notices.join('\n').replaceAll('--', '- -') + ' -->',
)
