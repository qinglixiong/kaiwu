/* 项目特性全集画像只读投影：五形态 × PT-01…PT-14 口径，全部解析自治理 Markdown 参考，不新增事实来源。
   画像 Markdown 内 PT 行位于代码块中，格式 `PT-01 标签: 内容`；解析失败的条目留空，不在页面上猜值。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';

const PROFILE_REL = 'governance/J04_skills/技能/项目特性/references/平台特性全集画像.md';

function parseProfile(text) {
  const blocks = text.split(/^### /m).slice(1);
  return blocks.map((block) => {
    const lines = block.split('\n');
    const head = lines.shift().trim();
    const m = head.match(/^([A-E])\.\s*(.+?)（([^）]+)）$/);
    const title = m ? m[2] : head;
    const slug = m ? m[3] : '';
    const pts = [];
    for (const line of lines) {
      const pm = line.match(/^\s*(PT-\d{2})\s+([^:：]+)[:：]\s*(.+?)\s*$/);
      if (pm) pts.push({ id: pm[1], label: pm[2].trim(), value: pm[3].trim() });
    }
    return { letter: m ? m[1] : '?', title, slug, pts };
  }).filter((b) => b.pts.length > 0);
}

export function traitsProfilePage({ skeleton }) {
  const file = path.join(skeleton, PROFILE_REL);
  const profile = parseProfile(fs.readFileSync(file, 'utf8'));

  const cards = profile
    .map((card) => {
      const rows = card.pts
        .map((p) => `<tr>
  <th scope="row"><code>${esc(p.id)}</code> ${esc(p.label)}</th>
  <td class="mx-note">${esc(p.value)}</td>
</tr>`)
        .join('\n');
      return `<details class="mx-group"${card.letter === 'A' ? ' open' : ''}>
  <summary><b>${esc(card.letter)}. ${esc(card.title)}</b><span class="dim"><code>${esc(card.slug)}</code> · ${card.pts.length} 项口径</span></summary>
  <table class="mx-table"><tbody>
${rows}
</tbody></table></details>`;
    })
    .join('\n');

  return `<article class="page">
  <header class="page__head">
    <h1>项目特性画像 <small>五形态 × PT-01…PT-14 · 只读投影</small></h1>
    <p>口径唯一源：<code>governance/J04_skills/技能/项目特性/references/平台特性全集画像.md</code>。画像只描述项目要什么；平台能力是否在位由测试矩阵与软件目录投影，两者不在本页互相推断。</p>
  </header>
  ${cards}
</article>`;
}
