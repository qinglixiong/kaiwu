/**
 * 我们的 CodeView：等宽代码块＋复制动作。
 * 复制走浏览器 clipboard（平台能力）；copied 态 1.6s 自复位（纯 UI 反馈，非业务）。
 * 字体/字号/圆角全走 codeview look.css。
 */

import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Button } from './Button.tsx'

export interface CodeViewProps {
  code: string
  language?: string
  /** 隐藏复制钮（纯展示场景） */
  copyable?: boolean
  className?: string
  children?: ReactNode
}

export function CodeView({ code, language, copyable = true, className }: CodeViewProps) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const copy = () => {
    void navigator.clipboard.writeText(code).then(() => {
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1600)
    })
  }
  return (
    <div className={['hs-codeview', className].filter(Boolean).join(' ')} data-state={copied ? 'copied' : 'idle'}>
      <pre className="hs-codeview-pre">
        <code className="hs-codeview-code" data-language={language}>
          {code}
        </code>
      </pre>
      {copyable ? (
        <span className="hs-codeview-copy">
          <Button variant="ghost" size="sm" iconOnly title={copied ? '已复制' : '复制代码'} onClick={copy}>
            {copied ? <Check /> : <Copy />}
            <span className="label">{copied ? '已复制' : '复制代码'}</span>
          </Button>
        </span>
      ) : null}
    </div>
  )
}
