import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import {
  scan,
  choose,
  sameBytes,
  plan,
  validate,
  bytes,
  BLOCK,
  MAX_FILES,
  ZIP_LIMIT,
} from '../src/core.js'
import { archive } from '../src/zip.js'

const item = (data, name = 'item', lastModified = 1) => new File([data], name, { lastModified })
const contents = (values) => values.map((v, i) => item(v, 'file-' + i))
const planned = (names) => plan(contents(names), names, [], []).rows.map((r) => r.output)

test('empty selections and oversized collections fail before reading', () => {
  assert.throws(() => validate([]), /Choose/)
  assert.throws(() => validate(Array(MAX_FILES + 1).fill({ size: 0 })), /10,000/)
  assert.throws(() => validate([{ size: Number.MAX_SAFE_INTEGER }, { size: 1 }]), /smaller/)
  validate(Array(MAX_FILES).fill({ size: 0 }))
})
test('sizes use binary units', () => {
  assert.deepEqual([0, 1, 1024, 1536, ZIP_LIMIT, 2 ** 40].map(bytes), [
    '0 bytes',
    '1 byte',
    '1 KiB',
    '1.5 KiB',
    '256 MiB',
    '1 TiB',
  ])
})
test('never read singletons and allow empty files', async () => {
  const files = [{ size: 12345 }, { size: 231 }, item(''), item('')]
  const calls = []
  assert.deepEqual(await scan(files, (done, total) => calls.push([done, total])), [[2, 3]])
  assert.deepEqual(calls.at(-1), [4, 4])
})
test('compare unaligned tails, the last byte and block boundaries', async () => {
  for (const length of [1, 2, 3, 4, 5, 32768, BLOCK - 1, BLOCK, BLOCK + 3, BLOCK * 2 + 1]) {
    const data = new Uint8Array(length)
    const reference = item(data)
    assert.ok(await sameBytes(reference, item(data)))
    data[length - 1] = 1
    assert.equal(await sameBytes(reference, item(data)), false)
  }
  assert.equal(await sameBytes(item('x'), item('xx')), false)
})
test('a failed read never turns into a match', async () => {
  const changed = { size: 2, slice: () => new Blob(['a']) }
  await assert.rejects(scan([item('ab'), changed]), /changed/)
})
test('split large groups on later blocks and sort by recoverable bytes', async () => {
  const big = 'x'.repeat(BLOCK + 32768)
  const files = contents([
    'abc',
    'abc',
    big + 'a',
    big + 'b',
    big + 'a',
    big + 'b',
    big + 'c',
    'abc',
  ])
  assert.deepEqual(await scan(files), [
    [2, 4],
    [3, 5],
    [0, 1, 7],
  ])
})
test('a matching filter result is never sufficient to exclude a file', async () => {
  assert.deepEqual(
    await scan(contents(['abc', 'abc', 'xyz', 'xya', 'xyz']), undefined, async () => 0),
    [
      [0, 1],
      [2, 4],
    ],
  )
})
test('differing prefixes in a large bucket require only one read each', async () => {
  const reads = []
  const files = Array.from({ length: 40 }, (_, i) => ({
    size: 32 * BLOCK,
    slice: (a, b) => {
      reads.push([a, b])
      return new Blob([new Uint8Array(b - a).fill(i)])
    },
  }))
  assert.deepEqual(await scan(files), [])
  assert.equal(reads.length, files.length)
  assert.ok(reads.every(([a, b]) => a === 0 && b === 32768))
})
test('newest and oldest use stable ties, and each group can be overridden', () => {
  const files = [
    item('x', 'a', 2),
    item('x', 'b', 3),
    item('x', 'c', 3),
    item('yz', 'd', 1),
    item('yz', 'e', 0),
    item('unique', 'f'),
  ]
  const groups = [
      [0, 1, 2],
      [3, 4],
    ],
    paths = files.map((f) => f.name)
  assert.deepEqual(choose(files, groups, 'newest'), [1, 3])
  assert.deepEqual(choose(files, groups, 'oldest'), [0, 4])
  assert.deepEqual(choose(files, groups, 'first'), [0, 3])
  assert.deepEqual(choose(files, groups, 'all'), [null, null])
  assert.throws(() => plan(files, paths, groups, [5, 4]), /Choose/)
  const result = plan(files, paths, groups, [2, null])
  assert.deepEqual(
    result.rows.map((r) => r.output),
    [null, null, 'c', 'd', 'e', 'f'],
  )
  assert.deepEqual([result.saved, result.size, result.count], [2, 11, 4])
})
test('prevent directory and file collisions in either input order', () => {
  assert.deepEqual(planned(['x', 'x/n', 'x/m', 'X/m', 'x (2)', 'y/z', 'Y']), [
    'x',
    'x (2)/n',
    'x (2)/m',
    'X (3)/m',
    'x (2) (2)',
    'y/z',
    'Y (2)',
  ])
})
test('avoid device names, dot segments, absolute paths and trailing dots', () => {
  const names = planned([
    'CON.txt',
    'aux',
    'Lpt1.log',
    'x?.txt',
    'a\\b',
    '../hi',
    '/path',
    'C:/foo',
    ' . . ',
    'A... ',
    'a',
    '\u202eab',
  ])
  assert.deepEqual(names, [
    '_CON.txt',
    '_aux',
    '_Lpt1.log',
    'x_.txt',
    'a_b',
    '_/hi',
    '_ (2)/path',
    'C_/foo',
    '_ (3)',
    'A',
    'a (2)',
    '_ab',
  ])
})
test('avoid case, Unicode, manual suffix and length collisions', () => {
  const names = planned([
    'e\u0301.txt',
    'É.TXT',
    'é (3).txt',
    'é.txt',
    '.env',
    '.env',
    '🌻'.repeat(80),
    '🌻'.repeat(90),
  ])
  assert.deepEqual(names.slice(0, 6), [
    'é.txt',
    'É (2).TXT',
    'é (3).txt',
    'é (4).txt',
    '.env',
    '.env (2)',
  ])
  assert.equal(new Set(names.map((n) => n.normalize().toUpperCase())).size, names.length)
  assert.ok(names.every((n) => Buffer.byteLength(n) <= 255 && !n.includes('�')))
})
test('shortening long file names keeps their extension and suffixes collisions', () => {
  const base = '文'.repeat(82)
  const names = planned([base + 'A.pdf', base + 'B.PDF', base + 'a.xlsx', base + 'a.csv'])
  assert.deepEqual(names, [
    '文'.repeat(72) + '.pdf',
    '文'.repeat(72) + ' (2).PDF',
    '文'.repeat(71) + '.xlsx',
    '文'.repeat(72) + '.csv',
  ])
  assert.ok(names.every((name) => Buffer.byteLength(name) <= 255))
})
test('round-trip a ZIP containing empty, renamed, Unicode and multi-block files', async () => {
  const binary = new Uint8Array(2 * BLOCK + 3).fill(220)
  const files = contents(['', 'a', 'b', 'a', binary]),
    paths = ['empty', 'test.txt', 'TEST.txt', 'dup', 'test/桜.jpg']
  const groups = await scan(files)
  const result = plan(files, paths, groups, choose(files, groups, 'first'))
  const progress = []
  const blob = await archive(files, result, (n, total) => progress.push([n, total]))
  const actual = unzipSync(new Uint8Array(await blob.arrayBuffer()))
  assert.deepEqual(Object.keys(actual), ['empty', 'test.txt', 'TEST (2).txt', 'test/桜.jpg'])
  assert.deepEqual(progress.at(-1), [4, 4])
  for (const row of result.rows)
    if (row.output)
      assert.deepEqual(actual[row.output], new Uint8Array(await files[row.id].arrayBuffer()))
})
test('refuse oversized ZIPs without reading data', async () => {
  await assert.rejects(archive([], { size: ZIP_LIMIT + 1 }), /256 MiB/)
  await assert.rejects(archive([], { size: 1, rows: [{ output: 'ü'.repeat(32768) }] }), /too long/)
})
test('seeded mixed collections agree with a reference grouping by content', async () => {
  let seed = 34
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 12
  for (let i = 0; i < 30; i++) {
    const values = Array.from({ length: 15 + (rand() % 50) }, () => String(rand() % 20))
    const canonical = (groups) => groups.map((g) => g.join(',')).sort()
    const reference = [...new Set(values)]
      .map((v) => values.flatMap((value, id) => (value === v ? [id] : [])))
      .filter((g) => g.length > 1)
    assert.deepEqual(canonical(await scan(contents(values))), canonical(reference))
  }
})
