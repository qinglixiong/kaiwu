# 已退役：方法层已整体换成 pstack

> 状态：**retired**（2026-12-29）。本文件原为 KAES 方法主手册（任务分级 D/T、角色调用、工作循环、授权门、治理机制准入）。方法层 owner 已移交，**本文件内容不再有效，不要再按它执行，也不要引用它的条款。**

## 现在的方法层

| 用途 | 位置 |
|---|---|
| 唯一入口（进门四道、22 本剧本索引、24 条原则索引、交付格式） | [`platform/method/kaiwu-mode/SKILL.md`](../../method/kaiwu-mode/SKILL.md) |
| 方法本体（原样引入，不修改） | `platform/method/pstack/` |
| 上游版本、许可与升级步骤 | `platform/method/pstack/UPSTREAM.md` |
| 环境映射（Cursor → 本仓库 / 单模型 / 验证工具） | [`platform/method/ADAPTER.md`](../../method/ADAPTER.md) |

## 为什么退役

原手册用文本定义「任务怎么分级、谁来做、按什么循环、什么时候能动手」。这类内容属于可执行的作业剧本，已由 pstack 的 22 本 playbook、24 条原则和 `worker.md` 授权协议完整覆盖，并改为每次开工强制加载。保留两套并行的方法定义会制造第二个事实源。

## 历史追溯

```bash
git log -- platform/governance/workflows/AI研发流程.md
git show <commit>:platform/governance/workflows/AI研发流程.md
```
