/**
 * 产品文档渲染：把一次页面渲染的结果拼成完整 HTML 文档。
 *
 * 纯函数、零运行时依赖（不读文件、不起服务、不碰 `node:http`），因此既能被构建期静态导出调用，
 * 也能被运行期宿主调用；文档骨架只此一处，模板不再保存静态 html 副本（浏览器应用、静态站点、
 * 独立服务都从这里出文档）。
 *
 * 与 `host.ts` 的 `shellDocumentHtml` 的区别：那是平台控制台自己的外壳文档（主题、图标雪碧图、
 * 内联样式、启动载荷）；这里只放产品页面需要的东西，页面内容由产品用自己的框架渲染，平台不关心
 * 它是 React、Vue 还是别的。
 */
import { esc } from './html.ts';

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

/** 序列化进内联脚本：`<` 转义，避免数据里出现 `</script>` 提前闭合。 */
function inlineJson(value: unknown): string {
  return JSON.stringify(value ?? null).replace(/</g, '\\u003c');
}

export function renderProductDocument(document: ProductDocument, options: RenderProductOptions = {}): string {
  const base = options.base ?? '/';
  const assetUrl = (href: string): string => base + href.replace(/^\//, '');
  const sheets = (document.stylesheets ?? []).map((href) => `<link rel="stylesheet" href="${esc(assetUrl(href))}" />`).join('\n');
  const client = options.inlineClient === undefined
    ? `<script type="module" src="${esc(assetUrl(options.clientEntry ?? 'app.js'))}"></script>`
    : `<script type="module">${options.inlineClient.replace(/<\/script/gi, '<\\/script')}</script>`;
  const payload = document.data === undefined
    ? ''
    : `<script>window.__KAIWU_PRODUCT__=${inlineJson(document.data)};</script>`;
  return [
    '<!doctype html>',
    `<html lang="${esc(options.lang ?? 'zh-CN')}">`,
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    `<title>${esc(document.title)}</title>`,
    sheets,
    '</head>',
    '<body>',
    `<div id="app">${document.markup ?? ''}</div>`,
    ...(payload === '' ? [] : [payload]),
    client,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
