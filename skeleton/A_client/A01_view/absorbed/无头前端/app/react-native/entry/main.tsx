/**
 * app/react-native 入口骨架：证明形态可插拔。
 * 本轮不实现完整 app；切换 frontend=app/react-native 时，
 * 目录存在与 dev.config 可加载成立，业务逻辑仍来自 kernel / projects（共享）。
 */
export const PLATFORM = 'app/react-native' as const
export const STATUS = 'skeleton' as const
