import {
  ArrowRight,
  CircleCheck,
  FlaskConical,
  Gauge,
  Globe,
  Lightbulb,
  Play,
  ScanSearch,
  Sparkles,
  WandSparkles,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import Page from '../components/Page.jsx'
import '../styles/home.css'

const FEATURES = [
  {
    icon: ScanSearch,
    title: 'Real analysis',
    text: 'Compiler and static-analysis checks (pyflakes, javac, gcc), explained in plain words by Google Gemini.',
  },
  {
    icon: Lightbulb,
    title: 'Learning mode',
    text: 'Step-by-step hints and an AI tutor chat that lead you to the bug yourself. The full fix stays hidden until you ask.',
    isNew: true,
  },
  {
    icon: WandSparkles,
    title: 'AI fix, verified',
    text: 'A corrected version with every change explained, checked by the compiler before you see it.',
  },
  {
    icon: FlaskConical,
    title: 'Tests that prove it',
    text: 'AI writes test cases, then runs your original and the fix side by side: see 2/5 become 5/5.',
    isNew: true,
  },
  {
    icon: Gauge,
    title: 'Complexity coach',
    text: 'Big-O time and space, the exact bottleneck, and a faster version when one exists.',
    isNew: true,
  },
  {
    icon: Globe,
    title: 'Runs anywhere',
    text: 'Python runs right in your browser. Java and C run on your computer or in the cloud.',
    isNew: true,
  },
]

const STEPS = [
  { title: 'Paste or open code', text: 'Python, Java or C, or start from an example with a hidden bug.' },
  { title: 'Analyze', text: 'See every problem underlined in the editor, with a clear explanation.' },
  { title: 'Learn or fix', text: 'Follow the hints, or reveal the AI fix and compare it side by side.' },
  { title: 'Prove it', text: 'Generate tests, run both versions, and check the complexity.' },
]

const DEMO_STAGES = ['analyze', 'hint', 'fix', 'tests']

function HeroDemo() {
  const [stage, setStage] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setStage((s) => (s + 1) % DEMO_STAGES.length), 2600)
    return () => clearInterval(timer)
  }, [])
  const current = DEMO_STAGES[stage]
  const fixed = current === 'fix' || current === 'tests'

  return (
    <motion.div
      className="demo card"
      initial={{ opacity: 0, y: 24, rotate: 1.5 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={{ duration: 0.7, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="demo-bar">
        <span className="dot red" />
        <span className="dot amber" />
        <span className="dot green" />
        <span className="demo-file">average.py</span>
        <div className="demo-steps">
          {DEMO_STAGES.map((name, i) => (
            <span key={name} className={i === stage ? 'active' : ''} />
          ))}
        </div>
      </div>
      <pre className="demo-code">
        <code>
          <span className="ln">1</span>
          <span className="kw">def</span> <span className="fn">average</span>(scores):{'\n'}
          <span className="ln">2</span>    total = <span className="num">0</span>{'\n'}
          <span className="ln">3</span>
          <span className={`demo-line ${current === 'analyze' || current === 'hint' ? 'bad' : ''} ${fixed ? 'good' : ''}`}>
            {'    '}
            <span className="kw">for</span> i <span className="kw">in</span> range(len(scores)
            <AnimatePresence initial={false}>
              {!fixed && (
                <motion.span
                  className="removed"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, width: 0 }}
                >
                  {' + 1'}
                </motion.span>
              )}
            </AnimatePresence>
            ):
          </span>
          {'\n'}
          <span className="ln">4</span>        total += scores[i]{'\n'}
          <span className="ln">5</span>    <span className="kw">return</span> total / len(scores)
        </code>
      </pre>

      <div className="demo-panel">
        <AnimatePresence mode="wait">
          <motion.div
            key={current}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3 }}
          >
            {current === 'analyze' && (
              <div className="demo-msg error">
                <ScanSearch size={16} />
                <div>
                  <strong>Line 3 · IndexError</strong>
                  <span>The loop reads one item past the end of the list.</span>
                </div>
              </div>
            )}
            {current === 'hint' && (
              <div className="demo-msg hint">
                <Lightbulb size={16} />
                <div>
                  <strong>Hint 2 of 3</strong>
                  <span>A list of 4 scores has indexes 0 to 3. What is the last i your loop uses?</span>
                </div>
              </div>
            )}
            {current === 'fix' && (
              <div className="demo-msg fix">
                <WandSparkles size={16} />
                <div>
                  <strong>Fix verified by the compiler</strong>
                  <span>Line 3: removed “+ 1” so the loop stops at the last item.</span>
                </div>
              </div>
            )}
            {current === 'tests' && (
              <div className="demo-tests">
                <div className="demo-test-row">
                  <span>Original</span>
                  <div className="bar">
                    <motion.i className="fail" initial={{ width: 0 }} animate={{ width: '20%' }} transition={{ duration: 0.8 }} />
                  </div>
                  <b>1/5</b>
                </div>
                <div className="demo-test-row">
                  <span>Fixed</span>
                  <div className="bar">
                    <motion.i className="pass" initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: 0.8, delay: 0.15 }} />
                  </div>
                  <b>5/5</b>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  )
}

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
}

export default function Home() {
  return (
    <Page className="home">
      <section className="hero">
        <motion.div className="hero-copy" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.08 } } }}>
          <motion.span className="eyebrow" variants={fadeUp}>
            <Sparkles size={14} /> AI code mentor for Python · Java · C
          </motion.span>
          <motion.h1 variants={fadeUp}>
            Find the bug. Understand it. Fix it. <span className="gradient-text">Prove it.</span>
          </motion.h1>
          <motion.p className="lead" variants={fadeUp}>
            CodeMind AI checks your code with real compilers and Google Gemini, guides you with step-by-step
            hints, writes tests that prove the fix works, and tells you how fast your code really is.
          </motion.p>
          <motion.div className="hero-actions" variants={fadeUp}>
            <Link to="/workspace" className="btn btn-primary btn-lg">
              Open the workspace <ArrowRight size={18} />
            </Link>
            <Link to="/workspace?example=1" className="btn btn-secondary btn-lg">
              <Play size={17} /> Try a buggy example
            </Link>
          </motion.div>
          <motion.ul className="hero-points" variants={fadeUp}>
            <li>
              <CircleCheck size={16} /> Python runs in your browser
            </li>
            <li>
              <CircleCheck size={16} /> No sign-up
            </li>
            <li>
              <CircleCheck size={16} /> History stays on your device
            </li>
          </motion.ul>
        </motion.div>
        <HeroDemo />
      </section>

      <section className="section">
        <motion.div className="section-head" initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.6 }} variants={fadeUp}>
          <h2>Everything you need to go from error to understanding</h2>
          <p>Six tools in one workspace, built for students and reviewers alike.</p>
        </motion.div>
        <motion.div
          className="features"
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.2 }}
          variants={{ show: { transition: { staggerChildren: 0.07 } } }}
        >
          {FEATURES.map(({ icon: Icon, title, text, isNew }) => (
            <motion.article key={title} className="feature card" variants={fadeUp} whileHover={{ y: -4 }}>
              <div className="feature-icon">
                <Icon size={20} />
              </div>
              <h3>
                {title} {isNew && <span className="badge info">New</span>}
              </h3>
              <p>{text}</p>
            </motion.article>
          ))}
        </motion.div>
      </section>

      <section className="section" id="how">
        <motion.div className="section-head" initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.6 }} variants={fadeUp}>
          <h2>How it works</h2>
          <p>Four steps, one screen.</p>
        </motion.div>
        <motion.ol
          className="steps"
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.3 }}
          variants={{ show: { transition: { staggerChildren: 0.1 } } }}
        >
          {STEPS.map((step, i) => (
            <motion.li key={step.title} variants={fadeUp}>
              <span className="step-num">{i + 1}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </motion.li>
          ))}
        </motion.ol>
      </section>

      <motion.section
        className="cta card"
        initial={{ opacity: 0, scale: 0.97 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true, amount: 0.5 }}
        transition={{ duration: 0.5 }}
      >
        <div>
          <h2>Ready to debug smarter?</h2>
          <p>Open the workspace and load an example with a hidden bug.</p>
        </div>
        <Link to="/workspace?example=1" className="btn btn-primary btn-lg">
          Start now <ArrowRight size={18} />
        </Link>
      </motion.section>
    </Page>
  )
}
