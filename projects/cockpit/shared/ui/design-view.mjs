// 设计资产（原 ComponentCenterPage 结构转译）：总览 / 分组页 / 配方目录 / 组件详情基础版。
import { h } from '#a01';
import { ico, pageShell, badge, btn, t } from './kit.mjs';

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
          h('h2', { id: `hs-cc-group-${g.id}`, class: 'hs-heading-2 hs-cc-group-title' }, [ico(g.icon, 'sm', 'tertiary'), g.title]),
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
          h('h2', { id: 'hs-cc-group-recipes', class: 'hs-heading-2 hs-cc-group-title' }, [ico('layers', 'sm', 'tertiary'), '组合配方']),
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

  return h('div', { class: 'hs-dash-fragment' }, [
    pageShell({
      title: group ? group.title : '组件中心',
      desc: group ? group.blurb : '设计资产里的界面零件。按你要做的事分组，点开就能看到真实长相与交互；还没接入页面的组件，也能先看清它接入后的样子。',
      actions: [h('span', { class: 'hs-badge', 'data-tone': 'neutral' }, countText)],
      children: [
        h('div', { class: 'hs-cc-toolbar' }, h('span', { class: 'hs-input hs-cc-search', 'data-size': 'md' }, [
          ico('search', 'sm', 'tertiary'),
          h('input', { class: 'hs-input-el', placeholder: group ? `在${group.title}中搜索组件…` : '搜索组件：表格、录入、弹窗…', 'aria-label': '搜索组件', 'data-cc-search': '1' }),
        ])),
        h('div', { class: 'hs-cc-groups', 'data-cc-groups': '1' }, sections),
        h('div', { class: 'hs-empty', 'data-cc-empty': '1', hidden: true }, [ico('search', 'lg', 'tertiary'), h('div', { class: 'hs-empty-title' }, '没有匹配的组件'), h('div', { class: 'hs-empty-desc' }, '换个关键词试试，比如「表格」「录入」「弹窗」。'), btn('清空搜索', { size: 'sm', attrs: { 'data-cc-clear': '1' } })]),
        recipesBlock,
      ],
    }),
  ]);
}

function card(c, groupId) {
  const hay = [c.zh, c.name, c.summary, ...(c.useCases || []), ...(c.aliases || [])].join(' ').toLowerCase();
  return h('a', { class: 'hs-cc-card', href: `${base}/${groupId}?component=${encodeURIComponent(c.name)}`, 'data-search': hay }, [
    h('span', { class: 'hs-cc-card-top' }, [
      h('span', { class: 'hs-cc-card-title' }, c.zh),
      ico('chevron-right', 'sm', 'tertiary', 'hs-cc-card-arrow'),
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
  return h('div', { class: 'hs-dash-fragment' }, [
    pageShell({
      title: '组合配方',
      desc: '常见页面范式，把基层组件拼成可直接用的组合。',
      actions: [h('span', { class: 'hs-badge', 'data-tone': 'neutral' }, `${recipes.length} 个配方`)],
      children: [
        h('div', { class: 'hs-cc-toolbar' }, h('span', { class: 'hs-input hs-cc-search', 'data-size': 'md' }, [
          ico('search', 'sm', 'tertiary'),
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
                h('span', { class: 'hs-cc-card-top' }, [h('span', { class: 'hs-cc-card-title' }, r.title), ico('chevron-right', 'sm', 'tertiary', 'hs-cc-card-arrow')]),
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
        h('div', { class: 'hs-empty', 'data-cc-empty': '1', hidden: true }, [ico('search', 'lg', 'tertiary'), h('div', { class: 'hs-empty-title' }, '没有匹配的配方'), btn('清空搜索', { size: 'sm', attrs: { 'data-cc-clear': '1' } })]),
      ],
    }),
  ]);
}

function renderDetail(ctx, data, group, name) {
  const c = (data.components || []).find((x) => x.name === name);
  if (!c) return renderDesignPage(ctx, group.id);
  const back = btn(`返回${group.title}`, { variant: 'ghost', href: `${base}/${group.id}`, icon: 'arrow-left' });
  const block = (title, body) => h('section', { class: 'hs-dash-card' }, [h('h2', { class: 'hs-dash-card-title' }, title), body]);
  return h('div', { class: 'hs-dash-fragment' }, [
    pageShell({
      title: `${c.zh} · ${c.name}`,
      desc: c.summary,
      actions: [h('span', { class: 'hs-badge', 'data-tone': 'brand' }, engineOf(c.name)), back],
      children: [
        block('用法', h('dl', { class: 'hs-dash-kv' }, [
          h('dt', {}, '适合'), h('dd', {}, (c.useCases || []).join(' / ') || '—'),
          h('dt', {}, '不要用于'), h('dd', {}, c.notFor || '—'),
          h('dt', {}, '注意'), h('dd', {}, c.caveat || '—'),
          h('dt', {}, '绑定实现'), h('dd', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, c.binding || '—'),
        ])),
        (c.examples || []).length ? block('示例', h('div', { class: 'hs-stack is-column is-gap-3' }, c.examples.map((ex) => h('div', {}, [
          h('div', { class: 'hs-text', 'data-variant': 'label', 'data-tone': 'secondary' }, ex.title),
          h('pre', { class: 'hs-code-block' }, h('code', {}, ex.code)),
        ])))) : null,
      ],
    }),
  ]);
}
