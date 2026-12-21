无头后端离线适配器（headless-shell foundation/backends，MIT）

- 落点：本目录 无头后端/ 原样保真，共 11 适配器包：
  - memory / local / sql / sqlite / postgres / turso → E04 持久化
  - kv → E03 缓存
  - remote（wire 协议）→ F02 RPC
  - betterauth → F04 认证
  - mail（zeptomail）→ F06 通知
  - factory.ts / adapters（装配）→ C05 组合根
- 改写为 .mjs 并接线后移出 absorbed；映射见 example/absorb-headless/迁移账本.json。
