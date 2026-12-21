/**
 * 页面导航声明：数据与内容（组件中心分组页）。
 * id = 目录名 content；children 为组内组件叶子，标签默认切换型（同组共用一个标签，标题跟随组件）。
 */
import { componentGroupPageOf } from '../../../../../shared/domain/component-groups.ts'

export const page = componentGroupPageOf('content', 10)