'use strict';

// Konstanta & helper
const KEY = 'fintrack_v1';
const INC = ['Uang Saku', 'Gaji', 'Freelance', 'Hadiah', 'Bisnis', 'Lainnya'];
const EXP = ['Makanan', 'Transportasi', 'Pendidikan', 'Hiburan', 'Belanja', 'Kesehatan', 'Tagihan', 'Lainnya'];
const TITLES = { dashboard: 'Dashboard', transaksi: 'Transaksi', tabungan: 'Tabungan', tujuan: 'Tujuan Keuangan', anggaran: 'Anggaran', laporan: 'Laporan Keuangan', pengaturan: 'Pengaturan' };
const PAL = ['#047857', '#10b981', '#6ee7b7', '#f59e0b', '#ef4444', '#0ea5e9', '#64748b', '#a8a29e'];
const $ = s => document.querySelector(s);
const rp = n => 'Rp ' + Math.round(n).toLocaleString('id-ID');
const tgl = d => new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const lbl = k => k.length === 7
  ? new Date(k + '-01T00:00:00').toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })
  : new Date(k + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = v => v >= 1e6 ? +(v / 1e6).toFixed(1) + ' jt' : v >= 1e3 ? +(v / 1e3).toFixed(1) + ' rb' : v;
const byNew = (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id);

// State � tersimpan di LocalStorage
let S = { tx: [], pots: [], budgets: [], user: { name: 'Pengguna' }, theme: 'light' };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) { /* data rusak: mulai baru */ }
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
let page = 'dashboard', period = 'bulan';
const charts = {};

// Kalkulasi keuangan
const sum = a => a.reduce((t, x) => t + x.amount, 0);
const inc = a => sum(a.filter(t => t.type === 'in'));
const exp = a => sum(a.filter(t => t.type === 'out'));
const eff = t => (t.type === 'in' ? t.amount : -t.amount);
const saved = () => S.pots.reduce((t, p) => t + p.saved, 0);
// Saldo tersedia = pemasukan - pengeluaran - dana yang disisihkan ke tabungan/tujuan
const balance = () => inc(S.tx) - exp(S.tx) - saved();
const mon = k => S.tx.filter(t => t.date.slice(0, 7) === k);

function inPeriod(d) {
  const t = today();
  if (period === 'semua') return true;
  if (period === 'hari') return d === t;
  if (period === 'bulan') return d.slice(0, 7) === t.slice(0, 7);
  if (period === 'tahun') return d.slice(0, 4) === t.slice(0, 4);
  const n = new Date(t + 'T00:00:00'), s = new Date(n);
  s.setDate(n.getDate() - (n.getDay() + 6) % 7); // minggu mulai Senin
  const e = new Date(s); e.setDate(s.getDate() + 7);
  const x = new Date(d + 'T00:00:00');
  return x >= s && x < e;
}

// UI: toast, dialog, konfirmasi
function toast(msg, err) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 3000);
}

// onOk(data) mengembalikan pesan error (string) atau tidak mengembalikan apa pun jika sukses
function form(title, fields, onOk, okText = 'Simpan') {
  const f = $('#frm');
  f.innerHTML = `<h3>${esc(title)}</h3>` + fields.map(x => {
    if (x.html) return x.html;
    const v = esc(x.v ?? '');
    let c;
    if (x.type === 'select') c = `<select name="${x.n}">${x.opts.map(o => `<option${o === x.v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    else if (x.type === 'textarea') c = `<textarea name="${x.n}" rows="2">${v}</textarea>`;
    else c = `<input name="${x.n}" type="${x.type || 'text'}" value="${v}"${x.type === 'number' ? ' min="0" step="1" inputmode="numeric"' : ''}>`;
    return `<label>${x.l}${c}</label>`;
  }).join('') + `<p class="err" id="ferr"></p><div class="row"><button type="button" class="btn" data-act="close">Batal</button><button class="btn pri">${okText}</button></div>`;
  f.onsubmit = e => {
    e.preventDefault();
    const m = onOk(Object.fromEntries(new FormData(f)));
    if (m) $('#ferr').textContent = m; else $('#dlg').close();
  };
  $('#dlg').showModal();
}

const ask = (msg, onYes) => form('Konfirmasi', [{ html: `<p>${esc(msg)}</p>` }], () => { onYes(); }, 'Hapus');
const empty = (ic, t, s) => `<div class="empty"><i data-lucide="${ic}"></i><h3>${t}</h3><p>${s}</p></div>`;

// Nominal rupiah umum untuk isi cepat jumlah transaksi
const PRESET_AMTS = [1000, 2000, 5000, 10000, 20000, 50000, 100000];

// Transaksi
function txForm(id) {
  const o = S.tx.find(t => t.id === id), v = o || { type: 'out', date: today() };
  const presets = PRESET_AMTS.map(n => `<button type="button" class="amt-opt${v.amount === n ? ' on' : ''}" data-amt="${n}" aria-pressed="${v.amount === n}">${rp(n)}</button>`).join('');
  form(o ? 'Edit transaksi' : 'Tambah transaksi', [
    { n: 'type', l: 'Jenis', type: 'select', opts: ['Pemasukan', 'Pengeluaran'], v: v.type === 'in' ? 'Pemasukan' : 'Pengeluaran' },
    { n: 'name', l: 'Deskripsi', v: v.name },
    { n: 'amount', l: 'Jumlah (Rp)', type: 'number', v: v.amount },
    { html: `<div class="amt-presets" role="group" aria-label="Rekomendasi nominal">${presets}</div>` },
    { n: 'cat', l: 'Kategori', type: 'select', opts: v.type === 'in' ? INC : EXP, v: v.cat },
    { n: 'date', l: 'Tanggal', type: 'date', v: v.date },
    { n: 'note', l: 'Catatan (opsional)', type: 'textarea', v: v.note }
  ], d => {
    const t = { id: o ? o.id : uid(), type: d.type === 'Pemasukan' ? 'in' : 'out', name: d.name.trim(), amount: Math.round(+d.amount), cat: d.cat, date: d.date, note: d.note.trim() };
    if (!t.name) return 'Deskripsi wajib diisi.';
    if (!(t.amount > 0)) return 'Jumlah harus lebih dari 0.';
    if (!t.date) return 'Tanggal wajib diisi.';

    if (o) S.tx[S.tx.indexOf(o)] = t; else S.tx.push(t);
    save(); render();
    toast(o ? 'Transaksi diperbarui' : 'Transaksi berhasil ditambahkan');
  });
  const amtInput = $('#frm [name=amount]');
  const presetBtns = [...$('#frm').querySelectorAll('.amt-opt')];
  const syncPresets = val => {
    const num = Math.round(+val);
    presetBtns.forEach(btn => {
      const active = num === +btn.dataset.amt;
      btn.classList.toggle('on', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  };
  presetBtns.forEach(btn => {
    btn.onclick = () => {
      amtInput.value = btn.dataset.amt;
      syncPresets(btn.dataset.amt);
    };
  });
  amtInput.addEventListener('input', () => syncPresets(amtInput.value));
  $('#frm [name=type]').onchange = e => {
    $('#frm [name=cat]').innerHTML = (e.target.value === 'Pemasukan' ? INC : EXP).map(c => `<option>${c}</option>`).join('');
  };
}

function delTx(id) {
  const t = S.tx.find(x => x.id === id);
  ask(`Hapus transaksi "${t.name}"?`, () => { S.tx = S.tx.filter(x => x.id !== id); save(); render(); toast('Transaksi dihapus'); });
}

const txRow = (t, acts) => `<div class="item"><div class="dot ${t.type}"><i data-lucide="${t.type === 'in' ? 'trending-up' : 'trending-down'}" class="${t.type}"></i></div>
  <div class="grow"><b>${esc(t.name)}</b><small>${esc(t.cat)}, ${tgl(t.date)}${t.note ? ', ' + esc(t.note) : ''}</small></div>
  <b class="${t.type}">${t.type === 'in' ? '+' : '-'}${rp(t.amount)}</b>
  ${acts ? `<button class="ib" data-act="tx-edit" data-id="${t.id}" aria-label="Edit"><i data-lucide="pencil"></i></button><button class="ib" data-act="tx-del" data-id="${t.id}" aria-label="Hapus"><i data-lucide="trash-2"></i></button>` : ''}</div>`;

function rTx() {
  const q = $('#q').value.toLowerCase(), c = $('#fc').value, a = $('#fa').value, b = $('#fb').value;
  const l = S.tx.filter(t => (!q || (t.name + ' ' + t.note + ' ' + t.cat).toLowerCase().includes(q)) && (!c || t.cat === c) && (!a || t.date >= a) && (!b || t.date <= b)).sort(byNew);
  $('#txlist').innerHTML = l.length ? l.map(t => txRow(t, 1)).join('')
    : empty('receipt', S.tx.length ? 'Tidak ada hasil' : 'Belum ada transaksi', S.tx.length ? 'Ubah kata kunci atau filter.' : 'Klik tombol Transaksi untuk mencatat pemasukan atau pengeluaran pertama.');
}

// Tabungan & Tujuan � shared engine, dua kind: saving / goal
function potForm(kind, id) {
  const o = S.pots.find(p => p.id === id), g = kind === 'goal';
  form(`${o ? 'Edit' : 'Buat'} ${g ? 'tujuan' : 'tabungan'}`, [
    { n: 'name', l: g ? 'Nama tujuan' : 'Nama tabungan', v: o && o.name },
    { n: 'target', l: 'Target nominal (Rp)', type: 'number', v: o && o.target },
    ...(o ? [] : [{ n: 'init', l: 'Sudah terkumpul (Rp)', type: 'number', v: 0 }]),
    ...(g ? [{ n: 'deadline', l: 'Tanggal target', type: 'date', v: o && o.deadline }, { n: 'desc', l: 'Deskripsi', type: 'textarea', v: o && o.desc }] : [])
  ], d => {
    const target = Math.round(+d.target), init = Math.round(+(d.init || 0));
    if (!d.name.trim()) return 'Nama wajib diisi.';
    if (!(target > 0)) return 'Target harus lebih dari 0.';
    if (!(init >= 0)) return 'Jumlah terkumpul tidak valid.';
    if (g && !d.deadline) return 'Tanggal target wajib diisi.';
    const data = { name: d.name.trim(), target, deadline: d.deadline || '', desc: (d.desc || '').trim() };
    if (o) Object.assign(o, data);
    else S.pots.push({ id: uid(), kind, ...data, saved: init, log: init ? [{ d: today(), a: init }] : [] });
    save(); render(); toast('Data disimpan');
  });
}

function fundForm(id, add) {
  const p = S.pots.find(x => x.id === id);
  form(`${add ? 'Tambah dana ke' : 'Kurangi dana dari'} ${p.name}`, [{ n: 'amount', l: 'Jumlah (Rp)', type: 'number' }], d => {
    const a = Math.round(+d.amount);
    if (!(a > 0)) return 'Jumlah harus lebih dari 0.';
    if (!add && a > p.saved) return 'Melebihi dana terkumpul (' + rp(p.saved) + ').';
    p.saved += add ? a : -a;
    p.log.push({ d: today(), a: add ? a : -a });
    save(); render(); toast(add ? 'Dana ditambahkan' : 'Dana dikurangi');
  });
}

function delPot(id) {
  const p = S.pots.find(x => x.id === id);
  ask(`Hapus "${p.name}"? Dana terkumpul ${rp(p.saved)} akan kembali ke saldo.`, () => { S.pots = S.pots.filter(x => x.id !== id); save(); render(); toast('Data dihapus'); });
}

function potCard(p) {
  const pc = Math.round(p.saved / p.target * 100);
  let extra = '';
  if (p.kind === 'goal' && p.deadline) {
    const days = Math.ceil((new Date(p.deadline + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 864e5);
    const left = Math.max(0, p.target - p.saved);
    extra = `<small>Target ${tgl(p.deadline)}, ${days >= 0 ? days + ' hari lagi' : 'sudah lewat'}</small>`
      + (left && days > 0 ? `<small>Perlu menabung ${rp(left / Math.max(1, days / 30))} per bulan</small>` : '');
  }
  return `<div class="card pot">
    <div class="rowb"><h3>${esc(p.name)}</h3><span><button class="ib" data-act="pot-edit" data-k="${p.kind}" data-id="${p.id}" aria-label="Edit"><i data-lucide="pencil"></i></button><button class="ib" data-act="pot-del" data-id="${p.id}" aria-label="Hapus"><i data-lucide="trash-2"></i></button></span></div>
    ${p.desc ? `<p class="mut">${esc(p.desc)}</p>` : ''}
    <div class="rowb"><b>${rp(p.saved)}</b><small>dari ${rp(p.target)}</small></div>
    <div class="prog ${pc >= 100 ? '' : ''}"><i style="width:${Math.min(100, pc)}%"></i></div>
    <small>${pc}% tercapai${pc >= 100 ? ', target terpenuhi' : ''}</small>${extra}
    <div class="row"><button class="btn" data-act="fund" data-id="${p.id}" data-s="1"><i data-lucide="plus"></i>Tambah</button><button class="btn" data-act="fund" data-id="${p.id}" data-s="0"><i data-lucide="minus"></i>Kurangi</button></div>
    <details><summary>Riwayat aktivitas (${p.log.length})</summary>${p.log.length ? p.log.slice().reverse().map(x => `<div class="lg"><span>${tgl(x.d)}</span><b class="${x.a > 0 ? 'in' : 'out'}">${x.a > 0 ? '+' : '-'}${rp(Math.abs(x.a))}</b></div>`).join('') : '<small>Belum ada aktivitas.</small>'}</details>
  </div>`;
}

function rPots(kind) {
  const g = kind === 'goal', l = S.pots.filter(p => p.kind === kind);
  $(g ? '#tujuan' : '#tabungan').innerHTML = `<div class="bar"><button class="btn pri" data-act="pot-add" data-k="${kind}"><i data-lucide="plus"></i>${g ? 'Tujuan baru' : 'Tabungan baru'}</button></div>`
    + (l.length ? `<div class="grid3">${l.map(potCard).join('')}</div>` : `<div class="card">${empty(g ? 'target' : 'piggy-bank', g ? 'Belum ada tujuan' : 'Belum ada tabungan', 'Buat yang pertama untuk mulai memantau progresnya.')}</div>`);
}

// Anggaran
function budForm() {
  form('Atur anggaran bulanan', [{ n: 'cat', l: 'Kategori pengeluaran', type: 'select', opts: EXP }, { n: 'limit', l: 'Batas per bulan (Rp)', type: 'number' }], d => {
    const limit = Math.round(+d.limit);
    if (!(limit > 0)) return 'Batas harus lebih dari 0.';
    const b = S.budgets.find(x => x.cat === d.cat);
    if (b) b.limit = limit; else S.budgets.push({ cat: d.cat, limit });
    save(); render(); toast('Anggaran disimpan');
  });
}

function rBud() {
  const ex = mon(today().slice(0, 7)).filter(t => t.type === 'out');
  $('#anggaran').innerHTML = `<div class="bar"><button class="btn pri" data-act="bud-add"><i data-lucide="plus"></i>Atur anggaran</button><small>Periode ${new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}. Memilih kategori yang sudah ada akan memperbarui batasnya.</small></div>`
    + (S.budgets.length ? `<div class="grid3">${S.budgets.map(b => {
      const u = sum(ex.filter(t => t.cat === b.cat)), pc = Math.round(u / b.limit * 100), st = pc >= 100 ? 'over' : pc >= 80 ? 'warn' : '';
      return `<div class="card"><div class="rowb"><h3>${esc(b.cat)}</h3><button class="ib" data-act="bud-del" data-id="${esc(b.cat)}" aria-label="Hapus"><i data-lucide="trash-2"></i></button></div>
        <div class="rowb"><b>${rp(u)}</b><small>dari ${rp(b.limit)}</small></div>
        <div class="prog ${st}"><i style="width:${Math.min(100, pc)}%"></i></div>
        <small class="${st}">${pc >= 100 ? 'Melewati batas sebesar ' + rp(u - b.limit) : (pc >= 80 ? 'Hampir habis, sisa ' : 'Sisa ') + rp(b.limit - u)} (${pc}%)</small></div>`;
    }).join('')}</div>` : `<div class="card">${empty('gauge', 'Belum ada anggaran', 'Atur batas pengeluaran bulanan per kategori untuk mendapat peringatan.')}</div>`);
}

// Grafik � Chart.js wrapper
function chart(id, cfg) {
  const el = document.getElementById(id);
  if (!el || typeof Chart === 'undefined') return;
  if (charts[id]) charts[id].destroy();
  const dark = S.theme === 'dark';
  Chart.defaults.color = dark ? '#8da198' : '#66756e';
  Chart.defaults.borderColor = dark ? '#25322c' : '#e4ebe7';
  Chart.defaults.font.family = "'Plus Jakarta Sans', sans-serif";
  cfg.options = { responsive: true, maintainAspectRatio: false, ...cfg.options };
  charts[id] = new Chart(el, cfg);
}
const opt = () => ({ scales: { y: { beginAtZero: true, ticks: { callback: short } } }, plugins: { tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${rp(c.parsed.y)}` } } } });
const bars = (ks, f) => ({ labels: ks.map(lbl), datasets: [
  { label: 'Pemasukan', data: ks.map(k => inc(f(k))), backgroundColor: '#10b981', borderRadius: 4 },
  { label: 'Pengeluaran', data: ks.map(k => exp(f(k))), backgroundColor: '#ef4444', borderRadius: 4 }] });

// Dashboard
function rDash() {
  const l = S.tx.filter(t => inPeriod(t.date)), i = inc(l), e = exp(l);
  const pct = i ? Math.round(e / i * 100) : e ? 100 : 0;
  const [y, m] = today().split('-').map(Number);
  const mk = (a, b) => a + '-' + String(b).padStart(2, '0');
  const cur = mk(y, m), prv = m === 1 ? mk(y - 1, 12) : mk(y, m - 1);
  const ci = inc(mon(cur)), ce = exp(mon(cur)), pi = inc(mon(prv)), pe = exp(mon(prv));
  const ch = (a, b) => (b ? (a >= b ? '+' : '') + Math.round((a - b) / b * 100) + '%' : '-');
  const key = period === 'tahun' || period === 'semua' ? t => t.date.slice(0, 7) : t => t.date;
  const ks = [...new Set(l.map(key))].sort();
  const card = (t, v, ic, c = '') => `<div class="card sc ${c}"><small>${t}</small><h2>${v}</h2></div>`;
  const st = pct >= 100 ? 'over' : pct >= 80 ? 'warn' : '';
  $('#dashboard').innerHTML = `<div class="grid4">
      ${card('Total saldo', rp(balance()), 'wallet', 'hero')}${card('Pemasukan', rp(i))}${card('Pengeluaran', rp(e))}${card('Tabungan dan tujuan', rp(saved()))}
    </div>
    <div class="grid2">
      <div class="card"><h3>Grafik pemasukan dan pengeluaran</h3>${ks.length ? '<div class="cv"><canvas id="c1"></canvas></div>' : empty('bar-chart-3', 'Belum ada data', 'Grafik muncul setelah ada transaksi pada periode ini.')}</div>
      <div class="card"><h3>Pengeluaran dibanding pemasukan</h3><h2 class="${st}">${pct}%</h2>
        <div class="prog ${st}"><i style="width:${Math.min(100, pct)}%"></i></div><small>Berdasarkan periode yang dipilih</small>
        <h3 class="sp">Ringkasan bulan ini</h3>
        <div class="lg"><span>Pemasukan</span><b>${rp(ci)} <small>${ch(ci, pi)}</small></b></div>
        <div class="lg"><span>Pengeluaran</span><b>${rp(ce)} <small>${ch(ce, pe)}</small></b></div>
        <div class="lg"><span>Selisih</span><b class="${ci >= ce ? 'in' : 'out'}">${rp(ci - ce)}</b></div>
        <small>Persentase membandingkan dengan bulan lalu.</small></div>
    </div>
    <div class="card"><div class="rowb"><h3>Transaksi terbaru</h3><button class="btn" data-act="go" data-p="transaksi">Lihat semua</button></div>
      ${S.tx.length ? S.tx.slice().sort(byNew).slice(0, 5).map(t => txRow(t)).join('') : empty('receipt', 'Belum ada transaksi', 'Catat pemasukan atau pengeluaran pertama Anda.')}</div>`;
  if (ks.length) chart('c1', { type: 'bar', data: bars(ks, k => l.filter(t => key(t) === k)), options: opt() });
}

// Laporan
function rRep() {
  const l = S.tx.filter(t => inPeriod(t.date)), i = inc(l), e = exp(l);
  const ms = [...new Set(S.tx.map(t => t.date.slice(0, 7)))].sort();
  const cs = EXP.map(c => [c, sum(l.filter(t => t.type === 'out' && t.cat === c))]).filter(x => x[1] > 0);
  $('#laporan').innerHTML = `<div class="grid3">
      <div class="card sc"><small>Total pemasukan</small><h2 class="in">${rp(i)}</h2></div>
      <div class="card sc"><small>Total pengeluaran</small><h2 class="out">${rp(e)}</h2></div>
      <div class="card sc"><small>Selisih</small><h2>${rp(i - e)}</h2></div></div>
    <div class="bar"><button class="btn" data-act="csv"><i data-lucide="download"></i>Ekspor CSV</button><small>Ringkasan di atas mengikuti filter periode.</small></div>`
    + (S.tx.length ? `<div class="grid2">
        <div class="card"><h3>Pemasukan dan pengeluaran per bulan</h3><div class="cv"><canvas id="r1"></canvas></div></div>
        <div class="card"><h3>Pengeluaran per kategori</h3>${e ? '<div class="cv"><canvas id="r2"></canvas></div>' : '<p class="mut">Tidak ada pengeluaran pada periode ini.</p>'}</div></div>
      <div class="card"><h3>Perkembangan saldo</h3><div class="cv"><canvas id="r3"></canvas></div></div>
      <div class="card"><h3>Perbandingan bulanan</h3><div class="tw"><table><thead><tr><th>Bulan</th><th>Pemasukan</th><th>Pengeluaran</th><th>Selisih</th></tr></thead><tbody>
        ${ms.slice().reverse().map(k => `<tr><td>${lbl(k)}</td><td class="in">${rp(inc(mon(k)))}</td><td class="out">${rp(exp(mon(k)))}</td><td>${rp(inc(mon(k)) - exp(mon(k)))}</td></tr>`).join('')}
      </tbody></table></div></div>`
      : `<div class="card">${empty('bar-chart-3', 'Belum ada data', 'Laporan dan grafik muncul setelah ada transaksi.')}</div>`);
  if (!S.tx.length) return;
  chart('r1', { type: 'bar', data: bars(ms.slice(-12), mon), options: opt() });
  if (e) chart('r2', { type: 'doughnut', data: { labels: cs.map(x => x[0]), datasets: [{ data: cs.map(x => x[1]), backgroundColor: PAL, borderWidth: 0 }] }, options: { plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: c => ` ${c.label}: ${rp(c.parsed)}` } } } } });
  // Saldo berjalan: transaksi + dana yang disisihkan/ditarik dari tabungan
  const ev = [...S.tx.map(t => ({ d: t.date, a: eff(t) })), ...S.pots.flatMap(p => p.log.map(x => ({ d: x.d, a: -x.a })))].sort((a, b) => a.d.localeCompare(b.d));
  let run = 0; const pts = {};
  ev.forEach(x => { run += x.a; pts[x.d] = run; });
  const ds = Object.keys(pts);
  chart('r3', { type: 'line', data: { labels: ds.map(lbl), datasets: [{ label: 'Saldo', data: ds.map(d => pts[d]), borderColor: '#059669', backgroundColor: 'rgba(16,185,129,.12)', fill: true, tension: .3, pointRadius: 2 }] }, options: opt() });
}

function csv() {
  const l = S.tx.filter(t => inPeriod(t.date)).sort((a, b) => a.date.localeCompare(b.date));
  if (!l.length) return toast('Tidak ada data pada periode ini', true);
  const c = v => '"' + (typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : String(v ?? '')).replace(/"/g, '""') + '"';
  const rows = [['Tanggal', 'Jenis', 'Kategori', 'Deskripsi', 'Jumlah', 'Catatan'], ...l.map(t => [t.date, t.type === 'in' ? 'Pemasukan' : 'Pengeluaran', t.cat, t.name, t.amount, t.note])];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(c).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = `fintrack-${period}-${today()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Laporan diekspor');
}

// Pengaturan
function rSet() {
  $('#pengaturan').innerHTML = `<div class="card form1"><h3>Profil</h3><label>Nama<input id="nm" value="${esc(S.user.name)}" maxlength="40"></label><button class="btn pri" data-act="name">Simpan profil</button></div>
    <div class="card form1"><h3>Tampilan</h3><button class="btn" data-act="theme">Ganti ke mode ${S.theme === 'dark' ? 'terang' : 'gelap'}</button></div>
    <div class="card form1"><h3>Data</h3><p class="mut">Semua data tersimpan di browser ini (LocalStorage) dan tidak dikirim ke mana pun.</p><button class="btn danger" data-act="reset">Hapus semua data</button></div>`;
}

// Render & navigasi
function render() {
  document.documentElement.dataset.theme = S.theme;
  document.querySelectorAll('.page').forEach(s => s.classList.toggle('on', s.id === page));
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.p === page));
  $('#title').textContent = TITLES[page];
  $('#period').hidden = !['dashboard', 'laporan'].includes(page);
  $('#themebtn').innerHTML = `<i data-lucide="${S.theme === 'dark' ? 'sun' : 'moon'}"></i>`;
  $('#user').innerHTML = `<div class="av">${esc((S.user.name || 'P')[0].toUpperCase())}</div><div><b>${esc(S.user.name)}</b><small>Pengguna FinTrack</small></div>`;
  ({ dashboard: rDash, transaksi: rTx, tabungan: () => rPots('saving'), tujuan: () => rPots('goal'), anggaran: rBud, laporan: rRep, pengaturan: rSet })[page]();
  if (window.lucide) lucide.createIcons();
}
const go = p => { page = p; render(); window.scrollTo(0, 0); };

// Event delegation
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const { act, id, p, k, s } = b.dataset;
  ({
    go: () => go(p),
    close: () => $('#dlg').close(),
    theme: () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; save(); render(); },
    'tx-add': () => txForm(),
    'tx-edit': () => txForm(id),
    'tx-del': () => delTx(id),
    'pot-add': () => potForm(k),
    'pot-edit': () => potForm(k, id),
    'pot-del': () => delPot(id),
    fund: () => fundForm(id, s === '1'),
    'bud-add': budForm,
    'bud-del': () => ask(`Hapus anggaran ${id}?`, () => { S.budgets = S.budgets.filter(x => x.cat !== id); save(); render(); toast('Anggaran dihapus'); }),
    csv,
    name: () => { S.user.name = $('#nm').value.trim() || 'Pengguna'; save(); render(); toast('Profil disimpan'); },
    reset: () => ask('Hapus semua transaksi, tabungan, tujuan, dan anggaran? Tindakan ini tidak bisa dibatalkan.', () => { S = { ...S, tx: [], pots: [], budgets: [] }; save(); render(); toast('Semua data dihapus'); })
  })[act]?.();
});
$('#dlg').addEventListener('click', e => { if (e.target === $('#dlg')) $('#dlg').close(); });
$('#period').addEventListener('change', e => { period = e.target.value; render(); });
$('#fc').innerHTML = '<option value="">Semua kategori</option>' + [...new Set([...INC, ...EXP])].map(c => `<option>${c}</option>`).join('');
['q', 'fc', 'fa', 'fb'].forEach(i => $('#' + i).addEventListener('input', rTx));

render();
