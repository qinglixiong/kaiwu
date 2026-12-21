/** 配方预览：EditableTable。复用 table 的格内编辑两种场景（快改 / 批量录入）。 */

import { scenarios as tableScenarios } from '../table.preview.tsx'

export const scenarios = tableScenarios.filter((scenario) => scenario.id === 'quick-edit' || scenario.id === 'entry')

export default scenarios[0]!.Demo