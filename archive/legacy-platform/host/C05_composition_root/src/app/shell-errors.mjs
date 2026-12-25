// C05 壳契约错误类型（单一错误类，shell-port 与各壳适配器共用，禁止抛裸 Error 导致调用方无法区分契约失败）。
export class ShellContractError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ShellContractError';
  }
}
