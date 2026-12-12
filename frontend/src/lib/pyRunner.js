// Manages the in-browser Python worker (public/py-worker.js).
const WORKER_URL = `${import.meta.env.BASE_URL}py-worker.js`
const LOAD_TIMEOUT_MS = 60000

let worker = null
let readyPromise = null
let status = 'idle' // idle | loading | ready | error
const listeners = new Set()
const pending = new Map()
let nextId = 1

function setStatus(next) {
  status = next
  listeners.forEach((fn) => fn(status))
}

export function getPythonStatus() {
  return status
}

export function onPythonStatus(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function startWorker() {
  setStatus('loading')
  worker = new Worker(WORKER_URL, { type: 'module' })
  readyPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Loading the Python engine timed out.')), LOAD_TIMEOUT_MS)
    worker.onmessage = (event) => {
      const msg = event.data
      if (msg.type === 'ready') {
        clearTimeout(timer)
        setStatus('ready')
        resolve()
      } else if (msg.type === 'load-error') {
        clearTimeout(timer)
        reject(new Error(msg.message))
      } else if (msg.type === 'result') {
        const job = pending.get(msg.id)
        if (job) {
          pending.delete(msg.id)
          job.resolve(msg)
        }
      }
    }
    worker.onerror = (event) => {
      clearTimeout(timer)
      reject(new Error(event.message || 'The Python engine failed to start.'))
    }
  }).catch((err) => {
    setStatus('error')
    worker?.terminate()
    worker = null
    throw err
  })
  return readyPromise
}

/** Start loading Python in the background (e.g. when the Workspace opens). */
export function warmUpPython() {
  if (!worker) startWorker().catch(() => {})
}

function restartWorker() {
  worker?.terminate()
  worker = null
  pending.forEach((job) => job.resolve({ status: 'error', stdout: '', stderr: 'Python engine restarted.' }))
  pending.clear()
}

/**
 * Run Python code in the browser.
 * Resolves to { status, stdout, stderr, exitCode, timeMs, runner: 'browser' }.
 * Rejects only if the engine cannot load (e.g. no internet) - callers then use the server.
 */
export async function runPython(code, stdin = '', { timeoutMs = 8000 } = {}) {
  if (!worker) startWorker()
  await readyPromise
  const id = nextId++
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      restartWorker()
      startWorker().catch(() => {})
      resolve({
        status: 'timeout',
        stdout: '',
        stderr: '',
        exitCode: null,
        timeMs: timeoutMs,
        runner: 'browser',
        message: `Stopped after ${timeoutMs / 1000} seconds (possible infinite loop or waiting for input).`,
      })
    }, timeoutMs)
    pending.set(id, {
      resolve: (msg) => {
        clearTimeout(timer)
        resolve({ ...msg, runner: 'browser' })
      },
    })
    worker.postMessage({ id, code, stdin })
  })
}
