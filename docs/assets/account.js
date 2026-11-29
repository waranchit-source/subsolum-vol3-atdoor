/* หน้าบัญชี: ดูรายการ กรอง สรุปยอด เปิดหลักฐาน และ Export */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var XLSX_URL = 'assets/vendor/xlsx.mini.min.js';

  var all = [];          // ทุกรายการจากระบบ
  var view = [];         // รายการหลังกรอง (ใหม่สุดอยู่บน)
  var role = null;
  var current = null;    // รายการที่เปิดดูอยู่
  var images = {};       // แคชรูปตามเลขรายการ
  var loading = false;

  var f = {
    from: $('fFrom'), to: $('fTo'), staff: $('fStaff'),
    method: $('fMethod'), status: $('fStatus'), search: $('fSearch')
  };

  /* ── กรองและสรุป ── */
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
    // "ถึง" ระบุเป็นนาที → รวมทั้งนาทีนั้น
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
    $('stCount').textContent = s.count + ' รายการ';
    $('stTickets').textContent = App.num(s.tickets);
    $('stCash').textContent = App.baht(s.cash);
    $('stCashN').textContent = s.cashN + ' รายการ';
    $('stTransfer').textContent = App.baht(s.transfer);
    $('stTransferN').textContent = s.transferN + ' รายการ';
    $('stVoid').textContent = String(s.voided);
  }

  function renderRows() {
    var body = $('rows');
    if (!view.length) {
      body.innerHTML = '<tr class="empty-row"><td colspan="9">' +
        (all.length ? 'ไม่มีรายการที่ตรงกับตัวกรอง' : 'ยังไม่มีรายการขาย') + '</td></tr>';
      return;
    }
    body.innerHTML = view.map(function (s) {
      var isVoid = s.status === 'void';
      return '<tr data-id="' + App.esc(s.id) + '"' + (isVoid ? ' class="void"' : '') + '>' +
        '<td class="keep"><b>' + App.esc(s.id) + '</b></td>' +
        '<td>' + App.esc(App.fmtDateTime(s.ts)) + '</td>' +
        '<td class="r">' + App.num(s.qty) + '</td>' +
        '<td class="r">' + App.num(s.unitPrice) + '</td>' +
        '<td class="r">' + App.num(s.total) + '</td>' +
        '<td class="keep"><span class="chip ' + s.method + '">' + App.esc(App.METHOD_LABEL[s.method]) + '</span></td>' +
        '<td>' + App.esc(s.staff) + '</td>' +
        '<td class="keep">' + (s.hasSlip ? 'ดูรูป' : '—') + '</td>' +
        '<td class="keep">' + (isVoid ? '<span class="chip void">ยกเลิก</span>' : 'ปกติ') + '</td>' +
        '</tr>';
    }).join('');
  }

  function fillStaffOptions() {
    var keep = f.staff.value;
    var names = {};
    all.forEach(function (s) { if (s.staff) names[s.staff] = true; });
    f.staff.innerHTML = '<option value="">ทั้งหมด</option>' + Object.keys(names).sort().map(function (n) {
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

  /* ── โหลดข้อมูล ── */
  function showLoadError(msg) {
    var p = $('loadError');
    p.textContent = msg || '';
    p.hidden = !msg;
  }

  async function load() {
    if (loading) return;
    loading = true;
    var btn = $('btnRefresh');
    btn.disabled = true;
    btn.textContent = 'กำลังโหลด…';
    try {
      var data = await App.call('listSales');
      all = data.sales || [];
      role = data.user.role;
      App.updateConfig(data.config);
      $('whoName').textContent = data.user.name;
      if (data.config.folderUrl) { $('lnkFolder').href = data.config.folderUrl; $('lnkFolder').hidden = false; }
      if (role === 'admin') {
        $('adminPanel').hidden = false;
        $('usersPanel').hidden = false;
        if (data.config.sheetUrl) $('lnkSheet').href = data.config.sheetUrl;
        if (document.activeElement !== $('adPrice')) $('adPrice').value = data.config.price == null ? '' : String(data.config.price);
        if (!usersDirty) loadUsers();
      }
      $('updatedAt').textContent = 'ข้อมูล ณ ' + App.fmtDateTime(data.serverTime);
      showLoadError('');
      $('main').hidden = false;
      fillStaffOptions();
      applyFilters();
    } catch (e) {
      if (e.code === 'AUTH') {
        loading = false;
        await App.ensureLogin();
        return load();
      }
      if (e.code === 'FORBIDDEN') $('main').hidden = true;
      showLoadError(e.code === 'FORBIDDEN'
        ? 'บัญชีนี้ไม่มีสิทธิ์เข้าหน้าบัญชี — เปิดเมนูมุมขวาบนเพื่อกลับไปหน้าบันทึกการขาย'
        : 'โหลดข้อมูลไม่สำเร็จ: ' + e.message);
    } finally {
      loading = false;
      btn.disabled = false;
      btn.textContent = 'โหลดข้อมูลล่าสุด';
    }
  }
  $('btnRefresh').addEventListener('click', load);

  /* ── รายละเอียด + รูปหลักฐาน ── */
  function row(label, value, cls) {
    return '<dt>' + App.esc(label) + '</dt><dd' + (cls ? ' class="' + cls + '"' : '') + '>' + App.esc(value) + '</dd>';
  }

  function renderDetail() {
    var s = current;
    $('dId').textContent = s.id;
    var html =
      row('วันเวลา', App.fmtDateTime(s.ts)) +
      row('จำนวนบัตร', App.num(s.qty) + ' ใบ') +
      row('ราคาต่อใบ', App.baht(s.unitPrice)) +
      row('ยอดรวม', App.baht(s.total), 'big') +
      row('ช่องทางชำระ', App.METHOD_LABEL[s.method]) +
      row('ผู้บันทึก', s.staff) +
      row('สถานะ', s.status === 'void' ? 'ยกเลิก' : 'ปกติ');
    if (s.status === 'void') {
      html += row('ยกเลิกโดย', s.voidBy) + row('เวลายกเลิก', App.fmtDateTime(s.voidAt)) + row('เหตุผล', s.voidReason);
    }
    $('dList').innerHTML = html;

    $('lnkDrive').hidden = !s.link;
    if (s.link) $('lnkDrive').href = s.link;
    $('btnVoid').hidden = !(role === 'admin' && s.status !== 'void');
    $('voidForm').hidden = true;
    $('voidReason').value = '';
    $('voidError').textContent = '';
  }

  function showImage(img) {
    var box = $('dEvidence');
    box.innerHTML = '';
    var el = document.createElement('img');
    el.alt = 'รูปหลักฐานของรายการ ' + img.saleId;
    el.src = 'data:' + img.mime + ';base64,' + img.base64;
    box.appendChild(el);
    $('btnDownload').hidden = false;
  }

  async function openDetail(id) {
    var s = all.filter(function (x) { return x.id === id; })[0];
    if (!s) return;
    current = s;
    renderDetail();
    $('btnDownload').hidden = true;
    $('detailOverlay').hidden = false;

    var box = $('dEvidence');
    if (!s.hasSlip) {
      box.textContent = s.method === 'cash' ? 'รายการเงินสด — ไม่มีรูปหลักฐาน' : 'ไม่มีรูปหลักฐาน';
      return;
    }
    if (images[id]) { showImage(images[id]); return; }
    box.textContent = 'กำลังโหลดรูปหลักฐาน…';
    try {
      var img = await App.call('getImage', { saleId: id }, { timeout: 60000 });
      images[id] = img;
      if (current && current.id === id) showImage(img);
    } catch (e) {
      if (current && current.id === id) box.textContent = 'โหลดรูปไม่สำเร็จ: ' + e.message;
    }
  }

  function closeDetail() {
    $('detailOverlay').hidden = true;
    current = null;
  }

  $('rows').addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr[data-id]');
    if (tr) openDetail(tr.dataset.id);
  });
  $('btnCloseDetail').addEventListener('click', closeDetail);
  $('detailOverlay').addEventListener('click', function (ev) { if (ev.target === $('detailOverlay')) closeDetail(); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !$('detailOverlay').hidden) closeDetail(); });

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

  $('btnDownload').addEventListener('click', function () {
    if (!current || !images[current.id]) return;
    var img = images[current.id];
    var bin = atob(img.base64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    downloadBlob(new Blob([bytes], { type: img.mime }), img.filename); // ชื่อไฟล์ = เลขรายการ
  });

  /* ── ยกเลิกรายการ (ผู้ดูแล) ── */
  $('btnVoid').addEventListener('click', function () {
    $('voidForm').hidden = false;
    $('btnVoid').hidden = true;
    $('voidReason').focus();
  });
  $('btnVoidCancel').addEventListener('click', function () {
    $('voidForm').hidden = true;
    $('btnVoid').hidden = false;
  });
  $('btnVoidConfirm').addEventListener('click', async function () {
    var btn = $('btnVoidConfirm');
    if (btn.disabled || !current) return;
    var reason = $('voidReason').value.trim();
    if (reason.length < 3) { $('voidError').textContent = 'กรุณาระบุเหตุผลการยกเลิก'; return; }
    btn.disabled = true;
    btn.textContent = 'กำลังยกเลิก…';
    $('voidError').textContent = '';
    var id = current.id;
    try {
      var data = await App.call('voidSale', { saleId: id, reason: reason });
      all = all.map(function (s) { return s.id === id ? data.sale : s; });
      if (current && current.id === id) { current = data.sale; renderDetail(); }
      applyFilters();
    } catch (e) {
      $('voidError').textContent = e.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'ยืนยันยกเลิกรายการ';
    }
  });

  /* ── ตั้งราคา (ผู้ดูแล) ── */
  $('btnSetPrice').addEventListener('click', async function () {
    var btn = $('btnSetPrice');
    var msg = $('adMsg');
    if (btn.disabled) return;
    var price = Number($('adPrice').value.replace(/,/g, '').trim());
    if (!isFinite(price) || price <= 0) {
      msg.className = 'msg err';
      msg.textContent = 'ราคาต้องเป็นตัวเลขมากกว่า 0';
      return;
    }
    btn.disabled = true;
    msg.className = 'msg';
    msg.textContent = 'กำลังบันทึก…';
    try {
      var data = await App.call('setPrice', { price: price });
      App.updateConfig(data.config);
      msg.className = 'msg ok';
      msg.textContent = 'ตั้งราคาเป็น ' + App.baht(data.config.price) + ' ต่อใบแล้ว มีผลกับรายการถัดไป';
    } catch (e) {
      msg.className = 'msg err';
      msg.textContent = 'บันทึกราคาไม่สำเร็จ: ' + e.message;
    } finally {
      btn.disabled = false;
    }
  });

  /* ── ผู้ใช้งานและการอนุมัติ (ผู้ดูแล) ── */
  var users = [];
  var usersDirty = false; // ผู้ดูแลกำลังเลือกสิทธิ์ค้างอยู่ → ไม่โหลดทับ
  var STATUS_LABEL = { pending: 'รออนุมัติ', approved: 'อนุมัติแล้ว', suspended: 'ระงับ' };

  function userMsg(kind, text) {
    var p = $('userMsg');
    p.className = 'msg' + (kind ? ' ' + kind : '');
    p.textContent = text || '';
  }

  async function loadUsers() {
    try {
      var data = await App.call('listUsers');
      users = data.users || [];
      usersDirty = false;
      renderUsers();
    } catch (e) {
      userMsg('err', 'โหลดรายชื่อผู้ใช้ไม่สำเร็จ: ' + e.message);
    }
  }

  function roleSelect(u) {
    var html = '<select data-role aria-label="สิทธิ์ของ ' + App.esc(u.name) + '">';
    if (!u.role) html += '<option value="">เลือกสิทธิ์…</option>';
    ['staff', 'account', 'admin'].forEach(function (r) {
      html += '<option value="' + r + '"' + (u.role === r ? ' selected' : '') + '>' + App.ROLE_LABEL[r] + '</option>';
    });
    return html + '</select>';
  }

  function renderUsers() {
    var me = App.getSession() ? App.getSession().user.username : '';
    var order = { pending: 0, approved: 1, suspended: 2 };
    var list = users.slice().sort(function (a, b) {
      return order[a.status] - order[b.status] || (a.createdAt || 0) - (b.createdAt || 0);
    });
    var pending = users.filter(function (u) { return u.status === 'pending'; }).length;
    $('pendingBanner').hidden = pending === 0;
    $('pendingText').textContent = 'มีผู้สมัครรออนุมัติ ' + pending + ' คน';

    $('userRows').innerHTML = list.map(function (u) {
      var isMe = u.username === me;
      var acts;
      if (isMe) {
        acts = '<span class="small-note" style="margin:0">บัญชีของคุณ</span>';
      } else if (u.status === 'pending') {
        acts = '<button class="btn-sm solid" data-act="approve" type="button">อนุมัติ</button>' +
          '<button class="btn-sm danger" data-act="suspend" type="button">ไม่อนุมัติ</button>';
      } else if (u.status === 'approved') {
        acts = '<button class="btn-sm" data-act="approve" type="button">บันทึกสิทธิ์</button>' +
          '<button class="btn-sm" data-act="reset" type="button">ตั้งรหัสใหม่</button>' +
          '<button class="btn-sm danger" data-act="suspend" type="button">ระงับ</button>';
      } else {
        acts = '<button class="btn-sm solid" data-act="approve" type="button">เปิดใช้งาน</button>' +
          '<button class="btn-sm" data-act="reset" type="button">ตั้งรหัสใหม่</button>';
      }
      return '<tr data-user="' + App.esc(u.username) + '">' +
        '<td><b>' + App.esc(u.name) + '</b></td>' +
        '<td>' + App.esc(u.username) + '</td>' +
        '<td>' + App.esc(App.fmtDateTime(u.createdAt)) + '</td>' +
        '<td><span class="chip ' + u.status + '">' + STATUS_LABEL[u.status] + '</span></td>' +
        '<td>' + (isMe ? App.esc(App.ROLE_LABEL[u.role] || '') : roleSelect(u)) + '</td>' +
        '<td><div class="acts">' + acts + '</div></td></tr>';
    }).join('') || '<tr class="empty-row"><td colspan="6">ยังไม่มีผู้ใช้</td></tr>';
  }

  $('userRows').addEventListener('change', function (ev) {
    if (ev.target.matches('select[data-role]')) usersDirty = true;
  });

  $('userRows').addEventListener('click', async function (ev) {
    var btn = ev.target.closest('button[data-act]');
    if (!btn || btn.disabled) return;
    var tr = btn.closest('tr[data-user]');
    var username = tr.dataset.user;
    var u = users.filter(function (x) { return x.username === username; })[0];
    if (!u) return;
    var act = btn.dataset.act;
    userMsg('', '');

    try {
      if (act === 'reset') {
        var pw = prompt('ตั้งรหัสผ่านใหม่ให้ "' + u.name + '" (อย่างน้อย 6 ตัว)\nผู้ใช้จะต้องเข้าสู่ระบบใหม่ด้วยรหัสนี้');
        if (pw == null) return;
        if (pw.length < 6) { userMsg('err', 'รหัสผ่านต้องยาวอย่างน้อย 6 ตัว'); return; }
        btn.disabled = true;
        await App.call('resetPassword', { username: username, password: pw });
        userMsg('ok', 'ตั้งรหัสผ่านใหม่ให้ ' + u.name + ' แล้ว');
        return;
      }

      var payload = { username: username };
      if (act === 'approve') {
        var role = tr.querySelector('select[data-role]').value;
        if (!role) { userMsg('err', 'กรุณาเลือกสิทธิ์ให้ ' + u.name + ' ก่อนอนุมัติ'); return; }
        payload.role = role;
        payload.status = 'approved';
      } else {
        var verb = u.status === 'pending' ? 'ไม่อนุมัติ' : 'ระงับ';
        if (!confirm(verb + 'บัญชี "' + u.name + '" ใช่ไหม? ผู้ใช้นี้จะเข้าสู่ระบบไม่ได้')) return;
        payload.status = 'suspended';
      }
      btn.disabled = true;
      var data = await App.call('updateUser', payload);
      users = users.map(function (x) { return x.username === username ? data.user : x; });
      usersDirty = false;
      renderUsers();
      userMsg('ok', data.user.status === 'approved'
        ? 'อนุมัติ ' + data.user.name + ' เป็น "' + App.ROLE_LABEL[data.user.role] + '" แล้ว'
        : 'ระงับบัญชี ' + data.user.name + ' แล้ว');
    } catch (e) {
      userMsg('err', 'ทำรายการไม่สำเร็จ: ' + e.message);
    } finally {
      btn.disabled = false;
    }
  });
  $('btnUsersRefresh').addEventListener('click', loadUsers);

  /* ── Export (ตามข้อมูลที่กรองอยู่บนจอ) ── */
  var HEADERS = ['เลขรายการ', 'วันเวลา', 'จำนวนบัตร', 'ราคาต่อใบ', 'ยอดรวม', 'ช่องทางชำระ', 'ผู้บันทึก',
    'สถานะ', 'ลิงก์หลักฐาน', 'ยกเลิกโดย', 'เวลายกเลิก', 'เหตุผลยกเลิก'];
  var LINK_COL = 8;

  function exportRows() {
    // เรียงตามเวลาเก่า → ใหม่ เพื่อไล่ตรวจตามลำดับการขาย
    return view.slice().reverse().map(function (s) {
      return [s.id, App.fmtDateTime(s.ts), s.qty, s.unitPrice, s.total, App.METHOD_LABEL[s.method], s.staff,
        s.status === 'void' ? 'ยกเลิก' : 'ปกติ', s.link || '', s.voidBy || '', App.fmtDateTime(s.voidAt), s.voidReason || ''];
    });
  }

  function exportName(ext) {
    var stamp = App.fmtDateTime(Date.now()).replace(/[-:]/g, '').replace(' ', '-').slice(0, 13);
    return 'SUBSOLUM-VOL3-AtDoor_' + stamp + '.' + ext;
  }

  function csvCell(v) {
    if (typeof v === 'number') return String(v);
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // กันสูตรแปลกปลอมเมื่อเปิดใน Excel
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  $('btnCsv').addEventListener('click', function () {
    var lines = [HEADERS].concat(exportRows()).map(function (r) { return r.map(csvCell).join(','); });
    // BOM ให้ Excel อ่านภาษาไทยถูกต้อง
    downloadBlob(new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }), exportName('csv'));
  });

  var xlsxLoading = null;
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (xlsxLoading) return xlsxLoading;
    xlsxLoading = new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = XLSX_URL;
      sc.onload = function () { window.XLSX ? resolve(window.XLSX) : reject(new Error('load')); };
      sc.onerror = function () { xlsxLoading = null; reject(new Error('load')); };
      document.head.appendChild(sc);
    });
    return xlsxLoading;
  }

  function filterSummaryRows() {
    var s = summarize(view);
    var opt = function (sel) { return sel.value ? sel.options[sel.selectedIndex].text : 'ทั้งหมด'; };
    return [
      ['SUBSOLUM VOL.3 — AT DOOR : สรุปตามเงื่อนไขที่เลือก'],
      [],
      ['เงื่อนไข', 'ค่า'],
      ['ตั้งแต่ (เวลาไทย)', f.from.value ? f.from.value.replace('T', ' ') : 'ไม่กำหนด'],
      ['ถึง (เวลาไทย)', f.to.value ? f.to.value.replace('T', ' ') : 'ไม่กำหนด'],
      ['ผู้บันทึก', opt(f.staff)],
      ['ช่องทางชำระ', opt(f.method)],
      ['สถานะ', opt(f.status)],
      ['ค้นหาเลขรายการ', f.search.value.trim() || 'ไม่กำหนด'],
      [],
      ['สรุป (ไม่รวมรายการยกเลิก)', 'ค่า'],
      ['จำนวนรายการ', s.count],
      ['จำนวนบัตร (ใบ)', s.tickets],
      ['ยอดขายรวม (บาท)', s.total],
      ['เงินสด (บาท)', s.cash],
      ['โอน / QR (บาท)', s.transfer],
      ['รายการที่ยกเลิก', s.voided],
      [],
      ['ออกรายงานเมื่อ (เวลาไทย)', App.fmtDateTime(Date.now())]
    ];
  }

  $('btnXlsx').addEventListener('click', async function () {
    var btn = $('btnXlsx');
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      var XLSX = await loadXlsx();
      var rows = exportRows();
      var ws = XLSX.utils.aoa_to_sheet([HEADERS].concat(rows));
      rows.forEach(function (r, i) {
        if (!r[LINK_COL]) return;
        var cell = ws[XLSX.utils.encode_cell({ r: i + 1, c: LINK_COL })];
        if (cell) cell.l = { Target: r[LINK_COL], Tooltip: 'เปิดรูปหลักฐาน ' + r[0] };
      });
      ws['!cols'] = [14, 20, 11, 11, 12, 13, 18, 9, 46, 16, 20, 30].map(function (w) { return { wch: w }; });
      var ws2 = XLSX.utils.aoa_to_sheet(filterSummaryRows());
      ws2['!cols'] = [{ wch: 30 }, { wch: 24 }];
      var wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'รายการขาย');
      XLSX.utils.book_append_sheet(wb, ws2, 'สรุป');
      XLSX.writeFile(wb, exportName('xlsx'));
    } catch (e) {
      alert('สร้างไฟล์ Excel ไม่สำเร็จ กรุณาใช้ Export CSV แทน (เปิดด้วย Excel ได้เช่นกัน)');
    } finally {
      btn.disabled = false;
    }
  });

  /* ── เริ่มต้น ── */
  $('btnLogout').addEventListener('click', function () { if (confirm('ออกจากระบบใช่ไหม?')) App.logout(); });

  // โหลดใหม่อัตโนมัติทุก 1 นาทีเมื่อเปิดหน้าค้างไว้และไม่ได้เปิดรายละเอียดอยู่
  setInterval(function () {
    if (!document.hidden && $('detailOverlay').hidden && App.getSession() && role) load();
  }, 60000);

  App.ensureLogin().then(function (s) {
    $('whoName').textContent = s.user.name;
    load();
  });
})();
