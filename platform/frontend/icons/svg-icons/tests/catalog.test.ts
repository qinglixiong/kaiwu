import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const SVG_DIR = path.resolve(PKG, 'appearance/svg');
type Entry = { name: string; file: string; category: string };
type Catalog = {
  stroke: number;
  grid: number;
  color: string;
  categories: string[];
  aliases?: Record<string, string>;
  icons: Entry[];
};
const catalog = JSON.parse(readFileSync(path.resolve(PKG, 'data/index.json'), 'utf8')) as Catalog;

const svgFiles = fs.readdirSync(SVG_DIR).filter((f) => f.endsWith('.svg'));

describe('svg-icons 索引与文件一致性（防幽灵图标）', () => {
  it('索引登记的每个文件都真实存在', () => {
    const missing = catalog.icons.filter((i) => !fs.existsSync(path.resolve(SVG_DIR, i.file)));
    assert.deepEqual(missing.map((i) => i.file), [], '索引登记但文件缺失');
  });

  it('目录里的每个 svg 都在索引里登记（无未登记孤儿）', () => {
    const indexed = new Set(catalog.icons.map((i) => i.file));
    const orphans = svgFiles.filter((f) => !indexed.has(f));
    assert.deepEqual(orphans, [], '目录存在但索引未登记');
  });

  it('索引条数等于落盘 svg 数（一一对应）', () => {
    assert.equal(catalog.icons.length, svgFiles.length);
    assert.ok(svgFiles.length > 2000, '全量图标集应超过 2000 个');
  });

  it('图标名唯一', () => {
    const names = catalog.icons.map((i) => i.name);
    assert.equal(new Set(names).size, names.length);
  });

  it('分类值都在声明的分类集合内', () => {
    const allowed = new Set(catalog.categories);
    const bad = catalog.icons.filter((i) => !allowed.has(i.category));
    assert.deepEqual(bad.map((i) => i.name), []);
  });
});

describe('svg 规格统一（驾驶舱口径）', () => {
  it('线宽统一 1.75、24 网格、currentColor', () => {
    assert.equal(catalog.stroke, 1.75);
    assert.equal(catalog.grid, 24);
    assert.equal(catalog.color, 'currentColor');
    const offenders: string[] = [];
    for (const f of svgFiles) {
      const svg = readFileSync(path.resolve(SVG_DIR, f), 'utf8');
      if (!svg.includes('stroke-width="1.75"') || !svg.includes('viewBox="0 0 24 24"') || !svg.includes('stroke="currentColor"')) {
        offenders.push(f);
      }
    }
    assert.deepEqual(offenders.slice(0, 10), [], '规格不一致的 svg');
  });

  it('文件保留 ISC 许可声明，目录随包 LICENSE', () => {
    assert.ok(fs.existsSync(path.resolve(SVG_DIR, 'LICENSE')), 'LICENSE 必须随图标走');
    const sample = readFileSync(path.resolve(SVG_DIR, 'check.svg'), 'utf8');
    assert.match(sample, /@license lucide-static .* ISC/);
  });
});

describe('语义别名', () => {
  it('别名目标都是真实图标，且别名不与正式名冲突', () => {
    const names = new Set(catalog.icons.map((i) => i.name));
    for (const [alias, target] of Object.entries(catalog.aliases ?? {})) {
      assert.ok(names.has(target as string), `别名 ${alias} 指向不存在的 ${target}`);
      assert.ok(!names.has(alias), `别名 ${alias} 与正式图标重名，应直接使用正式名`);
    }
  });

  it('常用语义名可用：close / error / warning / success', () => {
    for (const alias of ['close', 'error', 'warning', 'success']) {
      assert.ok(catalog.aliases?.[alias], `缺少常用别名 ${alias}`);
    }
  });
});

describe('给 AI 的名单与索引同步', () => {
  it('names.txt 覆盖全部图标名', () => {
    const txt = readFileSync(path.resolve(PKG, 'data/names.txt'), 'utf8');
    const listed = txt.split('\n').filter((l) => l.startsWith(' ')).map((l) => l.trim());
    assert.equal(listed.length, catalog.icons.length);
    const names = new Set(catalog.icons.map((i) => i.name));
    for (const n of listed) assert.ok(names.has(n), `names.txt 出现索引外的 ${n}`);
  });
});
