/** Tabs 客户端运行时：标准行容器溢出同步、网格快选、ARIA 键盘与 roving tabindex。
 * 通过 window.KwTabs 暴露 render / refresh / init，服务端渲染与动态重绘共用同一套标记。
 * 快选浮层的开关严格消费平台统一触发契约 trigger-contract，不私藏第二份状态机。 */
import { TRIGGER_STATE_MACHINE } from '../../../primitives/trigger-contract/index.ts';

export const TABS_RUNTIME: string = String.raw`
(function () {
${TRIGGER_STATE_MACHINE}
  var triggerState = initialTriggerState();
  var resizeBound = false;
  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch; });
  }
  function render(options) {
    var key = esc(options.key || 'tabs');
    var items = options.items || [];
    var value = options.value;
    var active = value;
    var enabled = items.filter(function (item) { return !item.disabled; });
    if (!active || !enabled.some(function (item) { return item.id === active; })) active = enabled.length ? enabled[0].id : '';
    var gridIcon = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2" y="2" width="4.5" height="4.5" rx="1"/><rect x="9.5" y="2" width="4.5" height="4.5" rx="1"/><rect x="2" y="9.5" width="4.5" height="4.5" rx="1"/><rect x="9.5" y="9.5" width="4.5" height="4.5" rx="1"/></svg>';
    var prevIcon = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3.5 5.5 8 10 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var nextIcon = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var html = '';
    items.forEach(function (item) {
      var selected = item.id === active;
      var count = item.count === undefined ? '' : '<span class="kw-tabs__count">' + esc(item.count) + '</span>';
      html += '<button type="button" class="kw-tabs__tab" role="tab" id="' + key + '-tab-' + esc(item.id) + '" data-kw-tabs-value="' + esc(item.id) + '" data-kw-tabs-label="' + esc(item.label) + '"' +
        (item.count === undefined ? '' : ' data-kw-tabs-count="' + esc(item.count) + '"') +
        ' aria-selected="' + selected + '" aria-controls="' + key + '-panel-' + esc(item.id) + '" tabindex="' + (selected ? '0' : '-1') + '"' + (item.disabled ? ' disabled' : '') + '>' +
        '<span class="kw-tabs__label">' + esc(item.label) + '</span>' + count + '</button>';
    });
    var label = esc(options.ariaLabel || '页签');
    var level = options.level === 'secondary' ? ' is-secondary' : '';
    var inline = options.inline ? ' is-inline' : '';
    var noPicker = options.disablePicker ? ' is-no-picker' : '';
    return '<div class="kw-row kw-tabs' + level + inline + noPicker + '" data-kw-tabs="' + key + '">' +
      (noPicker ? '' : '<button type="button" class="kw-tabs__trigger kw-tabs__grid" data-kw-tabs-grid aria-label="展开全部' + label + '" aria-haspopup="true" aria-expanded="false" title="展开全部">' + gridIcon + '</button>') +
      '<div class="kw-tabs__track" role="tablist" aria-label="' + label + '" data-kw-tabs-track>' + html + '</div>' +
      '<button type="button" class="kw-tabs__trigger kw-tabs__nav kw-tabs__nav--prev" data-kw-tabs-nav="-1" aria-label="向左滚动' + label + '" title="向左">' + prevIcon + '</button>' +
      '<button type="button" class="kw-tabs__trigger kw-tabs__nav kw-tabs__nav--next" data-kw-tabs-nav="1" aria-label="向右滚动' + label + '" title="向右">' + nextIcon + '</button>' +
      (noPicker ? '' : '<div class="kw-tabs__popover" data-kw-tabs-popover hidden></div>') + '</div>';
  }
  function rows() { return Array.prototype.slice.call(document.querySelectorAll('[data-kw-tabs]')); }
  function closePopovers(except) {
    if (!except) triggerState = decideDismiss(triggerState).next;
    rows().forEach(function (row) {
      if (row === except) return;
      var pop = row.querySelector('[data-kw-tabs-popover]');
      if (pop) pop.hidden = true;
      var expand = row.querySelector('[data-kw-tabs-grid]');
      if (expand) expand.setAttribute('aria-expanded', 'false');
    });
  }
  function buildPopover(row) {
    var pop = row.querySelector('[data-kw-tabs-popover]');
    if (!pop) return;
    var html = '<div class="kw-tabs__popover-grid">';
    row.querySelectorAll('.kw-tabs__track .kw-tabs__tab').forEach(function (btn) {
      var active = btn.getAttribute('aria-selected') === 'true';
      var count = btn.getAttribute('data-kw-tabs-count');
      html += '<button type="button" class="kw-tabs__pick" data-kw-tabs-pick="' + esc(btn.getAttribute('data-kw-tabs-value') || '') + '" aria-pressed="' + active + '"' + (btn.disabled ? ' disabled' : '') + '><span>' + esc(btn.getAttribute('data-kw-tabs-label') || '') + '</span>' + (count === null ? '' : '<em>' + esc(count) + '</em>') + '</button>';
    });
    html += '</div>';
    pop.innerHTML = html;
  }
  function togglePopover(row) {
    var pop = row.querySelector('[data-kw-tabs-popover]');
    if (!pop) return;
    var decision = decideTriggerClick(triggerState, rows().indexOf(row));
    triggerState = decision.next;
    closePopovers(row);
    if (decision.action === 'close') {
      pop.hidden = true;
      var trigger = row.querySelector('[data-kw-tabs-grid]');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
      return;
    }
    buildPopover(row);
    pop.hidden = false;
    var expand = row.querySelector('[data-kw-tabs-grid]');
    if (expand) expand.setAttribute('aria-expanded', 'true');
  }
  function syncRows() {
    rows().forEach(function (row) {
      var track = row.querySelector('[data-kw-tabs-track]');
      if (!track) return;
      var over = track.scrollWidth > track.clientWidth + 2;
      row.classList.toggle('is-overflow', over);
      row.classList.toggle('at-start', track.scrollLeft <= 2);
      row.classList.toggle('at-end', track.scrollLeft + track.clientWidth >= track.scrollWidth - 2);
    });
  }
  function select(row, value) {
    var chosen = null;
    row.querySelectorAll('.kw-tabs__track .kw-tabs__tab').forEach(function (btn) {
      var on = btn.getAttribute('data-kw-tabs-value') === value;
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.setAttribute('tabindex', on ? '0' : '-1');
      if (on) chosen = btn;
    });
    if (!chosen) return;
    var key = row.getAttribute('data-kw-tabs') || '';
    document.querySelectorAll('[data-kw-tabs-panel="' + key + '"]').forEach(function (panel) {
      panel.hidden = panel.getAttribute('data-kw-tabs-value') !== value;
    });
    var pop = row.querySelector('[data-kw-tabs-popover]');
    if (pop) pop.hidden = true;
    var expand = row.querySelector('[data-kw-tabs-grid]');
    if (expand) expand.setAttribute('aria-expanded', 'false');
    if (chosen.scrollIntoView) chosen.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    window.requestAnimationFrame(syncRows);
    try {
      row.dispatchEvent(new CustomEvent('kw:tabs-change', { bubbles: true, detail: { key: key, value: value } }));
    } catch (err) {}
  }
  function init() {
    rows().forEach(function (row) {
      if (row.__kwTabsReady) return;
      row.__kwTabsReady = true;
      var track = row.querySelector('[data-kw-tabs-track]');
      if (track) track.addEventListener('scroll', function () { window.requestAnimationFrame(syncRows); }, { passive: true });
      if (typeof ResizeObserver !== 'undefined' && track) {
        var observer = new ResizeObserver(function () { window.requestAnimationFrame(syncRows); });
        observer.observe(track);
        row.__kwTabsObserver = observer;
      }
    });
    window.requestAnimationFrame(syncRows);
    if (!resizeBound) {
      resizeBound = true;
      window.addEventListener('resize', function () { window.requestAnimationFrame(syncRows); });
    }
  }
  document.addEventListener('click', function (e) {
    var target = e.target && e.target.closest ? e.target : null;
    if (!target) return;
    var expand = target.closest('[data-kw-tabs-grid]');
    if (expand) {
      var expandRow = expand.closest('[data-kw-tabs]');
      if (expandRow) togglePopover(expandRow);
      return;
    }
    var navBtn = target.closest('[data-kw-tabs-nav]');
    if (navBtn) {
      var navRow = navBtn.closest('[data-kw-tabs]');
      var track = navRow ? navRow.querySelector('[data-kw-tabs-track]') : null;
      var dir = Number(navBtn.getAttribute('data-kw-tabs-nav') || '1');
      if (track) track.scrollBy({ left: dir * Math.max(160, Math.round(track.clientWidth * 0.75)), behavior: 'smooth' });
      return;
    }
    var pick = target.closest('[data-kw-tabs-pick]');
    if (pick) {
      var pickRow = pick.closest('[data-kw-tabs]');
      if (pickRow) select(pickRow, pick.getAttribute('data-kw-tabs-pick') || '');
      return;
    }
    var tab = target.closest('.kw-tabs__track .kw-tabs__tab');
    if (tab) {
      var row = tab.closest('[data-kw-tabs]');
      if (!row) return;
      closePopovers(null);
      if (tab.getAttribute('aria-selected') === 'true') {
        if (row.classList.contains('is-no-picker')) {
          try {
            row.dispatchEvent(new CustomEvent('kw:tabs-reselect', { bubbles: true, detail: { key: row.getAttribute('data-kw-tabs') || '' } }));
          } catch (err) {}
        } else if (!row.classList.contains('is-inline')) togglePopover(row);
        return;
      }
      select(row, tab.getAttribute('data-kw-tabs-value') || '');
      return;
    }
    if (!target.closest('[data-kw-tabs]')) closePopovers(null);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closePopovers(null); return; }
    var tab = e.target && e.target.closest ? e.target.closest('.kw-tabs__track .kw-tabs__tab') : null;
    if (!tab) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    var row = tab.closest('[data-kw-tabs]');
    if (!row) return;
    var btns = Array.prototype.slice.call(row.querySelectorAll('.kw-tabs__track .kw-tabs__tab')).filter(function (btn) { return !btn.disabled; });
    var idx = btns.indexOf(tab);
    if (idx < 0) return;
    var next = e.key === 'Home' ? 0 : e.key === 'End' ? btns.length - 1 : (idx + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length;
    e.preventDefault();
    var nextBtn = btns[next];
    if (!nextBtn) return;
    select(row, nextBtn.getAttribute('data-kw-tabs-value') || '');
    nextBtn.focus();
  });
  window.KwTabs = { render: render, refresh: init, init: init, sync: syncRows };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
`;
