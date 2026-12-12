import { Gauge, Replace, Rocket, Timer, Database } from 'lucide-react'
import { motion } from 'motion/react'
import { CodeBlock } from './CodeEditor.jsx'
import RichText from './RichText.jsx'
import { Busy, Callout, EmptyState, StaleNote } from './common.jsx'
import { listItem, stagger } from '../../lib/motion.js'

function Maintainability({ value }) {
  if (value == null) return null
  const tone = value >= 65 ? 'good' : value >= 40 ? 'ok' : 'poor'
  const label = { good: 'Easy to maintain', ok: 'Moderate', poor: 'Hard to maintain' }[tone]
  return (
    <div className={`mi ${tone}`}>
      <div className="mi-ring" style={{ '--pct': `${Math.min(value, 100)}%` }}>
        <span>{Math.round(value)}</span>
      </div>
      <div>
        <strong>Maintainability index</strong>
        <small>{label} (0-100, higher is better)</small>
      </div>
    </div>
  )
}

export default function ComplexityPanel({ language, result, busy, stale, onAnalyze, onUseImproved }) {
  if (busy) return <Busy text="Measuring how your code scales…" />
  if (!result) {
    return (
      <EmptyState
        icon={Gauge}
        title="How fast is your code?"
        text="Get the Big-O time and space complexity, the exact bottlenecks, and a faster version when one exists."
      >
        <button type="button" className="btn btn-primary" onClick={onAnalyze}>
          <Gauge size={17} /> Analyze complexity
        </button>
      </EmptyState>
    )
  }

  const c = result.complexity
  return (
    <div className="panel-body">
      <StaleNote show={stale} />
      {result.ai_status !== 'success' && <Callout type="warning">{result.ai_message}</Callout>}
      {c && (
        <>
          <div className="bigo-grid">
            <motion.div className="bigo" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }}>
              <Timer size={18} />
              <span>Time</span>
              <b>{c.time}</b>
            </motion.div>
            <motion.div
              className="bigo"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.08 }}
            >
              <Database size={18} />
              <span>Space</span>
              <b>{c.space}</b>
            </motion.div>
          </div>
          <p className="fix-summary">
            <RichText text={c.explanation} />
          </p>
          {c.bottlenecks.length > 0 && (
            <>
              <h4 className="sub-title">Bottlenecks</h4>
              <motion.ul className="change-list" initial="hidden" animate="show" variants={stagger}>
                {c.bottlenecks.map((b, i) => (
                  <motion.li key={i} variants={listItem}>
                    <RichText text={b} />
                  </motion.li>
                ))}
              </motion.ul>
            </>
          )}
          {c.improved_code ? (
            <div className="improved">
              <div className="improved-head">
                <Rocket size={17} />
                <strong>Faster version</strong>
                {c.improved_time && <span className="badge success">Time {c.improved_time}</span>}
                {c.improved_space && <span className="badge neutral">Space {c.improved_space}</span>}
              </div>
              {c.improvement_notes && (
                <p className="muted">
                  <RichText text={c.improvement_notes} />
                </p>
              )}
              <CodeBlock language={language} code={c.improved_code} height={240} />
              <div className="panel-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUseImproved(c.improved_code)}>
                  <Replace size={15} /> Use in editor
                </button>
              </div>
            </div>
          ) : (
            <Callout type="success">This is already an efficient approach for this problem.</Callout>
          )}
        </>
      )}

      {(result.metrics.length > 0 || result.maintainability != null) && (
        <div className="metrics">
          <h4 className="sub-title">Measured by radon</h4>
          <Maintainability value={result.maintainability} />
          {result.metrics.length > 0 && (
            <table className="metric-table">
              <thead>
                <tr>
                  <th>Function</th>
                  <th>Line</th>
                  <th>Cyclomatic complexity</th>
                  <th>Grade</th>
                </tr>
              </thead>
              <tbody>
                {result.metrics.map((m) => (
                  <tr key={`${m.name}-${m.line}`}>
                    <td className="mono">{m.name}</td>
                    <td>{m.line}</td>
                    <td>{m.cyclomatic}</td>
                    <td>
                      <span className={`badge ${'AB'.includes(m.rank) ? 'success' : 'CD'.includes(m.rank) ? 'warning' : 'error'}`}>
                        {m.rank}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}
