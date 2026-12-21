/**
 * ui-spec 选择注入：ui 不认识 shell.config。
 * 组合根在挂载前用 shell.config.ts 的 design.uiSpecs 包一层；组件只问“我该用哪套”。
 */

import { createContext, useContext, type ReactNode } from 'react'
import {
  DEFAULT_UI_SPECS,
  selectUiSpec,
  type UiSpecComponent,
  type UiSpecMap,
} from './specs.ts'

type UiSpecSelection = Partial<Record<UiSpecComponent, string>>

const UiSpecContext = createContext<UiSpecSelection>({})

export function UiSpecProvider({ selection, children }: { selection: UiSpecSelection; children: ReactNode }) {
  return <UiSpecContext.Provider value={selection}>{children}</UiSpecContext.Provider>
}

export function useUiSpec<K extends UiSpecComponent>(component: K): UiSpecMap[K] {
  const selection = useContext(UiSpecContext)
  const name = selection[component] ?? DEFAULT_UI_SPECS[component]
  return selectUiSpec(component as never, name) as UiSpecMap[K]
}
