import Editor, { DiffEditor } from '@monaco-editor/react'
import { LoaderCircle } from 'lucide-react'
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { LANGUAGES } from '../../lib/languages.js'
import { useTheme } from '../../lib/theme.js'

const FONT = "'Cascadia Code', 'Cascadia Mono', 'JetBrains Mono', Consolas, 'SF Mono', Menlo, monospace"

const BASE_OPTIONS = {
  fontFamily: FONT,
  fontSize: 14,
  fontLigatures: true,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  automaticLayout: true,
  padding: { top: 14, bottom: 14 },
  tabSize: 4,
  smoothScrolling: true,
  cursorSmoothCaretAnimation: 'on',
  renderLineHighlight: 'all',
  roundedSelection: true,
  scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
}

/** Custom themes so the editor matches CodeMind AI's light and dark colours. */
function defineThemes(monaco) {
  monaco.editor.defineTheme('codemind-light', {
    base: 'vs',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#fbfcfe',
      'editor.lineHighlightBackground': '#f1f3fa',
      'editorLineNumber.foreground': '#a3a9bc',
      'editorLineNumber.activeForeground': '#4f46e5',
    },
  })
  monaco.editor.defineTheme('codemind-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#0f1322',
      'editor.lineHighlightBackground': '#161b2e',
      'editorLineNumber.foreground': '#4b5372',
      'editorLineNumber.activeForeground': '#a5b4fc',
    },
  })
}

function Loading() {
  return (
    <div className="editor-loading">
      <LoaderCircle className="spin" size={20} /> Loading editor…
    </div>
  )
}

const CodeEditor = forwardRef(function CodeEditor({ language, value, onChange, diagnostics, onRun, onAnalyze }, ref) {
  const [theme] = useTheme()
  const editorRef = useRef(null)
  const monacoRef = useRef(null)
  const [mounted, setMounted] = useState(false)
  const actionsRef = useRef({ onRun, onAnalyze })

  useEffect(() => {
    actionsRef.current = { onRun, onAnalyze }
  }, [onRun, onAnalyze])

  useImperativeHandle(ref, () => ({
    goToLine(line) {
      const editor = editorRef.current
      if (!editor || !line) return
      editor.revealLineInCenter(line)
      editor.setPosition({ lineNumber: line, column: 1 })
      editor.focus()
    },
  }))

  // Underline problems found by the analysis.
  useEffect(() => {
    const editor = editorRef.current
    const monaco = monacoRef.current
    const model = editor?.getModel()
    if (!monaco || !model) return
    const severity = {
      error: monaco.MarkerSeverity.Error,
      warning: monaco.MarkerSeverity.Warning,
      info: monaco.MarkerSeverity.Info,
    }
    const markers = (diagnostics || [])
      .filter((d) => d.line && d.line <= model.getLineCount())
      .map((d) => ({
        startLineNumber: d.line,
        endLineNumber: d.line,
        startColumn: model.getLineFirstNonWhitespaceColumn(d.line) || 1,
        endColumn: model.getLineMaxColumn(d.line),
        message: d.message,
        severity: severity[d.severity] ?? monaco.MarkerSeverity.Warning,
        source: d.source,
      }))
    monaco.editor.setModelMarkers(model, 'codemind', markers)
  }, [diagnostics, value, mounted])

  return (
    <Editor
      height="100%"
      language={LANGUAGES[language].monaco}
      value={value}
      theme={theme === 'dark' ? 'codemind-dark' : 'codemind-light'}
      beforeMount={defineThemes}
      onMount={(editor, monaco) => {
        editorRef.current = editor
        monacoRef.current = monaco
        setMounted(true)
        editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => actionsRef.current.onRun?.())
        editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter, () =>
          actionsRef.current.onAnalyze?.(),
        )
      }}
      onChange={(next) => onChange(next ?? '')}
      loading={<Loading />}
      options={BASE_OPTIONS}
    />
  )
})

export default CodeEditor

export function CodeDiff({ language, original, modified, height = 320 }) {
  const [theme] = useTheme()
  const diffRef = useRef(null)

  // Monaco throws "TextModel got disposed before DiffEditorWidget model got reset" when the
  // wrapper disposes the models first. We keep them, and dispose them after the editor is gone.
  useEffect(
    () => () => {
      const models = diffRef.current?.getModel()
      setTimeout(() => {
        models?.original?.dispose()
        models?.modified?.dispose()
      }, 0)
    },
    [],
  )

  return (
    <div className="diff-wrap" style={{ height }}>
      <DiffEditor
        height="100%"
        language={LANGUAGES[language].monaco}
        original={original}
        modified={modified}
        theme={theme === 'dark' ? 'codemind-dark' : 'codemind-light'}
        beforeMount={defineThemes}
        onMount={(editor) => {
          diffRef.current = editor
        }}
        keepCurrentOriginalModel
        keepCurrentModifiedModel
        loading={<Loading />}
        options={{
          ...BASE_OPTIONS,
          readOnly: true,
          originalEditable: false,
          renderSideBySide: false,
          renderOverviewRuler: false,
          fontSize: 13,
          hideUnchangedRegions: { enabled: false },
        }}
      />
    </div>
  )
}

export function CodeBlock({ language, code, height = 260 }) {
  const [theme] = useTheme()
  return (
    <div className="diff-wrap" style={{ height }}>
      <Editor
        height="100%"
        language={LANGUAGES[language].monaco}
        value={code}
        theme={theme === 'dark' ? 'codemind-dark' : 'codemind-light'}
        beforeMount={defineThemes}
        loading={<Loading />}
        options={{ ...BASE_OPTIONS, readOnly: true, fontSize: 13, domReadOnly: true }}
      />
    </div>
  )
}
