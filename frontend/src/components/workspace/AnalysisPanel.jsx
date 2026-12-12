import { ScanSearch, Sparkles } from 'lucide-react'
import { motion } from 'motion/react'
import RichText from './RichText.jsx'
import { Busy, Callout, EmptyState, StaleNote } from './common.jsx'
import { listItem, stagger } from '../../lib/motion.js'

export default function AnalysisPanel({ analysis, busy, stale, onAnalyze, onGoToLine }) {
  if (busy) return <Busy text="Checking with the compiler and asking Gemini…" />
  if (!analysis) {
    return (
      <EmptyState
        icon={ScanSearch}
        title="Analyze your code"
        text="Compiler and static checks find the problems, and Gemini explains each one in plain words. Problems are underlined in the editor."
      >
        <button type="button" className="btn btn-primary" onClick={onAnalyze}>
          <ScanSearch size={17} /> Analyze code
        </button>
      </EmptyState>
    )
  }

  const clean = analysis.status === 'clean'
  return (
    <div className="panel-body">
      <StaleNote show={stale} />
      <Callout type={clean ? 'success' : 'warning'} title={clean ? 'Looks good!' : `${analysis.issues.length} issue(s) found`}>
        <RichText text={analysis.summary} />
      </Callout>
      {analysis.ai_message && <Callout type={analysis.ai_status === 'success' ? 'info' : 'warning'}>{analysis.ai_message}</Callout>}

      <motion.ul className="issue-list" initial="hidden" animate="show" variants={stagger}>
        {analysis.issues.map((issue, i) => (
          <motion.li key={`${issue.title}-${i}`} className="issue" variants={listItem}>
            <div className="issue-head">
              <span className={`badge ${issue.severity}`}>{issue.severity}</span>
              <span className="issue-category">{issue.category}</span>
              {issue.line && (
                <button type="button" className="line-chip" onClick={() => onGoToLine(issue.line)} title="Show in editor">
                  Line {issue.line}
                </button>
              )}
            </div>
            <h4>
              <RichText text={issue.title} />
            </h4>
            <p>
              <RichText text={issue.explanation} />
            </p>
          </motion.li>
        ))}
      </motion.ul>

      <div className="tools-used">
        <Sparkles size={13} /> Checked with {analysis.tools_used.join(', ') || 'AI only'}
      </div>
    </div>
  )
}
