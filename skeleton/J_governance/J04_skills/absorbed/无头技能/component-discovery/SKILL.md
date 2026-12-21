---
name: component-discovery
description: 需要选组件、查组件、判断某个交互该用哪个现有件时使用；按需求/同义词检索 foundation/frontends/web/react/ui/registry.json，返回组件、变体、限制与接入位置。
---

# 组件发现

## 什么时候用

- 用户描述一个页面需求，需要判断用哪个现有组件。
- 要给页面加弹窗、提示、表格、表单、菜单、空态等交互。
- 不确定该新建组件还是复用现有组件。

## 唯一入口

先查注册表，不凭记忆：

```bash
node foundation/tools/find-component.mjs recommend "删除前需要确认"
node foundation/tools/find-component.mjs recommend "提交成功后提示" --limit 3
node foundation/tools/find-component.mjs search "表格 分页"
node foundation/tools/find-component.mjs show dialog
node foundation/tools/find-component.mjs list
```

索引来源：`foundation/frontends/web/react/ui/registry.json`，由 `foundation/tools/discovery.seed.json` 与组件契约生成。

## 选择规则

1. 先按用户任务查，不先按分类查；分类只是标签。
2. 返回 1–3 个匹配，说明为什么匹配、适用变体、明确限制。
3. `notFor` 命中时换件，不硬塞。
4. 没有匹配才考虑新组件；新组件先走 `node foundation/tools/find-component.mjs recommend "用途词"` 并存证。
5. 不编造兼容性、性能或不存在的能力；理由必须来自索引。

## 输出

给用户时用：

```text
用 Dialog 的「确认框」变体；Toast 只适合短暂反馈，不适合需要用户确认的场景。
```

同时给出 `binding` 与 `specPath`，让后续实现能直接落到现有组件与契约上。
