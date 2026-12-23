/**
 * C05 应用宿主 · 多壳项目切换器（宿主注入，任何外壳都留切换入口）。
 * 用于 runtime=standalone 的自有界面：宿主不套五区壳，但在 HTML 响应里注入一个轻量浮层切换器，
 * 保证 CoolAdmin / 管理演示 / Scaffold / 验收台等任意外壳都能切回其它项目。
 * 约束：纯字符串生成、无项目名硬编码、不依赖任何第三方库；样式用高优先级 scoped 选择器，避免污染原界面。
 */

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function projectHref(p) {
  if (p.runtime === 'standalone' && p.entry) return p.entry;
  return p.defaultPage?.route || p.defaultRoute || `/${p.id}`;
}

export function renderSwitcherHtml({ mounted = [], currentId = '' } = {}) {
  if (!Array.isArray(mounted) || mounted.length <= 1) return '';
  const items = mounted.map((p) => {
    const active = p.id === currentId;
    const href = projectHref(p);
    return `<a href="${esc(href)}" data-project="${esc(p.id)}" data-shell="${esc(p.shell ?? 'console')}"${active ? ' aria-current="page"' : ''} style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:7px 10px;border-radius:8px;text-decoration:none;color:${active ? 'var(--color-text-link)' : 'var(--color-text-secondary)'};background:${active ? 'var(--color-bg-selected)' : 'transparent'};font-weight:${active ? '600' : '400'};">${esc(p.title || p.id)}<span style="opacity:.55;font-size:11px;">${p.runtime === 'standalone' ? '独立壳' : '五区壳'}</span></a>`;
  }).join('');

  return `<div id="kaiwu-project-switcher" data-kaiwu-switcher="1">
<style>
#kaiwu-project-switcher{position:fixed;right:14px;bottom:14px;z-index:2147483000;font:13px/1.4 -apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#1f2328;}
#kaiwu-project-switcher details{position:relative;}
#kaiwu-project-switcher summary{list-style:none;cursor:pointer;user-select:none;padding:7px 12px;border-radius:999px;background:#fff;border:1px solid #d9dde3;box-shadow:0 2px 10px rgba(0,0,0,.12);font-size:12px;font-weight:600;white-space:nowrap;}
#kaiwu-project-switcher summary::-webkit-details-marker{display:none;}
#kaiwu-project-switcher summary:hover{background:#f6f8fa;}
#kaiwu-project-switcher nav{position:absolute;right:0;bottom:calc(100% + 8px);min-width:220px;max-height:70vh;overflow:auto;padding:6px;border-radius:12px;background:#fff;border:1px solid #d9dde3;box-shadow:0 10px 30px rgba(0,0,0,.16);}
#kaiwu-project-switcher nav a:hover{background:#f3f5f8 !important;}
#kaiwu-project-switcher .kw-switch-cap{padding:4px 10px 6px;font-size:11px;color:#6b7280;}
</style>
<details>
<summary>项目切换</summary>
<nav aria-label="项目切换">
<div class="kw-switch-cap">${mounted.length} 个项目 · 当前壳：${esc(mounted.find((p) => p.id === currentId)?.shell ?? 'console')}</div>
${items}
</nav>
</details>
</div>`;
}

/** 把切换器注入 HTML（只在 </body> 前；已有则不重复注入）。 */
export function injectSwitcher(html, opts) {
  const src = String(html ?? '');
  if (!src || src.includes('id="kaiwu-project-switcher"')) return src;
  const snippet = renderSwitcherHtml(opts);
  if (!snippet) return src;
  const idx = src.toLowerCase().lastIndexOf('</body>');
  if (idx === -1) return src + snippet;
  return src.slice(0, idx) + snippet + src.slice(idx);
}

/** 给 standalone handler 的 res 套一层 HTML 响应注入（非 HTML/流式直接透传）。 */
export function wrapStandaloneResponse(req, res, handler, handlerCtx, switchOpts = {}) {
  if (req.method !== 'GET') return handler(req, res, handlerCtx);
  const original = {
    writeHead: res.writeHead.bind(res),
    write: res.write.bind(res),
    end: res.end.bind(res),
  };
  let mode = null; // null | 'html' | 'raw'
  let status = res.statusCode;
  let reason = '';
  let headers = null;
  const chunks = [];

  res.writeHead = function (code, reasonOrHeaders, maybeHeaders) {
    let hdrs = {};
    if (typeof reasonOrHeaders === 'string') { reason = reasonOrHeaders; hdrs = maybeHeaders || {}; }
    else if (reasonOrHeaders) hdrs = reasonOrHeaders;
    const merged = { ...res.getHeaders(), ...hdrs };
    const ct = String(merged['content-type'] ?? merged['Content-Type'] ?? '');
    status = code;
    if (/text\/html/i.test(ct)) {
      mode = 'html';
      headers = merged;
      return res;
    }
    mode = 'raw';
    return reason ? original.writeHead(code, reason, hdrs) : original.writeHead(code, hdrs);
  };

  res.write = function (chunk, encoding, cb) {
    if (mode === 'html') {
      if (chunk !== undefined && chunk !== null) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? encoding : 'utf8'));
      if (typeof encoding === 'function') encoding();
      return true;
    }
    return original.write(chunk, encoding, cb);
  };

  res.end = function (chunk, encoding, cb) {
    if (mode === null) {
      const merged = res.getHeaders();
      const ct = String(merged['content-type'] ?? merged['Content-Type'] ?? '');
      if (/text\/html/i.test(ct) && req.method === 'GET') { mode = 'html'; status = res.statusCode; headers = merged; }
    }
    if (mode === 'html') {
      if (typeof chunk === 'function') { cb = chunk; chunk = undefined; }
      if (chunk !== undefined && chunk !== null) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? encoding : 'utf8'));
      const html = Buffer.concat(chunks).toString('utf8');
      const out = Buffer.from(injectSwitcher(html, switchOpts), 'utf8');
      const outHeaders = { ...(headers || {}) };
      delete outHeaders['content-length'];
      delete outHeaders['Content-Length'];
      outHeaders['content-length'] = String(out.length);
      original.writeHead(status, outHeaders);
      original.end(out, typeof encoding === 'function' ? encoding : cb);
      return res;
    }
    return original.end(chunk, encoding, cb);
  };
  return handler(req, res, handlerCtx);
}
