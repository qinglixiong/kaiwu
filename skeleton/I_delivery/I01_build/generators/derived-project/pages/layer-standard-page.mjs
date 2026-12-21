/* 层内标准总览：从 J02_docs/层内结构/data/*.json 投影（数据源唯一，视图不改写内容）。
   通用口径（14 维清单/三条线/AI 接入开发期十条）唯一住 J02_docs/层内结构通用范式.md。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';

const VARIANT_CN = { matrix: '对标矩阵', brief: '速览', spec: '专述' };

export function layerStandardPage({ skeleton }) {
  const docsDir = path.join(skeleton, 'J_governance/J02_docs/层内结构');
  const dataDir = path.join(docsDir, 'data');
  const std = fs.readFileSync(path.join(skeleton, 'J_governance/J02_docs/分层标准.md'), 'utf8');
  const nameByCode = new Map(
    [...std.matchAll(/^\| ([A-J]\d{2}) \| ([^|]+?) \|\s*([^|]+?) \|/gm)].map((m) => [m[1].trim(), m[2].trim()])
  );
  const rows = fs.readdirSync(dataDir).filter((f) => /^[A-J]\d{2}\.json$/.test(f)).sort().map((f) => {
    const d = JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
    const variant = VARIANT_CN[d.variant] || d.variant;
    let shape = '';
    if (d.variant === 'matrix') {
      shape = `14 维矩阵 · 三条线${d.development ? ` · 开发期要求 ${d.development.length} 条` : ''}`;
    } else if (d.variant === 'brief') {
      shape = `${d.dims.length} 项速览口径`;
    } else {
      shape = `${d.sections.length} 节专述`;
    }
    const firstTest = d.variant === 'matrix' && d.acceptance && d.acceptance[0]
      ? d.acceptance[0]
      : d.variant === 'brief' ? d.testMatrix : '见专述章节';
    return {
      code: d.code,
      name: nameByCode.get(d.code) || '',
      variant,
      sources: Array.isArray(d.sources) ? d.sources.length : 0,
      shape,
      test: firstTest.length > 72 ? firstTest.slice(0, 72) + '…' : firstTest,
      file: `${d.code}_${nameByCode.get(d.code) || ''}层内结构标准.md`,
    };
  });

  const count = (v) => rows.filter((r) => r.variant === v).length;
  const table = rows.map((r) => `<tr>
    <th scope="row"><code>${esc(r.code)}</code></th>
    <td>${esc(r.name)}</td>
    <td>${esc(r.variant)}</td>
    <td class="dim">${r.sources}</td>
    <td>${esc(r.shape)}</td>
    <td><code>${esc(r.test)}</code></td>
  </tr>`).join('');

  return `<article class="page">
  <header class="page__head">
    <h1>层内标准总览</h1>
    <p>数据源：<code>J_governance/J02_docs/层内结构/data/*.json</code>（每层一份，唯一事实源）；本页由验收台生成器投影，规则口径见 <code>J02_docs/层内结构通用范式.md</code>。</p>
  </header>
  <section>
    <h2>口径</h2>
    <p>共 <b>${rows.length}</b> 份层内标准：对标矩阵 <b>${count('对标矩阵')}</b> · 速览 <b>${count('速览')}</b> · 专述 <b>${count('专述')}</b>。生成物住 <code>J02_docs/层内结构/</code>（禁止手改），由 <code>I01_build/generators/layer-standard</code> 重建；通用 14 维清单、三条线定义、AI 接入开发期十条只住通用范式一份，各层不复制。</p>
  </section>
  <section>
    <h2>逐层一览</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>层码</th><th>层名</th><th>形态</th><th>一手来源</th><th>内容口径</th><th>验收入口</th></tr></thead>
      <tbody>${table}</tbody>
    </table></div>
  </section>
</article>`;
}