(function () {
  'use strict';

  var t = App.t;
  var esc = App.esc;

  function handleAuth(e) {
    if (e.code === 'AUTH') { App.ensureLogin(); return true; }
    if (e.code === 'FORBIDDEN') App.refreshSession();
    return false;
  }

  function headHtml(titleKey, subKey, loading) {
    return '<div class="view-head"><div><h1 class="title">' + esc(t(titleKey)) + '</h1><p class="subtitle">' + esc(t(subKey)) + '</p></div>' +
      '<div class="group"><button class="btn-sm" type="button" data-act="refresh"' + (loading ? ' disabled' : '') + '>' +
      esc(t(loading ? 'common.loading' : 'common.refresh')) + '</button></div></div>';
  }

  function msgHtml(m) {
    return '<p class="msg' + (m.kind ? ' ' + m.kind : '') + '" role="status">' + esc(m.text) + '</p>';
  }

  (function usersView() {
    var root = document.getElementById('view-users');
    var users = null;
    var loading = false;
    var busy = false;
    var msg = { kind: '', text: '' };
    var picked = {};

    function roleSelect(u) {
      var value = picked[u.username] != null ? picked[u.username] : u.role;
      var html = '<select data-role aria-label="' + esc(t('users.role') + ' ' + u.name) + '">';
      if (!u.role) html += '<option value="">' + esc(t('users.chooseRole')) + '</option>';
      ['staff', 'account', 'admin'].forEach(function (r) {
        html += '<option value="' + r + '"' + (value === r ? ' selected' : '') + '>' + esc(App.roleLabel(r)) + '</option>';
      });
      return html + '</select>';
    }

    function rowsHtml() {
      var me = App.getSession().user.username;
      var order = { pending: 0, approved: 1, suspended: 2 };
      var list = users.slice().sort(function (a, b) {
        return order[a.status] - order[b.status] || (a.createdAt || 0) - (b.createdAt || 0);
      });
      if (!list.length) return '<tr class="empty-row"><td colspan="7">' + esc(t('users.empty')) + '</td></tr>';
      return list.map(function (u) {
        var isMe = u.username === me;
        var acts;
        var btn = function (act, key, cls) {
          return '<button class="btn-sm small' + (cls ? ' ' + cls : '') + '" data-act="' + act + '" type="button"' + (busy ? ' disabled' : '') + '>' + esc(t(key)) + '</button>';
        };
        if (isMe) {
          acts = '<span class="muted">' + esc(t('users.you')) + '</span>' + btn('email', 'users.setEmail');
        } else if (u.status === 'pending') {
          acts = btn('approve', 'users.approve', 'solid') + btn('suspend', 'users.reject', 'danger');
        } else if (u.status === 'approved') {
          acts = btn('approve', 'users.saveRole') + btn('password', 'users.newPassword') + btn('email', 'users.setEmail') + btn('suspend', 'users.suspend', 'danger');
        } else {
          acts = btn('approve', 'users.activate', 'solid') + btn('password', 'users.newPassword') + btn('email', 'users.setEmail');
        }
        return '<tr data-user="' + esc(u.username) + '">' +
          '<td><b>' + esc(u.name) + '</b></td>' +
          '<td>' + esc(u.username) + '</td>' +
          '<td>' + esc(u.email || '—') + '</td>' +
          '<td>' + esc(App.fmtDateTime(u.createdAt)) + '</td>' +
          '<td><span class="chip ' + u.status + '">' + esc(t('users.st.' + u.status)) + '</span></td>' +
          '<td>' + (isMe ? esc(App.roleLabel(u.role)) : roleSelect(u)) + '</td>' +
          '<td><div class="acts">' + acts + '</div></td></tr>';
      }).join('');
    }

    function render() {
      var html = headHtml('users.title', 'users.subtitle', loading);
      if (users) {
        var pending = users.filter(function (u) { return u.status === 'pending'; }).length;
        html += (pending ? '<div class="banner">' + esc(t('users.pendingBanner', [pending])) + '</div>' : '') +
          '<div class="table-wrap section"><table class="grid users"><thead><tr>' +
          '<th>' + esc(t('users.name')) + '</th><th>' + esc(t('users.id')) + '</th><th>' + esc(t('users.email')) + '</th><th>' + esc(t('users.registered')) + '</th>' +
          '<th>' + esc(t('users.status')) + '</th><th>' + esc(t('users.role')) + '</th><th>' + esc(t('users.manage')) + '</th></tr></thead>' +
          '<tbody>' + rowsHtml() + '</tbody></table></div>';
      }
      html += msgHtml(msg) + '<p class="small-note">' + esc(t('users.roleNote')) + '</p>';
      root.innerHTML = html;
    }

    async function load() {
      if (loading) return;
      loading = true;
      render();
      try {
        users = (await App.call('listUsers')).users || [];
        picked = {};
      } catch (e) {
        if (!handleAuth(e)) msg = { kind: 'err', text: t('rec.loadFailed', [e.message]) };
      } finally {
        loading = false;
        render();
      }
    }

    function replaceUser(user) {
      users = users.map(function (x) { return x.username === user.username ? user : x; });
    }

    async function act(kind, username, tr) {
      var u = users.filter(function (x) { return x.username === username; })[0];
      if (!u) return;
      msg = { kind: '', text: '' };
      var action;
      var payload = { id: username };
      var done;

      if (kind === 'password') {
        var pw = prompt(t('users.pwPrompt', [u.name]));
        if (pw == null) return;
        if (pw.length < 6) { msg = { kind: 'err', text: t('users.pwShort') }; render(); return; }
        action = 'resetPassword';
        payload.password = pw;
        done = function () { msg = { kind: 'ok', text: t('users.pwSet', [u.name]) }; };
      } else if (kind === 'email') {
        var email = prompt(t('users.emailPrompt', [u.name]), u.email || '');
        if (email == null) return;
        action = 'setUserEmail';
        payload.email = email.trim();
        done = function (data) {
          replaceUser(data.user);
          msg = { kind: 'ok', text: t('users.emailSet', [u.name]) };
        };
      } else if (kind === 'approve') {
        var select = tr.querySelector('select[data-role]');
        var role = select ? select.value : '';
        if (!role) { msg = { kind: 'err', text: t('users.needRole', [u.name]) }; render(); return; }
        action = 'updateUser';
        payload.role = role;
        payload.status = 'approved';
        done = function (data) {
          replaceUser(data.user);
          delete picked[username];
          msg = { kind: 'ok', text: t('users.approved', [data.user.name, App.roleLabel(data.user.role)]) };
        };
      } else {
        if (!confirm(t(u.status === 'pending' ? 'users.confirmReject' : 'users.confirmSuspend', [u.name]))) return;
        action = 'updateUser';
        payload.status = 'suspended';
        done = function (data) {
          replaceUser(data.user);
          delete picked[username];
          msg = { kind: 'ok', text: t('users.suspended', [data.user.name]) };
        };
      }

      busy = true;
      render();
      try {
        done(await App.call(action, payload));
      } catch (e) {
        if (!handleAuth(e)) msg = { kind: 'err', text: t('common.failed', [e.message]) };
      } finally {
        busy = false;
        render();
      }
    }

    root.addEventListener('change', function (ev) {
      if (!ev.target.matches('select[data-role]')) return;
      picked[ev.target.closest('tr[data-user]').getAttribute('data-user')] = ev.target.value;
    });

    root.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-act]');
      if (!btn || busy) return;
      var kind = btn.getAttribute('data-act');
      if (kind === 'refresh') { load(); return; }
      var tr = btn.closest('tr[data-user]');
      if (tr) act(kind, tr.getAttribute('data-user'), tr);
    });

    App.views.users = {
      show: function () { msg = { kind: '', text: '' }; render(); load(); },
      relabel: render
    };
  })();

  (function permissionsView() {
    var root = document.getElementById('view-permissions');
    var data = null;
    var loading = false;
    var busy = false;
    var msg = { kind: '', text: '' };

    function toggle(key, role, on, locked) {
      return '<label class="switch' + (locked ? ' locked' : '') + '">' +
        '<input type="checkbox" data-key="' + esc(key) + '" data-role="' + role + '"' + (on ? ' checked' : '') + (locked || busy ? ' disabled' : '') +
        ' aria-label="' + esc(t('p.' + key) + ' · ' + App.roleLabel(role)) + '">' +
        '<span class="track"></span><span class="state-text">' + esc(t(on ? 'perm.on' : 'perm.off')) + '</span></label>';
    }

    function render() {
      var html = headHtml('perm.title', 'perm.subtitle', loading);
      if (data) {
        html += '<div class="table-wrap section"><table class="grid perms"><thead><tr><th>' + esc(t('perm.permission')) + '</th>' +
          '<th>' + esc(App.roleLabel('staff')) + '</th><th>' + esc(App.roleLabel('account')) + '</th><th>' + esc(App.roleLabel('admin')) + '</th></tr></thead><tbody>' +
          data.permissions.map(function (p) {
            return '<tr><td><b>' + esc(t('p.' + p.key)) + '</b></td>' +
              '<td>' + toggle(p.key, 'staff', p.staff, false) + '</td>' +
              '<td>' + toggle(p.key, 'account', p.account, false) + '</td>' +
              '<td>' + toggle(p.key, 'admin', true, true) + '</td></tr>';
          }).join('') +
          data.adminOnly.map(function (key) {
            return '<tr class="locked-row"><td><b>' + esc(t('p.' + key)) + '</b></td>' +
              '<td>' + toggle(key, 'staff', false, true) + '</td>' +
              '<td>' + toggle(key, 'account', false, true) + '</td>' +
              '<td>' + toggle(key, 'admin', true, true) + '</td></tr>';
          }).join('') + '</tbody></table></div>';
      }
      html += msgHtml(msg) + '<p class="small-note">' + esc(t('perm.adminNote')) + '</p>';
      root.innerHTML = html;
    }

    async function load() {
      if (loading) return;
      loading = true;
      render();
      try {
        data = await App.call('getPermissions');
      } catch (e) {
        if (!handleAuth(e)) msg = { kind: 'err', text: t('rec.loadFailed', [e.message]) };
      } finally {
        loading = false;
        render();
      }
    }

    root.addEventListener('change', async function (ev) {
      var input = ev.target;
      if (!input.matches('input[data-key]') || busy) return;
      var key = input.getAttribute('data-key');
      var role = input.getAttribute('data-role');
      var value = input.checked;
      busy = true;
      msg = { kind: '', text: t('common.saving') };
      render();
      try {
        data = await App.call('setPermission', { key: key, role: role, value: value });
        msg = { kind: 'ok', text: t('perm.saved', [t('p.' + key), App.roleLabel(role), t(value ? 'perm.on' : 'perm.off')]) };
      } catch (e) {
        if (!handleAuth(e)) msg = { kind: 'err', text: t('common.failed', [e.message]) };
      } finally {
        busy = false;
        render();
      }
    });

    root.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-act="refresh"]');
      if (btn && !busy) load();
    });

    App.views.permissions = {
      show: function () { msg = { kind: '', text: '' }; render(); load(); },
      relabel: render
    };
  })();

  (function settingsView() {
    var root = document.getElementById('view-settings');
    var busy = false;
    var msg = { kind: '', text: '' };
    var draft = null;

    function config() {
      var s = App.getSession();
      return (s && s.config) || {};
    }

    function capture() {
      var price = root.querySelector('#stPrice');
      if (price) draft = { price: price.value, total: root.querySelector('#stTotalTickets').value };
    }

    function render() {
      var c = config();
      var d = draft || { price: c.price == null ? '' : String(c.price), total: String(c.totalTickets || 0) };
      root.innerHTML =
        '<div class="view-head"><div><h1 class="title">' + esc(t('set.title')) + '</h1><p class="subtitle">' + esc(t('set.subtitle')) + '</p></div>' +
        (c.sheetUrl ? '<div class="group"><a class="btn-sm" target="_blank" rel="noopener" href="' + esc(c.sheetUrl) + '">' + esc(t('set.openSheet')) + '</a></div>' : '') + '</div>' +
        '<section class="card section narrow"><form id="settingsForm" novalidate>' +
        '<div class="field"><label for="stPrice">' + esc(t('set.price')) + '</label><input id="stPrice" type="text" inputmode="decimal" autocomplete="off" value="' + esc(d.price) + '"></div>' +
        '<div class="field"><label for="stTotalTickets">' + esc(t('set.total')) + '</label><input id="stTotalTickets" type="text" inputmode="numeric" autocomplete="off" value="' + esc(d.total) + '">' +
        '<span class="help">' + esc(t('set.totalHelp')) + '</span></div>' +
        '<div class="modal-actions"><button class="btn-sm solid" type="submit"' + (busy ? ' disabled' : '') + '>' + esc(t(busy ? 'common.saving' : 'set.save')) + '</button></div>' +
        msgHtml(msg) +
        '<p class="small-note">' + esc(t('set.priceNote')) + '</p></form></section>';
    }

    root.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (busy) return;
      capture();
      var price = Number(String(draft.price).replace(/,/g, '').trim());
      var total = Number(String(draft.total).replace(/,/g, '').trim());
      if (String(draft.price).trim() === '' || !isFinite(price) || price <= 0) { msg = { kind: 'err', text: t('set.errPrice') }; render(); return; }
      if (String(draft.total).trim() === '' || !isFinite(total) || total < 0 || Math.floor(total) !== total) { msg = { kind: 'err', text: t('set.errTotal') }; render(); return; }
      busy = true;
      msg = { kind: '', text: '' };
      render();
      try {
        var data = await App.call('updateSettings', { price: price, totalTickets: total });
        draft = null;
        msg = { kind: 'ok', text: t('set.saved', [App.baht(data.config.price), data.config.totalTickets > 0 ? App.num(data.config.totalTickets) : t('set.unlimited')]) };
        busy = false;
        App.setSessionInfo({ config: data.config });
      } catch (e) {
        if (!handleAuth(e)) msg = { kind: 'err', text: t('common.failed', [e.message]) };
      } finally {
        busy = false;
        render();
      }
    });

    App.views.settings = {
      show: function () { msg = { kind: '', text: '' }; draft = null; render(); App.refreshSession().then(function () { if (App.currentView === 'settings' && !busy) { capture(); render(); } }); },
      relabel: function () { capture(); render(); }
    };
  })();

  (function historyView() {
    var root = document.getElementById('view-history');
    var data = null;
    var loading = false;
    var busy = false;
    var msg = { kind: '', text: '' };

    function countCard(titleKey, hintKey, count, act, buttonKey) {
      return '<section class="card"><h2 class="card-title">' + esc(t(titleKey)) + '</h2>' +
        '<div class="count num">' + App.num(count) + '</div>' +
        '<p class="small-note top">' + esc(t(hintKey)) + '</p>' +
        '<div class="modal-actions"><button class="btn-sm danger" type="button" data-act="' + act + '"' + (busy || !count ? ' disabled' : '') + '>' + esc(t(buttonKey)) + '</button></div></section>';
    }

    function auditHtml() {
      if (!data.entries.length) return '<p class="empty-note">' + esc(t('hist.empty')) + '</p>';
      return '<div class="table-wrap flat"><table class="grid audit"><thead><tr>' +
        '<th>' + esc(t('hist.time')) + '</th><th>' + esc(t('hist.actor')) + '</th><th>' + esc(t('hist.action')) + '</th><th>' + esc(t('hist.ref')) + '</th>' +
        '<th>' + esc(t('hist.before')) + '</th><th>' + esc(t('hist.after')) + '</th><th>' + esc(t('hist.reason')) + '</th><th></th></tr></thead><tbody>' +
        data.entries.map(function (e) {
          return '<tr data-entry="' + esc(e.id) + '"><td>' + esc(App.fmtDateTime(e.ts)) + '</td><td>' + esc(e.actor) + '</td><td><b>' + esc(e.action) + '</b></td>' +
            '<td>' + esc(e.ref || '—') + '</td><td class="wrap">' + esc(e.before) + '</td><td class="wrap">' + esc(e.after) + '</td><td class="wrap">' + esc(e.reason) + '</td>' +
            '<td><button class="btn-sm small danger" type="button" data-act="delete-audit"' + (busy ? ' disabled' : '') + '>' + esc(t('common.delete')) + '</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    }

    function render() {
      var html = headHtml('hist.title', 'hist.subtitle', loading) +
        '<div class="banner danger">' + esc(t('hist.warn')) + '</div>' + msgHtml(msg);
      if (data) {
        html += '<div class="form-grid section">' +
          countCard('hist.sales', 'hist.salesHint', data.counts.sales, 'clear-sales', 'hist.deleteAllSales') +
          countCard('hist.stock', 'hist.stockHint', data.counts.stock, 'clear-stock', 'hist.deleteAllStock') +
          '</div>' +
          '<section class="card section"><div class="panel-head"><div><h2 class="card-title">' + esc(t('hist.audit')) + ' · ' + esc(t('common.records', [App.num(data.counts.audit)])) + '</h2>' +
          '<p class="small-note top">' + esc(t('hist.auditHint')) + '</p></div>' +
          '<button class="btn-sm danger" type="button" data-act="clear-audit"' + (busy || !data.counts.audit ? ' disabled' : '') + '>' + esc(t('hist.deleteAllAudit')) + '</button></div>' +
          auditHtml() + '</section>';
      }
      root.innerHTML = html;
    }

    async function load() {
      if (loading) return;
      loading = true;
      render();
      try {
        data = await App.call('listAudit');
      } catch (e) {
        if (!handleAuth(e)) msg = { kind: 'err', text: t('rec.loadFailed', [e.message]) };
      } finally {
        loading = false;
        render();
      }
    }

    async function run(action, payload, done) {
      busy = true;
      msg = { kind: '', text: t('rec.deleting') };
      render();
      try {
        var res = await App.call(action, payload, { timeout: 300000 });
        done(res);
        if (!res.entries) data = await App.call('listAudit');
        else data = res;
      } catch (e) {
        if (!handleAuth(e)) msg = { kind: 'err', text: t('common.failed', [e.message]) };
      } finally {
        busy = false;
        render();
      }
    }

    root.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-act]');
      if (!btn || busy || btn.disabled) return;
      var act = btn.getAttribute('data-act');
      if (act === 'refresh') { load(); return; }
      if (act === 'delete-audit') {
        if (!confirm(t('hist.confirmOne'))) return;
        run('deleteAudit', { id: btn.closest('[data-entry]').getAttribute('data-entry') }, function () { msg = { kind: 'ok', text: t('hist.entryDeleted') }; });
        return;
      }
      if (!App.confirmDeleteAll()) return;
      if (act === 'clear-sales') run('clearSales', {}, function (res) { msg = { kind: 'ok', text: t('hist.deleted', [App.num(res.deleted)]) }; });
      else if (act === 'clear-stock') run('clearStock', {}, function (res) { msg = { kind: 'ok', text: t('hist.deleted', [App.num(res.deleted)]) }; });
      else if (act === 'clear-audit') run('clearAudit', {}, function () { msg = { kind: 'ok', text: t('hist.auditCleared') }; });
    });

    App.views.history = {
      show: function () { msg = { kind: '', text: '' }; render(); load(); },
      relabel: render
    };
  })();
})();
