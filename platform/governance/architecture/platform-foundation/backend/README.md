# 后端（backend）

导航：[平台基础建设域总索引](../README.md)。

本轮只建 README：职责与依赖，未展开设计与验收。

## 职责

承载后端领域核心与 Ports：headless、runtime-agnostic，不依赖具体框架、数据库或供应商 SDK；数据库、身份、存储、网络、队列、云服务一律经适配器位接入。

## 现状与位置

- [`platform/backend`](../../../../backend/) 当前目录下仅有 [`adapters/`](../../../../backend/adapters/) 一个实现位；领域核心与非适配代码仓库暂无实现，只有位置预留。
- 存储端口语义不在本目录：见 [storage-port](../../../../public/contracts/storage-port/) 契约包。
- 适配器规则与 Node 内置模块边界见 [`platform/backend/AGENTS.md`](../../../../backend/AGENTS.md)。

## 依赖

- 公开契约包 [`platform/public/contracts`](../../../../public/contracts)；领域与契约代码保持 runtime-neutral。
- `node:*` 内置模块只允许出现在适配器，不进入领域核心。

## 不做什么

- 不引入框架、ORM、数据库驱动或云服务 SDK 到核心层。
- 不定义产品业务流程；业务归属独立产品仓库。
