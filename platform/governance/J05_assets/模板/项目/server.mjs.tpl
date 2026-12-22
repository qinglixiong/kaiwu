// {{projectTitle}} · 项目服务端（脚手架示例动作；权限走 D09 分区策略，契约见 docs/contracts/）
export default {
  seed: {
    items: [{ id: 'item-1', name: '示例条目' }],
  },
  actions: {
    'items.list': {
      require: ['view', 'business'],
      run({ ctx }) {
        ctx.require('view', 'business');
        return { rows: ctx.db.list('items') };
      },
    },
  },
};
