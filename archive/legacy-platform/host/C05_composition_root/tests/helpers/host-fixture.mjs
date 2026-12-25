// C05 宿主测试夹具：用黄金路径生成器在临时目录造一个合规「宿主形态」项目，
// 供宿主端到端测试挂载（projectsRoot 覆盖），不再依赖真实 projects/ 里某个项目的旧页面。
// 临时目录放在仓库内的 platform/.local/（已在 .gitignore），保证 #a01 / #c05 等包别名可解析。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scaffoldProject } from '../../src/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '../../../../..');

/**
 * @param {{ id?: string, title?: string }} [opts]
 * @returns {{ id: string, pageRoute: string, pageTitle: string, projectsRoot: string, cleanup: () => void }}
 */
export function createHostFixture({ id = 'host-demo', title = '宿主演示' } = {}) {
  const localDir = path.join(repoRoot, 'platform/.local');
  fs.mkdirSync(localDir, { recursive: true });
  const base = fs.mkdtempSync(path.join(localDir, 'host-fixture-'));
  scaffoldProject({ rootDir: base, id, title });
  const pageJson = JSON.parse(fs.readFileSync(path.join(base, 'projects', id, 'modules/business/overview/pages/overview/page.json'), 'utf8'));
  return {
    id,
    title,
    pageRoute: `/${id}/business/overview/overview`,
    pageTitle: `${title} · 概览`,
    declaredPageTitle: pageJson.title,
    projectsRoot: path.join(base, 'projects'),
    dir: path.join(base, 'projects', id),
    cleanup: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}
