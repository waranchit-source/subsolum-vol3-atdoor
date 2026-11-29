(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var SIDE_KEY = 'subsolum3.sidebar';
  var WIDE = 1024;

  var ICONS = {
    sale: '<path d="M4 9V6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v3a2.500 2.500 0 0 0 0 5v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3a2.500 2.500 0 0 0 0-5z"/><path d="M14 5v14" stroke-dasharray="2 2.500"/>',
    dashboard: '<rect x="3" y="3" width="8" height="10" rx="1.500"/><rect x="13" y="3" width="8" height="6" rx="1.500"/><rect x="13" y="11" width="8" height="10" rx="1.500"/><rect x="3" y="15" width="8" height="6" rx="1.500"/>',
    records: '<path d="M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5"/><path d="M8.500 12h7M8.500 16h7"/>',
    inventory: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5"/><path d="M12 13v8"/>',
    users: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20v-1a6 6 0 0 1 6-6h1a6 6 0 0 1 6 6v1"/><path d="M16 4.500a3.500 3.500 0 0 1 0 7"/><path d="M18 13.500a6 6 0 0 1 3.500 5.500v1"/>',
    permissions: '<path d="M12 3l8 3v6c0 4.500-3.400 8-8 9-4.600-1-8-4.500-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    settings: '<path d="M4 7h10"/><path d="M18 7h2"/><circle cx="16" cy="7" r="2"/><path d="M4 17h2"/><path d="M10 17h10"/><circle cx="8" cy="17" r="2"/>',
    history: '<path d="M4 6h16"/><path d="M9 6V4h6v2"/><path d="M6 6l1 14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-14"/><path d="M10 11v6M14 11v6"/>'
  };

  var NAV = [
    { view: 'sale', perms: ['sale.create'] },
    { view: 'dashboard', perms: ['dashboard.view'] },
    { view: 'records', perms: ['records.view'] },
    { view: 'inventory', perms: ['inventory.view', 'inventory.inbound', 'inventory.config'] },
    { view: 'users', perms: ['users.manage'] },
    { view: 'permissions', perms: ['permissions.manage'] },
    { view: 'settings', perms: ['settings.manage'] },
    { view: 'history', perms: ['history.delete'] }
  ];

  function allowed(item) {
    return item.perms.some(function (p) { return App.can(p); });
  }

  function allowedViews() {
    return NAV.filter(allowed).map(function (n) { return n.view; });
  }

  function isWide() { return window.innerWidth >= WIDE; }

  function setSidebar(open, remember) {
    document.body.classList.toggle('side-open', open);
    $('sideOpen').setAttribute('aria-expanded', String(open));
    if (remember && isWide()) {
      try { localStorage.setItem(SIDE_KEY, open ? '1' : '0'); } catch (e) { open = open; }
    }
  }

  function initialSidebar() {
    if (!isWide()) return false;
    try { return localStorage.getItem(SIDE_KEY) !== '0'; } catch (e) { return true; }
  }

  function renderNav() {
    var s = App.getSession();
    if (!s) return;
    $('sideNav').innerHTML = NAV.filter(allowed).map(function (n) {
      return '<a class="side-item' + (App.currentView === n.view ? ' current' : '') + '" href="#' + n.view + '" data-view="' + n.view + '"' +
        (App.currentView === n.view ? ' aria-current="page"' : '') + '>' +
        '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[n.view] + '</svg>' +
        '<span>' + App.esc(App.t('nav.' + n.view)) + '</span></a>';
    }).join('');
    $('sideName').textContent = s.user.name;
    $('sideRole').textContent = App.roleLabel(s.user.role) + ' · ' + s.user.username;
    $('whoName').textContent = s.user.name;
  }

  function show(name) {
    var views = allowedViews();
    var target = views.indexOf(name) !== -1 ? name : (views[0] || 'none');
    App.currentView = target;
    Array.prototype.forEach.call(document.querySelectorAll('.view'), function (v) {
      v.hidden = v.id !== 'view-' + target;
    });
    $('page').classList.toggle('wide', target !== 'sale' && target !== 'none');
    renderNav();
    if (target !== 'none' && location.hash !== '#' + target) {
      history.replaceState(null, '', '#' + target);
    }
    var view = App.views[target];
    if (view && view.show) view.show();
    if (!isWide()) setSidebar(false, false);
    window.scrollTo(0, 0);
  }

  function hashView() {
    return location.hash.replace(/^#/, '');
  }

  async function refreshSession() {
    if (!App.getSession()) return;
    try {
      App.setSessionInfo(await App.call('config'));
    } catch (e) {
      if (e.code === 'AUTH') App.ensureLogin();
    }
  }

  function boot() {
    App.applyI18n(document);
    show(hashView());
    refreshSession();
  }

  $('sideOpen').addEventListener('click', function () { setSidebar(true, true); });
  $('sideClose').addEventListener('click', function () { setSidebar(false, true); });
  $('backdrop').addEventListener('click', function () { setSidebar(false, false); });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !isWide() && document.body.classList.contains('side-open')) setSidebar(false, false);
  });

  $('sideNav').addEventListener('click', function (ev) {
    var link = ev.target.closest('[data-view]');
    if (!link) return;
    ev.preventDefault();
    show(link.getAttribute('data-view'));
  });

  $('sidebar').addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-lang]');
    if (btn) App.setLang(btn.getAttribute('data-lang'));
  });

  $('btnLogout').addEventListener('click', function () {
    if (confirm(App.t('nav.logoutConfirm'))) App.logout();
  });

  window.addEventListener('hashchange', function () {
    if (App.getSession() && hashView() !== App.currentView) show(hashView());
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) refreshSession();
  });

  App.on('lang', function () {
    if (!App.getSession()) return;
    renderNav();
    var view = App.views[App.currentView];
    if (view && view.relabel) view.relabel();
  });

  App.on('session', function () {
    if (!App.getSession()) return;
    var views = allowedViews();
    if (views.indexOf(App.currentView) === -1) show(views[0] || 'none');
    else renderNav();
  });

  App.on('login', boot);

  App.go = show;
  App.refreshSession = refreshSession;

  App.applyI18n(document);
  setSidebar(initialSidebar(), false);
  if (App.getSession()) boot();
  else App.ensureLogin();
})();
