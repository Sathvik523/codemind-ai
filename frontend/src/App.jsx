import { AnimatePresence, MotionConfig } from 'motion/react'
import { Route, Routes, useLocation } from 'react-router'
import Navbar from './components/Navbar.jsx'
import GitHubCallback from './pages/GitHubCallback.jsx'
import HistoryPage from './pages/History.jsx'
import Home from './pages/Home.jsx'
import NotFound from './pages/NotFound.jsx'
import Workspace from './pages/Workspace.jsx'

export default function App() {
  const location = useLocation()
  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        <Navbar />
        <AnimatePresence mode="wait">
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<Home />} />
            <Route path="/workspace" element={<Workspace />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/github/callback" element={<GitHubCallback />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AnimatePresence>
        <footer className="footer">
          CodeMind AI · Find the bug, understand it, fix it, prove it · Python · Java · C
        </footer>
      </div>
    </MotionConfig>
  )
}
