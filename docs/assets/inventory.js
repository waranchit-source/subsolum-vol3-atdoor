(function () {
  'use strict';

  var root = document.getElementById('view-inventory');
  var t = App.t;
  var esc = App.esc;
  var IMAGES_KEY = 'subsolum3.productImages';
  var MAX_IMAGE_CHARS = 44000;

  var inv = null;
  var loading = false;
  var busy = false;
  var error = '';
  var productMsg = { kind: '', text: '' };
  var inboundMsg = { kind: '', text: '' };
  var productDraft = emptyProduct();
  var inboundDraft = { productId: '', qty: '', note: '' };
  var images = readImages();

  function readImages() {
    try { return JSON.parse(localStorage.getItem(IMAGES_KEY) || '{}') || {}; } catch (e) { return {}; }
  }

  function writeImages() {
    try { localStorage.setItem(IMAGES_KEY, JSON.stringify(images)); } catch (e) { return; }
  }

  function emptyProduct() {
    return { id: '', name: '', unit: '', perTicket: '1', active: true, price: '', sellable: false, image: null, removeImage: false };
  }

  function q(sel) { return root.querySelector(sel); }

  function capture() {
    if (q('#pdName')) {
      productDraft.name = q('#pdName').value;
      productDraft.unit = q('#pdUnit').value;
      productDraft.perTicket = q('#pdPer').value;
      productDraft.price = q('#pdPrice').value;
      productDraft.sellable = q('#pdSellable').checked;
      productDraft.active = q('#pdActive').checked;
    }
    if (q('#ibProduct')) {
      inboundDraft.productId = q('#ibProduct').value;
      inboundDraft.qty = q('#ibQty').value;
      inboundDraft.note = q('#ibNote').value;
    }
  }

  function msgHtml(m) {
    return '<p class="msg' + (m.kind ? ' ' + m.kind : '') + '" role="status">' + esc(m.text) + '</p>';
  }

  function savedImage(p) {
    var img = images[p.id];
    return img && img.v === p.imageVer && img.data ? img.data : '';
  }

  function thumbHtml(p) {
    var data = savedImage(p);
    if (data) return '<img class="thumb" src="' + esc(data) + '" alt="">';
    return '<span class="thumb empty" aria-hidden="true">' + esc(p.name.trim().charAt(0).toUpperCase()) + '</span>';
  }

  function productsHtml() {
    var canConfig = App.can('inventory.config');
    if (!inv.products.length) return '<p class="empty-note">' + esc(t('inv.productsEmpty')) + '</p>';
    return '<div class="table-wrap flat"><table class="grid"><thead><tr>' +
      '<th>' + esc(t('inv.colPhoto')) + '</th><th>' + esc(t('inv.colId')) + '</th><th>' + esc(t('inv.name')) + '</th><th>' + esc(t('inv.unit')) + '</th>' +
      '<th class="r">' + esc(t('inv.perTicketCol')) + '</th><th class="r">' + esc(t('inv.colPrice')) + '</th><th>' + esc(t('inv.colSell')) + '</th>' +
      '<th class="r">' + esc(t('dash.inbound')) + '</th><th class="r">' + esc(t('dash.used')) + '</th><th class="r">' + esc(t('dash.onHand')) + '</th>' +
      '<th class="r">' + esc(t('dash.covers')) + '</th><th>' + esc(t('inv.colStatus')) + '</th>' + (canConfig ? '<th></th>' : '') + '</tr></thead><tbody>' +
      inv.products.map(function (p) {
        return '<tr data-product="' + esc(p.id) + '"><td>' + thumbHtml(p) + '</td><td>' + esc(p.id) + '</td><td><b>' + esc(p.name) + '</b></td>' +
          '<td>' + esc(p.unit || '—') + '</td>' +
          '<td class="r">' + App.num(p.perTicket) + '</td>' +
          '<td class="r">' + (p.price > 0 ? App.baht(p.price) : '—') + '</td>' +
          '<td>' + esc(t(p.sellable ? 'inv.yes' : 'inv.no')) + '</td>' +
          '<td class="r">' + App.num(p.inbound) + '</td><td class="r">' + App.num(p.used) + '</td>' +
          '<td class="r"><b>' + App.num(p.onHand) + '</b></td>' +
          '<td class="r">' + (p.ticketsCovered == null ? '—' : esc(t('dash.coversValue', [App.num(p.ticketsCovered)]))) + '</td>' +
          '<td><span class="chip ' + (p.active ? 'approved' : 'neutral') + '">' + esc(t(p.active ? 'inv.active' : 'inv.inactive')) + '</span></td>' +
          (canConfig ? '<td><button class="btn-sm small" type="button" data-act="edit">' + esc(t('common.edit')) + '</button></td>' : '') +
          '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  function draftImage() {
    var d = productDraft;
    if (d.image) return d.image;
    if (d.removeImage || !d.id) return '';
    var p = inv.products.filter(function (x) { return x.id === d.id; })[0];
    return p ? savedImage(p) : '';
  }

  function productFormHtml() {
    if (!App.can('inventory.config')) return '';
    var d = productDraft;
    var img = draftImage();
    return '<section class="card"><h2 class="card-title">' + esc(d.id ? t('inv.editProduct', [d.id]) : t('inv.addProduct')) + '</h2>' +
      '<form id="productForm" novalidate>' +
      '<div class="field"><label for="pdName">' + esc(t('inv.name')) + '</label><input id="pdName" type="text" maxlength="60" value="' + esc(d.name) + '"></div>' +
      '<div class="field-row">' +
      '<div class="field"><label for="pdUnit">' + esc(t('inv.unit')) + '</label><input id="pdUnit" type="text" maxlength="20" placeholder="' + esc(t('inv.unitPh')) + '" value="' + esc(d.unit) + '"></div>' +
      '<div class="field"><label for="pdPer">' + esc(t('inv.perTicket')) + '</label><input id="pdPer" type="text" inputmode="decimal" value="' + esc(d.perTicket) + '"></div>' +
      '</div>' +
      '<span class="help block">' + esc(t('inv.perTicketHelp')) + '</span>' +
      '<div class="field"><label for="pdPrice">' + esc(t('inv.price')) + '</label><input id="pdPrice" type="text" inputmode="decimal" value="' + esc(d.price) + '"></div>' +
      '<label class="check block"><input id="pdSellable" type="checkbox"' + (d.sellable ? ' checked' : '') + '><span>' + esc(t('inv.sellableLabel')) + '</span></label>' +
      '<div class="field"><span class="field-label">' + esc(t('inv.photo')) + '</span>' +
      '<div class="photo-row">' +
      (img ? '<img class="thumb large" src="' + esc(img) + '" alt="">' : '<span class="thumb large empty" aria-hidden="true">?</span>') +
      '<input class="file-input" id="pdPhoto" type="file" accept="image/*" tabindex="-1">' +
      '<label class="btn-sm" for="pdPhoto">' + esc(t('inv.choosePhoto')) + '</label>' +
      (img ? '<button class="btn-sm" type="button" data-act="remove-photo">' + esc(t('inv.removePhoto')) + '</button>' : '') +
      '</div></div>' +
      '<label class="check block"><input id="pdActive" type="checkbox"' + (d.active ? ' checked' : '') + '><span>' + esc(t('inv.activeLabel')) + '</span></label>' +
      '<div class="modal-actions"><button class="btn-sm solid" type="submit"' + (busy ? ' disabled' : '') + '>' + esc(t('inv.saveProduct')) + '</button>' +
      (d.id ? '<button class="btn-sm" type="button" data-act="cancel-edit">' + esc(t('inv.cancelEdit')) + '</button>' : '') + '</div>' +
      msgHtml(productMsg) + '</form></section>';
  }

  function inboundFormHtml() {
    if (!App.can('inventory.inbound')) return '';
    var d = inboundDraft;
    return '<section class="card"><h2 class="card-title">' + esc(t('inv.inboundTitle')) + '</h2>' +
      '<form id="inboundForm" novalidate>' +
      '<div class="field"><label for="ibProduct">' + esc(t('inv.product')) + '</label><select id="ibProduct">' +
      '<option value="">' + esc(t('inv.chooseProduct')) + '</option>' +
      inv.products.map(function (p) {
        return '<option value="' + esc(p.id) + '"' + (d.productId === p.id ? ' selected' : '') + '>' + esc(p.id + ' · ' + p.name) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label for="ibQty">' + esc(t('inv.qty')) + '</label><input id="ibQty" type="text" inputmode="decimal" value="' + esc(d.qty) + '"></div>' +
      '<div class="field"><label for="ibNote">' + esc(t('inv.note')) + '</label><input id="ibNote" type="text" maxlength="200" value="' + esc(d.note) + '"></div>' +
      '<div class="modal-actions"><button class="btn-sm solid" type="submit"' + (busy ? ' disabled' : '') + '>' + esc(t('inv.saveInbound')) + '</button></div>' +
      msgHtml(inboundMsg) + '</form></section>';
  }

  function typeChip(type) {
    var cls = type === 'inbound' ? 'approved' : type === 'restore' ? 'transfer' : type === 'direct' ? 'cash' : 'neutral';
    return '<span class="chip ' + cls + '">' + esc(t('inv.type.' + type)) + '</span>';
  }

  function logHtml() {
    var canDelete = App.can('history.delete');
    if (!inv.log.length) return '<p class="empty-note">' + esc(t('inv.logEmpty')) + '</p>';
    return (inv.logTotal > inv.log.length ? '<p class="small-note top">' + esc(t('inv.logShown', [inv.log.length, inv.logTotal])) + '</p>' : '') +
      '<div class="table-wrap flat"><table class="grid"><thead><tr>' +
      '<th>' + esc(t('inv.colTime')) + '</th><th>' + esc(t('inv.product')) + '</th><th>' + esc(t('inv.colType')) + '</th><th class="r">' + esc(t('inv.colQty')) + '</th>' +
      '<th>' + esc(t('inv.colRef')) + '</th><th>' + esc(t('inv.colBy')) + '</th><th>' + esc(t('inv.colNote')) + '</th>' + (canDelete ? '<th></th>' : '') + '</tr></thead><tbody>' +
      inv.log.map(function (l) {
        return '<tr data-entry="' + esc(l.id) + '"><td>' + esc(App.fmtDateTime(l.ts)) + '</td>' +
          '<td><b>' + esc(l.productName) + '</b> <span class="muted">' + esc(l.productId) + '</span></td>' +
          '<td>' + typeChip(l.type) + '</td>' +
          '<td class="r"><b>' + (l.qty > 0 ? '+' : '') + App.num(l.qty) + '</b></td>' +
          '<td>' + esc(l.ref || '—') + '</td><td>' + esc(l.by) + '</td><td>' + esc(l.note || '') + '</td>' +
          (canDelete ? '<td><button class="btn-sm small danger" type="button" data-act="delete-entry">' + esc(t('common.delete')) + '</button></td>' : '') +
          '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  function render() {
    var head = '<div class="view-head"><div><h1 class="title">' + esc(t('inv.title')) + '</h1><p class="subtitle">' + esc(t('inv.subtitle')) + '</p></div>' +
      '<div class="group"><button class="btn-sm" type="button" data-act="refresh"' + (loading ? ' disabled' : '') + '>' +
      esc(t(loading ? 'common.loading' : 'common.refresh')) + '</button></div></div>' +
      '<p class="form-error" role="alert"' + (error ? '' : ' hidden') + '>' + esc(error) + '</p>';
    if (!inv) { root.innerHTML = head; return; }
    var forms = productFormHtml() + inboundFormHtml();
    root.innerHTML = head +
      '<section class="card section"><h2 class="card-title">' + esc(t('inv.products')) + '</h2>' + productsHtml() + '</section>' +
      (forms ? '<div class="form-grid section">' + forms + '</div>' : '') +
      '<section class="card section"><h2 class="card-title">' + esc(t('inv.log')) + '</h2>' + logHtml() + '</section>';
  }

  function handleError(e) {
    if (e.code === 'AUTH') { App.ensureLogin(); return true; }
    if (e.code === 'FORBIDDEN') { App.refreshSession(); }
    return false;
  }

  async function loadImages() {
    if (!inv) return;
    var wanted = inv.products.filter(function (p) {
      return p.imageVer && (!images[p.id] || images[p.id].v !== p.imageVer);
    }).map(function (p) { return p.id; });
    if (!wanted.length) return;
    try {
      var data = await App.call('productImages', { ids: wanted });
      Object.keys(data.images || {}).forEach(function (id) { images[id] = data.images[id]; });
      writeImages();
      if (!busy) { capture(); render(); }
    } catch (e) { return; }
  }

  async function load() {
    if (loading) return;
    capture();
    loading = true;
    render();
    try {
      inv = await App.call('inventory');
      error = '';
    } catch (e) {
      if (!handleError(e)) error = t('rec.loadFailed', [e.message]);
    } finally {
      loading = false;
      render();
      loadImages();
    }
  }

  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('decode')); };
      img.src = url;
    });
  }

  async function toProductImage(file) {
    var url = URL.createObjectURL(file);
    try {
      var img = await loadImage(url);
      var attempts = [[360, 0.78], [300, 0.7], [240, 0.62], [180, 0.55]];
      for (var i = 0; i < attempts.length; i++) {
        var side = attempts[i][0];
        var scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        var out = canvas.toDataURL('image/jpeg', attempts[i][1]);
        if (out.indexOf('data:image/jpeg') === 0 && out.length <= MAX_IMAGE_CHARS) return out;
      }
      throw new Error('large');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function saveProduct() {
    capture();
    var d = productDraft;
    var per = Number(String(d.perTicket).replace(/,/g, '').trim());
    var priceText = String(d.price).replace(/,/g, '').trim();
    var price = priceText === '' ? 0 : Number(priceText);
    if (!d.name.trim()) { productMsg = { kind: 'err', text: t('inv.errName') }; render(); return; }
    if (String(d.perTicket).trim() === '' || !isFinite(per) || per < 0) { productMsg = { kind: 'err', text: t('inv.errPerTicket') }; render(); return; }
    if (!isFinite(price) || price < 0 || (d.sellable && !(price > 0))) { productMsg = { kind: 'err', text: t('inv.errPrice') }; render(); return; }
    busy = true;
    productMsg = { kind: '', text: t('common.saving') };
    render();
    try {
      inv = await App.call('saveProduct', {
        id: d.id, name: d.name.trim(), unit: d.unit.trim(), perTicket: per, active: d.active,
        price: price, sellable: d.sellable, image: d.image || null, removeImage: d.removeImage === true
      });
      productDraft = emptyProduct();
      productMsg = { kind: 'ok', text: t('inv.productSaved') };
    } catch (e) {
      if (!handleError(e)) productMsg = { kind: 'err', text: e.message };
    } finally {
      busy = false;
      render();
      loadImages();
    }
  }

  async function saveInbound() {
    capture();
    var d = inboundDraft;
    var qty = Number(String(d.qty).replace(/,/g, '').trim());
    if (!d.productId) { inboundMsg = { kind: 'err', text: t('inv.errProduct') }; render(); return; }
    if (String(d.qty).trim() === '' || !isFinite(qty) || qty <= 0) { inboundMsg = { kind: 'err', text: t('inv.errQty') }; render(); return; }
    var product = inv.products.filter(function (p) { return p.id === d.productId; })[0];
    busy = true;
    inboundMsg = { kind: '', text: t('common.saving') };
    render();
    try {
      inv = await App.call('inbound', { productId: d.productId, qty: qty, note: d.note.trim() });
      inboundDraft = { productId: d.productId, qty: '', note: '' };
      inboundMsg = { kind: 'ok', text: t('inv.inboundSaved', [App.num(qty), product ? product.name : '']) };
    } catch (e) {
      if (!handleError(e)) inboundMsg = { kind: 'err', text: e.message };
    } finally {
      busy = false;
      render();
    }
  }

  async function deleteEntry(id) {
    if (!confirm(t('inv.deleteEntryConfirm'))) return;
    capture();
    busy = true;
    try {
      inv = await App.call('deleteStockEntry', { id: id });
      error = '';
    } catch (e) {
      if (!handleError(e)) error = t('common.failed', [e.message]);
    } finally {
      busy = false;
      render();
    }
  }

  root.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (busy) return;
    if (ev.target.id === 'productForm') saveProduct();
    else if (ev.target.id === 'inboundForm') saveInbound();
  });

  root.addEventListener('change', async function (ev) {
    if (ev.target.id !== 'pdPhoto') return;
    var file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file || busy) return;
    capture();
    try {
      productDraft.image = await toProductImage(file);
      productDraft.removeImage = false;
      productMsg = { kind: '', text: '' };
    } catch (e) {
      productMsg = { kind: 'err', text: t('inv.errPhoto') };
    }
    render();
  });

  root.addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-act]');
    if (!btn || busy) return;
    var act = btn.getAttribute('data-act');
    if (act === 'refresh') { load(); return; }
    if (act === 'remove-photo') {
      capture();
      productDraft.image = null;
      productDraft.removeImage = true;
      render();
      return;
    }
    if (act === 'cancel-edit') {
      capture();
      productDraft = emptyProduct();
      productMsg = { kind: '', text: '' };
      render();
      return;
    }
    if (act === 'edit') {
      capture();
      var id = btn.closest('[data-product]').getAttribute('data-product');
      var p = inv.products.filter(function (x) { return x.id === id; })[0];
      if (!p) return;
      productDraft = {
        id: p.id, name: p.name, unit: p.unit, perTicket: String(p.perTicket), active: p.active,
        price: p.price > 0 ? String(p.price) : '', sellable: p.sellable, image: null, removeImage: false
      };
      productMsg = { kind: '', text: '' };
      render();
      var name = q('#pdName');
      if (name) { name.focus(); name.scrollIntoView({ block: 'center' }); }
      return;
    }
    if (act === 'delete-entry') deleteEntry(btn.closest('[data-entry]').getAttribute('data-entry'));
  });

  App.views.inventory = {
    show: function () {
      productMsg = { kind: '', text: '' };
      inboundMsg = { kind: '', text: '' };
      render();
      load();
    },
    relabel: function () { capture(); render(); }
  };
})();
