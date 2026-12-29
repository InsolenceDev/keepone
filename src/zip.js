import { Zip, ZipPassThrough } from 'fflate'
import { BLOCK, ZIP_LIMIT } from './core.js'

export async function archive(files, plan, progress = () => {}) {
  if (plan.size > ZIP_LIMIT) throw new Error('Use the report for exports over 256 MiB.')
  const chunks = []
  let complete = false
  const writer = new Zip((err, chunk, final) => {
    if (err) throw err
    chunks.push(chunk)
    complete = final
  })
  let count = 0
  for (const row of plan.rows) {
    if (!row.output) continue
    if (new TextEncoder().encode(row.output).length > 65535)
      throw new Error('A path is too long for ZIP. Choose a shallower folder.')
    const file = files[row.id]
    const entry = new ZipPassThrough(row.output)
    // Avoid environment-dependent timestamps and out-of-range DOS dates.
    entry.mtime = new Date(2000, 0, 1)
    writer.add(entry)
    for (let start = 0; start < file.size || start === 0; start += BLOCK) {
      const end = Math.min(start + BLOCK, file.size)
      const buffer = await file.slice(start, end).arrayBuffer()
      if (buffer.byteLength !== end - start)
        throw new Error('A file changed. Choose the folder again.')
      entry.push(new Uint8Array(buffer), end === file.size)
    }
    progress(++count, plan.count)
  }
  writer.end()
  if (!complete) throw new Error('ZIP export did not finish.')
  return new Blob(chunks, { type: 'application/zip' })
}
