// Review history, stored in this browser (localStorage). No account or database needed.
import { useSyncExternalStore } from 'react'

const KEY = 'codemind-history-v1'
const MAX_ENTRIES = 60
const listeners = new Set()
let cache = null

function read() {
  if (cache) return cache
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '[]')
    cache = Array.isArray(parsed) ? parsed : []
  } catch {
    cache = []
  }
  return cache
}

function write(entries) {
  cache = entries.slice(0, MAX_ENTRIES)
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    // Storage full: drop the saved panel results of older reviews (their summaries stay).
    try {
      const slim = cache.map((entry, i) => (i < 10 ? entry : { ...entry, saved: undefined }))
      localStorage.setItem(KEY, JSON.stringify(slim))
      cache = slim
    } catch {
      // Still blocked: keep the in-memory copy for this visit.
    }
  }
  listeners.forEach((fn) => fn())
}

function subscribe(fn) {
  listeners.add(fn)
  const onStorage = (event) => {
    if (event.key === KEY) {
      cache = null
      fn()
    }
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', onStorage)
  }
}

export function useHistory() {
  return useSyncExternalStore(subscribe, read, () => [])
}

export function getEntry(id) {
  return read().find((entry) => entry.id === id) || null
}

export function guessTitle(language, code) {
  const patterns = {
    python: /^\s*(?:def|class)\s+(\w+)/m,
    java: /\bclass\s+(\w+)/,
    c: /^\s*[\w*\s]+?\b(\w+)\s*\([^;]*\)\s*\{/m,
  }
  const match = code.match(patterns[language])
  if (match && match[1] !== 'main') return match[1]
  const firstLine = code.split('\n').find((line) => line.trim() && !line.trim().startsWith('#include'))
  return (firstLine || 'Untitled').trim().slice(0, 40)
}

/** Create or update an entry. Returns the entry id. */
export function saveEntry(id, patch) {
  const entries = read()
  const now = new Date().toISOString()
  const existing = id ? entries.find((entry) => entry.id === id) : null
  if (existing) {
    const updated = { ...existing, ...patch, updatedAt: now }
    write([updated, ...entries.filter((entry) => entry.id !== id)])
    return id
  }
  const newId = crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random())
  write([{ id: newId, createdAt: now, updatedAt: now, hintsUsed: 0, ...patch }, ...entries])
  return newId
}

export function deleteEntry(id) {
  write(read().filter((entry) => entry.id !== id))
}

export function clearHistory() {
  write([])
}
