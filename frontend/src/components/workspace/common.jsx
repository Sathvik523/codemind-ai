import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert } from 'lucide-react'
import { motion } from 'motion/react'

export function EmptyState({ icon: Icon, title, text, children }) {
  return (
    <motion.div className="empty" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <div className="empty-icon">
        <Icon size={24} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {children && <div className="empty-actions">{children}</div>}
    </motion.div>
  )
}

export function Busy({ text }) {
  return (
    <div className="busy">
      <div className="busy-orb">
        <LoaderCircle className="spin" size={22} />
      </div>
      <p>{text}</p>
      <div className="shimmer" />
      <div className="shimmer short" />
    </div>
  )
}

const CALLOUT_ICONS = { success: CircleCheck, warning: TriangleAlert, error: CircleAlert, info: Info }

export function Callout({ type = 'info', title, children }) {
  const Icon = CALLOUT_ICONS[type]
  return (
    <div className={`callout ${type}`}>
      <Icon size={17} />
      <div>
        {title && <strong>{title}</strong>}
        {children && <p>{children}</p>}
      </div>
    </div>
  )
}

export function StaleNote({ show }) {
  if (!show) return null
  return (
    <div className="stale-note">
      <TriangleAlert size={14} /> The code changed after this result. Run it again to update.
    </div>
  )
}

export function OutputBlock({ label, text, tone }) {
  if (!text) return null
  return (
    <div className={`output-block ${tone || ''}`}>
      <span className="output-label">{label}</span>
      <pre>{text}</pre>
    </div>
  )
}
