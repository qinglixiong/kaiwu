/**
 * 客户端运行时登记：一家框架一个目录，各自给出「应用入口」与「预览入口」两个文件。
 *
 * 换框架＝新增 `clients/<framework>/` 并在登记表加一行；服务端挂载路径、打包脚本与模板都不改。
 */
export interface ClientRuntime {
  readonly framework: string;
  /** 统一应用客户端入口（hydration + 壳层状态 + 页面宿主）。 */
  readonly appEntry: string;
  /** 资产预览客户端入口。 */
  readonly previewEntry: string;
}

export const CLIENT_RUNTIMES: Readonly<Record<string, ClientRuntime>> = {
  react: {
    framework: 'react',
    appEntry: 'platform/app/clients/react/app.ts',
    previewEntry: 'platform/app/clients/react/preview.ts',
  },
};

export const DEFAULT_CLIENT_RUNTIME: ClientRuntime = CLIENT_RUNTIMES.react as ClientRuntime;
