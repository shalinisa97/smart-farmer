import { Fragment } from 'react';

/**
 * Tiny, safe markdown renderer for chatbot replies.
 * Supports **bold**, _italic_, `code`, "- " bullet lists, "1." numbered lists and # headings.
 * Everything is rendered as React text nodes (no dangerouslySetInnerHTML).
 */
function renderInline(text, keyBase) {
  const out = [];
  const regex = /(\*\*[^*\n]+\*\*|`[^`\n]+`|(?:^|(?<=\s))_[^_\n]+_(?=\s|$|[.,;:!?)]))/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyBase}-i${i++}`;
    if (tok.startsWith('**')) {
      out.push(
        <strong key={key} className="font-semibold text-coffee">
          {tok.slice(2, -2)}
        </strong>,
      );
    } else if (tok.startsWith('`')) {
      out.push(
        <code key={key} className="rounded-md bg-cream-100 px-1.5 py-0.5 font-mono text-[0.86em] text-coffee">
          {tok.slice(1, -1)}
        </code>,
      );
    } else {
      const trimmed = tok.match(/^(\s*)_([^_]+)_(\s*)$/);
      if (trimmed) {
        if (trimmed[1]) out.push(trimmed[1]);
        out.push(
          <em key={key} className="text-ink-soft">
            {trimmed[2]}
          </em>,
        );
        if (trimmed[3]) out.push(trimmed[3]);
      } else {
        out.push(<em key={key}>{tok.slice(1, -1)}</em>);
      }
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out.map((part, idx) => <Fragment key={`${keyBase}-f${idx}`}>{part}</Fragment>);
}

function parseBlocks(content) {
  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    // Heading
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      blocks.push({ type: 'heading', text: h[2].trim() });
      i += 1;
      continue;
    }
    // Bullet list
    if (/^\s*[-•*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-•*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-•*]\s+/, '').trim());
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }
    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, '').trim());
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }
    // Standalone bold line acts as a sub-heading
    if (/^\*\*[^*]+\*\*:?$/.test(line.trim())) {
      blocks.push({ type: 'heading', text: line.trim().replace(/^\*\*|\*\*:?$/g, '') });
      i += 1;
      continue;
    }
    // Paragraph: gather until blank line or a block starter
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*[-•*]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^#{1,4}\s+/.test(lines[i])
    ) {
      para.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'p', text: para.join(' ') });
  }
  return blocks;
}

export default function Markdown({ content, className = '' }) {
  const blocks = parseBlocks(content);
  return (
    <div className={`space-y-2 text-[14.5px] leading-relaxed ${className}`}>
      {blocks.map((b, idx) => {
        if (b.type === 'heading') {
          return (
            <h4 key={idx} className="pt-1 font-display text-[14.5px] font-semibold text-coffee">
              {renderInline(b.text, `h${idx}`)}
            </h4>
          );
        }
        if (b.type === 'ul') {
          return (
            <ul key={idx} className="space-y-1.5 pl-1">
              {b.items.map((it, j) => (
                <li key={j} className="flex gap-2.5">
                  <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-clay" aria-hidden="true" />
                  <span className="min-w-0">{renderInline(it, `u${idx}-${j}`)}</span>
                </li>
              ))}
            </ul>
          );
        }
        if (b.type === 'ol') {
          return (
            <ol key={idx} className="space-y-1.5 pl-1">
              {b.items.map((it, j) => (
                <li key={j} className="flex gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-coffee text-[10px] font-semibold text-cream-50">{j + 1}</span>
                  <span className="min-w-0">{renderInline(it, `o${idx}-${j}`)}</span>
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx} className="text-ink">
            {renderInline(b.text, `p${idx}`)}
          </p>
        );
      })}
    </div>
  );
}
