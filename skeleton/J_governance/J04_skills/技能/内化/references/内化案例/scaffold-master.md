# 内化案例 · scaffold-master（权限与数据范围套）

- 批次：S20（治理自施工）｜ADR-0004｜深度：refactor｜状态：active
- 源：`github.com/wbr664393425-lgtm/scaffold-master`（Spring Boot 3.5 + Vue3，MIT，用户自有版权），commit 577079e（2026-10-11）
- 落点：D09_policy 新套（data-scope.mjs / scaffold-permission.mjs），与 casbin/cool-admin 套多套并存
- 可运行样例：example/admin-scaffold（零依赖 Node http＋前端）

## 1. 为什么内化它
用户要把这个完整开源脚手架按内化技能做到「早上可打开运行使用」。其核心业务规则（权限判定＋五种数据范围）是内核，应从 Spring AOP/MyBatis 抽出为纯函数，可被任何项目装配。

## 2. 深度判定（7R）
refactor：源是 Java/MyBatis/MySQL/Redis 绑定的完整框架项目，不能 rehost（搬运行）；规则可规格重实现为纯函数 → refactor。许可 MIT＋用户自有版权 → 准入平凡满足（owner 同意）。GSAP 第三方许可风险通过延后可视化（TD-0005）规避。

## 3. 取证
codeload tarball（git clone github.com:443 超时，tarball 可用）。sha256 00953a4c…，快照 .local/vendor/scaffold-master（gitignore），refactor 验收后删。

## 4. 关键规格读数
- 权限：用户缺失/status≠1→false；roleCodes 含 super_admin→true；否则 permissions.includes(code)。
- 数据范围：ALL/DEPT/DEPT_AND_CHILD/CUSTOM/SELF；任一启用角色 ALL→all；DEPT_AND_CHILD 用 ancestors 逗号链 FIND_IN_SET 子树；行过滤 allScope OR row.id=userId OR deptId∈deptIds（自身按 u.id 非 create_by）。
- 超管按 role_code（区别于 cool-admin 套 label/roleId=1）；菜单类型 dir/menu/btn。

## 5. 重实现差异（源 → 内核）
- DataScopeAspect thread-local → 函数式传判据（rowInScope/filterByScope）。
- 别名导出 scaffoldAllowedMenuIds/scaffoldVisibleMenus/scaffoldBuildMenuTree 避撞 cool-admin 套同名。
- 演示种子给非超管样例菜单授权（原种子仅超管有菜单），使数据范围可观察；内核 Golden Master 仍用原始种子。

## 6. 等价证据
- D09 tests 21 绿：data-scope.test.mjs（12）＋scaffold-permission.test.mjs（9）。Golden Master 锁种子三用户（admin 全权限/allScope/可见[1,2,3]；chensy deptIds[5]/可见[1,2]；wumin deptIds[6]/可见[3]）；deptAndChildIds(2)=[2,5,6,7]、(1)=[1..11]、(5)=[5]。
- plant-violation 自证：DEPT_AND_CHILD 子树展开路径被语料覆盖——故意退化为 DEPT 结果不同（[2,5,6,7] vs [2]），破坏即红。
- 双跑确定性：同输入两次逐字节一致；纯函数不改入参（判据冻结）。
- demo tests 6 绿：登录鉴权、超管/非超管权限门、数据范围过滤后可见集、菜单导航差异、双跑。
- HTTP 实证：admin 见[1,2,3]/wumin 见[3]；wumin 越权 /api/roles→403 且进程不崩溃（修复 need() 双写头 bug 后）。

## 7. 偿还与延后
- 偿还 TD-0004（cool-admin 数据权限未内化）：数据范围套已等价内化。
- 延后 TD-0005：codegen/日志完整 UI/GSAP 可视化/全页面 parity/写 CRUD。早上如实报告达标范围 vs 剩余债。

## 8. 退出
重实现成果长期资产，多套并存按配置装配；保修至 2027-01-21（owner 责任期非资产寿命）；只有明确判定无价值下线才改 retired。vendor 快照验收后删（Git 留痕）。

## 9. 教学钉格
数据范围判据（scope-as-criterion）：把「能看哪些行」凝成一个可传递的纯判据对象，查询/过滤共用，替代 thread-local 隐式上下文。超管按 role_code：身份判定锚定稳定编码而非易变 label。