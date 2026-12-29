/** select 客户端委托运行时：把 renderSelectView 产出的结构接上点击、键盘与表单同步。
 *
 * 结构由 Select() / renderSelectView 唯一产出；这里只做浏览器行为（开合、键盘移动、选定与隐藏字段同步），
 * 不生成第二套标记。开合状态直接读 DOM 的 data-open / hidden，不私藏第二份组件状态。
 * 事件委托在 document 上，页面局部重绘（innerHTML 替换）后无需重新初始化。 */
export const SELECT_RUNTIME = String.raw`
(function () {
  function closestSelect(node) {
    return node && node.closest ? node.closest('.select') : null;
  }
  function isDisabled(root) {
    var field = root.querySelector('.select__field');
    return root.getAttribute('data-state') === 'disabled' || !!(field && field.disabled);
  }
  function optionsOf(root) {
    return Array.prototype.slice.call(root.querySelectorAll('.select__option'));
  }
  function fieldOf(root) { return root.querySelector('.select__field'); }
  function menuOf(root) { return root.querySelector('.select__menu'); }
  function activeIndex(root) {
    var raw = root.getAttribute('data-active-index');
    var index = raw === null ? -1 : parseInt(raw, 10);
    return isNaN(index) ? -1 : index;
  }
  function setActive(root, index) {
    var options = optionsOf(root);
    options.forEach(function (option, i) {
      option.setAttribute('data-active', String(i === index));
    });
    root.setAttribute('data-active-index', String(index));
    var field = fieldOf(root);
    var active = index >= 0 ? options[index] : null;
    if (!field) return;
    if (active && active.id) field.setAttribute('aria-activedescendant', active.id);
    else field.removeAttribute('aria-activedescendant');
  }
  function enabledIndexes(options) {
    var list = [];
    options.forEach(function (option, i) {
      if (option.getAttribute('aria-disabled') !== 'true') list.push(i);
    });
    return list;
  }
  function close(root) {
    if (!root) return;
    var menu = menuOf(root);
    var field = fieldOf(root);
    var invalid = root.getAttribute('data-invalid') === 'true';
    if (menu) menu.hidden = true;
    root.setAttribute('data-open', 'false');
    root.setAttribute('data-state', invalid ? 'invalid' : 'default');
    if (field) {
      field.setAttribute('aria-expanded', 'false');
      field.removeAttribute('aria-activedescendant');
    }
    setActive(root, -1);
  }
  function closeAll(except) {
    Array.prototype.slice.call(document.querySelectorAll('.select[data-open="true"]')).forEach(function (root) {
      if (root !== except) close(root);
    });
  }
  function open(root) {
    if (!root || isDisabled(root)) return;
    closeAll(root);
    var menu = menuOf(root);
    var field = fieldOf(root);
    if (menu) menu.hidden = false;
    root.setAttribute('data-open', 'true');
    root.setAttribute('data-state', 'open');
    if (field) field.setAttribute('aria-expanded', 'true');
    var options = optionsOf(root);
    var selected = -1;
    options.forEach(function (option, i) {
      if (selected < 0 && option.getAttribute('aria-selected') === 'true' && option.getAttribute('aria-disabled') !== 'true') selected = i;
    });
    if (selected >= 0) { setActive(root, selected); return; }
    var enabled = enabledIndexes(options);
    setActive(root, enabled.length ? enabled[0] : -1);
  }
  function move(root, delta) {
    var options = optionsOf(root);
    var enabled = enabledIndexes(options);
    if (!enabled.length) return;
    var current = activeIndex(root);
    var position = enabled.indexOf(current);
    var next = position < 0 ? (delta > 0 ? 0 : enabled.length - 1) : (position + delta + enabled.length) % enabled.length;
    setActive(root, enabled[next]);
  }
  function choose(root, option) {
    if (!option || option.getAttribute('aria-disabled') === 'true') return;
    var value = option.getAttribute('data-value') || '';
    optionsOf(root).forEach(function (item) {
      item.setAttribute('aria-selected', item === option ? 'true' : 'false');
    });
    root.setAttribute('data-value', value);
    var label = root.querySelector('.select__value');
    if (label) label.textContent = option.textContent || value;
    var input = root.querySelector('input[data-select-value]');
    if (input) {
      input.value = value;
      try { input.dispatchEvent(new Event('change', { bubbles: true })); } catch (err) {}
    }
    close(root);
    var field = fieldOf(root);
    if (field) field.focus();
  }
  document.addEventListener('click', function (event) {
    var root = closestSelect(event.target);
    if (!root) { closeAll(null); return; }
    var option = event.target && event.target.closest ? event.target.closest('.select__option') : null;
    if (option && root.contains(option)) { choose(root, option); return; }
    var field = event.target && event.target.closest ? event.target.closest('.select__field') : null;
    if (field && root.contains(field)) {
      if (root.getAttribute('data-open') === 'true') close(root);
      else open(root);
    }
  });
  document.addEventListener('keydown', function (event) {
    var field = event.target && event.target.closest ? event.target.closest('.select__field') : null;
    if (!field) {
      if (event.key === 'Escape') closeAll(null);
      return;
    }
    var root = closestSelect(field);
    if (!root) return;
    var key = event.key;
    var opened = root.getAttribute('data-open') === 'true';
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      if (!opened) open(root);
      else move(root, key === 'ArrowDown' ? 1 : -1);
    } else if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
      event.preventDefault();
      if (!opened) open(root);
      else {
        var options = optionsOf(root);
        var current = options[activeIndex(root)];
        if (current) choose(root, current);
      }
    } else if (key === 'Escape') {
      if (opened) { event.preventDefault(); close(root); }
    } else if ((key === 'Home' || key === 'End') && opened) {
      event.preventDefault();
      var enabled = enabledIndexes(optionsOf(root));
      if (enabled.length) setActive(root, key === 'Home' ? enabled[0] : enabled[enabled.length - 1]);
    } else if (key === 'Tab' && opened) {
      close(root);
    }
  });
})();
`;
