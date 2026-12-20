/* 交付与密钥：base（公有参数）+ targets（各部署形态）投影成一页。
   静态部分全部来自 I05_deploy 的清单，构建期确定、可复现；
   "是否已配密钥"是运行态，由 status.json 在浏览器里填，产物里不含任何密钥值。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';

const kvOf = (text) => {
  const kv = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^([a-z_]+):\s*(.+)$/);
    if (m) kv[m[1]] = m[2].trim();
  }
  return kv;
};

function readDeploy(skeleton) {
  const dir = path.join(skeleton, 'I_delivery/I05_deploy');
  const base = kvOf(fs.readFileSync(path.join(dir, '部署清单.yaml'), 'utf8'));
  const forms = (base.forms || '').replace(/^\[|\]$/g, '').split(',').map((s) => s.trim()).filter(Boolean);
  const targets = forms.map((name) => {
    const f = path.join(dir, 'targets', name, '清单.yaml');
    return { name, overlay: fs.existsSync(f) ? kvOf(fs.readFileSync(f, 'utf8')) : null };
  });
  const secBlock = fs.readFileSync(path.join(dir, '部署清单.yaml'), 'utf8').split(/^secrets:/m)[1] || '';
  const secrets = secBlock
    .split(/^ {2}- name:/m)
    .slice(1)
    .map((chunk) => ({
      name: (chunk.match(/^\s*(\S+)/) || [, ''])[1],
      where: (chunk.match(/where:\s*(.+)/) || [, ''])[1] || '',
      purpose: (chunk.match(/purpose:\s*(.+)/) || [, ''])[1] || '',
    }))
    .filter((s) => s.name);
  return { base, forms, targets, secrets };
}

export function deliveryPage({ skeleton }) {
  const { base, targets, secrets } = readDeploy(skeleton);

  const baseRows = [
    ['站点', base.site, '平台上的站点标识'],
    ['产物目录', base.outdir, '发布上传的就是这个目录'],
    ['构建', base.build, '先编排放产物，再构建验收台'],
    ['质量门', base.quality_gate, '不过门禁不发布'],
    ['通道', base.channel, '唯一发布通道，避免两边互相覆盖'],
    ['工作流', base.workflow, '与模板逐字节一致（门禁保证）'],
  ]
    .map(([k, v, note]) => `<tr><th scope="row">${esc(k)}</th><td>${v ? `<code>${esc(v)}</code>` : '<span class="dep-none">未登记</span>'}</td><td class="dep-note">${esc(note)}</td></tr>`)
    .join('\n');

  const formBlocks = targets
    .map(({ name, overlay }) => {
      if (!overlay) {
        return `<div class="dep-form dep-form--off" data-form="${esc(name)}">
  <span class="dep-form__name">${esc(name)}</span>
  <span class="dep-off">未接</span>
  <span class="dep-note">已规划、还没建 target；要接就照 <code>targets/static/清单.yaml</code> 复制改名</span>
</div>`;
      }
      const on = overlay.enabled === 'true';
      const rows = [
        ['托管方式', overlay.hosting],
        ['地址', overlay.url],
        ['访问控制', overlay.access],
        ['策略', overlay.strategy],
        ['回滚', overlay.rollback],
        ['运行时', overlay.runtime],
      ]
        .filter(([, v]) => v)
        .map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${/^https?:/.test(v) ? `<code>${esc(v)}</code>` : esc(v)}</td></tr>`)
        .join('\n');
      return `<details class="dep-form dep-form--on" data-form="${esc(name)}"${on ? ' open' : ''}>
  <summary><span class="dep-form__name">${esc(name)}</span><span class="${on ? 'dep-on' : 'dep-off'}">${on ? '已启用' : '已停用'}</span></summary>
  <table class="dep-table"><tbody>
${rows}
  </tbody></table>
</details>`;
    })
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
    <h1>交付与密钥 <small>base ↔ 部署形态 ↔ 密钥位 · 由部署清单生成</small></h1>
    <p>公有参数只有一份（base），每个部署形态只写差异。密钥位只显示名字、去向与是否已配，<b>值永不显示</b>；已配状态打开页面时向 <code>status.json</code> 取，取不到就显示"未知"，不猜。</p>
  </header>

  <details class="dep" open>
    <summary><b>公有参数</b><span class="dim">base · 所有形态共用</span></summary>
    <table class="dep-table"><tbody>
${baseRows}
    </tbody></table>
  </details>

  <details class="dep" open>
    <summary><b>部署形态</b><span class="dim">${targets.filter((t) => t.overlay && t.overlay.enabled === 'true').length} 套启用 / ${targets.filter((t) => t.overlay).length} 套已接 / ${targets.length} 套已规划</span></summary>
    <div class="dep-forms">
${formBlocks}
    </div>
  </details>

  <details class="dep" open>
    <summary><b>密钥位</b><span class="dim">只登记去向，不登记值 · 口径见 J02_docs/密钥与运行态.md</span></summary>
    <table class="dep-table dep-table--sec">
      <thead><tr><th scope="col">名字</th><th scope="col">去向</th><th scope="col">用途</th><th scope="col">CI</th><th scope="col">本机</th><th scope="col">本机更新时间</th></tr></thead>
      <tbody>
${secRows}
      </tbody>
    </table>
    <p class="dep-foot">密钥值只存三处：GitHub Secrets、本机 <code>.local/env.local</code>（600）、平台后台。仓库里只有这份清单，门禁 <code>检查密钥</code> 会拦任何疑似明文。"未配"意味着下次发布一定失败，是红不是灰；"未知"是这一侧本来就看不到，不是异常。</p>
  </details>
</article>`;
}
