import { Check, Copy } from 'lucide-react'
import { useState } from 'react'

/**
 * A small, safe Markdown renderer for chat answers: paragraphs, bullet and numbered lists,
 * headings, fenced code blocks, `inline code`, **bold** and *italics*. Builds React elements only
 * (no raw HTML), so AI text can never inject markup.
 */
export default function Markdown({ text }) {
  return <div className="md">{blocks(String(text || ''))}</div>
}

function blocks(text) {
  const out = []
  const parts = text.split(/```/)
  parts.forEach((part, i) => {
    if (i % 2 === 1) {
      const newline = part.indexOf('\n')
      const lang = newline === -1 ? '' : part.slice(0, newline).trim()
      const code = newline === -1 ? part : part.slice(newline + 1)
      out.push(<CodeBlock key={`c${i}`} lang={lang} code={code.replace(/\n$/, '')} />)
    } else {
      out.push(...textBlocks(part, `t${i}`))
    }
  })
  return out
}

function textBlocks(text, keyBase) {
  const out = []
  let list = null
  let para = []

  const flushPara = () => {
    if (para.length) out.push(<p key={`${keyBase}p${out.length}`}>{inline(para.join(' '))}</p>)
    para = []
  }
  const flushList = () => {
    if (list) {
      const Tag = list.ordered ? 'ol' : 'ul'
      out.push(
        <Tag key={`${keyBase}l${out.length}`}>
          {list.items.map((item, j) => (
            <li key={j}>{inline(item)}</li>
          ))}
        </Tag>,
      )
    }
    list = null
  }

  for (const raw of text.split('\n')) {
    const line = raw.trimEnd()
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/)
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/)
    const heading = line.match(/^\s*#{1,4}\s+(.*)$/)
    if (bullet || numbered) {
      flushPara()
      const ordered = Boolean(numbered)
      if (!list || list.ordered !== ordered) {
        flushList()
        list = { ordered, items: [] }
      }
      list.items.push((bullet || numbered)[1])
    } else if (heading) {
      flushPara()
      flushList()
      out.push(
        <p key={`${keyBase}h${out.length}`} className="md-heading">
          {inline(heading[1])}
        </p>,
      )
    } else if (!line.trim()) {
      flushPara()
      flushList()
    } else if (list && /^\s{2,}/.test(raw)) {
      list.items[list.items.length - 1] += ` ${line.trim()}` // continuation of a list item
    } else {
      flushList()
      para.push(line.trim())
    }
  }
  flushPara()
  flushList()
  return out
}

function inline(text) {
  return text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\s][^*\n]*?\*)/g).map((part, i) => {
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={i} className="inline-code">
          {part.slice(1, -1)}
        </code>
      )
    }
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{inline(part.slice(2, -2))}</strong>
    }
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) {
      return <em key={i}>{inline(part.slice(1, -1))}</em>
    }
    return part
  })
}

function CodeBlock({ lang, code }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard blocked: nothing to do.
    }
  }
  return (
    <div className="md-code">
      <div className="md-code-bar">
        <span>{lang || 'code'}</span>
        <button type="button" onClick={copy} aria-label="Copy code">
          {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  )
}
