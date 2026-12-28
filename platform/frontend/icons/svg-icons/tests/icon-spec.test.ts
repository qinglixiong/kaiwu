import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 图标规格门禁：尺寸与线宽只有一个来源（appearance/icon.css 的 .kw-icon）。
 *
 * 这条门禁存在的理由是一次真实回归：壳与按钮曾各自写 `.kw-nav-row svg { width }`、
 * `.kw-btn svg { width }`，同页图标尺寸随容器漂移，看起来忽大忽小；而 2538 个 lucide
 * 源文件里硬编码 width="24"，没有规格层时全部按 24px 渲染。
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, '../../..');
const ICON_CSS = path.join(FRONTEND, 'icons/svg-icons/appearance/icon.css');
const TOKENS_CSS = path.join(FRONTEND, 'tokens/cockpit-tokens/appearance/tokens.css');
const SHELL_HTML = path.join(FRONTEND, 'layouts/console/examples/cockpit-shell.html');
const CONTAINERS = [
    'layouts/console/appearance/shell.css',
    'primitives/base-primitives/appearance/button.css',
    'primitives/base-primitives/appearance/surface.css',
    'primitives/base-primitives/appearance/row.css',
];

const read = (file: string): string => fs.readFileSync(file, 'utf8');

describe('图标规格层', () => {
    it('icon.css 引用的令牌都在驾驶舱令牌里定义', () => {
        const defined = new Set([...read(TOKENS_CSS).matchAll(/(--kw-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
        const used = [...read(ICON_CSS).matchAll(/var\((--kw-[a-z0-9-]+)/g)].map((m) => m[1]);
        assert.ok(used.length > 0, 'icon.css 应引用驾驶舱令牌');
        for (const name of used) assert.ok(defined.has(name), `icon.css 引用了未定义令牌 ${name}`);
    });

    it('四档尺寸与线宽都由令牌给出，不写字面像素', () => {
        const css = read(ICON_CSS);
        for (const size of ['xs', 'sm', 'md', 'lg']) assert.match(css, new RegExp(`data-size='${size}'`), `缺少 ${size} 档`);
        assert.ok(!/\d+px/.test(css), 'icon.css 不得写字面 px 尺寸');
    });

    it('容器层不得再写 svg 的宽度/高度', () => {
        for (const rel of CONTAINERS) {
            const file = path.join(FRONTEND, rel);
            if (!fs.existsSync(file)) continue;
            const css = read(file);
            for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
                const selector = (rule[1] ?? '').trim().split('\n').pop() ?? '';
                const body = rule[2] ?? '';
                const touchesSvg = /(^|[\s>+~,])svg(\s|$|\.|\[|:|,|>)/.test(selector);
                const setsSize = /(^|[;\s])(width|height|block-size|inline-size)\s*:/.test(body);
                assert.ok(!(touchesSvg && setsSize), `${rel} 里 ${selector} 又给 svg 写尺寸了，请改用 .kw-icon 的 data-size`);
            }
        }
    });

    it('装配示例里的内联 svg 全部挂上 .kw-icon', () => {
        const html = read(SHELL_HTML).replace(/<svg\b[^>]*data-kaiwu-sprite[^>]*>/g, '');
        const svgCount = (html.match(/<svg\b/g) ?? []).length;
        const tagged = (html.match(/<svg\b[^>]*class="kw-icon(?:\s|")/g) ?? []).length;
        assert.ok(svgCount > 0, '装配示例应包含内联 svg');
        assert.equal(tagged, svgCount, `有 ${svgCount - tagged} 个 svg 未挂 .kw-icon`);
    });
});
