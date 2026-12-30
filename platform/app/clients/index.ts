/**
 * 客户端运行时登记：一家框架一个目录，各自给出「控制台入口」「壳运行时入口」「预览入口」三个文件。
 *
 * 结构上并列表达「多套客户端运行时」：每家的实现状态显式登记（`available` 已实现 / `reserved` 保留位）。
 * 换框架＝新增 `clients/<framework>/` 并在登记表加一行；服务端挂载路径、打包脚本与模板都不改。
 */
/** 实现状态：`available` 可用；`reserved` 位置已留、实现未到。 */
export type ClientRuntimeStatus = 'available' | 'reserved';

export interface ClientRuntime {
  readonly framework: string;
  readonly status: ClientRuntimeStatus;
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
    status: 'available',
    consoleEntry: 'platform/app/clients/react/index.ts',
    shellEntry: 'platform/app/clients/react/app.ts',
    previewEntry: 'platform/app/clients/react/preview.ts',
  },
  vue: {
    framework: 'vue',
    status: 'available',
    consoleEntry: 'platform/app/clients/vue/index.ts',
    shellEntry: 'platform/app/clients/vue/app.ts',
    previewEntry: 'platform/app/clients/vue/preview.ts',
  },
};

/** 可选客户端运行时：打包与服务端挂载只认这一组。 */
export function availableClientRuntimes(): readonly ClientRuntime[] {
  return Object.values(CLIENT_RUNTIMES).filter((entry) => entry.status === 'available');
}

export const DEFAULT_CLIENT_RUNTIME: ClientRuntime = CLIENT_RUNTIMES.react as ClientRuntime;
