/* ส่วนกลาง: เรียก API, สมัคร/เข้าสู่ระบบ, จัดรูปแบบตัวเลขและเวลา */
(function () {
  'use strict';

  var CFG = window.APP_CONFIG || {};
  var STORE_KEY = 'subsolum3.session';
  var TZ = 'Asia/Bangkok';

  function ApiError(code, message, data) {
    this.name = 'ApiError';
    this.code = code;
    this.message = message;
    this.data = data || null;
  }
  ApiError.prototype = Object.create(Error.prototype);

  /* ── เซสชัน ── */
  var session = loadSession();

  function loadSession() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (s && s.token && s.exp > Date.now()) return s;
    } catch (e) { /* ข้อมูลเสีย ถือว่ายังไม่ล็อกอิน */ }
    return null;
  }

  function saveSession(s) {
    session = s;
    try {
      if (s) localStorage.setItem(STORE_KEY, JSON.stringify(s));
      else localStorage.removeItem(STORE_KEY);
    } catch (e) { /* โหมดส่วนตัวบางเครื่องเขียนไม่ได้ ใช้ในหน่วยความจำแทน */ }
  }

  /* ── เรียก API ── */
  async function call(action, payload, opts) {
    if (!CFG.API_URL) throw new ApiError('CONFIG', 'ยังไม่ได้ตั้งค่าที่อยู่ระบบหลังบ้าน (API_URL)');
    var timeout = (opts && opts.timeout) || 45000;
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeout);
    var body = Object.assign({ action: action, token: session ? session.token : null }, payload || {});
    var res;
    try {
      res = await fetch(CFG.API_URL, {
        method: 'POST',
        // text/plain = ไม่ต้อง preflight ซึ่ง Apps Script ไม่รองรับ
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
        redirect: 'follow',
        signal: ctrl.signal
      });
    } catch (e) {
      throw new ApiError('NETWORK', ctrl.signal.aborted
        ? 'ระบบตอบกลับช้าเกินไป กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่'
        : 'เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่');
    } finally {
      clearTimeout(timer);
    }
    var json;
    try {
      json = await res.json();
    } catch (e) {
      throw new ApiError('NETWORK', 'ระบบตอบกลับไม่สมบูรณ์ กรุณาลองใหม่');
    }
    if (!json || json.ok !== true) {
      if (json && json.code === 'AUTH') saveSession(null);
      throw new ApiError((json && json.code) || 'SERVER', (json && json.message) || 'เกิดข้อผิดพลาด', json && json.data);
    }
    return json.data;
  }

  /* ── หน้าเข้าสู่ระบบ / สมัครใช้งาน (ซ้อนทับ ไม่ล้างข้อมูลในฟอร์มด้านหลัง) ── */
  var loginPromise = null;

  function ensureLogin() {
    if (session) return Promise.resolve(session);
    if (loginPromise) return loginPromise;
    loginPromise = new Promise(function (resolve) {
      var el = document.createElement('div');
      el.className = 'overlay';
      el.innerHTML =
        '<div class="authbox">' +
        '  <span class="wordmark">SUBSOLUM<small>VOL.3</small></span><span class="tag">AT DOOR</span>' +
        '  <div class="authtabs" role="tablist">' +
        '    <button type="button" role="tab" data-tab="login" aria-selected="true">เข้าสู่ระบบ</button>' +
        '    <button type="button" role="tab" data-tab="register" aria-selected="false">สมัครใช้งาน</button>' +
        '  </div>' +
        '  <p class="form-ok" data-el="info" hidden></p>' +
        '  <form data-form="login" novalidate>' +
        '    <div class="field"><label for="lgUser">ชื่อผู้ใช้</label>' +
        '      <input id="lgUser" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"></div>' +
        '    <div class="field"><label for="lgPass">รหัสผ่าน</label>' +
        '      <input id="lgPass" type="password" autocomplete="current-password"></div>' +
        '    <p class="form-error" role="alert"></p>' +
        '    <button class="btn-primary" type="submit">เข้าสู่ระบบ</button>' +
        '  </form>' +
        '  <form data-form="register" novalidate hidden>' +
        '    <div class="field"><label for="rgName">ชื่อที่แสดง</label>' +
        '      <input id="rgName" type="text" maxlength="40" autocomplete="nickname">' +
        '      <span class="help">ชื่อนี้จะแสดงเป็น "ผู้บันทึก" ในทุกรายการขาย เช่น เมย์</span></div>' +
        '    <div class="field"><label for="rgUser">ชื่อผู้ใช้</label>' +
        '      <input id="rgUser" type="text" maxlength="20" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false">' +
        '      <span class="help">อักษรอังกฤษ ตัวเลข หรือ . _ - ยาว 3–20 ตัว</span></div>' +
        '    <div class="field"><label for="rgPass">รหัสผ่าน</label>' +
        '      <input id="rgPass" type="password" autocomplete="new-password">' +
        '      <span class="help">อย่างน้อย 6 ตัว</span></div>' +
        '    <div class="field"><label for="rgPass2">ยืนยันรหัสผ่าน</label>' +
        '      <input id="rgPass2" type="password" autocomplete="new-password"></div>' +
        '    <p class="form-error" role="alert"></p>' +
        '    <button class="btn-primary" type="submit">ส่งคำขอสมัคร</button>' +
        '    <p class="small-note">หลังสมัคร ผู้ดูแลจะอนุมัติและกำหนดสิทธิ์ให้ จากนั้นจึงเข้าสู่ระบบได้</p>' +
        '  </form>' +
        '</div>';
      document.body.appendChild(el);

      var q = function (sel) { return el.querySelector(sel); };
      var tabs = Array.prototype.slice.call(el.querySelectorAll('[data-tab]'));
      var forms = { login: q('[data-form=login]'), register: q('[data-form=register]') };
      var info = q('[data-el=info]');

      function showTab(name) {
        tabs.forEach(function (t) { t.setAttribute('aria-selected', String(t.dataset.tab === name)); });
        forms.login.hidden = name !== 'login';
        forms.register.hidden = name !== 'register';
      }
      tabs.forEach(function (t) {
        t.addEventListener('click', function () { info.hidden = true; showTab(t.dataset.tab); });
      });

      function busy(form, on, label) {
        var btn = form.querySelector('button[type=submit]');
        btn.disabled = on;
        btn.textContent = label;
      }

      forms.login.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        var form = forms.login;
        var err = form.querySelector('.form-error');
        if (form.querySelector('button[type=submit]').disabled) return;
        var user = q('#lgUser').value.trim();
        var pass = q('#lgPass').value;
        err.textContent = '';
        if (!user || !pass) { err.textContent = 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน'; return; }
        busy(form, true, 'กำลังเข้าสู่ระบบ…');
        try {
          var data = await call('login', { username: user, password: pass });
          saveSession({ token: data.token, exp: data.exp, user: data.user, config: data.config });
          el.remove();
          loginPromise = null;
          resolve(session);
        } catch (e) {
          err.textContent = e.message || 'เข้าสู่ระบบไม่สำเร็จ';
          q('#lgPass').value = '';
          busy(form, false, 'เข้าสู่ระบบ');
        }
      });

      forms.register.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        var form = forms.register;
        var err = form.querySelector('.form-error');
        if (form.querySelector('button[type=submit]').disabled) return;
        var name = q('#rgName').value.trim();
        var user = q('#rgUser').value.trim().toLowerCase();
        var pass = q('#rgPass').value;
        err.textContent = '';
        if (!name) { err.textContent = 'กรุณากรอกชื่อที่แสดง'; return; }
        if (!/^[a-z0-9._-]{3,20}$/.test(user)) { err.textContent = 'ชื่อผู้ใช้ต้องเป็นอักษรอังกฤษ ตัวเลข หรือ . _ - ยาว 3–20 ตัว'; return; }
        if (pass.length < 6) { err.textContent = 'รหัสผ่านต้องยาวอย่างน้อย 6 ตัว'; return; }
        if (pass !== q('#rgPass2').value) { err.textContent = 'รหัสผ่านทั้งสองช่องไม่ตรงกัน'; return; }
        busy(form, true, 'กำลังส่งคำขอ…');
        try {
          var data = await call('register', { username: user, name: name, password: pass });
          form.reset();
          q('#lgUser').value = user;
          info.textContent = data.firstAdmin
            ? 'สมัครสำเร็จ บัญชีนี้เป็นผู้ดูแลคนแรกของระบบ เข้าสู่ระบบได้เลย'
            : 'ส่งคำขอสมัครแล้ว กรุณาแจ้งผู้ดูแลให้อนุมัติ จากนั้นเข้าสู่ระบบด้วยชื่อผู้ใช้และรหัสผ่านที่ตั้งไว้';
          info.hidden = false;
          showTab('login');
          q('#lgPass').focus();
        } catch (e) {
          err.textContent = e.message || 'สมัครไม่สำเร็จ';
        } finally {
          busy(form, false, 'ส่งคำขอสมัคร');
        }
      });
    });
    return loginPromise;
  }

  function logout() {
    saveSession(null);
    location.reload();
  }

  /* ── เมนูผู้ใช้มุมขวาบน ── */
  function initUserMenu() {
    var btn = document.getElementById('userBtn');
    var menu = document.getElementById('userMenu');
    if (!btn || !menu) return;
    function close() { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      menu.hidden = !menu.hidden;
      btn.setAttribute('aria-expanded', String(!menu.hidden));
    });
    document.addEventListener('click', function (ev) { if (!menu.contains(ev.target)) close(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') close(); });
  }
  initUserMenu();

  /* ── จัดรูปแบบ ── */
  var nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  function num(n) { return nf.format(Number(n) || 0); }
  function baht(n) { return '฿' + num(n); }

  // ได้ชิ้นส่วนวันเวลาตามเวลาไทย ไม่ขึ้นกับโซนเวลาของเครื่อง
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
  function fmtTime(ms) {
    if (ms == null) return '';
    var p = dateParts(ms);
    return p.hour + ':' + p.minute;
  }
  /** ค่า datetime-local (ถือเป็นเวลาไทย) → มิลลิวินาที */
  function parseLocalInput(v) {
    if (!v) return null;
    var t = new Date(v.length === 16 ? v + ':00+07:00' : v + '+07:00').getTime();
    return isNaN(t) ? null : t;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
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

  window.App = {
    ApiError: ApiError,
    call: call,
    ensureLogin: ensureLogin,
    logout: logout,
    getSession: function () { return session; },
    updateConfig: function (config) {
      if (session && config) { session.config = config; saveSession(session); }
    },
    num: num,
    baht: baht,
    fmtDateTime: fmtDateTime,
    fmtTime: fmtTime,
    parseLocalInput: parseLocalInput,
    esc: esc,
    uuid: uuid,
    METHOD_LABEL: { cash: 'เงินสด', transfer: 'โอน / QR' },
    ROLE_LABEL: { staff: 'สตาฟ', account: 'บัญชี', admin: 'ผู้ดูแล' }
  };
})();
