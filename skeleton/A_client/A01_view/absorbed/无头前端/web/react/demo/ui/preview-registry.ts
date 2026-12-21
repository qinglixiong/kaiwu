/**
 * 组件预览注册表：按文件名自动发现 previews/<组件>.preview.tsx。
 * 组件中心只读这里与 registry.json / component-api.json 生成物，不手写组件清单。
 * 预览件若导出 scenarios，则按场景逐个展示；否则回落到默认导出的单场景。
 */

import type { ComponentType } from 'react'
import type { PreviewScenario } from './preview-kit.tsx'

export interface PreviewModule {
  default: ComponentType
  scenarios?: PreviewScenario[]
}

const MODULES = import.meta.glob<PreviewModule>('./previews/*.preview.tsx', { eager: true })
const RECIPE_MODULES = import.meta.glob<PreviewModule>('./previews/recipes/*.preview.tsx', { eager: true })

function scenariosFrom(mod: PreviewModule | undefined): PreviewScenario[] {
  if (mod?.scenarios?.length) return mod.scenarios
  if (!mod?.default) return []
  return [{
    id: 'standard',
    label: '标准形态',
    description: '组件默认长相与常见交互状态；实际页面按用途配置尺寸、语义与状态。',
    Demo: mod.default,
  }]
}

export function previewOf(name: string): PreviewModule | undefined {
  return MODULES[`./previews/${name}.preview.tsx`]
}

export function scenariosOf(name: string): PreviewScenario[] {
  return scenariosFrom(previewOf(name))
}

/** 组合配方预览：按 recipes/<Name>.preview.tsx 自动发现。 */
export function recipeScenariosOf(name: string): PreviewScenario[] {
  return scenariosFrom(RECIPE_MODULES[`./previews/recipes/${name}.preview.tsx`])
}