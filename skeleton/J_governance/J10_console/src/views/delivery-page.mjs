/* 交付与密钥：把 I05 部署清单投影成"部署成什么样 + 密钥位在哪"。
   静态部分全部来自 I05_deploy/部署清单.yaml（构建期确定，可复现）；
   "是否已配"是运行态，由 status.json 在浏览器里填，产物里不含任何密钥值。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';

function readManifest(skeleton) {
  const file = path.join(skeleton, 'I_delivery/I05_deploy/部署清单.yaml');
  const body = fs.readFileSync(file, 'utf8');
  const kv = {};
  for (const line of body.split('\n')) {
    const m = line.match(/^([a-z_]+):\s*(.+)$/);
    if (m) kv[m[1]] = m[2].trim();
  }
  const block = body.split(/^secrets:/m)[1] || '';
  const secrets = block
    .split(/^ {2}- name:/m)
    .slice(1)
    .map((chunk) => ({
      name: (chunk.match(/^\s*(\S+)/) || [, ''])[1],
      where: (chunk.match(/where:\s*(.+)/) || [, ''])[1] || '',
      purpose: (chunk.match(/purpose:\s*(.+)/) || [, ''])[1] || '',
    }))
    .filter((s) => s.name);
  return { kv, secrets };
}

export function deliveryPage({ skeleton }) {
  const { kv, secrets } = readManifest(skeleton);

  const rows = [
    ['站点', kv.site, '平台上的站点标识'],
    ['地址', kv.url, '固定地址；换站点等于换地址'],
    ['产物目录', kv.outdir, '发布上传的就是这个目录'],
    ['构建', kv.build, '产物由构建生成，不手改'],
    ['质量门', kv.quality_gate, '不过门禁不发布'],
    ['通道', kv.channel, '唯一发布通道，避免两边互相覆盖'],
    ['工作流', kv.workflow, '与模板逐字节一致（门禁保证）'],
    ['策略', kv.strategy, '当前不做灰度/蓝绿'],
    ['回滚', kv.rollback, '没有一键回滚，按步骤重建'],
    ['访问控制', kv.access, '站点密码在平台后台，不入库'],
    ['运行时', kv.runtime, '静态托管，单文件产物'],
  ]
    .map(
      ([k, v, note]) => `<tr><th scope="row">${esc(k)}</th><td>${v ? `<code>${esc(v)}</code>` : '<span class="dep-none">未登记</span>'}</td><td class="dep-note">${esc(note)}</td></tr>`,
    )
    .join('\n');

  const secRows = secrets
    .map(
      (s) => `<tr data-sec="${esc(s.name)}">
  <th scope="row"><code>${esc(s.name)}</code></th>
  <td>${esc(s.where)}</td>
  <td class="dep-note">${esc(s.purpose)}</td>
  <td data-k="ci"><span class="dep-unknown">读取中…</span></td>
  <td data-k="local"><span class="dep-unknown">读取中…</span></td>
  <td data-k="at" class="dep-note"><span class="dep-unknown">—</span></td>
</tr>`,
    )
    .join('\n');

  return `<article class="page">
  <header class="page__head">
    <h1>交付与密钥 <small>部署形态 ↔ 密钥位 · 由部署清单生成</small></h1>
    <p>上半是"部署成什么样"，来自 <code>I_delivery/I05_deploy/部署清单.yaml</code>；下半是"密钥在哪"，只显示名字、去向、是否已配，<b>值永不显示</b>。已配状态是运行态，打开页面时向 <code>status.json</code> 取；取不到就显示"未知"，不猜。</p>
  </header>

  <details class="dep" open>
    <summary><b>部署形态</b><span class="dim">I05 部署编排层 · 唯一事实源</span></summary>
    <table class="dep-table">
      <tbody>
${rows}
      </tbody>
    </table>
  </details>

  <details class="dep" open>
    <summary><b>密钥位</b><span class="dim">只登记去向，不登记值 · 口径见 J02_docs/密钥与运行态.md</span></summary>
    <table class="dep-table dep-table--sec">
      <thead><tr><th scope="col">名字</th><th scope="col">去向</th><th scope="col">用途</th><th scope="col">CI</th><th scope="col">本机</th><th scope="col">本机更新时间</th></tr></thead>
      <tbody>
${secRows}
      </tbody>
    </table>
    <p class="dep-foot">密钥值只存三处：GitHub Secrets、本机 <code>.local/env.local</code>（600）、平台后台。仓库里只有这份清单，门禁 <code>检查密钥</code> 会拦任何疑似明文。"未配"意味着下次发布一定失败，是红不是灰。</p>
  </details>
</article>`;
}
