// Shared animation presets.
export const listItem = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] } },
}

export const stagger = { show: { transition: { staggerChildren: 0.06 } } }
