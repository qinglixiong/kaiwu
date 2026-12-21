/**
 * 轻量 Markdown 渲染：帮助中心正文用到标题、段落、列表、引用、表格、行内代码、粗体、链接与围栏代码块。
 * 表格用于参数表 / 选项速查（| 表头 | 与 | --- | 分隔行），横向可滚动、不撑破内容区。
 * 不引第三方解析器，不渲染原始 HTML，所有链接限定为安全协议。
 */
import type { ReactNode } from 'react'

function safeHref(raw: string): string | null {
  const href = raw.trim()
  if (/^(https?:|mailto:|\/|#)/i.test(href)) return href
  return null
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g
  let last = 0
  let index = 0
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0
    if (start > last) nodes.push(text.slice(last, start))
    const token = match[0]
    const key = `${keyPrefix}-${index++}`
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(<code key={key} className="hs-help-inline-code">{token.slice(1, -1)}</code>)
    } else {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)
      const href = link ? safeHref(link[2]) : null
      if (link && href) {
        nodes.push(
          <a key={key} href={href} target={href.startsWith('/') || href.startsWith('#') ? undefined : '_blank'} rel="noreferrer">
            {link[1]}
          </a>,
        )
      } else {
        nodes.push(token)
      }
    }
    last = start + token.length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

function isBlockStart(line: string): boolean {
  return /^(#{1,4}\s|```|[-*]\s|\d+\.\s|>\s)/.test(line)
}

function isTableDivider(line: string): boolean {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line)
}

function splitTableRow(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
}

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i += 1
      continue
    }

    if (line.trim().startsWith('```')) {
      const code: string[] = []
      i += 1
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        code.push(lines[i])
        i += 1
      }
      if (i < lines.length) i += 1
      blocks.push(<pre key={`code-${blocks.length}`} className="hs-code-block">{code.join('\n')}</pre>)
      continue
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(line)
    if (heading) {
      const level = Math.min(heading[1].length + 1, 4)
      const content = renderInline(heading[2], `h-${blocks.length}`)
      if (level === 2) blocks.push(<h2 key={`h-${blocks.length}`}>{content}</h2>)
      else if (level === 3) blocks.push(<h3 key={`h-${blocks.length}`}>{content}</h3>)
      else blocks.push(<h4 key={`h-${blocks.length}`}>{content}</h4>)
      i += 1
      continue
    }

    if (/^>\s/.test(line)) {
      const quote: string[] = []
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^>\s?/, ''))
        i += 1
      }
      blocks.push(<blockquote key={`q-${blocks.length}`}>{renderInline(quote.join(' '), `q-${blocks.length}`)}</blockquote>)
      continue
    }

    if (/^[-*]\s/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^[-*]\s/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ''))
        i += 1
      }
      blocks.push(
        <ul key={`ul-${blocks.length}`}>
          {items.map((item, idx) => <li key={idx}>{renderInline(item, `ul-${blocks.length}-${idx}`)}</li>)}
        </ul>,
      )
      continue
    }

    if (/^\d+\.\s/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, ''))
        i += 1
      }
      blocks.push(
        <ol key={`ol-${blocks.length}`}>
          {items.map((item, idx) => <li key={idx}>{renderInline(item, `ol-${blocks.length}-${idx}`)}</li>)}
        </ol>,
      )
      continue
    }

    if (line.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1]!)) {
      const header = splitTableRow(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i]!.trim() && lines[i]!.includes('|')) {
        rows.push(splitTableRow(lines[i]!))
        i += 1
      }
      blocks.push(
        <div key={`table-${blocks.length}`} className="hs-help-table-wrap">
          <table className="hs-help-table">
            <thead>
              <tr>
                {header.map((cell, ci) => (
                  <th key={`h-${ci}`} scope="col">{renderInline(cell, `th-${blocks.length}-${ci}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={`r-${ri}`}>
                  {header.map((_, ci) => (
                    <td key={`c-${ci}`}>{renderInline(row[ci] ?? '', `td-${blocks.length}-${ri}-${ci}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    const paragraph: string[] = [line]
    i += 1
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) {
      paragraph.push(lines[i])
      i += 1
    }
    blocks.push(<p key={`p-${blocks.length}`}>{renderInline(paragraph.join(' '), `p-${blocks.length}`)}</p>)
  }

  return <div className="hs-help-prose">{blocks}</div>
}