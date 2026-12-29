import { createServer } from 'node:http'
import { readdirSync, readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { pathToFileURL } from 'node:url'

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
}
export async function serve(port = 0) {
  const assets = new Map(
    readdirSync('dist', { withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => ['/' + f.name, f.name]),
  )
  assets.set('/', 'index.html')
  const server = createServer((req, res) => {
    const file = assets.get(req.url.split('?')[0])
    if (!file) return res.writeHead(404).end()
    res.writeHead(200, {
      'Content-Type': types[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    })
    res.end(readFileSync('dist/' + file))
  })
  await new Promise((resolve, reject) =>
    server.once('error', reject).listen(port, '127.0.0.1', resolve),
  )
  return { url: 'http://127.0.0.1:' + server.address().port + '/', close: () => server.close() }
}
if (pathToFileURL(process.argv[1]).href === import.meta.url)
  console.log((await serve(Number(process.env.PORT) || 4204)).url)
