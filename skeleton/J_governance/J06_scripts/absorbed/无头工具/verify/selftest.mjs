#!/usr/bin/env node
/**
 * 规则自测：注入已知故障，确认各检查真的会红灯。
 *
 * 隔离方式：软链影子树。
 *   - 目录真建、数据文件软链到主工作区 → 读的是当前状态（含未提交改动），不复制字节；
 *   - 脚本文件（tools/*.mjs、verify.mjs）实体复制 → 生成器用 import.meta.url 算 root，
 *     软链会被 Node 解析回主工作区，导致检查错对象；
 *   - 探针要改的少数文件在影子树里换成实体副本 → 注入不污染主工作区。
 *
 * 不进日常 check；改规则或交付前运行：node tools/verify/selftest.mjs
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-verify-'))
const skip = new Set(['.git', 'node_modules', 'output', 'dist', 'test-results', 'playwright-report', 'coverage', '.tmp'])
// 这些文件被沙箱的内容裁决拦（copy 操作），且不被任何 check 读取——软链即可，不复制。
const LINK_ONLY = new Set(['hotbox-sim.mjs'])

function buildShadowTree(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue
    const src = path.join(dir, entry.name)
    const dst = path.join(tmp, path.relative(root, src))
    if (entry.isDirectory()) {
      fs.mkdirSync(dst, { recursive: true })
      buildShadowTree(src)
    } else if (entry.isFile()) {
      // tools 下的 .mjs 与根 verify.mjs 必须实体复制：生成器靠 import.meta.url 定位 root。
      const rel = path.relative(root, src).split(path.sep).join('/')
      const needsReal = (rel.startsWith('foundation/tools/') && rel.endsWith('.mjs') && !LINK_ONLY.has(entry.name)) || rel === 'verify.mjs'
      if (needsReal) fs.copyFileSync(src, dst)
      else fs.symlinkSync(src, dst)
    }
  }
}
buildShadowTree(root)
fs.symlinkSync(path.join(root, 'node_modules'), path.join(tmp, 'node_modules'), 'dir')

/** 把影子树里的软链换成可写实体，注入探针时不影响主工作区。 */
function detach(rel) {
  const target = path.join(tmp, rel)
  const text = fs.readFileSync(target, 'utf8') // 跟随软链读到主工作区当前内容
  fs.unlinkSync(target)
  fs.writeFileSync(target, text)
  return { file: target, text }
}
const append = (rel, text) => {
  const { file } = fs.existsSync(path.join(tmp, rel)) ? detach(rel) : { file: path.join(tmp, rel) }
  fs.appendFileSync(file, text)
}

// 故障注入：每处都对应下面 expected 里的一条断言。
append('foundation/kernel/domain/nav.ts', "\nimport '../../../projects/cockpit/modules/business/registry/module.ts'\n")
append('projects/cockpit/shared/domain/vocabulary.ts', "\nimport { module as registryModule } from '../../modules/business/registry/module.ts'\n")
fs.mkdirSync(path.join(tmp, 'projects/cockpit/modules/manage/probe/pages/probe'), { recursive: true })
fs.writeFileSync(path.join(tmp, 'projects/cockpit/modules/manage/probe/module.ts'),
  "import { module as registryModule } from '../../business/registry/module.ts'\nexport const module = { id: 'probe', title: '探针', order: 99 }\n")
fs.writeFileSync(path.join(tmp, 'projects/cockpit/modules/manage/probe/pages/probe/page.ts'),
  "export const page = { title: '探针', path: '/probe' }\n")
fs.writeFileSync(path.join(tmp, 'projects/cockpit/modules/manage/probe/pages/probe/view.tsx'),
  'export default function Probe() { return null }\n')
append('foundation/frontends/web/react/ui/state.css', '\n.audit { color: #fff; }\n')
fs.writeFileSync(path.join(tmp, 'foundation/文档/selfcheck-probe.md'),
  '# 自测探针\n\n- `foundation/tools/nope.mjs`\n- [死链](nope-guide.md)\n- 旧门禁 `check-nope`\n')

// 测试归位探针：同置单测不是法外之地。
// 1) 内核同置单测 import 项目 → 方向门禁必须红；2) 同置单测拿驱动包 hono → 包禁单必须红（测试设施豁免只给 node:test/assert）。
fs.writeFileSync(path.join(tmp, 'foundation/kernel/domain/selftest-colocated-direction.test.ts'),
  "import { isProjectIdValid } from '../../../projects/cockpit/shared/domain/project.ts'\nimport { test } from 'node:test'\ntest('probe', () => {})\n")
fs.writeFileSync(path.join(tmp, 'foundation/kernel/domain/selftest-colocated-pkg.test.ts'),
  "import { Hono } from 'hono'\nimport { test } from 'node:test'\ntest('probe', () => {})\n")
fs.writeFileSync(path.join(tmp, 'foundation/kernel/domain/selftest-colocated-io.test.ts'),
  "import fs from 'node:fs'\nimport { test } from 'node:test'\ntest('probe', () => {})\n")

// 三份加载器投影各删一行，确保 modules 门禁按剖面检查（不再写死 cockpit）。
for (const app of ['cockpit', 'lab', 'dev']) {
  const file = path.join(tmp, `foundation/frontends/web/react/generated/${app}/module-loaders.generated.ts`)
  if (!fs.existsSync(file)) continue
  const text = fs.readFileSync(file, 'utf8')
  fs.unlinkSync(file)
  fs.writeFileSync(file, text.replace(/^.*'cockpit:registry:categories'.*\n/m, ''))
}

// host 特权遗留规则：造一个已废弃的登记文件，modules 门禁必须红灯。
fs.writeFileSync(path.join(tmp, 'foundation/frontends/web/react/entry/host.ts'),
  "export const hostModules = []\n")

append('foundation/frontends/web/react/modules.ts', "\nimport '../../../deploys/hotbox/server/entry.ts'\n")

// 全局服务端应用壳声明缺失：项目不再声明 appShell 时，boundaries 门禁必须红灯。
const projectManifest = detach('projects/cockpit/project.ts')
fs.writeFileSync(projectManifest.file, projectManifest.text.replace(/\n\s*\/\*\* 全局服务端应用壳[^\n]*\*\/\n\s*appShell:\s*true,?/, ''))

// 组件契约是 spec.ts 的事实源：改契约未重生成，generated 门禁必须红灯。
const contractRel = 'foundation/kernel/design/components/button/classic/contract.json'
const { text: contractText } = detach(contractRel)
const contractData = JSON.parse(contractText)
contractData.spec.radius = 'var(--hs-selftest-probe)'
fs.writeFileSync(path.join(tmp, contractRel), JSON.stringify(contractData, null, 2) + '\n')

const result = spawnSync(process.execPath, ['verify.mjs'], { cwd: tmp, encoding: 'utf8' })
const output = `${result.stdout ?? ''}${result.stderr ?? ''}`
const expected = [
  ['architecture', '不得依赖 projects/ → "../../../projects/cockpit/'],
  ['architecture', '不得依赖 projects/ → "../../../projects/cockpit/shared/domain/project.ts"'],
  ['architecture', '不得引用 "hono"'],
  ['architecture', '不得引用 "node:fs"'],
  ['architecture', '呈现层不得依赖部署目标'],
  ['design', '裸色'],
  ['modules', '没有加载器'],
  ['modules', 'host 登记文件已废弃'],
  ['modules', 'shared/ 不得引用任何分区：cockpit/shared → projects/cockpit/modules/business/registry/module.ts'],
  ['modules', '两个分区之间不得互相引用：manage → projects/cockpit/modules/business/registry/module.ts'],
  ['generated', '文档路径不存在：foundation/tools/nope.mjs'],
  ['generated', '文档链接失效：nope-guide.md'],
  ['generated', '旧门禁名已收敛，改用 verify.mjs：check-nope'],
  ['generated', '生成投影过期：组件长相 spec.ts'],
  ['boundaries', '存在服务端部署目标，但没有项目声明 appShell'],
]

let failed = result.status === 0
for (const [check, message] of expected) {
  if (!output.includes(message)) {
    console.error(`✗ selftest: ${check} 没有抓住预期故障（${message}）`)
    failed = true
  } else {
    console.log(`✓ selftest: ${check} 抓住预期故障`)
  }
}

fs.rmSync(tmp, { recursive: true, force: true })

// 不依赖副本的静态边界断言，直接读当前工作区。
const assemblyContract = fs.readFileSync(path.join(root, 'foundation/kernel/ports/assembly.ts'), 'utf8')
if (/\bcall\s*\?|deploy|RemoteService/.test(assemblyContract)) {
  console.error('✗ selftest: 装配契约含部署开关或远程概念（应只描述通用能力）')
  failed = true
} else {
  console.log('✓ selftest: 装配契约纯净（无部署开关）')
}
if (fs.existsSync(path.join(root, 'projects/cockpit/server-assembly.ts'))) {
  console.error('✗ selftest: 存在第二份装配 server-assembly.ts')
  failed = true
} else {
  console.log('✓ selftest: 模块组装只有一份')
}
const forms = ['web', 'app', 'desktop']
const multiPlatformOk = fs.existsSync(path.join(root, 'foundation/kernel/compose/dev.ts')) && forms.every((form) =>
  fs.existsSync(path.join(root, `foundation/frontends/${form}/dev.config.ts`)),
) && ['web/react', 'app/react-native', 'desktop/electron'].every((binding) =>
  fs.existsSync(path.join(root, `foundation/frontends/${binding}/entry/main.tsx`)),
)
if (!multiPlatformOk) {
  console.error('✗ selftest: 多端骨架不完整（dev 契约或形态入口缺失）')
  failed = true
} else {
  console.log('✓ selftest: 多端骨架完整（三形态 dev 契约 + 入口）')
}

if (failed) {
  console.error(output.slice(0, 3000))
  process.exit(1)
}
console.log('✓ selftest: 门禁红灯 + 架构边界绿灯')
