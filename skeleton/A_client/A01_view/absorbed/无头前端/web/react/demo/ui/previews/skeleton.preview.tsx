/** 组件预览：skeleton。 */
import { Skeleton } from '../../../ui/components/Skeleton.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function SkeletonDemo() {
  return (
    <Stack gap={3}>
      <DemoRow label="文本行 / 圆形 / 矩形">
        <div aria-busy="true" className="hs-demo-skeleton">
          <Skeleton shape="line" width="md" />
          <Skeleton shape="line" width="sm" />
          <Skeleton shape="circle" />
          <Skeleton shape="rect" />
        </div>
      </DemoRow>
    </Stack>
  )
}
