// 设计资产（原 ComponentCenterPage 结构转译）：总览 / 分组页 / 配方目录 / 组件详情基础版。
import { view as appShellView } from '#platform/app-shell';
const { h } = appShellView;
import { iconSvg, pageModel, badge, btn, toText, field, selectField, managedTable } from './kit.mjs';

const ARK = new Set(['checkbox', 'dialog', 'field', 'menu', 'pagination', 'select', 'sheet', 'switch', 'tabs', 'toast', 'tree']);
const engineOf = (name) => (ARK.has(name) ? 'Ark UI 引擎' : (name === 'icon' ? 'Lucide 图标' : '原生语义'));
const base = '/cockpit/business/design-assets';

export function renderDesignPage(ctx, groupId = null) {
  const data = ctx.db.list('design-assets')[0] || {};
  const groups = data.groups || [];
  const comps = data.components || [];
  const recipes = data.recipes || [];
  const group = groups.find((g) => g.id === groupId) || null;

  if (groupId === 'recipes') return renderRecipes(ctx, data);
  const componentName = String(ctx.query.component || '');
  if (group && componentName) return renderDetail(ctx, data, group, componentName);

  const scope = group ? [group] : groups;
  const total = group ? group.items.length : comps.length;
  const countText = group ? `${total} 个组件` : `${total} 个组件 · ${groups.length} 组 · ${recipes.length} 个配方`;

  const sections = scope.map((g) => {
    const items = g.items.map((it) => comps.find((c) => c.name === it.name)).filter(Boolean);
    return h('section', { class: 'hs-cc-group', 'aria-labelledby': group ? undefined : `hs-cc-group-${g.id}` }, [
      group ? null : h('div', { class: 'hs-cc-group-head' }, [
        h('div', { class: 'hs-cc-group-titles' }, [
          h('h2', { id: `hs-cc-group-${g.id}`, class: 'hs-heading-2 hs-cc-group-title' }, [iconSvg(g.icon, 'sm', 'tertiary'), g.title]),
          h('p', { class: 'hs-cc-group-blurb' }, g.blurb),
        ]),
        h('div', { class: 'hs-cc-group-actions' }, [
          h('span', { class: 'hs-cc-group-count' }, `${items.length} 个`),
          btn('查看分组', { variant: 'ghost', size: 'sm', href: `${base}/${g.id}`, icon: 'arrow-right' }),
        ]),
      ]),
      h('div', { class: 'hs-cc-grid' }, items.map((c) => card(c, g.id))),
    ]);
  });

  const recipesBlock = (!group) ? h('div', { class: 'hs-cc-groups' }, h('section', { 'aria-labelledby': 'hs-cc-group-recipes' }, [
    h('div', { class: 'hs-stack is-column is-gap-4' }, [
      h('div', { class: 'hs-cc-group-head' }, [
        h('div', { class: 'hs-cc-group-titles' }, [
          h('h2', { id: 'hs-cc-group-recipes', class: 'hs-heading-2 hs-cc-group-title' }, [iconSvg('layers', 'sm', 'tertiary'), '组合配方']),
          h('p', { class: 'hs-cc-group-blurb' }, '常见页面范式，把基层组件拼成可直接用的组合。'),
        ]),
        h('div', { class: 'hs-cc-group-actions' }, [
          h('span', { class: 'hs-cc-group-count' }, `${recipes.length} 个配方`),
          btn('查看配方', { variant: 'ghost', size: 'sm', href: `${base}/recipes`, icon: 'arrow-right' }),
        ]),
      ]),
      h('div', { class: 'hs-cc-grid' }, (data.recipeCategories || []).map((cat) => {
        const items = recipes.filter((r) => r.category === cat.id);
        return h('div', { class: 'hs-surface hs-cc-recipe-cat', 'data-variant': 'outline', 'data-padding': 'md' }, h('div', { class: 'hs-stack is-column is-gap-2' }, [
          h('span', { class: 'hs-cc-card-top' }, [h('span', { class: 'hs-cc-card-title' }, cat.title), h('span', { class: 'hs-cc-engine' }, `${items.length} 个`)]),
          h('span', { class: 'hs-cc-card-desc' }, cat.blurb),
          h('span', { class: 'hs-cc-chips' }, [
            ...items.slice(0, 4).map((r) => badge(r.title, 'neutral')),
            items.length > 4 ? badge(`+${items.length - 4}`, 'neutral') : null,
          ]),
        ]));
      })),
    ]),
  ])) : null;

  return pageModel(ctx, {
      title: group ? group.title : '组件中心',
      desc: group ? group.blurb : '设计资产里的界面零件。按你要做的事分组，点开就能看到真实长相与交互；还没接入页面的组件，也能先看清它接入后的样子。',
      actions: [h('span', { class: 'hs-badge', 'data-tone': 'neutral' }, countText)],
      children: [
        h('div', { class: 'hs-cc-toolbar' }, h('span', { class: 'hs-input hs-cc-search', 'data-size': 'md' }, [
          iconSvg('search', 'sm', 'tertiary'),
          h('input', { class: 'hs-input-el', placeholder: group ? `在${group.title}中搜索组件…` : '搜索组件：表格、录入、弹窗…', 'aria-label': '搜索组件', 'data-cc-search': '1' }),
        ])),
        h('div', { class: 'hs-cc-groups', 'data-cc-groups': '1' }, sections),
        h('div', { class: 'hs-empty', 'data-cc-empty': '1', hidden: true }, [iconSvg('search', 'lg', 'tertiary'), h('div', { class: 'hs-empty-title' }, '没有匹配的组件'), h('div', { class: 'hs-empty-desc' }, '换个关键词试试，比如「表格」「录入」「弹窗」。'), btn('清空搜索', { size: 'sm', attrs: { 'data-cc-clear': '1' } })]),
        recipesBlock,
      ],
  });
}

function card(c, groupId) {
  const hay = [c.zh, c.name, c.summary, ...(c.useCases || []), ...(c.aliases || [])].join(' ').toLowerCase();
  return h('a', { class: 'hs-cc-card', href: `${base}/${groupId}?component=${encodeURIComponent(c.name)}`, 'data-search': hay }, [
    h('span', { class: 'hs-cc-card-top' }, [
      h('span', { class: 'hs-cc-card-title' }, c.zh),
      iconSvg('chevron-right', 'sm', 'tertiary', 'hs-cc-card-arrow'),
    ]),
    h('span', { class: 'hs-cc-card-name' }, c.name),
    h('span', { class: 'hs-cc-card-desc' }, c.summary),
    h('span', { class: 'hs-cc-card-foot' }, [
      h('span', { class: 'hs-cc-card-uses' }, (c.useCases || []).slice(0, 2).join(' · ')),
      h('span', { class: 'hs-cc-engine' }, engineOf(c.name)),
    ]),
  ]);
}

function renderRecipes(ctx, data) {
  const recipes = data.recipes || [];
  const groups = data.recipeCategories || [];
  return pageModel(ctx, {
      title: '组合配方',
      desc: '常见页面范式，把基层组件拼成可直接用的组合。',
      actions: [h('span', { class: 'hs-badge', 'data-tone': 'neutral' }, `${recipes.length} 个配方`)],
      children: [
        h('div', { class: 'hs-cc-toolbar' }, h('span', { class: 'hs-input hs-cc-search', 'data-size': 'md' }, [
          iconSvg('search', 'sm', 'tertiary'),
          h('input', { class: 'hs-input-el', placeholder: '搜索配方：表格、弹层、页面…', 'aria-label': '搜索配方', 'data-cc-search': '1' }),
        ])),
        h('div', { class: 'hs-cc-groups', 'data-cc-groups': '1' }, groups.map((cat) => {
          const items = recipes.filter((r) => r.category === cat.id);
          return h('section', { class: 'hs-cc-group' }, [
            h('div', { class: 'hs-cc-group-head' }, [
              h('div', { class: 'hs-cc-group-titles' }, [h('h2', { class: 'hs-heading-2 hs-cc-group-title' }, cat.title), h('p', { class: 'hs-cc-group-blurb' }, cat.blurb)]),
              h('div', { class: 'hs-cc-group-actions' }, h('span', { class: 'hs-cc-group-count' }, `${items.length} 个配方`)),
            ]),
            h('div', { class: 'hs-cc-grid' }, items.map((r) => {
              const hay = [r.title, r.name, r.summary, r.note, ...(r.useCases || []), ...(r.composition || [])].join(' ').toLowerCase();
              return h('div', { class: 'hs-cc-card', 'data-search': hay }, [
                h('span', { class: 'hs-cc-card-top' }, [h('span', { class: 'hs-cc-card-title' }, r.title), iconSvg('chevron-right', 'sm', 'tertiary', 'hs-cc-card-arrow')]),
                h('span', { class: 'hs-cc-card-name' }, r.name),
                h('span', { class: 'hs-cc-card-desc' }, r.summary),
                h('span', { class: 'hs-cc-card-foot' }, [
                  h('span', { class: 'hs-cc-card-uses' }, (r.composition || []).slice(0, 3).join(' · ')),
                  badge(`${(r.composition || []).length} 个件`, 'brand'),
                ]),
              ]);
            })),
          ]);
        })),
        h('div', { class: 'hs-empty', 'data-cc-empty': '1', hidden: true }, [iconSvg('search', 'lg', 'tertiary'), h('div', { class: 'hs-empty-title' }, '没有匹配的配方'), btn('清空搜索', { size: 'sm', attrs: { 'data-cc-clear': '1' } })]),
      ],
  });
}

function previewStage(c) {
  const n = c.name;
  if (n === 'button') return h('div', { class: 'hs-stack is-row is-gap-3 is-align-center is-wrap' }, [
    btn('主按钮', { variant: 'primary', size: 'md' }), btn('次按钮', { variant: 'secondary', size: 'md' }), btn('幽灵按钮', { variant: 'ghost', size: 'md' }),
    btn('禁用', { variant: 'secondary', size: 'md', attrs: { disabled: true } }),
  ]);
  if (n === 'badge') return h('div', { class: 'hs-stack is-row is-gap-2 is-align-center is-wrap' }, [
    badge('进行中', 'brand'), badge('已完成', 'success'), badge('待处理', 'warn'), badge('异常', 'danger'), badge('默认', 'neutral'),
  ]);
  if (n === 'text') return h('div', { class: 'hs-stack is-column is-gap-2' }, [
    h('div', { class: 'hs-heading-1' }, '标题正文'), h('div', { class: 'hs-heading-2' }, '二级标题'), h('p', {}, '这是一段正文文本，用于展示排版层级与行距。'),
    h('span', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, '辅助说明文字'),
  ]);
  if (n === 'icon') return h('div', { class: 'hs-stack is-row is-gap-4 is-align-center is-wrap' }, ['search', 'edit', 'folder', 'file', 'settings', 'lock', 'bell', 'layers'].map((x) => iconSvg(x, 'lg', 'secondary')));
  if (n === 'input') return h('div', { style: 'max-width:320px;width:100%' }, field({ label: '单行输入', name: 'demo-input', placeholder: '输入内容…' }));
  if (n === 'select') return h('div', { style: 'max-width:320px;width:100%' }, selectField({ label: '下拉选择', name: 'demo-select', value: 'a', options: [{ value: 'a', label: '选项 A' }, { value: 'b', label: '选项 B' }] }));
  if (n === 'field') return h('div', { style: 'max-width:360px;width:100%' }, field({ label: '表单字段', name: 'demo-field', placeholder: '帮助说明会显示在这里', help: '这是表单字段的辅助说明。' }));
  if (n === 'checkbox' || n === 'switch') return h('div', { class: 'hs-stack is-row is-gap-4 is-align-center' }, [
    h('label', { style: 'display:inline-flex;gap:8px;align-items:center' }, [h('input', { type: n === 'checkbox' ? 'checkbox' : 'checkbox' }), n === 'checkbox' ? '复选选项' : '开关状态']),
    h('span', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, n === 'checkbox' ? '勾选后生效' : '启用 / 停用'),
  ]);
  if (n === 'alert') return h('div', { class: 'hs-stack is-column is-gap-2' }, [
    h('div', { class: 'hs-alert', 'data-tone': 'info' }, '提示：这是一条信息提示。'),
    h('div', { class: 'hs-alert', 'data-tone': 'success' }, '成功：操作已完成。'),
    h('div', { class: 'hs-alert', 'data-tone': 'danger' }, '错误：请检查必填项。'),
  ]);
  if (n === 'progress') return h('div', { class: 'hs-stack is-column is-gap-3', style: 'max-width:360px' }, [
    h('div', { class: 'hs-progress' }, h('div', { class: 'hs-progress-bar', style: 'width:64%' })),
    h('span', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, '64%'),
  ]);
  if (n === 'skeleton') return h('div', { class: 'hs-stack is-column is-gap-2', style: 'width:100%;max-width:420px' }, [1, 2, 3].map(() => h('div', { class: 'hs-skeleton', style: 'height:14px;width:100%' })));
  if (n === 'table') return managedTable({
    id: 'demo-table', pageSize: 2, minWidth: 520, showSearch: false,
    rows: [{ name: '伟星 PPR 管', stock: '120', state: '在库' }, { name: '日丰 PPR 管', stock: '80', state: '在库' }, { name: '联塑 PVC 管', stock: '64', state: '在库' }],
    columns: [{ key: 'name', title: '品名', widthPx: 180 }, { key: 'stock', title: '库存', widthPx: 100 }, { key: 'state', title: '状态', render: (r) => badge(r.state, 'success') }],
    rowKey: (r) => r.name, toolbarActions: [btn('新建', { variant: 'primary', size: 'sm', icon: 'plus' })],
  });
  if (n === 'empty') return h('div', { class: 'hs-empty' }, [iconSvg('folder', 'lg', 'tertiary'), h('div', { class: 'hs-empty-title' }, '还没有数据'), h('div', { class: 'hs-empty-desc' }, '点击右上角按钮创建第一条记录。')]);
  if (n === 'codeview') return h('pre', { class: 'hs-help-code' }, h('code', {}, '{\n  "name": "示例数据",\n  "status": "ok"\n}'));
  const ex = (c.examples || [])[0];
  return ex ? h('pre', { class: 'hs-help-code' }, h('code', {}, ex.code)) : h('div', { class: 'hs-empty-desc' }, c.summary || '暂无预览');
}

function renderDetail(ctx, data, group, name) {
  const c = (data.components || []).find((x) => x.name === name);
  if (!c) return renderDesignPage(ctx, group.id);
  const props = (data.api || {})[name] || [];
  const back = btn('返回' + group.title, { variant: 'ghost', href: `${base}/${group.id}`, icon: 'arrow-left' });

  const tabs = h('div', { class: 'hs-tabs hs-view-bar-tabs' }, h('div', { class: 'hs-tabs-list', role: 'tablist' }, [
    h('button', { type: 'button', role: 'tab', class: 'hs-tabs-trigger', 'data-selected': '1', 'aria-selected': 'true', 'data-detail-tab': 'scene' }, '场景预览'),
    h('button', { type: 'button', role: 'tab', class: 'hs-tabs-trigger', 'data-detail-tab': 'usage', 'aria-selected': 'false' }, '用法'),
    h('button', { type: 'button', role: 'tab', class: 'hs-tabs-trigger', 'data-detail-tab': 'props', 'aria-selected': 'false' }, '属性'),
    h('button', { type: 'button', role: 'tab', class: 'hs-tabs-trigger', 'data-detail-tab': 'design', 'aria-selected': 'false' }, '设计'),
  ]));

  const facts = h('div', { class: 'hs-cc-facts' }, [
    h('div', { class: 'hs-cc-fact' }, [
      h('span', { class: 'hs-cc-fact-label' }, '适用场景'),
      h('div', { class: 'hs-cc-chips' }, (c.useCases || []).map((u) => badge(u, 'neutral'))),
    ]),
    h('div', { class: 'hs-cc-fact' }, [h('span', { class: 'hs-cc-fact-label' }, '不适用'), h('div', { class: 'hs-cc-fact-text' }, c.notFor || '—')]),
    h('div', { class: 'hs-cc-fact' }, [h('span', { class: 'hs-cc-fact-label' }, '使用提醒'), h('div', { class: 'hs-cc-fact-text' }, c.caveat || '—')]),
  ]);

  const scene = h('div', { 'data-detail-panel': 'scene' }, [
    h('div', { class: 'hs-cc-preview' }, [
      h('div', { class: 'hs-cc-scenarios' }, h('button', { type: 'button', class: 'hs-cc-scenario', 'aria-pressed': 'true' }, '默认场景')),
      h('div', { class: 'hs-cc-stage' }, previewStage(c)),
    ]),
    (c.examples || []).length ? h('section', { class: 'hs-dash-card' }, [
      h('h2', { class: 'hs-dash-card-title' }, '示例代码'),
      ...c.examples.map((ex) => h('div', {}, [h('div', { class: 'hs-text', 'data-variant': 'label', 'data-tone': 'secondary' }, ex.title), h('pre', { class: 'hs-help-code' }, h('code', {}, ex.code))])),
    ]) : null,
  ]);

  const usage = h('div', { 'data-detail-panel': 'usage', hidden: true }, [
    h('section', { class: 'hs-dash-card' }, [
      h('h2', { class: 'hs-dash-card-title' }, '用法'),
      h('dl', { class: 'hs-dash-kv' }, [
        h('dt', {}, '适合'), h('dd', {}, (c.useCases || []).join(' / ') || '—'),
        h('dt', {}, '不要用于'), h('dd', {}, c.notFor || '—'),
        h('dt', {}, '注意'), h('dd', {}, c.caveat || '—'),
        h('dt', {}, '归属'), h('dd', {}, `${group.title} · ${c.category}`),
      ]),
    ]),
    (c.examples || []).length ? h('section', { class: 'hs-dash-card' }, [
      h('h2', { class: 'hs-dash-card-title' }, '示例'),
      ...c.examples.map((ex) => h('div', {}, [h('div', { class: 'hs-text', 'data-variant': 'label', 'data-tone': 'secondary' }, ex.title), h('pre', { class: 'hs-help-code' }, h('code', {}, ex.code))])),
    ]) : null,
  ]);

  const propsPanel = h('div', { 'data-detail-panel': 'props', hidden: true }, h('section', { class: 'hs-dash-card' }, [
    h('h2', { class: 'hs-dash-card-title' }, `属性 · ${props.length} 项`),
    props.length ? h('div', { class: 'hs-cc-prop-list' }, props.map((p) => h('div', { class: 'hs-cc-prop' }, [
      h('span', { class: 'hs-cc-prop-name' }, p.name),
      h('div', { class: 'hs-cc-prop-body' }, [h('div', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'secondary' }, p.description || '—'), h('div', { class: 'hs-cc-prop-meta' }, `${p.type}${p.default ? ` · 默认 ${p.default}` : ''}`)]),
    ]))) : h('div', { class: 'hs-empty-desc' }, '该组件暂无属性说明。'),
  ]));

  const design = h('div', { 'data-detail-panel': 'design', hidden: true }, h('section', { class: 'hs-dash-card' }, [
    h('h2', { class: 'hs-dash-card-title' }, '设计说明'),
    h('dl', { class: 'hs-dash-kv' }, [
      h('dt', {}, '行为引擎'), h('dd', {}, engineOf(c.name)),
      h('dt', {}, '所属分组'), h('dd', {}, `${group.title}（${group.id}）`),
      h('dt', {}, '实现绑定'), h('dd', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, c.binding || '—'),
    ]),
  ]));

  return pageModel(ctx, {
    title: `${c.zh} ${c.name}`,
    desc: c.summary,
    actions: [h('span', { class: 'hs-badge', 'data-tone': 'brand' }, engineOf(c.name)), back],
    children: h('div', { class: 'hs-stack is-column is-gap-4' }, [tabs, facts, scene, usage, propsPanel, design]),
  });
}
