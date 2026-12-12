// Client for the CodeMind AI backend.
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8001').replace(/\/+$/, '')

export class ApiError extends Error {}

async function request(path, { method = 'GET', body, timeoutMs = 90000 } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
  } catch (err) {
    if (err.name === 'AbortError') throw new ApiError('The server took too long to answer. Please try again.')
    throw new ApiError(
      "Can't reach the CodeMind AI server. Make sure the backend is running (start.bat starts it).",
    )
  } finally {
    clearTimeout(timer)
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    // not JSON
  }
  if (!response.ok) {
    const detail = data?.detail
    if (Array.isArray(detail) && detail[0]?.msg) {
      throw new ApiError(detail[0].msg.replace(/^Value error, /, ''))
    }
    throw new ApiError(typeof detail === 'string' ? detail : `Server error (${response.status}).`)
  }
  return data
}

export const api = {
  health: () => request('/api/health', { timeoutMs: 20000 }),
  analyze: (body) => request('/api/analyze', { method: 'POST', body }),
  hints: (body) => request('/api/hints', { method: 'POST', body }),
  fix: (body) => request('/api/fix', { method: 'POST', body }),
  tests: (body) => request('/api/tests', { method: 'POST', body }),
  complexity: (body) => request('/api/complexity', { method: 'POST', body }),
  chat: (body) => request('/api/chat', { method: 'POST', body }),
  githubPublish: (body) => request('/api/github/publish', { method: 'POST', body, timeoutMs: 60000 }),
  run: (body) => request('/api/run', { method: 'POST', body, timeoutMs: 60000 }),
  runTests: (body) => request('/api/run-tests', { method: 'POST', body, timeoutMs: 120000 }),
}
