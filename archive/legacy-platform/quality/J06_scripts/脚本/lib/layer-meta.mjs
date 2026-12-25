// 旧 15/83 Layer 兼容元数据加载器；只供迁移期旧 catalog、imports-map、层卡与门禁使用。
// 数据源：governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md（历史清单，不是当前架构规范）。
// 新能力必须使用 capability manifest；不得再把本加载器作为新模块架构入口。
import fs from 'node:fs';
import path from 'node:path';

const roleOf = {};
const setRole = (codes, role) => codes.forEach((c) => { roleOf[c] = role; });
setRole(['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07', 'D09'], 'core');
setRole(['D08'], 'port');
setRole(['C01', 'C02', 'C03', 'C04'], 'inner');
setRole(['C05'], 'composition');
setRole(['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08', 'A09', 'A10', 'B03', 'B05', 'B06', 'B07'], 'driving');
setRole(['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07', 'E08', 'E09', 'F01', 'F02', 'F03', 'F04', 'F05', 'F06', 'F07', 'G01', 'G02', 'G03', 'G04', 'G05', 'G06', 'G07', 'G08', 'G09'], 'driven');
setRole(['H01', 'H02', 'H03', 'H04', 'H05', 'H06', 'H07', 'H08'], 'cross');
setRole(['B01', 'B02', 'B04', 'I06'], 'platform');
setRole(['I01', 'I02', 'I03', 'I04', 'I05', 'I07', 'I08', 'I09', 'J01', 'J02', 'J03', 'J04', 'J05', 'J06', 'J07', 'J08', 'J09', 'J10'], 'dev');

export const ROLE_META = {
  core: { ring: '内核逻辑（纯）', notput: '不放 IO、网络、数据库、UI、框架、当前时间/随机/全局状态；不放别的层的规则；不产生副作用。', allow: '本域内核层（D01–D07、D09）、`D08_port`、`H_cross_cutting` 纯工具。', check: '无副作用、优先纯函数；不启动数据库/服务即可单测；外部能力一律经 `D08_port`。' },
  port: { ring: '端口（接口声明）', notput: '不写实现、不引用数据库/网络/框架等技术类型；不放业务规则。', allow: '领域类型（D04 值对象等）与 `H_cross_cutting` 纯类型。', check: '只有接口/类型声明；实现全部在外圈；可有多实现。' },
  inner: { ring: '内圈编排', notput: '不写业务规则（规则归 `D_domain`）；不 import 适配器/数据库/框架；不直接做 IO。', allow: '`D_domain`（内核与 `D08_port`）、`H_cross_cutting`、同域编排层。', check: '只做编排；副作用经端口；可用假端口（内存实现）单测。' },
  composition: { ring: '装配根（最外层特例）', notput: '不写业务规则、不放领域逻辑、不做业务计算。', allow: '**允许认识所有层**（唯一白名单）；具体实现选择集中在这里。', check: '只接线不写规则；端口↔实现绑定集中在此；启动与优雅退出可验证。' },
  driving: { ring: '驱动侧适配器（外圈）', notput: '不藏业务规则；不直接访问数据库/持久化实现。', allow: '内层（`C_application`、`D_domain` 类型与 `D08_port`）、`H_cross_cutting`、本域下层；跨边界走 `B07_contract`。', check: '只做翻译/交互/展示/聚合；换端只动 `A_client`；交互逻辑可脱离后端测试。' },
  driven: { ring: '被驱动侧适配器（外圈）', notput: '不放业务规则；外部 SDK/驱动只住本层/本域，不得渗入内层。', allow: '`D_domain` 类型与 `D08_port`（实现它们）、`H_cross_cutting`、本域存储/基础设施层。', check: '实现端口接口；对端口跑契约测试；换库/换模型不改内核。' },
  cross: { ring: '横切能力', notput: '不放业务规则；不 import 任何业务域。', allow: '不依赖业务域；任何层可依赖它；纯工具优先。', check: '纯计算写成纯函数；IO/框架部分可替换；可被所有层安全引用。' },
  platform: { ring: '平台提供（不写代码）', notput: '不写代码、不建目录；只在 `delivery/I05_deploy` 配置与清单登记。', allow: '无（通过部署配置使用）。', check: '真实项目中该目录不存在（模板占位可删）。' },
  dev: { ring: '开发期/治理（不参与运行时）', notput: '不被运行时依赖；不进入业务运行时依赖环。', allow: '开发期可读任意域；生成物不手改。', check: '运行时不依赖它；产物与检查可机器复跑；文档/规则可追溯唯一事实源。' },
};

let cache = null;

/** 读软件目录（Software Catalog）：层码 → 所属 System 与平台内相对路径（层→系统映射唯一真源）。 */
function loadCatalogMap(root) {
  const file = path.join(root, 'governance/J02_docs/software-catalog/catalog.json');
  const cat = JSON.parse(fs.readFileSync(file, 'utf8'));
  const map = new Map();
  for (const e of cat.entities || []) {
    if (e.kind !== 'Component') continue;
    const spec = e.spec || {};
    const layerDir = path.basename(spec.path || '');
    const code = spec.layer || layerDir.slice(0, 3);
    if (!spec.system || !layerDir) throw new Error(`catalog Component 缺 system/path：${JSON.stringify(e.metadata)}`);
    map.set(code, { system: spec.system, layerDir, relPath: `${spec.system}/${layerDir}` });
  }
  if (map.size !== 83) throw new Error(`catalog Component 应覆盖 83 层，实际 ${map.size}`);
  return map;
}

/** 读取层表并解析出 83 层元数据（每台进程只读一次）。 */
export function loadLayerMeta(root, { fresh = false } = {}) {
  if (cache && !fresh) return cache;
  const stdPath = path.join(root, 'governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md');
  const standard = fs.readFileSync(stdPath, 'utf8');
  const rows = [...standard.matchAll(/^\| ([A-J]\d{2}) \| ([^|]+?) \| ([^|]+?) \| ([^|]+?) \|$/gm)]
    .map((m) => ({ code: m[1].trim(), name: m[2].trim(), duty: m[3].trim(), industry: m[4].trim() }));
  if (rows.length !== 83) {
    throw new Error(`层表解析到 ${rows.length} 行，期望 83；请检查 governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md §三`);
  }
  const catalog = loadCatalogMap(root);
  const byCode = new Map();
  const metas = [];
  for (const r of rows) {
    const info = catalog.get(r.code);
    const role = roleOf[r.code];
    const m = ROLE_META[role];
    if (!info || !m) throw new Error(`层表元数据缺 catalog 归位/环位定义: ${r.code}`);
    const { system, layerDir, relPath } = info;
    const meta = {
      ...r, system, relPath, layerDir, role,
      ring: m.ring,
      card: {
        rel: path.join(relPath, 'README.md'),
        detail: r.code === 'A10'
          ? '`design-system/A10_design_system/docs/令牌与主题规范.md`（层表见 `governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md`）'
          : r.code[0] === 'J'
            ? '`governance/J02_docs/工程治理域对标标准.md`（层表见 `governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md`）'
            : '`governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md`',
      },
    };
    byCode.set(r.code, meta);
    metas.push(meta);
  }
  cache = { rows: metas, byCode, standard };
  return cache;
}
