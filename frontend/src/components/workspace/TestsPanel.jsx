import { ChevronDown, CircleCheck, CircleX, FlaskConical, RotateCcw } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import RichText from './RichText.jsx'
import { Busy, Callout, EmptyState, StaleNote } from './common.jsx'
import { listItem, stagger } from '../../lib/motion.js'

function ScoreCard({ label, result, tone }) {
  if (!result) return null
  const pct = result.total ? Math.round((result.passed / result.total) * 100) : 0
  const good = result.passed === result.total
  return (
    <div className={`score-card ${tone}`}>
      <div className="score-top">
        <span>{label}</span>
        <b>
          {result.passed}/{result.total}
        </b>
      </div>
      <div className="bar">
        <motion.i
          className={good ? 'pass' : 'fail'}
          initial={{ width: 0 }}
          animate={{ width: `${Math.max(pct, 3)}%` }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>
      <small>{good ? 'All tests passed' : `${result.total - result.passed} failed`}</small>
    </div>
  )
}

/** "large_list" -> "Large list" */
function prettyName(name) {
  const text = String(name).replace(/[_-]+/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const FAIL_LABELS = { success: 'Fail', runtime_error: 'Crash', compile_error: "Won't compile", timeout: 'Timeout', unavailable: 'Not run', error: 'Error' }

function ResultCell({ result }) {
  if (!result) return <span className="muted">-</span>
  return result.passed ? (
    <span className="pass-mark">
      <CircleCheck size={16} /> Pass
    </span>
  ) : (
    <span className="fail-mark">
      <CircleX size={16} /> {FAIL_LABELS[result.status] || 'Fail'}
    </span>
  )
}

function TestRow({ test, original, fixed }) {
  const [open, setOpen] = useState(false)
  return (
    <motion.li className={`test-row ${open ? 'open' : ''}`} variants={listItem}>
      <button type="button" className="test-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="test-name">{prettyName(test.name)}</span>
        <span className="test-cells">
          <ResultCell result={original} />
          {fixed !== undefined && <ResultCell result={fixed} />}
        </span>
        <ChevronDown size={16} className="chev" />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            className="test-detail"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            {test.explanation && (
              <p className="muted">
                <RichText text={test.explanation} />
              </p>
            )}
            <div className="io-grid">
              <div>
                <span className="output-label">Input</span>
                <pre>{test.stdin || '(no input)'}</pre>
              </div>
              <div>
                <span className="output-label">Expected output</span>
                <pre>{test.expected_output}</pre>
              </div>
              {original && (
                <div>
                  <span className="output-label">Original printed</span>
                  <pre className={original.passed ? 'ok' : 'bad'}>{original.actual_output || original.message || '(nothing)'}</pre>
                </div>
              )}
              {fixed && (
                <div>
                  <span className="output-label">Fixed printed</span>
                  <pre className={fixed.passed ? 'ok' : 'bad'}>{fixed.actual_output || fixed.message || '(nothing)'}</pre>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  )
}

export default function TestsPanel({ tests, busy, progress, stale, hasFix, onGenerate, onRerun }) {
  if (busy && !tests?.cases) return <Busy text="Writing test cases from what your program is meant to do…" />
  if (!tests) {
    return (
      <EmptyState
        icon={FlaskConical}
        title="Prove the fix works"
        text={
          hasFix
            ? 'AI writes test cases from what your program is meant to do, then runs your original and the fixed version side by side.'
            : 'AI writes test cases and runs your code against them. Tip: generate a fix first to compare original and fixed side by side.'
        }
      >
        <button type="button" className="btn btn-primary" onClick={onGenerate}>
          <FlaskConical size={17} /> Generate &amp; run tests
        </button>
      </EmptyState>
    )
  }
  if (tests.ai_status !== 'success') return <Callout type="warning">{tests.ai_message}</Callout>

  const byName = (result) => Object.fromEntries((result?.results || []).map((r) => [r.name, r]))
  const original = byName(tests.original)
  const fixed = tests.fixed ? byName(tests.fixed) : null

  return (
    <div className="panel-body">
      <StaleNote show={stale} />
      <div className="score-grid">
        <ScoreCard label="Original code" result={tests.original} tone="orig" />
        <ScoreCard label="Fixed code" result={tests.fixed} tone="fixed" />
        {busy && (
          <div className="score-card running">
            <span>Running tests…</span>
            <div className="bar">
              <motion.i className="pass" animate={{ width: `${progress}%` }} />
            </div>
          </div>
        )}
      </div>
      {tests.runError && <Callout type="warning">{tests.runError}</Callout>}

      <div className="test-table-head">
        <span>{tests.cases.length} AI-generated test(s)</span>
        <span className="test-cells">
          <span>Original</span>
          {fixed && <span>Fixed</span>}
        </span>
        <span />
      </div>
      <motion.ul className="test-list" initial="hidden" animate="show" variants={stagger}>
        {tests.cases.map((test) => (
          <TestRow key={test.name} test={test} original={original[test.name]} fixed={fixed ? fixed[test.name] : undefined} />
        ))}
      </motion.ul>

      <div className="panel-actions">
        <span className="muted small">Expected outputs are predicted by the AI and can occasionally be wrong.</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRerun} disabled={busy}>
          <RotateCcw size={15} /> Run again
        </button>
      </div>
    </div>
  )
}
