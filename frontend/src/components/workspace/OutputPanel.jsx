import { Clock, Cpu, Globe, LoaderCircle, MonitorSmartphone, Play } from 'lucide-react'
import { motion } from 'motion/react'
import { Callout, OutputBlock, StaleNote } from './common.jsx'

const RUNNERS = {
  browser: { icon: MonitorSmartphone, text: 'Ran in your browser' },
  local: { icon: Cpu, text: 'Ran on this computer' },
  judge0: { icon: Globe, text: 'Ran on Judge0 (cloud)' },
  none: { icon: Globe, text: 'Not run' },
}

const STATUS = {
  success: { badge: 'success', text: 'Success' },
  runtime_error: { badge: 'error', text: 'Runtime error' },
  compile_error: { badge: 'error', text: 'Compile error' },
  timeout: { badge: 'warning', text: 'Time limit' },
  unavailable: { badge: 'warning', text: 'Unavailable' },
  error: { badge: 'error', text: 'Error' },
}

export default function OutputPanel({ stdin, onStdinChange, result, busy, stale, runnerNote, onRun }) {
  const runner = result ? RUNNERS[result.runner] || RUNNERS.none : null
  const status = result ? STATUS[result.status] || STATUS.error : null
  return (
    <div className="panel-body">
      <label className="stdin-label" htmlFor="stdin">
        Program input (stdin)
        <small>Type what your program reads with input() / Scanner / scanf, one value per line.</small>
      </label>
      <textarea
        id="stdin"
        className="stdin"
        value={stdin}
        onChange={(e) => onStdinChange(e.target.value)}
        placeholder="e.g. 4&#10;70 85 90 65"
        spellCheck="false"
        rows={3}
      />
      <div className="panel-actions">
        <span className="muted small">{runnerNote}</span>
        <button type="button" className="btn btn-accent" onClick={onRun} disabled={busy}>
          {busy ? <LoaderCircle className="spin" size={17} /> : <Play size={17} />}
          {busy ? 'Running…' : 'Run'}
        </button>
      </div>

      {result && (
        <motion.div className="run-result" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} key={result.at}>
          <StaleNote show={stale} />
          <div className="run-meta">
            <span className={`badge ${status.badge}`}>{status.text}</span>
            <span>
              <runner.icon size={14} /> {runner.text}
            </span>
            {result.time_ms != null && (
              <span>
                <Clock size={14} /> {Math.round(result.time_ms)} ms
              </span>
            )}
            {result.label && <span className="badge neutral">{result.label}</span>}
          </div>
          {result.message && <Callout type={result.status === 'success' ? 'info' : 'warning'}>{result.message}</Callout>}
          <OutputBlock label="Compiler" text={result.compile_output} tone="bad" />
          <OutputBlock label="Output" text={result.stdout} />
          <OutputBlock label="Errors" text={result.stderr} tone="bad" />
          {!result.stdout && !result.stderr && !result.compile_output && !result.message && (
            <p className="muted">The program finished without printing anything.</p>
          )}
        </motion.div>
      )}
    </div>
  )
}
