/** 组件预览：pagination。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { toast } from '../../../ui/components/Toast.tsx'
import { Pagination } from '../../../ui/components/Pagination.tsx'

export default function PaginationDemo() {
  return <Pagination count={120} pageSize={10} defaultPage={3} onPageChange={(p) => toast.create({ title: `翻到第 ${p} 页`, type: 'info' })} />
}
