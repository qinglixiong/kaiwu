/** 行容器：高度/内边距/间距只由 .hs-row 提供，页面不得再写一套。 */

import type { ComponentPropsWithoutRef } from 'react'

export function ShellRow({ className, children, ...rest }: ComponentPropsWithoutRef<'div'>) {
  return (
    <div {...rest} className={className ? `hs-row ${className}` : 'hs-row'}>
      {children}
    </div>
  )
}
