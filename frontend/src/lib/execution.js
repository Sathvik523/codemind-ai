// Runs code and test cases: Python in the browser (falls back to the server), Java/C on the server.
import { api } from './api.js'
import { runPython } from './pyRunner.js'

/** Same rule as the backend: ignore trailing spaces and trailing blank lines. */
export function normalizeOutput(text) {
  const lines = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
  while (lines.length && !lines[lines.length - 1]) lines.pop()
  return lines.join('\n')
}

export async function runCode(language, code, stdin = '') {
  if (language === 'python') {
    try {
      return await runPython(code, stdin)
    } catch {
      // Browser engine unavailable (e.g. offline CDN): use the server instead.
    }
  }
  return api.run({ language, code, stdin })
}

export async function runTestCases(language, code, tests, onProgress) {
  if (language === 'python') {
    try {
      const results = []
      for (const test of tests) {
        const out = await runPython(code, test.stdin)
        const passed = out.status === 'success' && normalizeOutput(out.stdout) === normalizeOutput(test.expected_output)
        results.push({
          name: test.name,
          passed,
          expected_output: test.expected_output,
          actual_output: out.stdout,
          status: out.status,
          message: out.message || out.stderr?.split('\n').slice(-1)[0] || null,
        })
        onProgress?.(results.length, tests.length)
      }
      return { passed: results.filter((r) => r.passed).length, total: results.length, results, runner: 'browser' }
    } catch {
      // fall through to the server
    }
  }
  const data = await api.runTests({ language, code, tests })
  onProgress?.(tests.length, tests.length)
  return data
}
