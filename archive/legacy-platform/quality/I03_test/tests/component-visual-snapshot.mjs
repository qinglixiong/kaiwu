// I03 标准组件视觉回归快照（通用）：结构与样式源（look.css + 令牌）确定性摘要
// 离线可跑、零浏览器依赖；与生产同源：A01 组件 → A08 renderVNodeToString。
// 任何组件结构、清单预览或外观/令牌改动都会改变快照；确认有意改动后重跑 update-component-visual-baselines.mjs。
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const skeletonRoot = path.resolve(here, '../../..');

const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const read = (file) => fs.readFileSync(file, 'utf8');

export function baselineFileFor(component) {
  return path.join(skeletonRoot, 'quality/I03_test/tests', `${component}.visual.baseline.json`);
}

export async function buildComponentSnapshot(component, Component) {
  const skeleton = skeletonRoot;
  const a10 = path.join(skeleton, 'design-system/A10_design_system');
  const dir = path.join(a10, 'components', component, 'default');
  const manifest = JSON.parse(read(path.join(dir, 'manifest.json')));
  const lookCss = read(path.join(dir, 'look.css'));
  const tokensCss = read(path.join(a10, 'tokens/generated/tokens.css')) + '\n' + read(path.join(a10, 'tokens/generated/themes.css'));
  let Comp = Component;
  if (!Comp) {
    const a01 = await import(pathToFileURL(path.join(skeleton, 'app-shell/A01_view/src/index.mjs')).href);
    Comp = a01.STANDARD_COMPONENTS[component];
  }
  if (typeof Comp !== 'function') throw new Error(`未知标准组件：${component}`);
  const a08 = await import(pathToFileURL(path.join(skeleton, 'design-system/A08_rendering/src/string.mjs')).href);
  const previews = {};
  for (const p of manifest.previews || []) {
    const content = p.content === null ? undefined : p.content;
    previews[p.id] = {
      capability: p.capability,
      html: a08.renderVNodeToString(Comp(p.props || {}, content)),
    };
  }
  const snapshot = {
    schema: 'component-visual-baseline/1',
    component: manifest.component,
    recipe: manifest.recipe,
    version: manifest.version,
    lookCssSha256: sha256(lookCss),
    tokensCssSha256: sha256(tokensCss),
    previews,
  };
  return { snapshot, text: JSON.stringify(snapshot, null, 2) + '\n' };
}
