/* ================= 設定 ================= */
const SVG = {
  today: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>',
  morning: '<svg viewBox="0 0 24 24"><path d="M3 18h18M6 18a6 6 0 0 1 12 0M12 4v3M4.9 8.9l2.1 2.1M19.1 8.9 17 11M2 14h2M20 14h2"/></svg>',
  bible: '<svg viewBox="0 0 24 24"><path d="M12 6.5C10 5 7 4.5 3 5v13c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5zM12 6.5v13"/></svg>',
  lifestudy: '<svg viewBox="0 0 24 24"><path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6.5A2.5 2.5 0 0 1 4 18.5v-13A2.5 2.5 0 0 1 6.5 3zM4 18.5A2.5 2.5 0 0 1 6.5 16H18M11 7v6M8.5 9.5h5"/></svg>',
  books: '<svg viewBox="0 0 24 24"><path d="M4 4h4v16H4zM9 4h4v16H9zM14.5 5.2l3.8-1 3.9 14.6-3.8 1z"/></svg>',
  prayer: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.3-8.7-8.6C2.1 8.3 4.1 5 7.3 5c2 0 3.4 1.1 4.7 2.8C13.3 6.1 14.7 5 16.7 5c3.2 0 5.2 3.3 4 6.4C19 15.7 12 20 12 20z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
};
const LOGS = [
  { key: 'morning',   name: '晨興',     ph: '' },
  { key: 'bible',     name: '讀經',     ph: '例：創世記 1-3 章', url: 'https://recoveryversion.com.tw/', urlName: '恢復本聖經' },
  { key: 'lifestudy', name: '生命讀經', ph: '例：創世記生命讀經 第 5 篇', url: 'https://line.twgbr.org/life-study/', urlName: '生命讀經網站' },
  { key: 'books',     name: '書報',     ph: '例：○○○ 第 2 章' },
];
const TABS = [{ key: 'today', name: '今日' }, ...LOGS, { key: 'prayer', name: '代禱' }];
const STORE = 'ariel-checkin-v1';
const MR_URL = 'https://blog.udn.com/mobile/ymch130';
const DAYS = ['一', '二', '三', '四', '五', '六'];

/* ================= 資料 ================= */
let db = load();
let current = localStorage.getItem(STORE + '-tab') || 'today';
if (!TABS.some(t => t.key === current)) current = 'today';
let editing = null;            // { key, id }
let prayerFilter = 'wait';
let mrOpt = { outline: false, lang: 'zh', expand: false };
let mrSeriesList = null;
let keepScroll = false;
let mrOff = 0;   // 晨興檢視：與今天相差幾天

function load() {
  try { const d = JSON.parse(localStorage.getItem(STORE)); if (d) return withDefaults(d); } catch (e) {}
  return withDefaults({ morning: [], bible: [], lifestudy: [], books: [], prayer: [] });
}
function withDefaults(d) {
  d.mr = Object.assign({ series: '', week: 1 }, d.mr);
  if (!d.mr.anchor) d.mr.anchor = ymd(mondayOf(new Date()));
  delete d.mr.day;
  if (!Array.isArray(d.prayLog)) d.prayLog = [];
  return d;
}
function save() { localStorage.setItem(STORE, JSON.stringify(db)); }

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function pad(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
const today = () => ymd(new Date());
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = s => { const [y, m, d] = s.split('-'); return `${+m}/${+d}（${'日一二三四五六'[new Date(y, m - 1, d).getDay()]}）`; };
const sortDesc = arr => arr.slice().sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
const todayEntry = key => sortDesc(db[key]).find(e => e.date === today());
const lastEntry = key => sortDesc(db[key])[0];

function streak(key) {
  const days = new Set(db[key].map(e => e.date));
  const d = new Date();
  if (!days.has(ymd(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(ymd(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/* 晨興進度 */
function mondayOf(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
function parseYmd(s) { const [y, m, d] = s.split('-'); return new Date(y, m - 1, d); }
// 某一天對應的晨興進度：週一~週六 → 1~6，主日 → 0（綱目）
function mrAt(date) {
  const m = db.mr;
  const weeks = Math.round((mondayOf(date) - parseYmd(m.anchor)) / (7 * 864e5));
  return { week: Math.max(1, m.week + weeks), day: date.getDay() };
}
const dayName = d => d === 0 ? '主日' : '週' + DAYS[d - 1];
function mrText(date = new Date()) {
  const { week, day } = mrAt(date);
  return `${db.mr.series ? db.mr.series + ' ' : ''}第${week}週 ${dayName(day)}`;
}
function mrViewDate() { const d = new Date(); d.setDate(d.getDate() + mrOff); return d; }

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 1600);
}

/* ================= 畫面 ================= */
function render() {
  const d = new Date();
  document.getElementById('today').textContent = `${d.getMonth() + 1} 月 ${d.getDate()} 日 · 星期${'日一二三四五六'[d.getDay()]}`;
  document.getElementById('tabs').innerHTML = TABS.map(t => {
    const done = LOGS.some(l => l.key === t.key) && todayEntry(t.key);
    return `<button data-tab="${t.key}" class="${t.key === current ? 'active' : ''} ${done ? 'done' : ''}">
      <span class="ic">${SVG[t.key]}</span><span>${t.name}</span></button>`;
  }).join('');
  const v = document.getElementById('view');
  v.innerHTML = current === 'today' ? todayView() : current === 'prayer' ? prayerView() : detailView(current);
  if (document.getElementById('mrBody')) loadMR();
  if (!keepScroll) window.scrollTo(0, 0);
  keepScroll = false;
}

/* ---------- 今日 ---------- */
const PILLS = () => [...LOGS.map(l => ({ key: l.key, name: l.name, on: !!todayEntry(l.key) })),
  { key: 'pray', name: '代禱', on: db.prayLog.includes(today()) }];

function todayView() {
  const pills = PILLS();
  const done = pills.filter(p => p.on).length;
  const d = new Date();
  const en = `${d.toLocaleString('en-US', { month: 'short' })} ${d.getDate()} · ${d.toLocaleString('en-US', { weekday: 'short' })}`;
  const waiting = sortDesc(db.prayer).filter(p => !p.answered);
  return `
  <section class="card hero">
    <div class="hero-top"><h2>今日</h2><span class="script-date">${en}</span></div>
    <div class="pills">
      ${pills.map(p => `<button class="pill ${p.on ? 'on' : ''}" data-act="toggle" data-key="${p.key}"><i>${SVG.check}</i>${p.name}</button>`).join('')}
    </div>
    <div class="count">${done}/${pills.length}</div>
  </section>
  ${LOGS.map(taskCard).join('')}
  <section class="card task">
    <div class="task-h">
      <span class="task-ic">${SVG.prayer}</span>
      <div class="task-t">為人禱告<div class="task-sub">代禱中 ${waiting.length} 位</div></div>
      <button class="chip" data-tab-go="prayer">＋ 新增</button>
      <span class="status ${db.prayLog.includes(today()) ? 'ok' : ''}">${db.prayLog.includes(today()) ? SVG.check : ''}</span>
    </div>
    ${waiting.length ? `<div class="names">${waiting.slice(0, 12).map(p => `<button class="name" data-tab-go="prayer">${esc(p.who)}</button>`).join('')}</div>`
      : '<div class="muted small">目前沒有代禱中的人</div>'}
  </section>`;
}

function taskCard(l) {
  const e = todayEntry(l.key);
  const isEdit = editing && editing.key === l.key && e && editing.id === e.id;
  const isMR = l.key === 'morning';
  const sub = e && !isEdit ? '今日已完成'
    : isMR ? `晨興聖言 · ${esc(db.mr.series || '最新系列')}`
    : (lastEntry(l.key) ? '上次：' + esc(lastEntry(l.key).progress) : '尚未有紀錄');
  const s = streak(l.key);
  let body;
  if (e && !isEdit) {
    body = `<div class="done-box">
      <div class="prog">${esc(e.progress) || '（未填進度）'}</div>
      ${e.word ? `<div class="word">${esc(e.word)}</div>` : '<div class="muted small">可按「修改」補上摸著的話</div>'}
      <button class="link-btn" data-act="edit" data-key="${l.key}" data-id="${e.id}">修改</button>
    </div>`;
  } else {
    const pv = isEdit ? e.progress : isMR ? mrText() : '';
    body = `<form data-form="log" data-key="${l.key}" ${isEdit ? `data-id="${e.id}"` : ''}>
      <input type="hidden" name="date" value="${isEdit ? e.date : today()}">
      ${isMR && !isEdit ? `<input type="hidden" name="progress" value="${esc(pv)}">`
        : `<input type="text" name="progress" value="${esc(pv)}" placeholder="${l.ph || '進度'}">`}
      <textarea name="word" rows="2" placeholder="摸著的話（可留空）">${esc(isEdit ? e.word : '')}</textarea>
      <div class="btns">
        ${isEdit ? '<button class="btn ghost" type="button" data-act="cancel">取消</button>' : ''}
        <button class="btn" type="submit">${isEdit ? '儲存' : '打卡'}</button>
      </div>
    </form>`;
  }
  return `
  <section class="card task ${e ? 'is-done' : ''}">
    <div class="task-h">
      <span class="task-ic">${SVG[l.key]}</span>
      <div class="task-t">${l.name}${s ? `<span class="streak">連續 ${s} 天</span>` : ''}<div class="task-sub">${sub}</div></div>
      ${l.url ? `<a class="chip" href="${l.url}" target="_blank" rel="noopener">閱讀 ›</a>` : ''}
      <span class="status">${e ? SVG.check : ''}</span>
    </div>
    ${isMR ? mrBar() : ''}
    ${isMR && !e ? mrReader() : ''}
    ${body}
  </section>`;
}

/* ---------- 晨興聖言閱讀 ---------- */
function mrReader() {
  return `
  <div class="reader">
    <div class="seg-row">
      <span class="seg"><button data-act="mr-day" class="${!mrOpt.outline ? 'on' : ''}">本日</button><button data-act="mr-outline" class="${mrOpt.outline ? 'on' : ''}">綱目</button></span>
      <span class="seg"><button data-act="mr-zh" class="${mrOpt.lang === 'zh' ? 'on' : ''}">中</button><button data-act="mr-en" class="${mrOpt.lang === 'en' ? 'on' : ''}">EN</button></span>
      <a class="seg-link" id="mrLink" href="${MR_URL}" target="_blank" rel="noopener">原文</a>
    </div>
    <div id="mrBody" class="mr-body ${mrOpt.expand ? 'open' : ''}"><div class="muted small center">載入中…</div></div>
    <button class="more" data-act="mr-expand" id="mrMore" hidden>${mrOpt.expand ? '收合' : '閱讀全文'}</button>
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
  const m = db.mr;
  const at = mrAt(mrViewDate());
  const d = mrOpt.outline ? 0 : at.day;
  const key = `${m.series}|${at.week}|${d}`;
  const cache = JSON.parse(localStorage.getItem(STORE + '-mr') || '{}');
  const show = data => {
    if (!document.body.contains(body)) return;
    const lines = mrOpt.lang === 'en' && data.en && data.en.length ? data.en : data.zh;
    body.innerHTML = mrParas(lines);
    document.getElementById('mrLink').href = data.url;
    document.getElementById('mrMore').hidden = body.scrollHeight <= body.clientHeight + 4 && !mrOpt.expand;
  };
  if (cache[key]) return show(cache[key]);
  try {
    const r = await fetch(`api/mr?series=${encodeURIComponent(m.series)}&w=${at.week}&d=${d}`);
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || '讀取失敗');
    const keys = Object.keys(cache); if (keys.length > 40) delete cache[keys[0]];
    cache[key] = data; localStorage.setItem(STORE + '-mr', JSON.stringify(cache));
    show(data);
  } catch (e) {
    if (document.body.contains(body)) body.innerHTML = `<div class="muted small center">${esc(navigator.onLine ? e.message : '離線中，無法載入')}</div>`;
  }
}

async function loadSeriesList() {
  if (mrSeriesList) return;
  try {
    mrSeriesList = (await (await fetch('api/mr?list=1')).json()).series || [];
    const sel = document.getElementById('seriesSel');
    if (sel) sel.innerHTML = seriesOptions();
  } catch (e) {}
}

/* ---------- 細項分頁 ---------- */
function detailView(key) {
  const l = LOGS.find(x => x.key === key);
  const list = sortDesc(db[key]);
  const s = streak(key);
  const month = today().slice(0, 7);
  const monthDays = new Set(list.filter(e => e.date.startsWith(month)).map(e => e.date)).size;
  const ed = editing && editing.key === key ? list.find(x => x.id === editing.id) : null;
  return `
  <h2 class="page-t">${l.name}${l.url ? `<a class="chip page-link" href="${l.url}" target="_blank" rel="noopener">${l.urlName} ›</a>` : ''}</h2>
  <section class="stats">
    <div><b>${s}</b><span>連續天數</span></div>
    <div><b>${monthDays}</b><span>本月天數</span></div>
    <div><b>${list.length}</b><span>總筆數</span></div>
  </section>
  ${key === 'morning' ? mrSettings() : ''}
  ${ed ? `<section class="card">${entryForm(l, ed)}</section>` : `
  <details class="card fold">
    <summary>補打卡（其他日期）</summary>
    ${entryForm(l, null)}
  </details>`}
  <section class="card">
    <div class="card-t">紀錄</div>
    ${list.length ? list.map(x => `
      <div class="entry">
        <div class="meta"><span>${fmtDate(x.date)}</span>
          <span class="acts"><button data-act="edit" data-key="${key}" data-id="${x.id}">編輯</button><button class="del" data-act="del" data-key="${key}" data-id="${x.id}">刪除</button></span></div>
        <div class="prog">${esc(x.progress) || '（未填進度）'}</div>
        ${x.word ? `<div class="word">${esc(x.word)}</div>` : ''}
      </div>`).join('') : '<div class="muted small center pad">還沒有紀錄</div>'}
  </section>`;
}

function entryForm(l, e) {
  return `<form data-form="log" data-key="${l.key}" ${e ? `data-id="${e.id}"` : ''} data-detail="1">
    <label class="f">日期</label>
    <input type="date" name="date" value="${e ? e.date : today()}" required>
    <label class="f">進度</label>
    <input type="text" name="progress" value="${esc(e ? e.progress : l.key === 'morning' ? mrText() : '')}" placeholder="${l.ph || '進度'}">
    <label class="f">摸著的話</label>
    <textarea name="word" rows="3">${esc(e ? e.word : '')}</textarea>
    <div class="btns">
      ${e ? '<button class="btn ghost" type="button" data-act="cancel">取消</button>' : ''}
      <button class="btn" type="submit">${e ? '儲存' : '打卡'}</button>
    </div>
  </form>`;
}

function seriesOptions() {
  const cur = db.mr.series;
  const list = [...new Set([...(mrSeriesList || []), ...(cur ? [cur] : [])])];
  return `<option value="">最新系列（自動）</option>` + list.map(x => `<option value="${esc(x)}" ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('');
}
function mrSetForm() {
  const m = db.mr;
  return `
    <details class="fold-in mr-set">
      <summary>設定進度</summary>
      <form id="mrForm">
        <label class="f">系列</label>
        <select name="series" id="seriesSel">${seriesOptions()}</select>
        <label class="f">這週讀第幾週</label>
        <input type="number" name="week" min="1" max="99" value="${mrAt(new Date()).week}" inputmode="numeric" required>
        <p class="muted small">每天自動對應今天週幾，每週一自動進到下一週。</p>
        <div class="btns"><button class="btn" type="submit">儲存進度</button></div>
      </form>
    </details>`;
}
function mrBar() {
  const v = mrViewDate();
  const at = mrAt(v);
  const label = mrOff === 0 ? '今天' : `${v.getMonth() + 1}/${v.getDate()}`;
  return `
  <div class="mr-bar">
    <button class="step sm" data-act="mr-prev" aria-label="前一天">‹</button>
    <div class="mr-bar-t"><small>${label}</small>第${at.week}週 · ${dayName(at.day)}</div>
    <button class="step sm" data-act="mr-next" aria-label="後一天">›</button>
  </div>
  ${mrOff ? '<button class="more ghost" data-act="mr-today">回到今天</button>' : ''}
  ${mrSetForm()}`;
}

function mrSettings() {
  const at = mrAt(new Date());
  return `
  <section class="card">
    <div class="card-t">晨興聖言進度</div>
    <div class="mr-now">
      <button class="step" data-act="wk-prev" aria-label="上一週">‹</button>
      <div><div class="muted small">${esc(db.mr.series || '最新系列')}</div><div class="mr-val">本週：第${at.week}週</div><div class="muted small">今天 ${dayName(at.day)}</div></div>
      <button class="step" data-act="wk-next" aria-label="下一週">›</button>
    </div>
    ${mrSetForm()}
  </section>`;
}

/* ---------- 代禱 ---------- */
function prayerView() {
  const all = sortDesc(db.prayer);
  const e = editing && editing.key === 'prayer' ? all.find(x => x.id === editing.id) : null;
  const list = all.filter(x => prayerFilter === 'all' || (prayerFilter === 'ok' ? x.answered : !x.answered));
  const cnt = { wait: all.filter(x => !x.answered).length, ok: all.filter(x => x.answered).length, all: all.length };
  const form = `
    <form data-form="prayer" ${e ? `data-id="${e.id}"` : ''}>
      <div class="row">
        <div><label class="f">誰</label><input type="text" name="who" value="${esc(e ? e.who : '')}" placeholder="名字" required></div>
        <div><label class="f">日期</label><input type="date" name="date" value="${e ? e.date : today()}" required></div>
      </div>
      <label class="f">內容</label>
      <textarea name="content" rows="3" placeholder="為他禱告的內容" required>${esc(e ? e.content : '')}</textarea>
      <label class="f">結果</label>
      <textarea name="result" rows="2" placeholder="神的答應、後續情形（可之後再補）">${esc(e ? e.result : '')}</textarea>
      <label class="check"><input type="checkbox" name="answered" ${e && e.answered ? 'checked' : ''}> 已蒙應允</label>
      <div class="btns">
        ${e ? '<button class="btn ghost" type="button" data-act="cancel">取消</button>' : ''}
        <button class="btn" type="submit">${e ? '儲存' : '新增'}</button>
      </div>
    </form>`;
  return `
  <h2 class="page-t">為人禱告</h2>
  ${e ? `<section class="card">${form}</section>` : `<details class="card fold" ${all.length ? '' : 'open'}><summary>＋ 新增代禱</summary>${form}</details>`}
  <div class="filters">
    ${[['wait', '代禱中'], ['ok', '已應允'], ['all', '全部']].map(([k, n]) =>
      `<button data-filter="${k}" class="${prayerFilter === k ? 'on' : ''}">${n} ${cnt[k]}</button>`).join('')}
  </div>
  <section class="card">
    ${list.length ? list.map(x => `
      <div class="entry">
        <div class="meta"><span>${fmtDate(x.date)}<span class="tag ${x.answered ? 'ok' : ''}">${x.answered ? '已應允' : '代禱中'}</span></span>
          <span class="acts"><button data-act="edit" data-key="prayer" data-id="${x.id}">編輯</button><button class="del" data-act="del" data-key="prayer" data-id="${x.id}">刪除</button></span></div>
        <div class="prog">${esc(x.who)}</div>
        <div class="word">${esc(x.content)}</div>
        ${x.result ? `<div class="lbl">結果</div><div class="word res">${esc(x.result)}</div>` : ''}
      </div>`).join('') : '<div class="muted small center pad">沒有資料</div>'}
  </section>`;
}

/* 一鍵打卡 */
function togglePill(key) {
  const t = today();
  if (key === 'pray') {
    db.prayLog = db.prayLog.includes(t) ? db.prayLog.filter(x => x !== t) : [...db.prayLog, t];
    save(); return;
  }
  const e = todayEntry(key);
  if (e) {
    if (e.word && !confirm('今天的打卡有寫摸著的話，取消打卡會一併刪除，確定？')) return;
    db[key] = db[key].filter(x => x.id !== e.id);
  } else {
    const progress = key === 'morning' ? mrText() : '';
    db[key].push({ id: uid(), date: t, progress, word: '' });
    toast('打卡完成');
  }
  save();
}

/* ================= 事件 ================= */
function go(tab) {
  current = tab; editing = null; mrOff = 0;
  localStorage.setItem(STORE + '-tab', current);
  render();
}
document.getElementById('tabs').addEventListener('click', ev => {
  const b = ev.target.closest('button[data-tab]');
  if (b) go(b.dataset.tab);
});

const view = document.getElementById('view');

view.addEventListener('submit', ev => {
  ev.preventDefault();
  const form = ev.target;
  const f = Object.fromEntries(new FormData(form));
  if (form.id === 'mrForm') {
    db.mr = { series: (f.series || '').trim(), week: Math.max(1, parseInt(f.week) || 1), anchor: ymd(mondayOf(new Date())) };
    mrOff = 0;
    save(); keepScroll = true; render(); toast('進度已更新');
    return;
  }
  const key = form.dataset.form === 'prayer' ? 'prayer' : form.dataset.key;
  const id = form.dataset.id;
  const rec = key === 'prayer'
    ? { date: f.date, who: f.who.trim(), content: f.content.trim(), result: (f.result || '').trim(), answered: !!f.answered }
    : { date: f.date, progress: f.progress.trim(), word: (f.word || '').trim() };
  if (id) {
    Object.assign(db[key].find(x => x.id === id), rec);
    toast('已儲存');
  } else {
    db[key].push({ id: uid(), ...rec });
    toast(key === 'prayer' ? '已新增' : '打卡完成');
  }
  editing = null; save(); keepScroll = true; render();
});

view.addEventListener('click', ev => {
  const g = ev.target.closest('[data-tab-go]');
  if (g) return go(g.dataset.tabGo);
  const fb = ev.target.closest('button[data-filter]');
  if (fb) { prayerFilter = fb.dataset.filter; keepScroll = true; return render(); }
  const b = ev.target.closest('button[data-act]');
  if (!b) return;
  const { act, id, key } = b.dataset;
  if (act === 'mr-prev' || act === 'mr-next' || act === 'mr-today') {
    mrOff = act === 'mr-today' ? 0 : mrOff + (act === 'mr-next' ? 1 : -1);
    mrOpt.expand = false; keepScroll = true; return render();
  }
  if (act === 'wk-prev' || act === 'wk-next') {
    db.mr.week = Math.max(1, db.mr.week + (act === 'wk-next' ? 1 : -1));
    save(); keepScroll = true; return render();
  }
  if (act.startsWith('mr-')) {
    if (act === 'mr-day') mrOpt.outline = false;
    if (act === 'mr-outline') mrOpt.outline = true;
    if (act === 'mr-zh') mrOpt.lang = 'zh';
    if (act === 'mr-en') mrOpt.lang = 'en';
    if (act === 'mr-expand') mrOpt.expand = !mrOpt.expand;
    keepScroll = true; return render();
  }
  if (act === 'toggle') { togglePill(key); keepScroll = true; return render(); }
  if (act === 'edit') { editing = { key, id }; keepScroll = current === 'today'; render(); }
  if (act === 'cancel') { editing = null; keepScroll = true; render(); }
  if (act === 'del' && confirm('確定刪除這筆紀錄？')) {
    db[key] = db[key].filter(x => x.id !== id);
    editing = null; save(); keepScroll = true; render();
  }
});

view.addEventListener('toggle', ev => {
  if (ev.target.classList && ev.target.classList.contains('mr-set') && ev.target.open) loadSeriesList();
}, true);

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
    if (![...LOGS.map(l => l.key), 'prayer'].every(k => Array.isArray(d[k]))) throw 0;
    if (!confirm('匯入會覆蓋目前所有資料，確定？')) return;
    db = withDefaults(d); save(); editing = null;
    document.getElementById('menu').close();
    render(); toast('匯入完成');
  } catch (e) { alert('檔案格式不正確'); }
  ev.target.value = '';
};

render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
