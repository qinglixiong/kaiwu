/**
 * 页面导航声明：组合配方（组件中心配方分组页）。
 * id = 目录名 recipes；children 由 recipe-catalog 派生为每个配方详情，标签默认切换型。
 */
import { recipeGroupPageOf } from '../../../../../shared/domain/recipe-catalog.ts'

export const page = recipeGroupPageOf(60)
