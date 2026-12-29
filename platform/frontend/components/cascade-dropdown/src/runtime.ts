/** 横竖结合下拉级联的客户端委托运行时：显式三态状态机（closed / hover / pinned）。
 * 关闭只允许五个显式入口：Esc、pinned 再点同触发器、点击浮层外部、确认候选项、切换另一浮层。
 * 状态迁移由 state-machine.ts 唯一实现，浏览器内联与单元测试共用同一份源码。 */
import { TRIGGER_STATE_MACHINE } from '../../../primitives/trigger-contract/index.ts';

export const CASCADE_DROPDOWN_RUNTIME = String.raw`
(function () {
${TRIGGER_STATE_MACHINE}
  var state = initialTriggerState();
  var HOVER_DELAY = 180;
  var LEAVE_DELAY = 420;
  var hoverTimer = null;
  var leaveTimer = null;
  var mode = 'closed';
  var activeRoot = null;
  var activeTrigger = null;
  var activeStart = 0;
  var path = [];
  var lastPointer = null;
  var shield = null;
  var keyboardIntent = false;

  var CHEV = '<svg class="kw-cdrop__chev" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var BACK = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /** 跨宿主重绘的钉住意图：宿主据此在重绘后恢复 pinned 浮层，避免点击横向页签时状态丢失。 */
  function stampIntent() {
    window.__kwCdropIntent = mode === 'pinned'
      ? { pinned: true, level: activeStart }
      : { pinned: false, level: -1 };
  }
  function readData(root) {
    var el = root.querySelector('[data-kw-cdrop-data]');
    if (!el) return null;
    try { return JSON.parse(el.textContent || '{}'); } catch (err) { return null; }
  }
  function resetTimers() {
    if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
    if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = null; }
  }
  function pointerIn() {
    if (!activeRoot || !lastPointer) return false;
    var el = document.elementFromPoint(lastPointer.x, lastPointer.y);
    return !!(el && (activeRoot.contains(el) || (activeTrigger && activeTrigger.contains(el))));
  }
  function scheduleLeave() {
    if (decidePointerLeave(state).action !== 'close' || !activeRoot) return;
    resetTimers();
    leaveTimer = setTimeout(function () {
      if (decidePointerLeave(state).action === 'close' && !pointerIn()) close();
    }, LEAVE_DELAY);
  }
  function optionsAt(data, currentPath, index) {
    var lv = data.levels && data.levels[index];
    if (!lv) return [];
    if (lv.transitions && index > 0) {
      var key = currentPath.slice(0, index).join(':');
      if (lv.transitions[key]) return lv.transitions[key];
      if (lv.transitions[currentPath[index - 1]]) return lv.transitions[currentPath[index - 1]];
    }
    return lv.options || [];
  }
  function ensureShield() {
    if (shield) return;
    var host = activeRoot && (activeRoot.closest('[data-kw-cdrop-host]') || activeRoot.closest('.aw-ov'));
    var stage = host && (host.querySelector('[data-kw-cdrop-shield-host]') || host.querySelector('[data-aw-ov-stage]'));
    if (!stage) return;
    shield = document.createElement('div');
    shield.className = 'kw-cdrop__shield';
    shield.setAttribute('data-kw-cdrop-shield', '');
    stage.appendChild(shield);
  }
  function dropShield() {
    if (shield && shield.parentNode) shield.parentNode.removeChild(shield);
    shield = null;
  }
  function close(silent) {
    resetTimers();
    var detached = activeRoot && !document.contains(activeRoot);
    if (activeRoot && !detached) {
      activeRoot.hidden = true;
      activeRoot.removeAttribute('data-kw-cdrop-mode');
      var bar = activeRoot.querySelector('[data-kw-cdrop-bar]');
      if (bar) bar.hidden = true;
    }
    if (activeTrigger && document.contains(activeTrigger)) activeTrigger.setAttribute('aria-expanded', 'false');
    dropShield();
    var focusInside = activeRoot && activeTrigger && activeRoot.contains(document.activeElement);
    if (focusInside && activeTrigger.focus) activeTrigger.focus();
    state = initialTriggerState();
    mode = 'closed';
    activeRoot = null;
    activeTrigger = null;
    path = [];
    if (!silent && !detached) stampIntent();
  }
  function position(root, trigger) {
    var host = root.closest('[data-kw-cdrop-host]') || root.closest('.aw-ov') || root.parentElement;
    if (!host || !trigger) return;
    var hr = host.getBoundingClientRect();
    var tr = trigger.getBoundingClientRect();
    var row = trigger.closest('[data-kw-cdrop-row]') || trigger.closest('.aw-ov-row') || trigger.parentElement;
    var rr = row ? row.getBoundingClientRect() : tr;
    var left = rr.left - hr.left;
    var top = rr.bottom - hr.top + 2;
    var maxLeft = Math.max(0, hr.width - Math.min(560, window.innerWidth - 24));
    root.style.left = Math.round(Math.min(left, maxLeft)) + 'px';
    root.style.top = Math.round(top) + 'px';
    root.style.maxWidth = Math.round(Math.max(220, window.innerWidth - 24)) + 'px';
  }
  /** 复用列与选项 DOM：hover 预览只更新状态与子列，避免鼠标下的节点被销毁引发伪 pointerout。 */
  function paint(root, data, currentPath, start) {
    var cols = root.querySelector('[data-kw-cdrop-cols]');
    if (!cols) return;
    var end = Math.min(data.levels.length, start + 3);
    var drill = Number(root.getAttribute('data-kw-cdrop-drill') || '0');
    Array.prototype.slice.call(cols.children).forEach(function (col) {
      var idx = Number(col.getAttribute('data-kw-cdrop-col'));
      if (idx < start || idx >= end) cols.removeChild(col);
    });
    for (var c = start; c < end; c++) {
      var lv = data.levels[c];
      var opts = optionsAt(data, currentPath, c);
      var col = cols.querySelector('[data-kw-cdrop-col="' + c + '"]');
      if (!col) {
        col = document.createElement('div');
        col.setAttribute('data-kw-cdrop-col', String(c));
        col.setAttribute('role', 'group');
        var head = document.createElement('div');
        head.className = 'kw-cdrop__colhead';
        col.appendChild(head);
        var list = document.createElement('ul');
        list.className = 'kw-cdrop__list';
        list.setAttribute('role', 'list');
        col.appendChild(list);
        cols.appendChild(col);
      }
      col.className = 'kw-cdrop__col' + (c === start + drill ? ' is-drill-active' : '');
      col.setAttribute('aria-label', lv.ariaLabel || '');
      col.querySelector('.kw-cdrop__colhead').textContent = lv.ariaLabel || '';
      var list = col.querySelector('.kw-cdrop__list');
      var sig = opts.map(function (o) { return o.id; }).join('|');
      if (list.getAttribute('data-kw-cdrop-sig') !== sig) {
        list.textContent = '';
        for (var i = 0; i < opts.length; i++) {
          var opt = opts[i];
          var li = document.createElement('li');
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'kw-cdrop__item';
          btn.setAttribute('data-kw-cdrop-level', String(c));
          btn.setAttribute('data-kw-cdrop-value', opt.id);
          btn.setAttribute('data-kw-cdrop-label', opt.label);
          btn.title = opt.label;
          if (c < end - 1) btn.innerHTML = CHEV;
          var text = document.createElement('span');
          text.className = 'kw-cdrop__text';
          text.textContent = opt.label;
          btn.insertBefore(text, btn.firstChild);
          if (opt.disabled) btn.disabled = true;
          li.appendChild(btn);
          list.appendChild(li);
        }
        list.setAttribute('data-kw-cdrop-sig', sig);
      }
      var btns = list.querySelectorAll('.kw-cdrop__item');
      for (var i = 0; i < btns.length; i++) {
        var btn = btns[i];
        var opt = opts[i];
        var isOpen = data.open[c] === opt.id;
        btn.classList.toggle('is-open', isOpen);
        btn.classList.toggle('is-preview', !isOpen && currentPath[c] === opt.id);
        if (isOpen) btn.setAttribute('aria-current', 'true');
        else btn.removeAttribute('aria-current');
        if (c < end - 1) btn.setAttribute('aria-expanded', currentPath[c] === opt.id ? 'true' : 'false');
      }
    }
    var bar = root.querySelector('[data-kw-cdrop-bar]');
    var crumb = root.querySelector('[data-kw-cdrop-crumb]');
    var backBtn = root.querySelector('[data-kw-cdrop-back]');
    if (bar) {
      bar.hidden = window.innerWidth > 720;
      if (backBtn) backBtn.hidden = drill <= 0;
      if (crumb) {
        var parts = [];
        for (var k = start; k < currentPath.length && k < end; k++) {
          if (!currentPath[k]) continue;
          var found = optionsAt(data, currentPath, k).filter(function (o) { return o.id === currentPath[k]; })[0];
          if (found) parts.push(found.label);
        }
        crumb.textContent = parts.join(' / ');
      }
    }
    if (mode === 'hover') {
      if (!lastPointer || pointerIn()) resetTimers();
      else scheduleLeave();
    } else {
      resetTimers();
    }
  }
  function open(root, trigger, level, nextMode) {
    var data = readData(root);
    if (!data) return;
    resetTimers();
    if (activeRoot && activeRoot !== root) close(true);
    mode = nextMode || 'hover';
    state = { mode: mode, level: level };
    activeRoot = root;
    activeTrigger = trigger;
    activeStart = level;
    root.hidden = false;
    root.setAttribute('data-kw-cdrop-mode', mode);
    root.setAttribute('data-kw-cdrop-drill', '0');
    root.setAttribute('data-kw-cdrop-start', String(level));
    trigger.setAttribute('aria-expanded', 'true');
    var seed = (data.browse && data.browse.length ? data.browse : data.open) || [];
    path = seed.slice();
    while (path.length < level) path.push('');
    position(root, trigger);
    ensureShield();
    paint(root, data, path, level);
    stampIntent();
    if (keyboardIntent) {
      var first = root.querySelector('[data-kw-cdrop-col="' + level + '"] .kw-cdrop__item:not([disabled])');
      if (first && first.focus) first.focus();
    }
  }
  function preview(level, value) {
    if (!activeRoot) return;
    var data = readData(activeRoot);
    if (!data) return;
    resetTimers();
    var next = path.slice(0, level);
    next.push(value);
    for (var i = level + 1; i < data.levels.length; i++) {
      var opts = optionsAt(data, next, i);
      next.push(opts.length ? opts[0].id : '');
    }
    path = next;
    paint(activeRoot, data, path, activeStart);
  }
  function emit(level, value) {
    if (!activeRoot) return;
    var data = readData(activeRoot);
    if (!data) return;
    var root = activeRoot;
    close();
    root.dispatchEvent(new CustomEvent('kw:cascade-change', {
      bubbles: true,
      detail: { key: data.key, level: level, value: value }
    }));
  }
  function detectTrigger(target) {
    return target && target.closest ? target.closest('[data-kw-cdrop-trigger]') : null;
  }
  /** hover 已开时 click 升级为 pinned（绝不关闭）；只有 pinned 再点同一触发器才收起。 */
  function toggle(root, trigger, level, preferPinned) {
    if (!root || !trigger) return;
    var decision = decideTriggerClick(state, level);
    if (decision.action === 'close') { close(); return; }
    if (decision.action === 'promote') {
      if (activeRoot !== root || root.hidden) { open(root, trigger, level, 'pinned'); return; }
      state = decision.next;
      mode = 'pinned';
      root.setAttribute('data-kw-cdrop-mode', 'pinned');
      resetTimers();
      stampIntent();
      return;
    }
    if (decision.action === 'switch' && preferPinned) {
      open(root, trigger, level, 'pinned');
      return;
    }
    open(root, trigger, level, 'hover');
  }
  /** 宿主作用域：优先显式 [data-kw-cdrop-host]，其次总览 .aw-ov（兼容既有宿主）。 */
  function cdropScope(el) {
    return el ? (el.closest('[data-kw-cdrop-host]') || el.closest('.aw-ov')) : null;
  }
  function cdropRoot(trigger) {
    var scope = cdropScope(trigger);
    return scope ? scope.querySelector('[data-kw-cdrop]') : null;
  }
  function triggerOfLevel(level) {
    var trigger = document.querySelector('[data-kw-cdrop-trigger][data-kw-cdrop-level="' + level + '"]');
    return trigger && cdropRoot(trigger) ? { root: cdropRoot(trigger), trigger: trigger } : null;
  }
  document.addEventListener('kw:tabs-reselect', function (e) {
    var row = e.target && e.target.closest ? e.target.closest('[data-kw-cdrop-row], .aw-ov-row') : null;
    var trigger = row && row.querySelector('[data-kw-cdrop-trigger]');
    if (!trigger) return;
    var root = cdropRoot(trigger);
    toggle(root, trigger, Number(trigger.getAttribute('data-kw-cdrop-level')), true);
  });
  document.addEventListener('click', function (e) {
    var target = e.target && e.target.closest ? e.target : null;
    if (!target) return;
    var trigger = detectTrigger(target);
    if (trigger) {
      toggle(cdropRoot(trigger), trigger, Number(trigger.getAttribute('data-kw-cdrop-level')), true);
      return;
    }
    if (target.closest && target.closest('[data-kw-cdrop-shield]')) {
      close();
      return;
    }
    var back = target.closest('[data-kw-cdrop-back]');
    if (back) {
      var bRoot = back.closest('[data-kw-cdrop]');
      var bData = bRoot && readData(bRoot);
      if (bRoot && bData) {
        var drill = Number(bRoot.getAttribute('data-kw-cdrop-drill') || '0');
        if (drill <= 0) return;
        bRoot.setAttribute('data-kw-cdrop-drill', String(drill - 1));
        paint(bRoot, bData, path, Number(bRoot.getAttribute('data-kw-cdrop-start') || '0'));
      }
      return;
    }
    var item = target.closest('.kw-cdrop__item');
    if (item && !item.disabled && activeRoot && activeRoot.contains(item)) {
      var level = Number(item.getAttribute('data-kw-cdrop-level'));
      var value = item.getAttribute('data-kw-cdrop-value');
      var data = readData(activeRoot);
      var narrow = window.innerWidth <= 720;
      if (narrow && data && level < data.levels.length - 1) {
        var drill = Number(activeRoot.getAttribute('data-kw-cdrop-drill') || '0');
        var maxDrill = data.levels.length - activeStart - 1;
        activeRoot.setAttribute('data-kw-cdrop-drill', String(Math.min(maxDrill, drill + 1)));
        preview(level, value);
      } else {
        emit(level, value);
      }
      return;
    }
    var activeRow = activeTrigger && (activeTrigger.closest('[data-kw-cdrop-row]') || activeTrigger.closest('.aw-ov-row'));
    if (activeRoot && !activeRoot.contains(target) && !(activeRow && activeRow.contains(target))) {
      // 横向页签选择已由宿主重绘与 intent 接管，不在这里二次关闭
      if (target.closest && target.closest('.kw-tabs__tab')) return;
      close();
    }
  });
  document.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    lastPointer = { x: e.clientX, y: e.clientY };
  }, { passive: true });
  document.addEventListener('pointerover', function (e) {
    if (e.pointerType === 'touch') return;
    lastPointer = { x: e.clientX, y: e.clientY };
    var trigger = detectTrigger(e.target);
    if (trigger && state.mode === 'closed') {
      var root = cdropRoot(trigger);
      if (root) {
        var level = Number(trigger.getAttribute('data-kw-cdrop-level'));
        resetTimers();
        hoverTimer = setTimeout(function () {
          if (decideTriggerHover(state, level).action === 'open') open(root, trigger, level, 'hover');
        }, HOVER_DELAY);
      }
      return;
    }
    var item = e.target && e.target.closest ? e.target.closest('.kw-cdrop__item') : null;
    if (item && activeRoot && activeRoot.contains(item) && !item.disabled && window.innerWidth > 720) {
      var level = Number(item.getAttribute('data-kw-cdrop-level'));
      var value = item.getAttribute('data-kw-cdrop-value');
      if (path[level] !== value) {
        resetTimers();
        hoverTimer = setTimeout(function () { preview(level, value); }, HOVER_DELAY);
      }
    }
  });
  document.addEventListener('pointerout', function (e) {
    if (decidePointerLeave(state).action !== 'close' || !activeRoot || e.pointerType === 'touch') return;
    var from = e.target;
    if (!from || !from.closest) return;
    if (!(activeRoot.contains(from) || (activeTrigger && activeTrigger.contains(from)))) return;
    var to = e.relatedTarget;
    if (to && (activeRoot.contains(to) || (activeTrigger && activeTrigger.contains(to)))) return;
    if (e.clientX || e.clientY) lastPointer = { x: e.clientX, y: e.clientY };
    scheduleLeave();
  });
  function reposition() {
    if (!activeRoot || activeRoot.hidden) return;
    position(activeRoot, activeTrigger);
    if (mode === 'hover') scheduleLeave();
  }
  window.addEventListener('resize', reposition);
  window.addEventListener('scroll', reposition, true);
  document.addEventListener('keydown', function (e) {
    var triggerKey = e.target && e.target.closest ? e.target.closest('[data-kw-cdrop-trigger]') : null;
    if (triggerKey && (e.key === 'Enter' || e.key === ' ')) {
      keyboardIntent = true;
      setTimeout(function () { keyboardIntent = false; }, 0);
    }
    if (!activeRoot || activeRoot.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    var item = e.target && e.target.closest ? e.target.closest('.kw-cdrop__item') : null;
    if (!item) {
      if (triggerKey && activeTrigger === triggerKey && e.key === 'ArrowDown') {
        var firstCol = activeRoot.querySelector('[data-kw-cdrop-col="' + activeStart + '"] .kw-cdrop__item:not([disabled])');
        if (firstCol) { e.preventDefault(); firstCol.focus(); }
      }
      return;
    }
    var list = item.closest('.kw-cdrop__list');
    var items = list ? Array.prototype.slice.call(list.querySelectorAll('.kw-cdrop__item')).filter(function (b) { return !b.disabled; }) : [];
    var idx = items.indexOf(item);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      var next = items[idx + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) next.focus();
    } else if (e.key === 'ArrowRight') {
      var col = activeRoot.querySelector('[data-kw-cdrop-col]:last-child');
      var first = col && col.querySelector('.kw-cdrop__item');
      if (first) { e.preventDefault(); first.focus(); }
    }
  });
  window.KwCascadeDropdown = { close: close, state: function () { return { mode: mode, level: activeStart }; }, openPinned: function (level) { var t = triggerOfLevel(level); if (t) open(t.root, t.trigger, level, 'pinned'); } };
})();
`;
