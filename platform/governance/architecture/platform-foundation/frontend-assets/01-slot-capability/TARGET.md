# 目标完成态

> 本文件只写目标效果与可观察完成态；现状差距与代码定位归 [IMPLEMENTATION.md](IMPLEMENTATION.md)，边界论证归 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 目标效果

1. 产品侧只按槽位声明「我要保住哪些能力」，不指定落在哪；外壳侧只声明容器与允许的槽位，不另立语义。槽位往哪放、长成什么样由平台求值。
2. 槽位字典是唯一事实源：对外类型、JSON Schema、文档清单、测试夹具都由字典派生或被一致性门禁比对，不再手工双写。
3. 能力要求链路进入生产求值：应用声明的 `requires` 进入候选过滤，未兑现且未授权的形态不得被选中；能力缺口是可阻断诊断，不只是 info 提示。
4. 两套「能力」互不冒充：UI 交互能力（`interaction.*`）归 shell-slots；通用 DDD 能力契约（类型/操作/事件/状态模型/一致性套件）归 capability-contract，二者无引用关系。

## 可观察完成态

- 产品模块注册的槽位 id 在编译期或静态门禁即被拒在封闭枚举之外；自造 id 不会等到运行装配才暴露。
- `contract.d.ts`、JSON Schema、`src/index.ts` 字典三处槽位集合逐字一致；跑一致性检查无漂移报错。
- 换外壳或窄档降级时，被丢掉的交互能力（如多级导航、多选、多开页签）在诊断中可定位、可阻断；`capability-uncovered` 不再只是 info。
- `capability-contract` 已进登记表，或在层文档中明确退出本层归属；不允许以「未登记」状态被消费侧解析。
- 本层 [ACCEPTANCE.md](ACCEPTANCE.md) 每条都可执行并有可观察结果，机检项已接进 `check-*`。
