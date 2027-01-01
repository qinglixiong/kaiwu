/**
 * 统一 Document Envelope：平台应用壳文档与产品模板文档共用同一份 HTML 文档信封、
 * 属性转义与内联 JSON 序列化。壳结构本身由布局绑定产出（节点），本模块只负责文档信封层。
 */
import { esc } from './html.ts';

export { esc } from './html.ts';

export interface EnvelopePayloadScript {
  /** 全局变量完整左值，如 `window.__KAIWU_BOOT__` 或 `window.__KAIWU_PRODUCT__`。 */
  readonly globalName: string;
  readonly value: unknown;
  /** true 输出 `name = json;`（平台壳），false 输出 `name=json;`（产品载荷）。 */
  readonly spaced?: boolean;
}

export interface EnvelopeScript {
  readonly src?: string;
  readonly inline?: string;
  readonly type?: string;
  readonly defer?: boolean;
}

export interface DocumentEnvelopeInput {
  readonly lang?: string;
  readonly theme?: string;
  readonly appName?: string;
  /** `<title>` 完整文本（调用方决定是否带品牌前缀）。 */
  readonly documentTitle: string;
  readonly stylesheets?: readonly string[];
  readonly inlineCss?: string;
  /** `<body>` 下根容器之前的内容（如图标雪碧 spriteHtml）。 */
  readonly bodyPrefix?: string;
  /** 根容器标记，例如 `<div id="kaiwu-root">…</div>` 或 `<div id="app">…</div>`。 */
  readonly rootHtml: string;
  readonly payloads?: readonly EnvelopePayloadScript[];
  readonly scripts?: readonly EnvelopeScript[];
  readonly trailingNewline?: boolean;
}

/** 内联 JSON：转义 `<` 与 U+2028/U+2029，避免 `</script>` 提前闭合脚本块或 JS 语法错误。 */
export function inlineJson(value: unknown): string {
  return JSON.stringify(value ?? null)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function inlineModuleScript(code: string): string {
  return code.replace(/<\/script/gi, '<\\/script');
}

/**
 * 首屏防闪：服务端渲染出来的外壳只是骨架，手里没有实测宽，所以它不宣称自己处在哪个档位。
 * 这里在首帧之前量一次宿主宽：窄到装不下外壳的最小可用宽，就先把它藏起来（占位仍在，不塌高度），
 * 由客户端按实测宽接管；宽够就保留——那种情况下服务端与客户端结果一致，不需要藏。
 * 页面上没有这个标记时什么也不做。
 */
const BOOT_GUARD = '(()=>{var r=document.getElementById("kaiwu-root");if(!r)return;var b=r.querySelector("[data-kw-boot=\\"pending\\"]");if(!b)return;var m=Number(b.getAttribute("data-kw-min-width")||0);var w=r.getBoundingClientRect().width;if(m>0&&w>0&&w<m)b.style.visibility="hidden";})();';

export function renderDocumentEnvelope(input: DocumentEnvelopeInput): string {
  const themeAttr = input.theme === undefined ? '' : ` data-theme="${esc(input.theme)}"`;
  const head: string[] = [
    '<!doctype html>',
    `<html lang="${esc(input.lang ?? 'zh-CN')}"${themeAttr}>`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
  ];
  if (input.appName !== undefined) head.push(`<meta name="application-name" content="${esc(input.appName)}">`);
  head.push(`<title>${esc(input.documentTitle)}</title>`);
  for (const href of input.stylesheets ?? []) head.push(`<link rel="stylesheet" href="${esc(href)}">`);
  head.push(input.inlineCss === undefined || input.inlineCss === '' ? '' : `<style>${input.inlineCss}</style>`);
  head.push('</head>', '<body>');
  if (input.bodyPrefix !== undefined) head.push(input.bodyPrefix);
  head.push(input.rootHtml);
  head.push(`<script>${BOOT_GUARD}</script>`);
  for (const payload of input.payloads ?? []) {
    head.push(payload.spaced === false
      ? `<script>${payload.globalName}=${inlineJson(payload.value)};</script>`
      : `<script>${payload.globalName} = ${inlineJson(payload.value)};</script>`);
  }
  for (const script of input.scripts ?? []) {
    if (script.src !== undefined) {
      const typeAttr = script.type === undefined ? '' : ` type="${esc(script.type)}"`;
      const deferAttr = script.defer === true ? ' defer' : '';
      head.push(`<script${typeAttr}${deferAttr} src="${esc(script.src)}"></script>`);
    } else {
      const typeAttr = script.type === undefined ? '' : ` type="${esc(script.type)}"`;
      head.push(`<script${typeAttr}>${inlineModuleScript(script.inline ?? '')}</script>`);
    }
  }
  head.push('</body>', '</html>');
  return head.join('\n') + (input.trailingNewline === true ? '\n' : '');
}
