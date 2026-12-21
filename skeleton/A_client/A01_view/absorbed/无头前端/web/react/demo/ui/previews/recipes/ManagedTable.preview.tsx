/** 配方预览：ManagedTable。复用 table 的浏览与筛选场景，配方详情只讲表格列表页最常用的两种接入。 */

import { scenarios as tableScenarios } from '../table.preview.tsx'

export const scenarios = tableScenarios.filter((scenario) => scenario.id === 'browse' || scenario.id === 'facets')

export default scenarios[0]!.Demo