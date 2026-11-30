(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var t = App.t;
  var esc = App.esc;
  var MAX_HOURS = 14;

  var data = null;
  var loading = false;

  function tile(label, value, sub) {
    return '<div class="kpi"><div class="label">' + esc(label) + '</div><div class="value num">' + esc(value) + '</div>' +
      (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div>';
  }

  function heroHtml() {
    var tk = data.tickets;
    if (!(tk.total > 0)) {
      return '<section class="dash-hero">' +
        '<div class="hero-main"><div class="label">' + esc(t('dash.sold')) + '</div>' +
        '<div class="hero-value num">' + App.num(tk.sold) + '</div>' +
        '<div class="sub">' + esc(t('dash.noLimit')) + '</div></div>' +
        '<div class="hero-side"><div class="sub">' + esc(t('dash.noLimitHint')) + '</div></div></section>';
    }
    var pct = Math.min(100, Math.round((tk.sold / tk.total) * 1000) / 10);
    return '<section class="dash-hero">' +
      '<div class="hero-main"><div class="label">' + esc(t('dash.sold')) + '</div>' +
      '<div class="hero-value num">' + App.num(tk.sold) + '</div>' +
      '<div class="sub">' + esc(t('dash.ofTotal', [App.num(tk.total)])) + '</div>' +
      '<div class="meter" role="img" aria-label="' + esc(t('dash.soldPct', [pct])) + '"><span style="width:' + pct + '%"></span></div>' +
      '<div class="sub">' + esc(t('dash.soldPct', [pct])) + '</div></div>' +
      '<div class="hero-side"><div class="label">' + esc(t('dash.remaining')) + '</div>' +
      '<div class="hero-value num">' + App.num(tk.remaining) + '</div></div></section>';
  }

  function kpiHtml() {
    var s = data.summary;
    var ticketSales = s.ticketSales == null ? s.count : s.ticketSales;
    var avg = ticketSales ? Math.round((s.tickets / ticketSales) * 100) / 100 : 0;
    return '<section class="kpis">' +
      tile(t('dash.revenue'), App.baht(s.total), data.lastSaleAt ? t('dash.lastSale', [App.fmtTime(data.lastSaleAt)]) : '') +
      tile(t('dash.productSales'), App.baht(s.productRevenue || 0), '') +
      tile(t('dash.salesCount'), App.num(s.count), '') +
      tile(t('dash.avgPerSale'), App.num(avg), '') +
      tile(t('dash.voided'), App.num(s.voided), '') +
      tile(t('dash.price'), data.price == null ? '—' : App.baht(data.price), '') +
      '</section>';
  }

  function hourHtml() {
    var hours = data.byHour.slice(-MAX_HOURS);
    if (!hours.length) return '<p class="empty-note">' + esc(t('dash.byHourEmpty')) + '</p>';
    var max = hours.reduce(function (m, h) { return Math.max(m, h.tickets); }, 0) || 1;
    var peak = hours.reduce(function (best, h, i) { return h.tickets > hours[best].tickets ? i : best; }, 0);
    return '<div class="bars" role="img" aria-label="' + esc(t('dash.byHour')) + '">' + hours.map(function (h, i) {
      var pct = Math.max(2, Math.round((h.tickets / max) * 100));
      var tip = App.fmtClock(h.hour) + '–' + App.fmtClock(h.hour + 3600000) + ' · ' +
        t('dash.tipTickets', [App.num(h.tickets), App.baht(h.total)]);
      return '<div class="bar-col" tabindex="0" data-tip="' + esc(tip) + '">' +
        '<div class="bar-area">' +
        (i === peak ? '<span class="bar-value num">' + App.num(h.tickets) + '</span>' : '') +
        '<span class="bar" style="height:' + pct + '%"></span></div>' +
        '<span class="bar-label num">' + esc(App.fmtClock(h.hour)) + '</span></div>';
    }).join('') + '</div>';
  }

  function splitHtml() {
    var s = data.summary;
    if (!(s.total > 0)) return '<p class="empty-note">' + esc(t('dash.byHourEmpty')) + '</p>';
    var parts = [
      { key: 'transfer', amount: s.transfer, count: s.transferCount },
      { key: 'cash', amount: s.cash, count: s.cashCount }
    ];
    var bar = parts.filter(function (p) { return p.amount > 0; }).map(function (p) {
      var share = Math.round((p.amount / s.total) * 1000) / 10;
      return '<span class="seg ' + p.key + '" style="flex-grow:' + p.amount + '" tabindex="0" data-tip="' +
        esc(App.methodLabel(p.key) + ' · ' + App.baht(p.amount) + ' · ' + share + '%') + '"></span>';
    }).join('');
    var legend = parts.map(function (p) {
      var share = Math.round((p.amount / s.total) * 1000) / 10;
      return '<li><span class="swatch ' + p.key + '"></span><span class="name">' + esc(App.methodLabel(p.key)) + '</span>' +
        '<span class="num amount">' + App.baht(p.amount) + '</span>' +
        '<span class="num share">' + share + '% · ' + esc(t('common.records', [p.count])) + '</span></li>';
    }).join('');
    return '<div class="split-bar">' + bar + '</div><ul class="split-legend">' + legend + '</ul>';
  }

  function staffHtml() {
    if (!data.byStaff.length) return '<p class="empty-note">' + esc(t('dash.byHourEmpty')) + '</p>';
    var max = data.byStaff[0].tickets || 1;
    return '<div class="table-wrap flat"><table class="grid"><thead><tr><th>' + esc(t('dash.staffCol')) + '</th><th>' + esc(t('dash.ticketsCol')) +
      '</th><th class="r">' + esc(t('dash.salesCol')) + '</th><th class="r">' + esc(t('dash.revenueCol')) + '</th></tr></thead><tbody>' +
      data.byStaff.map(function (s) {
        return '<tr><td><b>' + esc(s.name) + '</b></td>' +
          '<td><div class="inline-bar"><span class="track"><span style="width:' + Math.max(2, Math.round((s.tickets / max) * 100)) + '%"></span></span>' +
          '<span class="num">' + App.num(s.tickets) + '</span></div></td>' +
          '<td class="r">' + App.num(s.count) + '</td><td class="r">' + App.baht(s.total) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function stockStatus(p) {
    if (!p.active) return { cls: 'neutral', icon: '–', label: t('dash.stInactive') };
    if (!(p.perTicket > 0)) return { cls: 'neutral', icon: '–', label: t('dash.stUntracked') };
    if (p.onHand <= 0) return { cls: 'critical', icon: '✕', label: t('dash.stOut') };
    if (data.tickets.remaining != null && p.ticketsCovered < data.tickets.remaining) {
      return { cls: 'warning', icon: '!', label: t('dash.stLow') };
    }
    return { cls: 'good', icon: '✓', label: t('dash.stOk') };
  }

  function stockHtml() {
    if (!data.products.length) return '<p class="empty-note">' + esc(t('dash.stockEmpty')) + '</p>';
    return '<div class="table-wrap flat"><table class="grid"><thead><tr><th>' + esc(t('dash.product')) + '</th><th class="r">' + esc(t('dash.perTicket')) +
      '</th><th class="r">' + esc(t('dash.inbound')) + '</th><th class="r">' + esc(t('dash.used')) + '</th><th class="r">' + esc(t('dash.onHand')) +
      '</th><th class="r">' + esc(t('dash.covers')) + '</th><th>' + esc(t('inv.colStatus')) + '</th></tr></thead><tbody>' +
      data.products.map(function (p) {
        var st = stockStatus(p);
        return '<tr><td><b>' + esc(p.name) + '</b> <span class="muted">' + esc(p.id) + '</span></td>' +
          '<td class="r">' + App.num(p.perTicket) + '</td>' +
          '<td class="r">' + App.num(p.inbound) + '</td><td class="r">' + App.num(p.used) + '</td>' +
          '<td class="r"><b>' + App.num(p.onHand) + '</b></td>' +
          '<td class="r">' + (p.ticketsCovered == null ? '—' : esc(t('dash.coversValue', [App.num(p.ticketsCovered)]))) + '</td>' +
          '<td><span class="state ' + st.cls + '"><span class="state-icon" aria-hidden="true">' + st.icon + '</span>' + esc(st.label) + '</span></td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function render() {
    $('dashRefresh').textContent = t(loading ? 'common.loading' : 'common.refresh');
    if (!data) { $('dashBody').innerHTML = ''; $('dashUpdated').textContent = ''; return; }
    $('dashUpdated').textContent = t('common.updatedAt', [App.fmtDateTime(data.serverTime)]);
    $('dashBody').innerHTML =
      heroHtml() + kpiHtml() +
      '<div class="dash-grid">' +
      '<section class="card"><h2 class="card-title">' + esc(t('dash.byHour')) + '</h2>' + hourHtml() + '</section>' +
      '<section class="card"><h2 class="card-title">' + esc(t('dash.split')) + '</h2>' + splitHtml() + '</section>' +
      '<section class="card"><h2 class="card-title">' + esc(t('dash.byStaff')) + '</h2>' + staffHtml() + '</section>' +
      '<section class="card span-2"><h2 class="card-title">' + esc(t('dash.stock')) + '</h2>' + stockHtml() + '</section>' +
      '</div>';
  }

  async function load() {
    if (loading) return;
    loading = true;
    $('dashRefresh').disabled = true;
    render();
    try {
      data = await App.call('dashboard');
      $('dashError').hidden = true;
    } catch (e) {
      if (e.code === 'AUTH') App.ensureLogin();
      else if (e.code === 'FORBIDDEN') App.refreshSession();
      else {
        $('dashError').textContent = t('rec.loadFailed', [e.message]);
        $('dashError').hidden = false;
      }
    } finally {
      loading = false;
      $('dashRefresh').disabled = false;
      render();
    }
  }

  var tip = $('chartTip');
  function showTip(target) {
    var text = target.getAttribute('data-tip');
    if (!text) return;
    tip.textContent = text;
    tip.hidden = false;
    var r = target.getBoundingClientRect();
    var w = tip.offsetWidth;
    var left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8);
    tip.style.left = left + 'px';
    tip.style.top = Math.max(8, r.top - tip.offsetHeight - 8) + 'px';
  }
  function hideTip() { tip.hidden = true; }

  var body = $('dashBody');
  body.addEventListener('pointerover', function (ev) {
    var target = ev.target.closest('[data-tip]');
    if (target) showTip(target); else hideTip();
  });
  body.addEventListener('pointerleave', hideTip);
  body.addEventListener('focusin', function (ev) {
    var target = ev.target.closest('[data-tip]');
    if (target) showTip(target);
  });
  body.addEventListener('focusout', hideTip);
  window.addEventListener('scroll', hideTip, true);

  $('dashRefresh').addEventListener('click', load);

  setInterval(function () {
    if (App.currentView === 'dashboard' && !document.hidden && App.getSession()) load();
  }, 60000);

  App.views.dashboard = {
    show: function () { render(); load(); },
    relabel: render
  };
})();
