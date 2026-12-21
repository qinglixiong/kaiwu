/** 组件预览：tabs。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { Text } from '../../../ui/components/Text.tsx'
import { Tabs } from '../../../ui/components/Tabs.tsx'

export default function TabsDemo() {
  return (
    <Tabs items={[{ value: 'a', label: '价格台账' }, { value: 'b', label: '配货单' }, { value: 'c', label: '禁用页', disabled: true }]}>
      <Tabs.Panel value="a"><Text>标签内容 A：下划线指示条横滑跟随。</Text></Tabs.Panel>
      <Tabs.Panel value="b"><Text>标签内容 B。</Text></Tabs.Panel>
      <Tabs.Panel value="c"><Text>不可达。</Text></Tabs.Panel>
    </Tabs>
  )
}
