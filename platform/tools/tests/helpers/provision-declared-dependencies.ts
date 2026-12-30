/**
 * 测试用依赖铺装：仓库测试不联网，生成出来的产品没有 node_modules。
 * 对声明了前端框架依赖的形态，用仓库已安装的同版本包铺进产物，等价于真实产品的
 * `npm install` 之后再 `node build.ts`；未声明框架依赖的形态保持零依赖构建。
 */
import fs from 'node:fs';
import path from 'node:path';

const REPO_MODULES = path.resolve(import.meta.dirname, '../../../../node_modules');

export function provisionDeclaredDependencies(projectRoot: string): void {
  const pkgPath = path.join(projectRoot, 'package.json');
  if (!fs.existsSync(pkgPath)) return;
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const declared = new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})]);
  if (!declared.has('react') && !declared.has('esbuild')) return;
  // 传递依赖：react-dom → scheduler；esbuild → @esbuild/<platform>；
  // vue（渲染器登记表 `#kaiwu/renderers` 会加载）→ @vue/*、compiler-core 的 entities、compiler-sfc 的 parser/estree/source-map。
  for (const extra of ['scheduler', '@esbuild', '@vue', 'entities', '@babel/parser', 'estree-walker', 'source-map-js']) declared.add(extra);
  for (const name of declared) {
    if (name.startsWith('@types/')) continue;
    const source = path.join(REPO_MODULES, name);
    if (!fs.existsSync(source)) continue;
    const target = path.join(projectRoot, 'node_modules', name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(source, target, { recursive: true, dereference: true });
  }
}
