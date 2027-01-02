import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  algorithmOfLayout,
  bindingsFor,
  createPartitionModel,
  declarationFor,
  featuresFor,
  partitionLayoutOf,
  regionTrackBudget,
  resolvePartitionGrid,
  resolvePartitionRegions,
  type PartitionLayout,
} from '../src/index.ts';
import { SHELL_SLOT_IDS, validateShellLayout } from '../../../../../public/contracts/shell-slots/src/index.ts';

/** 任何一个应用都必须有的 5 个槽位：主内容、品牌、账户、主导航、浮层容器。 */
const REQUIRED_SLOTS = ['main', 'brand', 'user-menu', 'primary-nav', 'overlay'] as const;

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');

/** 外壳目录下的算法文件：栅格与像素只在这里，`form.json` 不重复写。 */
function algorithmsOf(dir: string): unknown[] {
  const layoutsDir = path.join(dir, 'layouts');
  if (!existsSync(layoutsDir)) return [];
  return readdirSync(layoutsDir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => JSON.parse(readFileSync(path.join(layoutsDir, name), 'utf8')) as unknown);
}

/** 外壳声明文件的唯一事实源：直接读 `shells/forms/<id>/`，不在测试里另抄一份几何。 */
function formsOfImplementation(): PartitionLayout[] {
  return readdirSync(FORMS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(FORMS_DIR, entry.name))
    .filter((dir) => existsSync(path.join(dir, 'form.json')))
    .sort()
    .map((dir) => partitionLayoutOf(JSON.parse(readFileSync(path.join(dir, 'form.json'), 'utf8')) as unknown, algorithmsOf(dir)));
}

const SHELLS = formsOfImplementation();
const byId = (id: string): PartitionLayout => {
  const layout = SHELLS.find((item) => item.id === id);
  assert.ok(layout, `forms/ 里没有外壳 ${id}`);
  return layout;
};

/** 某套外壳里主导航落在哪个格子上、被定成了哪种形态。 */
function primaryNavOf(layout: PartitionLayout, algorithmId = layout.defaultLayout) {
  const model = createPartitionModel(layout, 'desktop', algorithmId);
  const cell = [...model.cells, ...model.drawers].find((item) => item.slots.some((slot) => slot.id === 'primary-nav'));
  const slot = cell?.slots.find((item) => item.id === 'primary-nav');
  return { presentation: slot?.presentation, regionId: cell?.regionId, mount: slot?.mount };
}

/** 只换算法的栅格、外壳一个字不动：这是「同一外壳新增一套算法」的最小写法。 */
function withAlgorithm(layout: PartitionLayout, id: string, columns: readonly unknown[]): PartitionLayout {
  const base = algorithmOfLayout(layout);
  return {
    ...layout,
    layouts: [...layout.layouts, { ...base, id, title: `测试算法 ${id}`, grid: { ...base.grid, columns: columns as never } }],
    // 落区跟着档走：新档只换宽度，落区照抄它继承的那一档（`extends` 的来源，没写就是默认档）。
    layoutSlots: { ...layout.layoutSlots, [id]: layout.layoutSlots[layout.defaultLayout] ?? {} },
    defaultLayout: id,
  };
}

describe('外壳承担的形态', () => {
  const BAND_REGIONS = new Set(['header', 'menu', 'toolbar', 'tabs', 'tabstrip', 'bottom', 'footer']);
  const COLUMN_REGIONS = new Set(['side', 'rail', 'panel']);

  /** 一条固定轨道对应哪个区：行看横带区、列看竖条区；同时命中两个就是跨行列的复合轨道，不判。 */
  function regionAt(areas: readonly string[], index: number, isRow: boolean): string | undefined {
    const tokens = isRow ? areas[index]!.split(/\s+/) : areas.map((row) => row.split(/\s+/)[index]!);
    const allowed = isRow ? BAND_REGIONS : COLUMN_REGIONS;
    const hits = new Set(tokens.filter((token) => allowed.has(token)));
    return hits.size === 1 ? [...hits][0] : undefined;
  }

  /** 有据的取值：每个数要么是成熟设计系统的实际值，要么是驾驶舱调好的实测值，出处见 README「尺寸取值」。 */
  const ALLOWED_PX: Readonly<Record<string, readonly number[]>> = {
    // 三端各算各的值：桌面是产品的原值，平板/手机是「同一部件在更窄的屏上真收窄到多少」。
    // 窄端多出来的 32 / 64 / 168 / 200 / 280 不是新部件，是同一部件的窄屏档（见 README「尺寸取值」）。
    header: [64, 56, 48, 44, 32],
    menu: [36, 32, 30],
    toolbar: [48, 40],
    tabs: [40, 36],
    tabstrip: [40, 36],
    side: [320, 300, 256, 240, 232, 208, 200, 192, 168, 64, 48],
    rail: [48],
    panel: [320, 300, 280, 256, 240, 208, 192],
    dock: [240, 192],
    bottom: [28, 24, 22],
    footer: [56, 32, 28, 24],
  };

  it('每套档都写得清自己的出处：真对标要给得出可点开的地址', () => {
    // 「对标某产品」不是形容词。说 spec（规范明文值）或 measured（产品里量出来的）就得给文档地址，
    // chosen（平台自定）要写清自定的是哪几个数——没有出处的档不许存在。
    for (const layout of SHELLS) {
      for (const algorithm of layout.layouts) {
        const source = (algorithm as { source?: { product?: string; kind?: string; basis?: string; url?: string } }).source;
        assert.ok(source !== undefined, `${layout.id}/${algorithm.id} 缺 source：说清这套尺寸出自哪里`);
        assert.ok(typeof source.product === 'string' && source.product.trim().length > 0, `${layout.id}/${algorithm.id} 的 source.product 不能为空`);
        assert.ok(['spec', 'measured', 'chosen'].includes(String(source.kind)), `${layout.id}/${algorithm.id} 的 source.kind 只能是 spec/measured/chosen，现在是 ${String(source.kind)}`);
        assert.ok(typeof source.basis === 'string' && source.basis.trim().length > 8, `${layout.id}/${algorithm.id} 的出处太含糊：${String(source.basis)}`);
        if (source.kind !== 'chosen') {
          assert.match(String(source.url ?? ''), /^https:\/\/.*\..+/, `${layout.id}/${algorithm.id} 自称 ${String(source.kind)}，就得给可点开的文档地址`);
        }
      }
    }
  });

  it('尺寸只有两种毛病：壳内同名两个值，或落不进有据的取值表', () => {
    // 不比较外壳之间的大小——一套外壳用哪套值是产品决定，驾驶舱调好的 48 就该留着。
    // 守的是两件更硬的事：同一套外壳的同一档里，一个名字只有一张脸；每个数都说得清出处。
    const insideShell = new Map<string, { px: number; where: string }>();
    for (const layout of SHELLS) {
      const labelOf = new Map(layout.regions.map((region) => [region.id, region.label]));
      for (const algorithm of layout.layouts) {
        const desktopTier = algorithm.id.endsWith('compact') ? '紧凑' : '常规';
        const views = [
          [desktopTier, algorithm.grid],
          ['平板', algorithm.tablet],
          ['手机', algorithm.mobile],
        ] as const;
        for (const [tier, grid] of views) {
          if (grid === undefined) continue;
          for (const isRow of [true, false]) {
            const list = isRow ? grid.rows : grid.columns;
            list.forEach((track, index) => {
              if (track.kind !== 'fixed') return;
              const region = regionAt(grid.areas, index, isRow);
              if (region === undefined) return;
              const label = labelOf.get(region) ?? region;
              const where = `${layout.id}/${algorithm.id}/${tier}`;
              const allowed = ALLOWED_PX[region];
              assert.ok(allowed !== undefined, `${where} 的「${label}」（${region}）没有登记取值，新部件先补 README「尺寸取值」`);
              assert.ok(allowed.includes(track.px), `${where} 的「${label}」写了 ${track.px}，不在有据取值 ${allowed.join('/')} 里`);
              // 同一个 `footer` 落两种带：状态带 28|24，底栏导航 56——按名字分开，不靠猜。
              if (region === 'footer' && track.px === 56) {
                const shown = new Set(algorithm.grid.areas.flatMap((row) => row.split(/\s+/)));
                assert.ok(shown.has('header') && !shown.has('side'), `${where} 的底带写成 56 却不像底栏导航`);
              }
              const key = `${layout.id}|${label}|${algorithm.id}|${tier}`;
              const known = insideShell.get(key);
              if (known === undefined) {
                insideShell.set(key, { px: track.px, where });
                return;
              }
              assert.equal(track.px, known.px, `${label}@${algorithm.id} 在 ${layout.id} 里有两套取值：${known.where} 用 ${known.px}，${where} 用 ${track.px}`);
            });
          }
        }
      }
    }
  });

  it('业务内容落点是纵向流：页面从上到下排，不被横排挤爆', () => {
    // 主内容区装的是业务页面：一串纵向排列的块。若声明成 row，区内的 .kw-pt-fill 会跟着横排，
    // 多个块在同一行里抢宽度、溢出重叠——页面看着就是一堆压在一起的卡片。
    // 主内容区由每套布局档自己声明（`mainContainer`），不再从槽位绑定间接推：逐档逐族核对。
    for (const layout of SHELLS) {
      for (const algorithm of layout.layouts) {
        const region = layout.regions.find((item) => item.id === algorithm.mainContainer);
        assert.ok(region, `${layout.id}@${algorithm.id} 的主内容区 ${algorithm.mainContainer} 不在自己的容器里`);
        assert.equal(region.axis, 'column', `${layout.id}@${algorithm.id} 的主内容区 ${region.id} 必须是 column（纵向流）`);
        assert.equal(layout.layoutSlots[algorithm.id]?.main?.binding?.default?.region, algorithm.mainContainer, `${layout.id}@${algorithm.id} 的 main 必须落在主内容区`);
      }
    }
  });

  it('每套外壳各一份声明，id 唯一且与目录名一致', () => {
    // 每套外壳按「有哪几个容器」只留一份。同容器集合的不同排布归成同一套外壳的多套布局
    // （region-2 就是「一个副区 + 主内容」这一套，侧栏/图标条/顶栏 8 种布局挂在它下面），不另立外壳。
    assert.equal(SHELLS.length, 6);
    const ids = SHELLS.map((layout) => layout.id);
    assert.equal(new Set(ids).size, 6);
    for (const id of ids) assert.ok(existsSync(path.join(FORMS_DIR, id, 'form.json')), `缺少外壳声明文件 ${id}/form.json`);
  });

  it('每套外壳都有自己的算法文件，且登记的算法与磁盘文件双向对齐', () => {
    for (const layout of SHELLS) {
      assert.ok(layout.layouts.length >= 1, `${layout.id} 一套算法都没有，外壳落不了地`);
      const onDisk = readdirSync(path.join(FORMS_DIR, layout.id, 'layouts')).filter((name) => name.endsWith('.json')).map((name) => name.replace(/\.json$/, ''));
      assert.deepEqual([...layout.layouts.map((item) => item.id)].sort(), [...onDisk].sort(), `${layout.id} 登记的算法与 layouts/ 里的文件不一致`);
      assert.ok(layout.layouts.some((item) => item.id === layout.defaultLayout), `${layout.id} 的默认算法 ${layout.defaultLayout} 不在自己的算法清单里`);
    }
  });

  it('登记了算法但磁盘上没有文件，装配期直接抛错，不静默兜底', () => {
    const record = JSON.parse(readFileSync(path.join(FORMS_DIR, 'region-2', 'form.json'), 'utf8')) as Record<string, unknown>;
    const declaration = record.declaration as Record<string, unknown>;
    declaration.layouts = ['mui-drawer', 'ghost'];
    assert.throws(() => partitionLayoutOf(record, algorithmsOf(path.join(FORMS_DIR, 'region-2'))), /ghost/);
  });

  it('每份声明都通过外壳契约校验', () => {
    for (const layout of SHELLS) {
      const result = validateShellLayout(declarationFor(layout, '0.1.0'));
      assert.equal(result.ok, true, `${layout.id}: ${result.errors.join('；')}`);
    }
  });

  it('16 个槽位全覆盖，且 5 个必需槽位都有落点', () => {
    for (const layout of SHELLS) {
      const slots = bindingsFor(layout);
      for (const slot of SHELL_SLOT_IDS) {
        assert.ok(slots[slot], `${layout.id} 缺槽位 ${slot}`);
      }
      for (const slot of REQUIRED_SLOTS) {
        const entry = slots[slot];
        const carries = entry.state === 'provided' ? entry.binding?.default : entry.degradation?.target;
        assert.ok(carries, `${layout.id} 的必需槽位 ${slot} 既没有落点也没有降级去向`);
      }
    }
  });
});

describe('密度是宽度的派生事实，不是声明', () => {
  it('同一套外壳换宽度算法，密度跟着宽度走', () => {
    const layout = byId('region-2');
    const at = (px: number) => {
      const model = createPartitionModel(withAlgorithm(layout, 'probe', [{ kind: 'fixed', px }, { kind: 'flex', weight: 1, min: 320 }]), 'desktop');
      return model.cells.find((cell) => cell.regionId === 'side')?.density;
    };
    assert.equal(at(48), 'icon', '图标轨宽度按 48 排');
    assert.equal(at(160), 'compact', '紧凑侧栏按 compact 档排');
    assert.equal(at(240), 'regular', '标准侧栏按 regular 档排');
  });

  it('每一族的侧栏与图标轨落到行业里的真实档位', () => {
    const rail = createPartitionModel(byId('region-2'), 'desktop', 'vs-code-activity').cells.find((cell) => cell.regionId === 'rail');
    assert.equal(rail?.density, 'icon');
    const side = createPartitionModel(byId('region-2'), 'desktop', 'mui-drawer').cells.find((cell) => cell.regionId === 'side');
    assert.equal(side?.density, 'regular');
  });

  it('声明里写死的 density 不再生效：轨道宽度才是唯一依据', () => {
    const record = JSON.parse(readFileSync(path.join(FORMS_DIR, 'region-2', 'form.json'), 'utf8')) as Record<string, unknown>;
    const declaration = record.declaration as Record<string, unknown>;
    const regions = declaration.regions as Array<Record<string, unknown>>;
    const first = regions[0];
    assert.ok(first !== undefined);
    first.density = 'tiny';
    // 旧契约会把 tiny 当越界抛错；现在 density 压根不是外壳的字段，写进去既不生效也不改变装配结果。
    const layout = partitionLayoutOf(record, algorithmsOf(path.join(FORMS_DIR, 'region-2')));
    const cell = createPartitionModel(layout, 'desktop', 'mui-drawer').cells.find((item) => item.regionId === first.id);
    assert.equal(cell?.density, 'regular', '写死的档位不该盖过轨道宽度派生的结果');
  });
});

describe('几何与断点', () => {
  it('每档 grid 每行的 token 数等于列数', () => {
    for (const layout of SHELLS) {
      for (const algorithm of layout.layouts) {
        for (const grid of [algorithm.grid, algorithm.mobile, algorithm.tablet]) {
          if (!grid) continue;
          for (const row of grid.areas) {
            assert.equal(row.trim().split(/\s+/).length, grid.columns.length, `${layout.id}/${algorithm.id} 的网格行 "${row}" 与列数不符`);
          }
        }
      }
    }
  });

  it('窄屏收成一列，且被抽屉化的区不再占格子', () => {
    for (const layout of SHELLS) {
      const algorithm = algorithmOfLayout(layout);
      const mobile = resolvePartitionGrid(layout, algorithm, 'mobile');
      assert.equal(mobile.columns.length, 1, `${layout.id} 窄屏应为单列`);
      const tokens = mobile.areas.flatMap((row) => row.split(/\s+/));
      for (const drawer of layout.surfaces?.drawer ?? []) {
        assert.ok(!tokens.includes(drawer), `${layout.id} 的 ${drawer} 应已转抽屉，不该还占格子`);
      }
    }
  });

  it('桌面几何能落成 CSS 三件套', () => {
    const layout = byId('region-6');
    const grid = resolvePartitionGrid(layout, algorithmOfLayout(layout), 'desktop');
    assert.match(grid.style, /grid-template-areas:"menu menu"/);
    assert.match(grid.style, /grid-template-columns:240px minmax\(320px, 1fr\)/);
    assert.match(grid.style, /grid-template-rows:36px 48px 40px 1fr 28px/);
    assert.deepEqual([...grid.visibleRegions].sort(), ['content', 'footer', 'menu', 'side', 'tabstrip', 'toolbar']);
  });

  it('轨道是结构化策略，不是手写像素串：固定与弹性各归各位', () => {
    // 不写死某套档的列数——档会增减；守的是「每根轨道都是结构化策略、内容轨一定弹性且有下限」。
    for (const layout of SHELLS) {
      for (const algorithm of layout.layouts) {
        const grid = algorithm.grid;
        for (const track of grid.columns) assert.ok(['fixed', 'flex', 'auto', 'clamp', 'max'].includes(track.kind), `${layout.id}/${algorithm.id} 的列轨道用了没登记的 kind：${track.kind}`);
        const content = grid.columns[grid.areas[0]!.trim().split(/\s+/).indexOf('content')];
        if (content === undefined || content.kind !== 'flex') continue;
        assert.equal(content.min, 320, `${layout.id}/${algorithm.id} 的内容轨下限应为 320`);
      }
    }
  });

  it('像素几何与 CSS 出自同一份求解：侧区通高、主内容区吃满剩余', () => {
    const layout = byId('region-3');
    const algorithm = algorithmOfLayout(layout, 'atlassian');
    const regions = resolvePartitionRegions(layout, algorithm, 'desktop', { width: 1440, height: 900 });
    const side = regions.find((region) => region.id === 'side')!;
    const content = regions.find((region) => region.id === 'content')!;
    // 期望值从声明里读：这套档写多宽，像素解就该多宽——写死的数字会随档一起过时。
    const declared = algorithm.grid.columns.find((track) => track.kind === 'fixed')!;
    const sidePx = declared.kind === 'fixed' ? declared.px : 0;
    const headerPx = algorithm.grid.rows[0]!.kind === 'fixed' ? (algorithm.grid.rows[0] as { px: number }).px : 0;
    assert.deepEqual(
      { x: side.x, y: side.y, width: side.width, height: side.height, rowSpan: side.rowSpan },
      { x: 0, y: 0, width: sidePx, height: 900, rowSpan: 2 },
    );
    assert.equal(content.x, sidePx);
    assert.equal(content.width, 1440 - sidePx);
    assert.equal(content.height, 900 - headerPx);
    // CSS 里那根固定轨的像素数与像素解必须是同一个数
    assert.ok(resolvePartitionGrid(layout, algorithm, 'desktop').style.includes(`${sidePx}px`));
  });

  it('窗口收窄时内容区不被压到中档宽度以下，溢出由固定侧栏先撑住', () => {
    const layout = byId('region-4');
    const narrow = resolvePartitionRegions(layout, algorithmOfLayout(layout, 'atlassian'), 'desktop', { width: 500, height: 700 });
    const content = narrow.find((region) => region.id === 'content')!;
    const side = narrow.find((region) => region.id === 'side')!;
    assert.equal(side.width, 320, '侧栏按声明宽度撑住，不因窗口变窄而缩水');
    assert.ok(content.width >= 320, `内容区被压到 ${content.width}，低于中档 ${320}`);
  });
});

describe('槽位形态按算法的轨道预算定档', () => {
  it('轨道写多宽就按多宽定形态：壳不动，只换个算法', () => {
    const layout = byId('region-2');
    assert.equal(regionTrackBudget(layout, algorithmOfLayout(layout, 'mui-drawer'), 'side', 'desktop').width, 240);
    assert.equal(primaryNavOf(layout, 'mui-drawer').presentation, 'nav-tree');

    // 同一外壳、新增一套窄一点的算法：导航自动从完整树落成图标轨，外壳一个字没改。
    const narrower = withAlgorithm(layout, 'narrow', [{ kind: 'fixed', px: 144 }, { kind: 'flex', weight: 1, min: 320 }]);
    assert.equal(regionTrackBudget(narrower, algorithmOfLayout(narrower), 'side', 'desktop').width, 144);
    assert.equal(primaryNavOf(narrower).presentation, 'nav-rail');
  });

  it('高不够同样参与定档：矮横带拿不到通高树', () => {
    const layout = byId('region-2');
    const algorithm = algorithmOfLayout(layout, 'atlassian');
    const header = resolvePartitionRegions(layout, algorithm, 'desktop', { width: 1440, height: 900 }).find((region) => region.id === 'header')!;
    assert.equal(header.height, 56);
    assert.equal(primaryNavOf(layout, 'atlassian').presentation, 'nav-bar');
  });

  it('全部外壳的主导航只用 5 种形态里的有限几种，区名前缀不再进形态 id', () => {
    const all = ['nav-bar', 'nav-bar-icons', 'nav-entry', 'nav-rail', 'nav-tree'];
    const used = new Set(
      SHELLS.map((layout) => primaryNavOf(layout).presentation).filter((item): item is string => item !== undefined),
    );
    for (const id of used) assert.ok(all.includes(id), `出现了没登记的导航形态 ${id}`);
    assert.ok(used.has('nav-tree'), '侧栏族必须落成完整树');
    assert.ok(used.has('nav-entry'), '没有副区的族只能收成入口');
  });

  it('放不下就地展开时收成入口，内容进承载位而不是硬塞', () => {
    const nav = primaryNavOf(byId('region-1'));
    assert.equal(nav.presentation, 'nav-entry');
    assert.equal(nav.mount, 'trigger');
    assert.ok(nav.regionId !== undefined);
  });

  it('浮层按槽位自己的锚点判定，不占格子、不参与区排版', () => {
    for (const layout of SHELLS) {
      const model = createPartitionModel(layout);
      const overlay = model.floating.find((slot) => slot.id === 'overlay');
      assert.ok(overlay, `${layout.id} 的浮层槽位没有落到 floating`);
      assert.equal(overlay.presentation, 'floating-layer');
      const inCells = [...model.cells, ...model.drawers].some((cell) => cell.slots.some((slot) => slot.id === 'overlay'));
      assert.equal(inCells, false, `${layout.id} 把浮层排进了区的格子`);
    }
  });

  it('页签与底栏在缺区时降级，详情栏一律不进外壳', () => {
    const slots = bindingsFor(byId('region-2'));
    assert.equal(slots.tabs.state, 'degraded');
    assert.equal(slots.tabs.degradation?.target, 'main');
    assert.equal(slots.footer.state, 'unsupported');
    assert.equal(slots['detail-panel'].state, 'unsupported');
  });

  it('竖排区里标识上浮、导航进主体段，不挤在同一段', () => {
    const model = createPartitionModel(byId('region-5'), 'desktop', 'standard');
    const side = model.cells.find((cell) => cell.regionId === 'side');
    assert.ok(side, 'region-5/standard 没有侧区');
    const sectionOf = (id: string) => side.slots.find((slot) => slot.id === id)?.section;
    assert.equal(sectionOf('project-switcher'), 'leading', '项目切换器该在区首段');
    assert.equal(sectionOf('primary-nav'), 'body', '主导航该在主体段滚动');
    assert.equal(sectionOf('user-menu'), 'trailing', '账户该在区尾段');
  });

  it('能力声明跟着区域走：有侧区才可收放、有底带才有状态栏', () => {
    assert.equal(featuresFor(byId('region-2'))['rail-collapse'].state, 'provided');
    assert.equal(featuresFor(byId('region-1'))['rail-collapse'].state, 'unsupported');
    assert.equal(featuresFor(byId('region-4'))['bottom-status'].state, 'provided');
    assert.equal(featuresFor(byId('region-2'))['bottom-status'].state, 'unsupported');
  });
});
