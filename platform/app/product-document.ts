/**
 * 产品文档渲染：把一次页面渲染的结果拼成完整 HTML 文档。
 *
 * 纯函数、零运行时依赖（不读文件、不起服务、不碰 `node:http`），因此既能被构建期静态导出调用，
 * 也能被运行期宿主调用；模板不再保存静态 html 副本（浏览器应用、静态站点、独立服务都从这里出文档）。
 *
 * 骨架拼装只有一份事实：本文件只声明产品页面的文档语义（`<div id="app">` 挂载点、
 * `window.__KAIWU_PRODUCT__` 载荷约定、标题/样式表/客户端入口），真实 HTML 信封由
 * `document-envelope.ts` 产出——平台控制台外壳文档与产品文档走同一个信封，写法不会走偏。
 *
 * 与 `host.ts` 的 `shellDocumentHtml` 的区别：那是平台控制台自己的外壳文档（主题、图标雪碧图、
 * 内联样式、启动载荷）；这里只放产品页面需要的东西，页面内容由产品用自己的框架渲染，平台不关心
 * 它是 React、Vue 还是别的。
 */
import { renderDocumentEnvelope } from './document-envelope.ts';

export interface ProductDocument {
  readonly title: string;
  /** 首屏标记：由产品用自己的框架渲染。纯客户端形态不给，文档只留挂载点。 */
  readonly markup?: string;
  /** 与首屏标记同源的数据，序列化后在同一份文档里下发；不序列化应用载荷的形态不给。 */
  readonly data?: unknown;
  /** 额外样式表（相对站点根），按顺序注入。 */
  readonly stylesheets?: readonly string[];
}

/** 文档渲染选项：客户端入口地址、资源前缀、或直接内联客户端脚本（静态导出用）。 */
export interface RenderProductOptions {
  /** 客户端入口脚本（站点根相对），缺省 `app.js`。 */
  readonly clientEntry?: string;
  /** 资源地址前缀：服务端 `/`，静态导出 `./`。 */
  readonly base?: string;
  /** 内联客户端脚本源码：给了就内联，不再外链（`file://` 打开也能跑）。 */
  readonly inlineClient?: string;
  /** 文档语言，缺省 `zh-CN`。 */
  readonly lang?: string;
}

export function renderProductDocument(document: ProductDocument, options: RenderProductOptions = {}): string {
  const base = options.base ?? '/';
  const assetUrl = (href: string): string => base + href.replace(/^\//, '');
  const client = options.inlineClient === undefined
    ? { type: 'module', src: assetUrl(options.clientEntry ?? 'app.js') }
    : { type: 'module', inline: options.inlineClient };
  return renderDocumentEnvelope({
    ...(options.lang === undefined ? {} : { lang: options.lang }),
    documentTitle: document.title,
    stylesheets: (document.stylesheets ?? []).map(assetUrl),
    rootHtml: `<div id="app">${document.markup ?? ''}</div>`,
    payloads: document.data === undefined
      ? []
      : [{ globalName: 'window.__KAIWU_PRODUCT__', value: document.data, spaced: false }],
    scripts: [client],
    trailingNewline: true,
  });
}
