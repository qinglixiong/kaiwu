/**
 * desktop 形态开发态骨架：Electron/Tauri 的 dev 模式。
 * 本轮只证明"换形态可插拔"，不实现完整桌面应用。
 */

import type { DevConfig } from '../../kernel/compose/dev.ts'

export const devConfig: DevConfig = {
  port: 5174,
  scanPorts: [5174, 5175, 5176],
  processMatch: 'electron',
  start() {
    throw new Error('desktop/electron 开发态未实现（骨架）：本轮只证明多端结构可插拔')
  },
}
