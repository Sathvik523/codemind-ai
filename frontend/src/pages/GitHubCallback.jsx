import { ArrowLeft, CircleAlert, CircleCheck, ExternalLink, FolderGit2, LoaderCircle, RotateCcw } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import Page from '../components/Page.jsx'
import { clearPending, publishToGitHub, readPending, startGitHubSave } from '../lib/github.js'
import { getEntry, saveEntry } from '../lib/history.js'
import '../styles/workspace.css'

/** GitHub sends the user back here after sign-in. We finish creating the repository. */
export default function GitHubCallback() {
  const navigate = useNavigate()
  const started = useRef(false)
  const [pending] = useState(readPending)
  // Read GitHub's answer once, on first render.
  const [initial] = useState(() => checkReturn(pending))
  const [result, setResult] = useState(null)
  const state = result || initial

  useEffect(() => {
    // Remove the one-time code from the address bar so a refresh can't reuse it.
    window.history.replaceState(null, '', window.location.pathname)
    if (started.current || initial.phase !== 'working') return // dev mode runs effects twice; codes work once
    started.current = true
    publishToGitHub(pending, initial.code)
      .then((repo) => {
        if (pending.entryId && getEntry(pending.entryId)) {
          saveEntry(pending.entryId, { github: { url: repo.url, name: `${repo.owner}/${repo.name}` } })
        }
        clearPending()
        setResult({ phase: 'done', repo })
      })
      .catch((err) => setResult({ phase: 'error', message: err.message || 'Something went wrong.' }))
  }, [pending, initial])

  const back = () => navigate('/workspace', pending?.entryId ? { state: { entryId: pending.entryId } } : undefined)
  const retry = () => startGitHubSave({ ...pending, isPrivate: pending.isPrivate })

  return (
    <Page className="gh-page">
      <motion.div className="gh-card card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        {state.phase === 'working' && (
          <>
            <div className="gh-orb">
              <LoaderCircle className="spin" size={28} />
            </div>
            <h1>Creating your repository…</h1>
            <p>Uploading {pending?.files?.length || 0} file(s) to GitHub. This takes a few seconds.</p>
          </>
        )}

        {state.phase === 'done' && (
          <>
            <motion.div className="gh-orb success" initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }}>
              <CircleCheck size={30} />
            </motion.div>
            <h1>Repository created</h1>
            <p className="mono gh-repo">
              <FolderGit2 size={16} /> {state.repo.owner}/{state.repo.name}
              <span className="badge neutral">{state.repo.private ? 'Private' : 'Public'}</span>
            </p>
            <ul className="gh-files">
              {state.repo.files.map((f) => (
                <li key={f} className="mono">
                  {f}
                </li>
              ))}
            </ul>
            <div className="gh-actions">
              <a className="btn btn-primary" href={state.repo.url} target="_blank" rel="noreferrer">
                Open on GitHub <ExternalLink size={16} />
              </a>
              <button type="button" className="btn btn-ghost" onClick={back}>
                <ArrowLeft size={16} /> Back to workspace
              </button>
            </div>
          </>
        )}

        {(state.phase === 'error' || state.phase === 'cancelled') && (
          <>
            <div className={`gh-orb ${state.phase === 'error' ? 'error' : ''}`}>
              <CircleAlert size={30} />
            </div>
            <h1>{state.phase === 'cancelled' ? 'Nothing was saved' : "Couldn't save to GitHub"}</h1>
            <p>{state.message}</p>
            <div className="gh-actions">
              {pending && !state.noRetry && (
                <button type="button" className="btn btn-primary" onClick={retry}>
                  <RotateCcw size={16} /> Try again
                </button>
              )}
              <button type="button" className="btn btn-ghost" onClick={back}>
                <ArrowLeft size={16} /> Back to workspace
              </button>
            </div>
          </>
        )}
      </motion.div>
    </Page>
  )
}

function checkReturn(pending) {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')
  const error = params.get('error')
  if (error) {
    return {
      phase: 'cancelled',
      message:
        error === 'access_denied'
          ? 'You cancelled on GitHub, so nothing was created.'
          : 'GitHub did not complete the sign-in, so nothing was created.',
    }
  }
  if (!pending || !code) {
    return { phase: 'error', message: 'There is nothing to save here. Start again from the Workspace.', noRetry: true }
  }
  if (params.get('state') !== pending.state) {
    return { phase: 'error', message: 'This sign-in did not come from your request, so it was ignored for safety.' }
  }
  return { phase: 'working', code }
}
