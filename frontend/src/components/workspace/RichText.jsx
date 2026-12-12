/** Renders AI text, turning `code` spans into inline code. */
export default function RichText({ text }) {
  if (!text) return null
  const parts = String(text).split(/(`[^`\n]+`)/g)
  return parts.map((part, i) =>
    part.length > 2 && part.startsWith('`') && part.endsWith('`') ? (
      <code key={i} className="inline-code">
        {part.slice(1, -1)}
      </code>
    ) : (
      part
    ),
  )
}
