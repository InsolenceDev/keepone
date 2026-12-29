import { build } from 'esbuild'
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { icons } from 'lucide'

await mkdir('dist', { recursive: true })
const html = await readFile('src/index.html', 'utf8')
await writeFile(
  'dist/index.html',
  html.replace(/<i data-icon="(\w+)"><\/i>/g, (_, name) => {
    if (!icons[name]) throw new Error('Unknown icon ' + name)
    const shapes = icons[name]
      .map(
        ([tag, attrs]) =>
          '<' +
          tag +
          ' ' +
          Object.entries(attrs)
            .map(([k, v]) => k + '="' + v + '"')
            .join(' ') +
          '/>',
      )
      .join('')
    return (
      '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" fill="none">' +
      shapes +
      '</svg>'
    )
  }),
)
await build({
  entryPoints: ['src/app.js', 'src/worker.js'],
  bundle: true,
  format: 'esm',
  outdir: 'dist',
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
})
for (const f of ['style.css', 'icon.svg']) await copyFile('src/' + f, 'dist/' + f)
for (const family of ['figtree', 'bricolage-grotesque']) {
  await copyFile(
    'node_modules/@fontsource-variable/' + family + '/files/' + family + '-latin-wght-normal.woff2',
    'dist/' + family + '.woff2',
  )
}
const licenses = [
  'LICENSE',
  ...[
    'fflate',
    'lucide',
    '@fontsource-variable/figtree',
    '@fontsource-variable/bricolage-grotesque',
  ].map((dep) => 'node_modules/' + dep + '/LICENSE'),
]
await writeFile(
  'dist/credits.txt',
  (
    await Promise.all(licenses.map(async (name) => name + '\n\n' + (await readFile(name, 'utf8'))))
  ).join('\n\n'),
)
