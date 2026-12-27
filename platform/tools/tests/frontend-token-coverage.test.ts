import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** 平台前端令牌引用完整性：任何 --kw-* 引用都必须有定义，防内化后出现"未定义变量 → 样式静默失效"。 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, '../../frontend');

/** 定义源：令牌三层主体 + 主题 + 质感 + 外壳几何。 */
const DEFINITION_FILES = [
    'tokens/cockpit-tokens/appearance/tokens.css',
    'tokens/cockpit-tokens/appearance/texture.css',
    'tokens/cockpit-tokens/appearance/shell-geometry.generated.css',
    'themes/cockpit-theme/appearance/theme.css',
];

function cssFiles(dir: string): string[] {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...cssFiles(full));
        else if (entry.name.endsWith('.css')) out.push(full);
    }
    return out;
}

const DEFINED = new Set<string>();
for (const rel of DEFINITION_FILES) {
    const css = fs.readFileSync(path.resolve(FRONTEND, rel), 'utf8');
    for (const m of css.matchAll(/(--kw-[a-z0-9-]+)\s*:/g)) {
        if (m[1]) DEFINED.add(m[1]);
    }
}

describe('平台前端令牌引用完整性', () => {
    it('定义源文件齐全且解析出足量变量', () => {
        for (const rel of DEFINITION_FILES) {
            assert.ok(fs.existsSync(path.resolve(FRONTEND, rel)), `缺定义源 ${rel}`);
        }
        assert.ok(DEFINED.size > 300, `解析出的令牌过少：${DEFINED.size}`);
    });

    it('所有 --kw-* 引用都有定义', () => {
        const missing: string[] = [];
        for (const file of cssFiles(FRONTEND)) {
            const rel = path.relative(FRONTEND, file).split(path.sep).join('/');
            if (DEFINITION_FILES.includes(rel)) continue;
            const css = fs.readFileSync(file, 'utf8');
            for (const m of css.matchAll(/var\((--kw-[a-z0-9-]+)/g)) {
                const name = m[1];
                if (name && !DEFINED.has(name)) missing.push(`${rel}: ${name}`);
            }
        }
        assert.deepEqual([...new Set(missing)].sort(), [], '存在未定义的令牌引用');
    });

    it('定义侧不残留旧前缀', () => {
        for (const rel of DEFINITION_FILES) {
            const css = fs.readFileSync(path.resolve(FRONTEND, rel), 'utf8');
            assert.ok(!/--hs-/.test(css), `${rel} 残留 --hs-`);
        }
    });
});
