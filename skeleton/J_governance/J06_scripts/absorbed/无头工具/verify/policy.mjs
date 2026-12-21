/**
 * 验证体系的易变数据：轴、作用域、允许依赖、令牌名单、文档预算、例外。
 * 规则逻辑不要住这里；这里只放“会随项目调整而变”的清单。
 */

export const AXES = ['foundation/kernel', 'projects', 'foundation/frontends', 'foundation/backends', 'foundation/deploys']

export const IGNORE_DIRS = new Set([
  'node_modules', '.git', 'output', 'dist', 'deploy', '.deploy', 'test-results',
  'playwright-report', 'coverage', '.tmp', '.cache', 'AGENTS',
])

/**
 * 根目录表面白名单：谁的地盘见 foundation/文档/控制面.md。
 * 名单外的条目一律算偏差——不是"提醒"，是红。新增一类东西先改这份名单和文档。
 */
export const ROOT_ALLOWED = new Set([
  // 业务目录：地基、项目；AGENTS 是独立控制面仓库，根仓库只忽略不跟踪
  'foundation', 'projects', 'AGENTS',
  // 分层重构工作区：层表母版（10 域 82 层骨架）与逐层层内标准，见 分层重构/skeleton/AGENTS.md
  '分层重构',
  // 基础设施：GitHub Actions CI（push/PR 自动跑 npm run check + 依赖漏洞扫描），见 .github/workflows/ci.yml
  '.github',
  // 产物抽屉：可删可重建
  'output',
  // 安装与版本库：工具强制，挪不走
  'node_modules', '.git', '.vscode',
  // AI 规矩与技能只在地基 foundation/技能/，根目录不放入口软链（避免两份路径混淆）
  // 编辑器自建缓存：只忽略，不追
  '.screenshots', '.trae-html-share-packages', '.trae',
  // 平台数据（会话记忆等）：只忽略、不追、不进交付
  '.workbuddy',
  // 根上的开关文件
  'AGENTS.md', 'README.md', '规则.md', 'LICENSE', 'llms.txt', 'CHANGELOG.md',
  'package.json', 'tsconfig.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml',
  'playwright.config.ts', 'shell.config.ts', 'verify.mjs', 'index.html',
  '.gitignore', '.DS_Store',
])

export const SOURCE_RE = /\.(ts|tsx|css|json|md|mjs)$/

export const FRAMEWORKS = [
  'react', 'react-dom', 'vue', '@ark-ui', '@zag-js', 'zustand',
  'react-hook-form', '@tanstack', 'zod', 'lucide-react',
]

export const DRIVERS = [
  'dexie', 'drizzle', 'drizzle-orm', '@libsql', 'bun:sqlite', 'better-sqlite3',
  'better-auth', 'hono', 'supabase', 'firebase', 'ali-oss', 'aws-sdk', 'pg',
  'mongoose', 'prisma',
]

export const IO = ['node:', 'bun:', 'deno:']

/**
 * 作用域 → 禁止的轴、包、路径；不在表里的组合根全通。
 * 绑定层规则用 <binding> 占位符：architecture.mjs 按实际存在的
 * frontends/<形态>/<框架>/ 目录展开，新增端/框架自动受同等约束。
 */
export const BINDING_RULES = [
  { layer: 'ui/', banAxes: ['projects', 'foundation/backends', 'foundation/deploys'], banPkgs: [...DRIVERS, ...IO], banPaths: ['<binding>/shell/'] },
  { layer: 'shell/', banAxes: ['projects', 'foundation/backends', 'foundation/deploys'], banPkgs: [...DRIVERS, ...IO], banPaths: ['<binding>/modules/'] },
  { layer: 'modules/', banAxes: ['foundation/backends', 'foundation/deploys'], banPkgs: [...DRIVERS, ...IO], banPaths: ['<binding>/shell/'] },
  { layer: 'demo/', banAxes: ['foundation/backends', 'foundation/deploys'], banPkgs: [...DRIVERS, ...IO], banPaths: ['<binding>/shell/'] },
]

/** 项目可用的呈现包：只有当前框架与图标引擎，其余框架包仍在禁列。 */
export const PROJECT_ALLOWED_PKGS = ['react', 'lucide-react']

export const STATIC_DEP_RULES = [
  { scope: 'foundation/kernel/', banAxes: ['projects', 'foundation/frontends', 'foundation/backends', 'foundation/deploys'], banPkgs: [...FRAMEWORKS, ...DRIVERS, ...IO], banPaths: [], banDom: true },
  // 项目自带页面：允许当前绑定框架的呈现地基（ui / renderers）与框架、图标包；
  // 仍不许碰外壳、入口、演示面、后端、部署，也不许引用别的项目。
  // 项目是服务端业务层：node: 运行时设施（crypto/fs 等）合法可用，故不禁 IO；
  // 真正的耦合——驱动/SDK——由 banAxes（禁 foundation/backends）与 DRIVERS 名单守。
  // 可移植性禁单（IO）只约束可复用机制 kernel 与浏览器呈现 frontends。
  {
    scope: 'projects/',
    banAxes: ['foundation/frontends', 'foundation/backends', 'foundation/deploys'],
    banPkgs: [...FRAMEWORKS.filter((pkg) => !PROJECT_ALLOWED_PKGS.includes(pkg)), ...DRIVERS],
    banPaths: [],
    allowPaths: ['<binding>/ui/', '<binding>/renderers/', '<binding>/demo/'],
  },
  { scope: 'foundation/backends/', banAxes: ['projects', 'foundation/frontends', 'foundation/deploys'], banPkgs: [], banPaths: [] },
]

/**
 * 地基的运行时层：这些目录里不得出现具体项目 id。
 * 组合根（呈现入口 entry、部署构建与启动）例外——它是唯一回答"今天装哪些项目"的位置。
 * 单测贴源码同置，落在这些作用域内同样受扫（测试不是法外之地）；
 * 只有集成测试（foundation/tests/，跨轴装配需认识项目清单）、工具与文档豁免。
 */
export const PROJECT_AGNOSTIC_SCOPES = ['foundation/kernel', 'foundation/frontends', 'foundation/backends']

/** 兼容原有消费方：静态规则 + 当前实际绑定展开后的规则。 */
export const DEP_RULES = [
  ...STATIC_DEP_RULES,
  ...BINDING_RULES.map((rule) => ({
    scope: `foundation/frontends/web/react/${rule.layer}`,
    banAxes: rule.banAxes,
    banPkgs: rule.banPkgs,
    banPaths: rule.banPaths.map((p) => p.replace('<binding>', 'foundation/frontends/web/react')),
  })),
]

export const LEGACY_TOKEN_RE = /^--hs-(?:scale-|static-|alias-|q-|spec-|space-\d+|font-size-[a-z0-9]+|line-height-[a-z0-9]+|control-(?:h|px|gap)[a-z0-9-]*|radius-(?:xs|sm|md|lg|xl)|table-header-h|font-family)/

export const SCALE_FAMILIES = ['space', 'size', 'font', 'radius', 'icon', 'border']

export const ORDERED_TOKENS = [
  { label: '间距角色 inline/stack/field/card/section', names: ['--hs-s-space-inline', '--hs-s-space-stack', '--hs-s-space-field', '--hs-s-space-card', '--hs-s-space-section'] },
  { label: '按钮横向内边距 sm/md/lg', names: ['--hs-c-button-padding-x-sm', '--hs-c-button-padding-x-md', '--hs-c-button-padding-x-lg'] },
]

/**
 * 单一几何不变量：控件尺寸与字号的所有档位必须解析为同一个值。
 * 取代旧的"档位递增"约束——用户裁决（2026-12-19）：全端一个字号、一个控件高，
 * 不随视口变化。任何一档偏离即红灯，防止尺寸档位从源头重新漂移。
 */
export const EQUAL_TOKENS = [
  { label: '唯一控件高 xs/sm/md/lg', names: ['--hs-s-size-control-xs', '--hs-s-size-control-sm', '--hs-s-size-control-md', '--hs-s-size-control-lg'] },
  { label: '唯一字号 caption/label/body/emphasis/title/page-title/input', names: ['--hs-s-font-caption', '--hs-s-font-label', '--hs-s-font-body', '--hs-s-font-emphasis', '--hs-s-font-title', '--hs-s-font-page-title', '--hs-s-font-input'] },
  { label: '标题字号与正文同值', names: ['--hs-s-font-heading-1', '--hs-s-font-heading-2', '--hs-s-font-heading-3', '--hs-s-font-heading-page'] },
]

/** 视口相关单位：尺寸禁止随视口宽度/高度漂移（用户裁决 2026-12-19，全锁）。 */
export const VIEWPORT_UNIT_RE = /\b\d+(?:\.\d+)?(?:vw|vh|vmin|vmax|dvh|svh|lvh)\b/

/** 尺寸类媒体查询：宽度/高度/指针/触屏断点一律禁止（偏好类 prefers-* 与 hover 放行）。 */
export const SIZE_MEDIA_RE = /@media[^{]*\b(?:min|max)-(?:width|height)\b|@media[^{]*\b(?:pointer|any-pointer|orientation)\b/

export const BINDING_PAIRS = [
  ['--hs-c-button-height-sm', '--hs-s-size-control-sm'],
  ['--hs-c-button-height-md', '--hs-s-size-control-md'],
  ['--hs-c-button-height-lg', '--hs-s-size-control-lg'],
  ['--hs-c-input-height-sm', '--hs-s-size-control-sm'],
  ['--hs-c-input-height-md', '--hs-s-size-control-md'],
  ['--hs-c-table-row-height', '--hs-s-size-row'],
]

export const REQUIRED_TOKENS = [
  '--hs-p-space-1',
  '--hs-p-space-9',
  '--hs-s-size-control-sm',
  '--hs-s-size-control-md',
  '--hs-s-size-control-lg',
  '--hs-s-space-inline',
  '--hs-s-space-stack',
  '--hs-s-space-field',
  '--hs-s-space-card',
  '--hs-s-space-section',
  '--hs-s-font-label',
  '--hs-s-font-body',
  '--hs-s-font-title',
  '--hs-s-radius-control',
  '--hs-s-radius-panel',
  '--hs-c-button-height-md',
  '--hs-c-input-height-md',
  '--hs-c-table-row-height',
  '--hs-s-space-card-padding',
]

export const PAGE_TEMPLATE_RE = /from\s+['"][^'"]*(?:recipes|page-templates)\/(PageShell|ListPage|FormPage|ManagedTable)\.tsx['"]/

export const HAND_WRITTEN_PAGINATION = [
  /\.slice\(\s*\(.*page/,
  /\(safePage\s*-\s*1\)/,
  /safePage\s*\*\s*pageSize/,
  /from\s+['"][^'"]*components\/Pagination\.tsx['"]/,
]

/** 手写键盘/焦点/焦点陷阱；ARIA 属性是声明，不在禁止之列。 */
export const A11Y_PATTERNS = [
  /\bonKeyDown\b/,
  /\bonKeyUp\b/,
  /\bonKeyPress\b/,
  /\baddEventListener\(\s*['"]key/,
  /\btabIndex\s*=/,
  /\bfocus\(\)/,
  /\bpreventDefault\(\)/,
]

export const FIXED_READ_CAPS = {
  'AGENTS.md': 15,
  'foundation/技能/README.md': 45,
  'foundation/文档/README.md': 45,
  'projects/cockpit/shared/app/server-api.ts': 360,
  'foundation/文档/架构.md': 90,
  'README.md': 60,
  '规则.md': 148,
}

export const FORBIDDEN_DIR_RE = /^(_retired|archive|archives|history|backup|old|_bak|\.history|trash)$/
export const FORBIDDEN_FILE_RE = /(\.bak$|\.orig$|~$|-old\.|\.copy\.| \(\d+\)\.)/

export const ASSET_LAYERS = new Set(['token', 'theme', 'primitive', 'component', 'recipe', 'page-template', 'shell', 'layout'])
export const ASSET_STATUSES = new Set(['draft', 'beta', 'certified'])
export const ASSET_PROVENANCE = new Set(['code-import', 'reference-only', 'original'])
export const ASSET_VISUAL_LAYERS = new Set(['component', 'recipe', 'page-template', 'shell', 'layout'])

export const PROJECTIONS = [
  ['build-loaders.mjs', '页面加载器 module-loaders.generated.ts'],
  ['build-project-schema.mjs', '项目数据表与迁移登记 tables.generated.ts'],
  ['build-adapters.mjs', '服务适配器目录 adapters.generated.ts'],
  ['build-specs.mjs', '组件长相 spec.ts'],
  ['build-component-api.mjs', '组件属性表 component-api.json'],
  ['build-assets.mjs', '地基目录 catalog.json'],
  ['build-shell-tokens.mjs', '外壳几何 CSS'],
  ['build-docs.mjs', 'registry.json / llms.txt'],
]

// 失效轴前缀：拼开写，避免被路径失真门禁误判成自身违规。
const LEGACY_DOC_PREFIXES = ['fea' + 'tures/', 'adap' + 'ters/', 'core/', 'ui/', 'shell/', 'design/']

/** 计划文件验收后即删，15→5 的历史映射不算失效引用。 */
export const DOC_TRUTH_SKIP_DIRS = []

export const DOC_PATH_PREFIXES = [
  'foundation/kernel/', 'projects/', 'foundation/frontends/', 'foundation/backends/', 'foundation/deploys/', 'foundation/文档/',
  'foundation/tools/', 'foundation/tests/', 'foundation/技能/', ...LEGACY_DOC_PREFIXES,
]
export const DOC_PATH_SUFFIX_RE = /\.(ts|tsx|css|json|md|mjs)$/