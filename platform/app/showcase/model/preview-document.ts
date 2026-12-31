/**
 * 资产预览文档信封：外壳标记 + 可序列化载荷 + 预览客户端入口。
 *
 * 首屏标记由服务端用同一份布局绑定产出（结构断言与截图不依赖客户端），
 * 交互由 `/preview-client.js` 用同一份绑定接管，预览页不再注入任何字符串运行时。
 */
export interface PreviewDocumentInput {
  readonly title: string;
  /** data-theme 属性值，由主题族 + 明暗模式派生（如 cockpit / paper-dark / indigo）。 */
  readonly theme: string;
  readonly stylesheets: readonly string[];
  readonly css: string;
  readonly spriteHtml: string;
  readonly shellMarkup: string;
  readonly payload: unknown;
}

function serializePayload(payload: unknown): string {
  return JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function previewDocumentHtml(input: PreviewDocumentInput): string {
  const stylesheets = input.stylesheets.map((href) => `<link rel="stylesheet" href="${href}">`).join('\n');
  return `<!doctype html>
<html lang="zh-CN" data-theme="${input.theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="application-name" content="开物 Kaiwu">
<title>${input.title}</title>
${stylesheets}
<style>html, body, #preview-root { height: 100%; margin: 0; }
${input.css}</style>
</head>
<body>
${input.spriteHtml}
<div id="preview-root">${input.shellMarkup}</div>
<script>window.__KAIWU_PREVIEW__ = ${serializePayload(input.payload)};</script>
<script type="module" src="/preview-client.js"></script>
</body>
</html>`;
}
