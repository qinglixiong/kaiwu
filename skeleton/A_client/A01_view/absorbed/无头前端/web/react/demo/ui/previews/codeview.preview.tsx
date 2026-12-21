/** 组件预览：codeview。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { CodeView } from '../../../ui/components/CodeView.tsx'

export default function CodeViewDemo() {
  return <CodeView code={'const price = base * (1 + point / 100)\n// 基价 × 铜点 = 实价'} language="ts" />
}
