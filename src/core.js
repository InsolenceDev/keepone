export const MAX_FILES = 10000
export const ZIP_LIMIT = 256 * 1024 * 1024
export const BLOCK = 1024 * 1024

export function validate(files) {
  if (!files.length) throw new Error('Choose at least one file.')
  if (files.length > MAX_FILES) throw new Error('Choose up to 10,000 files at a time.')
  if (!Number.isSafeInteger(files.reduce((sum, f) => sum + f.size, 0)))
    throw new Error('Choose a smaller collection.')
}

export function bytes(n) {
  if (n < 1024) return n + ' ' + (n === 1 ? 'byte' : 'bytes')
  const units = ['KiB', 'MiB', 'GiB', 'TiB', 'PiB']
  let i = -1
  do {
    n /= 1024
    i++
  } while (n >= 1024 && i < units.length - 1)
  return Number(n.toFixed(n < 10 ? 2 : 1)) + ' ' + units[i]
}

async function read(file, start, length) {
  const data = await file.slice(start, start + length).arrayBuffer()
  if (data.byteLength !== Math.min(length, file.size - start))
    throw new Error('A file changed while being read. Select the files again.')
  return data
}

export async function sameBytes(a, b) {
  if (a.size !== b.size) return false
  for (let offset = 0; offset < a.size; offset += BLOCK) {
    const [x, y] = await Promise.all([read(a, offset, BLOCK), read(b, offset, BLOCK)])
    const n = Math.floor(x.byteLength / 4)
    const left = new Uint32Array(x, 0, n),
      right = new Uint32Array(y, 0, n)
    for (let i = 0; i < n; i++) if (left[i] !== right[i]) return false
    const tail = new Uint8Array(x, n * 4),
      other = new Uint8Array(y, n * 4)
    for (let i = 0; i < tail.length; i++) if (tail[i] !== other[i]) return false
  }
  return true
}

function add(map, key, id) {
  if (!map.has(key)) map.set(key, [])
  map.get(key).push(id)
}

// Fingerprints are filters only. Even if two different blocks produce the
// same digest, a final byte comparison still splits their groups.
async function fingerprint(buffer) {
  return String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)))
}

export async function scan(files, onProgress = () => {}, digest = fingerprint) {
  validate(files)
  const sizes = new Map()
  files.forEach((file, id) => add(sizes, file.size, id))
  const groups = []
  let done = 0
  for (const [size, ids] of sizes) {
    const stack = [{ members: ids, offset: 0 }]
    while (stack.length) {
      const { members, offset } = stack.pop()
      if (members.length < 2) {
        done += members.length
        continue
      }
      // Skip hashing for pairs. For larger buckets, split on a short prefix
      // and then one block at a time, dropping singletons as soon as possible.
      if (members.length > 2 && offset < size && globalThis.crypto?.subtle) {
        const parts = new Map()
        const length = offset === 0 ? 32768 : BLOCK
        for (const id of members)
          add(parts, await digest(await read(files[id], offset, length)), id)
        for (const bucket of parts.values())
          stack.push({ members: bucket, offset: offset + length })
        onProgress(done, files.length)
        continue
      }
      const exact = []
      for (const id of members) {
        let match
        for (const group of exact) {
          if (await sameBytes(files[group[0]], files[id])) {
            match = group
            break
          }
        }
        if (match) match.push(id)
        else exact.push([id])
        onProgress(++done, files.length)
      }
      for (const group of exact) if (group.length > 1) groups.push(group)
    }
  }
  onProgress(files.length, files.length)
  return groups.sort(
    (a, b) => (b.length - 1) * files[b[0]].size - (a.length - 1) * files[a[0]].size || a[0] - b[0],
  )
}

export function choose(files, groups, policy) {
  return groups.map((group) => {
    if (policy === 'all') return null
    const direction = policy === 'oldest' ? -1 : policy === 'newest' ? 1 : 0
    return group.reduce((a, b) =>
      direction * (files[b].lastModified - files[a].lastModified) > 0 ? b : a,
    )
  })
}

const encoder = new TextEncoder()
const keyOf = (part) => part.normalize('NFC').toLowerCase().toUpperCase().normalize('NFC')
function shorten(part, limit) {
  if (encoder.encode(part).length <= limit) return part
  let n = 0,
    result = ''
  for (const c of part) {
    n += encoder.encode(c).length
    if (n > limit) break
    result += c
  }
  return result
}

function clean(part, isFile) {
  let name =
    part
      .normalize('NFC')
      .replace(/[<>:"/\\|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/gu, '_')
      .trim()
      .replace(/[. ]+$/u, '') || '_'
  if (/^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)/i.test(name))
    name = '_' + name
  // Leave room for conflict suffixes while keeping the file type recognizable.
  const dot = isFile ? name.lastIndexOf('.') : -1
  if (dot > 0 && encoder.encode(name).length > 220) {
    const extension = name.slice(dot)
    const length = encoder.encode(extension).length
    if (length <= 100) return shorten(name.slice(0, dot), 220 - length) + extension
  }
  return shorten(name, 220).replace(/[. ]+$/u, '') || '_'
}

function directory() {
  return { children: new Map(), used: new Set(), next: new Map() }
}

function reserve(dir, raw, isFile) {
  const part = clean(raw, isFile),
    key = keyOf(part)
  if (!dir.used.has(key)) {
    dir.used.add(key)
    return part
  }
  const dot = isFile ? part.lastIndexOf('.') : -1
  const stem = dot > 0 ? part.slice(0, dot) : part,
    extension = dot > 0 ? part.slice(dot) : ''
  let index = dir.next.get(key) ?? 2,
    name
  do {
    name = stem + ' (' + index++ + ')' + extension
  } while (dir.used.has(keyOf(name)))
  dir.next.set(key, index)
  dir.used.add(keyOf(name))
  return name
}

// Reserve file and directory names in the same namespace. Identical paths,
// case folds and sanitized names must never overwrite another entry.
export function plan(files, paths, groups, choices) {
  const skipped = new Map(),
    root = directory()
  groups.forEach((group, i) => {
    const choice = choices[i]
    if (choice === null) return
    if (!group.includes(choice)) throw new Error('Choose a copy for each group.')
    for (const id of group) if (id !== choice) skipped.set(id, choice)
  })
  let saved = 0,
    size = 0,
    renamed = 0
  const rows = files.map((file, id) => {
    const original = paths[id]
    const row = { id, original, size: file.size, output: null }
    if (skipped.has(id)) {
      saved += file.size
      row.keptId = skipped.get(id)
      return row
    }
    size += file.size
    const parts = original.split('/')
    const name = parts.pop(),
      out = []
    let dir = root
    for (const raw of parts) {
      if (!dir.children.has(raw))
        dir.children.set(raw, { name: reserve(dir, raw, false), dir: directory() })
      const child = dir.children.get(raw)
      out.push(child.name)
      dir = child.dir
    }
    out.push(reserve(dir, name, true))
    row.output = out.join('/')
    if (row.output !== original) renamed++
    return row
  })
  return { rows, size, saved, renamed, count: files.length - skipped.size }
}
