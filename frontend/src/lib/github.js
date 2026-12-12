// Save to GitHub: build the repository files, send the user to GitHub's sign-in, finish on return.
import { api } from './api.js'
import { LANGUAGES } from './languages.js'

const PENDING_KEY = 'codemind-github-pending'
export const CALLBACK_PATH = '/github/callback'

export function callbackUrl() {
  return `${window.location.origin}${CALLBACK_PATH}`
}

/** A GitHub-friendly repository name, e.g. "average" -> "average-codemind". */
export function suggestRepoName(title) {
  const base = String(title || '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .toLowerCase()
    .slice(0, 60)
  return base ? `${base}-codemind` : 'codemind-project'
}

/** Java needs the file named after its public class. */
function codeFileName(language, code) {
  if (language !== 'java') return LANGUAGES[language].file
  const pub = code.match(/public\s+(?:final\s+|abstract\s+)?class\s+(\w+)/)
  const withMain = code.match(/class\s+(\w+)[^{]*\{[\s\S]*?static\s+void\s+main\s*\(/)
  return `${(pub || withMain)?.[1] || 'Main'}.java`
}

function runInstructions(language, file) {
  if (language === 'python') return `python ${file}`
  if (language === 'c') return 'gcc main.c -o main -lm\n./main        # on Windows: main.exe'
  const cls = file.replace(/\.java$/, '')
  return `javac ${file}\njava ${cls}`
}

/** The files that go into the new repository. */
export function buildRepoFiles({ language, code, title, useFixed, includeReport, analysis, fix, tests, complexity }) {
  const finalCode = useFixed && fix ? fix.fixed_code : code
  const file = codeFileName(language, finalCode)
  const files = [{ path: file, content: finalCode.endsWith('\n') ? finalCode : `${finalCode}\n` }]
  if (!includeReport) return files

  const lang = LANGUAGES[language].label
  const lines = [`# ${title || 'My program'}`, '', `A ${lang} program, reviewed and tested with **CodeMind AI**.`, '']
  lines.push('## Run it', '', '```bash', runInstructions(language, file), '```', '')

  if (analysis) {
    lines.push('## Review', '', analysis.summary || '', '')
    for (const issue of analysis.issues || []) {
      lines.push(`- **${issue.title}**${issue.line ? ` (line ${issue.line})` : ''}: ${issue.explanation}`)
    }
    if (analysis.issues?.length) lines.push('')
  }
  if (fix && useFixed) {
    lines.push('## Fix', '', fix.summary || '', '')
    for (const change of fix.changes || []) lines.push(`- ${change}`)
    if (fix.changes?.length) lines.push('')
    lines.push('<details><summary>Original code (before the fix)</summary>', '', '```' + LANGUAGES[language].monaco, code.trimEnd(), '```', '', '</details>', '')
  }
  if (tests?.original) {
    lines.push('## Tests', '', '| Version | Passed |', '|---|---|')
    lines.push(`| Original code | ${tests.original.passed}/${tests.original.total} |`)
    if (tests.fixed) lines.push(`| Fixed code | ${tests.fixed.passed}/${tests.fixed.total} |`)
    lines.push('')
  }
  const c = complexity?.complexity
  if (c) {
    lines.push('## Complexity', '', `- Time: \`${c.time}\``, `- Space: \`${c.space}\``, '')
  }
  lines.push('---', '', '_Saved from [CodeMind AI](' + window.location.origin + ')._', '')
  files.push({ path: 'README.md', content: lines.join('\n') })
  return files
}

/** Remember what to publish, then go to GitHub's sign-in page. */
export function startGitHubSave({ clientId, repoName, description, isPrivate, files, entryId }) {
  const state = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)
  const pending = { state, clientId, repoName, description, isPrivate, files, entryId: entryId || null }
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending))
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl(),
    scope: isPrivate ? 'repo' : 'public_repo',
    state,
    allow_signup: 'true',
  })
  window.location.assign(`https://github.com/login/oauth/authorize?${params}`)
}

export function readPending() {
  try {
    return JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null')
  } catch {
    return null
  }
}

export function clearPending() {
  sessionStorage.removeItem(PENDING_KEY)
}

export function publishToGitHub(pending, code) {
  return api.githubPublish({
    code,
    redirect_uri: callbackUrl(),
    repo_name: pending.repoName,
    description: pending.description,
    private: pending.isPrivate,
    files: pending.files,
  })
}
