(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var t = App.t;
  var esc = App.esc;
  var RECENT_KEY = 'subsolum3.recent';
  var CATALOG_KEY = 'subsolum3.catalog';
  var IMAGES_KEY = 'subsolum3.productImages';
  var MAX_SIDE = 1280;
  var JPEG_QUALITY = 0.8;
  var DEFAULT_METHOD = 'transfer';
  var TICKET = 'ticket';

  var TICKET_ICON = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v3a2.500 2.500 0 0 0 0 5v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3a2.500 2.500 0 0 0 0-5z"/><path d="M14 5v14" stroke-dasharray="2 2.500"/></svg>';

  var catalog = readJson(CATALOG_KEY, null);
  var images = readJson(IMAGES_KEY, {});
  var catalogLoading = false;

  var state = {
    ticket: 0,
    items: {},
    method: DEFAULT_METHOD,
    slip: null,
    slipBusy: false,
    clientId: App.uuid(),
    saving: false
  };

  var el = {
    tiles: $('tiles'), catalogHint: $('catalogHint'),
    lines: $('orderLines'), orderEmpty: $('orderEmpty'), clear: $('btnClearOrder'),
    total: $('total'),
    methods: Array.prototype.slice.call(document.querySelectorAll('.method')),
    slipBox: $('slipBox'), slipFilled: $('slipFilled'), slipThumb: $('slipThumb'),
    fileCamera: $('fileCamera'), filePick: $('filePick'),
    notice: $('notice'), save: $('btnSave'),
    viewer: $('viewer'), viewerImg: $('viewerImg'),
    recentList: $('recentList'), recentEmpty: $('recentEmpty')
  };

  function readJson(key, fallback) {
    try {
      var v = JSON.parse(localStorage.getItem(key) || 'null');
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }

  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { return; }
  }

  function price() {
    return catalog && catalog.price != null ? catalog.price : null;
  }

  function maxTicket() { return (catalog && catalog.maxQty) || 99; }
  function maxItem() { return (catalog && catalog.maxItemQty) || 999; }

  function products() {
    return catalog && catalog.products ? catalog.products : [];
  }

  function sellable() {
    return products().filter(function (p) { return p.sellable && p.price > 0; });
  }

  function findProduct(id) {
    return products().filter(function (p) { return p.id === id; })[0];
  }

  function orderLines() {
    var lines = [];
    if (state.ticket > 0) {
      lines.push({ key: TICKET, name: t('pos.ticket'), price: price(), qty: state.ticket });
    }
    sellable().forEach(function (p) {
      if (state.items[p.id] > 0) lines.push({ key: p.id, name: p.name, price: p.price, qty: state.items[p.id] });
    });
    return lines;
  }

  function orderTotal() {
    var sum = 0;
    orderLines().forEach(function (l) { sum += (l.price || 0) * l.qty; });
    return sum;
  }

  function qtyOf(key) {
    return key === TICKET ? state.ticket : (state.items[key] || 0);
  }

  function setQty(key, qty) {
    var max = key === TICKET ? maxTicket() : maxItem();
    var n = Math.max(0, Math.min(max, qty));
    if (key === TICKET) state.ticket = n;
    else if (n > 0) state.items[key] = n;
    else delete state.items[key];
  }

  function imageHtml(p) {
    var img = images[p.id];
    if (img && img.v === p.imageVer && img.data) return '<img src="' + esc(img.data) + '" alt="">';
    return '<span aria-hidden="true">' + esc(p.name.trim().charAt(0).toUpperCase()) + '</span>';
  }

  function ticketMeta() {
    var parts = [];
    var linked = products().filter(function (p) { return p.perTicket > 0; }).map(function (p) {
      return p.name + ' ×' + App.num(p.perTicket);
    });
    if (linked.length) parts.push(t('pos.includes', [linked.join(' · ')]));
    if (catalog && catalog.ticketsRemaining != null) parts.push(t('pos.left', [App.num(catalog.ticketsRemaining)]));
    return parts.join(' · ');
  }

  function renderTiles() {
    var html = '';
    var ticketQty = state.ticket;
    html += '<button type="button" class="tile ticket' + (ticketQty ? ' in-order' : '') + '" data-add="' + TICKET + '"' +
      (price() == null || state.saving ? ' disabled' : '') + '>' +
      '<span class="tile-img">' + TICKET_ICON + '</span>' +
      '<span class="tile-body"><span class="tile-name">' + esc(t('pos.ticket')) + '</span>' +
      '<span class="tile-price num">' + (price() == null ? esc(t('sale.loadingPrice')) : App.baht(price())) + '</span>' +
      '<span class="tile-meta">' + esc(ticketMeta()) + '</span></span>' +
      (ticketQty ? '<span class="tile-badge num">' + ticketQty + '</span>' : '') + '</button>';
    sellable().forEach(function (p) {
      var qty = state.items[p.id] || 0;
      html += '<button type="button" class="tile' + (qty ? ' in-order' : '') + '" data-add="' + esc(p.id) + '"' + (state.saving ? ' disabled' : '') + '>' +
        '<span class="tile-img">' + imageHtml(p) + '</span>' +
        '<span class="tile-body"><span class="tile-name">' + esc(p.name) + '</span>' +
        '<span class="tile-price num">' + App.baht(p.price) + '</span>' +
        '<span class="tile-meta' + (p.onHand <= 0 ? ' warn' : '') + '">' + esc(p.onHand <= 0 ? t('pos.out') : t('pos.left', [App.num(p.onHand)])) + '</span></span>' +
        (qty ? '<span class="tile-badge num">' + qty + '</span>' : '') + '</button>';
    });
    el.tiles.innerHTML = html;
    el.catalogHint.textContent = catalogLoading && !catalog ? t('pos.loading') : '';
  }

  function renderOrder() {
    var lines = orderLines();
    el.orderEmpty.hidden = lines.length > 0;
    el.clear.hidden = lines.length === 0;
    el.clear.disabled = state.saving;
    el.lines.innerHTML = lines.map(function (l) {
      return '<li data-line="' + esc(l.key) + '">' +
        '<div class="line-name"><b>' + esc(l.name) + '</b><span class="muted num">' + App.baht(l.price) + '</span></div>' +
        '<div class="line-step">' +
        '<button type="button" data-step="-1" aria-label="' + esc(t('sale.qtyMinus')) + '"' + (state.saving ? ' disabled' : '') + '>−</button>' +
        '<input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" value="' + l.qty + '" aria-label="' + esc(l.name) + '"' + (state.saving ? ' disabled' : '') + '>' +
        '<button type="button" data-step="1" aria-label="' + esc(t('sale.qtyPlus')) + '"' + (state.saving ? ' disabled' : '') + '>+</button></div>' +
        '<div class="line-total num">' + App.baht(l.price * l.qty) + '</div>' +
        '<button type="button" class="line-x" data-remove aria-label="' + esc(t('pos.remove') + ' ' + l.name) + '"' + (state.saving ? ' disabled' : '') + '>×</button></li>';
    }).join('');
  }

  function renderTotals() {
    el.total.textContent = App.baht(orderTotal());
    Array.prototype.forEach.call(el.lines.querySelectorAll('li[data-line]'), function (li) {
      var key = li.getAttribute('data-line');
      var line = orderLines().filter(function (l) { return l.key === key; })[0];
      if (line) li.querySelector('.line-total').textContent = App.baht(line.price * line.qty);
    });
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

  function render() {
    renderTiles();
    renderOrder();
    renderTotals();
  }

  function notice(kind, title, detailHtml) {
    if (!kind) { el.notice.hidden = true; return; }
    el.notice.className = 'notice ' + kind;
    el.notice.innerHTML = '<strong>' + esc(title) + '</strong>' + (detailHtml || '');
    el.notice.hidden = false;
  }

  function line(text) { return '<div>' + esc(text) + '</div>'; }

  el.tiles.addEventListener('click', function (ev) {
    var tile = ev.target.closest('[data-add]');
    if (!tile || tile.disabled || state.saving) return;
    var key = tile.getAttribute('data-add');
    if (el.notice.classList.contains('ok')) notice(null);
    setQty(key, qtyOf(key) + 1);
    render();
  });

  el.lines.addEventListener('click', function (ev) {
    if (state.saving) return;
    var li = ev.target.closest('li[data-line]');
    if (!li) return;
    var key = li.getAttribute('data-line');
    var step = ev.target.closest('[data-step]');
    if (step) { setQty(key, qtyOf(key) + Number(step.getAttribute('data-step'))); render(); return; }
    if (ev.target.closest('[data-remove]')) { setQty(key, 0); render(); }
  });

  el.lines.addEventListener('input', function (ev) {
    var input = ev.target;
    var li = input.closest('li[data-line]');
    if (!li || input.tagName !== 'INPUT') return;
    var key = li.getAttribute('data-line');
    var digits = input.value.replace(/\D/g, '').replace(/^0+/, '');
    if (digits === '') { input.value = ''; return; }
    var max = key === TICKET ? maxTicket() : maxItem();
    var n = Math.min(parseInt(digits, 10), max);
    input.value = String(n);
    setQty(key, n);
    renderTiles();
    renderTotals();
  });

  el.lines.addEventListener('change', function (ev) {
    var input = ev.target;
    var li = input.closest('li[data-line]');
    if (!li || input.tagName !== 'INPUT') return;
    if (input.value === '') { setQty(li.getAttribute('data-line'), 1); }
    render();
  });

  el.lines.addEventListener('focusin', function (ev) {
    if (ev.target.tagName === 'INPUT') ev.target.select();
  });

  el.clear.addEventListener('click', function () {
    if (state.saving) return;
    state.ticket = 0;
    state.items = {};
    render();
  });

  el.methods.forEach(function (b) {
    b.addEventListener('click', function () {
      if (state.saving) return;
      state.method = b.dataset.method;
      renderTotals();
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
      renderTotals();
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
    list.unshift({ id: sale.id, ts: sale.ts, qty: sale.qty, total: sale.total, method: sale.method, itemsText: sale.itemsText || '' });
    list = list.slice(0, 5);
    try { sessionStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch (e) { list = list; }
    renderRecent(list);
  }
  function saleLine(s) {
    var parts = [];
    if (s.qty > 0) parts.push(t('sale.tickets', [s.qty]));
    if (s.itemsText) parts.push(s.itemsText);
    parts.push(App.baht(s.total));
    parts.push(App.methodLabel(s.method));
    return parts.join(' · ');
  }
  function renderRecent(list) {
    list = list || loadRecent();
    el.recentEmpty.hidden = list.length > 0;
    el.recentList.innerHTML = list.map(function (s) {
      return '<li><span><b>' + esc(s.id) + '</b> · ' + esc(App.fmtTime(s.ts)) + '</span>' +
        '<span class="num">' + esc(saleLine(s)) + '</span></li>';
    }).join('');
  }

  function validate() {
    if (!orderLines().length) return t('pos.errEmpty');
    if (state.ticket > 0 && price() == null) return t('sale.errPrice');
    if (!state.method) return t('sale.errMethod');
    if (state.method === 'transfer') {
      if (state.slipBusy) return t('sale.errSlipBusy');
      if (!state.slip) return t('sale.errSlip');
    }
    return null;
  }

  function applySaleToStock(sale) {
    if (!catalog) return;
    if (catalog.ticketsRemaining != null) catalog.ticketsRemaining = Math.max(catalog.ticketsRemaining - sale.qty, 0);
    products().forEach(function (p) {
      if (sale.qty > 0 && p.perTicket > 0) p.onHand -= sale.qty * p.perTicket;
    });
    (sale.items || []).forEach(function (it) {
      var p = findProduct(it.id);
      if (p) p.onHand -= it.qty;
    });
    writeJson(CATALOG_KEY, catalog);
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
        qty: state.ticket,
        unitPrice: price(),
        items: Object.keys(state.items).map(function (id) { return { id: id, qty: state.items[id] }; }),
        expectedTotal: orderTotal(),
        method: state.method,
        image: state.method === 'transfer' ? state.slip : null
      }, { timeout: 60000 });

      var s = data.sale;
      if (!data.duplicate) applySaleToStock(s);
      if (data.config) App.setSessionInfo({ config: data.config });
      pushRecent(s);
      notice('ok', t('sale.saved'),
        '<div class="big-id">' + esc(s.id) + '</div>' +
        '<div class="num">' + esc(saleLine(s) + ' · ' + App.fmtTime(s.ts)) + '</div>' +
        (data.duplicate ? line(t('sale.dupNote')) : ''));

      state.ticket = 0;
      state.items = {};
      state.method = DEFAULT_METHOD;
      state.slip = null;
      el.slipThumb.removeAttribute('src');
      state.clientId = App.uuid();
    } catch (e) {
      if (e.code === 'PRICE_CHANGED') {
        notice('warn', t('sale.priceChanged'), line(e.message));
        loadCatalog();
      } else if (e.code === 'AUTH') {
        notice('err', t('sale.notSaved'), line(t('sale.sessionExpired')));
        App.ensureLogin();
      } else if (e.code === 'NETWORK' || e.code === 'BUSY' || e.code === 'SERVER') {
        notice('err', t('sale.saveFailed'), line(e.message) + line(t('sale.keepNote')));
      } else {
        notice('err', t('sale.saveFailed'), line(e.message));
        if (e.code === 'SOLD_OUT' || e.code === 'BAD_REQUEST') loadCatalog();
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

  function pruneOrder() {
    var ok = {};
    sellable().forEach(function (p) { ok[p.id] = true; });
    Object.keys(state.items).forEach(function (id) { if (!ok[id]) delete state.items[id]; });
  }

  async function loadImages() {
    var wanted = products().filter(function (p) {
      return p.imageVer && (!images[p.id] || images[p.id].v !== p.imageVer);
    }).map(function (p) { return p.id; });
    var changed = false;
    Object.keys(images).forEach(function (id) {
      var p = findProduct(id);
      if (!p || !p.imageVer) { delete images[id]; changed = true; }
    });
    if (wanted.length) {
      try {
        var data = await App.call('productImages', { ids: wanted });
        Object.keys(data.images || {}).forEach(function (id) { images[id] = data.images[id]; });
        changed = true;
      } catch (e) { changed = changed; }
    }
    if (changed) {
      writeJson(IMAGES_KEY, images);
      if (!state.saving) renderTiles();
    }
  }

  async function loadCatalog() {
    if (catalogLoading || !App.getSession() || !App.can('sale.create')) return;
    catalogLoading = true;
    if (!catalog) renderTiles();
    try {
      var data = await App.call('catalog');
      catalog = {
        price: data.price, totalTickets: data.totalTickets, ticketsRemaining: data.ticketsRemaining,
        maxQty: data.maxQty, maxItemQty: data.maxItemQty, products: data.products || []
      };
      writeJson(CATALOG_KEY, catalog);
      if (data.config) App.setSessionInfo({ config: data.config });
      pruneOrder();
      loadImages();
    } catch (e) {
      if (e.code === 'AUTH') App.ensureLogin();
      else if (e.code === 'FORBIDDEN') App.refreshSession();
      else if (!catalog) notice('warn', t('sale.priceLoadFail'), line(e.message));
    } finally {
      catalogLoading = false;
      if (!state.saving) render();
    }
  }

  function applySession() {
    var s = App.getSession();
    if (!s) return;
    var config = s.config || {};
    if (catalog && config.price != null && catalog.price !== config.price) {
      catalog.price = config.price;
      writeJson(CATALOG_KEY, catalog);
    }
    if (config.eventName) {
      $('eventName').textContent = String(config.eventName).replace(/\s*[—–-]\s*AT DOOR\s*$/i, '');
    }
    $('recorderName').textContent = s.user.name;
    if (App.currentView === 'sale' && !state.saving) render();
  }

  App.on('session', applySession);

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && App.currentView === 'sale' && !state.saving) loadCatalog();
  });

  App.views.sale = {
    show: function () {
      applySession();
      render();
      renderRecent();
      loadCatalog();
    },
    relabel: function () {
      render();
      renderRecent();
    }
  };

  render();
})();
