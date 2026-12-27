// Node 侧辅助：按名字读 appearance/svg/*.svg 并生成 sprite 片段。
// 只在构建期 / 服务端使用；浏览器端请用纯函数 sprite.ts + 预生成的片段。
import fs from 'node:fs';
import path from 'node:path';
import { spriteMarkup, svgToSymbol } from './sprite.ts';

/** 读取指定图标并生成 sprite；缺文件的图标抛错（不静默产出空图标）。 */
export function loadSprite(svgDir: string, names: readonly string[]): string {
  const symbols = names.map((name) => {
    const file = path.join(svgDir, name + '.svg');
    if (!fs.existsSync(file)) throw new RangeError('图标文件缺失：' + name);
    return svgToSymbol(name, fs.readFileSync(file, 'utf8'));
  });
  return spriteMarkup(symbols);
}

/** 生成全量 sprite（2537 个）；体积大，仅用于离线校验或按需切片前的基线。 */
export function loadFullSprite(svgDir: string): string {
  const names = fs
    .readdirSync(svgDir)
    .filter((f) => f.endsWith('.svg'))
    .map((f) => f.slice(0, -4))
    .sort();
  return loadSprite(svgDir, names);
}
