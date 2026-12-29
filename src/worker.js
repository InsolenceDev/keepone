import { scan, plan } from './core.js'
import { archive } from './zip.js'

self.onmessage = async ({ data }) => {
  const { files, paths } = data
  let last = -Infinity
  function progress(done, total) {
    if (performance.now() - last > 100 || done === total) {
      self.postMessage({ type: 'progress', done, total })
      last = performance.now()
    }
  }
  try {
    if (data.type === 'scan') {
      const groups = await scan(files, progress)
      self.postMessage({ type: 'groups', groups })
    } else if (data.type === 'zip') {
      const blob = await archive(files, plan(files, paths, data.groups, data.choices), progress)
      self.postMessage({ type: 'zip', blob })
    }
  } catch (error) {
    self.postMessage({
      type: 'error',
      message:
        error instanceof DOMException
          ? 'Could not read a file. Check that it is still available and choose the files again.'
          : error.message,
    })
  }
}
