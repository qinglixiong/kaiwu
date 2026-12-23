// A04 端侧用例层 · 错误类型
// 用例编排只做翻译/聚合/流程串联；命令形状不合法抛 UseCaseError(400)；
// 远端比较写冲突（409）由下层 DataSource 端口抛 ConflictError，本层不另造类型。

/** 用例命令形状不合法（400） */
export class UseCaseError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UseCaseError';
    this.status = 400;
  }
}
