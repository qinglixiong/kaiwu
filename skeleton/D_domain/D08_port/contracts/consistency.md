# 跨源一致性契约（D08 端口 · UnitOfWork / Outbox / Saga / 缓存一致性）

状态：冻结（Wave 0+ 治理拍板；来源 Richardson microservices.io / Azure / AWS / Redis / Debezium）
一句话：多源并存时，业务行与事件同事务落地、至少一次投递、补偿可回滚、缓存写后失效；禁止 dual-write。

## 接口面
- `UnitOfWork`：把一组读写包进同一本地事务（单 store 内）；`work(tx): Promise<R>`，抛错回滚。
- `Outbox`：业务行与 outbox 行在同一本地事务写入；`relay` 读 outbox 投递到消息总线，至少一次。
- `Saga`：跨 store/服务长事务=一串已提交本地事务＋补偿；步骤分类 compensatable / retriable / pivot（枢轴前必须可补偿）。
- 缓存一致性：cache-aside（读：缓存命中直返，miss 回源并回填；写：先写库再失效缓存）＋ TTL ＋ stale-while-revalidate。

## 行为条款
- 禁 dual-write：不得"写库＋删缓存＋发事件"三笔独立写假装原子（@Transactional 只包数据库，缓存/消息不参与，崩溃即不一致）。事件经 Outbox 与业务行同事务，缓存经写后失效或 CDC。
- Outbox 投递至少一次，消费端必须幂等（H06 幂等键）；relay 崩溃重启重发，不丢事件。
- Saga 补偿必须永远成功（无"补偿的补偿"）；不可逆动作（发邮件）归类 pivot，其后步骤必须可重试。
- 缓存失效以写后失效为默认；TTL 兜底防永久脏；多实例竞争用版本号/失效广播（CDC 可选）。
- 跨源查询走 ReadModel（CQRS 读侧，由事件投影）或应用层组合，不做跨库 join。

## 限制
- 最终一致：读侧可能短暂滞后，业务须容忍或显式读主；强一致需求落单 store 事务内。
- Outbox 表归项目 schema；relay 进度可恢复；投递顺序按 streamId 键控。

## 不支持
- 跨库强一致分布式事务；恰好一次投递（以至少一次＋幂等达成等效）；补偿可失败。

## 实现
- 新实现落点：C03_transaction（UnitOfWork/Outbox/Saga 编排）、F01_message_bus（relay/总线）、H06_concurrency（幂等/锁）、E03_cache（cache-aside）、D05_event（领域事件）、E09_replication（CDC 可选）。Wave 1 先落 Outbox+cache-aside 最小闭环，Saga/CDC 业务触发再建（端口已冻，插适配器不返工）。