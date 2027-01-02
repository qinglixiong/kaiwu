# 结构与职责边界

> 本文件只写结构、职责边界与「不得」清单；契约字段与缺口归 [CONTRACTS.md](CONTRACTS.md)，磁盘现状归 [IMPLEMENTATION.md](IMPLEMENTATION.md)。

## 一、资产分组

- **组件包**：`platform/frontend/components/<id>/`，一个包对应一个不带业务语义的基础控件；11 个包的清单见 [README.md](README.md)。
- **纯刻度原语**：`platform/frontend/primitives/base-primitives/`，只提供面板/按钮底座/标准行三份 CSS 刻度，不定义组件 API，也不被页面动作按钮复用。

## 二、包内结构（无头核心 + 薄绑定）

| 部分 | 职责 |
|---|---|
| `contract.d.ts` | 对外类型面：props、状态、事件、宿主绑定 API 接口、VNode 形状；包间只从这里与 `index.ts` 消费 |
| `index.ts` | 唯一公开入口：导出组件工厂、控制器/选择器、绑定工厂与类型，不暴露 `src/` 内部 |
| `src/` | 无头核心：纯 reducer/controller/behavior、视图节点构造；`src/bindings/{react,vue}.ts` 为框架薄绑定 |
| `appearance/` | `look.css` 外观样式与身份/解剖结构声明；本地组件变量回绑语义令牌 |
| `views/<id>.json` | 活样例预览声明（端/视口/场景），由预览宿主用官方绑定渲染 |
| `tests/` | 契约面、状态机、无障碍、宿主绑定与可移植性用例；另有 `components/tests/` 共享皮肤测试 |

## 三、依赖边界

- 运行时底座：组件包依赖 `view-runtime`、`view-bindings`；浮层触发类组件（`select`、`tabs`、`cascade-dropdown`）另消费 `trigger-contract` 的触发状态机。
- 组件间依赖只沿声明边：`cascade-dropdown` 依赖 `cascade-nav` 与 `tabs`；其余包不互引。
- 令牌方向单向：组件消费 04 层语义令牌与组件档令牌，不反向定义颜色角色；主题缺席时默认外观仍可用。
- 上层消费：外壳槽位与应用客户端经公开入口装配组件；06 Interaction 的键盘/焦点/浮层机制、07 Responsive & A11y 的断点与无障碍基线挂在本层资产上验收，不另立组件目录。

## 四、「不得」清单

1. 无头核心不得直接依赖 DOM、框架全局状态、业务 API 或供应商 SDK；宿主差异只能进 `src/bindings/`。
2. 绑定层不得复制状态机、props 校验或视觉契约；框架运行时属消费方依赖，不进无头核心。
3. 包间不得 import 另一包的 `src/`；公开面只有 `index.ts` 与 `contract.d.ts`。
4. 组件不得自造颜色角色或颜色字面量；结构尺寸不得借用别的组件的档位。
5. 主题切换不得改变状态机、事件语义或业务行为；外观差异只能经令牌映射。
6. 组件不得自造触控目标下限；触发件尺寸归组件级令牌，不低于平台基线。
7. `base-primitives` 不得充当页面按钮标准；页面动作按钮的唯一 owner 是组件包 `button`。
