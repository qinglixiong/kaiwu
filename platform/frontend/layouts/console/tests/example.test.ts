import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** 装配示例门禁：示例必须是"能照着抄"的真样板——引用文件存在、类名都在样式里有定义。 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONSOLE = path.resolve(HERE, '..');
const FRONTEND = path.resolve(CONSOLE, '../..');
const EXAMPLE = path.join(CONSOLE, 'examples/cockpit-shell.html');

const cssText = (() => {
    const files = [
        'tokens/cockpit-tokens/appearance/tokens.css',
        'tokens/cockpit-tokens/appearance/base.css',
        'tokens/cockpit-tokens/appearance/texture.css',
        'tokens/cockpit-tokens/appearance/shell-geometry.generated.css',
        'themes/cockpit-theme/appearance/theme.css',
        'primitives/base-primitives/appearance/surface.css',
        'primitives/base-primitives/appearance/button.css',
        'primitives/base-primitives/appearance/row.css',
        'layouts/console/appearance/shell.css',
    ];
    return files.map((f) => fs.readFileSync(path.resolve(FRONTEND, f), 'utf8')).join('\n');
})();

const definedClasses = new Set(
    [...cssText.matchAll(/\.(kw-[a-z0-9-]+)/g)].flatMap((m) => (m[1] ? [m[1]] : [])),
);

describe('驾驶舱装配示例', () => {
    const html = fs.readFileSync(EXAMPLE, 'utf8');

    it('示例存在且引用的样式文件都能解析到', () => {
        const hrefs = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].flatMap((m) => (m[1] ? [m[1]] : []));
        assert.ok(hrefs.length >= 9, `示例应加载 9 份样式，实际 ${hrefs.length}`);
        for (const href of hrefs) {
            const resolved = path.resolve(path.dirname(EXAMPLE), href);
            assert.ok(fs.existsSync(resolved), `示例引用了不存在的样式：${href}`);
        }
    });

    it('示例里的 kw- 类名都在样式中有定义', () => {
        const used = new Set(
            [...html.matchAll(/class="([^"]+)"/g)]
                .flatMap((m) => (m[1] ? m[1].split(/\s+/) : []))
                .filter((c) => c.startsWith('kw-')),
        );
        const missing = [...used].filter((c) => !definedClasses.has(c));
        assert.deepEqual(missing.sort(), [], '示例使用了样式里没有定义的类名');
    });

    it('示例显式声明侧栏展开态并给出占位宽度', () => {
        assert.match(html, /class="kw-rail kw-panel"[^>]*data-collapsed="false"/);
        assert.match(html, /class="kw-rail-space"[^>]*width:var\(--kw-c-rail-width\)/);
    });

    it('示例只消费令牌，不写死颜色', () => {
        const withoutSvg = html.replace(/<svg[\s\S]*?<\/svg>/g, '');
        const styleBlock = withoutSvg.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
        assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(styleBlock), '示例自带样式不得写死颜色');
        const inlineColors = [...withoutSvg.matchAll(/(?:^|[";])\s*(?:color|background|background-color|border-color)\s*:\s*([^;"]+)/g)]
            .flatMap((m) => (m[1] ? [m[1]] : []))
            .filter((v) => /#[0-9a-fA-F]{3,6}\b/.test(v));
        assert.deepEqual(inlineColors, [], '示例内联样式不得写死颜色');
    });
});
