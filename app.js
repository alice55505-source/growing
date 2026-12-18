const TABS = [
  { key: 'morning',   name: '晨興',     ic: '<svg viewBox="0 0 24 24"><path d="M3 18h18M6 18a6 6 0 0 1 12 0M12 4v3M4.9 8.9l2.1 2.1M19.1 8.9 17 11M2 14h2M20 14h2"/></svg>', type: 'log' },
  { key: 'bible',     name: '讀經',     ic: '<svg viewBox="0 0 24 24"><path d="M12 6.5C10 5 7 4.5 3 5v13c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5zM12 6.5v13"/></svg>', type: 'log' },
  { key: 'lifestudy', name: '生命讀經', ic: '<svg viewBox="0 0 24 24"><path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6.5A2.5 2.5 0 0 1 4 18.5v-13A2.5 2.5 0 0 1 6.5 3zM4 18.5A2.5 2.5 0 0 1 6.5 16H18M11 7v6M8.5 9.5h5"/></svg>', type: 'log' },
  { key: 'books',     name: '書報',     ic: '<svg viewBox="0 0 24 24"><path d="M4 4h4v16H4zM9 4h4v16H9zM14.5 5.2l3.8-1 3.9 14.6-3.8 1z"/></svg>', type: 'log' },
  { key: 'prayer',    name: '為人禱告', ic: '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.3-9.2C1.4 8.4 3.6 5 7 5c2.1 0 3.6 1.2 5 3 1.4-1.8 2.9-3 5-3 3.4 0 5.6 3.4 4.3 6.8C19.5 16.4 12 21 12 21z"/></svg>', type: 'prayer' },
];
const STORE = 'ariel-checkin-v1';
const MR_URL = 'https://blog.udn.com/mobile/ymch130';
const DAYS = ['一', '二', '三', '四', '五', '六'];

let db = load();
let current = localStorage.getItem(STORE + '-tab') || 'morning';
let editingId = null;
let prayerFilter = 'all';
let mrOpt = { outline: false, lang: 'zh', expand: false };
let mrSeriesList = null;
let keepScroll = false;

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE));
    if (d) return withDefaults(d);
  } catch (e) {}
  return withDefaults({ morning: [], bible: [], lifestudy: [], books: [], prayer: [] });
}
function withDefaults(d) {
  d.mr = Object.assign({ series: '', week: 1, day: 1 }, d.mr);
  return d;
}
function mrText() {
  const m = db.mr;
  return `${m.series ? m.series + ' ' : ''}第${m.week}週 週${DAYS[m.day - 1]}`;
}
function mrStep(n) {
  const m = db.mr;
  let i = (m.week - 1) * 6 + (m.day - 1) + n;
  if (i < 0) i = 0;
  m.week = Math.floor(i / 6) + 1; m.day = (i % 6) + 1;
}
function mrCard() {
  const m = db.mr;
  return `
  <div class="card mr">
    <h2>晨興聖言 <a class="link" id="mrLink" href="${MR_URL}" target="_blank" rel="noopener">原文 ›</a></h2>
    <div class="mr-now">
      <button class="step" data-act="mr-prev" aria-label="上一天">‹</button>
      <div><div class="mr-label" id="mrSeries">${esc(m.series || '最新系列')}</div><div class="mr-val">第${m.week}週　週${DAYS[m.day - 1]}</div></div>
      <button class="step" data-act="mr-next" aria-label="下一天">›</button>
    </div>
    <div class="seg">
      <span><button data-act="mr-day" class="${!mrOpt.outline ? 'on' : ''}">本日</button><button data-act="mr-outline" class="${mrOpt.outline ? 'on' : ''}">本週綱目</button></span>
      <span><button data-act="mr-zh" class="${mrOpt.lang === 'zh' ? 'on' : ''}">中</button><button data-act="mr-en" class="${mrOpt.lang === 'en' ? 'on' : ''}">EN</button></span>
    </div>
    <div id="mrBody" class="mr-body ${mrOpt.expand ? 'open' : ''}"><div class="empty">載入中…</div></div>
    <button class="more" data-act="mr-expand" id="mrMore" hidden>${mrOpt.expand ? '收合 ▴' : '展開全文 ▾'}</button>
    <details class="mr-set">
      <summary>設定進度</summary>
      <form id="mrForm">
        <label class="f">系列名稱（留空＝最新系列）</label>
        <input type="text" name="series" list="seriesList" value="${esc(m.series)}" placeholder="例：亞伯拉罕、以撒、雅各的神">
        <datalist id="seriesList">${(mrSeriesList || []).map(x => `<option value="${esc(x)}">`).join('')}</datalist>
        <div class="row">
          <div><label class="f">第幾週</label><input type="number" name="week" min="1" max="99" value="${m.week}" required></div>
          <div><label class="f">週幾</label><select name="day">${DAYS.map((d, i) => `<option value="${i + 1}" ${m.day === i + 1 ? 'selected' : ''}>週${d}</option>`).join('')}</select></div>
        </div>
        <button class="btn ghost" type="submit">儲存進度</button>
      </form>
    </details>
  </div>`;
}

function mrParas(lines) {
  return lines.map(l => {
    const t = esc(l);
    if (/^(晨興餧養|信息選讀|Morning Nourishment|Today'?s Reading)$/i.test(l)) return `<h4>${t}</h4>`;
    if (/^(第.+週|WEEK\s+\d+)/i.test(l)) return `<div class="mr-day">${t}</div>`;
    if (/^【週.】$/.test(l)) return `<h4>${t}</h4>`;
    if (/^(參讀|Further Reading)/i.test(l)) return `<p class="ref">${t}</p>`;
    if (/^[^\d壹貳參肆伍陸柒捌玖拾一二三四五六七八九十（(a-z][^『]{0,14}『|^[1-3]?\s?[A-Z][a-z]+\.?\s\d+:\d+/.test(l) && l.length < 260) return `<p class="verse">${t}</p>`;
    return `<p>${t}</p>`;
  }).join('');
}

async function loadMR() {
  const body = document.getElementById('mrBody');
  if (!body) return;
  const m = db.mr;
  const d = mrOpt.outline ? 0 : m.day;
  const key = `${m.series}|${m.week}|${d}`;
  const cache = JSON.parse(localStorage.getItem(STORE + '-mr') || '{}');
  const show = data => {
    if (!document.body.contains(body)) return;
    const lines = mrOpt.lang === 'en' && data.en && data.en.length ? data.en : data.zh;
    body.innerHTML = mrParas(lines);
    document.getElementById('mrLink').href = data.url;
    if (!m.series && data.series) document.getElementById('mrSeries').textContent = data.series;
    document.getElementById('mrMore').hidden = body.scrollHeight <= body.clientHeight + 4 && !mrOpt.expand;
  };
  if (cache[key]) return show(cache[key]);
  try {
    const r = await fetch(`api/mr?series=${encodeURIComponent(m.series)}&w=${m.week}&d=${d}`);
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || '讀取失敗');
    const keys = Object.keys(cache); if (keys.length > 40) delete cache[keys[0]];
    cache[key] = data; localStorage.setItem(STORE + '-mr', JSON.stringify(cache));
    show(data);
  } catch (e) {
    if (document.body.contains(body)) body.innerHTML = `<div class="empty">${esc(navigator.onLine ? e.message : '離線中，無法載入')}</div>`;
  }
}

async function loadSeriesList() {
  if (mrSeriesList) return;
  try {
    const r = await fetch('api/mr?list=1');
    mrSeriesList = (await r.json()).series || [];
    const dl = document.getElementById('seriesList');
    if (dl) dl.innerHTML = mrSeriesList.map(x => `<option value="${esc(x)}">`).join('');
  } catch (e) {}
}

function save() { localStorage.setItem(STORE, JSON.stringify(db)); }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = s => { const [y, m, d] = s.split('-'); const w = '日一二三四五六'[new Date(y, m - 1, d).getDay()]; return `${+m}/${+d}（${w}）`; };
const sortDesc = arr => arr.slice().sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));

function streak(key) {
  const days = new Set(db[key].map(e => e.date));
  const d = new Date();
  if (!days.has(ymd(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(ymd(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 1600);
}

function renderHeader() {
  const d = new Date();
  document.getElementById('today').textContent =
    `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日　星期${'日一二三四五六'[d.getDay()]}`;
}

function renderNav() {
  const t = today();
  document.getElementById('tabs').innerHTML = TABS.map(tab => {
    const done = tab.type === 'log' && db[tab.key].some(e => e.date === t);
    return `<button data-tab="${tab.key}" class="${tab.key === current ? 'active' : ''} ${done ? 'done' : ''}">
      <span class="ic">${tab.ic}</span><span class="nm">${tab.name}</span></button>`;
  }).join('');
}

function render() {
  renderHeader();
  renderNav();
  const tab = TABS.find(t => t.key === current);
  document.getElementById('view').innerHTML = tab.type === 'log' ? logView(tab) : prayerView();
  if (current === 'morning' && !editingId) loadMR();
  if (!keepScroll) window.scrollTo(0, 0);
  keepScroll = false;
}

/* ---------- 晨興／讀經／生命讀經／書報 ---------- */
function logView(tab) {
  const list = sortDesc(db[tab.key]);
  const e = editingId ? list.find(x => x.id === editingId) : null;
  const last = list[0];
  const s = streak(tab.key);
  const isMR = tab.key === 'morning';
  const pv = e ? e.progress : (isMR ? mrText() : '');
  return `${isMR && !e ? mrCard() : ''}
  <div class="card">
    <h2>${e ? '編輯紀錄' : tab.name + '打卡'} ${s ? `<span class="streak">連續 ${s} 天</span>` : ''}</h2>
    <form id="logForm">
      <label class="f">日期</label>
      <input type="date" name="date" value="${e ? e.date : today()}" required>
      <label class="f">進度${!e && last ? `<span class="hint">　上次：${esc(last.progress)}</span>` : ''}</label>
      <input type="text" name="progress" value="${esc(pv)}" placeholder="例：創世記 1-3 章" required>
      <label class="f">摸著的話</label>
      <textarea name="word" placeholder="今天摸著的話…">${esc(e ? e.word : '')}</textarea>
      <button class="btn" type="submit">${e ? '儲存修改' : '打卡'}</button>
      ${e ? '<button class="btn ghost" type="button" data-act="cancel">取消</button>' : ''}
    </form>
  </div>
  <div class="card">
    <h2>紀錄 <span class="hint">共 ${list.length} 筆</span></h2>
    ${list.length ? list.map(x => `
      <div class="entry">
        <div class="meta"><span>${fmtDate(x.date)}</span>
          <span class="acts"><button data-act="edit" data-id="${x.id}">編輯</button><button class="del" data-act="del" data-id="${x.id}">刪除</button></span></div>
        <div class="prog">${esc(x.progress)}</div>
        ${x.word ? `<div class="word">${esc(x.word)}</div>` : ''}
      </div>`).join('') : '<div class="empty">還沒有紀錄</div>'}
  </div>`;
}

/* ---------- 為人禱告 ---------- */
function prayerView() {
  const all = sortDesc(db.prayer);
  const e = editingId ? all.find(x => x.id === editingId) : null;
  const list = all.filter(x => prayerFilter === 'all' || (prayerFilter === 'ok' ? x.answered : !x.answered));
  return `
  <div class="card">
    <h2>${e ? '編輯禱告' : '新增禱告'}</h2>
    <form id="prayerForm">
      <div class="row">
        <div><label class="f">日期</label><input type="date" name="date" value="${e ? e.date : today()}" required></div>
        <div><label class="f">誰</label><input type="text" name="who" value="${esc(e ? e.who : '')}" placeholder="名字" required></div>
      </div>
      <label class="f">內容</label>
      <textarea name="content" placeholder="為他/她禱告的內容…" required>${esc(e ? e.content : '')}</textarea>
      <label class="f">結果</label>
      <textarea name="result" placeholder="神的答應、後續情形（可之後再補）">${esc(e ? e.result : '')}</textarea>
      <label class="f"><input type="checkbox" name="answered" ${e && e.answered ? 'checked' : ''}> 已蒙應允</label>
      <button class="btn" type="submit">${e ? '儲存修改' : '新增'}</button>
      ${e ? '<button class="btn ghost" type="button" data-act="cancel">取消</button>' : ''}
    </form>
  </div>
  <div class="card">
    <div class="filters">
      ${[['all', '全部'], ['wait', '代禱中'], ['ok', '已應允']].map(([k, n]) =>
        `<button data-filter="${k}" class="${prayerFilter === k ? 'on' : ''}">${n}</button>`).join('')}
    </div>
    ${list.length ? list.map(x => `
      <div class="entry">
        <div class="meta"><span>${fmtDate(x.date)}　<span class="tag ${x.answered ? 'ok' : ''}">${x.answered ? '已應允' : '代禱中'}</span></span>
          <span class="acts"><button data-act="edit" data-id="${x.id}">編輯</button><button class="del" data-act="del" data-id="${x.id}">刪除</button></span></div>
        <div class="prog">${esc(x.who)}</div>
        <div class="lbl">內容</div><div class="word">${esc(x.content)}</div>
        ${x.result ? `<div class="lbl">結果</div><div class="word">${esc(x.result)}</div>` : ''}
      </div>`).join('') : '<div class="empty">沒有資料</div>'}
  </div>`;
}

/* ---------- 事件 ---------- */
document.getElementById('tabs').addEventListener('click', ev => {
  const b = ev.target.closest('button[data-tab]');
  if (!b) return;
  current = b.dataset.tab; editingId = null;
  localStorage.setItem(STORE + '-tab', current);
  render();
});

document.getElementById('view').addEventListener('submit', ev => {
  ev.preventDefault();
  const f = Object.fromEntries(new FormData(ev.target));
  if (ev.target.id === 'mrForm') {
    mrOpt.expand = false;
    db.mr = { series: f.series.trim(), week: Math.max(1, parseInt(f.week) || 1), day: parseInt(f.day) || 1 };
    save(); render(); toast('進度已更新');
    return;
  }
  const list = db[current];
  let rec;
  if (current === 'prayer') {
    rec = { date: f.date, who: f.who.trim(), content: f.content.trim(), result: (f.result || '').trim(), answered: !!f.answered };
  } else {
    rec = { date: f.date, progress: f.progress.trim(), word: (f.word || '').trim() };
  }
  if (editingId) {
    Object.assign(list.find(x => x.id === editingId), rec);
    toast('已儲存');
  } else {
    list.push({ id: uid(), ...rec });
    if (current === 'morning' && rec.progress === mrText()) mrStep(1);
    toast(current === 'prayer' ? '已新增' : '打卡成功 ✓');
  }
  editingId = null; save(); render();
});

document.getElementById('view').addEventListener('click', ev => {
  const fb = ev.target.closest('button[data-filter]');
  if (fb) { prayerFilter = fb.dataset.filter; render(); return; }
  const b = ev.target.closest('button[data-act]');
  if (!b) return;
  const { act, id } = b.dataset;
  if (act === 'mr-prev' || act === 'mr-next') { mrStep(act === 'mr-next' ? 1 : -1); mrOpt.expand = false; save(); keepScroll = true; render(); return; }
  if (act.startsWith('mr-')) {
    if (act === 'mr-day') mrOpt.outline = false;
    if (act === 'mr-outline') mrOpt.outline = true;
    if (act === 'mr-zh') mrOpt.lang = 'zh';
    if (act === 'mr-en') mrOpt.lang = 'en';
    if (act === 'mr-expand') mrOpt.expand = !mrOpt.expand;
    keepScroll = true; render(); return;
  }
  if (act === 'edit') { editingId = id; render(); }
  if (act === 'cancel') { editingId = null; render(); }
  if (act === 'del' && confirm('確定刪除這筆紀錄？')) {
    db[current] = db[current].filter(x => x.id !== id);
    if (editingId === id) editingId = null;
    save(); render();
  }
});

/* ---------- 備份 ---------- */
document.getElementById('menuBtn').onclick = () => document.getElementById('menu').showModal();
document.getElementById('exportBtn').onclick = () => {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ariel-打卡備份-${today()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};
document.getElementById('importFile').onchange = async ev => {
  const file = ev.target.files[0];
  if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!TABS.every(t => Array.isArray(d[t.key]))) throw 0;
    withDefaults(d);
    if (!confirm('匯入會覆蓋目前所有資料，確定？')) return;
    db = d; save(); editingId = null;
    document.getElementById('menu').close();
    render(); toast('匯入完成');
  } catch (e) { alert('檔案格式不正確'); }
  ev.target.value = '';
};

render();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

document.getElementById('view').addEventListener('toggle', ev => {
  if (ev.target.classList && ev.target.classList.contains('mr-set') && ev.target.open) loadSeriesList();
}, true);
