/* CodeMind AI - runs Python in the browser with Pyodide (WebAssembly).
 * Runs in a (module) Web Worker so an infinite loop never freezes the page: the main thread
 * terminates this worker after a time limit and starts a fresh one.
 */
const PYODIDE_VERSION = '314.0.8'
const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`

// Pyodide 314+ must run in a *module* worker (started with { type: 'module' }).
async function init() {
  const { loadPyodide } = await import(`${PYODIDE_URL}pyodide.mjs`)
  return loadPyodide({ indexURL: PYODIDE_URL })
}

const pyodideReady = init()
pyodideReady.then(
  () => self.postMessage({ type: 'ready', version: PYODIDE_VERSION }),
  (err) => self.postMessage({ type: 'load-error', message: String(err && err.message ? err.message : err) }),
)

/** Keep only the part of a traceback that belongs to the user's program. */
function cleanTraceback(message) {
  const lines = String(message || '').split('\n')
  const first = lines.findIndex((line) => line.includes('File "main.py"') || line.includes('File "<exec>"'))
  if (first === -1) return lines.slice(-3).join('\n').trim()
  return ['Traceback (most recent call last):', ...lines.slice(first)]
    .join('\n')
    .replaceAll('File "<exec>"', 'File "main.py"')
    .trim()
}

self.onmessage = async (event) => {
  const { id, code, stdin } = event.data
  const pyodide = await pyodideReady
  const stdout = []
  const stderr = []
  let stdinUsed = false

  pyodide.setStdout({ batched: (text) => stdout.push(text) })
  pyodide.setStderr({ batched: (text) => stderr.push(text) })
  pyodide.setStdin({
    stdin: () => {
      if (stdinUsed || !stdin) return undefined // end of input -> EOFError, like a real terminal
      stdinUsed = true
      return stdin
    },
  })

  const namespace = pyodide.globals.get('dict')()
  namespace.set('__name__', '__main__')
  const started = performance.now()
  let status = 'success'
  let exitCode = 0

  try {
    await pyodide.runPythonAsync(code, { globals: namespace, filename: 'main.py' })
  } catch (err) {
    const message = String(err && err.message ? err.message : err)
    const exit = message.match(/SystemExit: ?(\d*)\s*$/)
    if (exit) {
      exitCode = exit[1] ? Number(exit[1]) : 0
      status = exitCode === 0 ? 'success' : 'runtime_error'
    } else {
      status = 'runtime_error'
      exitCode = 1
      stderr.push(cleanTraceback(message))
    }
  } finally {
    namespace.destroy()
  }

  self.postMessage({
    type: 'result',
    id,
    status,
    exitCode,
    stdout: stdout.length ? stdout.join('\n') + '\n' : '',
    stderr: stderr.join('\n'),
    timeMs: Math.round(performance.now() - started),
  })
}
