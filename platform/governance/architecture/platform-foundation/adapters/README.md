# 适配器（adapters）

导航：[平台基础建设域总索引](../README.md)。

本轮只建 README：职责与依赖，未展开设计与验收。

## 职责

把后端存储、部署、宿主能力、外壳呈现四个外部侧隔离成并列适配器位；每个适配器实现对应公开契约，不定义或改写端口语义。

## 四类位与现状

- 后端存储适配器：[`platform/backend/adapters`](../../../../backend/adapters)，现役 `file-store`、`sqlite-store`、`web-store`，实现 [storage-port](../../../../public/contracts/storage-port/) 契约。
- 部署适配器：[`platform/public/deploy-adapters`](../../../../public/deploy-adapters)，现役 `deploy-adapter-cloudflare`、`deploy-adapter-node-host`。
- 宿主运行时契约：[`platform/public/contracts/host-capability`](../../../../public/contracts/host-capability/)，承载宿主能力键、注册表与实现锚点。
- 外壳适配器：[`platform/app/shell-adapters`](../../../../app/shell-adapters)，`iframe`、`native`、`web-component`。

## 位规则

新增一套实现＝并列同级目录＋登记表一行＋`available`/`reserved` 状态；保留位被选中时当场抛错，不静默降级。适配器之间不互相 import，依赖方向只能是适配器 → 契约 port。

## 依赖

- 端口语义唯一 owner 在 [`platform/public/contracts`](../../../../public/contracts)；契约包不得反向依赖适配器。
- 后端适配器规则见 [`platform/backend/AGENTS.md`](../../../../backend/AGENTS.md)。

## 不做什么

- 不在适配器内定义端口接口、校验规则或共享纯逻辑；共享逻辑归契约 port 子模块。
- 不绑定单一存储、部署平台、宿主或外壳呈现。
