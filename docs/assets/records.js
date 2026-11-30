(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var t = App.t;
  var XLSX_URL = 'assets/vendor/xlsx.mini.min.js';

  var all = [];
  var view = [];
  var current = null;
  var images = {};
  var loading = false;
  var loadedOnce = false;
  var serverTime = null;
  var selected = {};
  var deleting = false;

  var f = {
    from: $('fFrom'), to: $('fTo'), staff: $('fStaff'),
    method: $('fMethod'), status: $('fStatus'), search: $('fSearch')
  };

  function readFilters() {
    return {
      from: App.parseLocalInput(f.from.value),
      to: App.parseLocalInput(f.to.value),
      staff: f.staff.value,
      method: f.method.value,
      status: f.status.value,
      search: f.search.value.trim().toUpperCase()
    };
  }

  function applyFilters() {
    var q = readFilters();
    var toEnd = q.to == null ? null : q.to + 59999;
    view = all.filter(function (s) {
      if (q.from != null && (s.ts == null || s.ts < q.from)) return false;
      if (toEnd != null && (s.ts == null || s.ts > toEnd)) return false;
      if (q.staff && s.staff !== q.staff) return false;
      if (q.method && s.method !== q.method) return false;
      if (q.status && s.status !== q.status) return false;
      if (q.search && s.id.toUpperCase().indexOf(q.search) === -1) return false;
      return true;
    }).sort(function (a, b) { return (b.ts || 0) - (a.ts || 0) || (a.id < b.id ? 1 : -1); });
    renderStats();
    renderRows();
  }

  function summarize(list) {
    var sum = { count: 0, tickets: 0, total: 0, cash: 0, cashN: 0, transfer: 0, transferN: 0, voided: 0 };
    list.forEach(function (s) {
      if (s.status === 'void') { sum.voided++; return; }
      sum.count++;
      sum.tickets += s.qty;
      sum.total += s.total;
      if (s.method === 'cash') { sum.cash += s.total; sum.cashN++; }
      else { sum.transfer += s.total; sum.transferN++; }
    });
    return sum;
  }

  function renderStats() {
    var s = summarize(view);
    $('stTotal').textContent = App.baht(s.total);
    $('stCount').textContent = t('common.records', [s.count]);
    $('stTickets').textContent = App.num(s.tickets);
    $('stCash').textContent = App.baht(s.cash);
    $('stCashN').textContent = t('common.records', [s.cashN]);
    $('stTransfer').textContent = App.baht(s.transfer);
    $('stTransferN').textContent = t('common.records', [s.transferN]);
    $('stVoid').textContent = String(s.voided);
  }

  function canDelete() { return App.can('history.delete'); }

  function selectedIds() {
    return view.filter(function (s) { return selected[s.id]; }).map(function (s) { return s.id; });
  }

  function renderSelection() {
    var ids = selectedIds();
    var show = canDelete();
    $('thPick').hidden = !show;
    var btn = $('btnDeleteSelected');
    btn.hidden = !show || ids.length === 0;
    btn.disabled = deleting;
    btn.textContent = t(deleting ? 'rec.deleting' : 'rec.deleteSelected', [ids.length]);
    var pickAll = $('pickAll');
    pickAll.checked = view.length > 0 && ids.length === view.length;
    pickAll.indeterminate = ids.length > 0 && ids.length < view.length;
    pickAll.disabled = deleting || view.length === 0;
  }

  function renderRows() {
    var body = $('rows');
    var pick = canDelete();
    if (!view.length) {
      body.innerHTML = '<tr class="empty-row"><td colspan="' + (pick ? 11 : 10) + '">' +
        App.esc(t(all.length ? 'rec.noMatch' : 'rec.empty')) + '</td></tr>';
      renderSelection();
      return;
    }
    body.innerHTML = view.map(function (s) {
      var isVoid = s.status === 'void';
      return '<tr data-id="' + App.esc(s.id) + '"' + (isVoid ? ' class="void"' : '') + '>' +
        (pick ? '<td class="pick keep"><input type="checkbox" data-pick="' + App.esc(s.id) + '"' + (selected[s.id] ? ' checked' : '') +
          (deleting ? ' disabled' : '') + ' aria-label="' + App.esc(t('rec.selectRow', [s.id])) + '"></td>' : '') +
        '<td class="keep"><b>' + App.esc(s.id) + '</b></td>' +
        '<td>' + App.esc(App.fmtDateTime(s.ts)) + '</td>' +
        '<td class="r">' + App.num(s.qty) + '</td>' +
        '<td class="r">' + (s.qty > 0 ? App.num(s.unitPrice) : '—') + '</td>' +
        '<td class="items">' + App.esc(s.itemsText || '—') + '</td>' +
        '<td class="r">' + App.num(s.total) + '</td>' +
        '<td class="keep"><span class="chip ' + s.method + '">' + App.esc(App.methodLabel(s.method)) + '</span></td>' +
        '<td>' + App.esc(s.staff) + '</td>' +
        '<td class="keep">' + (s.hasSlip ? App.esc(t('rec.view')) : '—') + '</td>' +
        '<td class="keep">' + (isVoid ? '<span class="chip void">' + App.esc(t('status.void')) + '</span>' : App.esc(t('status.active'))) + '</td>' +
        '</tr>';
    }).join('');
    renderSelection();
  }

  function fillStaffOptions() {
    var keep = f.staff.value;
    var names = {};
    all.forEach(function (s) { if (s.staff) names[s.staff] = true; });
    f.staff.innerHTML = '<option value="">' + App.esc(t('common.all')) + '</option>' + Object.keys(names).sort().map(function (n) {
      return '<option value="' + App.esc(n) + '">' + App.esc(n) + '</option>';
    }).join('');
    if (names[keep]) f.staff.value = keep;
  }

  Object.keys(f).forEach(function (k) {
    f[k].addEventListener('input', applyFilters);
    f[k].addEventListener('change', applyFilters);
  });
  $('btnClear').addEventListener('click', function () {
    Object.keys(f).forEach(function (k) { f[k].value = ''; });
    applyFilters();
  });

  function showLoadError(msg) {
    var p = $('loadError');
    p.textContent = msg || '';
    p.hidden = !msg;
  }

  function applyPerms() {
    var s = App.getSession();
    var canExport = App.can('records.export');
    $('btnCsv').hidden = !canExport;
    $('btnXlsx').hidden = !canExport;
    var folder = s && s.config && s.config.folderUrl;
    $('lnkFolder').hidden = !folder;
    if (folder) $('lnkFolder').href = folder;
  }

  function renderAll() {
    applyPerms();
    $('updatedAt').textContent = serverTime ? t('common.updatedAt', [App.fmtDateTime(serverTime)]) : '';
    $('btnRefresh').textContent = t(loading ? 'common.loading' : 'common.refresh');
    fillStaffOptions();
    applyFilters();
    if (current && !$('detailOverlay').hidden) renderDetail();
  }

  async function load() {
    if (loading) return;
    loading = true;
    var btn = $('btnRefresh');
    btn.disabled = true;
    btn.textContent = t('common.loading');
    try {
      var data = await App.call('listSales');
      all = data.sales || [];
      var known = {};
      all.forEach(function (x) { known[x.id] = true; });
      Object.keys(selected).forEach(function (id) { if (!known[id]) delete selected[id]; });
      serverTime = data.serverTime;
      loadedOnce = true;
      showLoadError('');
      App.setSessionInfo(data);
    } catch (e) {
      if (e.code === 'AUTH') { App.ensureLogin(); }
      else if (e.code === 'FORBIDDEN') { App.refreshSession(); }
      else showLoadError(t('rec.loadFailed', [e.message]));
    } finally {
      loading = false;
      btn.disabled = false;
      renderAll();
    }
  }
  $('btnRefresh').addEventListener('click', load);

  function row(label, value, cls) {
    return '<dt>' + App.esc(label) + '</dt><dd' + (cls ? ' class="' + cls + '"' : '') + '>' + App.esc(value) + '</dd>';
  }

  function renderDetail() {
    var s = current;
    $('dId').textContent = s.id;
    var html =
      row(t('col.time'), App.fmtDateTime(s.ts)) +
      row(t('col.qty'), t('sale.tickets', [App.num(s.qty)])) +
      row(t('col.unitPrice'), App.baht(s.unitPrice)) +
      (s.items && s.items.length
        ? row(t('col.items'), s.items.map(function (it) { return it.name + ' ×' + App.num(it.qty) + ' = ' + App.baht(it.total); }).join('\n')) +
          row(t('col.ticketTotal'), App.baht(s.ticketTotal)) + row(t('col.productTotal'), App.baht(s.productTotal))
        : '') +
      row(t('col.total'), App.baht(s.total), 'big') +
      row(t('col.method'), App.methodLabel(s.method)) +
      row(t('col.staff'), s.staff) +
      row(t('col.status'), t('status.' + s.status));
    if (s.status === 'void') {
      html += row(t('rec.voidedBy'), s.voidBy) + row(t('rec.voidedAt'), App.fmtDateTime(s.voidAt)) + row(t('rec.reason'), s.voidReason);
    }
    $('dList').innerHTML = html;

    var canEvidence = App.can('records.evidence');
    $('lnkDrive').hidden = !(s.link && canEvidence);
    if (s.link) $('lnkDrive').href = s.link;
    $('btnVoid').hidden = !(App.can('records.void') && s.status !== 'void') || !$('voidForm').hidden;
    $('btnDeleteSale').hidden = !App.can('history.delete');
    $('btnDownload').hidden = !images[s.id] || !canEvidence;
    renderEvidence();
  }

  function renderEvidence() {
    var s = current;
    var box = $('dEvidence');
    if (!s.hasSlip) { box.textContent = t(s.method === 'cash' ? 'rec.cashNoSlip' : 'rec.noSlip'); return; }
    if (!App.can('records.evidence')) { box.textContent = t('rec.noEvidencePerm'); return; }
    var img = images[s.id];
    if (img && img.error) { box.textContent = t('rec.imageFailed', [img.error]); return; }
    if (!img) { box.textContent = t('rec.loadingImage'); return; }
    if (box.firstChild && box.firstChild.tagName === 'IMG' && box.firstChild.dataset.sale === s.id) return;
    box.innerHTML = '';
    var node = document.createElement('img');
    node.alt = t('sale.slipAlt') + ' ' + s.id;
    node.dataset.sale = s.id;
    node.src = 'data:' + img.mime + ';base64,' + img.base64;
    box.appendChild(node);
  }

  async function openDetail(id) {
    var s = all.filter(function (x) { return x.id === id; })[0];
    if (!s) return;
    current = s;
    $('voidForm').hidden = true;
    $('voidReason').value = '';
    $('voidError').textContent = '';
    $('detailError').textContent = '';
    $('dEvidence').innerHTML = '';
    renderDetail();
    $('detailOverlay').hidden = false;

    if (!s.hasSlip || !App.can('records.evidence') || (images[id] && !images[id].error)) return;
    delete images[id];
    renderDetail();
    try {
      images[id] = await App.call('getImage', { saleId: id }, { timeout: 60000 });
    } catch (e) {
      images[id] = { error: e.message };
    }
    if (current && current.id === id) renderDetail();
  }

  function closeDetail() {
    $('detailOverlay').hidden = true;
    current = null;
  }

  $('rows').addEventListener('click', function (ev) {
    if (ev.target.closest('td.pick')) return;
    var tr = ev.target.closest('tr[data-id]');
    if (tr) openDetail(tr.dataset.id);
  });

  $('rows').addEventListener('change', function (ev) {
    var box = ev.target.closest('input[data-pick]');
    if (!box) return;
    var id = box.getAttribute('data-pick');
    if (box.checked) selected[id] = true;
    else delete selected[id];
    renderSelection();
  });

  $('pickAll').addEventListener('change', function () {
    var on = $('pickAll').checked;
    view.forEach(function (s) {
      if (on) selected[s.id] = true;
      else delete selected[s.id];
    });
    renderRows();
  });

  $('btnDeleteSelected').addEventListener('click', async function () {
    var ids = selectedIds();
    if (deleting || !ids.length || !canDelete()) return;
    if (!confirm(t('rec.deleteSelectedConfirm', [ids.length]))) return;
    deleting = true;
    showLoadError('');
    renderRows();
    try {
      var data = await App.call('deleteSales', { saleIds: ids }, { timeout: 300000 });
      var gone = {};
      (data.deleted || []).forEach(function (id) { gone[id] = true; delete images[id]; delete selected[id]; });
      all = all.filter(function (s) { return !gone[s.id]; });
    } catch (e) {
      if (e.code === 'AUTH') App.ensureLogin();
      else showLoadError(t('common.failed', [e.message]));
    } finally {
      deleting = false;
      fillStaffOptions();
      applyFilters();
    }
  });
  $('btnCloseDetail').addEventListener('click', closeDetail);
  $('detailOverlay').addEventListener('click', function (ev) { if (ev.target === $('detailOverlay')) closeDetail(); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !$('detailOverlay').hidden) closeDetail(); });

  $('btnDownload').addEventListener('click', function () {
    if (!current || !images[current.id] || images[current.id].error) return;
    var img = images[current.id];
    var bin = atob(img.base64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    App.downloadBlob(new Blob([bytes], { type: img.mime }), img.filename);
  });

  $('btnVoid').addEventListener('click', function () {
    $('voidForm').hidden = false;
    $('btnVoid').hidden = true;
    $('voidReason').focus();
  });
  $('btnVoidCancel').addEventListener('click', function () {
    $('voidForm').hidden = true;
    renderDetail();
  });
  $('btnVoidConfirm').addEventListener('click', async function () {
    var btn = $('btnVoidConfirm');
    if (btn.disabled || !current) return;
    var reason = $('voidReason').value.trim();
    if (reason.length < 3) { $('voidError').textContent = t('rec.needReason'); return; }
    btn.disabled = true;
    btn.textContent = t('rec.voiding');
    $('voidError').textContent = '';
    var id = current.id;
    try {
      var data = await App.call('voidSale', { saleId: id, reason: reason });
      all = all.map(function (s) { return s.id === id ? data.sale : s; });
      if (current && current.id === id) {
        current = data.sale;
        $('voidForm').hidden = true;
        $('voidReason').value = '';
        renderDetail();
      }
      applyFilters();
    } catch (e) {
      $('voidError').textContent = e.message;
    } finally {
      btn.disabled = false;
      btn.textContent = t('rec.voidConfirm');
    }
  });

  $('btnDeleteSale').addEventListener('click', async function () {
    var btn = $('btnDeleteSale');
    if (btn.disabled || !current) return;
    var id = current.id;
    if (!confirm(t('rec.deleteConfirm', [id]))) return;
    btn.disabled = true;
    btn.textContent = t('rec.deleting');
    $('detailError').textContent = '';
    try {
      await App.call('deleteSale', { saleId: id }, { timeout: 60000 });
      all = all.filter(function (s) { return s.id !== id; });
      delete images[id];
      delete selected[id];
      closeDetail();
      fillStaffOptions();
      applyFilters();
    } catch (e) {
      $('detailError').textContent = e.message;
    } finally {
      btn.disabled = false;
      btn.textContent = t('rec.delete');
    }
  });

  function headers() {
    return [t('col.id'), t('col.time'), t('col.qty'), t('col.unitPrice'), t('col.ticketTotal'), t('col.items'), t('col.productTotal'),
      t('col.total'), t('col.method'), t('col.staff'), t('col.status'), t('col.link'), t('col.voidBy'), t('col.voidAt'), t('col.voidReason')];
  }

  function exportRows() {
    return view.slice().reverse().map(function (s) {
      return [s.id, App.fmtDateTime(s.ts), s.qty, s.unitPrice, s.ticketTotal, s.itemsText || '', s.productTotal,
        s.total, App.methodLabel(s.method), s.staff, t('status.' + s.status), s.link || '', s.voidBy || '', App.fmtDateTime(s.voidAt), s.voidReason || ''];
    });
  }

  function exportName(ext) {
    var stamp = App.fmtDateTime(Date.now()).replace(/[-:]/g, '').replace(' ', '-').slice(0, 13);
    return 'SUBSOLUM-VOL3-AtDoor_' + stamp + '.' + ext;
  }

  function csvCell(v) {
    if (typeof v === 'number') return String(v);
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  $('btnCsv').addEventListener('click', function () {
    if (!App.can('records.export')) return;
    var lines = [headers()].concat(exportRows()).map(function (r) { return r.map(csvCell).join(','); });
    App.downloadBlob(new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }), exportName('csv'));
  });

  var xlsxLoading = null;
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (xlsxLoading) return xlsxLoading;
    xlsxLoading = new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = XLSX_URL;
      sc.onload = function () { if (window.XLSX) resolve(window.XLSX); else reject(new Error('load')); };
      sc.onerror = function () { xlsxLoading = null; reject(new Error('load')); };
      document.head.appendChild(sc);
    });
    return xlsxLoading;
  }

  function filterSummaryRows() {
    var s = summarize(view);
    var opt = function (sel) { return sel.value ? sel.options[sel.selectedIndex].text : t('common.all'); };
    return [
      [t('rec.summaryTitle')],
      [],
      [t('rec.condition'), t('rec.value')],
      [t('rec.from'), f.from.value ? f.from.value.replace('T', ' ') : t('rec.notSet')],
      [t('rec.to'), f.to.value ? f.to.value.replace('T', ' ') : t('rec.notSet')],
      [t('rec.staff'), opt(f.staff)],
      [t('rec.method'), opt(f.method)],
      [t('rec.status'), opt(f.status)],
      [t('rec.search'), f.search.value.trim() || t('rec.notSet')],
      [],
      [t('rec.summaryHead'), t('rec.value')],
      [t('rec.sumCount'), s.count],
      [t('rec.sumTickets'), s.tickets],
      [t('rec.sumTotal'), s.total],
      [t('rec.sumCash'), s.cash],
      [t('rec.sumTransfer'), s.transfer],
      [t('rec.sumVoided'), s.voided],
      [],
      [t('rec.exportedAt'), App.fmtDateTime(Date.now())]
    ];
  }

  $('btnXlsx').addEventListener('click', async function () {
    var btn = $('btnXlsx');
    if (btn.disabled || !App.can('records.export')) return;
    btn.disabled = true;
    try {
      var XLSX = await loadXlsx();
      var rows = exportRows();
      var LINK_COL = 11;
      var ws = XLSX.utils.aoa_to_sheet([headers()].concat(rows));
      rows.forEach(function (r, i) {
        if (!r[LINK_COL]) return;
        var cell = ws[XLSX.utils.encode_cell({ r: i + 1, c: LINK_COL })];
        if (cell) cell.l = { Target: r[LINK_COL], Tooltip: t('rec.linkTip', [r[0]]) };
      });
      ws['!cols'] = [14, 20, 11, 14, 12, 34, 12, 12, 14, 18, 9, 46, 16, 20, 30].map(function (w) { return { wch: w }; });
      var ws2 = XLSX.utils.aoa_to_sheet(filterSummaryRows());
      ws2['!cols'] = [{ wch: 34 }, { wch: 24 }];
      var wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, t('rec.sheetSales'));
      XLSX.utils.book_append_sheet(wb, ws2, t('rec.sheetSummary'));
      XLSX.writeFile(wb, exportName('xlsx'));
    } catch (e) {
      alert(t('rec.xlsxFailed'));
    } finally {
      btn.disabled = false;
    }
  });

  setInterval(function () {
    if (App.currentView === 'records' && !document.hidden && $('detailOverlay').hidden && App.getSession()) load();
  }, 60000);

  App.on('session', function () {
    if (App.currentView === 'records') { applyPerms(); renderRows(); }
  });

  App.views.records = {
    show: function () {
      renderAll();
      load();
    },
    relabel: renderAll,
    isLoaded: function () { return loadedOnce; }
  };
})();
