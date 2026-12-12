import { Copy, FlaskConical, Lightbulb, Lock, Play, Replace, WandSparkles } from 'lucide-react'
import { motion } from 'motion/react'
import { CodeDiff } from './CodeEditor.jsx'
import RichText from './RichText.jsx'
import { Busy, Callout, EmptyState, StaleNote } from './common.jsx'
import { listItem, stagger } from '../../lib/motion.js'

const VALIDATION = {
  valid: { type: 'success', title: 'Fix verified' },
  invalid: { type: 'error', title: 'The fix still has a compile error' },
  not_checked: { type: 'info', title: 'Not compiled on this server' },
}

export default function FixPanel({
  language,
  fix,
  busy,
  stale,
  locked,
  hintsUsed,
  onGetFix,
  onShowHints,
  onUseFix,
  onCopy,
  onRunFix,
  onProve,
}) {
  if (busy) return <Busy text="Writing a corrected version and checking that it compiles…" />

  if (!fix && locked) {
    return (
      <EmptyState
        icon={Lock}
        title="Try the hints first"
        text={`Learning mode is on. Working it out yourself helps you remember it. You've used ${hintsUsed} of 3 hints.`}
      >
        <button type="button" className="btn btn-primary" onClick={onShowHints}>
          <Lightbulb size={17} /> Show me a hint
        </button>
        <button type="button" className="btn btn-ghost" onClick={onGetFix}>
          Reveal the fix anyway
        </button>
      </EmptyState>
    )
  }

  if (!fix) {
    return (
      <EmptyState
        icon={WandSparkles}
        title="Get a corrected version"
        text="Gemini fixes the bugs, keeps your style, explains every change, and the compiler checks the result."
      >
        <button type="button" className="btn btn-primary" onClick={onGetFix}>
          <WandSparkles size={17} /> Generate fix
        </button>
      </EmptyState>
    )
  }

  if (fix.ai_status !== 'success') return <Callout type="warning">{fix.ai_message}</Callout>

  const v = VALIDATION[fix.validation]
  return (
    <div className="panel-body">
      <StaleNote show={stale} />
      <Callout type={v.type} title={v.title}>
        {fix.validation_message}
      </Callout>
      <p className="fix-summary">
        <RichText text={fix.summary} />
      </p>
      {fix.changes.length > 0 && (
        <motion.ul className="change-list" initial="hidden" animate="show" variants={stagger}>
          {fix.changes.map((change, i) => (
            <motion.li key={i} variants={listItem}>
              <RichText text={change} />
            </motion.li>
          ))}
        </motion.ul>
      )}
      <div className="diff-legend">
        <span className="removed-key">Removed</span>
        <span className="added-key">Added</span>
      </div>
      <CodeDiff language={language} original={fix.original} modified={fix.fixed_code} />
      <div className="panel-actions wrap">
        <button type="button" className="btn btn-primary btn-sm" onClick={onProve}>
          <FlaskConical size={15} /> Prove it with tests
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRunFix}>
          <Play size={15} /> Run fixed code
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onUseFix}>
          <Replace size={15} /> Use in editor
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCopy}>
          <Copy size={15} /> Copy
        </button>
      </div>
    </div>
  )
}
