// Light/dark theme stored in localStorage. index.html applies it before first paint.
import { useSyncExternalStore } from 'react'

const KEY = 'codemind-theme'
const listeners = new Set()

function current() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

export function setTheme(theme) {
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem(KEY, theme)
  } catch {
    // ignore
  }
  listeners.forEach((fn) => fn())
}

export function useTheme() {
  const theme = useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    current,
    () => 'light',
  )
  return [theme, () => setTheme(theme === 'dark' ? 'light' : 'dark')]
}
