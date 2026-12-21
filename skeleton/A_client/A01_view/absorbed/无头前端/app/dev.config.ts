/**
 * app 形态开发态骨架：React Native 的 Metro 启动方式。
 * 本轮只证明"换形态可插拔"，不实现完整 app；真正启动时提示未实现。
 */

import type { DevConfig } from '../../kernel/compose/dev.ts'

export const devConfig: DevConfig = {
  port: 8081, // Metro 默认端口
  scanPorts: [8081, 8082, 8083],
  processMatch: 'metro',
  start() {
    throw new Error('app/react-native 开发态未实现（骨架）：本轮只证明多端结构可插拔')
  },
}
