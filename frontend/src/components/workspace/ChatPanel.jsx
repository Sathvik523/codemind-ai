import { Eraser, GraduationCap, MessagesSquare, RotateCcw, SendHorizontal, Sparkles } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import Markdown from './Markdown.jsx'

const SUGGESTIONS = [
  'Why does my code crash?',
  'Explain this code line by line',
  'How can I make it faster?',
  'What concept should I practise here?',
]

export default function ChatPanel({ messages, busy, error, learning, onSend, onRetry, onClear }) {
  const [draft, setDraft] = useState('')
  const listRef = useRef(null)
  const inputRef = useRef(null)

  // Keep the newest message in view.
  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' })
  }, [messages.length, busy, error])

  // Grow the input with its text, up to a limit.
  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = `${Math.min(input.scrollHeight, 140)}px`
    input.style.overflowY = input.scrollHeight > 140 ? 'auto' : 'hidden'
  }, [draft])

  const send = (text = draft) => {
    const clean = text.trim()
    if (!clean || busy) return
    onSend(clean)
    setDraft('')
  }

  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      send()
    }
  }

  return (
    <div className="chat">
      <div className="chat-head">
        <span className={`chat-mode ${learning ? 'on' : ''}`}>
          {learning ? <GraduationCap size={14} /> : <Sparkles size={14} />}
          {learning ? 'Tutor mode: guides you, no full answers' : 'Ask anything about your code'}
        </span>
        {messages.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClear} disabled={busy}>
            <Eraser size={14} /> Clear
          </button>
        )}
      </div>

      <div className="chat-list" ref={listRef} aria-live="polite">
        {messages.length === 0 && !busy ? (
          <motion.div className="chat-empty" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <div className="empty-icon">
              <MessagesSquare size={24} />
            </div>
            <h3>Ask about your code</h3>
            <p>The AI sees the code in your editor right now, so just ask.</p>
            <div className="chat-suggestions">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className="chat-chip" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </motion.div>
        ) : (
          <AnimatePresence initial={false}>
            {messages.map((m, i) => (
              <motion.div
                key={i}
                className={`chat-msg ${m.role}`}
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                {m.role === 'assistant' && (
                  <span className="chat-avatar" aria-hidden="true">
                    <Sparkles size={14} />
                  </span>
                )}
                <div className="chat-bubble">
                  {m.role === 'assistant' ? <Markdown text={m.content} /> : <p>{m.content}</p>}
                </div>
              </motion.div>
            ))}
            {busy && (
              <motion.div key="typing" className="chat-msg assistant" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <span className="chat-avatar" aria-hidden="true">
                  <Sparkles size={14} />
                </span>
                <div className="chat-bubble typing" aria-label="CodeMind AI is typing">
                  <span />
                  <span />
                  <span />
                </div>
              </motion.div>
            )}
            {error && !busy && (
              <motion.div key="error" className="chat-error" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <span>{error}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>
                  <RotateCcw size={14} /> Try again
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>

      <form
        className="chat-input"
        onSubmit={(event) => {
          event.preventDefault()
          send()
        }}
      >
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          maxLength={4000}
          placeholder="Ask about your code…  (Enter to send, Shift+Enter for a new line)"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          aria-label="Message"
        />
        <button type="submit" className="btn btn-primary chat-send" disabled={busy || !draft.trim()} aria-label="Send">
          <SendHorizontal size={17} />
        </button>
      </form>
    </div>
  )
}
