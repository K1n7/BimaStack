/* Generated from design-system/bundle.js by scripts/sync-design-system.mjs. Do not edit. */
import * as React from 'react';
import * as ReactDOM from 'react-dom';
const scope = { React, ReactDOM };
(function (window) {
/* @ds-bundle: {"format":4,"namespace":"BimaStack","components":[{"name":"Icon"},{"name":"Button"},{"name":"IconButton"},{"name":"Badge"},{"name":"SearchField"},{"name":"Checkbox"},{"name":"Toggle"},{"name":"SegmentedControl"},{"name":"FilterChip"},{"name":"OptionCard"},{"name":"SideNav"},{"name":"TopBar"},{"name":"Tabs"},{"name":"FilterTabs"},{"name":"Pagination"},{"name":"Stepper"},{"name":"DataTable"},{"name":"MetricTile"},{"name":"ChartCard"},{"name":"ControlRow"},{"name":"CopyField"},{"name":"EnvBanner"},{"name":"Callout"},{"name":"EmptyState"},{"name":"PageHeader"},{"name":"Panel"},{"name":"FeatureCard"},{"name":"FlowSteps"},{"name":"TextField"},{"name":"SelectField"},{"name":"DateField"},{"name":"TextArea"},{"name":"RadioGroup"},{"name":"FileDrop"},{"name":"FormSection"},{"name":"ActionBar"},{"name":"DescriptionList"},{"name":"Timeline"},{"name":"UsageMeter"},{"name":"Dialog"},{"name":"Drawer"},{"name":"StatusChip"},{"name":"Logo"},{"name":"Toast"},{"name":"ToastRegion"}]} */
(function () {
  'use strict';
  var React = window.React;
  var h = React.createElement;
  var useState = React.useState;
  var useId = React.useId || function () { var r = React.useRef('bs-' + Math.random().toString(36).slice(2, 8)); return r.current; };

  function cx() { return Array.prototype.slice.call(arguments).filter(Boolean).join(' '); }
  function omit(o, keys) { var r = {}; for (var k in o) { if (Object.prototype.hasOwnProperty.call(o, k) && keys.indexOf(k) < 0) r[k] = o[k]; } return r; }

  /* ---------- Icon: starter set on a 24px grid, 1.75 stroke, round caps ---------- */
  var ICONS = {
    'search': [['c', 11, 11, 7], 'm20 20-4-4'],
    'home': ['M3 10.5 12 3l9 7.5', 'M5 9v12h14V9', 'M10 21v-6h4v6'],
    'policy': ['M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z', 'M14 3v5h5', 'M9 13h6', 'M9 17h4'],
    'claim': [['r', 8, 2.5, 8, 4, 1], 'M16 4.5h1.5A1.5 1.5 0 0 1 19 6v13.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5V6a1.5 1.5 0 0 1 1.5-1.5H8', 'm9 14 2 2 4-4'],
    'users': [['c', 9, 8, 3.5], 'M3 20a6 6 0 0 1 12 0', 'M16 4.6a3.5 3.5 0 0 1 0 6.8', 'M18 14.3a6 6 0 0 1 3 5.7'],
    'user': [['c', 12, 8, 4], 'M4 21a8 8 0 0 1 16 0'],
    'wallet': [['r', 2.5, 6, 19, 12, 2], ['c', 12, 12, 2.5], 'M6 12h.01', 'M18 12h.01'],
    'chart': ['M3 21h18', 'M6 18v-5', 'M10 18V9', 'M14 18v-7', 'M18 18V5'],
    'bell': ['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9', 'M10.3 21a1.94 1.94 0 0 0 3.4 0'],
    'sliders': ['M4 7h9', 'M17 7h3', ['c', 15, 7, 2], 'M4 17h3', 'M11 17h9', ['c', 9, 17, 2]],
    'help': [['c', 12, 12, 9], 'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3', 'M12 17h.01'],
    'plus': ['M12 5v14', 'M5 12h14'],
    'plus-circle': [['c', 12, 12, 9], 'M12 8v8', 'M8 12h8'],
    'minus': ['M5 12h14'],
    'x': ['M18 6 6 18', 'm6 6 12 12'],
    'check': ['M20 6 9 17l-5-5'],
    'chevron-down': ['m6 9 6 6 6-6'],
    'chevron-up': ['m6 15 6-6 6 6'],
    'chevron-left': ['m15 18-6-6 6-6'],
    'chevron-right': ['m9 18 6-6-6-6'],
    'info': [['c', 12, 12, 9], 'M12 16v-5', 'M12 8h.01'],
    'alert': ['M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', 'M12 9v4', 'M12 17h.01'],
    'alert-octagon': ['M7.9 2h8.2L22 7.9v8.2L16.1 22H7.9L2 16.1V7.9z', 'M12 8v4', 'M12 16h.01'],
    'lightbulb': ['M9 18h6', 'M10 22h4', 'M15.1 14c.2-1 .7-1.7 1.4-2.5A6 6 0 1 0 6 8c0 1.3.4 2.5 1.5 3.5.7.8 1.2 1.5 1.4 2.5'],
    'filter': ['M3 6h18', 'M7 12h10', 'M10 18h4'],
    'more': [['d', 5, 12, 1.25], ['d', 12, 12, 1.25], ['d', 19, 12, 1.25]],
    'copy': [['r', 9, 9, 12, 12, 2], 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'],
    'export': ['M12 3v12', 'm7 8 5-5 5 5', 'M20 15v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4'],
    'clock': [['c', 12, 12, 9], 'M12 7v5l3 2'],
    'mail': [['r', 2, 4, 20, 16, 2], 'm22 7-10 6L2 7'],
    'refresh': ['M3 12a9 9 0 0 1 15-6.7L21 8', 'M21 3v5h-5', 'M21 12a9 9 0 0 1-15 6.7L3 16', 'M3 21v-5h5'],
    'layers': ['m12 2 10 5-10 5L2 7z', 'm2 12 10 5 10-5', 'm2 17 10 5 10-5'],
    'hospital': ['M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16', 'M3 21h18', 'M12 7v6', 'M9 10h6', 'M10 21v-4h4v4'],
    'briefcase': [['r', 2, 7, 20, 14, 2], 'M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2', 'M2 13h20'],
    'arrow-right': ['M5 12h14', 'm12 5 7 7-7 7'],
    'arrow-up-right': ['M7 17 17 7', 'M7 7h10v10'],
    'arrow-down-right': ['m7 7 10 10', 'M17 7v10H7'],
    'external': ['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'],
    'calendar': [['r', 3, 4, 18, 18, 2], 'M16 2v4', 'M8 2v4', 'M3 10h18'],
    'lock': [['r', 4, 11, 16, 10, 2], 'M8 11V7a4 4 0 0 1 8 0v4'],
    'ban': [['c', 12, 12, 9], 'm5.6 5.6 12.8 12.8'],
    'receipt': ['M4 2v20l3-2 2.5 2 2.5-2 2.5 2 2.5-2 3 2V2l-3 2-2.5-2L12 4 9.5 2 7 4z', 'M8 9h8', 'M8 13h6'],
    'shield': ['M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10z'],
    'shield-check': ['M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10z', 'm9 12 2 2 4-4'],
    'grid': [['r', 3, 3, 7, 7, 1], ['r', 14, 3, 7, 7, 1], ['r', 3, 14, 7, 7, 1], ['r', 14, 14, 7, 7, 1]],
    'terminal': [['r', 2, 4, 20, 16, 2], 'm6 9 3 3-3 3', 'M12 15h5']
  };

  function Icon(p) {
    var size = p.size || 20;
    var spec = ICONS[p.name] || ICONS.info;
    var kids = spec.map(function (s, i) {
      if (typeof s === 'string') return h('path', { key: i, d: s });
      if (s[0] === 'c') return h('circle', { key: i, cx: s[1], cy: s[2], r: s[3] });
      if (s[0] === 'd') return h('circle', { key: i, cx: s[1], cy: s[2], r: s[3], fill: 'currentColor', stroke: 'none' });
      return h('rect', { key: i, x: s[1], y: s[2], width: s[3], height: s[4], rx: s[5] || 0 });
    });
    return h('svg', {
      className: cx('bs-icon', p.className), width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
      stroke: 'currentColor', strokeWidth: p.strokeWidth || 1.75, strokeLinecap: 'round', strokeLinejoin: 'round',
      role: p.title ? 'img' : undefined, 'aria-hidden': p.title ? undefined : true, focusable: 'false'
    }, p.title ? h('title', null, p.title) : null, kids);
  }
  Icon.names = Object.keys(ICONS);

  /* ---------- Actions ---------- */
  function Button(p) {
    var variant = p.variant || 'secondary', size = p.size || 'md';
    var rest = omit(p, ['variant', 'size', 'icon', 'iconRight', 'shortcut', 'children', 'className', 'block']);
    var is = size === 'sm' ? 16 : 18;
    return h('button', Object.assign({ type: 'button' }, rest, {
      className: cx('bs-btn', 'bs-btn--' + variant, 'bs-btn--' + size, p.block && 'bs-btn--block', p.className)
    }),
      p.icon ? h(Icon, { name: p.icon, size: is }) : null,
      p.children != null ? h('span', { className: 'bs-btn__label' }, p.children) : null,
      p.iconRight ? h(Icon, { name: p.iconRight, size: 16 }) : null,
      p.shortcut ? h('kbd', { className: 'bs-kbd', 'aria-hidden': true }, p.shortcut) : null);
  }

  function IconButton(p) {
    var size = p.size || 'md';
    var rest = omit(p, ['icon', 'label', 'variant', 'size', 'dot', 'className']);
    return h('button', Object.assign({ type: 'button' }, rest, {
      'aria-label': p.label, title: p.label,
      className: cx('bs-iconbtn', 'bs-iconbtn--' + (p.variant || 'ghost'), 'bs-iconbtn--' + size, p.className)
    }), h(Icon, { name: p.icon, size: size === 'sm' ? 16 : 20 }), p.dot ? h('span', { className: 'bs-iconbtn__dot', 'aria-hidden': true }) : null);
  }

  /* ---------- Status ---------- */
  function Badge(p) {
    return h('span', { className: cx('bs-badge', 'bs-badge--' + (p.tone || 'neutral'), p.className) },
      p.icon ? h(Icon, { name: p.icon, size: 14 }) : null, p.children);
  }

  /* ---------- Forms ---------- */
  function SearchField(p) {
    var rest = omit(p, ['label', 'shortcut', 'className', 'size']);
    return h('label', { className: cx('bs-search', p.size === 'lg' && 'bs-search--lg', p.className) },
      h(Icon, { name: 'search', size: 18 }),
      h('input', Object.assign({ type: 'search', 'aria-label': p.label || p.placeholder || 'Search' }, rest)),
      p.shortcut ? h('kbd', { className: 'bs-kbd', 'aria-hidden': true }, p.shortcut) : null);
  }

  function Checkbox(p) {
    var rest = omit(p, ['label', 'indeterminate', 'className', 'description']);
    return h('label', { className: cx('bs-check', p.disabled && 'is-disabled', p.className) },
      h('input', Object.assign({ type: 'checkbox', className: 'bs-check__input' }, rest, {
        ref: function (el) { if (el) el.indeterminate = !!p.indeterminate; }
      })),
      h('span', { className: 'bs-check__box', 'aria-hidden': true }, h(Icon, { name: p.indeterminate ? 'minus' : 'check', size: 12, strokeWidth: 2.5 })),
      p.label ? h('span', { className: 'bs-check__text' }, h('span', { className: 'bs-check__label' }, p.label),
        p.description ? h('span', { className: 'bs-check__desc' }, p.description) : null) : null);
  }

  function Toggle(p) {
    var st = useState(!!p.defaultChecked);
    var id = useId();
    var on = p.checked != null ? p.checked : st[0];
    function flip() { if (p.disabled) return; if (p.checked == null) st[1](!on); if (p.onChange) p.onChange(!on); }
    var sw = h('button', {
      type: 'button', role: 'switch', 'aria-checked': on, disabled: p.disabled,
      'aria-labelledby': p.label ? id + '-l' : undefined, 'aria-label': p.label ? undefined : p['aria-label'],
      'aria-describedby': p.description ? id + '-d' : undefined,
      className: cx('bs-toggle', on && 'is-on'), onClick: flip
    }, h('span', { className: 'bs-toggle__knob' }));
    if (!p.label) return sw;
    return h('div', { className: cx('bs-toggle-row', p.disabled && 'is-disabled') }, sw,
      h('div', { className: 'bs-toggle-row__text' },
        h('span', { id: id + '-l', className: 'bs-toggle-row__label', onClick: flip }, p.label, p.trailing || null),
        p.description ? h('span', { id: id + '-d', className: 'bs-toggle-row__desc' }, p.description) : null));
  }

  function SegmentedControl(p) {
    var opts = p.options || [];
    var st = useState(p.defaultValue != null ? p.defaultValue : (opts[0] && opts[0].value));
    var v = p.value != null ? p.value : st[0];
    return h('div', { className: 'bs-seg', role: 'radiogroup', 'aria-label': p.label },
      opts.map(function (o) {
        var sel = o.value === v;
        return h('button', {
          key: o.value, type: 'button', role: 'radio', 'aria-checked': sel,
          className: cx('bs-seg__item', sel && 'is-selected'),
          onClick: function () { if (p.value == null) st[1](o.value); if (p.onChange) p.onChange(o.value); }
        }, o.label);
      }));
  }

  function FilterChip(p) {
    var applied = p.value != null && p.value !== '';
    return h('span', { className: cx('bs-chip', applied ? 'is-applied' : 'is-empty') },
      h('button', { type: 'button', className: 'bs-chip__main', onClick: p.onClick, 'aria-haspopup': 'dialog' },
        applied ? null : h(Icon, { name: 'plus-circle', size: 16 }),
        h('span', { className: 'bs-chip__label' }, p.label),
        applied ? h('span', { className: 'bs-chip__sep', 'aria-hidden': true }) : null,
        applied ? h('span', { className: 'bs-chip__value' }, p.value) : null,
        applied ? h(Icon, { name: 'chevron-down', size: 14 }) : null),
      applied && p.onClear ? h('button', { type: 'button', className: 'bs-chip__clear', 'aria-label': 'Clear ' + p.label, onClick: p.onClear }, h(Icon, { name: 'x', size: 14 })) : null);
  }

  function OptionCard(p) {
    var rest = omit(p, ['title', 'description', 'icon', 'className']);
    return h('label', { className: cx('bs-option', p.disabled && 'is-disabled', p.className) },
      h('input', Object.assign({ type: 'radio', className: 'bs-option__input' }, rest)),
      h('span', { className: 'bs-option__radio', 'aria-hidden': true }),
      h('span', { className: 'bs-option__text' },
        h('span', { className: 'bs-option__title' }, p.title),
        p.description ? h('span', { className: 'bs-option__desc' }, p.description) : null),
      p.icon ? h('span', { className: 'bs-option__icon', 'aria-hidden': true }, h(Icon, { name: p.icon, size: 20 })) : null);
  }

  /* ---------- Navigation ---------- */
  function SideNav(p) {
    var ex = useState(p.defaultExpanded || []);
    var expanded = ex[0];
    function toggle(id) { ex[1](expanded.indexOf(id) >= 0 ? expanded.filter(function (x) { return x !== id; }) : expanded.concat([id])); }
    function go(e, item) { if (!item.href) e.preventDefault(); if (p.onNavigate) p.onNavigate(item.id); }
    return h('nav', { className: cx('bs-nav', p.className), 'aria-label': p.label || 'Main' },
      p.account ? h('button', { type: 'button', className: 'bs-nav__account', onClick: p.onAccountClick },
        h('span', { className: 'bs-nav__avatar', 'aria-hidden': true }, p.account.initials || p.account.name.charAt(0)),
        h('span', { className: 'bs-nav__acct-text' },
          h('span', { className: 'bs-nav__acct-name' }, p.account.name),
          p.account.detail ? h('span', { className: 'bs-nav__acct-detail' }, p.account.detail) : null),
        h(Icon, { name: 'chevron-down', size: 16, className: 'bs-nav__chev' })) : null,
      (p.sections || []).map(function (sec, si) {
        return h('div', { key: si, className: 'bs-nav__section' },
          sec.title ? h('div', { className: 'bs-nav__heading' }, sec.title) : null,
          h('ul', { className: 'bs-nav__list' }, sec.items.map(function (it) {
            var kids = it.children && it.children.length;
            var open = kids && expanded.indexOf(it.id) >= 0;
            var active = it.id === p.activeId;
            var childActive = kids && it.children.some(function (c) { return c.id === p.activeId; });
            return h('li', { key: it.id },
              kids
                ? h('button', { type: 'button', className: cx('bs-nav__item', childActive && !open && 'has-active'), 'aria-expanded': !!open, onClick: function () { toggle(it.id); } },
                  it.icon ? h(Icon, { name: it.icon, size: 20 }) : null,
                  h('span', { className: 'bs-nav__label' }, it.label),
                  h(Icon, { name: open ? 'chevron-up' : 'chevron-down', size: 16, className: 'bs-nav__chev' }))
                : h('a', { href: it.href || '#', className: cx('bs-nav__item', active && 'is-active'), 'aria-current': active ? 'page' : undefined, onClick: function (e) { go(e, it); } },
                  it.icon ? h(Icon, { name: it.icon, size: 20 }) : null,
                  h('span', { className: 'bs-nav__label' }, it.label),
                  it.count != null ? h('span', { className: 'bs-nav__count' }, it.count) : null),
              open ? h('ul', { className: 'bs-nav__sub' }, it.children.map(function (c) {
                var a = c.id === p.activeId;
                return h('li', { key: c.id }, h('a', { href: c.href || '#', className: cx('bs-nav__subitem', a && 'is-active'), 'aria-current': a ? 'page' : undefined, onClick: function (e) { go(e, c); } },
                  c.label, c.flag ? h('span', { className: 'bs-nav__flag' }, c.flag) : null));
              })) : null);
          })));
      }),
      p.footer ? h('div', { className: 'bs-nav__footer' }, p.footer) : null);
  }

  function ProgressRing(p) {
    var r = 8, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, p.value || 0));
    return h('svg', { className: 'bs-ring', width: 20, height: 20, viewBox: '0 0 20 20', 'aria-hidden': true },
      h('circle', { className: 'bs-ring__track', cx: 10, cy: 10, r: r }),
      h('circle', { className: 'bs-ring__value', cx: 10, cy: 10, r: r, strokeDasharray: (c * v) + ' ' + c, transform: 'rotate(-90 10 10)' }));
  }

  function TopBar(p) {
    return h('header', { className: cx('bs-topbar', p.className) },
      h(SearchField, { placeholder: p.searchPlaceholder || 'Search', shortcut: '/', className: 'bs-topbar__search' }),
      h('div', { className: 'bs-topbar__actions' },
        p.setup ? h('button', { type: 'button', className: 'bs-setup', onClick: p.setup.onClick, 'aria-label': (p.setup.label || 'Setup guide') + ', ' + Math.round((p.setup.value || 0) * 100) + '% done' },
          h('span', null, p.setup.label || 'Setup guide'), h(ProgressRing, { value: p.setup.value })) : null,
        p.children));
  }

  function Tabs(p) {
    var items = p.items || [];
    var st = useState(p.defaultValue || (items[0] && items[0].id));
    var v = p.value != null ? p.value : st[0];
    return h('div', { className: cx('bs-tabs', p.className), role: 'tablist', 'aria-label': p.label },
      items.map(function (it) {
        var sel = it.id === v;
        return h('button', {
          key: it.id, type: 'button', role: 'tab', 'aria-selected': sel, tabIndex: sel ? 0 : -1,
          className: cx('bs-tabs__tab', sel && 'is-selected'),
          onClick: function () { if (p.value == null) st[1](it.id); if (p.onChange) p.onChange(it.id); }
        }, it.label, it.count != null ? h('span', { className: 'bs-tabs__count' }, it.count) : null);
      }));
  }

  function FilterTabs(p) {
    var items = p.items || [];
    var st = useState(p.defaultValue || (items[0] && items[0].id));
    var v = p.value != null ? p.value : st[0];
    return h('div', { className: cx('bs-ftabs', p.className), role: 'radiogroup', 'aria-label': p.label || 'Filter' },
      items.map(function (it) {
        var sel = it.id === v;
        return h('button', {
          key: it.id, type: 'button', role: 'radio', 'aria-checked': sel,
          className: cx('bs-ftabs__tab', sel && 'is-selected'),
          onClick: function () { if (p.value == null) st[1](it.id); if (p.onChange) p.onChange(it.id); }
        }, it.label, it.count != null ? h('span', { className: 'bs-ftabs__count' }, it.count) : null);
      }),
      p.onMore ? h('button', { type: 'button', className: 'bs-ftabs__tab bs-ftabs__more', 'aria-label': 'More filters', onClick: p.onMore }, h(Icon, { name: 'more', size: 18 })) : null);
  }

  function Pagination(p) {
    var noun = p.noun || 'results';
    var fmt = function (n) { return Number(n).toLocaleString('en-GB'); };
    return h('div', { className: 'bs-pager' },
      h('button', { type: 'button', className: 'bs-pager__btn', 'aria-label': 'Previous page', disabled: p.from <= 1, onClick: p.onPrev }, h(Icon, { name: 'chevron-left', size: 16 })),
      h('button', { type: 'button', className: 'bs-pager__btn', 'aria-label': 'Next page', disabled: p.to >= p.total, onClick: p.onNext }, h(Icon, { name: 'chevron-right', size: 16 })),
      h('span', { className: 'bs-pager__count', 'aria-live': 'polite' }, p.total === 0 ? 'No ' + noun : fmt(p.from) + '–' + fmt(p.to) + ' of ' + fmt(p.total) + ' ' + noun));
  }

  function Stepper(p) {
    function mark(s) {
      return h('span', { className: 'bs-step__mark', 'aria-hidden': true }, s === 'complete' ? h(Icon, { name: 'check', size: 14, strokeWidth: 2.5 }) : null);
    }
    var said = { complete: ' (done)', current: ' (current step)', upcoming: '' };
    return h('ol', { className: 'bs-stepper', 'aria-label': p.label || 'Progress' },
      (p.steps || []).map(function (s, i) {
        var st = s.status || 'upcoming';
        return h('li', { key: i, className: cx('bs-step', 'is-' + st) },
          h('div', { className: 'bs-step__row', 'aria-current': st === 'current' && !s.children ? 'step' : undefined },
            mark(st), h('span', { className: 'bs-step__label' }, s.label), h('span', { className: 'bs-sr' }, said[st])),
          s.children ? h('ol', { className: 'bs-step__sub' }, s.children.map(function (c, j) {
            var cs = c.status || 'upcoming';
            return h('li', { key: j, className: cx('bs-substep', 'is-' + cs), 'aria-current': cs === 'current' ? 'step' : undefined },
              h('span', { className: 'bs-substep__dot', 'aria-hidden': true }), c.label, h('span', { className: 'bs-sr' }, said[cs]));
          })) : null);
      }));
  }

  /* ---------- Data display ---------- */
  function DataTable(p) {
    var cols = p.columns || [], rows = p.rows || [];
    var keyOf = p.rowKey || function (r) { return r.id; };
    var st = useState(p.defaultSelected || []);
    var sel = p.selected || st[0];
    function setSel(n) { if (!p.selected) st[1](n); if (p.onSelectionChange) p.onSelectionChange(n); }
    var all = rows.length > 0 && sel.length === rows.length;
    var some = sel.length > 0 && !all;
    var span = cols.length + (p.selectable ? 1 : 0);
    function cellClass(c) { return cx(c.align === 'right' && 'is-right', c.mono && 'is-mono', c.strong && 'is-strong', c.muted && 'is-muted', c.truncate && 'is-truncate'); }
    return h('div', { className: cx('bs-table-wrap', p.className) },
      h('div', { className: 'bs-table-scroll' },
        h('table', { className: 'bs-table' },
          p.caption ? h('caption', { className: 'bs-sr' }, p.caption) : null,
          h('thead', null, h('tr', null,
            p.selectable ? h('th', { className: 'bs-table__check', scope: 'col' }, h(Checkbox, { 'aria-label': 'Select all rows', checked: all, indeterminate: some, onChange: function () { setSel(all ? [] : rows.map(keyOf)); } })) : null,
            cols.map(function (c) { return h('th', { key: c.key, scope: 'col', className: cellClass(c), style: c.width ? { width: c.width } : undefined }, c.header); }))),
          h('tbody', null,
            rows.length === 0
              ? h('tr', null, h('td', { colSpan: span, className: 'bs-table__empty' }, p.empty || 'Nothing here yet.'))
              : rows.map(function (r) {
                var k = keyOf(r), isSel = sel.indexOf(k) >= 0;
                return h('tr', { key: k, className: cx(isSel && 'is-selected', p.onRowClick && 'is-clickable'), onClick: p.onRowClick ? function () { p.onRowClick(r); } : undefined },
                  p.selectable ? h('td', { className: 'bs-table__check', onClick: function (e) { e.stopPropagation(); } },
                    h(Checkbox, { 'aria-label': 'Select ' + (p.rowLabel ? p.rowLabel(r) : 'row'), checked: isSel, onChange: function () { setSel(isSel ? sel.filter(function (x) { return x !== k; }) : sel.concat([k])); } })) : null,
                  cols.map(function (c) { return h('td', { key: c.key, className: cellClass(c) }, c.render ? c.render(r) : r[c.key]); }));
              })))),
      p.footer ? h('div', { className: 'bs-table-foot' }, p.footer) : null);
  }

  function MetricTile(p) {
    return h('div', { className: cx('bs-metric', p.className) },
      h('div', { className: 'bs-metric__label' }, p.label,
        p.info ? h('span', { className: 'bs-metric__info', title: p.info }, h(Icon, { name: 'info', size: 14, title: p.info })) : null),
      h('div', { className: 'bs-metric__value' }, p.value),
      (p.sub || p.delta) ? h('div', { className: 'bs-metric__sub' },
        p.delta ? h('span', { className: cx('bs-delta', 'is-' + (p.delta.tone || 'neutral')) },
          h(Icon, { name: p.delta.direction === 'down' ? 'arrow-down-right' : 'arrow-up-right', size: 14 }), p.delta.label) : null,
        p.sub ? h('span', null, p.sub) : null) : null);
  }

  function niceMax(v) {
    if (!(v > 0)) return 4;
    var step = v / 4, e = Math.pow(10, Math.floor(Math.log10(step))), f = step / e;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e * 4;
  }
  function compact(n) {
    var a = Math.abs(n);
    if (a >= 1e9) return +(n / 1e9).toFixed(1) + 'B';
    if (a >= 1e6) return +(n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return +(n / 1e3).toFixed(1) + 'K';
    return String(+n.toFixed(2));
  }

  function ChartCard(p) {
    var labels = p.labels || [], series = p.series || [], type = p.type || 'bar';
    var n = Math.max(labels.length, series[0] ? series[0].values.length : 0) || 1;
    var stacked = type === 'bar' && p.stacked;
    var peak = 0;
    for (var i = 0; i < n; i++) {
      if (stacked) { var s = 0; series.forEach(function (se) { s += se.values[i] || 0; }); peak = Math.max(peak, s); }
      else series.forEach(function (se) { peak = Math.max(peak, se.values[i] || 0); });
    }
    var max = p.max || niceMax(peak);
    var fmtTick = p.formatTick || compact;
    var W = n * 10, H = 100;
    var col = function (si) { return (series[si] && series[si].color) || 'var(--chart-' + (si + 1) + ')'; };
    var grid = [0, 25, 50, 75, 100].map(function (y) { return h('line', { key: 'g' + y, x1: 0, x2: W, y1: y, y2: y, className: y === 100 ? 'bs-chart__base' : 'bs-chart__grid', vectorEffect: 'non-scaling-stroke' }); });
    var marks = [];
    if (type === 'bar') {
      for (var b = 0; b < n; b++) {
        if (stacked) {
          var acc = 0;
          series.forEach(function (se, si) {
            var v = se.values[b] || 0, hgt = v / max * H;
            marks.push(h('rect', { key: b + '-' + si, x: b * 10 + 2, y: H - acc - hgt, width: 6, height: hgt, style: { fill: col(si) } }));
            acc += hgt;
          });
        } else {
          var w = 6 / series.length;
          series.forEach(function (se, si) {
            var v = se.values[b] || 0, hgt = v / max * H;
            marks.push(h('rect', { key: b + '-' + si, x: b * 10 + 2 + si * w, y: H - hgt, width: w - (series.length > 1 ? 0.3 : 0), height: hgt, style: { fill: col(si) } }));
          });
        }
      }
    } else {
      series.forEach(function (se, si) {
        var pts = se.values.map(function (v, k) { return ((k + 0.5) * 10) + ',' + (H - (v || 0) / max * H); }).join(' ');
        marks.push(h('polyline', { key: 'l' + si, points: pts, className: cx('bs-chart__line', se.dashed && 'is-dashed'), style: { stroke: col(si) }, vectorEffect: 'non-scaling-stroke' }));
      });
    }
    var ticks = [1, 0.75, 0.5, 0.25, 0].map(function (f) { return fmtTick(max * f); });
    return h('section', { className: cx('bs-chart', p.className), 'aria-label': p.title },
      h('div', { className: 'bs-chart__head' },
        h('div', null,
          h('h3', { className: 'bs-chart__title' }, p.title),
          p.value != null ? h('div', { className: 'bs-chart__value' }, p.value, p.sub ? h('span', { className: 'bs-chart__sub' }, p.sub) : null) : null),
        p.action || null),
      h('div', { className: 'bs-chart__plot' },
        h('svg', { className: 'bs-chart__svg', viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', role: 'img', 'aria-label': p.summary || p.title }, grid, marks),
        h('div', { className: 'bs-chart__yaxis', 'aria-hidden': true }, ticks.map(function (t, k) { return h('span', { key: k }, t); })),
        h('div', { className: 'bs-chart__xaxis', 'aria-hidden': true, style: { gridTemplateColumns: 'repeat(' + n + ', 1fr)' } },
          labels.map(function (l, k) { return h('span', { key: k }, (p.labelEvery && k % p.labelEvery !== 0) ? '' : l); }))),
      series.length > 1 ? h('ul', { className: 'bs-chart__legend' }, series.map(function (se, si) {
        return h('li', { key: si }, h('span', { className: cx('bs-chart__swatch', type === 'line' && 'is-line', se.dashed && 'is-dashed'), style: { background: col(si), color: col(si) } }), se.name);
      })) : null);
  }

  function ControlRow(p) {
    var link = !!(p.onClick || p.href);
    return h(link ? 'a' : 'div', {
      href: link ? (p.href || '#') : undefined, className: cx('bs-control', link && 'is-link', p.className),
      onClick: p.onClick ? function (e) { if (!p.href) e.preventDefault(); p.onClick(e); } : undefined
    },
      h('span', { className: 'bs-control__icon', 'aria-hidden': true }, h(Icon, { name: p.icon || 'shield', size: 20 })),
      h('span', { className: 'bs-control__text' },
        h('span', { className: 'bs-control__title' }, p.title),
        p.description ? h('span', { className: 'bs-control__desc' }, p.description) : null),
      p.status ? h(Badge, { tone: p.status.tone }, p.status.label) : null,
      p.trailing || null,
      link ? h(Icon, { name: 'chevron-right', size: 18, className: 'bs-control__chev' }) : null);
  }

  function CopyField(p) {
    var st = useState(false);
    var shown = p.masked ? p.value.slice(0, p.visible || 8) + '••••••' : p.value;
    function copy() {
      try { if (navigator.clipboard) navigator.clipboard.writeText(p.value).catch(function () {}); } catch (e) {}
      st[1](true); setTimeout(function () { st[1](false); }, 1600);
    }
    return h('div', { className: cx('bs-copy', p.className) },
      p.label ? h('span', { className: 'bs-copy__label' }, p.label) : null,
      h('span', { className: 'bs-copy__field' },
        h('code', { className: 'bs-copy__value' }, shown),
        h('button', { type: 'button', className: 'bs-copy__btn', 'aria-label': 'Copy ' + (p.label || 'value'), onClick: copy }, h(Icon, { name: st[0] ? 'check' : 'copy', size: 16 }))),
      h('span', { className: 'bs-sr', 'aria-live': 'polite' }, st[0] ? 'Copied' : ''));
  }

  /* ---------- Feedback ---------- */
  function EnvBanner(p) {
    return h('div', { className: 'bs-env', role: 'status' },
      h('span', { className: 'bs-env__mode' }, h('span', { className: 'bs-env__dot', 'aria-hidden': true }), p.label || 'Test environment'),
      h('span', { className: 'bs-env__msg' }, p.children || 'Data here is not real, and nothing reaches members, insurers or providers.'),
      p.action ? h('button', { type: 'button', className: 'bs-env__action', onClick: p.action.onClick }, p.action.label) : h('span', null));
  }

  var CALLOUT_ICON = { tip: 'lightbulb', info: 'info', warning: 'alert', danger: 'alert-octagon' };
  function Callout(p) {
    var tone = p.tone || 'tip';
    var st = useState(false);
    if (st[0]) return null;
    return h('div', { className: cx('bs-callout', 'bs-callout--' + tone, p.className) },
      h(Icon, { name: p.icon || CALLOUT_ICON[tone], size: 20, className: 'bs-callout__icon' }),
      h('div', { className: 'bs-callout__body' },
        p.title ? h('div', { className: 'bs-callout__title' }, p.title) : null,
        p.children ? h('div', { className: 'bs-callout__text' }, p.children) : null),
      p.action ? h('button', { type: 'button', className: 'bs-link', onClick: p.action.onClick }, p.action.label) : null,
      p.dismissible ? h(IconButton, { icon: 'x', label: 'Dismiss', size: 'sm', onClick: function () { st[1](true); if (p.onDismiss) p.onDismiss(); } }) : null);
  }

  function EmptyState(p) {
    return h('div', { className: cx('bs-empty', p.className) },
      h('span', { className: 'bs-empty__icon', 'aria-hidden': true }, h(Icon, { name: p.icon || 'search', size: 24 })),
      h('h3', { className: 'bs-empty__title' }, p.title),
      p.description ? h('p', { className: 'bs-empty__desc' }, p.description) : null,
      p.action ? h('div', { className: 'bs-empty__action' }, p.action) : null);
  }

  /* ---------- Layout ---------- */
  function PageHeader(p) {
    return h('div', { className: cx('bs-pagehead', p.className) },
      h('div', { className: 'bs-pagehead__row' },
        h('div', { className: 'bs-pagehead__text' },
          h('h1', { className: 'bs-pagehead__title' }, p.title,
            p.meta ? h('span', { className: 'bs-pagehead__meta' }, p.meta) : null,
            p.flag ? h(Badge, { tone: 'info' }, p.flag) : null),
          p.description ? h('p', { className: 'bs-pagehead__desc' }, p.description) : null),
        p.actions ? h('div', { className: 'bs-pagehead__actions' }, p.actions) : null),
      p.tabs || null);
  }

  function Panel(p) {
    return h('section', { className: cx('bs-panel', p.tone === 'sunken' && 'bs-panel--sunken', p.flush && 'bs-panel--flush', p.className) },
      (p.title || p.actions) ? h('div', { className: 'bs-panel__head' },
        p.title ? h('h2', { className: 'bs-panel__title' }, p.title) : h('span'),
        p.actions ? h('div', { className: 'bs-panel__actions' }, p.actions) : null) : null,
      p.description ? h('p', { className: 'bs-panel__desc' }, p.description) : null,
      p.children);
  }

  function FeatureCard(p) {
    return h('div', { className: cx('bs-feature', p.className) },
      p.icon ? h('span', { className: 'bs-feature__icon', 'aria-hidden': true }, h(Icon, { name: p.icon, size: 20 })) : null,
      h('h3', { className: 'bs-feature__title' }, p.title),
      p.description ? h('p', { className: 'bs-feature__desc' }, p.description) : null,
      p.action ? h('div', { className: 'bs-feature__action' },
        h(Button, { size: 'sm', variant: 'secondary', iconRight: p.action.external ? 'external' : undefined, onClick: p.action.onClick }, p.action.label)) : null);
  }

  function FlowSteps(p) {
    return h('div', { className: cx('bs-flow', p.className) },
      h('div', { className: 'bs-flow__trigger' },
        h('span', { className: 'bs-flow__eyebrow' }, p.eyebrow || 'When'),
        h('span', { className: 'bs-flow__event' }, p.trigger)),
      h('ol', { className: 'bs-flow__steps' }, (p.steps || []).map(function (s, i) {
        if (s.wait) return h('li', { key: i, className: 'bs-flow__wait' }, h(Icon, { name: 'clock', size: 16 }), s.wait);
        return h('li', { key: i, className: 'bs-flow__step' },
          h('span', { className: 'bs-flow__icon', 'aria-hidden': true }, h(Icon, { name: s.icon || 'refresh', size: 18 })),
          h('span', { className: 'bs-flow__text' },
            h('span', { className: 'bs-flow__title' }, s.title),
            s.detail ? h('span', { className: 'bs-flow__detail' }, s.detail) : null),
          s.actions || null);
      })));
  }

  /* ---------- Form fields ---------- */
  function describedBy(id, p) { return [p.hint && id + '-hint', p.error && id + '-error'].filter(Boolean).join(' ') || undefined; }

  function Field(p) {
    var Tag = p.as || 'div';
    return h(Tag, { className: cx('bs-field', p.error && 'is-invalid', p.disabled && 'is-disabled', p.className), 'aria-describedby': p.as === 'fieldset' ? describedBy(p.id, p) : undefined },
      p.label ? h(p.as === 'fieldset' ? 'legend' : 'label', { className: 'bs-field__label', htmlFor: p.as === 'fieldset' ? undefined : p.id },
        p.label, p.optional ? h('span', { className: 'bs-field__optional' }, 'Optional') : null) : null,
      p.hint ? h('div', { id: p.id + '-hint', className: 'bs-field__hint' }, p.hint) : null,
      p.children,
      p.error ? h('div', { id: p.id + '-error', className: 'bs-field__error' }, h(Icon, { name: 'alert-octagon', size: 16 }), h('span', null, p.error)) : null,
      p.counter || null);
  }

  var FIELD_KEYS = ['label', 'hint', 'error', 'optional', 'prefix', 'suffix', 'className', 'id', 'width', 'mono', 'options', 'placeholder', 'counter'];

  function TextField(p) {
    var auto = useId(), id = p.id || auto;
    var rest = omit(p, FIELD_KEYS);
    return h(Field, { id: id, label: p.label, hint: p.hint, error: p.error, optional: p.optional, disabled: p.disabled, className: cx(p.width && 'bs-w-' + p.width, p.className) },
      h('div', { className: cx('bs-input', p.disabled && 'is-disabled', p.readOnly && 'is-readonly') },
        p.prefix ? h('span', { className: 'bs-input__affix' }, p.prefix) : null,
        h('input', Object.assign({ type: 'text' }, rest, {
          id: id, placeholder: p.placeholder, 'aria-invalid': p.error ? true : undefined, 'aria-describedby': describedBy(id, p),
          className: cx('bs-input__control', p.mono && 'is-mono')
        })),
        p.suffix ? h('span', { className: 'bs-input__affix' }, p.suffix) : null));
  }

  function DateField(p) {
    return h(TextField, Object.assign({ width: 'medium' }, p, { type: 'date' }));
  }

  function SelectField(p) {
    var auto = useId(), id = p.id || auto;
    var rest = omit(p, FIELD_KEYS);
    if (p.placeholder && p.value == null && p.defaultValue == null) rest.defaultValue = '';
    return h(Field, { id: id, label: p.label, hint: p.hint, error: p.error, optional: p.optional, disabled: p.disabled, className: cx(p.width && 'bs-w-' + p.width, p.className) },
      h('div', { className: cx('bs-input', 'bs-select', p.disabled && 'is-disabled') },
        h('select', Object.assign({}, rest, { id: id, 'aria-invalid': p.error ? true : undefined, 'aria-describedby': describedBy(id, p), className: 'bs-input__control' }),
          p.placeholder ? h('option', { value: '', disabled: true }, p.placeholder) : null,
          (p.options || []).map(function (o) { return typeof o === 'string' ? h('option', { key: o, value: o }, o) : h('option', { key: o.value, value: o.value, disabled: o.disabled }, o.label); })),
        h(Icon, { name: 'chevron-down', size: 16, className: 'bs-select__chev' })));
  }

  function TextArea(p) {
    var auto = useId(), id = p.id || auto;
    var len = useState(String(p.value != null ? p.value : (p.defaultValue || '')).length);
    var rest = omit(p, FIELD_KEYS.concat(['onChange']));
    var n = p.value != null ? String(p.value).length : len[0];
    return h(Field, {
      id: id, label: p.label, hint: p.hint, error: p.error, optional: p.optional, disabled: p.disabled, className: p.className,
      counter: p.maxLength ? h('div', { className: cx('bs-field__counter', n >= p.maxLength && 'is-full'), 'aria-live': 'polite' }, n + ' of ' + p.maxLength + ' characters') : null
    },
      h('textarea', Object.assign({ rows: 4 }, rest, {
        id: id, placeholder: p.placeholder, 'aria-invalid': p.error ? true : undefined, 'aria-describedby': describedBy(id, p), className: 'bs-textarea',
        onChange: function (e) { len[1](e.target.value.length); if (p.onChange) p.onChange(e); }
      })));
  }

  function RadioGroup(p) {
    var auto = useId(), id = p.id || auto, name = p.name || id;
    var st = useState(p.defaultValue);
    var v = p.value != null ? p.value : st[0];
    return h(Field, { as: 'fieldset', id: id, label: p.label, hint: p.hint, error: p.error, optional: p.optional, className: p.className },
      h('div', { className: cx('bs-radios', p.inline && 'is-inline') }, (p.options || []).map(function (o) {
        return h('label', { key: o.value, className: cx('bs-radio', o.disabled && 'is-disabled') },
          h('input', { type: 'radio', className: 'bs-radio__input', name: name, value: o.value, checked: v === o.value, disabled: o.disabled,
            onChange: function () { if (p.value == null) st[1](o.value); if (p.onChange) p.onChange(o.value); } }),
          h('span', { className: 'bs-radio__mark', 'aria-hidden': true }),
          h('span', { className: 'bs-radio__text' },
            h('span', { className: 'bs-radio__label' }, o.label),
            o.description ? h('span', { className: 'bs-radio__desc' }, o.description) : null));
      })));
  }

  function FileDrop(p) {
    var auto = useId(), id = p.id || auto;
    var drag = useState(false);
    var ref = React.useRef(null);
    function pick(list) { if (p.onSelect && list && list.length) p.onSelect(Array.prototype.slice.call(list)); }
    return h(Field, { id: id, label: p.label, hint: p.hint, error: p.error, optional: p.optional, className: p.className },
      h('div', {
        className: cx('bs-drop', drag[0] && 'is-dragging', p.error && 'is-invalid'),
        onDragOver: function (e) { e.preventDefault(); if (!drag[0]) drag[1](true); },
        onDragLeave: function () { drag[1](false); },
        onDrop: function (e) { e.preventDefault(); drag[1](false); pick(e.dataTransfer.files); }
      },
        h('span', { className: 'bs-drop__icon', 'aria-hidden': true }, h(Icon, { name: 'export', size: 20 })),
        h('span', { className: 'bs-drop__text' },
          h('span', null, 'Drag files here or ', h('button', { type: 'button', className: 'bs-link', onClick: function () { if (ref.current) ref.current.click(); } }, 'choose files')),
          p.acceptLabel ? h('span', { className: 'bs-drop__accept' }, p.acceptLabel) : null),
        h('input', { ref: ref, id: id, type: 'file', className: 'bs-sr', tabIndex: -1, accept: p.accept, multiple: p.multiple !== false, 'aria-describedby': describedBy(id, p), onChange: function (e) { pick(e.target.files); } })),
      p.files && p.files.length ? h('ul', { className: 'bs-files' }, p.files.map(function (f) {
        var s = f.status || 'done';
        return h('li', { key: f.name, className: cx('bs-file', 'is-' + s) },
          h(Icon, { name: s === 'error' ? 'alert-octagon' : 'policy', size: 20, className: 'bs-file__icon' }),
          h('span', { className: 'bs-file__text' },
            h('span', { className: 'bs-file__name' }, f.name),
            h('span', { className: 'bs-file__meta' }, s === 'error' ? (f.error || 'Upload failed') : s === 'uploading' ? 'Uploading… ' + Math.round((f.progress || 0) * 100) + '%' : f.size),
            s === 'uploading' ? h('span', { className: 'bs-file__bar', 'aria-hidden': true }, h('span', { style: { width: Math.round((f.progress || 0) * 100) + '%' } })) : null),
          p.onRemove ? h(IconButton, { icon: 'x', label: 'Remove ' + f.name, size: 'sm', onClick: function () { p.onRemove(f); } }) : null);
      })) : null);
  }

  function FormSection(p) {
    return h('section', { className: cx('bs-fsec', p.className) },
      h('div', { className: 'bs-fsec__intro' },
        h('h2', { className: 'bs-fsec__title' }, p.title),
        p.description ? h('p', { className: 'bs-fsec__desc' }, p.description) : null),
      h('div', { className: cx('bs-fsec__fields', p.columns === 2 && 'is-2col') }, p.children));
  }

  function ActionBar(p) {
    return h('div', { className: cx('bs-actionbar', p.sticky && 'is-sticky', p.className) },
      h('div', { className: 'bs-actionbar__status', 'aria-live': 'polite' }, p.status || null),
      h('div', { className: 'bs-actionbar__actions' }, p.children));
  }

  /* ---------- Record display ---------- */
  function DescriptionList(p) {
    return h('dl', { className: cx('bs-dl', 'bs-dl--' + (p.columns || 2), p.className) }, (p.items || []).map(function (it, i) {
      var empty = it.value == null || it.value === '';
      return h('div', { key: i, className: cx('bs-dl__item', it.full && 'is-full') },
        h('dt', { className: 'bs-dl__term' }, it.label),
        h('dd', { className: cx('bs-dl__value', it.mono && 'is-mono', empty && 'is-empty') }, empty ? 'Not provided' : it.value));
    }));
  }

  function Timeline(p) {
    return h('ol', { className: cx('bs-timeline', p.className) }, (p.items || []).map(function (it, i) {
      return h('li', { key: i, className: cx('bs-tl', 'is-' + (it.tone || 'neutral')) },
        h('span', { className: 'bs-tl__dot', 'aria-hidden': true }, h(Icon, { name: it.icon || 'clock', size: 14 })),
        h('div', { className: 'bs-tl__body' },
          h('div', { className: 'bs-tl__title' }, it.title),
          it.meta ? h('div', { className: 'bs-tl__meta' }, it.meta) : null,
          it.body ? h('div', { className: 'bs-tl__text' }, it.body) : null));
    }));
  }

  function kes(n) { return 'KES ' + Number(n).toLocaleString('en-GB'); }
  function UsageMeter(p) {
    var used = p.used || 0, limit = p.limit || 0, r = limit > 0 ? used / limit : 0;
    var tone = p.tone || (r >= 1 ? 'danger' : r >= 0.8 ? 'warning' : 'brand');
    var fmt = p.format || kes;
    return h('div', { className: cx('bs-meter', 'is-' + tone, p.className) },
      h('div', { className: 'bs-meter__head' },
        h('span', { className: 'bs-meter__label' }, p.label),
        h('span', { className: 'bs-meter__value' }, fmt(used), h('span', { className: 'bs-meter__of' }, ' of ' + fmt(limit)))),
      h('div', { className: 'bs-meter__track', role: 'meter', 'aria-label': p.label, 'aria-valuemin': 0, 'aria-valuemax': limit, 'aria-valuenow': Math.min(used, limit), 'aria-valuetext': fmt(used) + ' of ' + fmt(limit) + ' used' },
        h('span', { className: 'bs-meter__fill', style: { width: Math.min(100, r * 100) + '%' } })),
      h('div', { className: 'bs-meter__sub' },
        h('span', { className: 'bs-meter__left' }, r >= 1 ? 'Limit reached' : fmt(Math.max(0, limit - used)) + ' left'),
        p.note ? h('span', null, p.note) : null));
  }

  /* ---------- Overlays: Dialog and Drawer ---------- */
  var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  function portal(el) { return window.ReactDOM && window.ReactDOM.createPortal ? window.ReactDOM.createPortal(el, document.body) : el; }

  function useModal(open, p, ref) {
    var close = React.useRef(p.onClose);
    close.current = p.onClose;
    React.useEffect(function () {
      if (!open) return undefined;
      var prev = document.activeElement;
      var node = ref.current;
      var timer = setTimeout(function () {
        if (!node || p.autoFocus === false) return;
        var target = (p.initialFocus && node.querySelector(p.initialFocus)) || node.querySelector('[data-autofocus]') || node.querySelector(FOCUSABLE) || node;
        target.focus({ preventScroll: true });
      }, 0);
      function onKey(e) {
        if (e.key === 'Escape' && p.dismissible !== false) { e.stopPropagation(); if (close.current) close.current(); return; }
        if (e.key !== 'Tab' || !node) return;
        var list = Array.prototype.filter.call(node.querySelectorAll(FOCUSABLE), function (el) { return el.getClientRects().length > 0; });
        if (!list.length) { e.preventDefault(); node.focus(); return; }
        var first = list[0], last = list[list.length - 1];
        if (!node.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      document.addEventListener('keydown', onKey, true);
      var overflow = document.body.style.overflow;
      if (p.lockScroll !== false) document.body.style.overflow = 'hidden';
      return function () {
        clearTimeout(timer);
        document.removeEventListener('keydown', onKey, true);
        document.body.style.overflow = overflow;
        if (p.autoFocus !== false && prev && prev.focus) prev.focus({ preventScroll: true });
      };
    }, [open]);
  }

  function backdropClose(p) {
    return function (e) { if (e.target === e.currentTarget && p.dismissible !== false && p.onClose) { e.preventDefault(); p.onClose(); } };
  }

  function Dialog(p) {
    var ref = React.useRef(null);
    var id = useId();
    useModal(!!p.open, p, ref);
    if (!p.open) return null;
    var danger = p.tone === 'danger';
    return portal(h('div', { className: 'bs-overlay', onMouseDown: backdropClose(p) },
      h('div', {
        ref: ref, role: danger ? 'alertdialog' : 'dialog', 'aria-modal': true, tabIndex: -1,
        'aria-labelledby': id + '-t', 'aria-describedby': p.description ? id + '-d' : undefined,
        className: cx('bs-dialog', 'bs-dialog--' + (p.size || 'md'), danger && 'is-danger', p.className)
      },
        h('div', { className: 'bs-dialog__head' },
          (danger || p.icon) ? h('span', { className: 'bs-dialog__icon', 'aria-hidden': true }, h(Icon, { name: p.icon || 'alert-octagon', size: 20 })) : null,
          h('div', { className: 'bs-dialog__titles' },
            h('h2', { id: id + '-t', className: 'bs-dialog__title' }, p.title),
            p.description ? h('p', { id: id + '-d', className: 'bs-dialog__desc' }, p.description) : null),
          p.dismissible !== false && p.onClose ? h(IconButton, { icon: 'x', label: 'Close', size: 'sm', className: 'bs-dialog__close', onClick: p.onClose }) : null),
        p.children ? h('div', { className: 'bs-dialog__body' }, p.children) : null,
        p.footer ? h('div', { className: 'bs-dialog__foot' }, p.footer) : null)));
  }

  function Drawer(p) {
    var ref = React.useRef(null);
    var id = useId();
    useModal(!!p.open, p, ref);
    if (!p.open) return null;
    return portal(h('div', { className: 'bs-overlay bs-overlay--drawer', onMouseDown: backdropClose(p) },
      h('div', {
        ref: ref, role: 'dialog', 'aria-modal': true, tabIndex: -1,
        'aria-labelledby': id + '-t', 'aria-describedby': p.description ? id + '-d' : undefined,
        className: cx('bs-drawer', 'bs-drawer--' + (p.size || 'md'), p.className)
      },
        h('div', { className: 'bs-drawer__head' },
          h('div', { className: 'bs-drawer__titles' },
            p.eyebrow ? h('div', { className: 'bs-drawer__eyebrow' }, p.eyebrow) : null,
            h('h2', { id: id + '-t', className: 'bs-drawer__title' }, p.title),
            p.description ? h('p', { id: id + '-d', className: 'bs-drawer__desc' }, p.description) : null),
          p.dismissible !== false && p.onClose ? h(IconButton, { icon: 'x', label: 'Close', className: 'bs-drawer__close', onClick: p.onClose }) : null),
        h('div', { className: 'bs-drawer__body' }, p.children),
        p.footer ? h('div', { className: 'bs-drawer__foot' },
          h('span', { className: 'bs-drawer__status', 'aria-live': 'polite' }, p.status || null),
          h('div', { className: 'bs-drawer__actions' }, p.footer)) : null)));
  }

  /* ---------- Lifecycle status chip (policy, member, endorsement) ---------- */
  var STATUS_LABEL = {
    quoted: 'Quoted', pending: 'Pending underwriting', failsafe: 'Live · failsafe', live: 'Live · fully live',
    reversal: 'Reversal pending', suspended: 'Suspended', renewal: 'Renewal due',
    lapsed: 'Lapsed', cancelled: 'Cancelled', expired: 'Expired', reversed: 'Reversed'
  };
  function fmtLeft(ms) {
    if (ms <= 0) return '0m';
    var m = Math.floor(ms / 60000), hh = Math.floor(m / 60), mm = m % 60;
    return hh > 0 ? hh + 'h ' + (mm < 10 ? '0' : '') + mm + 'm' : mm + 'm';
  }
  function StatusChip(p) {
    var status = p.status || 'quoted';
    var off = status === 'lapsed' || status === 'cancelled' || status === 'expired' || status === 'reversed';
    var tick = useState(0);
    React.useEffect(function () {
      if (status !== 'failsafe' || !p.endsAt) return undefined;
      var t = setInterval(function () { tick[1](function (n) { return n + 1; }); }, 30000);
      return function () { clearInterval(t); };
    }, [status, p.endsAt]);
    var left = status === 'failsafe' && p.endsAt ? fmtLeft(new Date(p.endsAt).getTime() - (p.now || Date.now())) : null;
    var label = p.label || STATUS_LABEL[status] || status;
    return h('span', {
      className: cx('bs-status', 'bs-status--' + (off ? 'off' : status), status === 'reversed' && 'is-struck', p.size === 'sm' && 'bs-status--sm', p.className),
      title: p.title
    },
      h('span', { className: 'bs-status__dot', 'aria-hidden': true }),
      h('span', { className: 'bs-status__label' }, label),
      left ? h('span', { className: 'bs-status__left' }, h(Icon, { name: 'clock', size: 12, strokeWidth: 2 }), left, h('span', { className: 'bs-sr' }, ' left in the failsafe window')) : null);
  }

  /* ---------- Logo: the mark and the wordmark ---------- */
  function Logo(p) {
    var size = p.size || 28;
    var mark = h('svg', { viewBox: '0 0 48 48', width: size, height: size, 'aria-hidden': p.variant !== 'mark' ? true : undefined,
      role: p.variant === 'mark' ? 'img' : undefined, 'aria-label': p.variant === 'mark' ? 'BimaStack' : undefined, className: 'bs-logo__mark' },
      h('rect', { width: 48, height: 48, rx: 11, className: 'bs-logo__tile' }),
      h('rect', { x: 13, y: 13, width: 18, height: 6, rx: 3, className: 'bs-logo__row' }),
      h('rect', { x: 9, y: 21, width: 30, height: 6, rx: 3, className: 'bs-logo__row' }),
      h('rect', { x: 13, y: 29, width: 22, height: 6, rx: 3, className: 'bs-logo__row' }),
      h('rect', { x: 35, y: 13, width: 6, height: 6, rx: 2, className: 'bs-logo__flag' }));
    if (p.variant === 'mark') return h('span', { className: cx('bs-logo', p.className) }, mark);
    return h('span', { className: cx('bs-logo', p.className), style: { '--bs-logo-size': size + 'px' } },
      mark, h('span', { className: 'bs-logo__word' }, 'BimaStack'),
      p.product ? h('span', { className: 'bs-logo__product' }, p.product) : null);
  }

  /* ---------- Toast: a short confirmation after an action ---------- */
  var TOAST_ICON = { success: 'check', info: 'info', warning: 'alert', danger: 'alert-octagon' };
  function Toast(p) {
    var tone = p.tone || 'success';
    React.useEffect(function () {
      if (!p.onDismiss || p.duration === 0 || tone === 'danger') return undefined;
      var t = setTimeout(p.onDismiss, p.duration || 6000);
      return function () { clearTimeout(t); };
    }, [p.onDismiss, p.duration, tone]);
    return h('div', { className: cx('bs-toast', 'bs-toast--' + tone, p.className), role: tone === 'danger' ? 'alert' : 'status' },
      h('span', { className: 'bs-toast__icon', 'aria-hidden': true }, h(Icon, { name: p.icon || TOAST_ICON[tone], size: 16, strokeWidth: 2.25 })),
      h('div', { className: 'bs-toast__text' }, p.title ? h('div', { className: 'bs-toast__title' }, p.title) : null, p.children ? h('div', { className: 'bs-toast__desc' }, p.children) : null),
      p.action ? h('button', { type: 'button', className: 'bs-toast__action', onClick: p.action.onClick }, p.action.label) : null,
      p.onDismiss ? h(IconButton, { icon: 'x', label: 'Dismiss', size: 'sm', className: 'bs-toast__close', onClick: p.onDismiss }) : null);
  }
  function ToastRegion(p) {
    return portal(h('div', { className: 'bs-toasts', 'aria-live': 'polite' }, p.children));
  }

  var api = {
    Icon: Icon, Button: Button, IconButton: IconButton, Badge: Badge,
    SearchField: SearchField, Checkbox: Checkbox, Toggle: Toggle, SegmentedControl: SegmentedControl, FilterChip: FilterChip, OptionCard: OptionCard,
    SideNav: SideNav, TopBar: TopBar, Tabs: Tabs, FilterTabs: FilterTabs, Pagination: Pagination, Stepper: Stepper,
    DataTable: DataTable, MetricTile: MetricTile, ChartCard: ChartCard, ControlRow: ControlRow, CopyField: CopyField,
    EnvBanner: EnvBanner, Callout: Callout, EmptyState: EmptyState,
    PageHeader: PageHeader, Panel: Panel, FeatureCard: FeatureCard, FlowSteps: FlowSteps,
    TextField: TextField, SelectField: SelectField, DateField: DateField, TextArea: TextArea, RadioGroup: RadioGroup, FileDrop: FileDrop,
    FormSection: FormSection, ActionBar: ActionBar, DescriptionList: DescriptionList, Timeline: Timeline, UsageMeter: UsageMeter,
    Dialog: Dialog, Drawer: Drawer,
    StatusChip: StatusChip, Logo: Logo, Toast: Toast, ToastRegion: ToastRegion
  };
  window.BimaStack = Object.assign(window.BimaStack || {}, api);
})();

}).call(scope, scope);
const lib = scope.BimaStack;
export const Icon = lib.Icon;
export const Button = lib.Button;
export const IconButton = lib.IconButton;
export const Badge = lib.Badge;
export const SearchField = lib.SearchField;
export const Checkbox = lib.Checkbox;
export const Toggle = lib.Toggle;
export const SegmentedControl = lib.SegmentedControl;
export const FilterChip = lib.FilterChip;
export const OptionCard = lib.OptionCard;
export const SideNav = lib.SideNav;
export const TopBar = lib.TopBar;
export const Tabs = lib.Tabs;
export const FilterTabs = lib.FilterTabs;
export const Pagination = lib.Pagination;
export const Stepper = lib.Stepper;
export const DataTable = lib.DataTable;
export const MetricTile = lib.MetricTile;
export const ChartCard = lib.ChartCard;
export const ControlRow = lib.ControlRow;
export const CopyField = lib.CopyField;
export const EnvBanner = lib.EnvBanner;
export const Callout = lib.Callout;
export const EmptyState = lib.EmptyState;
export const PageHeader = lib.PageHeader;
export const Panel = lib.Panel;
export const FeatureCard = lib.FeatureCard;
export const FlowSteps = lib.FlowSteps;
export const TextField = lib.TextField;
export const SelectField = lib.SelectField;
export const DateField = lib.DateField;
export const TextArea = lib.TextArea;
export const RadioGroup = lib.RadioGroup;
export const FileDrop = lib.FileDrop;
export const FormSection = lib.FormSection;
export const ActionBar = lib.ActionBar;
export const DescriptionList = lib.DescriptionList;
export const Timeline = lib.Timeline;
export const UsageMeter = lib.UsageMeter;
export const Dialog = lib.Dialog;
export const Drawer = lib.Drawer;
export const StatusChip = lib.StatusChip;
export const Logo = lib.Logo;
export const Toast = lib.Toast;
export const ToastRegion = lib.ToastRegion;
export default lib;
