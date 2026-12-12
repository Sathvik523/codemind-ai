import {
  ArrowRight,
  ChartColumn,
  FlaskConical,
  Gauge,
  History as HistoryIcon,
  Lightbulb,
  Search,
  Trash2,
  WandSparkles,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import Page from '../components/Page.jsx'
import { clearHistory, deleteEntry, useHistory } from '../lib/history.js'
import { LANGUAGE_KEYS, LANGUAGES } from '../lib/languages.js'
import { useToast } from '../lib/toast.js'
import '../styles/history.css'

function formatDate(iso) {
  const date = new Date(iso)
  return date.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function computeStats(entries) {
  const byLanguage = Object.fromEntries(LANGUAGE_KEYS.map((key) => [key, 0]))
  const categories = {}
  let hints = 0
  let fixes = 0
  let testRuns = 0
  let provenFixes = 0
  let complexityChecks = 0
  for (const e of entries) {
    byLanguage[e.language] = (byLanguage[e.language] || 0) + 1
    for (const c of e.categories || []) categories[c] = (categories[c] || 0) + 1
    hints += e.hintsUsed || 0
    if (e.fixed) fixes += 1
    if (e.tests) {
      testRuns += 1
      const f = e.tests.fixed
      if (f && f.total && f.passed === f.total) provenFixes += 1
    }
    if (e.complexity) complexityChecks += 1
  }
  const topCategories = Object.entries(categories)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
  return { byLanguage, topCategories, hints, fixes, testRuns, provenFixes, complexityChecks }
}

const fade = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } },
}

function StatTile({ icon: Icon, label, value, note }) {
  return (
    <motion.div className="stat card" variants={fade}>
      <div className="stat-icon">
        <Icon size={18} />
      </div>
      <b>{value}</b>
      <span>{label}</span>
      {note && <small>{note}</small>}
    </motion.div>
  )
}

function Bars({ rows, total }) {
  return (
    <ul className="bars">
      {rows.map(([label, count]) => (
        <li key={label}>
          <span className="bar-label">{label}</span>
          <div className="bar">
            <motion.i
              className="pass"
              initial={{ width: 0 }}
              animate={{ width: `${total ? (count / total) * 100 : 0}%` }}
              transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
          <span className="bar-count">{count}</span>
        </li>
      ))}
    </ul>
  )
}

export default function HistoryPage() {
  const entries = useHistory()
  const navigate = useNavigate()
  const { notify } = useToast()
  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState('all')

  const stats = useMemo(() => computeStats(entries), [entries])
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return entries.filter(
      (e) =>
        (language === 'all' || e.language === language) &&
        (!q || e.title?.toLowerCase().includes(q) || e.summary?.toLowerCase().includes(q)),
    )
  }, [entries, query, language])

  if (!entries.length) {
    return (
      <Page className="history">
        <div className="history-empty card">
          <div className="empty-icon">
            <HistoryIcon size={26} />
          </div>
          <h1>No history yet</h1>
          <p>Every code review you run is saved here, in this browser only, with your stats and progress.</p>
          <Link to="/workspace?example=1" className="btn btn-primary">
            Review your first program <ArrowRight size={17} />
          </Link>
        </div>
      </Page>
    )
  }

  const languageRows = LANGUAGE_KEYS.map((key) => [LANGUAGES[key].label, stats.byLanguage[key] || 0])
  const fixRate = stats.testRuns ? Math.round((stats.provenFixes / stats.testRuns) * 100) : null

  return (
    <Page className="history">
      <div className="history-head">
        <div>
          <h1>History &amp; progress</h1>
          <p>Saved in this browser only. Nothing leaves your device.</p>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            if (window.confirm('Delete all saved reviews from this browser? This cannot be undone.')) {
              clearHistory()
              notify('History cleared.', 'info')
            }
          }}
        >
          <Trash2 size={15} /> Clear all
        </button>
      </div>

      <motion.div className="stats" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.06 } } }}>
        <StatTile icon={ChartColumn} label="Reviews" value={entries.length} />
        <StatTile icon={Lightbulb} label="Hints used" value={stats.hints} note="Learning mode" />
        <StatTile icon={WandSparkles} label="Fixes generated" value={stats.fixes} />
        <StatTile
          icon={FlaskConical}
          label="Fixes proven by tests"
          value={`${stats.provenFixes}/${stats.testRuns}`}
          note={fixRate != null ? `${fixRate}% passed every test` : 'Run tests to see this'}
        />
        <StatTile icon={Gauge} label="Complexity checks" value={stats.complexityChecks} />
      </motion.div>

      <div className="insights">
        <motion.div className="card insight" variants={fade} initial="hidden" animate="show">
          <h3>Languages</h3>
          <Bars rows={languageRows} total={entries.length} />
        </motion.div>
        <motion.div className="card insight" variants={fade} initial="hidden" animate="show" transition={{ delay: 0.05 }}>
          <h3>Your most common mistakes</h3>
          {stats.topCategories.length ? (
            <Bars rows={stats.topCategories} total={stats.topCategories[0][1]} />
          ) : (
            <p className="muted">Analyze some code to see which kinds of mistakes come up most.</p>
          )}
        </motion.div>
      </div>

      <div className="history-filters">
        <label className="search">
          <Search size={16} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search reviews" aria-label="Search reviews" />
        </label>
        <div className="chips" role="radiogroup" aria-label="Filter by language">
          {['all', ...LANGUAGE_KEYS].map((key) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={language === key}
              className={`chip ${language === key ? 'active' : ''}`}
              onClick={() => setLanguage(key)}
            >
              {key === 'all' ? 'All' : LANGUAGES[key].label}
            </button>
          ))}
        </div>
      </div>

      <motion.ul className="entry-list" layout>
        <AnimatePresence initial={false}>
          {filtered.map((e) => (
            <motion.li
              key={e.id}
              className="entry card"
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.25 }}
            >
              <div className="entry-main">
                <div className="entry-title">
                  <span className={`lang-tag ${e.language}`}>{LANGUAGES[e.language]?.label}</span>
                  <h3 className="mono">{e.title}</h3>
                </div>
                <p>{e.summary || 'Not analyzed yet.'}</p>
                <div className="entry-meta">
                  <span>{formatDate(e.updatedAt)}</span>
                  {e.status && (
                    <span className={`badge ${e.status === 'clean' ? 'success' : 'warning'}`}>
                      {e.status === 'clean' ? 'Clean' : `${e.issueCount} issue(s)`}
                    </span>
                  )}
                  {e.hintsUsed > 0 && <span className="badge neutral">{e.hintsUsed} hint(s)</span>}
                  {e.fixed && <span className="badge info">Fixed</span>}
                  {e.tests?.fixed && (
                    <span className="badge success">
                      Tests {e.tests.fixed.passed}/{e.tests.fixed.total}
                    </span>
                  )}
                  {!e.tests?.fixed && e.tests?.original && (
                    <span className="badge neutral">
                      Tests {e.tests.original.passed}/{e.tests.original.total}
                    </span>
                  )}
                  {e.complexity && <span className="badge neutral mono">{e.complexity.time}</span>}
                  {e.github && (
                    <a className="badge info" href={e.github.url} target="_blank" rel="noreferrer" title={e.github.name}>
                      On GitHub
                    </a>
                  )}
                </div>
              </div>
              <div className="entry-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/workspace', { state: { entryId: e.id } })}>
                  Open <ArrowRight size={15} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Delete ${e.title}`}
                  onClick={() => {
                    deleteEntry(e.id)
                    notify('Review deleted.', 'info')
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </motion.ul>
      {!filtered.length && <p className="muted center">No reviews match your search.</p>}
    </Page>
  )
}
