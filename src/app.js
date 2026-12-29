import { bytes, choose, plan, validate, ZIP_LIMIT } from './core.js'
import { sample } from './sample.js'

const $ = (id) => document.getElementById(id)
const make = (tag, text, css) => {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  if (css) node.className = css
  return node
}
let state,
  worker,
  request = 0
const images = new Map()
const date = new Intl.DateTimeFormat('en', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
const plural = (n, word) => n.toLocaleString('en') + ' ' + word + (n === 1 ? '' : 's')

function release() {
  for (const url of images.values()) URL.revokeObjectURL(url)
  images.clear()
  $('groups').replaceChildren()
  $('choices').replaceChildren()
  $('preview').replaceChildren()
  state = null
}

function thumbnail(id) {
  const file = state.files[id]
  const fallback = () => $('generic').content.firstElementChild.cloneNode(true)
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) return fallback()
  if (!images.has(id)) images.set(id, URL.createObjectURL(file))
  const el = make('img')
  el.alt = ''
  el.loading = 'lazy'
  el.onerror = () => el.replaceWith(fallback())
  el.src = images.get(id)
  return el
}

function drawList() {
  const { files, groups, active } = state
  $('groups').replaceChildren()
  groups.forEach((group, index) => {
    const button = make('button')
    button.type = 'button'
    button.setAttribute('aria-pressed', String(index === active))
    const stack = make('span', null, 'stack')
    stack.append(thumbnail(group[0]))
    const labels = make('span')
    const name = make('bdi', files[group[0]].name)
    name.title = name.textContent
    labels.append(
      name,
      make('small', group.length + ' copies · ' + bytes(files[group[0]].size) + ' each'),
    )
    button.append(stack, labels)
    button.addEventListener('click', () => {
      $('groups').children[state.active].setAttribute('aria-pressed', 'false')
      button.setAttribute('aria-pressed', 'true')
      state.active = index
      drawGroup()
      if (matchMedia('(max-width: 760px)').matches)
        button.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
    $('groups').append(button)
  })
}

function drawGroup() {
  const { files, paths, groups, choices, active } = state
  const group = groups[active]
  $('title').textContent = 'Which copy should stay?'
  $('preview').replaceChildren(thumbnail(group[0]))
  $('size').textContent = bytes(files[group[0]].size) + ' per file'
  $('choices').replaceChildren()
  for (const id of [...group, null]) {
    const label = make('label'),
      input = make('input')
    input.type = 'radio'
    input.name = 'keep'
    input.checked = choices[active] === id
    input.addEventListener('change', () => {
      choices[active] = id
      $('policy').value = 'custom'
      totals()
    })
    label.append(input)
    if (id === null) {
      label.className = 'every'
      label.append('Keep all ' + group.length + ' copies')
    } else {
      const item = make('span')
      const name = make('bdi', files[id].name)
      const parent = paths[id].includes('/')
        ? paths[id].slice(0, paths[id].lastIndexOf('/'))
        : 'Selected files'
      const path = make('small')
      path.append($('folderIcon').content.cloneNode(true), make('bdi', parent))
      const stamp = make('time', date.format(new Date(files[id].lastModified)))
      stamp.title = new Date(files[id].lastModified).toUTCString()
      item.append(name, path)
      label.append(item, stamp)
    }
    $('choices').append(label)
  }
  $('choices').scrollTop = 0
}

function totals() {
  const { files, paths, groups, choices } = state
  const output = plan(files, paths, groups, choices)
  state.output = output
  $('result').textContent = plural(output.count, 'file') + ' to keep · ' + bytes(output.size)
  const diff = files.length - output.count
  $('saving').textContent = diff
    ? plural(diff, 'duplicate') + ' excluded · ' + bytes(output.saved) + ' saved'
    : 'All files included'
  const warnings = []
  if (output.renamed)
    warnings.push(
      plural(output.renamed, 'path') +
        ' adjusted for ZIP compatibility. Choose Review files to see the new names.',
    )
  $('zip').disabled = output.size > ZIP_LIMIT
  if ($('zip').disabled)
    warnings.push(
      'ZIP exceeds 256 MiB. Choose Review files to save a report or select fewer files.',
    )
  $('notice').textContent = warnings.join(' ')
  $('notice').hidden = !warnings.length
  $('status').textContent = ''
}

function results(files, paths, groups, example) {
  release()
  state = { files, paths, groups, example, choices: choose(files, groups, 'first'), active: 0 }
  $('sample').hidden = !example
  $('showSample').hidden = example
  $('summary').textContent =
    plural(files.length, 'file') + ' scanned · ' + plural(groups.length, 'duplicate group')
  $('policy').value = 'first'
  $('layout').hidden = !groups.length
  $('empty').hidden = !!groups.length
  if (groups.length) {
    drawList()
    drawGroup()
    $('groups').scrollTop = $('groups').scrollLeft = 0
  }
  totals()
}

function download(blob, name) {
  const a = make('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  $('status').textContent = 'Download requested for ' + name + '.'
}

function stop(message = '') {
  request++
  worker?.terminate()
  worker = null
  $('busy').hidden = true
  $('work').hidden = !state
  $('blank').hidden = !!state
  $('error').textContent = message
  $('status').textContent = ''
}

function start(data, example = false) {
  $('reviewDialog').close()
  stop()
  const zip = data.type === 'zip'
  $('busy').hidden = false
  $('work').hidden = $('blank').hidden = true
  $('progress').textContent = zip ? 'Building ZIP…' : 'Comparing files…'
  try {
    validate(data.files)
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    const current = request
    worker.onerror = () => {
      if (current === request) stop('Processing stopped. Try a smaller selection.')
    }
    worker.onmessage = ({ data: reply }) => {
      if (current !== request) return
      if (reply.type === 'progress') {
        $('progress').textContent =
          (zip ? 'Packing' : 'Comparing') + ' files · ' + reply.done + ' of ' + reply.total
      } else if (reply.type === 'error') stop(reply.message)
      else if (reply.type === 'groups') {
        results(data.files, data.paths, reply.groups, example)
        stop()
        $('status').textContent = example ? '' : $('summary').textContent
      } else if (reply.type === 'zip') {
        stop()
        download(reply.blob, 'keepone.zip')
      }
    }
    worker.postMessage(data)
  } catch (error) {
    stop(error.message)
  }
}

async function demo() {
  stop()
  const current = request
  $('work').hidden = $('blank').hidden = true
  $('busy').hidden = false
  $('progress').textContent = 'Preparing example…'
  try {
    const data = await sample()
    if (request === current) start({ type: 'scan', ...data }, true)
  } catch {
    if (request === current) stop('Example unavailable. Choose your own files above.')
  }
}

function load(files) {
  if (!files.length) return
  start({ type: 'scan', files, paths: files.map((f) => f.webkitRelativePath || f.name) })
}
$('chooseFiles').onclick = () => $('files').click()
$('chooseFolder').onclick = () => $('folder').click()
$('chooseFolder').hidden = !('webkitdirectory' in $('folder'))
for (const id of ['files', 'folder']) {
  $(id).onchange = (event) => {
    load([...event.target.files])
    event.target.value = ''
  }
}
document.addEventListener('dragover', (e) => e.preventDefault())
document.addEventListener('drop', (event) => {
  event.preventDefault()
  if ([...event.dataTransfer.items].some((item) => item.webkitGetAsEntry?.()?.isDirectory)) {
    stop('For folders, use Choose folder above to include files in subfolders.')
    return
  }
  load([...event.dataTransfer.files])
})
$('policy').onchange = () => {
  state.choices = choose(state.files, state.groups, $('policy').value)
  drawGroup()
  totals()
}
$('zip').onclick = () => {
  const { files, paths, choices, groups } = state
  start({ type: 'zip', files, paths, choices, groups })
}
const pageSize = 50
let startRow = 0
function review(offset = 0) {
  startRow = offset
  const { rows } = state.output
  const query = $('search').value.normalize().toLowerCase().trim()
  const filter = $('filter').value
  const visible = rows.filter(({ original, output, keptId }) => {
    if ((filter === 'included' && !output) || (filter === 'excluded' && output)) return false
    if (filter === 'renamed' && (!output || output === original)) return false
    // An excluded row shows where the retained copy will land in the ZIP.
    return (
      !query ||
      [original, output ?? rows[keptId].output].some((path) =>
        path.normalize().toLowerCase().includes(query),
      )
    )
  })
  const end = Math.min(offset + pageSize, visible.length)
  const list = $('reviewRows')
  list.replaceChildren()
  for (const row of visible.slice(offset, end)) {
    const item = make('div')
    const renamed = row.output && row.original !== row.output
    const action = make('strong', !row.output ? 'Excluded' : renamed ? 'Adjusted' : 'Included')
    if (!row.output) action.className = 'excluded'
    const paths = make('div')
    paths.append(make('bdi', row.original))
    if (!row.output || renamed) {
      const detail = make('small', renamed ? 'ZIP path → ' : 'Kept copy → ')
      detail.append(make('bdi', row.output || rows[row.keptId].output))
      paths.append(detail)
    }
    item.append(action, paths, make('small', bytes(row.size)))
    list.append(item)
  }
  list.scrollTop = 0
  $('range').textContent = visible.length
    ? offset + 1 + '–' + end + ' of ' + plural(visible.length, 'file')
    : 'No files match'
  $('prev').disabled = !offset
  $('next').disabled = end >= visible.length
}
$('review').onclick = () => {
  $('filter').value = 'all'
  $('search').value = ''
  review()
  $('reviewDialog').showModal()
}
$('closeReview').onclick = () => $('reviewDialog').close()
$('reviewDialog').onclose = () => {
  $('reviewRows').replaceChildren()
  $('search').value = ''
}
$('search').oninput = $('filter').onchange = () => review()
$('next').onclick = () => review(startRow + pageSize)
$('prev').onclick = () => review(startRow - pageSize)
$('report').onclick = () => {
  const { output, groups } = state
  download(
    new Blob([JSON.stringify({ groups, ...output }, null, 2)], { type: 'application/json' }),
    'keepone.json',
  )
  $('reviewDialog').close()
}
$('cancel').onclick = () => stop()
$('clear').onclick = () => {
  release()
  stop()
  $('chooseFiles').focus()
}
$('again').onclick = $('showSample').onclick = demo
demo()
