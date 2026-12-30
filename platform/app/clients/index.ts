/**
 * 客户端运行时登记：一家框架一个目录，各自给出「控制台入口」「壳运行时入口」「预览入口」三个文件。
 *
 * 换框架＝新增 `clients/<framework>/` 并在登记表加一行；服务端挂载路径、打包脚本与模板都不改。
 */
export interface ClientRuntime {
  readonly framework: string;
  /** 平台控制台客户端入口：把平台业务模块的页面、浮层与页内宿主注入壳运行时，仅供平台自身与服务端 `/client.js` 使用。 */
  readonly consoleEntry: string;
  /** 壳运行时入口：不认任何业务模块，产品项目按同一份公开契约注入自己的页面登记即可。 */
  readonly shellEntry: string;
  /** 资产预览客户端入口。 */
  readonly previewEntry: string;
}

export const CLIENT_RUNTIMES: Readonly<Record<string, ClientRuntime>> = {
  react: {
    framework: 'react',
    consoleEntry: 'platform/app/clients/react/index.ts',
    shellEntry: 'platform/app/clients/react/app.ts',
    previewEntry: 'platform/app/clients/react/preview.ts',
  },
};

export const DEFAULT_CLIENT_RUNTIME: ClientRuntime = CLIENT_RUNTIMES.react as ClientRuntime;
