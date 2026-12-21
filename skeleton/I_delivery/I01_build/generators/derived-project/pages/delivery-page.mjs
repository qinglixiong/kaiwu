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

const listOf = (v) => (v || '').replace(/^\[|\]$/g, '').split(',').map((s) => s.trim()).filter(Boolean);

function readDeploy(skeleton) {
  const dir = path.join(skeleton, 'I_delivery/I05_deploy');
  const base = kvOf(fs.readFileSync(path.join(dir, '部署清单.yaml'), 'utf8'));
  const kinds = listOf(base.kinds).map((name) => {
    const kf = path.join(dir, 'kinds', name + '.yaml');
    const spec = fs.existsSync(kf) ? kvOf(fs.readFileSync(kf, 'utf8')) : {};
    const kd = path.join(dir, 'targets', name);
    const instances = fs.existsSync(kd)
      ? fs.readdirSync(kd).filter((n) => fs.statSync(path.join(kd, n)).isDirectory()).sort().map((inst) => {
          const f = path.join(kd, inst, '清单.yaml');
          return { name: inst, overlay: fs.existsSync(f) ? kvOf(fs.readFileSync(f, 'utf8')) : null };
        })
      : [];
    return { name, label: spec.label || name, verify: spec.verify || '', hint: spec.hint || '', instances };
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
  return { base, kinds, secrets };
}

export function deliveryPage({ skeleton }) {
  const { base, kinds, secrets } = readDeploy(skeleton);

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

  const kindBlocks = kinds
    .map(({ name, label, verify, hint, instances }) => {
      const on = instances.filter((i) => i.overlay && i.overlay.enabled === 'true');
      const head = `<div class="dep-kind__head"><span class="dep-form__name">${esc(name)}</span><span class="dep-kind__label">${esc(label)}</span>
  <span class="${on.length ? 'dep-on' : 'dep-off'}">${on.length ? `启用 ${on.length}` : instances.length ? '全部停用' : '未接'}</span>
  <span class="dep-note">验收：<code>${esc(verify || '未定义')}</code></span></div>`;
      if (!instances.length) {
        return `<div class="dep-kind dep-kind--off" data-kind="${esc(name)}">${head}
  <p class="dep-note">这一形态还没有实例；要接就在 <code>targets/${esc(name)}/&lt;实例名&gt;/清单.yaml</code> 写差异${hint ? `。${esc(hint)}` : ''}</p></div>`;
      }
      const blocks = instances
        .map(({ name: inst, overlay }) => {
          if (!overlay) return `<div class="dep-form dep-form--off" data-inst="${esc(name)}/${esc(inst)}"><span class="dep-form__name">${esc(inst)}</span><span class="dep-off">清单缺失</span></div>`;
          const enabled = overlay.enabled === 'true';
          const rows = [
            ['托管方式', overlay.hosting],
            ['项目/主机/镜像', overlay.project || overlay.host || overlay.image],
            ['地址', overlay.url],
            ['访问控制', overlay.access],
            ['策略', overlay.strategy],
            ['回滚', overlay.rollback],
            ['运行时', overlay.runtime],
            ['备注', overlay.notes],
          ]
            .filter(([, v]) => v)
            .map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${/^https?:/.test(v) ? `<code>${esc(v)}</code>` : esc(v)}</td></tr>`)
            .join('\n');
          return `<details class="dep-form dep-form--on" data-inst="${esc(name)}/${esc(inst)}"${enabled ? ' open' : ''}>
  <summary><span class="dep-form__name">${esc(inst)}</span><span class="${enabled ? 'dep-on' : 'dep-off'}">${enabled ? '已启用' : '已停用'}</span></summary>
  <p class="dep-pub dep-note" data-pub="${esc(name)}/${esc(inst)}">发布记录读取中…</p>
  <table class="dep-table"><tbody>
${rows}
  </tbody></table>
</details>`;
        })
        .join('\n');
      return `<div class="dep-kind" data-kind="${esc(name)}">${head}
  <div class="dep-forms">${blocks}</div></div>`;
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
    <h1>交付与密钥 <small>base ↔ 形态 ↔ 实例 ↔ 密钥位 · 由部署清单生成</small></h1>
    <p>公有参数只有一份（base）；形态定义“怎么发、怎么退、怎么算成功”，实例只写差异。密钥位只显示名字、去向与是否已配，<b>值永不显示</b>；已配状态打开页面时向 <code>status.json</code> 取，取不到就显示"未知"，不猜。</p>
  </header>

  <details class="dep" open>
    <summary><b>公有参数</b><span class="dim">base · 所有形态共用</span></summary>
    <table class="dep-table"><tbody>
${baseRows}
    </tbody></table>
  </details>

  <details class="dep" open>
    <summary><b>部署形态与实例</b><span class="dim">${kinds.length} 种形态 · ${kinds.reduce((n, k) => n + k.instances.filter((i) => i.overlay && i.overlay.enabled === 'true').length, 0)} 个启用实例</span></summary>
    <div class="dep-kinds">
${kindBlocks}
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
