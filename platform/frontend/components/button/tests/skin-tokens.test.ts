import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const COMPONENTS = path.resolve(HERE, '../..');

function cssFiles(dir: string): string[] {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...cssFiles(full));
        else if (entry.name.endsWith('.css')) out.push(full);
    }
    return out;
}

describe('组件皮肤令牌门禁', () => {
    const files = cssFiles(COMPONENTS);

    it('至少发现一个组件皮肤', () => {
        assert.ok(files.length > 0, '组件目录下应有 appearance/*.css');
    });

    it('组件皮肤只引用驾驶舱令牌或自身的绑定变量', () => {
        for (const file of files) {
            const component = path.relative(COMPONENTS, file).split(path.sep)[0];
            const css = fs.readFileSync(file, 'utf8');
            const used = new Set([...css.matchAll(/var\((--[a-z0-9-]+)/g)].flatMap((m) => (m[1] ? [m[1]] : [])));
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
