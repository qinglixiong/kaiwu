/** 组件预览：tree。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { Tree } from '../../../ui/components/Tree.tsx'

export default function TreeDemo() {
  return (
    <Tree
      nodes={[
        { id: 'a', name: '水电材料', children: [{ id: 'a1', name: '伟星管业' }, { id: 'a2', name: '日丰管业' }] },
        { id: 'b', name: '开关照明', children: [{ id: 'b1', name: '公牛' }] },
        { id: 'c', name: '防水涂料' },
      ]}
      defaultExpanded={['a']}
      defaultSelected={['a1']}
    />
  )
}
