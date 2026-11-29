(function () {
  'use strict';

  var CFG = window.APP_CONFIG || {};
  var I18N = window.I18N || { en: {}, th: {} };
  var STORE_KEY = 'subsolum3.session';
  var LANG_KEY = 'subsolum3.lang';
  var TZ = 'Asia/Bangkok';

  var listeners = { lang: [], session: [], login: [] };
  function on(type, fn) { listeners[type].push(fn); }
  function emit(type) { listeners[type].forEach(function (fn) { fn(); }); }

  function ApiError(code, message, data) {
    this.name = 'ApiError';
    this.code = code;
    this.message = message;
    this.data = data || null;
  }
  ApiError.prototype = Object.create(Error.prototype);

  var lang = 'en';
  try {
    if (localStorage.getItem(LANG_KEY) === 'th') lang = 'th';
  } catch (e) { lang = 'en'; }

  function t(key, params) {
    var text = (I18N[lang] || {})[key];
    if (text == null) text = I18N.en[key];
    if (text == null) return key;
    if (params) {
      params.forEach(function (p, i) { text = text.split('{' + i + '}').join(String(p)); });
    }
    return text;
  }

  function applyI18n(root) {
    var scope = root || document;
    var each = function (attr, fn) {
      Array.prototype.forEach.call(scope.querySelectorAll('[' + attr + ']'), function (el) {
        fn(el, t(el.getAttribute(attr)));
      });
    };
    each('data-i18n', function (el, text) { el.textContent = text; });
    each('data-i18n-aria', function (el, text) { el.setAttribute('aria-label', text); });
    each('data-i18n-alt', function (el, text) { el.setAttribute('alt', text); });
    each('data-i18n-ph', function (el, text) { el.setAttribute('placeholder', text); });
    document.documentElement.lang = lang;
    Array.prototype.forEach.call(document.querySelectorAll('[data-lang]'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === lang));
    });
  }

  function setLang(next) {
    lang = next === 'th' ? 'th' : 'en';
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) { lang = lang; }
    applyI18n(document);
    emit('lang');
  }

  var session = loadSession();

  function readStore(store) {
    try {
      var s = JSON.parse(store.getItem(STORE_KEY) || 'null');
      if (s && s.token && s.exp > Date.now()) return s;
    } catch (e) { return null; }
    return null;
  }

  function loadSession() {
    return readStore(window.localStorage) || readStore(window.sessionStorage);
  }

  function saveSession(s) {
    session = s;
    try {
      if (!s) {
        localStorage.removeItem(STORE_KEY);
        sessionStorage.removeItem(STORE_KEY);
      } else if (s.remember) {
        localStorage.setItem(STORE_KEY, JSON.stringify(s));
        sessionStorage.removeItem(STORE_KEY);
      } else {
        sessionStorage.setItem(STORE_KEY, JSON.stringify(s));
        localStorage.removeItem(STORE_KEY);
      }
    } catch (e) { session = s; }
  }

  function setSessionInfo(info) {
    if (!session || !info) return;
    if (info.user) session.user = info.user;
    if (info.perms) session.perms = info.perms;
    if (info.config) session.config = info.config;
    saveSession(session);
    emit('session');
  }

  function can(perm) {
    return !!(session && session.perms && session.perms.indexOf(perm) !== -1);
  }

  async function call(action, payload, opts) {
    if (!CFG.API_URL) throw new ApiError('CONFIG', t('common.noApi'));
    var timeout = (opts && opts.timeout) || 45000;
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeout);
    var body = Object.assign({ action: action, token: session ? session.token : null, lang: lang }, payload || {});
    var res;
    try {
      res = await fetch(CFG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
        redirect: 'follow',
        signal: ctrl.signal
      });
    } catch (e) {
      throw new ApiError('NETWORK', ctrl.signal.aborted ? t('common.timeout') : t('common.network'));
    } finally {
      clearTimeout(timer);
    }
    var json;
    try {
      json = await res.json();
    } catch (e) {
      throw new ApiError('NETWORK', t('common.badReply'));
    }
    if (!json || json.ok !== true) {
      if (json && json.code === 'AUTH') saveSession(null);
      throw new ApiError((json && json.code) || 'SERVER', (json && json.message) || 'Error', json && json.data);
    }
    return json.data;
  }

  var EYE_ON = '<svg class="ico eye-on" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF = '<svg class="ico eye-off" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.2A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.3 4.1"/><path d="M6.5 6.6A16.600 16.600 0 0 0 2 12s3.600 7 10 7a9.500 9.500 0 0 0 4.300-1"/><path d="M9.900 9.900a3 3 0 0 0 4.200 4.200"/></svg>';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function pwField(id, labelKey, autocomplete, helpKey) {
    return '<div class="field"><label for="' + id + '">' + esc(t(labelKey)) + '</label>' +
      '<div class="pw-wrap"><input id="' + id + '" type="password" autocomplete="' + autocomplete + '">' +
      '<button type="button" class="pw-eye" data-eye="' + id + '" aria-pressed="false" aria-label="' + esc(t('auth.show')) + '">' +
      EYE_ON + EYE_OFF + '</button></div>' +
      (helpKey ? '<span class="help">' + esc(t(helpKey)) + '</span>' : '') + '</div>';
  }

  function isEmail(v) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v); }

  var loginPromise = null;

  function ensureLogin() {
    if (session) return Promise.resolve(session);
    if (loginPromise) return loginPromise;
    loginPromise = new Promise(function (resolve) {
      var el = document.createElement('div');
      el.className = 'overlay';
      document.body.appendChild(el);

      var mode = 'login';
      var info = '';
      var error = '';
      var busy = false;
      var resetId = '';
      var keep = {};

      function q(sel) { return el.querySelector(sel); }
      function val(id) { var n = q('#' + id); return n ? n.value : ''; }

      function capture() {
        Array.prototype.forEach.call(el.querySelectorAll('input'), function (n) {
          if (n.type === 'checkbox') keep[n.id] = n.checked;
          else keep[n.id] = n.value;
        });
      }

      function restore() {
        Object.keys(keep).forEach(function (id) {
          var n = q('#' + id);
          if (!n) return;
          if (n.type === 'checkbox') n.checked = keep[id] === true;
          else n.value = keep[id];
        });
        syncEmailField();
      }

      function syncEmailField() {
        var wrap = q('#rgEmailWrap');
        if (wrap) wrap.hidden = val('rgId').indexOf('@') !== -1;
      }

      function formHtml() {
        if (mode === 'register') {
          return '<form data-form="register" novalidate>' +
            '<div class="field"><label for="rgName">' + esc(t('auth.name')) + '</label>' +
            '<input id="rgName" type="text" maxlength="40" autocomplete="nickname">' +
            '<span class="help">' + esc(t('auth.nameHelp')) + '</span></div>' +
            '<div class="field"><label for="rgId">' + esc(t('auth.id')) + '</label>' +
            '<input id="rgId" type="text" maxlength="60" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false">' +
            '<span class="help">' + esc(t('auth.idHelp')) + '</span></div>' +
            '<div class="field" id="rgEmailWrap"><label for="rgEmail">' + esc(t('auth.email')) + '</label>' +
            '<input id="rgEmail" type="email" maxlength="120" autocomplete="email" autocapitalize="none" autocorrect="off" spellcheck="false">' +
            '<span class="help">' + esc(t('auth.emailHelp')) + '</span></div>' +
            pwField('rgPass', 'auth.password', 'new-password', 'auth.passwordHelp') +
            pwField('rgPass2', 'auth.confirmPassword', 'new-password', null) +
            '<p class="form-error" role="alert">' + esc(error) + '</p>' +
            '<button class="btn-primary" type="submit"' + (busy ? ' disabled' : '') + '>' + esc(t(busy ? 'auth.sending' : 'auth.submitRegister')) + '</button>' +
            '<p class="small-note">' + esc(t('auth.registerNote')) + '</p></form>';
        }
        if (mode === 'forgot') {
          return '<form data-form="forgot" novalidate>' +
            '<p class="auth-intro">' + esc(t('auth.resetIntro')) + '</p>' +
            '<div class="field"><label for="fgId">' + esc(t('auth.id')) + '</label>' +
            '<input id="fgId" type="text" maxlength="60" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"></div>' +
            '<p class="form-error" role="alert">' + esc(error) + '</p>' +
            '<button class="btn-primary" type="submit"' + (busy ? ' disabled' : '') + '>' + esc(t(busy ? 'auth.sending' : 'auth.sendCode')) + '</button>' +
            '<button class="auth-link center" type="button" data-go="login">' + esc(t('auth.backToSignIn')) + '</button></form>';
        }
        if (mode === 'reset') {
          return '<form data-form="reset" novalidate>' +
            '<div class="field"><label for="rsCode">' + esc(t('auth.code')) + '</label>' +
            '<input id="rsCode" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></div>' +
            pwField('rsPass', 'auth.newPassword', 'new-password', 'auth.passwordHelp') +
            pwField('rsPass2', 'auth.confirmPassword', 'new-password', null) +
            '<p class="form-error" role="alert">' + esc(error) + '</p>' +
            '<button class="btn-primary" type="submit"' + (busy ? ' disabled' : '') + '>' + esc(t(busy ? 'auth.sending' : 'auth.setPassword')) + '</button>' +
            '<button class="auth-link center" type="button" data-go="login">' + esc(t('auth.backToSignIn')) + '</button></form>';
        }
        return '<form data-form="login" novalidate>' +
          '<div class="field"><label for="lgId">' + esc(t('auth.id')) + '</label>' +
          '<input id="lgId" type="text" maxlength="60" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"></div>' +
          pwField('lgPass', 'auth.password', 'current-password', null) +
          '<div class="auth-row"><label class="check"><input id="lgRemember" type="checkbox"><span>' + esc(t('auth.remember')) + '</span></label>' +
          '<button class="auth-link" type="button" data-go="forgot">' + esc(t('auth.forgot')) + '</button></div>' +
          '<p class="form-error" role="alert">' + esc(error) + '</p>' +
          '<button class="btn-primary" type="submit"' + (busy ? ' disabled' : '') + '>' + esc(t(busy ? 'auth.signingIn' : 'auth.signIn')) + '</button></form>';
      }

      function render() {
        capture();
        var tabs = mode === 'login' || mode === 'register'
          ? '<div class="authtabs" role="tablist">' +
            '<button type="button" role="tab" data-go="login" aria-selected="' + (mode === 'login') + '">' + esc(t('auth.signIn')) + '</button>' +
            '<button type="button" role="tab" data-go="register" aria-selected="' + (mode === 'register') + '">' + esc(t('auth.register')) + '</button></div>'
          : '<h2 class="auth-title">' + esc(t('auth.resetTitle')) + '</h2>';
        el.innerHTML =
          '<div class="authbox">' +
          '<div class="auth-top"><div><span class="wordmark">SUBSOLUM<small>VOL.3</small></span><span class="tag">AT DOOR</span></div>' +
          '<div class="lang-switch compact" role="group" aria-label="' + esc(t('lang.label')) + '">' +
          '<button type="button" data-lang="en" aria-pressed="' + (lang === 'en') + '">EN</button>' +
          '<button type="button" data-lang="th" aria-pressed="' + (lang === 'th') + '">ไทย</button></div></div>' +
          tabs +
          (info ? '<p class="form-ok">' + esc(info) + '</p>' : '') +
          formHtml() +
          '</div>';
        restore();
      }

      function go(next) {
        capture();
        if (next === 'forgot' && !keep.fgId) keep.fgId = keep.lgId || '';
        mode = next;
        error = '';
        if (next !== 'login' && next !== 'reset') info = '';
        render();
      }

      function fail(message) {
        busy = false;
        error = message;
        render();
      }

      async function submitLogin() {
        var id = val('lgId').trim();
        var pass = val('lgPass');
        var remember = q('#lgRemember').checked;
        if (!id || !pass) return fail(t('auth.needBoth'));
        busy = true; error = ''; render();
        try {
          var data = await call('login', { id: id, password: pass, remember: remember });
          saveSession({ token: data.token, exp: data.exp, user: data.user, perms: data.perms, config: data.config, remember: remember });
          el.remove();
          loginPromise = null;
          resolve(session);
          emit('login');
        } catch (e) {
          keep.lgPass = '';
          var n = q('#lgPass');
          if (n) n.value = '';
          fail(e.message || t('auth.failed'));
        }
      }

      async function submitRegister() {
        var name = val('rgName').trim();
        var id = val('rgId').trim().toLowerCase();
        var email = val('rgEmail').trim().toLowerCase();
        var pass = val('rgPass');
        if (!name) return fail(t('auth.errName'));
        if (!/^[a-z0-9._@+-]{3,60}$/.test(id) || (id.indexOf('@') !== -1 && !isEmail(id))) return fail(t('auth.errId'));
        if (id.indexOf('@') === -1 && !isEmail(email)) return fail(t('auth.errEmail'));
        if (pass.length < 6) return fail(t('auth.errPwShort'));
        if (pass !== val('rgPass2')) return fail(t('auth.errPwMismatch'));
        busy = true; error = ''; render();
        try {
          var data = await call('register', { id: id, name: name, password: pass, email: id.indexOf('@') === -1 ? email : '' });
          busy = false;
          keep = { lgId: id };
          info = t(data.firstAdmin ? 'auth.registeredFirst' : 'auth.registeredPending');
          mode = 'login';
          error = '';
          el.innerHTML = '';
          render();
        } catch (e) {
          fail(e.message || t('auth.registerFailed'));
        }
      }

      async function submitForgot() {
        var id = val('fgId').trim().toLowerCase();
        if (!id) return fail(t('auth.errIdOnly'));
        busy = true; error = ''; render();
        try {
          var data = await call('requestReset', { id: id });
          busy = false;
          resetId = id;
          info = t('auth.codeSent', [data.minutes]);
          mode = 'reset';
          error = '';
          render();
        } catch (e) {
          fail(e.message);
        }
      }

      async function submitReset() {
        var code = val('rsCode').trim();
        var pass = val('rsPass');
        if (!/^\d{6}$/.test(code)) return fail(t('auth.errCode'));
        if (pass.length < 6) return fail(t('auth.errPwShort'));
        if (pass !== val('rsPass2')) return fail(t('auth.errPwMismatch'));
        busy = true; error = ''; render();
        try {
          await call('confirmReset', { id: resetId, code: code, password: pass });
          busy = false;
          keep = { lgId: resetId };
          info = t('auth.resetDone');
          mode = 'login';
          error = '';
          el.innerHTML = '';
          render();
        } catch (e) {
          fail(e.message);
        }
      }

      el.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (busy) return;
        var kind = ev.target.getAttribute('data-form');
        if (kind === 'login') submitLogin();
        else if (kind === 'register') submitRegister();
        else if (kind === 'forgot') submitForgot();
        else if (kind === 'reset') submitReset();
      });

      el.addEventListener('click', function (ev) {
        var goBtn = ev.target.closest('[data-go]');
        if (goBtn && !busy) { go(goBtn.getAttribute('data-go')); return; }
        var langBtn = ev.target.closest('[data-lang]');
        if (langBtn) { capture(); setLang(langBtn.getAttribute('data-lang')); return; }
        var eye = ev.target.closest('[data-eye]');
        if (eye) {
          var input = q('#' + eye.getAttribute('data-eye'));
          var show = input.type === 'password';
          input.type = show ? 'text' : 'password';
          eye.setAttribute('aria-pressed', String(show));
          eye.setAttribute('aria-label', t(show ? 'auth.hide' : 'auth.show'));
        }
      });

      el.addEventListener('input', function (ev) {
        if (ev.target.id === 'rgId') syncEmailField();
      });

      var relabel = function () { if (el.isConnected) render(); };
      on('lang', relabel);
      render();
    });
    return loginPromise;
  }

  function logout() {
    saveSession(null);
    location.reload();
  }

  var nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  function num(n) { return nf.format(Number(n) || 0); }
  function baht(n) { return '฿' + num(n); }

  var partsFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
  function dateParts(ms) {
    var out = {};
    partsFmt.formatToParts(new Date(ms)).forEach(function (p) { out[p.type] = p.value; });
    return out;
  }
  function fmtDateTime(ms) {
    if (ms == null) return '';
    var p = dateParts(ms);
    return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute + ':' + p.second;
  }
  function fmtClock(ms) {
    if (ms == null) return '';
    var p = dateParts(ms);
    return p.hour + ':' + p.minute;
  }
  function fmtTime(ms) {
    if (ms == null) return '';
    return fmtClock(ms) + t('time.suffix');
  }
  function parseLocalInput(v) {
    if (!v) return null;
    var ms = new Date(v.length === 16 ? v + ':00+07:00' : v + '+07:00').getTime();
    return isNaN(ms) ? null : ms;
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  function confirmDeleteAll() {
    var typed = prompt(t('common.typeDelete'));
    if (typed == null) return false;
    if (typed.trim() !== 'DELETE') { alert(t('common.typedWrong')); return false; }
    return true;
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  window.App = {
    ApiError: ApiError,
    call: call,
    on: on,
    t: t,
    getLang: function () { return lang; },
    setLang: setLang,
    applyI18n: applyI18n,
    ensureLogin: ensureLogin,
    logout: logout,
    getSession: function () { return session; },
    setSessionInfo: setSessionInfo,
    can: can,
    num: num,
    baht: baht,
    fmtDateTime: fmtDateTime,
    fmtClock: fmtClock,
    fmtTime: fmtTime,
    parseLocalInput: parseLocalInput,
    esc: esc,
    uuid: uuid,
    confirmDeleteAll: confirmDeleteAll,
    downloadBlob: downloadBlob,
    methodLabel: function (m) { return t('method.' + m); },
    roleLabel: function (r) { return r ? t('role.' + r) : ''; },
    views: {},
    currentView: null
  };
})();
