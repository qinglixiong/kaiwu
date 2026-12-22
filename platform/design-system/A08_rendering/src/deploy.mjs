// A08 渲染与平台绑定层 · 部署形态适配（纯静态 / SSR / Serverless 云函数 / Edge）
// 只做请求/响应适配，不引入任何 Node 内建模块，可在浏览器、Edge、云函数与 Node 复用。
import { renderStandardToString } from './standard.mjs';

export function renderStaticDocument({ title = '标准组件页', body = '', css = '', clientScript = '', lang = 'zh-CN' } = {}) {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${String(title).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]))}</title>
${css ? `<style>${css}</style>` : ''}
</head>
<body>${body}${clientScript ? `\n<script type="module">${clientScript}</script>` : ''}</body>
</html>`;
}

export function renderStaticPage({ component, props = {}, content, title, css = '', clientScript = '' } = {}) {
  const body = component ? renderStandardToString(component, { props, content }) : '';
  return renderStaticDocument({ title: title || component || '标准组件页', body, css, clientScript });
}

export function createFetchHandler({ renderHtml, status = 200, headers = {} } = {}) {
  if (typeof renderHtml !== 'function') throw new TypeError('createFetchHandler 需要 renderHtml(request)');
  return async function handleFetchRequest(request) {
    const html = await renderHtml(request);
    return new Response(html, {
      status,
      headers: { 'content-type': 'text/html; charset=utf-8', ...headers },
    });
  };
}

export function createCloudFunctionHandler({ renderHtml, headers = {} } = {}) {
  if (typeof renderHtml !== 'function') throw new TypeError('createCloudFunctionHandler 需要 renderHtml(event, context)');
  return async function handleCloudFunction(event = {}, context = {}) {
    const html = await renderHtml(event, context);
    return {
      statusCode: 200,
      headers: { 'content-type': 'text/html; charset=utf-8', ...headers },
      body: html,
    };
  };
}

export function createEdgeHandler(options = {}) {
  return createFetchHandler(options);
}
