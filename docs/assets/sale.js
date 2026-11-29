(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var t = App.t;
  var RECENT_KEY = 'subsolum3.recent';
  var MAX_SIDE = 1600;
  var JPEG_QUALITY = 0.82;
  var DEFAULT_METHOD = 'transfer';

  var state = {
    qty: 1,
    price: null,
    maxQty: 99,
    method: DEFAULT_METHOD,
    slip: null,
    slipBusy: false,
    clientId: App.uuid(),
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

  function isValidQty(q) {
    return typeof q === 'number' && isFinite(q) && Math.floor(q) === q && q >= 1 && q <= state.maxQty;
  }

  function render() {
    var qtyOk = isValidQty(state.qty);
    el.unitPrice.textContent = state.price == null ? t('sale.loadingPrice') : App.baht(state.price);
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
    el.save.textContent = t(state.saving ? 'sale.saving' : 'sale.save');
  }

  function notice(kind, title, detailHtml) {
    if (!kind) { el.notice.hidden = true; return; }
    el.notice.className = 'notice ' + kind;
    el.notice.innerHTML = '<strong>' + App.esc(title) + '</strong>' + (detailHtml || '');
    el.notice.hidden = false;
  }

  function line(text) { return '<div>' + App.esc(text) + '</div>'; }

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

  el.methods.forEach(function (b) {
    b.addEventListener('click', function () {
      if (state.saving) return;
      state.method = b.dataset.method;
      render();
    });
  });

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
      var w = img.naturalWidth;
      var h = img.naturalHeight;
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
      if (/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && file.size <= 5 * 1024 * 1024) {
        return readAsDataUrl(file);
      }
      throw new Error(t('sale.imageOpenFail'));
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function onFileChosen(input) {
    var file = input.files && input.files[0];
    input.value = '';
    if (!file || state.saving) return;
    if (file.type && file.type.indexOf('image/') !== 0) {
      notice('err', t('sale.notImage'), line(t('sale.notImageBody')));
      return;
    }
    state.slipBusy = true;
    try {
      state.slip = await toSlipDataUrl(file);
      if (el.notice.classList.contains('err')) notice(null);
    } catch (e) {
      notice('err', t('sale.attachFailed'), line(e.message));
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
  el.viewer.addEventListener('click', function (ev) {
    if (ev.target === el.viewer || ev.target.classList.contains('viewer-body')) closeViewer();
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !el.viewer.hidden) closeViewer(); });

  function loadRecent() {
    try { return JSON.parse(sessionStorage.getItem(RECENT_KEY) || '[]') || []; } catch (e) { return []; }
  }
  function pushRecent(sale) {
    var list = loadRecent().filter(function (s) { return s.id !== sale.id; });
    list.unshift({ id: sale.id, ts: sale.ts, qty: sale.qty, total: sale.total, method: sale.method });
    list = list.slice(0, 5);
    try { sessionStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch (e) { list = list; }
    renderRecent(list);
  }
  function saleLine(s) {
    return t('sale.tickets', [s.qty]) + ' · ' + App.baht(s.total) + ' · ' + App.methodLabel(s.method);
  }
  function renderRecent(list) {
    list = list || loadRecent();
    el.recentEmpty.hidden = list.length > 0;
    el.recentList.innerHTML = list.map(function (s) {
      return '<li><span><b>' + App.esc(s.id) + '</b> · ' + App.esc(App.fmtTime(s.ts)) + '</span>' +
        '<span class="num">' + App.esc(saleLine(s)) + '</span></li>';
    }).join('');
  }

  function validate() {
    if (state.price == null) return t('sale.errPrice');
    if (!isValidQty(state.qty)) return t('sale.errQty');
    if (!state.method) return t('sale.errMethod');
    if (state.method === 'transfer') {
      if (state.slipBusy) return t('sale.errSlipBusy');
      if (!state.slip) return t('sale.errSlip');
    }
    return null;
  }

  async function save() {
    if (state.saving) return;
    var problem = validate();
    if (problem) { notice('err', t('sale.cannotSave'), line(problem)); return; }

    state.saving = true;
    render();
    notice('busy', t('sale.savingTitle'), line(t('sale.savingBody')));

    try {
      var data = await App.call('createSale', {
        clientId: state.clientId,
        qty: state.qty,
        unitPrice: state.price,
        method: state.method,
        image: state.method === 'transfer' ? state.slip : null
      }, { timeout: 60000 });

      var s = data.sale;
      if (data.config) App.setSessionInfo({ config: data.config });
      pushRecent(s);
      notice('ok', t('sale.saved'),
        '<div class="big-id">' + App.esc(s.id) + '</div>' +
        '<div class="num">' + App.esc(saleLine(s) + ' · ' + App.fmtTime(s.ts)) + '</div>' +
        (data.duplicate ? line(t('sale.dupNote')) : ''));

      state.qty = 1;
      el.qty.value = '1';
      state.method = DEFAULT_METHOD;
      state.slip = null;
      el.slipThumb.removeAttribute('src');
      state.clientId = App.uuid();
    } catch (e) {
      if (e.code === 'PRICE_CHANGED' && e.data && e.data.price) {
        state.price = e.data.price;
        notice('warn', t('sale.priceChanged'), line(e.message));
      } else if (e.code === 'AUTH') {
        notice('err', t('sale.notSaved'), line(t('sale.sessionExpired')));
        App.ensureLogin();
      } else if (e.code === 'NETWORK' || e.code === 'BUSY' || e.code === 'SERVER') {
        notice('err', t('sale.saveFailed'), line(e.message) + line(t('sale.keepNote')));
      } else {
        notice('err', t('sale.saveFailed'), line(e.message));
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

  function applyConfig() {
    var s = App.getSession();
    if (!s) return;
    var config = s.config || {};
    if (config.price != null) state.price = config.price;
    if (config.maxQty) state.maxQty = config.maxQty;
    if (config.eventName) {
      $('eventName').textContent = String(config.eventName).replace(/\s*[—–-]\s*AT DOOR\s*$/i, '');
    }
    $('recorderName').textContent = s.user.name;
    render();
  }

  App.on('session', applyConfig);

  App.views.sale = {
    show: function () {
      applyConfig();
      renderRecent();
    },
    relabel: function () {
      render();
      renderRecent();
    }
  };

  render();
})();
