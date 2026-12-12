// Shared backend health status (checked once, refreshable).
import { useEffect, useSyncExternalStore } from 'react'
import { api } from './api.js'

let state = { status: 'checking', data: null }
const listeners = new Set()
let inflight = null

function set(next) {
  state = next
  listeners.forEach((fn) => fn())
}

export function refreshHealth() {
  if (inflight) return inflight
  inflight = api
    .health()
    .then((data) => set({ status: 'online', data }))
    .catch(() => set({ status: 'offline', data: null }))
    .finally(() => {
      inflight = null
    })
  return inflight
}

export function useHealth() {
  const snapshot = useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => state,
    () => state,
  )
  useEffect(() => {
    if (state.status === 'checking' && !inflight) refreshHealth()
  }, [])
  return snapshot
}
