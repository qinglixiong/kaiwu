/**
 * 组件皮肤契约：一份测试覆盖全部组件，不为每个组件复制同一份断言。
 *
 * 守护三件事：
 * 1. 每个组件都有独立外观资产（`appearance/look.css` + `appearance/appearance.json`），声明身份与解剖结构；
 * 2. 皮肤只引用驾驶舱令牌（`--kw-*`）或组件自身绑定变量（`--<component>*`），不残留旧前缀、不硬编码白色；
 * 3. CSS 结构可解析（括号平衡）。
 *
 * 新增组件自动纳入：只要目录里出现 `appearance/look.css` 就被覆盖，不需要新增测试文件。
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const COMPONENTS = path.resolve(HERE, '..');

function cssFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...cssFiles(full));
    else if (entry.name.endsWith('.css')) out.push(full);
  }
  return out;
}

interface AppearanceDeclaration {
  component: string;
  anatomy: string[];
  tokens: string[];
}

function appearanceComponents(): string[] {
  return fs.readdirSync(COMPONENTS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(COMPONENTS, entry.name, 'appearance/look.css')))
    .map((entry) => entry.name)
    .sort();
}

describe('组件皮肤契约（全组件单套件）', () => {
  const components = appearanceComponents();
  const files = cssFiles(COMPONENTS);

  it('至少覆盖全部现有组件，避免空跑', () => {
    assert.ok(components.length >= 8, `外观组件应有 8 个以上，实际 ${components.length}：${components.join(', ')}`);
    assert.ok(files.length > 0, '组件目录下应有 appearance/*.css');
  });

  it('外观声明与组件目录一致，且解剖结构足够描述组件', () => {
    for (const component of components) {
      const file = path.join(COMPONENTS, component, 'appearance/appearance.json');
      assert.ok(fs.existsSync(file), `${component} 缺少 appearance/appearance.json`);
      const declaration = JSON.parse(fs.readFileSync(file, 'utf8')) as AppearanceDeclaration;
      assert.equal(declaration.component, component, `${component} 的 appearance.json component 字段与目录不一致`);
      assert.ok((declaration.anatomy ?? []).length >= 3, `${component} 的 anatomy 至少 3 项`);
      for (const token of declaration.tokens ?? []) {
        const ok = token.startsWith('--kw-') || token.startsWith(`--${component}`);
        assert.ok(ok, `${component} 绑定的令牌必须以 --kw- 或 --${component} 开头，实际 ${token}`);
      }
      const css = fs.readFileSync(path.join(COMPONENTS, component, 'appearance/look.css'), 'utf8');
      const cockpitRefs = [...css.matchAll(/var\(--kw-/g)].length;
      assert.ok(cockpitRefs >= 3, `${component} 的 look.css 只消费驾驶舱令牌，实际引用 ${cockpitRefs} 处`);
    }
  });

  it('组件皮肤只引用驾驶舱令牌或自身的绑定变量', () => {
    for (const file of files) {
      const component = path.relative(COMPONENTS, file).split(path.sep)[0] ?? '';
      const css = fs.readFileSync(file, 'utf8');
      const used = new Set([...css.matchAll(/var\((--[a-z0-9-]+)/g)].flatMap((match) => (match[1] ? [match[1]] : [])));
      for (const name of used) {
        const ok = name.startsWith('--kw-') || name.startsWith(`--${component}`);
        assert.ok(ok, `${path.relative(COMPONENTS, file)} 引用了非驾驶舱令牌：${name}`);
      }
    }
  });

  it('组件皮肤不残留旧令牌前缀与硬编码白色', () => {
    for (const file of files) {
      const css = fs.readFileSync(file, 'utf8');
      const rel = path.relative(COMPONENTS, file);
      for (const bad of ['--hs-', '--ds-', 'var(--color-', 'var(--size-', 'var(--text-', 'var(--space-', 'var(--radius-', 'var(--motion-']) {
        assert.ok(!css.includes(bad), `${rel} 残留旧令牌 ${bad}`);
      }
      assert.ok(!/,\s*white\)/.test(css), `${rel} 不得硬编码 white，深色主题会错`);
    }
  });

  it('组件皮肤括号平衡', () => {
    for (const file of files) {
      const css = fs.readFileSync(file, 'utf8');
      assert.equal(
        [...css].filter((c) => c === '(').length,
        [...css].filter((c) => c === ')').length,
        `${path.relative(COMPONENTS, file)} 圆括号不平衡`,
      );
    }
  });
});
