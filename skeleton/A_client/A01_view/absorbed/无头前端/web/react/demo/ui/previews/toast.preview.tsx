/** 组件预览：toast。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { Button } from '../../../ui/components/Button.tsx'
import { toast } from '../../../ui/components/Toast.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function ToastDemo() {
  return (
    <DemoRow label="类型">
      <Button onClick={() => toast.create({ title: '保存成功', description: '台账已同步', type: 'success' })}>成功</Button>
      <Button onClick={() => toast.create({ title: '保存失败', description: '网络错误', type: 'error' })}>失败</Button>
      <Button onClick={() => toast.create({ title: '提示', type: 'info' })}>信息</Button>
    </DemoRow>
  )
}
