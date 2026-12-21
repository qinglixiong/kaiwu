/**
 * 二维码（纯 SVG）：用于两步验证 otpauth 链接扫码绑定。
 * 固定黑白（静态色板令牌）保证暗色主题下也能被验证器 App 扫出来；不引入外部图片请求。
 */
import { useMemo } from 'react'
import qrcode from 'qrcode-generator'

export function QrCode({ text, label }: { text: string; label: string }) {
  const { count, cells } = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(text)
    qr.make()
    const n = qr.getModuleCount()
    const dark: Array<[number, number]> = []
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) if (qr.isDark(r, c)) dark.push([r, c])
    }
    return { count: n, cells: dark }
  }, [text])
  const span = count + 4
  return (
    <svg className="hs-dash-qr" viewBox={`-2 -2 ${span} ${span}`} role="img" aria-label={label}>
      {cells.map(([r, c]) => (
        <rect key={`${r}-${c}`} className="hs-dash-qr-module" x={c} y={r} width={1} height={1} />
      ))}
    </svg>
  )
}
