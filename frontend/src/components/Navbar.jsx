import { CodeXml, History, House, Moon, Sun, TerminalSquare } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { NavLink } from 'react-router'
import { useHealth } from '../lib/health.js'
import { useTheme } from '../lib/theme.js'

const LINKS = [
  { to: '/', label: 'Home', icon: House, end: true },
  { to: '/workspace', label: 'Workspace', icon: TerminalSquare },
  { to: '/history', label: 'History', icon: History },
]

function StatusChip() {
  const { status, data } = useHealth()
  const text =
    status === 'checking'
      ? 'Connecting…'
      : status === 'offline'
        ? 'Server offline'
        : data?.ai?.configured
          ? 'AI ready'
          : 'AI key missing'
  const title =
    status === 'offline'
      ? "Can't reach the backend. Start it with start.bat."
      : data
        ? `Model: ${data.ai.model} · Java: ${data.runners.java} · C: ${data.runners.c}`
        : ''
  return (
    <span className="status-chip" title={title}>
      <span className={`status-dot ${status === 'online' && !data?.ai?.configured ? 'checking' : status}`} />
      <span className="status-text">{text}</span>
    </span>
  )
}

export default function Navbar() {
  const [theme, toggleTheme] = useTheme()
  return (
    <header className="navbar">
      <div className="navbar-inner">
        <NavLink to="/" className="brand" aria-label="CodeMind AI home">
          <span className="brand-mark">
            <CodeXml size={19} strokeWidth={2.4} />
          </span>
          <span>
            CodeMind AI
            <small>Learn · Fix · Prove</small>
          </span>
        </NavLink>

        <nav className="nav-links" aria-label="Main">
          {LINKS.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span layoutId="nav-pill" className="nav-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />
                  )}
                  <Icon size={16} />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="nav-right">
          <StatusChip />
          <button
            type="button"
            className="icon-button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={theme}
                initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
                animate={{ rotate: 0, opacity: 1, scale: 1 }}
                exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
                transition={{ duration: 0.22 }}
                style={{ display: 'grid' }}
              >
                {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              </motion.span>
            </AnimatePresence>
          </button>
        </div>
      </div>
    </header>
  )
}
