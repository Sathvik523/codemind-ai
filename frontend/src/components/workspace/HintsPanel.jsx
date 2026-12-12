import { ChevronRight, Lightbulb, WandSparkles } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import RichText from './RichText.jsx'
import { Busy, Callout, EmptyState, StaleNote } from './common.jsx'

export default function HintsPanel({ hints, busy, stale, onGetHints, onRevealNext, onShowFix }) {
  if (busy) return <Busy text="Your tutor is thinking of a good hint…" />
  if (!hints) {
    return (
      <EmptyState
        icon={Lightbulb}
        title="Learn by fixing it yourself"
        text="Get up to three hints, from a gentle nudge to a precise pointer. They never show the answer, so you find the bug yourself."
      >
        <button type="button" className="btn btn-primary" onClick={onGetHints}>
          <Lightbulb size={17} /> Get my first hint
        </button>
      </EmptyState>
    )
  }
  if (hints.ai_status !== 'success') return <Callout type="warning">{hints.ai_message}</Callout>

  const shown = hints.list.slice(0, hints.revealed)
  const remaining = hints.list.length - hints.revealed

  return (
    <div className="panel-body">
      <StaleNote show={stale} />
      <div className="hint-progress">
        {hints.list.map((hint) => (
          <span key={hint.level} className={hint.level <= hints.revealed ? 'on' : ''} />
        ))}
        <small>
          {hints.revealed} of {hints.list.length} hints used
        </small>
      </div>

      <ol className="hint-list">
        <AnimatePresence initial={false}>
          {shown.map((hint) => (
            <motion.li
              key={hint.level}
              className="hint"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            >
              <span className="hint-level">{hint.level}</span>
              <div>
                <h4>
                  <RichText text={hint.title} />
                </h4>
                <p>
                  <RichText text={hint.text} />
                </p>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>

      <div className="panel-actions">
        {remaining > 0 ? (
          <button type="button" className="btn btn-secondary" onClick={onRevealNext}>
            Show hint {hints.revealed + 1} <ChevronRight size={16} />
          </button>
        ) : (
          <span className="muted">That was the last hint. Try fixing it in the editor.</span>
        )}
        <button type="button" className="btn btn-ghost" onClick={onShowFix}>
          <WandSparkles size={16} /> {remaining > 0 ? 'Skip to the fix' : 'Still stuck? See the fix'}
        </button>
      </div>
    </div>
  )
}
