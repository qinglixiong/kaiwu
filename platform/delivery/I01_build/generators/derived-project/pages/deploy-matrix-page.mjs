/* 部署特性矩阵 v2 只读投影：载体形态 / 拓扑 / 适配器 / 兼容性判定，全部来自治理 JSON，不新增事实来源。
   只读口径：本页只投影矩阵登记值；兼容性由门禁规则计算（provides ⊇ requires），页面不手写形态→适配器绑定。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';

const MATRIX_REL = 'governance/J02_docs/部署特性矩阵.json';

function readMatrix(skeleton) {
  const file = path.join(skeleton, MATRIX_REL);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const VERDICT_CLASS = { compatible: 'mx-ok', incompatible: 'mx-no', unknown: 'mx-unknown' };

function capabilityCell(value) {
  if (value === true) return '<span class="mx-ok">是</span>';
  if (value === false) return '<span class="mx-no">否</span>';
  return `<span class="mx-unknown">${esc(String(value ?? '—'))}</span>`;
}

export function deployMatrixPage({ skeleton }) {
  const matrix = readMatrix(skeleton);

  const forms = [...matrix.hostingForms].sort((a, b) => a.id.localeCompare(b.id));
  const formRows = forms
    .map((f) => {
      const p = f.provides || {};
      return `<tr>
  <th scope="row"><code>${esc(f.id)}</code></th>
  <td>${esc(f.label)}</td>
  <td>${esc(p.processModel || '—')}</td>
  <td>${capabilityCell(p.persistentFs)}</td>
  <td>${capabilityCell(p.outboundHttp)}</td>
  <td>${capabilityCell(p.cronTrigger)}</td>
  <td>${capabilityCell(p.npmDeps)}</td>
  <td>${capabilityCell(p.browser)}</td>
  <td>${capabilityCell(p.nodeSqlite)}</td>
</tr>`;
    })
    .join('\n');

  const topologyRows = [...matrix.topologies]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((t) => `<tr>
  <th scope="row"><code>${esc(t.id)}</code></th>
  <td>${t.hasServer ? '<span class="mx-ok">有服务端</span>' : '<span class="mx-no">无服务端</span>'}</td>
  <td>${esc(t.serverKind || '—')}</td>
  <td>${esc(t.frontendPairing)}</td>
  <td class="mx-note">${esc(t.note || '')}</td>
</tr>`)
    .join('\n');

  const adaptersByPort = new Map();
  for (const a of [...matrix.adapters].sort((x, y) => x.id.localeCompare(y.id))) {
    if (!adaptersByPort.has(a.port)) adaptersByPort.set(a.port, []);
    adaptersByPort.get(a.port).push(a);
  }
  const adapterBlocks = [...adaptersByPort.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([port, list]) => {
      const rows = list
        .map((a) => `<tr>
  <th scope="row"><code>${esc(a.id)}</code></th>
  <td><span class="mx-status mx-status--${esc(a.status)}">${esc(a.status)}</span></td>
  <td>${esc(a.engine || '—')}</td>
  <td class="mx-note">${esc(a.notes || '')}</td>
  <td>${a.contractTest ? `<code>${esc(a.contractTest)}</code>` : '—'}</td>
</tr>`)
        .join('\n');
      return `<details class="mx-group" open><summary><b>${esc(port)}</b><span class="dim">${list.length} 个适配器</span></summary>
<table class="mx-table"><thead><tr><th scope="col">适配器</th><th scope="col">状态</th><th scope="col">引擎</th><th scope="col">说明</th><th scope="col">契约测试</th></tr></thead><tbody>
${rows}
</tbody></table></details>`;
    })
    .join('\n');

  const compatibility = matrix.compatibility || {};
  const verdictRows = [...(compatibility.instanceCompatibility || [])]
    .sort((a, b) => a.form.localeCompare(b.form) || a.adapter.localeCompare(b.adapter))
    .map((r) => `<tr>
  <td><code>${esc(r.form)}</code></td>
  <td><code>${esc(r.adapter)}</code></td>
  <td><span class="${VERDICT_CLASS[r.verdict] || 'mx-unknown'}">${esc(r.verdict)}</span></td>
</tr>`)
    .join('\n');

  return `<article class="page">
  <header class="page__head">
    <h1>部署特性矩阵 <small>v2 · 载体形态 × 拓扑 × 适配器 · 只读投影</small></h1>
    <p>口径唯一源：<code>governance/J02_docs/部署特性矩阵.json</code>。载体只登记运行时给了什么能力，不绑定具体数据/认证/邮件适配器；兼容性按「载体 provides ⊇ 适配器 requires」由门禁计算，未核实项保持 unknown，不猜。</p>
  </header>

  <details class="mx-group" open>
    <summary><b>载体形态</b><span class="dim">${forms.length} 种运行时形态</span></summary>
    <table class="mx-table"><thead><tr><th scope="col">形态</th><th scope="col">名称</th><th scope="col">进程模型</th><th scope="col">持久文件系统</th><th scope="col">出站 HTTP</th><th scope="col">定时触发</th><th scope="col">npm 依赖</th><th scope="col">浏览器</th><th scope="col">本地 SQLite</th></tr></thead><tbody>
${formRows}
</tbody></table>
  </details>

  <details class="mx-group" open>
    <summary><b>装配拓扑</b><span class="dim">${matrix.topologies.length} 种前后端组装关系</span></summary>
    <table class="mx-table"><thead><tr><th scope="col">拓扑</th><th scope="col">服务端</th><th scope="col">服务端类型</th><th scope="col">前端配对</th><th scope="col">说明</th></tr></thead><tbody>
${topologyRows}
</tbody></table>
  </details>

  <details class="mx-group" open>
    <summary><b>适配器（按端口）</b><span class="dim">${matrix.adapters.length} 个登记适配器</span></summary>
    ${adapterBlocks}
  </details>

  <details class="mx-group">
    <summary><b>实例兼容性判定</b><span class="dim">门禁计算结果投影，不手写绑定</span></summary>
    <table class="mx-table"><thead><tr><th scope="col">载体</th><th scope="col">适配器</th><th scope="col">判定</th></tr></thead><tbody>
${verdictRows}
</tbody></table>
  </details>
</article>`;
}
