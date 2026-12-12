import {
  FileUp,
  FlaskConical,
  FolderGit2,
  Gauge,
  GraduationCap,
  Lightbulb,
  LoaderCircle,
  MessagesSquare,
  Play,
  ScanSearch,
  Shuffle,
  Terminal,
  WandSparkles,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import Page from '../components/Page.jsx'
import AnalysisPanel from '../components/workspace/AnalysisPanel.jsx'
import ChatPanel from '../components/workspace/ChatPanel.jsx'
import CodeEditor from '../components/workspace/CodeEditor.jsx'
import ComplexityPanel from '../components/workspace/ComplexityPanel.jsx'
import FixPanel from '../components/workspace/FixPanel.jsx'
import GitHubDialog from '../components/workspace/GitHubDialog.jsx'
import HintsPanel from '../components/workspace/HintsPanel.jsx'
import OutputPanel from '../components/workspace/OutputPanel.jsx'
import TestsPanel from '../components/workspace/TestsPanel.jsx'
import { api } from '../lib/api.js'
import { runCode, runTestCases } from '../lib/execution.js'
import { useHealth } from '../lib/health.js'
import { getEntry, guessTitle, saveEntry } from '../lib/history.js'
import { LANGUAGE_KEYS, LANGUAGES, languageFromFilename } from '../lib/languages.js'
import { getPythonStatus, onPythonStatus, warmUpPython } from '../lib/pyRunner.js'
import { useToast } from '../lib/toast.js'
import '../styles/workspace.css'

const DRAFTS_KEY = 'codemind-drafts-v1'
const LEARNING_KEY = 'codemind-learning'
const MAX_FILE_BYTES = 65536

const TABS = [
  { id: 'analysis', label: 'Analysis', icon: ScanSearch },
  { id: 'hints', label: 'Hints', icon: Lightbulb },
  { id: 'fix', label: 'Fix', icon: WandSparkles },
  { id: 'tests', label: 'Tests', icon: FlaskConical },
  { id: 'complexity', label: 'Complexity', icon: Gauge },
  { id: 'output', label: 'Output', icon: Terminal },
  { id: 'chat', label: 'Chat', icon: MessagesSquare },
]

function readDrafts() {
  try {
    return JSON.parse(localStorage.getItem(DRAFTS_KEY) || '{}') || {}
  } catch {
    return {}
  }
}

function writeDrafts(drafts) {
  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts))
  } catch {
    // ignore
  }
}

function exampleFor(language) {
  return { code: LANGUAGES[language].example, stdin: LANGUAGES[language].exampleInput }
}

/** Decide what the editor starts with: a history entry, an example, or the saved draft. */
function initialState(entryId, wantsExample) {
  const entry = entryId ? getEntry(entryId) : null
  if (entry) {
    return { language: entry.language, code: entry.code, stdin: entry.stdin || '', entryId: entry.id, saved: entry.saved || {} }
  }
  const drafts = readDrafts()
  const language = LANGUAGE_KEYS.includes(drafts.current) ? drafts.current : 'python'
  if (wantsExample) return { language, ...exampleFor(language), entryId: null, saved: {} }
  const draft = drafts[language]
  return { language, ...(draft?.code ? draft : exampleFor(language)), entryId: null, saved: {} }
}

function usePythonStatus() {
  return useSyncExternalStore(onPythonStatus, getPythonStatus, getPythonStatus)
}

export default function Workspace() {
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { notify } = useToast()
  const health = useHealth()
  const pythonStatus = usePythonStatus()

  const [initial] = useState(() => initialState(location.state?.entryId, searchParams.get('example') === '1'))
  const [language, setLanguage] = useState(initial.language)
  const [code, setCode] = useState(initial.code)
  const [stdin, setStdin] = useState(initial.stdin)
  const [learning, setLearning] = useState(() => localStorage.getItem(LEARNING_KEY) !== 'off')
  const [tab, setTab] = useState('analysis')
  const [busy, setBusy] = useState({})
  const [analysis, setAnalysis] = useState(initial.saved.analysis ?? null)
  const [hints, setHints] = useState(initial.saved.hints ?? null)
  const [fix, setFix] = useState(initial.saved.fix ?? null)
  const [tests, setTests] = useState(initial.saved.tests ?? null)
  const [testProgress, setTestProgress] = useState(0)
  const [complexity, setComplexity] = useState(initial.saved.complexity ?? null)
  const [chat, setChat] = useState(initial.saved.chat ?? [])
  const [chatError, setChatError] = useState(null)
  const [githubOpen, setGithubOpen] = useState(false)
  const [run, setRun] = useState(null)

  const editorRef = useRef(null)
  const fileRef = useRef(null)
  const entryRef = useRef(initial.entryId)
  const announcedRef = useRef(false)

  // Clean the URL (?example=1, history state) so a refresh keeps the user's own edits.
  useEffect(() => {
    if (location.search || location.state) navigate('/workspace', { replace: true, state: null })
    if (initial.entryId && !announcedRef.current) {
      announcedRef.current = true
      notify('Loaded from your history.', 'info')
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Keep a copy of every panel's results with the history entry, so "Open" restores them.
  const testsDone = tests && !busy.tests
  const lastSavedRef = useRef(null)
  useEffect(() => {
    const saved = { analysis, hints, fix, tests: testsDone ? tests : null, complexity, chat }
    const json = JSON.stringify(saved)
    if (lastSavedRef.current === null) lastSavedRef.current = json // what we loaded: nothing new
    if (!entryRef.current || json === lastSavedRef.current) return
    lastSavedRef.current = json
    saveEntry(entryRef.current, { saved })
  }, [analysis, hints, fix, tests, testsDone, complexity, chat])

  useEffect(() => {
    if (language === 'python') warmUpPython()
  }, [language])

  // Save the editor contents per language, so switching languages never loses work.
  useEffect(() => {
    const timer = setTimeout(() => {
      const drafts = readDrafts()
      writeDrafts({ ...drafts, current: language, [language]: { code, stdin } })
    }, 400)
    return () => clearTimeout(timer)
  }, [language, code, stdin])

  const resetResults = useCallback(() => {
    setAnalysis(null)
    setHints(null)
    setFix(null)
    setTests(null)
    setComplexity(null)
    setRun(null)
    setChat([])
    setChatError(null)
    entryRef.current = null
  }, [])

  const record = useCallback(
    (patch) => {
      entryRef.current = saveEntry(entryRef.current, {
        language,
        code,
        stdin,
        title: guessTitle(language, code),
        ...patch,
      })
    },
    [language, code, stdin],
  )

  async function withBusy(key, fn) {
    setBusy((b) => ({ ...b, [key]: true }))
    try {
      await fn()
    } catch (err) {
      notify(err.message || 'Something went wrong.', 'error')
    } finally {
      setBusy((b) => ({ ...b, [key]: false }))
    }
  }

  const currentDiagnostics = analysis?.code === code ? analysis.diagnostics : []
  const editorMarkers = useMemo(() => {
    if (!analysis || analysis.code !== code) return []
    const lines = new Set(analysis.diagnostics.map((d) => d.line))
    const fromAi = analysis.issues
      .filter((i) => i.line && !lines.has(i.line))
      .map((i) => ({ line: i.line, severity: i.severity, message: `${i.title}: ${i.explanation}`, source: 'CodeMind AI' }))
    return [...analysis.diagnostics, ...fromAi]
  }, [analysis, code])
  const currentFix = fix?.code === code && fix.fixed_code ? fix : null

  // ---------------------------------------------------------------- actions

  const analyze = () => {
    if (!code.trim()) return notify('Write or paste some code first.', 'info')
    setTab('analysis')
    return withBusy('analysis', async () => {
      const data = await api.analyze({ language, code })
      if (analysis && analysis.code !== code) entryRef.current = null // new code -> new history entry
      setAnalysis({ ...data, code })
      record({
        status: data.status,
        issueCount: data.issues.length,
        categories: [...new Set(data.issues.map((i) => i.category))],
        summary: data.summary,
      })
    })
  }

  const getHints = () => {
    setTab('hints')
    return withBusy('hints', async () => {
      const data = await api.hints({ language, code, diagnostics: currentDiagnostics })
      setHints({ list: data.hints, revealed: data.hints.length ? 1 : 0, ai_status: data.ai_status, ai_message: data.ai_message, code })
      if (data.ai_status === 'success') record({ hintsUsed: 1 })
    })
  }

  const revealNextHint = () => {
    const revealed = Math.min(hints.revealed + 1, hints.list.length)
    setHints({ ...hints, revealed })
    record({ hintsUsed: revealed })
  }

  const getFix = () => {
    setTab('fix')
    return withBusy('fix', async () => {
      const data = await api.fix({ language, code, diagnostics: currentDiagnostics })
      setFix({ ...data, original: code, code })
      if (data.fixed_code) record({ fixed: data.validation !== 'invalid', fixValidation: data.validation })
    })
  }

  const runAllTests = async (base) => {
    const totalRuns = base.cases.length * (base.fixedCode ? 2 : 1)
    let done = 0
    const step = () => {
      done += 1
      setTestProgress(Math.round((done / totalRuns) * 100))
    }
    setTestProgress(0)
    try {
      const original = await runTestCases(language, base.code, base.cases, step)
      const fixed = base.fixedCode ? await runTestCases(language, base.fixedCode, base.cases, step) : null
      setTests({ ...base, original, fixed, runError: null })
      const summary = (r) => r && { passed: r.passed, total: r.total }
      record({ tests: { original: summary(original), fixed: summary(fixed) } })
      if (original.runner === 'none') {
        setTests((t) => ({ ...t, runError: original.results[0]?.message }))
      }
    } catch (err) {
      setTests({ ...base, runError: err.message })
    }
  }

  const generateTests = () => {
    setTab('tests')
    return withBusy('tests', async () => {
      const fixedCode = currentFix?.fixed_code || null
      setTests(null)
      const data = await api.tests({ language, code, fixed_code: fixedCode })
      if (data.ai_status !== 'success') {
        setTests({ ai_status: data.ai_status, ai_message: data.ai_message, code })
        return
      }
      const base = { cases: data.tests, ai_status: 'success', code, fixedCode, original: null, fixed: null }
      setTests(base)
      await runAllTests(base)
    })
  }

  const rerunTests = () =>
    withBusy('tests', async () => {
      const base = { ...tests, code, fixedCode: currentFix?.fixed_code || null, original: null, fixed: null }
      setTests(base)
      await runAllTests(base)
    })

  const analyzeComplexity = () => {
    setTab('complexity')
    return withBusy('complexity', async () => {
      const data = await api.complexity({ language, code })
      setComplexity({ ...data, code })
      if (data.complexity) record({ complexity: { time: data.complexity.time, space: data.complexity.space } })
    })
  }

  const runProgram = (source = code, label = null) => {
    if (!source.trim()) return notify('Write or paste some code first.', 'info')
    setTab('output')
    return withBusy('run', async () => {
      const result = await runCode(language, source, stdin)
      setRun({
        ...result,
        time_ms: result.time_ms ?? result.timeMs ?? null,
        code: source === code ? code : null,
        label,
        at: Date.now(),
      })
    })
  }

  const applyCode = (next, message) => {
    setCode(next)
    notify(message, 'success')
  }

  const switchLanguage = (next) => {
    if (next === language) return
    const drafts = readDrafts()
    writeDrafts({ ...drafts, current: next, [language]: { code, stdin } })
    const draft = drafts[next]?.code ? drafts[next] : exampleFor(next)
    setLanguage(next)
    setCode(draft.code)
    setStdin(draft.stdin || '')
    resetResults()
  }

  const loadExample = () => {
    const ex = exampleFor(language)
    setCode(ex.code)
    setStdin(ex.stdin)
    resetResults()
    notify(`Loaded a ${LANGUAGES[language].label} example with a hidden bug.`, 'info')
  }

  const openFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const detected = languageFromFilename(file.name)
    if (!detected) return notify('Please choose a .py, .java or .c file.', 'error')
    if (file.size > MAX_FILE_BYTES) return notify('That file is larger than 64 KB.', 'error')
    const text = await file.text()
    setLanguage(detected)
    setCode(text)
    resetResults()
    notify(`Opened ${file.name}.`, 'success')
  }

  const toggleLearning = () => {
    const next = !learning
    setLearning(next)
    localStorage.setItem(LEARNING_KEY, next ? 'on' : 'off')
    notify(next ? 'Learning mode on: hints come before the fix.' : 'Learning mode off: fixes are shown straight away.', 'info')
  }

  const copyFix = async () => {
    try {
      await navigator.clipboard.writeText(fix.fixed_code)
      notify('Fixed code copied.', 'success')
    } catch {
      notify('Copy failed. Select the code and copy it manually.', 'error')
    }
  }

  // ---------------------------------------------------------------- derived UI state

  const runnerNote = useMemo(() => {
    if (language === 'python') {
      return {
        ready: 'Python runs in your browser',
        loading: 'Loading Python in your browser…',
        error: 'Browser Python unavailable, using the server',
        idle: 'Python runs in your browser',
      }[pythonStatus]
    }
    const which = health.data?.runners?.[language]
    if (which === 'local') return `${LANGUAGES[language].label} runs with this computer's compiler`
    if (which === 'judge0') return `${LANGUAGES[language].label} runs on Judge0 (cloud)`
    if (which === 'none') return `No ${LANGUAGES[language].label} runner set up yet`
    return ''
  }, [language, pythonStatus, health.data])

  const badges = {
    analysis: analysis?.issues?.length || null,
    hints: hints?.list?.length ? `${hints.revealed}/${hints.list.length}` : null,
    tests: tests?.fixed
      ? `${tests.fixed.passed}/${tests.fixed.total}`
      : tests?.original
        ? `${tests.original.passed}/${tests.original.total}`
        : null,
  }

  // ---- Chat: the AI always sees the code that is in the editor right now.
  async function askChat(messages) {
    setChatError(null)
    setBusy((b) => ({ ...b, chat: true }))
    try {
      const data = await api.chat({
        language,
        code,
        learning,
        messages: messages.slice(-20).map(({ role, content }) => ({ role, content })),
        analysis_summary: analysis?.code === code ? analysis.summary : undefined,
      })
      if (data.ai_status === 'success') setChat([...messages, { role: 'assistant', content: data.reply }])
      else setChatError(data.ai_message || 'The AI could not answer. Please try again.')
    } catch (err) {
      setChatError(err.message || 'Something went wrong.')
    } finally {
      setBusy((b) => ({ ...b, chat: false }))
    }
  }

  const sendChat = (text) => {
    const next = [...chat, { role: 'user', content: text }]
    setChat(next)
    askChat(next)
  }

  const panels = {
    analysis: (
      <AnalysisPanel
        analysis={analysis}
        busy={busy.analysis}
        stale={analysis && analysis.code !== code}
        onAnalyze={analyze}
        onGoToLine={(line) => editorRef.current?.goToLine(line)}
      />
    ),
    hints: (
      <HintsPanel
        hints={hints}
        busy={busy.hints}
        stale={hints && hints.code !== code}
        onGetHints={getHints}
        onRevealNext={revealNextHint}
        onShowFix={getFix}
      />
    ),
    fix: (
      <FixPanel
        language={language}
        fix={fix}
        busy={busy.fix}
        stale={fix && fix.code !== code}
        locked={learning && (!hints || hints.revealed < hints.list.length)}
        hintsUsed={hints?.revealed || 0}
        onGetFix={getFix}
        onShowHints={() => (hints ? setTab('hints') : getHints())}
        onUseFix={() => applyCode(fix.fixed_code, 'Fixed code is now in the editor.')}
        onCopy={copyFix}
        onRunFix={() => runProgram(fix.fixed_code, 'Fixed code')}
        onProve={generateTests}
      />
    ),
    tests: (
      <TestsPanel
        tests={tests}
        busy={busy.tests}
        progress={testProgress}
        stale={tests?.code && tests.code !== code}
        hasFix={Boolean(currentFix)}
        onGenerate={generateTests}
        onRerun={rerunTests}
      />
    ),
    complexity: (
      <ComplexityPanel
        language={language}
        result={complexity}
        busy={busy.complexity}
        stale={complexity && complexity.code !== code}
        onAnalyze={analyzeComplexity}
        onUseImproved={(next) => applyCode(next, 'Faster version is now in the editor.')}
      />
    ),
    output: (
      <OutputPanel
        stdin={stdin}
        onStdinChange={setStdin}
        result={run}
        busy={busy.run}
        stale={run?.code && run.code !== code}
        runnerNote={runnerNote}
        onRun={() => runProgram()}
      />
    ),
    chat: (
      <ChatPanel
        messages={chat}
        busy={busy.chat}
        error={chatError}
        learning={learning}
        onSend={sendChat}
        onRetry={() => askChat(chat)}
        onClear={() => {
          setChat([])
          setChatError(null)
        }}
      />
    ),
  }

  return (
    <Page className="workspace">
      <div className="ws-head">
        <div>
          <h1>Workspace</h1>
          <p>Write or open code, then analyze, learn, fix, prove and run it.</p>
        </div>
        <button
          type="button"
          className={`learning-toggle ${learning ? 'on' : ''}`}
          onClick={toggleLearning}
          aria-pressed={learning}
          title="When on, hints come first and the fix is revealed on request"
        >
          <GraduationCap size={17} />
          <span>Learning mode</span>
          <span className="switch">
            <motion.span className="knob" layout transition={{ type: 'spring', stiffness: 600, damping: 32 }} />
          </span>
        </button>
      </div>

      <div className="ws-grid">
        <section className="editor-card card" aria-label="Code editor">
          <div className="editor-toolbar">
            <div className="lang-switch" role="radiogroup" aria-label="Language">
              {LANGUAGE_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={language === key}
                  className={language === key ? 'active' : ''}
                  onClick={() => switchLanguage(key)}
                >
                  {language === key && <motion.span layoutId="lang-pill" className="lang-pill" />}
                  <span>{LANGUAGES[key].label}</span>
                </button>
              ))}
            </div>
            <span className="file-name mono">{LANGUAGES[language].file}</span>
            <div className="toolbar-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={loadExample} title="Load an example with a hidden bug">
                <Shuffle size={15} /> Example
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()}>
                <FileUp size={15} /> Open file
              </button>
              <input ref={fileRef} type="file" accept=".py,.java,.c,.h" hidden onChange={openFile} />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGithubOpen(true)} title="Create a GitHub repository with this code">
                <FolderGit2 size={15} /> Save to GitHub
              </button>
            </div>
          </div>

          <div className="editor-area">
            <CodeEditor
              ref={editorRef}
              language={language}
              value={code}
              onChange={setCode}
              diagnostics={editorMarkers}
              onRun={() => runProgram()}
              onAnalyze={analyze}
            />
          </div>

          <div className="editor-footer">
            <span className="muted small">
              <kbd>Ctrl</kbd>+<kbd>Enter</kbd> run · <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Enter</kbd> analyze
            </span>
            <div className="footer-actions">
              <button type="button" className="btn btn-secondary" onClick={() => runProgram()} disabled={busy.run}>
                {busy.run ? <LoaderCircle className="spin" size={17} /> : <Play size={17} />} Run
              </button>
              <button type="button" className="btn btn-primary" onClick={analyze} disabled={busy.analysis}>
                {busy.analysis ? <LoaderCircle className="spin" size={17} /> : <ScanSearch size={17} />} Analyze
              </button>
            </div>
          </div>
        </section>

        <section className="results card" aria-label="Results">
          <div className="tabs" role="tablist">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={`tab ${tab === id ? 'active' : ''}`}
                onClick={() => setTab(id)}
              >
                <Icon size={15} />
                <span>{label}</span>
                {busy[id === 'output' ? 'run' : id] ? (
                  <LoaderCircle className="spin tab-spin" size={13} />
                ) : (
                  badges[id] && <span className="tab-badge">{badges[id]}</span>
                )}
                {tab === id && <motion.span layoutId="tab-line" className="tab-line" />}
              </button>
            ))}
          </div>
          <div className="tab-content">
            <AnimatePresence mode="wait">
              <motion.div
                key={tab}
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.2 }}
              >
                {panels[tab]}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>
      </div>
      <GitHubDialog
        open={githubOpen}
        onClose={() => setGithubOpen(false)}
        github={health.data?.github}
        language={language}
        code={code}
        title={guessTitle(language, code)}
        analysis={analysis?.code === code ? analysis : null}
        fix={currentFix && currentFix.validation !== 'invalid' ? currentFix : null}
        tests={tests?.code === code || !tests?.code ? tests : null}
        complexity={complexity?.code === code ? complexity : null}
        getEntryId={() => entryRef.current}
      />
    </Page>
  )
}
