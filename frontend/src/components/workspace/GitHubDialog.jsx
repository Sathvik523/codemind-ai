import { FileCode2, FileText, FolderGit2, Globe, Lock, ShieldCheck, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { buildRepoFiles, startGitHubSave, suggestRepoName } from '../../lib/github.js'
import { Callout } from './common.jsx'

/** "Save to GitHub" dialog. Opens GitHub's own sign-in page on Continue. */
export default function GitHubDialog({ open, onClose, github, ...project }) {
  return (
    <AnimatePresence>
      {open && <Dialog key="github" onClose={onClose} github={github} project={project} />}
    </AnimatePresence>
  )
}

function Dialog({ onClose, github, project }) {
  const { code, title, fix, getEntryId } = project
  const [repoName, setRepoName] = useState(() => suggestRepoName(title))
  const [description, setDescription] = useState(`${title || 'My program'}, reviewed and tested with CodeMind AI`)
  const [isPrivate, setIsPrivate] = useState(false)
  const [useFixed, setUseFixed] = useState(Boolean(fix))
  const [includeReport, setIncludeReport] = useState(true)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const onKey = (event) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const files = useMemo(
    () => buildRepoFiles({ ...project, useFixed, includeReport }),
    [project, useFixed, includeReport],
  )
  const configured = github?.configured && github.client_id
  const emptyCode = !code.trim()
  const validName = /^[A-Za-z0-9._-]{1,100}$/.test(repoName)

  const go = () => {
    setLeaving(true)
    startGitHubSave({ clientId: github.client_id, repoName, description, isPrivate, files, entryId: getEntryId?.() })
  }

  return (
    <motion.div
      className="modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <motion.div
        className="modal card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gh-title"
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="modal-head">
          <span className="modal-icon">
            <FolderGit2 size={20} />
          </span>
          <div>
            <h2 id="gh-title">Save to GitHub</h2>
            <p>Create a new repository in your own GitHub account with this code.</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {!configured ? (
          <Callout type="info" title="Not set up on this server yet">
            The site owner needs to register a GitHub OAuth app and add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET to
            the backend settings.
          </Callout>
        ) : emptyCode ? (
          <Callout type="warning" title="The editor is empty">
            Write or open some code first.
          </Callout>
        ) : (
          <>
            <label className="field">
              <span>Repository name</span>
              <input
                value={repoName}
                onChange={(event) => setRepoName(event.target.value.replace(/\s+/g, '-'))}
                maxLength={100}
                spellCheck={false}
                autoFocus
              />
              {!validName && <small className="field-error">Use letters, numbers, - _ or . only.</small>}
            </label>
            <label className="field">
              <span>Description</span>
              <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={300} />
            </label>

            <div className="field">
              <span>Visibility</span>
              <div className="choice-row">
                <Choice checked={!isPrivate} onClick={() => setIsPrivate(false)} icon={Globe} title="Public" text="Anyone can see it" />
                <Choice checked={isPrivate} onClick={() => setIsPrivate(true)} icon={Lock} title="Private" text="Only you can see it" />
              </div>
            </div>

            {fix && (
              <div className="field">
                <span>Code to save</span>
                <div className="choice-row">
                  <Choice checked={useFixed} onClick={() => setUseFixed(true)} icon={FileCode2} title="Fixed version" text="The AI fix, verified" />
                  <Choice checked={!useFixed} onClick={() => setUseFixed(false)} icon={FileCode2} title="My editor code" text="Exactly as it is now" />
                </div>
              </div>
            )}

            <label className="check">
              <input type="checkbox" checked={includeReport} onChange={(event) => setIncludeReport(event.target.checked)} />
              Add a README with the review, fix, test results and complexity
            </label>

            <div className="file-preview">
              {files.map((f) => (
                <span key={f.path} className="mono">
                  {f.path === 'README.md' ? <FileText size={14} /> : <FileCode2 size={14} />} {f.path}
                </span>
              ))}
            </div>

            <p className="modal-note">
              <ShieldCheck size={15} />
              You sign in on github.com, so CodeMind never sees your password. GitHub will ask to allow access to
              {isPrivate ? ' your repositories' : ' your public repositories'}; CodeMind uses it once to create this
              repository and does not keep it.
            </p>
          </>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          {configured && !emptyCode && (
            <button type="button" className="btn btn-primary" onClick={go} disabled={!validName || leaving}>
              <FolderGit2 size={17} /> {leaving ? 'Opening GitHub…' : 'Continue to GitHub'}
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  )
}

function Choice({ checked, onClick, icon: Icon, title, text }) {
  return (
    <button type="button" role="radio" aria-checked={checked} className={`choice ${checked ? 'active' : ''}`} onClick={onClick}>
      <Icon size={16} />
      <span>
        <strong>{title}</strong>
        <small>{text}</small>
      </span>
    </button>
  )
}
