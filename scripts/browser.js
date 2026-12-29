import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { run } from './check.js'

await run(async ({ page, fit, scan }) => {
  const byId = (id) => page.locator('#' + id)
  const click = (id) => byId(id).click()
  const text = (id) => byId(id).innerText()
  async function save(id, name) {
    const [download] = await Promise.all([page.waitForEvent('download'), click(id)])
    assert.equal(download.suggestedFilename(), name)
    return readFile(await download.path())
  }
  const report = async () => JSON.parse(await save('report', 'keepone.json'))
  const zip = async () => unzipSync(await save('zip', 'keepone.zip'))
  async function select(files) {
    await byId('files').setInputFiles(files)
    await byId('work').waitFor()
    assert.equal(await byId('error').textContent(), '')
  }

  assert.equal(await text('summary'), '12 files scanned · 4 duplicate groups')
  assert.match(await text('result'), /^7 files to keep/)
  await byId('policy').selectOption('newest')
  assert.equal(await page.locator('#choices input').nth(2).isChecked(), true)
  await page.locator('#choices input').nth(1).check()
  assert.equal(await byId('policy').inputValue(), 'custom')
  await click('review')
  await scan()
  await byId('filter').selectOption('excluded')
  assert.equal(await text('range'), '1–5 of 5 files')
  await byId('search').fill('aLpInE')
  assert.equal(await text('range'), '1–2 of 2 files')
  assert.match(await text('reviewRows'), /Backup\/Alpine pass copy.png/)
  assert.match(await text('reviewRows'), /Downloads\/Poster 01.png/)
  await byId('search').fill('pOsTeR')
  assert.equal(await text('range'), '1–1 of 1 file')
  const manifest = await report()
  assert.equal(manifest.count, 7)
  assert.equal(manifest.rows[0].keptId, 1)
  const prints = await zip()
  assert.deepEqual(
    Object.keys(prints),
    manifest.rows.filter((r) => r.output).map((r) => r.output),
  )
  assert.equal(prints['Backup/Alpine pass copy.png'].length, manifest.rows[1].size)
  assert.equal(strFromU8(prints['Prints/Run size.txt']), '150 prints per design\n')
  await byId('policy').selectOption('all')
  assert.equal(await text('saving'), 'All files included')
  assert.equal(Object.keys(await zip()).length, 12)
  await fit(390)
  await page.locator('#groups button').last().click()
  assert.match(await text('choices'), /Paper notes/)
  await scan()
  await click('clear')
  await byId('blank').waitFor()
  assert.equal(await page.locator('#groups button').count(), 0)

  const file = (name, str) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(str) })
  const long = 'q'.repeat(160) + '.txt'
  await select([
    file('case.txt', 'content'),
    file('Case.txt', 'changed'),
    file(long, 'content'),
    file('a', ''),
    file('b', ''),
  ])
  assert.equal(await text('summary'), '5 files scanned · 2 duplicate groups')
  assert.match(await text('notice'), /1 path adjusted/)
  await fit(320)
  await click('review')
  await fit(320)
  await byId('filter').selectOption('renamed')
  assert.match(await text('reviewRows'), /Case \(2\).txt/)
  await page.keyboard.press('Escape')
  const saved = await zip()
  assert.deepEqual(Object.keys(saved), ['case.txt', 'Case (2).txt', 'a'])
  assert.equal(strFromU8(saved['Case (2).txt']), 'changed')
  assert.equal(strFromU8(saved['case.txt']), 'content')
  assert.equal(saved.a.length, 0)
  await page.evaluate(() => {
    const transfer = new DataTransfer()
    for (const [path, content] of [
      ['Studio/Prints/old.txt', 'same'],
      ['Studio/Backup/new.txt', 'same'],
      ['Studio/Prints/新.txt', 'new!'],
    ]) {
      const file = new File([content], path.split('/').pop(), {
        lastModified: transfer.files.length + 1,
      })
      Object.defineProperty(file, 'webkitRelativePath', { value: path })
      transfer.items.add(file)
    }
    const input = document.getElementById('folder')
    input.files = transfer.files
    input.dispatchEvent(new Event('change'))
  })
  await byId('work').waitFor()
  assert.equal(await text('summary'), '3 files scanned · 1 duplicate group')
  await byId('policy').selectOption('newest')
  const nested = await zip()
  assert.deepEqual(Object.keys(nested), ['Studio/Backup/new.txt', 'Studio/Prints/新.txt'])
  assert.equal(strFromU8(nested['Studio/Backup/new.txt']), 'same')
  assert.equal(strFromU8(nested['Studio/Prints/新.txt']), 'new!')

  // A single large file has no possible matches. Reuse one Blob to cross
  // the ZIP limit without reading a large fixture or writing it to disk.
  await page.evaluate(() => {
    const block = new Blob([new Uint8Array(1024 * 1024)])
    const file = new File([...Array(256).fill(block), 'x'], 'large.bin')
    const transfer = new DataTransfer()
    transfer.items.add(file)
    const input = document.getElementById('files')
    input.files = transfer.files
    input.dispatchEvent(new Event('change'))
  })
  await byId('work').waitFor()
  assert.equal(await text('summary'), '1 file scanned · 0 duplicate groups')
  assert.ok(await byId('zip').isDisabled())
  assert.match(await text('notice'), /256 MiB/)
  await click('review')
  const large = await report()
  assert.equal(large.size, 256 * 1024 * 1024 + 1)
  assert.equal(large.rows[0].output, 'large.bin')

  await select(Array.from({ length: 55 }, (_, i) => file('part-' + i + '.txt', 'row' + i)))
  assert.ok(await byId('zip').isEnabled())
  assert.ok(await byId('notice').isHidden())
  await byId('empty').waitFor()
  assert.match(await text('result'), /^55 files to keep/)
  await click('review')
  await click('next')
  assert.equal(await text('range'), '51–55 of 55 files')
  await click('prev')
  await byId('search').fill('no-such-name')
  assert.equal(await text('range'), 'No files match')
  await click('closeReview')
  await click('showSample')
  await byId('sample').waitFor()
  assert.equal(await text('summary'), '12 files scanned · 4 duplicate groups')
})
