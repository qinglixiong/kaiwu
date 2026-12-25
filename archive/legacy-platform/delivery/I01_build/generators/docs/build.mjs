#!/usr/bin/env node
/** 由外观契约生成组件文档，避免文档与契约各说一套。用法：node build-docs.mjs [--check] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const A10 = path.join(root, 'design-system/A10_design_system');
const OUT = path.join(A10, 'docs/组件');
const checkOnly = process.argv.includes('--check');

const STATE_CN = {
  default: '默认', hover: '悬停', active: '按下', 'focus-visible': '键盘聚焦',
  disabled: '禁用', selected: '选中', invalid: '校验失败', loading: '加载中',
};
const SIZE_CN = { xs: '超小', sm: '小', md: '中', lg: '大', xl: '超大' };

const renderValue = (v) => (v === 'not-applicable' ? '不适用' :
  typeof v === 'string' ? `\`${v}\`` : Object.entries(v).map(([k, x]) => `${k} = \`${x}\``).join('<br>'));

const files = [];
const compRoot = path.join(A10, 'components');
for (const comp of fs.existsSync(compRoot) ? fs.readdirSync(compRoot) : []) {
  const dir = path.join(compRoot, comp);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const recipe of fs.readdirSync(dir)) {
    const base = path.join(dir, recipe);
    const ap = path.join(base, 'appearance.json');
    if (!fs.existsSync(ap)) continue;
    const a = JSON.parse(fs.readFileSync(ap, 'utf8'));
    const pp = fs.existsSync(path.join(base, 'passport.json'))
      ? JSON.parse(fs.readFileSync(path.join(base, 'passport.json'), 'utf8')) : {};
    const lines = [
      '<!-- 自动生成：node delivery/I01_build/generators/docs/build.mjs，请勿手改 -->',
      `# ${comp} · ${recipe}`,
      '',
      `版本 ${pp.version || '—'}｜更新 ${pp.updated || '—'}｜来源 ${pp.origin || '—'}`,
      '',
      '## 何时用',
      '',
      fs.existsSync(path.join(base, 'usage.md'))
        ? fs.readFileSync(path.join(base, 'usage.md'), 'utf8').trim()
        : '> 待补：在本目录新建 `usage.md` 写清「什么时候用、什么时候不用」，生成时自动带入，生成器不覆盖它。',
      '',
      '## 部件',
      '',
      `共 ${a.anatomy.length} 个可样式化部件：${a.anatomy.map((x) => `\`${x}\``).join('、')}`,
      '',
      '## 状态',
      '',
      '| 状态 | 中文 | 定义 |',
      '|---|---|---|',
      ...Object.entries(a.states).map(([k, v]) => `| \`${k}\` | ${STATE_CN[k] || k} | ${renderValue(v)} |`),
      '',
      '## 尺寸档',
      '',
      '| 档 | 中文 | 规格 |',
      '|---|---|---|',
      ...Object.entries(a.sizes).map(([k, v]) => `| ${k} | ${SIZE_CN[k] || k} | ${renderValue(v)} |`),
      '',
      '## 语义色',
      '',
      '| 语义 | 底色 | 文字 |',
      '|---|---|---|',
      ...Object.entries(a.tone).map(([k, v]) => `| ${k} | ${v === 'not-applicable' ? '不适用' : `\`${v.bg || '—'}\``} | ${v === 'not-applicable' ? '不适用' : `\`${v.fg || '—'}\``} |`),
      '',
      '## 组件令牌',
      '',
      `${a.tokens.length} 个，全部就地定义在 \`look.css\`：`,
      '',
      a.tokens.map((t) => `\`${t}\``).join('、') || '—',
      '',
      '## 布局',
      '',
      ...Object.entries(a.layout).map(([k, v]) => `- **${k}**：${String(v)}`),
      '',
      '## 约束',
      '',
      '- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。',
      '- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。',
      '',
    ];
    files.push([path.join(OUT, `${comp}.md`), lines.join('\n')]);
  }
}

fs.mkdirSync(OUT, { recursive: true });
let drift = 0;
for (const [file, content] of files) {
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (checkOnly) {
    if (before !== content) { console.error(`✗ ${path.relative(root, file)} 与契约不一致`); drift++; }
  } else fs.writeFileSync(file, content);
}
if (checkOnly) {
  if (drift) process.exit(1);
  console.log(`✓ 组件文档与契约一致：${files.length} 篇`);
} else {
  console.log(`✓ 已生成组件文档 ${files.length} 篇 → docs/组件/`);
}
