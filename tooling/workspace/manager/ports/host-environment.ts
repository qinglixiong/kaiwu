/**
 * HostEnvironment port：宿主身份由适配器提供，用例层不自行猜测仓库位置。
 * 开发态适配器返回平台仓库 checkout 根（用于拒绝把独立项目/工作区建在平台仓库内）；
 * 发布包返回 undefined——安装目录不是平台仓库，不冒充仓库身份（ADR-20261228 CLI 独立分发）。
 */
export interface HostEnvironmentPort {
  /** 平台仓库 checkout 根；发布态为 undefined。每次调用时求值，允许开发态经环境变量改指。 */
  readonly platformRepoRoot: () => string | undefined;
}