/* หน้าสตาฟ: บันทึกการขายบัตร */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var RECENT_KEY = 'subsolum3.recent';
  var MAX_SIDE = 1600;       // ย่อรูปด้านยาวสุดไม่เกินเท่านี้ก่อนส่ง
  var JPEG_QUALITY = 0.82;

  var state = {
    qty: 1,
    price: null,
    maxQty: 99,
    method: null,        // 'cash' | 'transfer'
    slip: null,          // data URL ของรูปสลิป
    slipBusy: false,
    clientId: App.uuid(),// รหัสกันบันทึกซ้ำ: คงเดิมจนกว่าจะบันทึกสำเร็จ
    saving: false
  };

  var el = {
    qty: $('qty'), minus: $('btnMinus'), plus: $('btnPlus'),
    unitPrice: $('unitPrice'), total: $('total'),
    methods: Array.prototype.slice.call(document.querySelectorAll('.method')),
    slipBox: $('slipBox'), slipFilled: $('slipFilled'), slipThumb: $('slipThumb'),
    fileCamera: $('fileCamera'), filePick: $('filePick'),
    notice: $('notice'), save: $('btnSave'),
    viewer: $('viewer'), viewerImg: $('viewerImg'),
    recentList: $('recentList'), recentEmpty: $('recentEmpty')
  };

  /* ── แสดงผล ── */
  function render() {
    var qtyOk = isValidQty(state.qty);
    el.unitPrice.textContent = state.price == null ? 'กำลังโหลด…' : App.baht(state.price);
    el.total.textContent = state.price != null && qtyOk ? App.baht(state.qty * state.price) : '—';
    el.minus.disabled = state.saving || !qtyOk || state.qty <= 1;
    el.plus.disabled = state.saving || (qtyOk && state.qty >= state.maxQty);
    el.qty.disabled = state.saving;

    el.methods.forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.method === state.method));
      b.disabled = state.saving;
    });
    el.slipBox.hidden = state.method !== 'transfer';
    el.slipFilled.hidden = !state.slip;
    if (state.slip && el.slipThumb.src !== state.slip) el.slipThumb.src = state.slip;

    el.save.disabled = state.saving;
    el.save.textContent = state.saving ? 'กำลังบันทึก…' : 'บันทึกและเริ่มรายการใหม่';
  }

  function isValidQty(q) {
    return typeof q === 'number' && isFinite(q) && Math.floor(q) === q && q >= 1 && q <= state.maxQty;
  }

  function notice(kind, title, detailHtml) {
    if (!kind) { el.notice.hidden = true; return; }
    el.notice.className = 'notice ' + kind;
    el.notice.innerHTML = '<strong>' + App.esc(title) + '</strong>' + (detailHtml || '');
    el.notice.hidden = false;
  }

  /* ── จำนวนบัตร ── */
  function setQty(q) {
    state.qty = Math.min(Math.max(1, q), state.maxQty);
    el.qty.value = String(state.qty);
    render();
  }
  el.minus.addEventListener('click', function () { if (!state.saving) setQty((isValidQty(state.qty) ? state.qty : 1) - 1); });
  el.plus.addEventListener('click', function () { if (!state.saving) setQty((isValidQty(state.qty) ? state.qty : 0) + 1); });
  el.qty.addEventListener('input', function () {
    var digits = el.qty.value.replace(/\D/g, '').replace(/^0+/, '');
    if (digits === '') { el.qty.value = ''; state.qty = null; render(); return; }
    var n = Math.min(parseInt(digits, 10), state.maxQty);
    el.qty.value = String(n);
    state.qty = n;
    render();
  });
  el.qty.addEventListener('blur', function () { if (!isValidQty(state.qty)) setQty(1); });
  el.qty.addEventListener('focus', function () { el.qty.select(); });

  /* ── ช่องทางชำระ ── */
  el.methods.forEach(function (b) {
    b.addEventListener('click', function () {
      if (state.saving) return;
      state.method = b.dataset.method;
      render();
    });
  });

  /* ── รูปสลิป ── */
  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('decode')); };
      img.src = url;
    });
  }

  function readAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result)); };
      fr.onerror = function () { reject(new Error('read')); };
      fr.readAsDataURL(file);
    });
  }

  async function toSlipDataUrl(file) {
    var url = URL.createObjectURL(file);
    try {
      var img = await loadImage(url);
      var w = img.naturalWidth, h = img.naturalHeight;
      if (!w || !h) throw new Error('empty');
      var scale = Math.min(1, MAX_SIDE / Math.max(w, h));
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      var out = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
      if (out.indexOf('data:image/jpeg') !== 0) throw new Error('encode');
      return out;
    } catch (e) {
      // เบราว์เซอร์ย่อรูปไม่ได้ → ส่งไฟล์เดิมถ้าเป็นรูปและไม่ใหญ่เกิน
      if (/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && file.size <= 5 * 1024 * 1024) {
        return readAsDataUrl(file);
      }
      throw new Error('เปิดรูปนี้ไม่ได้ กรุณาถ่ายใหม่หรือเลือกรูปอื่น');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function onFileChosen(input) {
    var file = input.files && input.files[0];
    input.value = ''; // เลือกไฟล์เดิมซ้ำได้
    if (!file || state.saving) return;
    if (file.type && file.type.indexOf('image/') !== 0) {
      notice('err', 'ไฟล์นี้ไม่ใช่รูปภาพ', '<div>กรุณาถ่ายรูปหรือเลือกไฟล์รูปภาพ</div>');
      return;
    }
    state.slipBusy = true;
    try {
      state.slip = await toSlipDataUrl(file);
      if (el.notice.classList.contains('err')) notice(null);
    } catch (e) {
      notice('err', 'แนบรูปไม่สำเร็จ', '<div>' + App.esc(e.message) + '</div>');
    } finally {
      state.slipBusy = false;
      render();
    }
  }
  el.fileCamera.addEventListener('change', function () { onFileChosen(el.fileCamera); });
  el.filePick.addEventListener('change', function () { onFileChosen(el.filePick); });

  function openViewer() {
    if (!state.slip) return;
    el.viewerImg.src = state.slip;
    el.viewer.hidden = false;
  }
  function closeViewer() { el.viewer.hidden = true; el.viewerImg.removeAttribute('src'); }
  $('btnView').addEventListener('click', openViewer);
  el.slipThumb.addEventListener('click', openViewer);
  $('btnCloseViewer').addEventListener('click', closeViewer);
  el.viewer.addEventListener('click', function (ev) { if (ev.target === el.viewer || ev.target.classList.contains('viewer-body')) closeViewer(); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !el.viewer.hidden) closeViewer(); });

  /* ── รายการล่าสุดของเครื่องนี้ ── */
  function loadRecent() {
    try { return JSON.parse(sessionStorage.getItem(RECENT_KEY) || '[]') || []; } catch (e) { return []; }
  }
  function pushRecent(sale) {
    var list = loadRecent().filter(function (s) { return s.id !== sale.id; });
    list.unshift({ id: sale.id, ts: sale.ts, qty: sale.qty, total: sale.total, method: sale.method });
    list = list.slice(0, 5);
    try { sessionStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch (e) { /* ไม่เก็บก็ได้ */ }
    renderRecent(list);
  }
  function renderRecent(list) {
    list = list || loadRecent();
    el.recentEmpty.hidden = list.length > 0;
    el.recentList.innerHTML = list.map(function (s) {
      return '<li><span><b>' + App.esc(s.id) + '</b> · ' + App.esc(App.fmtTime(s.ts)) + ' น.</span>' +
        '<span class="num">' + s.qty + ' ใบ · ' + App.baht(s.total) + ' · ' + App.esc(App.METHOD_LABEL[s.method] || '') + '</span></li>';
    }).join('');
  }

  /* ── บันทึก ── */
  function validate() {
    if (state.price == null) return 'ยังโหลดราคาบัตรไม่ได้ กรุณารอสักครู่หรือตรวจอินเทอร์เน็ต';
    if (!isValidQty(state.qty)) return 'กรุณากรอกจำนวนบัตรอย่างน้อย 1 ใบ';
    if (!state.method) return 'กรุณาเลือกช่องทางชำระเงิน';
    if (state.method === 'transfer') {
      if (state.slipBusy) return 'กำลังเตรียมรูปหลักฐาน กรุณารอสักครู่';
      if (!state.slip) return 'รายการโอน / QR ต้องถ่ายรูปหรือแนบรูปหลักฐานก่อนบันทึก';
    }
    return null;
  }

  async function save() {
    if (state.saving) return; // กันกดซ้ำ
    var problem = validate();
    if (problem) { notice('err', 'ยังบันทึกไม่ได้', '<div>' + App.esc(problem) + '</div>'); return; }

    state.saving = true;
    render();
    notice('busy', 'กำลังบันทึก…', '<div>กรุณาอย่าปิดหน้านี้</div>');

    try {
      var data = await App.call('createSale', {
        clientId: state.clientId,
        qty: state.qty,
        unitPrice: state.price,
        method: state.method,
        image: state.method === 'transfer' ? state.slip : null
      }, { timeout: 60000 });

      var s = data.sale;
      if (data.config) applyConfig(data.config);
      pushRecent(s);
      notice('ok', 'บันทึกสำเร็จ',
        '<div class="big-id">' + App.esc(s.id) + '</div>' +
        '<div class="num">' + s.qty + ' ใบ · ' + App.baht(s.total) + ' · ' + App.esc(App.METHOD_LABEL[s.method] || '') +
        ' · ' + App.esc(App.fmtTime(s.ts)) + ' น.</div>' +
        (data.duplicate ? '<div>รายการนี้ถูกบันทึกไว้แล้วจากการส่งครั้งก่อน ระบบไม่ได้สร้างรายการซ้ำ</div>' : ''));

      // เตรียมฟอร์มสำหรับลูกค้าคนถัดไป (คงบัญชีสตาฟและราคาไว้)
      state.qty = 1;
      el.qty.value = '1';
      state.method = null;
      state.slip = null;
      el.slipThumb.removeAttribute('src');
      state.clientId = App.uuid();
    } catch (e) {
      // ไม่สำเร็จ: คงข้อมูล รูป และรหัสกันซ้ำไว้ให้ลองใหม่
      if (e.code === 'PRICE_CHANGED' && e.data && e.data.price) {
        state.price = e.data.price;
        notice('warn', 'ราคาบัตรมีการเปลี่ยนแปลง', '<div>' + App.esc(e.message) + '</div>');
      } else if (e.code === 'AUTH') {
        notice('err', 'ยังไม่ได้บันทึก', '<div>หมดเวลาเข้าสู่ระบบ กรุณาเข้าสู่ระบบแล้วกดบันทึกอีกครั้ง ข้อมูลและรูปยังอยู่ครบ</div>');
        App.ensureLogin().then(showUser);
      } else {
        notice('err', 'บันทึกไม่สำเร็จ',
          '<div>' + App.esc(e.message || 'เกิดข้อผิดพลาด') + '</div>' +
          '<div>ข้อมูลและรูปยังอยู่ครบ กดปุ่มบันทึกอีกครั้งได้เลย ระบบจะไม่สร้างรายการซ้ำ</div>');
      }
    } finally {
      state.saving = false;
      render();
    }
  }
  el.save.addEventListener('click', save);

  window.addEventListener('beforeunload', function (ev) {
    if (state.saving) { ev.preventDefault(); ev.returnValue = ''; }
  });

  /* ── เริ่มต้น ── */
  function applyConfig(config) {
    if (!config) return;
    if (config.price != null) state.price = config.price;
    if (config.maxQty) state.maxQty = config.maxQty;
    if (config.eventName) {
      $('eventName').textContent = String(config.eventName).replace(/\s*[—–-]\s*AT DOOR\s*$/i, '');
    }
    App.updateConfig(config);
    render();
  }

  function showUser() {
    var s = App.getSession();
    if (!s) return;
    $('whoName').textContent = s.user.name;
    $('recorderName').textContent = s.user.name;
    $('navAccount').hidden = s.user.role === 'staff';
  }

  async function refreshConfig() {
    if (state.saving || !App.getSession()) return;
    try {
      var data = await App.call('config');
      applyConfig(data.config);
    } catch (e) {
      if (e.code === 'AUTH') { await App.ensureLogin(); showUser(); return refreshConfig(); }
      if (state.price == null) {
        notice('warn', 'โหลดราคาบัตรไม่ได้', '<div>' + App.esc(e.message) + '</div>');
      }
    }
  }

  $('btnLogout').addEventListener('click', function () {
    if (state.saving) return;
    if (confirm('ออกจากระบบใช่ไหม?')) App.logout();
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshConfig(); });

  render();
  renderRecent();
  App.ensureLogin().then(function (s) {
    showUser();
    applyConfig(s.config);
    refreshConfig();
  });
})();
