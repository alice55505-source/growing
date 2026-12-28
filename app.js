const PCATS_DEF = ['自己', '家人', '朋友', '聖徒', '小羊', '召會', '全台'];
// 語音辨識：iPhone 一定要在手指按下的當下同步 start()，不能排隊延後（延後就不算使用者操作，會靜靜失敗）
let srAct = null;
function srRun(r) {
  const old = srAct; srAct = r;
  if (old && old !== r) { try { old.abort(); } catch (e) {} }
  r.addEventListener('end', () => { if (srAct === r) srAct = null; });
  const go = n => { if (srAct !== r) return; try { r.start(); } catch (e) { if (n < 4) setTimeout(() => go(n + 1), 200); else { srAct = null; if (r.onend) r.onend(); } } };
  go(0);
}
function srStop(r) { if (srAct === r) srAct = null; try { r.stop(); } catch (e) {} }   // 放開：用 stop（iPhone 上 abort 之後常常開不了下一次）
// iPhone 專用：整個 App 只開一個連續辨識，第一次按下時啟動，之後一直開著（放開後 20 秒沒再按才關）。
// 每次按住只收「按下之後」的字。iPhone 停掉再開常常靜靜失敗，所以盡量不停、不重開。
const srIOS = (() => {
  const SR0 = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR0 || !(/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))) return null;
  let r = null, sink = null, base = 0, len = 0, idle = 0;
  function make() {
    const x = r = new SR0(); x.lang = 'zh-TW'; x.continuous = true; x.interimResults = true; x.maxAlternatives = 1; len = 0;
    x.onresult = ev => { if (x !== r) return; len = ev.results.length; if (!sink) return;
      let t = ''; for (let i = base; i < ev.results.length; i++) t += ev.results[i][0].transcript; sink(t.trim()); };
    x.onerror = ev => { if (x !== r) return; if (/not-allowed/.test(ev.error)) toast('請允許使用麥克風'); else if (!/^(aborted|no-speech)$/.test(ev.error)) toast('語音錯誤：' + ev.error); };
    x.onend = () => { if (x === r) r = null; };
  }
  return {
    begin(fn) { clearTimeout(idle); sink = fn;
      if (r) { base = len; return; }   // 還開著：從現在開始收
      make(); base = 0; try { r.start(); } catch (e) { r = null; toast('語音無法啟動，請再按一次'); } },
    end() { sink = null; clearTimeout(idle); idle = setTimeout(() => { if (!sink && r) { const x = r; r = null; try { x.stop(); } catch (e) {} } }, 20000); },
    off() { sink = null; clearTimeout(idle); if (r) { const x = r; r = null; try { x.abort(); } catch (e) {} } }
  };
})();
document.addEventListener('visibilitychange', () => { if (document.hidden && srIOS) srIOS.off(); });
const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
let bip = null;
const VAPID_PUB = 'BCpU8i1kxhtpb2xN81FEUIjFA-J5XHoZ3Mq6XMqyZ6Vf4TzPkJkwjur5H075NrsDgbOuPWoWIGtRFQGwjJoqGXo';
const SHR = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/></svg>';
const BELL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
let pushLast = '', pushT = 0, syncApplying = false;
// 小組（var：開頭 render() 就會用到）
var grpT = 0, grpSel = '', grpData = {}, grpAdminOpen = false, grpPgOpen = {}, grpOpen = {};
var GCOL = ['#4f7fae', '#5b9a6a', '#c08a3e', '#8a6bb8', '#c0607a', '#3f9292'];
var GPUB = [['chk', '今日打卡'], ['streak', '連續天數'], ['co', '閱讀進度（讀經、生命讀經、書報）'], ['mo', '摸著'], ['ph', '申言稿'], ['inv', '組員也可以邀請新成員（不勾＝只有房主能邀請）']];
/* ================= 設定 ================= */
const SVG = {
  today: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>',
  morning: '<svg viewBox="0 0 24 24"><path d="M3 18h18M6 18a6 6 0 0 1 12 0M12 4v3M4.9 8.9l2.1 2.1M19.1 8.9 17 11M2 14h2M20 14h2"/></svg>',
  bible: '<svg viewBox="0 0 24 24"><path d="M12 6.5C10 5 7 4.5 3 5v13c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5zM12 6.5v13"/></svg>',
  lifestudy: '<svg viewBox="0 0 24 24"><path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6.5A2.5 2.5 0 0 1 4 18.5v-13A2.5 2.5 0 0 1 6.5 3zM4 18.5A2.5 2.5 0 0 1 6.5 16H18M11 7v6M8.5 9.5h5"/></svg>',
  books: '<svg viewBox="0 0 24 24"><path d="M4 4h4v16H4zM9 4h4v16H9zM14.5 5.2l3.8-1 3.9 14.6-3.8 1z"/></svg>',
  prayer: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.3-8.7-8.6C2.1 8.3 4.1 5 7.3 5c2 0 3.4 1.1 4.7 2.8C13.3 6.1 14.7 5 16.7 5c3.2 0 5.2 3.3 4 6.4C19 15.7 12 20 12 20z"/></svg>',
  notebook: '<svg viewBox="0 0 24 24"><path d="M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6zM6 3v18M9.5 3v18M12.5 8h4M12.5 11.5h4"/></svg>',
  land: '<svg viewBox="0 0 24 24"><path d="M3 19c3-5 6-7 9-7s6 2 9 7M12 12V5M12 7c0-2 1.5-3 3.5-3-.2 2-1.5 3-3.5 3zM12 9c0-1.6-1.2-2.6-3-2.7.1 1.7 1.3 2.6 3 2.7z"/></svg>',
  speak: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4zM8 9h8M8 12h5"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  group: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3 19.5c.6-3.4 3-5.3 6-5.3s5.4 1.9 6 5.3"/><circle cx="16.8" cy="9" r="2.6"/><path d="M16.5 14.3c2.4.2 4 1.8 4.5 4.7"/></svg>',
};
const LOGS = [
  { key: 'morning',   name: '晨興',     ph: '' },
  { key: 'bible',     name: '讀經',     ph: '例：創世記 1-3 章', url: 'https://recoveryversion.com.tw/', urlName: '恢復本聖經' },
  { key: 'lifestudy', name: '生命讀經', ph: '例：創世記生命讀經 第 5 篇', url: 'https://line.twgbr.org/life-study/', urlName: '生命讀經網站' },
  { key: 'books',     name: '書報',     ph: '例：○○○ 第 2 章' },
];
const TABS = [{ key: 'today', name: '今日' }, { key: 'notebook', name: '簿本' }, { key: 'prayer', name: '代禱' }];
const STORE = 'ariel-checkin-v1';
const MR_URL = 'https://blog.udn.com/mobile/ymch130';
const DAYS = ['一', '二', '三', '四', '五', '六'];

/* ================= 資料 ================= */
let realDb = null;   // 導覽示範時暫存真正的資料
grpSel = localStorage.getItem(STORE + '-gsel') || ''; try { grpOpen = JSON.parse(localStorage.getItem(STORE + '-gopen') || '{}'); } catch (e) {}
let db = load();
let current = localStorage.getItem(STORE + '-tab') || 'today';
if (!tabsNow().some(t => t.key === current)) current = 'today';
let editing = null;            // { key, id }
let prayerFilter = 'wait';
// 代禱分類：週一自己…主日全台，每天輪一類
const pcats = () => (db.pcats && db.pcats.length ? db.pcats : PCATS_DEF);   // 代禱分類，可自己編輯
const dayCat = (d = new Date()) => pcats()[((d.getDay() + 6) % 7) % pcats().length];   // 週一起輪流
let pcEdit = false;    // 正在編輯分類
let prCat = null;      // 代禱頁目前看的分類（null＝全部）
let tdCat = null;      // 今日卡片暫時切換的分類
let prEdit = null;     // 編輯中的代禱事項 id
let mrOpt = { outline: false };
let mrSeriesList = null;
let keepScroll = false;
let mrOff = 0;   // 晨興檢視：與今天相差幾天
let nbSec = 'week';  // 簿本：week / land / prophecy
let nbWeek = 0;      // 簿本本週：與本週相差幾週
let adding = null;   // 簿本新增中的類別

function load() {
  try { const d = JSON.parse(localStorage.getItem(STORE)); if (d) return withDefaults(d); } catch (e) {}
  return withDefaults({ morning: [], bible: [], lifestudy: [], books: [], prayer: [] });
}
function withDefaults(d) {
  // 晨興預設：2026/12/14 那週＝第8週，之後每週＋1（舊資料改一次）
  d.mr = Object.assign({ series: '', week: 8, anchor: '2026-12-14' }, d.mr);
  if (!d.mr.def8) { d.mr.week = 8; d.mr.anchor = '2026-12-14'; d.mr.def8 = 1; }
  delete d.mr.day;
  for (const k of ['prayLog', 'land', 'prophecy', 'collect']) if (!Array.isArray(d[k])) d[k] = [];
  if (!d.prayDone || typeof d.prayDone !== 'object') d.prayDone = {};   // { 日期: [分類] }
  if (!Array.isArray(d.pcats) || !d.pcats.length) d.pcats = PCATS_DEF.slice();
  (d.prayer || []).forEach(x => { if (!x.cat) x.cat = d.pcats[0]; });
  if (!d.hl || typeof d.hl !== 'object') d.hl = {};
  if (!d.rnote || typeof d.rnote !== 'object') d.rnote = {};
  if (!d.fav || typeof d.fav !== 'object') d.fav = {};
  if (!d.yr || typeof d.yr !== 'object') d.yr = {};
  if (!d.bp || !d.bp.ot || !d.bp.ot.start) {
    // 舊格式（依讀到哪一章）→ 換算成開始日期
    const t = new Date(), back = n => { const x = new Date(t); x.setDate(x.getDate() - n); return ymd(x); };
    const ot = d.bp && d.bp.ot ? d.bp.ot.pos : 0, nt = d.bp && d.bp.nt ? d.bp.nt.pos - 929 : 0;
    d.bp = { ot: { start: back(Math.floor(ot * 365 / 929)) }, nt: { start: back(Math.floor(Math.max(0, nt) * 365 / 260)) },
      read: [...Array.from({ length: ot }, (_, i) => i), ...Array.from({ length: Math.max(0, nt) }, (_, i) => 929 + i)] };
  }
  // 新約／舊約改成「指標」：pos = 今天從哪一章開始，date = 這個 pos 是哪天定的
  for (const [k, from, len] of [['ot', 0, 929], ['nt', 929, 260]]) {
    const t = d.bp[k];
    if (t.pos == null || t.pos < from || t.pos > from + len) {
      const n = t.start ? ((Math.round((parseYmd(ymd(new Date())) - parseYmd(t.start)) / 864e5) % 365) + 365) % 365 : 0;
      t.pos = from + Math.ceil(n * len / 365); t.date = ymd(new Date());
    }
    delete t.start;
  }
  d.ls = Object.assign({ b: 1, m: 1, at: null }, d.ls);
  // 舊版依日期／每週自動往後 → 換成「讀到哪一篇」
  if (d.ls.start) { d.ls.m += 2 * Math.max(0, Math.floor((mondayOf(new Date()) - mondayOf(parseYmd(d.ls.start))) / 6048e5)); }
  if (d.ls.anchor) { d.ls.m += 2 * Math.max(0, Math.round((mondayOf(new Date()) - parseYmd(d.ls.anchor)) / 6048e5)); }
  delete d.ls.start; delete d.ls.anchor;
  if (!d.ls.titles) d.ls.titles = {};
  return d;
}
function save() { if (realDb) return; localStorage.setItem(STORE, JSON.stringify(db)); if (db.rem && Object.keys(db.rem).length) pushSyncSoon(); if (!syncApplying) syncDirty(); grpSoon(); }   // 導覽示範中不存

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
  let week = Math.max(1, m.week + weeks), series = mrSeries();
  // 往後翻超過這本的週數 → 接到下一本（系列順序、篇數來自伺服器，存在本機）
  const I = mrInfo(), L = I.list || [], W = I.weeks || {};
  for (let i = L.indexOf(series || L[0]); i > 0 && W[L[i]] && week > W[L[i]]; i--) { week -= W[L[i]]; series = L[i - 1]; }
  return { week, day: date.getDay(), series };
}
function mrInfo() { try { return JSON.parse(localStorage.getItem(STORE + '-mrinfo') || '{}'); } catch (e) { return {}; } }
const dayName = d => d === 0 ? '主日' : '週' + DAYS[d - 1];
function mrText(date = new Date()) {
  const { week, day, series: sr } = mrAt(date);
  return `${sr ? sr + ' ' : ''}第${week}週 ${dayName(day)}`;
}
// 實際在讀的系列：自己選的 > 自動模式記下的 > 空（伺服器給最新）
function mrSeries() { return db.mr.series || db.mr.cur || ''; }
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
  document.getElementById('tabs').innerHTML = tabsNow().map(t => {
    return `<button data-tab="${t.key}" class="${t.key === current ? 'active' : ''}">
      <span class="ic">${SVG[t.key]}</span><span>${t.name}</span></button>`;
  }).join('');
  const v = document.getElementById('view');
  v.innerHTML = current === 'today' ? todayView() : current === 'prayer' ? prayerView() : current === 'group' ? groupView() : notebookView();
  if (current === 'group') { grpLoad(); renderGrpSet(undefined, document.getElementById('grpEmpty')); }
  if (document.getElementById('mrBody')) loadMR();
  if (document.getElementById('landVerse')) loadLandVerse();
  if (!keepScroll) window.scrollTo(0, 0);
  keepScroll = false;
}

/* ---------- 今日 ---------- */
const PILLS = () => [...LOGS.map(l => ({ key: l.key, name: l.name, on: !!todayEntry(l.key) })), { key: 'pray', name: '代禱', on: db.prayLog.includes(today()) }];

function todayView() {
  const pills = PILLS();
  const done = pills.filter(p => p.on).length;
  const d = new Date();
  const en = `${d.toLocaleString('en-US', { month: 'short' })} ${d.getDate()} · ${d.toLocaleString('en-US', { weekday: 'short' })}`;
  return `
  <section class="card hero">
    <div class="hero-top"><h2>今日</h2><span class="script-date">${en}</span></div>
    <div class="pills">
      ${pills.map(p => `<span class="pill ${p.on ? 'on' : ''}"><button class="pill-ck" data-act="toggle" data-key="${p.key}" aria-label="${p.name}打卡"><i>${SVG.check}</i></button><button class="pill-go" data-act="pill-go" data-key="${p.key}">${p.name}</button></span>`).join('')}
    </div>
    <div class="count">${done}/${pills.length}</div>
  </section>
  ${LOGS.map(l => l.key === 'bible' ? bibleCard() : l.key === 'lifestudy' ? lifeCard() : l.key === 'books' ? bookCard() : taskCard(l)).join('')}
  ${prayCard()}
  ${landCard()}`;
}

function prayStreak() {
  const days = new Set(db.prayLog), d = new Date();
  if (!days.has(ymd(d))) d.setDate(d.getDate() - 1);
  let n = 0; while (days.has(ymd(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
const prayedToday = x => (x.pd || []).includes(today());
// 按一下愛心＝禱告一次（記下日期，可重複），愛心上顯示總次數；長按減一次
function prayItem(x, undo) {
  const t = today(); x.pd = x.pd || [];
  if (undo) { const i = x.pd.lastIndexOf(t); if (i < 0) return false; x.pd.splice(i, 1); if (!db.prayer.some(prayedToday)) db.prayLog = db.prayLog.filter(d => d !== t); }
  else { x.pd.push(t); if (!db.prayLog.includes(t)) db.prayLog.push(t); }
  save(); return true;
}
const prHeart = x => `<button class="pr-ht ${prayedToday(x) ? 'on' : ''}" data-act="pr-did" data-id="${x.id}" aria-label="禱告一次">${HEART}<b>${(x.pd || []).length || ''}</b></button>`;
function prayCard() {
  const c = tdCat || dayCat(), on = db.prayLog.includes(today()), s = prayStreak(), n = db.prayer.filter(prayedToday).length;
  const list = sortDesc(db.prayer).filter(x => x.cat === c && !x.arch);
  return `
  <section class="card task ${on ? 'is-done' : ''}" id="prayCard">
    <div class="task-h">
      <span class="task-ic">${SVG.prayer}</span>
      <div class="task-t">代禱${s ? `<span class="streak">連續 ${s} 天</span>` : ''}<div class="task-sub">今天：${dayCat()}${n ? `・已代禱 ${n} 項` : ''}</div></div>
      ${bell('pray')}<button class="status" data-act="toggle" data-key="pray" aria-label="打卡">${on ? SVG.check : ''}</button>
    </div>
    <div class="pc-row">${pcats().map(x => `<button class="pc ${x === c ? 'on' : ''} ${x === dayCat() ? 'today' : ''}" data-act="td-cat" data-v="${x}">${x}</button>`).join('')}</div>
    <div class="td-pr">${list.map(x => `<div class="td-pr-i ${prayedToday(x) ? 'ok' : ''}">${prHeart(x)}<span>${esc([x.who, x.content].filter(Boolean).join('：'))}</span></div>`).join('') || `<div class="muted small">「${c}」還沒有代禱事項，到代禱頁加入</div>`}</div>
  </section>`;
}

// 美地：今天記了至少一則就算打卡
function landCard() {
  const list = db.land.filter(e => e.date === today()).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const s = streak('land');
  return `
  <section class="card task" id="landCard">
    <div class="task-h">
      <span class="task-ic">${SVG.land}</span>
      <div class="task-t">美地${s ? `<span class="streak">連續 ${s} 天</span>` : ''}<div class="task-sub">${list.length ? `今天 ${list.length} 則` : '點美地球記下此刻的享受'}</div></div>
    </div>
    ${list.map(e => landEdit === e.id ? `
      <form data-form="landq" data-id="${e.id}" class="land-q td-land">
        <input type="text" name="time" value="${hhmm(e.time)}" inputmode="numeric" maxlength="4" aria-label="時間點" class="tl-time">
        <textarea name="word" rows="4" required>${esc(e.word)}</textarea>
        <div class="btns"><button class="btn ghost" type="button" data-act="land-cancel">取消</button><button class="btn" type="submit">儲存</button></div>
      </form>` : `
      <div class="td-land-i" data-act-card="land-edit" data-id="${e.id}">
        <span class="tl-t">${hhmm(e.time)}</span><span class="tl-w">${esc(e.word)}</span>
        <button class="trash" data-act="del" data-key="land" data-id="${e.id}" aria-label="刪除">${SVG.trash}</button>
      </div>`).join('')}
  </section>`;
}

function taskCard(l) {
  const e = todayEntry(l.key);
  const isMR = l.key === 'morning';
  const last = lastEntry(l.key);
  const sub = isMR ? `晨興聖言 · ${esc(mrSeries() || '最新系列')}`
    : e ? '今日已完成' : last && last.progress ? '上次：' + esc(last.progress) : '尚未打卡';
  const s = streak(l.key);
  return `
  <section class="card task ${e ? 'is-done' : ''}">
    <div class="task-h">
      <span class="task-ic">${SVG[l.key]}</span>
      <div class="task-t">${l.name}${s ? `<span class="streak">連續 ${s} 天</span>` : ''}<div class="task-sub">${sub}</div></div>
      ${bell(l.key)}<button class="status" data-act="toggle" data-key="${l.key}" aria-label="打卡">${e ? SVG.check : ''}</button>
    </div>
    ${isMR ? mrBar() + mrReader() : ''}
  </section>`;
}

/* ---------- 書報：貼目錄連結 → 列出各章 → 點進去讀（簡轉繁、分段、記錄讀到哪） ---------- */
const myShelf = () => db.shelf || (db.shelf = []);
// 書報・陪小羊：另一份小羊名單，每隻小羊有自己的書架；陪讀的不算自己的打卡
const bkLambs = () => db.bkLambs || (db.bkLambs = []);
const bkLamb = () => db.bkMode === 'lamb' ? bkLambs().find(x => x.id === db.bkLamb) || bkLambs()[0] || null : null;
const shelf = () => { const L = bkLamb(); return L ? (L.shelf || (L.shelf = [])) : myShelf(); };
const allBooks = () => [...myShelf(), ...bkLambs().flatMap(l => l.shelf || [])];
const bookKey = id => STORE + '-book-' + id;
const chKey = (id, ci) => ci ? `${bookKey(id)}-${ci}` : bookKey(id);
// 內文快取 {v:2, paras}；有目錄的書若是舊格式（沒有小標題標記）就重抓
function chParas(id, ci) {
  const raw = JSON.parse(localStorage.getItem(chKey(id, ci)) || 'null');
  if (!raw) return null;
  if (Array.isArray(raw)) { const b = allBooks().find(x => x.id === id); return b && b.toc && b.toc.length > 1 ? null : raw; }
  // 舊的抓法（v3 以前）把綱目、開頭的讀經混在內文 → 重抓（這篇有劃記就不動，劃記是照第幾段記的、又會同步，換了會對不上）
  if ((raw.v || 0) < 6 && !Object.keys((db.hl[`book|${id}${ci ? '|' + ci : ''}`] || {}).items || {}).length) return null;
  return raw.paras;
}
const saveCh = (id, ci, paras, pre) => { try { localStorage.setItem(chKey(id, ci), JSON.stringify({ v: 6, paras, pre: pre || null })); } catch (e) {} };
function chPre(id, ci) { try { return (JSON.parse(localStorage.getItem(chKey(id, ci)) || 'null') || {}).pre || null; } catch (e) { return null; } }
async function preTrad(p) {   // 讀經、綱目也轉繁體
  if (!p || (!p.read && !(p.ol || []).length && !p.days)) return null;
  const [read, ...ol] = await toTrad([p.read || '', ...(p.ol || [])]);
  return Object.assign({ read, ol }, p.days ? { days: p.days } : {});
}
const bookHlKey = (id, ci) => ci ? `book|${id}|${ci}` : `book|${id}`;
function bookFix(b) {   // 舊格式（單篇）→ 一章的書
  if (!b.toc) { b.toc = [{ t: b.title, u: b.url }]; b.ci = 0; }
  if (b.ci == null) b.ci = 0;
  if (!b.done) b.done = [];
  return b;
}
let bookBusy = false;
function bookCard() {
  const e = todayEntry('books');
  const s = streak('books');
  const lm = db.bkMode === 'lamb', L = bkLamb();
  const list = lm && !L ? [] : shelf().map(bookFix).sort((a, b) => (b.read || b.added).localeCompare(a.read || a.added));
  const who = `<div class="seg bp-who bk-who"><button data-act="bk-mode" data-v="self" class="${lm ? '' : 'on'}">自己讀</button><button data-act="bk-mode" data-v="lamb" class="${lm ? 'on' : ''}">陪小羊</button></div>`
    + (lm && bkLambs().length ? `<div class="bp-lambs">${bkLambs().map(x => `<button class="chip ${L && x.id === L.id ? '' : 'ghost'}" data-act="bk-lamb" data-v="${x.id}">${esc(x.name)}</button>`).join('')}</div>` : '')
    + (lm && !bkLambs().length ? `<div class="btns"><button class="btn ghost" data-act="bk-lamb-add">＋ 新增小羊</button></div>` : '');
  // 新增／改名／刪除收在最下面的「管理小羊」，不跟名字擠在一起，免得誤按
  const lambSet = lm && L ? `<details class="fold-in mr-set"><summary>管理小羊</summary>
      <form id="bkLambForm"><label class="f">小羊名字</label><div class="row"><div><input type="text" name="name" value="${esc(L.name)}" maxlength="20" required></div></div>
        <div class="btns"><button class="btn ghost danger-t" type="button" data-act="bk-lamb-del">刪除${esc(L.name)}</button><button class="btn ghost" type="submit">改名</button></div></form>
      <div class="btns"><button class="btn ghost" type="button" data-act="bk-lamb-add">＋ 新增小羊</button></div></details>` : '';
  const sub = lm ? (L ? `陪 ${esc(L.name)} 讀・${list.length} 本` : '先新增小羊') : e ? '今日已完成' : list.length ? `${list.length} 本在讀` : '搜尋書名開始讀';
  return `
  <section class="card task ${e ? 'is-done' : ''}">
    <div class="task-h">
      <span class="task-ic">${SVG.books}</span>
      <div class="task-t">書報${s ? `<span class="streak">連續 ${s} 天</span>` : ''}<div class="task-sub">${sub}</div></div>
      ${bell('books')}<button class="status" data-act="toggle" data-key="books" aria-label="打卡">${e ? SVG.check : ''}</button>
    </div>
    ${who}
    ${list.map(bookPreview).join('')}
    ${lm && !L ? '' : `<form id="bkForm" class="bk-form">
      <input type="search" name="url" placeholder="搜尋書名，或貼上連結" autocomplete="off" required ${bookBusy ? 'disabled' : ''}>
      <button class="btn" type="submit" ${bookBusy ? 'disabled' : ''}>${bookBusy ? '讀取中…' : '加入'}</button>
    </form>
    <div class="bk-res" id="bkRes"></div>`}
    ${lambSet}
  </section>`;
}
// 今日卡片直接顯示正在讀的那章：從上次讀到的地方往下幾段
// 書報進度 %：讀完的篇＋正在讀那篇讀到第幾段（照段落比例）
// 晨興聖言體的一篇（一週）：綱目＋每天一段。pre.days 是每天大標所在的段落
const DAYN = ['週一', '週二', '週三', '週四', '週五', '週六'];
// 初信讀本「學習與光照」：每題下面可以作答（只存在這本書，不進本週摸著）
const bkAnsHtml = k => `<textarea class="bk-ans" data-ans="${esc(k)}" rows="2" placeholder="寫下你的回答…">${esc((db.bkAns || {})[k] || '')}</textarea>`;
let bkAnsT = 0;
document.addEventListener('input', ev => {
  const t = ev.target; if (!t.matches || !t.matches('textarea.bk-ans')) return;
  const A = db.bkAns || (db.bkAns = {}); if (t.value.trim()) A[t.dataset.ans] = t.value; else delete A[t.dataset.ans];
  t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px';
  clearTimeout(bkAnsT); bkAnsT = setTimeout(save, 600);
});
// 晨興聖言體的經節：「林前一2 “…”」或單獨一句引號經文、「禱讀：…」
const isVerse = t => t.length < 320 && (/^[^\s“”『「]{2,16}\s*[“『「]/.test(t) && /[”』」]$/.test(t) || /^[“『「][\s\S]*[”』」]$/.test(t));
function bkWeek(paras, pre) {
  const ds = pre && pre.days; if (!ds || ds.length < 3) return null;
  const W = (pre.ol || []).length || pre.read ? [{ n: '綱目' }] : [];
  ds.forEach((a, k) => { const t = unHead(paras[a] || ''); W.push({ n: k < 6 ? DAYN[k] : t.slice(0, 6), a, b: k + 1 < ds.length ? ds[k + 1] : paras.length }); });
  return W;
}
function bookPct(b) {
  bookFix(b);
  let part = 0;
  if (b.at != null && !b.done.includes(b.ci)) {
    const n = b.atN || (chParas(b.id, b.ci) || []).length;
    if (n) part = Math.min(1, (b.at + 1) / n);
  }
  const v = (b.done.length + part) * 100 / Math.max(1, b.toc.length);
  return v > 0 && v < 1 ? '<1%' : Math.floor(v) + '%';
}
function bookPreview(b) {
  const started = b.done.length || b.at != null || b.ci;
  return `<div class="bk-row sw-row" data-bk="${b.id}"><button class="bk-title" data-act="bk-open" data-v="${b.id}">${esc(b.title)}${started ? `<span class="muted small bk-pct">${bookPct(b)}</span>` : ''}<span class="bk-go">›</span></button><button class="sw-del" type="button">刪除</button></div>`;
}
let occ = null;
async function toTrad(arr) {
  if (!occ) {
    if (!window.OpenCC) await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'vendor/opencc-cn2t.js'; sc.onload = ok; sc.onerror = () => no(new Error('繁體轉換載入失敗')); document.head.appendChild(sc); });
    occ = OpenCC.Converter({ from: 'cn', to: 'tw' });
  }
  return arr.map(t => occ(t));
}
// 詩歌簡譜圖：點開全螢幕，雙指縮放、拖曳，點兩下放大／還原
function imgZoom(src, alt) {
  let dl = document.getElementById('imgDlg');
  if (!dl) { dl = document.createElement('dialog'); dl.id = 'imgDlg'; document.body.appendChild(dl); }
  dl.innerHTML = `<div class="iz-wrap"><img src="${esc(src)}" alt="${esc(alt || '')}" draggable="false"></div><button class="x iz-x" aria-label="關閉">✕</button><div class="iz-tip">雙指縮放・點兩下放大</div>`;
  const w = dl.querySelector('.iz-wrap'), im = dl.querySelector('img');
  let sc = 1, tx = 0, ty = 0, pts = new Map(), d0 = 0, s0 = 1, last = 0, moved = false;
  const set = () => { sc = Math.max(1, Math.min(5, sc)); if (sc === 1) tx = ty = 0; im.style.transform = `translate(${tx}px,${ty}px) scale(${sc})`; };
  w.onpointerdown = e => { w.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = false; if (pts.size === 2) { const [a, b] = [...pts.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); s0 = sc; } };
  w.onpointermove = e => { const p0 = pts.get(e.pointerId); if (!p0) return;
    if (pts.size === 2) { pts.set(e.pointerId, [e.clientX, e.clientY]); const [a, b] = [...pts.values()]; sc = s0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / d0; moved = true; set(); }
    else if (sc > 1) { tx += e.clientX - p0[0]; ty += e.clientY - p0[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); if (Math.abs(e.clientX - p0[0]) + Math.abs(e.clientY - p0[1]) > 2) moved = true; set(); } };
  w.onpointerup = w.onpointercancel = e => { pts.delete(e.pointerId);
    if (!moved && e.type === 'pointerup' && !pts.size) { const t = Date.now(); if (t - last < 320) { if (sc > 1) sc = 1; else { sc = 2.5; const r = w.getBoundingClientRect(); tx = (r.width / 2 - (e.clientX - r.left)) * 1.5; ty = (r.height / 2 - (e.clientY - r.top)) * 1.5; } set(); last = 0; } else last = t; } };
  dl.querySelector('.iz-x').onclick = () => dl.close();
  dl.showModal();
}
document.addEventListener('click', e => { const im = e.target.closest && e.target.closest('.bk-fig img'); if (im) imgZoom(im.getAttribute('src'), im.alt); });
var localBk = {};
async function localBook(f) { return localBk[f] || (localBk[f] = await fetch(f).then(r => { if (!r.ok) throw new Error('讀取失敗'); return r.json(); })); }
async function fetchPage(url) {
  const r = await fetch('api/page?url=' + encodeURIComponent(url));
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || '讀取失敗');
  return d;
}
/* ---------- PDF 書（李常受文集，rucoc.com）：在手機上取出文字、按「回目錄」切章 ---------- */
var pdfLib = null, pdfDocs = {};
const LEE_BASE = 'http://www.rucoc.com/Selbooks/WitnessLeeCollection/';
// 自己上傳的 PDF：檔案存在這支手機的 IndexedDB（url = local:編號）
function pdfStore(mode, fn) {
  return new Promise((ok, no) => { const r = indexedDB.open('ariel-pdf', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onerror = () => no(r.error);
    r.onsuccess = () => { const tx = r.result.transaction('f', mode), q = fn(tx.objectStore('f')); tx.oncomplete = () => ok(q && q.result); tx.onerror = () => no(tx.error); }; });
}
const pdfPut = (id, buf) => pdfStore('readwrite', s => s.put(buf, id));
const pdfGet = id => pdfStore('readonly', s => s.get(id));
const pdfDel = id => pdfStore('readwrite', s => s.delete(id)).catch(() => {});
async function pdfDoc(url) {
  if (!pdfLib) { pdfLib = await import('./vendor/pdfjs/pdf.min.mjs'); pdfLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.mjs'; }
  if (!pdfDocs[url]) pdfDocs[url] = (async () => {
    if (url.startsWith('local:')) {
      const buf = await pdfGet(url.slice(6)); if (!buf) throw new Error('這本 PDF 是在另一支手機上傳的，這裡沒有檔案');
      return pdfLib.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false, verbosity: 0, cMapUrl: 'vendor/pdfjs/cmaps/', cMapPacked: true }).promise;
    }
    return pdfLib.getDocument({ url: 'api/pdf?u=' + encodeURIComponent(url), disableRange: true, disableStream: true, isEvalSupported: false, verbosity: 0, cMapUrl: 'vendor/pdfjs/cmaps/', cMapPacked: true }).promise;
  })().catch(e => { delete pdfDocs[url]; throw new Error(/另一支手機/.test(e.message) ? e.message : 'PDF 讀取失敗'); });
  return pdfDocs[url];
}
async function pdfLines(doc, a, b) {
  const lines = [];
  for (let p = a; p <= b; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    let cur = null;
    for (const it of tc.items) {
      if (!('str' in it) || !it.str) continue;
      const x = it.transform[4], y = it.transform[5], h = Math.abs(it.transform[3]) || it.height || 10;
      if (!cur || Math.abs(cur.y - y) > h * 0.5) { cur = { p, y, x0: x, x1: x + it.width, s: '', h }; lines.push(cur); }
      cur.s += it.str; cur.x1 = Math.max(cur.x1, x + it.width); cur.x0 = Math.min(cur.x0, x);
    }
  }
  lines.forEach(l => { l.s = l.s.replace(/\s+/g, ' ').trim(); });
  return lines.filter(l => l.s);
}
var pdfIsNav = s => { const t = s.replace(/\s/g, ''); return /回目[錄录]/.test(t) && !t.replace(/上一篇|下一篇|回目[錄录]/g, ''); };
var pdfCjk = s => s.replace(/([\u3000-\u9fff\uff00-\uffef])\s+(?=[\u3000-\u9fff\uff00-\uffef])/g, '$1');
var pdfTitle = s => pdfCjk(s).replace(/^(第[一二三四五六七八九十百〇零\d]{1,6}[章篇])\s*(?=\S)/, '$1　');
// 每一章的開頭：「回目錄」導覽列上面那一行是章名
function pdfStarts(lines) {
  const out = [];
  lines.forEach((l, i) => { if (!pdfIsNav(l.s)) return; let j = i - 1; while (j >= 0 && /^\d{1,4}$/.test(lines[j].s)) j--; if (j >= 0 && !pdfIsNav(lines[j].s)) out.push({ ti: j, ni: i, p: lines[j].p, t: pdfTitle(lines[j].s) }); });
  return out;
}
// 行 → 段落：行尾沒到右邊界、下一行縮排、置中的短行（小標題）都算斷段
function pdfParas(lines) {
  const body = lines.filter(l => !pdfIsNav(l.s) && !/^\d{1,4}$/.test(l.s));
  if (!body.length) return [];
  const long = body.filter(l => l.s.length > 12), q = (arr, f) => { const v = arr.slice().sort((x, y) => x - y); return v[Math.floor(v.length * f)] || 0; };
  const R = q(long.map(l => l.x1), 0.9), L = q(long.map(l => l.x0), 0.1);
  const out = []; let buf = '';
  body.forEach((l, i) => {
    const h = l.h, nx = body[i + 1], head = l.x0 > L + h * 2.5 && l.s.length < 40;
    if (head) { if (buf) out.push(buf); out.push(pdfCjk(l.s)); buf = ''; return; }
    buf += pdfCjk(l.s);
    // 右邊界看前後幾行（同一頁、非小標題），比它們短一個字以上就是段尾
    let r = 0; for (let k = Math.max(0, i - 3); k <= Math.min(body.length - 1, i + 3); k++) { const m = body[k]; if (m.p === l.p && m.x0 <= L + h * 2.5) r = Math.max(r, m.x1); }
    if (l.x1 < Math.min(r, R) - h * 1.2 || !nx || nx.x0 > L + h * 1.5) { out.push(buf); buf = ''; }
  });
  if (buf) out.push(buf);
  return out.filter(Boolean);
}
// 掃描的 PDF：用 Tesseract 在手機上辨識（繁中；辨識資料第一次下載後會存在手機）
var tessW = null, ocrProg = null;
function ocrWorker(lang = 'chi_tra') {
  tessW = tessW || {};
  if (!tessW[lang]) tessW[lang] = (async () => {
    if (!window.Tesseract) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/tess/tesseract.min.js'; s.onload = ok; s.onerror = () => no(new Error('辨識程式載入失敗')); document.head.appendChild(s); });
    const base = new URL('vendor/tess/', location.href).href;
    const w = await Tesseract.createWorker(lang, 1, { workerPath: base + 'worker.min.js', corePath: base + 'core', langPath: base + 'lang', gzip: false,
      logger: m => { if (ocrProg && /loading|initializ/.test(m.status) && m.progress < 1) ocrProg(`準備辨識程式…（第一次要下載，約 10MB）`); } });
    if (lang === 'chi_tra_vert') await w.setParameters({ tessedit_pageseg_mode: '3' });   // 直排：自動版面（分欄、標題）
    return w;
  })().catch(e => { delete tessW[lang]; throw new Error('辨識程式載入失敗'); });
  return tessW[lang];
}
// 中文旁邊的半形標點換成全形，字和標點中間的空白拿掉
const OCR_P = { ',': '，', ':': '：', ';': '；', '?': '？', '!': '！', '(': '（', ')': '）' };
const ocrFix = s => s.replace(/([\u3000-\u9fff\uff00-\uffef])\s*([,:;?!()])\s*/g, (m, c, p) => c + OCR_P[p]).replace(/\s*([,:;?!()])\s*(?=[\u3000-\u9fff])/g, (m, p) => OCR_P[p])
  .replace(/([\u3000-\u9fff\uff00-\uffef])\s+(?=[\u3000-\u9fff\uff00-\uffef])/g, '$1');
// 長邊 2200 像素：實測錯字最少（太大、太小都比較差）
async function ocrCanvas(doc, p) {
  const pg = await doc.getPage(p), v0 = pg.getViewport({ scale: 1 }), sc = Math.min(3, 2200 / Math.max(v0.width, v0.height)), vp = pg.getViewport({ scale: sc }), cv = document.createElement('canvas');
  cv.width = vp.width; cv.height = vp.height;
  await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
  return cv;
}
// 辨識後的智慧修正：這類屬靈書報常見的認錯字（照前後文判斷），再把括號裡的經卷名稱對到正確書名
const OCR_RULES = [
  [/[「『\[【〔]/g, '『'], [/[」』\]】〕]/g, '』'],
  [/(?<![菜剪大小快寶刺])刀(?=[是至因])/g, '乃'], [/(?<=[，。；：])刀(?=[為在])/g, '乃'],
  [/症(?![狀候])/g, '着'], [/(?<=[得活靠藉向隨跟摸看顯守等照接拿帶])[葬凍]/g, '着'], [/『+/g, '『'], [/』+/g, '』'], [/得著/g, '得着'],
  [/([渴愛戀羨仰思])幕/g, '$1慕'], [/幕([求戀])/g, '慕$1'],
  [/[加知]何/g, '如何'], [/聖[濠溢潔]/g, '聖潔'],
  [/[脫歡及噁邢弄玟殘雜]歌(?=[是說重裏中的這繼就內])/g, '雅歌'],
  [/([一這那本此每])[矢禿]/g, '$1卷'], [/[矢禿](?=書)/g, '卷'],
  [/([向與在從叫使讓為給被跟隨同對愛意把乎作蒙])[禍禮](?![拜物堂節儀貌服])/g, '$1祂'], [/祁/g, '祂'], [/(?<![災闖惹遭大車橫賈婚典洗敬行聖葬獻巡賀觀喪失非無有回])[禍禮](?=[的在來回所是說要愛使就也已向對和將便那這])/g, '祂'], [/(?<![婚典洗敬行聖葬獻巡賀觀喪失非無有回])禮(?![拜物儀貌堂節服讚品俗教券金遇數尚義])/g, '祂'], [/(?<![災闖惹遭大車橫賈])禍(?![患害福首根亂殃])/g, '祂'],
  [/[唇脣]示/g, '啟示'], [/翠耐/g, '忍耐'], [/[皓卑]微/g, '卑微'], [/催[融逼]/g, '催逼'], [/拐列/g, '排列'],
  [/傳這書/g, '傳道書'], [/[彷瑰蘆箴]言(?=[）)的，])/g, '箴言'], [/[終結]伯記/g, '約伯記'],
  [/(\S)人(快樂)/g, (m, a, b) => /[、，]/.test(a) ? a + b : m],
];
function ocrSmart(t) {
  for (const [re, to] of OCR_RULES) t = t.replace(re, to);
  // 括號裡的書名：和 66 卷書名只差一個字就換成正確的（例如「唇示錄」→「啟示錄」）
  t = t.replace(/（([^（）]{2,6})）/g, (m, x) => {
    const name = x.replace(/[\d\s一二三四五六七八九十上下，、～~]+$/, ''), rest = x.slice(name.length);
    if (name.length < 2) return m;
    const hit = BOOKS.map(b => b[0]).find(b => b.length === name.length && b !== name && [...b].filter((c, i) => c === name[i]).length >= b.length - 1);
    return hit ? `（${hit}${rest}）` : m;
  });
  return t;
}
// 直排還是橫排：兩種都辨識第一頁，讀出來的常見詞多的那個才是對的（方向錯了會變成亂序的字）
const OCR_BI = '我們 他們 你們 基督 就是 所以 是一 一個 的人 主的 神的 我的 這個 因為 不是 這樣 如果 已經 什麼 可以 沒有 生命 教會 聖經 我們的 經歷 認識 喜樂 祂的 這是 也是 要有 乃是 就要 並且 但是 自己 能夠 因此 起來 出來 一切 時候'.split(' ');
const ocrScore = t => { const n = (t.match(/[\u3400-\u9fff]/g) || []).length; if (n < 20) return 0; let k = 0; for (const b of OCR_BI) k += t.split(b).length - 1; return k / n + ((t.match(/[，。]/g) || []).length > 3 ? 0.01 : 0); };
// 掃描檔：第一頁先判斷直排／橫排（職事文摘、書報常是直排），整份都用同一種
async function ocrPages(doc, a, b) {
  const pages = [], cjk = t => (t.match(/[\u3400-\u9fff]/g) || []).length;
  let lang = null;
  for (let p = a; p <= b; p++) {
    if (ocrProg) ocrProg(`辨識文字中… 第 ${p - a + 1} / ${b - a + 1} 頁<br><span class="small">（圖片檔要逐頁辨識，請稍等）</span>`);
    const cv = await ocrCanvas(doc, p);
    let data;
    if (!lang) {
      const h = (await (await ocrWorker('chi_tra')).recognize(cv)).data, v = (await (await ocrWorker('chi_tra_vert')).recognize(cv)).data;
      lang = ocrScore(v.text) > ocrScore(h.text) ? 'chi_tra_vert' : 'chi_tra'; data = lang === 'chi_tra' ? h : v;
    } else data = (await (await ocrWorker(lang)).recognize(cv)).data;
    cv.width = cv.height = 0;
    pages.push(data.text.split(/\n\s*\n/).map(x => ocrFix(pdfCjk(x.replace(/\n/g, ' ')).replace(/\s+/g, ' ').trim())
      .replace(/[\[【]/g, '『').replace(/[\]】]/g, '』'))
      .filter(x => { if (!x || /^\d{1,4}$/.test(x)) return false; const n = x.replace(/\s/g, '').length, c = cjk(x); return c >= 2 && n > 3 && (n > 20 || (c / n >= 0.7 && !/[A-Za-z|#]/.test(x))); })
      .map(x => lang === 'chi_tra_vert' ? x.replace(/\s*\|\s*/g, '—') : x).map(x => ocrSmart(x.replace(/^[A-Za-z\-—.、,，\s]+(?=[\u3400-\u9fff『「])/, ''))));
  }
  // 每頁重複出現的短行＝頁首頁尾（期數、刊名、篇名），拿掉
  const norm = t => t.replace(/[\d\s·・.]/g, '');
  if (pages.length >= 3) {
    const cnt = {}; pages.forEach(P => new Set(P.filter(t => t.length <= 20).map(norm)).forEach(k => { cnt[k] = (cnt[k] || 0) + 1; }));
    pages.forEach((P, i) => { pages[i] = P.filter(t => !(t.length <= 20 && cnt[norm(t)] >= Math.max(3, pages.length / 3))); });
  }
  // 換欄、換頁時一句話被切開：前一段沒有句尾標點、又不是短標題 → 接起來
  const out = [];
  for (const t of pages.flat()) {
    const l = out[out.length - 1];
    if (l && l.length > 20 && !/[。！？」』：；…）)]$/.test(l)) out[out.length - 1] = l + t; else out.push(t);
  }
  return out.map(ocrSmart);   // 接起來之後再修一次（跨欄的詞，例如「渴／慕」）
}
// 整本：目錄（每章起訖頁、在起始頁是第幾個開頭）
async function pdfBook(url) {
  const doc = await pdfDoc(url), lines = await pdfLines(doc, 1, doc.numPages), st = pdfStarts(lines);
  if (!st.length) {
    // 一般 PDF：有書籤就照書籤分章，沒有就每 10 頁一段
    const ol = await doc.getOutline().catch(() => null), ch = [];
    for (const o of ol || []) {
      try { const dest = typeof o.dest === 'string' ? await doc.getDestination(o.dest) : o.dest; if (dest) ch.push({ t: o.title.trim(), p: (await doc.getPageIndex(dest[0])) + 1 }); } catch (e) {}
    }
    const C = ch.filter((x, i) => x.t && (!i || x.p >= ch[i - 1].p));
    if (C.length >= 2) return C.map((x, i) => ({ t: x.t, pg: [x.p, C[i + 1] ? Math.max(x.p, C[i + 1].p - (C[i + 1].p > x.p ? 1 : 0)) : doc.numPages], j: -1 }));
    const N = lines.length ? 10 : 5;   // 掃描檔每章要辨識，切小一點
    if (doc.numPages <= N + 2) return [{ t: '全文', pg: [1, doc.numPages], j: -1 }];
    const out = []; for (let p = 1; p <= doc.numPages; p += N) out.push({ t: `第 ${p}–${Math.min(doc.numPages, p + N - 1)} 頁`, pg: [p, Math.min(doc.numPages, p + N - 1)], j: -1 });
    return out;
  }
  return st.map((x, i) => ({ t: x.t, pg: [x.p, st[i + 1] ? st[i + 1].p : doc.numPages], j: st.filter(y => y.p === x.p).indexOf(x) }));
}
// 一章：只解析這章所在的頁
async function pdfChapter(url, e) {
  const doc = await pdfDoc(url), lines = await pdfLines(doc, e.pg[0], e.pg[1]), st = pdfStarts(lines);
  if (!lines.length) return { paras: await ocrPages(doc, e.pg[0], e.pg[1]) };   // 掃描的圖片：在手機上辨識文字
  if (e.j < 0) return { paras: pdfParas(lines.filter(l => l.p > 1 || !/^目[錄录]$/.test(l.s))) };
  const mine = st.filter(x => x.p === e.pg[0]), s = mine[e.j] || st[0], k = st.indexOf(s), nx = st[k + 1];
  return { paras: pdfParas(lines.slice(s ? s.ni + 1 : 0, nx ? nx.ti : lines.length)) };
}

// 書報搜尋：三個網站的書名清單（伺服器每週更新，手機轉成繁體後存一份）
var bkIdx = null;
// 內建的書（整理好放在 data/ 裏）：福音牧養材料
const LOCAL_BKS = [{ t: '福音牧養材料（精簡版）', u: 'data/gospel.json', local: 1 }, { t: '初信牧養材料（精簡版）', u: 'data/newbeliever.json', local: 1 }, { t: '兒童教材第七冊　雲彩─舊約人物', u: 'data/kids7.json', local: 1 }];
async function bkIndex() {
  if (bkIdx) return bkIdx;
  const r = await bkIndex0(); LOCAL_BKS.forEach(x => { if (!r.some(y => y.u === x.u)) r.unshift(x); }); return r;
}
async function bkIndex0() {
  localStorage.removeItem(STORE + '-bks'); localStorage.removeItem(STORE + '-bks2'); localStorage.removeItem(STORE + '-bks3'); localStorage.removeItem(STORE + '-bks4'); localStorage.removeItem(STORE + '-bks5'); localStorage.removeItem(STORE + '-bks6');
  const c = JSON.parse(localStorage.getItem(STORE + '-bks7') || 'null');
  if (c && Date.now() - c.t < 7 * 864e5) return (bkIdx = c.list.filter(x => !x.local));
  const [d, lee] = await Promise.all([fetch('api/bks').then(r => r.json()), fetch('data/lee.json').then(r => r.json()).catch(() => [])]);
  if (!d.list) throw new Error(d.error || '書報清單讀取失敗');
  d.list.push(...lee.map(([t, u, y]) => ({ t, u: LEE_BASE + u, pdf: y || 1 })));   // 李常受文集（rucoc.com 的 PDF）
  const tt = await toTrad(d.list.map(x => x.t));
  // 不同網站的同一本書只留一個（清單裡 mana 排前面，內容較完整）
  const seen = new Set(); bkIdx = [];
  const kept = {};
  d.list.forEach((x, i) => { const k = bkNorm(tt[i]); if (seen.has(k)) { if (x.s === 'nee') kept[k].nee = 1; return; } seen.add(k); bkIdx.push(kept[k] = Object.assign({ t: tt[i], u: x.u }, x.toc ? { toc: x.toc } : {}, x.lee ? { lee: x.lee } : {}, x.pdf ? { pdf: x.pdf } : {}, x.s === 'nee' ? { nee: 1 } : {})); });
  try { localStorage.setItem(STORE + '-bks7', JSON.stringify({ t: Date.now(), list: bkIdx.filter(x => !x.local) })); } catch (e) {}
  return bkIdx;
}
const bkNorm = t => t.replace(/[0-9０-９]/g, c => '〇一二三四五六七八九'[(c.charCodeAt(0) - 48) % 65248 % 10]).replace(/[零]/g, '〇').replace(/脩/g, '修').replace(/[裡著為祂牠纔甚麽祕ㄧ]/g, c => VAR[c]).replace(/[\s・·．.、，,－—\-（）()「」『』]/g, '').toLowerCase();
let bkQ = 0;
async function bkSearch(q) {
  const box = document.getElementById('bkRes'); if (!box) return;
  const tok = ++bkQ; q = q.trim();
  if (!q || /^https?:\/\//i.test(q)) { box.innerHTML = ''; return; }
  box.innerHTML = '<div class="muted small">搜尋中…</div>';
  try {
    const [idx, [tq]] = await Promise.all([bkIndex(), toTrad([q])]);
    if (tok !== bkQ) return;
    const terms = tq.split(/\s+/).map(bkNorm).filter(Boolean);
    const have = new Set(shelf().map(b => b.url));
    // 除了書名，也比對來源（李常受文集／李文集、倪柝聲文集／倪文集）和年份
    const tag = x => x.local ? '書庫' : x.pdf ? `李常受文集李文集${x.pdf > 1 ? x.pdf : ''}` : x.lee ? '李文集' : x.nee || /christiansquare/.test(x.u) ? '倪柝聲文集倪文集' : '';
    const yr = x => x.pdf > 1 ? x.pdf : x.lee ? 1900 + '〇一二三四五六七八九'.indexOf(x.t.match(/一九(.)/)?.[1]) * 10 + '〇一二三四五六七八九'.indexOf(x.t.match(/一九.(.)/)?.[1]) : 9999;
    const hits = idx.map(x => { const n = bkNorm(x.t); return { x, n, a: bkNorm(n + tag(x)), h: terms.every(t => n.includes(t)) }; }).filter(o => terms.every(t => o.a.includes(t)))
      .sort((a, b) => (b.h - a.h) || (b.n.startsWith(terms[0]) - a.n.startsWith(terms[0])) || (a.h ? a.n.length - b.n.length : yr(a.x) - yr(b.x) || a.x.u.localeCompare(b.x.u, undefined, { numeric: true }))).slice(0, 60);
    const more = idx.length && hits.length === 60;
    box.innerHTML = hits.length ? hits.map(({ x }) => `<button class="bk-hit" data-act="bk-pick" data-i="${idx.indexOf(x)}">${esc(x.t)}<span class="muted small">${have.has(x.u) ? '已在書架' : x.pdf ? `李常受文集${x.pdf > 1 ? ' ' + x.pdf : ''}` : x.local ? '書庫' : ({ 'mana.stmn1.com': 'mana', 'www.lsmchinese.org': '水流職事站', 'www.lightinnj.org': 'lightinnj', 'www.christiansquare.org': '倪柝聲文集' })[new URL(x.u).hostname] || new URL(x.u).hostname}</span></button>`).join('')
      + (more ? '<div class="muted small">只列前 60 本，多打幾個字可以縮小範圍（例如「李文集 1968」）</div>' : '')
      : '<div class="muted small">找不到，換個關鍵字，或直接貼上連結</div>';
  } catch (e) { if (tok === bkQ) box.innerHTML = `<div class="muted small">${esc(navigator.onLine ? e.message : '離線中，無法搜尋')}</div>`; }
}
let bkTimer = 0;
document.addEventListener('input', ev => { if (ev.target.matches('#bkForm [name=url]')) { clearTimeout(bkTimer); bkTimer = setTimeout(() => bkSearch(ev.target.value), 250); } });
async function addBook(url, name, it) {
  bookBusy = true; keepScroll = true; render();
  try {
    let d;
    if (it && it.local) {
      const g = await localBook(url), id = uid();
      const b = { id, url, title: name, toc: g.toc.map((t, i) => ({ t, u: `${url}#${i}` })), ci: 0, at: null, done: [], added: today() };
      shelf().push(b); save(); toast(`已加入，共 ${b.toc.length} 篇`);
      bookBusy = false; keepScroll = true; render(); openToc(id); return;
    }
    if (it && it.pdf) d = { url, title: name, toc: (await pdfBook(url)).map((x, i) => ({ ...x, u: `${url}#${i}` })) };   // PDF：手機上切章
    else if (it && it.toc) d = { url, title: name, toc: it.toc };   // 目錄已經知道（初信餵養）
    else if (it && it.lee) {   // 李常受文集：一冊是一串連續頁面，分批抓各頁標題
      const [a, z] = it.lee, toc = [];
      for (let i = a; i <= z; i += 40) { const r = await fetch(`api/bks?lee=${i}-${Math.min(z, i + 39)}`).then(r => r.json()); if (!r.toc) throw new Error(r.error || '目錄讀取失敗'); toc.push(...r.toc); }
      d = { url, title: name, toc };
    } else d = await fetchPage(url);
    const id = uid();
    let b;
    if (d.toc && d.toc.length && it && (it.toc || it.lee || it.pdf)) {
      const ts2 = await toTrad(d.toc.map(x => x.t));
      b = { id, url, title: name, toc: d.toc.map((x, i) => Object.assign({ t: ts2[i], u: x.u }, x.pg ? { pg: x.pg, j: x.j } : {})) };
      if (it.pdf) b.pdf = 1;
    } else if (d.toc && d.toc.length >= 2) {   // 目錄頁：只留各章連結
      // 兩層目錄（書 → 第一輯 → 各篇）：每一章自己又是目錄，就展開成一串
      const f0 = await fetchPage(d.toc[0].u).catch(() => null);
      if (f0 && f0.toc && f0.toc.length >= 2) {
        const subs = [];
        for (let i = 0; i < d.toc.length; i += 4) subs.push(...await Promise.all(d.toc.slice(i, i + 4).map((x, j) => i + j === 0 ? f0 : fetchPage(x.u).catch(() => null))));
        d.toc = d.toc.flatMap((x, i) => subs[i] && subs[i].toc && subs[i].toc.length ? subs[i].toc.map(y => ({ t: `${x.t}・${y.t}`, u: y.u })) : [x]);
      }
      const [title, ...ts2] = await toTrad([name || d.title || url, ...d.toc.map(x => x.t)]);
      b = { id, url: d.url || url, title: title.trim() || url, toc: d.toc.map((x, i) => ({ t: ts2[i], u: x.u })) };
    } else {
      const [title, ...paras] = await toTrad([name || d.title || url, ...d.paras]);
      saveCh(id, 0, paras, await preTrad(d.pre));
      b = { id, url: d.url || url, title: title.trim() || url, toc: [{ t: title.trim() || url, u: d.url || url }] };
    }
    Object.assign(b, { ci: 0, at: null, done: [], added: today() });
    shelf().push(b);
    save(); toast(b.toc.length > 1 ? `已加入，共 ${b.toc.length} 篇` : '已加入');
    bookBusy = false; keepScroll = true; render();
    if (b.toc.length > 1) openToc(id); else openBook(id);
  } catch (e) {
    bookBusy = false; keepScroll = true; render();
    toast(navigator.onLine ? e.message : '離線中，無法讀取');
  }
}
function openToc(id) {
  const b = bookFix(shelf().find(x => x.id === id)); if (!b) return;
  ts = { kind: 'book', arg: id, view: 'toc', data: {} };
  const dlg = document.getElementById('textSheet');
  if (!dlg.open) dlg.showModal();
  renderText();
  const cur = document.getElementById('toc-' + b.ci); if (cur) cur.scrollIntoView({ block: 'center' });
}
async function openBook(id, ci) {
  const b = bookFix(shelf().find(x => x.id === id)); if (!b) return;
  if (ci == null) ci = b.ci;
  const dlg = document.getElementById('textSheet');
  let paras = chParas(id, ci);
  // 晨興聖言體舊的快取沒有分天：重抓一次
  if (paras && /晨興/.test(b.title) && paras.some(p => /^[（(]\s*《[^》]{1,40}》[^（）()]{0,40}[）)][。.]?$/.test(p))) paras = null;   // 出處單獨一段的舊快取
  if (paras && !(chPre(id, ci) || {}).days && (paras.filter(p => /^§§[週周][一二三四五六]$/.test(p)).length >= 3 || (/晨興/.test(b.title) && paras.some(p => /^(§§)?學習與光照$/.test(p))))) paras = null;
  if (paras && /^data\//.test((b.toc[ci] || {}).u || '')) paras = null;   // 內建書：每次照最新版（內容會修訂），不用舊快取
  if (!paras) {
    ts = { kind: 'book', arg: id, ci, data: null };
    dlg.innerHTML = `<div class="rd-head"><div class="grab"></div><div class="rd-row"><div class="rd-t">${esc(b.toc[ci].t)}</div><button class="x" data-ts="close" aria-label="關閉">✕</button></div></div><div class="rd-body"><div class="muted center pad">載入中…</div></div>`;
    if (!dlg.open) dlg.showModal();
    try {
      const body = dlg.querySelector('.rd-body'); ocrProg = h => { if (body.isConnected) body.innerHTML = `<div class="muted center pad">${h}</div>`; };
      const e = b.toc[ci];
      if (/^data\//.test(e.u)) { const [f, k] = e.u.split('#'); paras = (await localBook(f)).ch[+k]; if (!paras) throw new Error('找不到這篇'); saveCh(id, ci, paras, null); }
      else { const d = e.pg ? await pdfChapter(b.url, e).finally(() => { ocrProg = null; }) : await fetchPage(e.u);
      if (!d.paras.length) throw new Error('這幾頁辨識不出文字');
      paras = await toTrad(d.paras);
      chRemap(id, ci, paras);
      saveCh(id, ci, paras, await preTrad(d.pre)); }
    } catch (e) {
      dlg.querySelector('.rd-body').innerHTML = `<div class="muted center pad">${esc(navigator.onLine ? e.message : '離線中，無法載入')}</div>`;
      return;
    }
  }
  if (ci !== b.ci) { b.ci = ci; b.at = null; }
  b.read = today(); save();
  ts = { kind: 'book', arg: id, ci, data: { paras, pre: chPre(id, ci) } };
  if (!dlg.open) dlg.showModal();
  renderText();
  const at = b.at != null && document.getElementById('bp-' + b.at);
  if (at) at.scrollIntoView({ block: 'center' }); else dlg.querySelector('.rd-body').scrollTop = 0;
}
// 重抓同一篇後段落編號變了：讀到哪照文字對到新的段落
function chRemap(id, ci, paras) {
  let old; try { old = (JSON.parse(localStorage.getItem(chKey(id, ci)) || 'null') || {}).paras; } catch (e) {}
  if (!Array.isArray(old)) return;
  const map = i => { const t = old[i]; if (t == null) return -1; const j = paras.indexOf(t); if (j >= 0) return j; const h = t.slice(0, 15); return h.length >= 8 ? paras.findIndex(p => p.startsWith(h)) : -1; };
  const b = shelf().find(x => x.id === id);
  if (b && b.ci === ci && b.at != null) { const j = map(b.at); b.at = j >= 0 ? j : null; b.atN = paras.length; }
  save();
}
// 短、沒有句讀的行當小標題
const HEAD = '§§';   // 伺服器標記的小標題
const isHead = p => p.startsWith(HEAD) || (p.length <= 24 && !/[。，；？！、,.;?!」』”"）)]$/.test(p) && !/[。，；]/.test(p));
const unHead = p => p.startsWith(HEAD) ? p.slice(HEAD.length) : p;
function zhNum(n) {
  const d = '〇一二三四五六七八九';
  if (n < 10) return d[n];
  if (n < 20) return '十' + (n % 10 ? d[n % 10] : '');
  if (n < 100) return d[Math.floor(n / 10)] + '十' + (n % 10 ? d[n % 10] : '');
  return String(n);
}
function lsCheckin(d) {
  const progress = `${d.book} ${d.title}`;
  const e = todayEntry('lifestudy');
  if (e) e.progress = progress; else { db.lifestudy.push({ id: uid(), date: today(), progress, word: '' }); toast('打卡完成'); }
}
function bookProgress(b) {
  return b.toc.length > 1 ? `${b.title}・${b.toc[b.ci].t}${b.at != null ? ` 第 ${b.at + 1} 段` : ''}` : `${b.title}${b.at != null ? ` 第 ${b.at + 1} 段` : ''}`;
}
function bookCheckin(b) {
  if (bkLamb()) return;   // 陪小羊讀的不算自己的打卡
  const progress = bookProgress(b);
  const e = todayEntry('books');
  if (e && (!e.progress || e.progress.startsWith(b.title))) e.progress = progress;
  else if (!e) db.books.push({ id: uid(), date: today(), progress, word: '' });
}
function markBook(id, i) {
  const b = shelf().find(x => x.id === id);
  b.at = i; b.read = today();
  const n = (chParas(id, b.ci) || []).length; if (n) b.atN = n;   // 這篇有幾段，算 % 用
  bookCheckin(b); save(); toast('已記錄讀到這裡');
}

/* ---------- 讀經計畫 ---------- */
const BK_SHORT = ['創', '出', '利', '民', '申', '書', '士', '得', '撒上', '撒下', '王上', '王下', '代上', '代下', '拉', '尼', '斯', '伯', '詩', '箴', '傳', '歌', '賽', '耶', '哀', '結', '但', '何', '珥', '摩', '俄', '拿', '彌', '鴻', '哈', '番', '該', '亞', '瑪', '太', '可', '路', '約', '徒', '羅', '林前', '林後', '加', '弗', '腓', '西', '帖前', '帖後', '提前', '提後', '多', '門', '來', '雅', '彼前', '彼後', '約壹', '約貳', '約參', '猶', '啟'];
const BOOKS = [
  ['創世記',50],['出埃及記',40],['利未記',27],['民數記',36],['申命記',34],['約書亞記',24],['士師記',21],['路得記',4],
  ['撒母耳記上',31],['撒母耳記下',24],['列王紀上',22],['列王紀下',25],['歷代志上',29],['歷代志下',36],['以斯拉記',10],
  ['尼希米記',13],['以斯帖記',10],['約伯記',42],['詩篇',150],['箴言',31],['傳道書',12],['雅歌',8],['以賽亞書',66],
  ['耶利米書',52],['耶利米哀歌',5],['以西結書',48],['但以理書',12],['何西阿書',14],['約珥書',3],['阿摩司書',9],
  ['俄巴底亞書',1],['約拿書',4],['彌迦書',7],['那鴻書',3],['哈巴谷書',3],['西番雅書',3],['哈該書',2],['撒迦利亞書',14],
  ['瑪拉基書',4],['馬太福音',28],['馬可福音',16],['路加福音',24],['約翰福音',21],['使徒行傳',28],['羅馬書',16],
  ['哥林多前書',16],['哥林多後書',13],['加拉太書',6],['以弗所書',6],['腓立比書',4],['歌羅西書',4],['帖撒羅尼迦前書',5],
  ['帖撒羅尼迦後書',3],['提摩太前書',6],['提摩太後書',4],['提多書',3],['腓利門書',1],['希伯來書',13],['雅各書',5],
  ['彼得前書',5],['彼得後書',3],['約翰一書',5],['約翰二書',1],['約翰三書',1],['猶大書',1],['啟示錄',22],
];
const CHAPTERS = BOOKS.flatMap(([b, n]) => Array.from({ length: n }, (_, i) => [b, i + 1]));
const TOTAL_CH = CHAPTERS.length; // 1189
const OT_END = 929;  // 舊約 929 章，新約 260 章
const TRACKS = [['ot', '舊約', 0, OT_END], ['nt', '新約', OT_END, TOTAL_CH]];
const chName = i => CHAPTERS[i] ? `${CHAPTERS[i][0]} ${CHAPTERS[i][1]}` : '';
const bookNo = name => BOOKS.findIndex(b => b[0] === name) + 1;
function chRange(a, b) {
  if (a > b || !CHAPTERS[a]) return '';
  const [ba, ca] = CHAPTERS[a], [bb, cb] = CHAPTERS[b];
  return a === b ? `${ba} ${ca}` : ba === bb ? `${ba} ${ca}–${cb}` : `${ba} ${ca} – ${bb} ${cb}`;
}
const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
// 不設每日份量：從「讀到哪」接下去，列出接下來的章，讀幾章都可以
function trackDay(k) {
  const [, name, from, to] = TRACKS.find(t => t[0] === k);
  const len = to - from, t = BP()[k];
  const read = new Set(BP().read);
  if (t.date !== today()) {   // 新的一天：跳過已讀的章，從第一個沒讀的開始
    while (t.pos < to && read.has(t.pos)) t.pos++;
    t.date = today(); save();
  }
  const start = t.pos;
  let last = start - 1; for (let i = start; i < to; i++) if (read.has(i)) last = i;
  const end = start >= to ? start - 1 : Math.min(to - 1, Math.max(start + 4, last + 2));   // 至少列 5 章，讀到哪就再往後多列
  const td = bpToday();
  const done = td.filter(i => i >= from && i < to).length;
  let next = start; while (next < to && read.has(next)) next++;
  return { k, name, from, to, len, start, end, next, quota: end - start + 1, done, finished: next >= to };
}
// 讀經的進度：自己，或陪某隻小羊（每隻小羊各自的進度，資料格式跟自己一樣）
const lambs = () => db.lambs || (db.lambs = []);
const curLamb = () => db.bpMode === 'lamb' ? lambs().find(x => x.id === db.bpLamb) || lambs()[0] : null;
function BP() {
  const l = curLamb(); if (!l) return db.bp;
  if (!l.read) Object.assign(l, { read: [], ot: { pos: 0, date: '' }, nt: { pos: OT_END, date: '' } });
  return l;
}
/* ---------- 新約讀經指引（進階版）：一天一段，嵌進經文、填空作答 ---------- */
const BK_ID = Object.assign(Object.fromEntries(BK_SHORT.map((x, i) => [x, i + 1])), { '約叄': 64, '約三': 64, '約二': 63, '約一': 62 });
function cnN(t) {   // 十六、二十、二一(=21)、三
  const D = '〇一二三四五六七八九';
  if (t.includes('十')) { const [a, b] = t.split('十'); return (a ? D.indexOf(a) : 1) * 10 + (b ? D.indexOf(b) : 0); }
  return +[...t].map(c => D.indexOf(c)).join('');
}
// 「太二1~三6」「門1~25」「約二十26~二一14」→ [{c: CHAPTERS 索引, a: 起節, z: 迄節(0=到章末)}]
function gdRange(r, bk) {
  const m = r.match(/^([^\d一二三四五六七八九十〇]*)([一二三四五六七八九十〇]*)(\d+)(?:~([^\d一二三四五六七八九十〇]+)?([一二三四五六七八九十〇]+)?(\d+))?$/); if (!m) return [];
  const b1 = BK_ID[m[1] || bk], c1 = m[2] ? cnN(m[2]) : 1, v1 = +m[3];
  const b2 = m[4] ? BK_ID[m[4]] : b1, c2 = m[5] ? cnN(m[5]) : m[4] ? 1 : c1, v2 = m[6] ? +m[6] : v1;
  if (!b1 || !b2) return [];
  const ix = (b, c) => CHAPTERS.findIndex(([n, k]) => n === BOOKS[b - 1][0] && k === c);
  const i1 = ix(b1, c1), i2 = ix(b2, c2); if (i1 < 0 || i2 < 0) return [];
  const out = []; for (let i = i1; i <= i2; i++) out.push({ c: i, a: i === i1 ? v1 : 1, z: i === i2 ? v2 : 0 });
  return out;
}
// 內建書（data/）：括號裏、「經文／背經」段落裏的經文出處 → 點了在那段下面展開恢復本經文，再點收起
const VR_BK = [...BK_SHORT].sort((a, b) => b.length - a.length).join('|');
const VR_CN = '〇一二三四五六七八九十';
function vrFind(t, any) {   // → [{s, e, r: [{b, c1, v1, c2, v2}]}]（v=0 表示整章）
  const out = [], re = new RegExp(`(${VR_BK})(?=[${VR_CN}\\d])`, 'g'), cont = new RegExp(`^(${VR_BK})[${VR_CN}\\d]`);
  const unit = new RegExp(`^([${VR_CN}]+)?(\\d+)?[上中下]?(?:[~～]([${VR_CN}]+)?(\\d+)?[上中下]?)?章?`);
  let m;
  while ((m = re.exec(t))) {
    const st = m.index, prev = t[st - 1] || '';
    if (prev && !/[（(，,、；;：:\s。]/.test(prev)) continue;
    if (!any) { const o = t.lastIndexOf('（', st), c = t.lastIndexOf('）', st); if (o < 0 || c > o) continue; }
    const b = BK_ID[m[1]], nCh = BOOKS[b - 1][1];
    let i = st + m[1].length, c = null, end = -1; const items = [];
    for (;;) {
      const u = unit.exec(t.slice(i));
      if (!u || !u[0] || (!u[1] && !u[2])) break;
      const nxc = t.slice(i + u[0].length);
      if (/^[頁首節歲年人個次天位分倍]/.test(nxc) || (!any && !u[2] && !/^[）)，,、；;。]/.test(nxc))) break;
      if (u[1]) c = cnN(u[1]); else if (c == null) { if (nCh === 1) c = 1; else break; }
      const v1 = u[2] ? +u[2] : 0; let c2 = c, v2 = v1;
      if (u[3] || u[4]) { c2 = u[3] ? cnN(u[3]) : c; v2 = u[4] ? +u[4] : 0; }
      if (!(c >= 1 && c2 >= c && c2 <= nCh)) break;
      items.push({ b, c1: c, v1, c2, v2 }); c = c2; i += u[0].length; end = i;
      const n = /^[，,、]\s*/.exec(t.slice(i)); if (!n) break;
      const nx = t.slice(i + n[0].length);
      if (cont.test(nx) || !new RegExp(`^[${VR_CN}\\d]`).test(nx)) break;
      i += n[0].length;
    }
    if (items.length) { out.push({ s: st, e: end, r: items }); re.lastIndex = end; }
  }
  return out;
}
function vrWrap(root) {
  root.querySelectorAll('.bk-p[data-vr] .tx').forEach(tx => {
    const any = tx.closest('.bk-p').dataset.vr === '1', hits = vrFind(tx.textContent, any);
    for (let h = hits.length - 1; h >= 0; h--) {   // 從後面包，前面的位置不會跑掉
      const { s: a, e: z, r } = hits[h], w = document.createTreeWalker(tx, NodeFilter.SHOW_TEXT);
      let pos = 0, n, sn = null, so = 0, en = null, eo = 0;
      while ((n = w.nextNode())) { const L = n.length;
        if (!sn && a < pos + L) { sn = n; so = a - pos; }
        if (sn && z <= pos + L) { en = n; eo = z - pos; break; }
        pos += L; }
      if (!sn || !en) continue;
      const rg = document.createRange(); rg.setStart(sn, so); rg.setEnd(en, eo);
      const sp = document.createElement('span'); sp.className = 'vlink'; sp.dataset.r = JSON.stringify(r);
      try { rg.surroundContents(sp); } catch (e) { /* 跨過劃記：不包 */ }
    }
  });
}
async function vrToggle(a) {
  const para = a.closest('.bk-p'), key = a.textContent;
  for (let el = para.nextElementSibling; el && el.classList.contains('vr-box'); el = el.nextElementSibling)
    if (el.dataset.k === key) { el.remove(); a.classList.remove('on'); return; }
  let last = para; while (last.nextElementSibling && last.nextElementSibling.classList.contains('vr-box')) last = last.nextElementSibling;
  const box = document.createElement('div'); box.className = 'vr-box'; box.dataset.k = key;
  box.innerHTML = `<div class="vr-h"><b>${esc(key)}</b><button class="vr-x" type="button" aria-label="收起">收起 ▴</button></div><div class="vr-b muted small">經文載入中…</div>`;
  last.after(box); a.classList.add('on');
  box.querySelector('.vr-x').onclick = () => { box.remove(); a.classList.remove('on'); };
  try {
    const parts = [];
    for (const x of JSON.parse(a.dataset.r)) for (let c = x.c1; c <= x.c2; c++) {
      const ix = CHAPTERS.findIndex(([n, k]) => n === BOOKS[x.b - 1][0] && k === c);
      const d = await getJSON(`api/bible?b=${x.b}&c=${c}&v=3`, `bv3-${ix}`);
      const vs = d.verses.filter(v => !(c === x.c1 && x.v1 && v.v < x.v1) && !(c === x.c2 && x.v2 && v.v > x.v2));
      parts.push(`<div class="vr-c">${esc(BOOKS[x.b - 1][0])} ${c}${x.v1 && x.c1 === x.c2 ? ':' + x.v1 + (x.v2 > x.v1 ? '-' + x.v2 : '') : ''}</div>` + vs.map(v => `<p><sup>${v.v}</sup>${esc(vText(v))}</p>`).join(''));
    }
    box.querySelector('.vr-b').className = 'vr-b'; box.querySelector('.vr-b').innerHTML = parts.join('');
  } catch (e) { box.querySelector('.vr-b').textContent = navigator.onLine ? '讀不到經文' : '離線中，無法載入經文'; }
}
document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('.vlink'); if (!a || !getSelection().isCollapsed) return; e.stopPropagation(); e.preventDefault(); vrToggle(a); }, true);
var gdTocs = {}, gdTocP = {};   // nt：新約讀經指引（進階版）；ot：舊約讀經指引 → [{p, t, wk, d, r, rg}]
const GD_NAME = { nt: '新約指引', ot: '舊約指引' };
function gdLoad(k) {
  if (gdTocs[k] || gdTocP[k]) return gdTocP[k];
  return gdTocP[k] = getJSON(`api/gd?toc=1${k === 'ot' ? '&b=ot' : ''}`, 'gdtoc3-' + k).then(async j => {
    const tt = await toTrad(j.days.map(x => x.t)); let wk = 0;
    let bk = '';   // 標題漏了書名（「四十28~四一26」）就沿用前一天的
    gdTocs[k] = j.days.map((x, i) => { const t = tt[i], [d, r] = t.split('：'); if (d === '第一天' || !wk) wk++; const b = (r.match(/^[^\d一二三四五六七八九十〇]+/) || [])[0]; if (b && BK_ID[b]) bk = b; return { p: x.p, t, wk, d, r: b ? r : bk + r, rg: gdRange(r, bk) }; });
    if (current === 'today') { keepScroll = true; render(); }
  }).catch(() => { gdTocP[k] = null; });
}
const gdName = x => `第${zhNum(x.wk)}週・${x.d}`;
const gdF = k => k === 'ot' ? 'gdo' : 'gd';   // 進度存在 BP().gd／BP().gdo
// 還沒設過指引進度：從讀到的那章開始
function gdPos(k) {
  const P = BP(), f = gdF(k); if (P[f] != null) return P[f];
  const T = gdTocs[k], nx = trackDay(k).next, i = T.findIndex(x => x.rg.length && x.rg[x.rg.length - 1].c >= nx);
  return P[f] = Math.max(0, i);
}
// 今天勾讀完的章
function bpToday() { const d = BP().td; return d && d.d === today() ? d.c : []; }
function ring(pct, label, cls = '') {
  const C = 2 * Math.PI * 22;
  return `<div class="ring2 ${cls}"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="22" class="bg"/><circle cx="26" cy="26" r="22" class="fg"
    stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - Math.min(1, pct))}"/></svg><b>${label}</b></div>`;
}
function bibleCard() {
  const e = todayEntry('bible');
  const s = streak('bible');
  const lm = db.bpMode === 'lamb', L = curLamb();
  const ts = lm && !L ? [] : TRACKS.map(([k]) => trackDay(k));
  const done = bpToday().length;
  const gd = BP().way === 'gd' && !(lm && !L); if (gd) ['nt', 'ot'].forEach(k => gdTocs[k] || gdLoad(k));
  const way = lm && !L ? '' : `<div class="seg bp-way"><button data-act="bp-way" data-v="ch" class="${gd ? '' : 'on'}">章節</button><button data-act="bp-way" data-v="gd" class="${gd ? 'on' : ''}">指引</button></div>`;
  const who = `<div class="seg-row bp-segs"><div class="seg bp-who"><button data-act="bp-mode" data-v="self" class="${lm ? '' : 'on'}">自己進度</button><button data-act="bp-mode" data-v="lamb" class="${lm ? 'on' : ''}">陪小羊</button></div>${way}</div>`
    + (lm ? `<div class="bp-lambs">${lambs().map(x => `<button class="chip ${L && x.id === L.id ? '' : 'ghost'}" data-act="bp-lamb" data-v="${x.id}">${esc(x.name)}</button>`).join('')}</div>` : '')
    + (lm && !lambs().length ? `<div class="btns"><button class="btn ghost" data-act="lamb-add">＋ 新增小羊</button></div>` : '');
  return `
  <section class="card task ${e ? 'is-done' : ''}">
    <div class="task-h">
      <span class="task-ic">${SVG.bible}</span>
      <div class="task-t">讀經${s ? `<span class="streak">連續 ${s} 天</span>` : ''}<div class="task-sub">${L ? `陪${esc(L.name)}・` : ''}${done ? `今日讀了 ${done} 章` : '從讀到的地方接下去'}</div></div>
      ${bell('bible')}<button class="status" data-act="toggle" data-key="bible" aria-label="打卡">${e ? SVG.check : ''}</button>
    </div>
    ${who}
    ${lm && !L ? (lambs().length ? '' : '<p class="muted small bp-empty">按「＋ 新增小羊」，取個名字，就能記他讀到哪裡。</p>') : `<div class="bp-stats">
      ${ts.map(t => { if (gd) { const T = gdTocs[t.k]; if (!T) return `<div class="bp-go"><div class="muted small">指引載入中…</div></div>`; const gi = gdPos(t.k), x = T[Math.min(gi, T.length - 1)], fin = gi >= T.length, pct = gi / T.length; return `
      <button class="bp-go" data-k="${t.k}" ${fin ? 'data-act="gd-reset"' : `data-act="gd-open" data-v="${gi}"`}>${ring(pct, Math.floor(pct * 100) + '%', t.k === 'nt' ? 'dark' : '')}<div><div class="bp-t">${GD_NAME[t.k]}${fin ? '' : ' ›'}</div><div class="muted small">${fin ? '讀完一遍・點這裡再讀一遍' : gdName(x)}</div><div class="muted small">${fin ? '' : esc(x.r)}</div></div></button>`; }
      const n = BP().read.filter(i => i >= t.from && i < t.to).length; const pct = n / t.len; return `
      <button class="bp-go" ${t.finished ? `data-act="bp-reset" data-key="${t.k}"` : `data-act="ch-open" data-v="${t.next}"`}>${ring(pct, Math.floor(pct * 100) + '%', t.k === 'nt' ? 'dark' : '')}<div><div class="bp-t">${t.name}${t.finished ? '' : ' ›'}</div><div class="muted small">${n} / ${t.len} 章</div><div class="muted small">${t.finished ? '讀完一遍・點這裡再讀一遍' : `下一章 ${BK_SHORT[bookNo(CHAPTERS[t.next][0]) - 1]} ${CHAPTERS[t.next][1]}`}</div></div></button>`; }).join('')}
    </div>
    <details class="fold-in mr-set">
      <summary>設定進度</summary>
      ${ts.map(t => { const [cb, cc] = CHAPTERS[Math.min(t.start, t.to - 1)]; const bs = t.k === 'ot' ? [0, 39] : [39, 66]; return `
      <form id="bpForm2" data-k="${t.k}">
        <label class="f">${t.name}今天從哪裡讀</label>
        <div class="row">
          <div><select name="book">${BOOKS.slice(...bs).map(([b], i) => `<option value="${i + bs[0]}" ${b === cb ? 'selected' : ''}>${b}</option>`).join('')}</select></div>
          <div><input type="number" name="ch" min="1" max="150" value="${cc}" inputmode="numeric" aria-label="章" required></div>
        </div>
        <div class="btns"><button class="btn ghost danger-t" type="button" data-act="bp-reset" data-key="${t.k}">清除${t.name}進度</button><button class="btn ghost" type="submit">儲存${t.name}</button></div>
      </form>`; }).join('')}
      ${gd ? ['ot', 'nt'].filter(k => gdTocs[k]).map(k => `<form id="gdForm" data-k="${k}"><label class="f">${GD_NAME[k]}從哪一天開始</label><select name="gi">${gdTocs[k].map((x, i) => `<option value="${i}" ${i === gdPos(k) ? 'selected' : ''}>${gdName(x)}　${esc(x.r)}</option>`).join('')}</select>
        <div class="btns"><button class="btn ghost" type="submit">儲存${GD_NAME[k]}進度</button></div></form>`).join('') : ''}
      <p class="muted small">之後從${L ? '讀到' : '你讀到'}的地方自動接下去，沒讀完的隔天會留著。</p>
    </details>
    ${L ? `<details class="fold-in mr-set"><summary>管理小羊</summary>
      <form id="lambForm"><label class="f">小羊名字</label><div class="row"><div><input type="text" name="name" value="${esc(L.name)}" maxlength="20" required></div></div>
        <div class="btns"><button class="btn ghost danger-t" type="button" data-act="lamb-del">刪除${esc(L.name)}</button><button class="btn ghost" type="submit">改名</button></div></form>
      <div class="btns"><button class="btn ghost" type="button" data-act="lamb-add">＋ 新增小羊</button></div></details>` : ''}`}
  </section>`;
}
function checkBibleDone() {
  // 今天有讀任何一章就算讀經打卡
  const c = bpToday().slice().sort((a, b) => a - b);
  const e = todayEntry('bible');
  const prog = c.length ? chRange(c[0], c[c.length - 1]) : '';
  if (c.length && !e) { db.bible.push({ id: uid(), date: today(), progress: prog, word: '', auto: 1 }); toast('今日讀經打卡'); }
  else if (e && e.auto) { if (c.length) e.progress = prog; else db.bible = db.bible.filter(x => x !== e); }
}
function readChapter(i, force) {
  const set = new Set(BP().read);
  const t = today(); if (!BP().td || BP().td.d !== t) BP().td = { d: t, c: [] };
  if (set.has(i) && !force) { set.delete(i); BP().td.c = BP().td.c.filter(x => x !== i); }
  else { set.add(i); if (!BP().td.c.includes(i)) BP().td.c.push(i); }
  BP().read = [...set];
  if (!curLamb()) checkBibleDone();   // 陪小羊讀的不算自己的打卡
  save();
}

/* ---------- 生命讀經 ---------- */
// 像書報一樣：選卷、選篇，記錄讀到哪一篇、哪一段
const lsRead = () => db.ls.read || (db.ls.read = []);
const lsName = b => BOOKS[b - 1][0];
function lifeCard() {
  const e = todayEntry('lifestudy');
  const s = streak('lifestudy');
  const co = db.ls.mode === 'co';
  const { b, m } = db.ls, t = db.ls.titles[`${b}_${m}`];
  const started = lsRead().length || db.ls.at != null;
  let row;
  if (co) {
    const g = coToday();
    if (!gsWeeks && !gsLoading) loadGsWeeks();
    coTot(coAnchor().b);
    {
      const k = coKey(g), title = (db.ls.coTitles || {})[k];
      const a = coDay(g.k, 1);
      row = `<div class="bk-row"><b>${gsDay(g.n)}${title ? `<span class="muted small gs-sub">${esc(title)}</span>` : ''}</b><span class="bk-chips"><button class="chip ghost" data-act="gs-week">本週</button><button class="chip" data-act="gs-open">${coRead().includes(k) ? '再讀' : '讀今天'}</button></span></div>` + `<details class="fold-in mr-set co-set"><summary>設定共追進度</summary>
        <form id="coForm">
          <p class="muted small">共追：兩篇分 6 天（一篇 3 天）</p>
          <label class="f">本週從哪一篇開始</label>
          <div class="row">
            <div><select name="book">${BOOKS.map((x, i) => `<option value="${i + 1}" ${i + 1 === a.b ? 'selected' : ''}>${x[0]}</option>`).join('')}</select></div>
            <div><input type="number" name="m" min="1" max="200" value="${a.m}" inputmode="numeric" aria-label="篇" required></div>
          </div>
          <div class="btns"><button class="btn ghost" type="submit">儲存</button></div>
        </form></details>`;
    }
  } else row = `<div class="bk-row"><button class="bk-title" data-act="ls-open">${t ? esc(t) : `第${zhNum(m)}篇`}<span class="bk-go">›</span></button><span class="bk-chips"><button class="chip ghost" data-act="ls-toc">目錄</button></span></div>`;   // 點標題就打開、跳到上次讀到的段落
  return `
  <section class="card task ${e ? 'is-done' : ''}">
    <div class="task-h">
      <span class="task-ic">${SVG.lifestudy}</span>
      <div class="task-t">生命讀經${s ? `<span class="streak">連續 ${s} 天</span>` : ''}<div class="task-sub">${co ? '共追・' + esc(uwTitle(coToday().k)) : esc(lsName(b)) + '生命讀經'}</div></div>
      ${bell('lifestudy')}<button class="status" data-act="toggle" data-key="lifestudy" aria-label="打卡">${e ? SVG.check : ''}</button>
    </div>
    <div class="seg ls-mode"><button class="${co ? 'on' : ''}" data-act="ls-mode" data-v="co">共追</button><button class="${co ? '' : 'on'}" data-act="ls-mode" data-v="self">自己讀</button></div>
    ${row}
  </section>`;
}

/* ---------- 生命讀經・共追（花東眾召會每日生命讀經追求） ---------- */
const gsDay = d => '第' + '一二三四五六'[d - 1] + '日';
const coRead = () => db.ls.coRead || (db.ls.coRead = []);
let gsWeeks = null, gsLoading = false, gsErr = '';
function loadGsWeeks(force) {
  const c = JSON.parse(localStorage.getItem(STORE + '-gs') || 'null');
  if (c && !force) { gsWeeks = c.weeks; if (Date.now() - c.t < 3 * 3600e3) return Promise.resolve(gsWeeks); }
  gsLoading = true;
  return fetch('api/gs').then(r => r.json().then(d => { if (!r.ok) throw new Error(d.error || '讀取失敗'); return d; }))
    .then(d => { gsWeeks = d.weeks; gsErr = ''; try { localStorage.setItem(STORE + '-gs', JSON.stringify({ t: Date.now(), weeks: d.weeks })); } catch (e) {} })
    .catch(e => { if (!gsWeeks) gsErr = navigator.onLine ? e.message : '離線中，無法載入共追進度'; })
    .finally(() => { gsLoading = false; if (current === 'today' && !document.querySelector('dialog[open]')) { keepScroll = true; render(); } })
    .then(() => gsWeeks);
}
// 共追：錨點＝某個週一從哪一卷第幾篇開始；每週兩篇，一篇分三日（週一~週六 → 第一~六日，主日 → 第六日）
// 2026/12/14 那週＝以弗所書第31＋32篇。網站有那一日就用網站的，沒有就從生命讀經原文自己分成三日
const CO_DEF = { mon: '2026-12-14', b: 49, m: 31 };
const bookNoOf = name => BOOKS.findIndex(x => x[0] === name) + 1;
function coAnchor() {
  const a = db.ls.coAnchor;
  if (a && a.b) return a;
  if (!gsWeeks) { const c = JSON.parse(localStorage.getItem(STORE + '-gs') || 'null'); if (c) gsWeeks = c.weeks; }
  if (gsWeeks) {   // 舊資料（網站日子編號）換成書卷＋篇
    const x = a && a.i != null ? msgAt(a.i) : null, b = x && bookNoOf(x.book);
    db.ls.coAnchor = b ? { mon: a.mon, b, m: x.m } : { ...CO_DEF };
    const old = k => { const [w, d] = k.split('-').map(Number), i = gsIdx(w, d), y = msgAt(i); return y && bookNoOf(y.book) ? `${bookNoOf(y.book)}_${y.m}_${i % 3}` : null; };
    db.ls.coRead = coRead().map(k => /^\d+-\d+$/.test(k) ? old(k) : k).filter(Boolean);
    const T = db.ls.coTitles || {}; db.ls.coTitles = {}; for (const k in T) { const n = /^\d+-\d+$/.test(k) ? old(k) : k; if (n) db.ls.coTitles[n] = T[k]; }
    save(); return db.ls.coAnchor;
  }
  return CO_DEF;
}
const gsPos = i => ({ w: Math.floor(i / 6) + 1, d: (i % 6) + 1 });
const gsIdx = (w, d) => (w - 1) * 6 + d - 1;
const curK = () => Math.round((mondayOf(new Date()) - parseYmd(coAnchor().mon)) / (7 * 864e5));
// 第 k 個共追週（相對錨點）的第 n 日 → { b, m, p }（p＝這篇的第幾段，0~2）
function coDay(k, n) {
  const a = coAnchor(); let b = a.b, m = a.m + 2 * k + (n > 3 ? 1 : 0);
  const T = db.ls.tot || {};
  while (T[b] && m > T[b] && b < 66) { m -= T[b]; b++; }       // 超過本卷就接下一卷
  while (m < 1 && b > 1 && T[b - 1]) { b--; m += T[b]; }
  return { k, n, b, m, p: (n - 1) % 3 };
}
const coKey = x => `${x.b}_${x.m}_${x.p}`;
const coName = x => BOOKS[x.b - 1][0];
function coToday() {
  const wd = new Date().getDay();
  return coDay(curK(), wd === 0 ? 6 : wd);
}
function coTot(b) {   // 書卷篇數（跨卷用）
  const T = db.ls.tot || (db.ls.tot = {});
  if (T[b] || coTot[b]) return; coTot[b] = 1;
  getLSToc(b).then(d => { T[b] = d.total; save(); if (current === 'today' && !document.querySelector('dialog[open]')) { keepScroll = true; render(); } }).catch(() => { coTot[b] = 0; });
}
// 網站上對應的那一日（沒有就 null）
function gsFind(x) {
  if (!gsWeeks) return null;
  const j = gsSeq().seq.findIndex(y => y.book === coName(x) && y.m === x.m);
  if (j < 0) return null;
  const pos = gsPos(j * 3 + x.p);
  return gsWeek(pos.w) ? pos : null;
}
// 原文一篇切三段：切在標題前（大標題優先），分量上下浮動沒關係；離三分點太遠才改切在段落之間
function coSplit(d, p) {
  const B = d.blocks, len = x => (x.p || x.h || '').length, tot = B.reduce((n, x) => n + len(x), 0) || 1;
  const pos = [0]; B.forEach((x, i) => { pos[i + 1] = pos[i] + len(x) / tot; });
  const cuts = [0];
  for (const t of [1 / 3, 2 / 3]) {
    const prev = cuts[cuts.length - 1];
    let best = -1, bs = Infinity;
    for (let i = prev + 1; i < B.length; i++) {
      if (!B[i].h || B[i - 1].h) continue;                       // 只切在標題前（連續標題切在第一個前面）
      const dist = Math.abs(pos[i] - t); if (dist > 0.17) continue;
      const sc = dist + (B[i].lv || 0) * 0.03;
      if (sc < bs) { bs = sc; best = i; }
    }
    if (best > 0) for (let j = best - 1; j > prev && pos[best] - pos[j] < 0.08; j--)   // 上面緊接著大一層的標題（如「壹」後面就是「一」）→ 從大標題切
      if (B[j].h && (B[j].lv || 0) < (B[best].lv || 0)) { best = j; while (best - 1 > prev && B[best - 1].h) best--; break; }
    if (best < 0) for (let i = prev + 1; i < B.length; i++) {      // 附近沒有標題：切在段落之間
      if (B[i - 1].h) continue;
      const sc = Math.abs(pos[i] - t); if (sc < bs) { bs = sc; best = i; }
    }
    cuts.push(best < 0 ? B.length : best);
  }
  cuts.push(B.length);
  return { ...d, title: d.title, blocks: B.slice(cuts[p], cuts[p + 1]), part: p };
}
// 網站每週兩篇：照書卷順序（羅、林前…）把每一篇排成一條，第 j 篇＝第 j*3 個日子起的三日
let gsSeqC = null;
function gsSeq() {
  if (gsSeqC && gsSeqC.src === gsWeeks) return gsSeqC;
  const minw = {}, max = {};
  gsWeeks.forEach(w => { minw[w.book] = Math.min(minw[w.book] || 1e9, w.w); (w.t.match(/\d+/g) || []).forEach(n => { max[w.book] = Math.max(max[w.book] || 0, +n); }); });
  const order = Object.keys(minw).sort((a, b) => minw[a] - minw[b]);
  const W = Math.max(...gsWeeks.map(w => w.w)), seq = [];
  let bi = 0, m = 1;
  for (let j = 0; j < 2 * W; j++) { seq.push({ book: order[bi], m }); if (m >= max[order[bi]] && bi < order.length - 1) { bi++; m = 1; } else m++; }
  return (gsSeqC = { src: gsWeeks, order, max, seq });
}
const msgAt = i => gsSeq().seq[Math.floor(i / 3)];
function uwTitle(k) {
  const m1 = coDay(k, 1), m2 = coDay(k, 4); if (m1.m < 1) return '';
  return m1.b === m2.b ? `${coName(m1)}第${m1.m}～${m2.m}篇` : `${coName(m1)}第${m1.m}篇＋${coName(m2)}第${m2.m}篇`;
}
const gsWeek = n => gsWeeks && gsWeeks.find(x => x.w === n);
// 同一週可能有兩個書卷的頁面，有日子的那個才是
async function gsDaysW(n) {
  for (const w of gsWeeks.filter(x => x.w === n)) { const d = await gsDays(w); if (d.length) return d; }
  return [];
}
async function gsDays(w) {
  if (w.days.length) return w.days;
  const d = await getJSON('api/gs?w=' + encodeURIComponent(w.u), 'gsw' + w.w + w.book);
  w.days = d.days; return d.days;
}
function openGsWeek(k) {
  if (k == null) k = coToday().k;
  ts = { kind: 'gs', view: 'toc', tw: k, data: { days: [1, 2, 3, 4, 5, 6].map(n => coDay(k, n)) } };
  const dlg = document.getElementById('textSheet');
  if (!dlg.open) dlg.showModal();
  renderText();
}
async function openCo(k, n) {
  const dlg = document.getElementById('textSheet');
  dlg.innerHTML = `<div class="rd-head"><div class="grab"></div><div class="rd-row"><div class="rd-t">載入中…</div><button class="x" data-ts="close" aria-label="關閉">✕</button></div></div><div class="rd-body"><div class="muted center pad">載入中…</div></div>`;
  if (!dlg.open) dlg.showModal();
  const x = coDay(k, n), arg = { k, n, x, w: 0, d: 0 };
  ts = { kind: 'gs', arg };
  const fail = e => { if (ts.arg === arg) dlg.querySelector('.rd-body').innerHTML = `<div class="muted center pad">${esc(navigator.onLine ? e.message : '離線中，無法載入')}</div>`; };
  try {
    if (!gsWeeks) await loadGsWeeks();
    const pos = gsFind(x);
    let day = null;
    if (pos) { try { day = (await gsDaysW(pos.w)).find(y => y.d === pos.d); } catch (e) {} }
    let data;
    if (day) { data = await getJSON('api/gs?u=' + encodeURIComponent(day.u), `gs4-${pos.w}-${pos.d}`); arg.w = pos.w; arg.d = pos.d; }
    else {
      const d = await getLS(x.b, x.m);
      if (d.b !== x.b) { (db.ls.tot || (db.ls.tot = {}))[x.b] = x.m - d.m; save(); }   // 跨卷了：記下本卷篇數
      data = coSplit(d, x.p);
    }
    if (ts.arg !== arg) return;
    const tt = db.ls.coTitles || (db.ls.coTitles = {}), key = coKey(x), t = data.title + (arg.w ? '' : `（${x.p + 1}/3）`);
    if (tt[key] !== t) { tt[key] = t; save(); }
    ts.data = data; renderText();
  } catch (e) { fail(e); }
}
// 生命讀經問答（斗六市召會週訊）：照當天內容挑題目
const zhToN = s => { const Z = '〇一二三四五六七八九'; let n = 0, c = 0; for (const ch of s) { const i = Z.indexOf(ch); if (i >= 0) c = i; else if (ch === '十') { n += (c || 1) * 10; c = 0; } else if (ch === '百') { n += (c || 1) * 100; c = 0; } } return n + c; };
const VAR = { 裡: '裏', 著: '着', 為: '爲', 祂: '他', 牠: '他', 纔: '才', 甚: '什', 麽: '麼', 祕: '秘', ㄧ: '一' };
const norm = t => t.replace(/[裡著為祂牠纔甚麽祕ㄧ]/g, c => VAR[c]).replace(/[^\u4e00-\u9fff]/g, '');
function qaStore() { return JSON.parse(localStorage.getItem(STORE + '-qa') || '{"t":0,"m":{}}'); }
let qaLoading = false;
function loadQA() {
  const st = qaStore();
  if (qaLoading || Date.now() - st.t < 3 * 3600e3) return;
  qaLoading = true;
  fetch('api/gs?qa=1').then(r => r.json()).then(d => {
    if (!d.msgs && !d.all) return;
    const s2 = qaStore(); s2.t = Date.now();
    (d.all || []).forEach(x => { s2.m[`${x.book}|${x.m}`] = { title: x.title, qs: x.qs }; });   // 伺服器存的歷史
    d.msgs.forEach(x => { s2.m[`${d.book}|${x.m}`] = { title: x.title, qs: x.qs }; });   // 舊的留著，新的補上
    localStorage.setItem(STORE + '-qa', JSON.stringify(s2));
    if (ts && ts.kind === 'gs' && ts.data && ts.view !== 'toc') { const b = document.querySelector('#textSheet .rd-body'), y = b && b.scrollTop; renderText(); if (b) document.querySelector('#textSheet .rd-body').scrollTop = y; }
  }).catch(() => {}).finally(() => { qaLoading = false; });
}
function dayQs(wk, d, dd) {
  const t = (d.title || '').match(/^第([一二三四五六七八九十百〇]+)篇/); if (!t) return [];
  const m = zhToN(t[1]), msg = qaStore().m[`${wk.book}|${m}`];
  if (!msg || !msg.qs.length) return [];
  const text = norm(d.blocks.map(x => x.p || x.h || '').join(''));
  // 答案有三成以上的句子出現在當天內容裡，就是這天的題目
  const score = q => { const a = norm(q.a); let n = 0, all = 0; for (let i = 0; i + 8 <= a.length; i += 4, all++) if (text.includes(a.slice(i, i + 8))) n++; return all ? n / all : 0; };
  const hit = msg.qs.map((q, i) => [i, score(q)]).filter(([, n]) => n >= 0.3).map(([i]) => i);
  const idx = hit.length ? hit : msg.qs.length === 3 ? [(dd - 1) % 3] : [];
  return idx.map(i => ({ key: `${wk.book}|${m}|${i}`, q: msg.qs[i].q }));
}
function qaHtml(wk, d, dd) {
  loadQA();
  const qs = dayQs(wk, d, dd); if (!qs.length) return '';
  const A = db.qaAns || {};
  return `<div class="card qa"><div class="qa-t">生命讀經問答</div>${qs.map(x => `<div class="qa-q">${esc(x.q)}</div>
    <textarea data-qa="${esc(x.key)}" rows="3" placeholder="寫下回答">${esc(A[x.key] || '')}</textarea>`).join('')}
    <div class="muted small qa-st">打字會自動儲存</div></div>`;
}
function gsCheckin(k, n, title) {
  const progress = `共追 ${title || uwTitle(k) + gsDay(n)}`.trim();
  const e = todayEntry('lifestudy');
  if (e) e.progress = progress; else { db.lifestudy.push({ id: uid(), date: today(), progress, word: '' }); toast('打卡完成'); }
}
async function getJSON(url, cacheKey) {
  const c = JSON.parse(localStorage.getItem(STORE + '-txt') || '{}');
  if (c[cacheKey]) return c[cacheKey];
  const r = await fetch(url); const d = await r.json();
  if (!r.ok) throw new Error(d.error || '讀取失敗');
  const c2 = JSON.parse(localStorage.getItem(STORE + '-txt') || '{}'); const ks = Object.keys(c2); if (ks.length > 30) delete c2[ks[0]];
  c2[cacheKey] = d; try { localStorage.setItem(STORE + '-txt', JSON.stringify(c2)); } catch (e) {}
  return d;
}
const getLS = (b, m) => getJSON(`api/ls?b=${b}&m=${m}`, `ls${b}_${m}`).then(d => { if (d.total && (db.ls.tot || (db.ls.tot = {}))[d.b] !== d.total) { db.ls.tot[d.b] = d.total; save(); } if (db.ls.titles[`${d.b}_${d.m}`] !== d.title) { db.ls.titles[`${d.b}_${d.m}`] = d.title; save(); } return d; });
const getLSToc = b => getJSON(`api/ls?b=${b}&toc=1`, `lstoc${b}`);
async function openLSToc(b) {
  ts = { kind: 'ls', view: 'toc', tb: b || db.ls.b, data: null };
  const dlg = document.getElementById('textSheet');
  if (!dlg.open) dlg.showModal();
  dlg.innerHTML = `<div class="rd-head"><div class="grab"></div><div class="rd-row"><div class="rd-t">生命讀經目錄</div><button class="x" data-ts="close" aria-label="關閉">✕</button></div></div><div class="rd-body"><div class="muted center pad">載入中…</div></div>`;
  try { ts.data = await getLSToc(ts.tb); } catch (e) { dlg.querySelector('.rd-body').innerHTML = `<div class="muted center pad">${esc(navigator.onLine ? e.message : '離線中，無法載入')}</div>`; return; }
  renderText();
  const cur = document.getElementById('toc-' + (db.ls.m - 1)); if (cur && ts.tb === db.ls.b) cur.scrollIntoView({ block: 'center' });
}
function openLS(b, m) {
  if (b !== db.ls.b || m !== db.ls.m) Object.assign(db.ls, { b, m, at: null });
  save();
  openText('ls', { b, m });
}

/* ---------- 經文／生命讀經 全文 ---------- */
let ts = null;  // 目前開啟的內容 { kind, ... }
function openText(kind, arg) {
  ts = { kind, arg };
  const dlg = document.getElementById('textSheet');
  dlg.innerHTML = `<div class="rd-head"><div class="grab"></div><div class="rd-row"><div class="rd-t">載入中…</div><button class="x" data-ts="close" aria-label="關閉">✕</button></div></div><div class="rd-body"></div>`;
  dlg.showModal();
  (kind === 'bible' ? getJSON(`api/bible?b=${bookNo(CHAPTERS[arg][0])}&c=${CHAPTERS[arg][1]}&v=3`, `bv3-${arg}`) : kind === 'gd' ? gdGet(arg) : getLS(arg.b, arg.m))
    .then(d => {
      if (kind === 'ls' && (d.b !== db.ls.b || d.m !== db.ls.m) && db.ls.b === arg.b && db.ls.m === arg.m) { db.ls.b = d.b; db.ls.m = d.m; save(); }   // 跨到下一卷
      ts.data = d; renderText();
      if (ts.goV) { const vi = d.verses.findIndex(x => x.v === ts.goV); ts.goV = 0; if (vi >= 0) bvScroll(vi); }
      const at = kind === 'ls' && db.ls.at != null && document.getElementById('bp-' + db.ls.at);
      if (at) at.scrollIntoView({ block: 'center' });
    })
    .catch(e => { dlg.querySelector('.rd-body').innerHTML = `<div class="muted center pad">${esc(navigator.onLine ? e.message : '離線中，無法載入')}</div>`; });
}
async function gdGet({ k, i }) {
  await gdLoad(k); const T = gdTocs[k]; if (!T) throw new Error('指引目錄讀取失敗');
  const x = T[i]; if (!x) throw new Error('沒有這一天');
  const [pg, ...chs] = await Promise.all([getJSON(`api/gd?p=${x.p}${k === 'ot' ? '&b=ot' : ''}&v=3`, `gd3-${k}-${x.p}`), ...x.rg.map(r => getJSON(`api/bible?b=${bookNo(CHAPTERS[r.c][0])}&c=${CHAPTERS[r.c][1]}&v=3`, `bv3-${r.c}`))]);
  // 簡轉繁：把所有字串收起來一次轉
  const S = []; pg.secs.forEach(s => { S.push(s.h); s.items.forEach(it => it.forEach(p => typeof p === 'string' ? S.push(p) : S.push(p.r, p.c))); (s.qa || []).forEach(q => S.push(q.q, q.a)); });
  const TT = await toTrad(S); let n = 0;
  const secs = pg.secs.map(s => ({ h: TT[n++], items: s.items.map(it => it.map(p => typeof p === 'string' ? TT[n++] : { r: TT[n++], c: TT[n++] })), qa: (s.qa || []).map(() => ({ q: TT[n++], a: TT[n++] })) })).map(s => ({ ...s, items: s.items.filter(it => !(it.length === 1 && typeof it[0] === 'string' && />>\s*$|^回首頁$/.test(it[0].trim()))) }));
  const verses = [], full = [];
  x.rg.forEach((r, j) => {
    const vs = chs[j].verses, last = vs.length ? vs[vs.length - 1].v : 0;
    vs.filter(v => v.v >= r.a && (!r.z || v.v <= r.z)).forEach((v, n) => verses.push({ ...v, ch: r.c, head: n === 0 && x.rg.length > 1 ? chName(r.c) : '' }));
    if (r.a === 1 && (!r.z || r.z >= last)) full.push(r.c);   // 整章讀到底才算讀完那章
  });
  return { k, i, p: x.p, t: x.t, r: x.r, name: gdName(x), secs, verses, full };
}
const gdWho = () => (curLamb() || {}).id || 'me';
const gdKey = g => /^(\d+|q\d+)$/.test(g);   // 填空格、問答題
// 同一篇指引、別人（自己或其他小羊）的填空答案，自己優先、填得多的在前
function gdSrc(key) {
  const suf = key.slice(key.indexOf('|')), A = db.gdAns || {};
  return Object.keys(A).filter(k => k !== key && k.endsWith(suf) && k.slice(0, k.length - suf.length) && Object.keys(A[k]).some(gdKey))
    .map(k => { const w = k.slice(0, k.length - suf.length); return { k, r: A[k], n: w === 'me' ? '自己' : ((lambs().find(l => l.id === w) || {}).name || '小羊'), c: Object.keys(A[k]).filter(gdKey).length }; })
    .sort((a, b) => (b.n === '自己') - (a.n === '自己') || b.c - a.c);
}
function gdItem(it, key, n) {   // 填空：底線換成輸入格；經節／註解變成可點的小標
  const A = (db.gdAns || {})[key] || {};
  return it.map((p, j) => typeof p === 'string'
    ? p.split(/(_{2,}[　 ]*|(?<=[^\n　])　{2,}(?=[^\n]))/).map((s, q) => q % 2 ? (g => (v => `<input class="gd-in" data-gk="${esc(key)}" data-gi="${g}" value="${esc(v)}" style="width:${Math.max(4, [...v].length + 1)}em" autocomplete="off">`)(A[g] || ''))(n.i++) : esc(s)).join('')
    : `<button class="gd-r" data-ts="gdr" data-v="${n.k}-${j}">${esc(p.r)}</button>`).join('');
}
// 展開的經節／註解：內容也能劃記（重畫後保持展開）
const favRef = v => `${BK_SHORT[bookNo(CHAPTERS[v.ch][0]) - 1]}${CHAPTERS[v.ch][1]}:${v.v}`;
// 這一章（這一天）的註解（n）或串珠（x），照順序
// 經文的書名（章節：這一章；指引：第一節所在的書）
const tsBook = () => CHAPTERS[ts.kind === 'bible' ? ts.arg : ts.data.verses[0].ch][0];
function bvScroll(vi) {
  const dlg = document.getElementById('textSheet'), body = dlg.querySelector('.rd-body');
  let el = dlg.querySelector(`[data-pid="v${vi}"]`); if (!el || !body) return;
  while (el.previousElementSibling && el.previousElementSibling.classList.contains('bv-ol')) el = el.previousElementSibling;
  body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top - 12;
}
// 經文綱目（插在那節前面）
const bvOl = v => (v.o || []).map(o => `<div class="bv-ol bv-l${Math.min(o.l || 1, 5)}">${esc(o.t)}</div>`).join('');
const noteSeq = t => ts.data.verses.flatMap((v, vi) => (v.p || []).map((x, xi) => x && typeof x === 'object' && (t === 'n' ? x.n : x.x) ? { vi, xi } : null).filter(Boolean));
function nbGo(id, d) {
  const N = ts.nbOpen || {}, o = N[id]; if (!o || o.t !== 'note') return;
  const x = ts.data.verses[o.vi].p[o.xi], S = noteSeq(x.n ? 'n' : 'x'), k = S.findIndex(s => s.vi === o.vi && s.xi === o.xi), t = S[k + d]; if (!t) return;
  delete N[id]; const old = document.getElementById(id); if (old) old.hidden = true;
  const nid = 'nb-' + t.vi; N[nid] = { t: 'note', vi: t.vi, xi: t.xi, tag: t.vi + '-' + t.xi }; nbFill(nid);
  const nb = document.getElementById(nid); if (nb) nb.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
// 喜歡的經節：出處＋經文內容（今天範圍外的，去抓那一章）
const vText = v => (v.p || [v.t]).filter(x => typeof x === 'string').join('');
function favHtml(L) {
  if (!L.length) return '<div class="muted small gd-fv-empty">點上面經文的節數，就加進來</div>';
  return L.map(r => { const v = ts.data.verses.find(v => favRef(v) === r); return `<div class="gd-fv" data-r="${esc(r)}"><b>${esc(r)}</b> <span>${v ? esc(vText(v)) : '…'}</span><button class="gd-fx" data-ts="favx" data-r="${esc(r)}" aria-label="移出">✕</button></div>`; }).join('');
}
function favShow(L) {
  const box = document.querySelector('#textSheet .gd-favs'); if (!box) return;
  if (L) box.innerHTML = favHtml(L);
  box.querySelectorAll('.gd-fv').forEach(el => { const s = el.querySelector('span'); if (s.textContent !== '…') return;
    const m = el.dataset.r.match(/^(\D+?)(\d+):(\d+)$/), bi = m && BK_ID[m[1]];
    if (!bi) { el.remove(); return; }
    getJSON(`api/bible?b=${bi}&c=${m[2]}&v=3`, `bv3-${CHAPTERS.findIndex(([n, c]) => n === BOOKS[bi - 1][0] && c === +m[2])}`).then(d => { const v = d.verses.find(v => v.v === +m[3]); if (v) s.textContent = vText(v); else el.remove(); }).catch(() => el.remove());
  });
}
function nbFill(id) {
  const o = ts.nbOpen[id], box = document.getElementById(id); if (!o || !box) return;
  const marks = (db.hl[tsKey()] || {}).items || {};
  let head, text, pid, cls, nav = '';
  if (o.t === 'gdr') { const [si, ii, j] = o.v.split('-').map(Number), p = ts.data.secs[si].items[ii][j]; head = p.r; text = p.c; pid = 'r' + o.v; cls = 'fn'; }
  else {
    const v = ts.data.verses[o.vi], x = v.p[o.xi], tag = (x.n ? '註' : '串珠 ') + (x.n || x.x);
    head = `${ts.kind === 'gd' ? CHAPTERS[v.ch][1] : CHAPTERS[ts.arg][1]}:${v.v} ${tag}`; text = x.c; pid = `n${o.vi}-${o.xi}`; cls = x.n ? 'fn' : 'xr';
    const S = noteSeq(x.n ? 'n' : 'x'), k = S.findIndex(s => s.vi === o.vi && s.xi === o.xi);
    nav = `<span class="nb-nav"><button data-ts="nbgo" data-id="${id}" data-d="-1" ${k > 0 ? '' : 'disabled'} aria-label="上一個">‹</button><button data-ts="nbgo" data-id="${id}" data-d="1" ${k < S.length - 1 ? '' : 'disabled'} aria-label="下一個">›</button></span>`;
  }
  box.className = 'note-box ' + cls; box.hidden = false;
  box.innerHTML = `<div class="nb-h"><b>${esc(head)}</b>${nav}</div><div data-pid="${pid}"><span class="tx">${hlText(text, hlList(marks[pid]), pid)}</span></div>`;
}
function renderText() {
  const dlg = document.getElementById('textSheet');
  const d = ts.data;
  let title, sub, body, done, foot = '';
  const marks = (db.hl[tsKey()] || {}).items || {};
  if (ts.kind === 'gs' && ts.view === 'toc') {
    const k = ts.tw, mon = parseYmd(coAnchor().mon); mon.setDate(mon.getDate() + k * 7);
    const sun = new Date(mon); sun.setDate(sun.getDate() + 6);
    title = uwTitle(k); sub = `共追・${mon.getMonth() + 1}/${mon.getDate()}–${sun.getMonth() + 1}/${sun.getDate()}`;
    const g = coToday(), isNow = g.k === k;
    body = `<div class="gs-wk">${coDay(k - 1, 1).m >= 1 ? `<button class="btn ghost sm" data-ts="gsw" data-v="${k - 1}">‹ 上週</button>` : '<span></span>'}
        ${isNow ? '<span class="muted small">這是本週</span>' : `<button class="btn ghost sm" data-ts="gsnow" data-v="${k}">設成本週</button>`}
        <button class="btn ghost sm" data-ts="gsw" data-v="${k + 1}">下週 ›</button></div>
      <div class="toc">${d.days.map(x => { const key = coKey(x), dn = coRead().includes(key), t = (db.ls.coTitles || {})[key], cur = isNow && g.n === x.n;
        return `<button class="toc-i ${dn ? 'done' : ''} ${cur ? 'cur' : ''}" data-ts="coi" data-k="${k}" data-n="${x.n}"><span class="ls-ck">${dn ? SVG.check : ''}</span><span class="toc-n">${gsDay(x.n)}</span><span class="toc-t">${t ? esc(t) : esc(coName(x) + '第' + x.m + '篇（' + (x.p + 1) + '/3）')}</span>${cur ? '<span class="bk-flag">今天</span>' : ''}</button>`; }).join('')}</div>`;
    done = null;
  } else if (ts.kind === 'gs') {
    const { k: wk0, n: un, x: cx } = ts.arg, k = coKey(cx), wk = { book: coName(cx) }, dd = cx.p + 1;
    title = d.title || gsDay(un); sub = `共追・${uwTitle(wk0)}・${gsDay(un)}${ts.arg.w ? '' : `・原文第${dd}/3段`}`;
    // 原文的紅字照樣標紅，其他維持原樣
    const runs = (x, i) => { const L = hlList(marks['p' + i]); if (!x.r) return hlText(x.p, L, 'p' + i); let base = 0;
      return x.r.map(([t, c]) => { const h = hlText(t, L, 'p' + i, base); base += t.length; return c === 'r' ? `<span class="gs-r">${h}</span>` : h; }).join(''); };
    const one = (x, i) => x.h ? `<h4 class="${x.lv === 1 ? 'gs-sec' : x.lv === 3 ? 'bk-h gs-h3' : 'bk-h'}" id="bp-${i}">${x.r ? x.r.map(([t, c]) => c === 'r' ? `<span class="gs-r">${esc(t)}</span>` : esc(t)).join('') : esc(x.h)}</h4>`
      : `<div class="para bk-p ${/^當日讀經/.test(x.p) ? 'meta' : ''}" id="bp-${i}" data-pid="p${i}"><span class="tx">${runs(x, i)}</span></div>`;
    // 當日綱目（禱讀前的藍字）收進同一個米色框
    const f = d.blocks.findIndex(x => x.h && x.lv === 1), top = f < 0 ? d.blocks.length : f;
    // 「當日讀經」那一段：收成一格綠色、可展開
    const r0 = d.blocks.findIndex(x => x.p && /^當日讀經/.test(x.p));
    let r1 = d.blocks.findIndex((x, i) => i > r0 && i < top && x.blue); if (r1 < 0) r1 = top;
    let html = '', box = '';
    d.blocks.forEach((x, i) => {
      if (r0 >= 0 && i === r0) { html += `<details class="gs-rd"><summary>${esc(x.p)}</summary>${d.blocks.slice(r0 + 1, r1).map((y, j) => `<div class="gs-rd-i" id="bp-${r0 + 1 + j}" data-pid="p${r0 + 1 + j}"><span class="tx">${runs(y, r0 + 1 + j)}</span></div>`).join('')}</details>`; return; }
      if (r0 >= 0 && i > r0 && i < r1) return;
      if (i < top && x.blue && !x.h) { box += `<div class="gs-ol-i" id="bp-${i}" data-pid="p${i}"><span class="tx">${runs(x, i)}</span></div>`; return; }
      if (box) { html += `<div class="gs-ol">${box}</div>`; box = ''; }
      html += one(x, i);
    });
    if (box) html += `<div class="gs-ol">${box}</div>`;
    body = html + qaHtml(wk, d, dd);
    foot = `<div class="bk-nav">
          ${un > 1 ? `<button class="btn ghost" data-ts="coi" data-k="${wk0}" data-n="${un - 1}">‹ 前一日</button>` : '<span></span>'}
          <button class="btn ghost" data-ts="gsweek">本週</button>
          <button class="btn" data-ts="gsnext">${coRead().includes(k) ? (un < 6 ? '下一日 ›' : '已讀完 ✓') : un < 6 ? '讀完・下一日 ›' : '讀完了'}</button>
        </div>`;
    done = null;
  } else if (ts.kind === 'gd') {
    title = d.name; sub = `${d.k === 'ot' ? '舊約讀經指引' : '新約讀經指引'}・${d.r}`;
    const key = `${gdWho()}|${d.k === 'ot' ? 'o' : ''}${d.p}`, n = { i: 0 }, A = (db.gdAns || {})[key] || {};
    const favL = ['f0', 'f1', 'f2'].map(j => A[j]).filter(Boolean).join('、').split(/[、，,\s]+/).filter(Boolean), favHas = r => favL.includes(r);
    const verses = `<h4 class="bk-h">讀經　${esc(d.r)}</h4><div class="verses">${d.verses.map((v, vi) => { let base = 0; const L = hlList(marks['v' + vi]); return `${v.head ? `<div class="gd-ch">${esc(v.head)}</div>` : ''}${bvOl(v)}<p data-pid="v${vi}"><sup class="vn gd-vn ${favHas(favRef(v)) ? 'on' : ''}" data-ts="fav" data-v="${vi}">${v.v}</sup><span class="tx">${(v.p || [v.t]).map((x, xi) => {
      if (typeof x === 'string') { const h = hlText(x, L, 'v' + vi, base); base += x.length; return h; }
      return `<sup class="${x.n ? 'fn' : 'xr'}" data-ts="note" data-v="${vi}" data-i="${xi}">${x.n || x.x}</sup>`; }).join('')}</span></p><div class="note-box" id="nb-${vi}" hidden></div>`; }).join('')}</div>`;
    // 順序：禱讀 → 經文 → 填空（問答）→ 參讀（小字）→ 禱告 → 結語
    const G = { pr: [], fill: [], ref: [], pray: [], end: [] };
    d.secs.forEach((s, si) => {
      const h = s.h, grp = /禱讀|重點經節/.test(h) ? 'pr' : /^參讀/.test(h) ? 'ref' : /^禱告/.test(h) ? 'pray' : /^結語/.test(h) ? 'end' : 'fill';
      const items = s.items.map((it, ii) => ({ it, ii }));
      // 填空最後一段常是「參讀：…」：移到參讀
      if (grp !== 'ref') items.filter(x => typeof x.it[0] === 'string' && /^參讀/.test(x.it[0])).forEach(x => { G.ref.push({ s, si, items: [x], h: '' }); items.splice(items.indexOf(x), 1); });
      G[grp].push({ s, si, items, h });
    });
    const paras = (g, cls) => g.items.map(({ it, ii }) => { n.k = `${g.si}-${ii}`; return `<div class="para gd-p ${cls}">${gdItem(it, key, n)}</div><div class="note-box" id="gdn-${g.si}-${ii}" hidden></div>`; }).join('');
    const fav = () => `<div class="gd-favs" data-gk="${esc(key)}">${favHtml(favL)}</div>`;
    const qa = g => g.s.qa.map((q, j) => `<div class="gd-q"><div class="gd-qt">${j + 1}. ${esc(q.q)}</div><textarea class="gd-ta" data-gk="${esc(key)}" data-gi="q${j}" rows="2" placeholder="寫下你的回答…">${esc(A['q' + j] || '')}</textarea>${q.a ? `<div class="muted small gd-hint">提示：${esc(q.a)}</div>` : ''}</div>`).join('');
    // 套用筆記：自己或其他小羊讀過這篇、有填空答案，可以一鍵帶入空著的格子
    const src = gdSrc(key);
    const can = src.some(x => Object.keys(x.r).some(g => gdKey(g) && !A[g]));
    const apply = can ? `<div class="gd-apply"><button class="btn ghost sm" data-ts="gdapply">套用筆記</button><span class="muted small">從${src.map(x => esc(x.n)).join('、')}帶入答案</span></div>` : '';
    body = apply + G.pr.map(g => `<h4>${esc(g.h)}</h4>${paras(g, '')}`).join('') + verses + `<h4>你喜歡的經節</h4>${fav()}`
      + G.fill.filter(g => !(/你喜歡/.test(g.h) && !g.items.length)).map(g => `<h4>${esc(g.h)}</h4>${g.s.qa && g.s.qa.length ? qa(g) : paras(g, 'gd-fill')}`).join('')
      + G.ref.map(g => g.items.map(({ it, ii }) => { n.k = `${g.si}-${ii}`; return `<div class="gd-ref muted small">${g.h ? esc(g.h) + '：' : ''}${gdItem(it, key, n)}</div><div class="note-box" id="gdn-${g.si}-${ii}" hidden></div>`; }).join('')).join('')
      + G.pray.map(g => `<h4>${esc(g.h)}</h4>${paras(g, '')}`).join('')
      + G.end.map(g => `<h4 class="bk-h gd-end">${esc(g.h.replace(/^結語[：:]?/, '結語　'))}</h4>${paras(g, '')}`).join('');
    done = (BP()[gdF(d.k)] || 0) > d.i;
    { const T = gdTocs[d.k] || [];   // 上一天／下一天
      foot = `<div class="bk-nav">${d.i > 0 ? `<button class="btn ghost" data-ts="gdd" data-v="${d.i - 1}">‹ 前一天</button>` : '<span></span>'}<button class="btn ghost" data-ts="gdtoc">每日目錄</button>${d.i < T.length - 1 ? `<button class="btn ghost" data-ts="gdd" data-v="${d.i + 1}">下一天 ›</button>` : '<span></span>'}</div>`; }
  } else if (ts.kind === 'bible') {
    title = chName(ts.arg); sub = '聖經恢復本';
    body = `<div class="verses">${d.verses.map((v, vi) => { let base = 0; const L = hlList(marks['v' + vi]); return `${bvOl(v)}<p data-pid="v${vi}"><sup class="vn">${v.v}</sup><span class="tx">${(v.p || [v.t]).map((x, xi) => {
      if (typeof x === 'string') { const h = hlText(x, L, 'v' + vi, base); base += x.length; return h; }
      return `<sup class="${x.n ? 'fn' : 'xr'}" data-ts="note" data-v="${vi}" data-i="${xi}">${x.n || x.x}</sup>`; }).join('')}</span></p><div class="note-box" id="nb-${vi}" hidden></div>`; }).join('')}</div>`;
    done = BP().read.includes(ts.arg);
  } else if (ts.kind === 'book') {
    const bk = bookFix(shelf().find(x => x.id === ts.arg)), N = bk.toc.length;
    if (ts.view === 'toc') {
      title = bk.title; sub = `目錄・共 ${N} 篇`;
      const tocBtn = (x, i, n, t) => `<button class="toc-i ${bk.done.includes(i) ? 'done' : ''} ${i === bk.ci ? 'cur' : ''}" id="toc-${i}" data-ts="ch" data-v="${i}">
        <span class="ls-ck">${bk.done.includes(i) ? SVG.check : ''}</span>${n < 0 || /^第.{1,4}[課篇章]|^說明$/.test(t) ? '' : `<span class="toc-n">第${zhNum(n + 1)}篇</span>`}<span class="toc-t">${esc(t)}</span>${i === bk.ci && (bk.at != null || bk.done.length) ? '<span class="bk-flag">讀到這</span>' : ''}</button>`;
      // 篇數多又分冊（標題「第一冊 靈修指微・序」）：照冊收合，點開才列各篇
      const grp = [];
      bk.toc.forEach((x, i) => { const m = x.t.match(/^(.+?)・(.+)$/), k = m ? m[1] : ''; const g = grp[grp.length - 1]; if (g && g.k === k) g.it.push(i); else grp.push({ k, it: [i] }); });
      const grouped = N > 30 && grp.length >= 3 && grp.length <= N / 3 && grp.every(g => g.k);
      body = (bk.done.length >= N ? `<div class="again"><b>這本讀完了 🎉</b><button class="btn sm" data-ts="bk-reset">再讀一遍</button></div>` : '') + `<div class="toc">${grouped
        ? grp.map(g => { const dn = g.it.filter(i => bk.done.includes(i)).length; return `<details class="toc-g"${g.it.includes(bk.ci) ? ' open' : ''}><summary><span class="toc-gt">${esc(g.k)}</span><span class="muted small">${dn ? `${dn} / ` : ''}${g.it.length} 篇</span></summary>${g.it.map(i => tocBtn(bk.toc[i], i, -1, bk.toc[i].t.slice(g.k.length + 1))).join('')}</details>`; }).join('')
        : bk.toc.map((x, i) => tocBtn(x, i, i, x.t)).join('')}</div>`
        + `<div class="bk-foot">${/^local:/.test(bk.url) ? '<span class="muted small">上傳的 PDF</span>' : `<a class="muted small" href="${esc(bk.url)}" target="_blank" rel="noopener">原文網址</a>`}<span class="bk-foot-b"><button class="btn ghost sm" data-ts="bk-reset">重新開始讀</button><button class="btn ghost sm" data-ts="bk-del">從書架移除</button></span></div>`;
      done = null;
    } else {
      const ci = ts.ci, isCur = ci === bk.ci;
      title = N > 1 ? bk.toc[ci].t : bk.title;
      sub = (N > 1 ? `${bk.title}・第 ${ci + 1} / ${N} 篇` : `共 ${d.paras.length} 段`);
      const pre = d.pre, W = bkWeek(d.paras, pre);
      const olHtml = ol => ol.map(x => { const k = x.indexOf('|'), l = k > 0 ? +x.slice(0, k) : 1; if (l === 0) return `<div class="bk-ol-d">${esc(x.slice(k + 1))}</div>`; return `<div class="bk-ol" style="padding-left:${(Math.min(l || 1, 6) - 1) * 1.1}em">${esc(k > 0 ? x.slice(k + 1) : x)}</div>`; }).join('');
      // 初信讀本「禱讀：路十九9，徒十六31 詩歌：…」→ 像晨興一樣的「禱讀」小標（詩歌小字放後面），下面幾句引號經文依序補上出處
      const vref = {}, pray = {};
      if (W) d.paras.forEach((p, i) => { const m = /^禱讀[:：]\s*(.*?)(?:\s*(詩歌[:：].*))?$/.exec(p); if (m) { pray[i] = m[2] || ''; const refs = m[1].split(/[，,；;]/).map(x => x.trim()).filter(Boolean); for (let j = i + 1; refs.length && j < d.paras.length && /^[“『「]/.test(d.paras[j]); j++) vref[j] = refs.shift(); } });
      const paraHtml = i => { const p = d.paras[i], at = isCur && i === bk.at;
        if (p.startsWith('§img:')) { const [src, alt] = p.slice(5).split('|'); return `<figure class="bk-fig" id="bp-${i}"><img src="${esc(src)}" alt="${esc(alt || '')}" loading="lazy"></figure>`; }
        if (i in pray) return `<h4 id="bp-${i}">禱讀${pray[i] ? `<span class="bk-hymn">${esc(pray[i])}</span>` : ''}</h4>`;
        if (p.startsWith('§fold:')) { const [h, ...tx] = p.slice(6).split('|'); return `<details class="bk-fold" id="bp-${i}"><summary>${esc(h)}</summary><div>${tx.map(x => `<p>${esc(x)}</p>`).join('')}</div></details>`; }
        const vr = /^data\//.test(bk.url) ? (i && /^§§(經文|背經|讀經)$/.test(d.paras[i - 1]) ? ' data-vr="1"' : ' data-vr="0"') : '';
        if (isHead(p) && !at) return `<h4 class="bk-h" id="bp-${i}">${esc(unHead(p))}</h4>`; return `<div${vr} class="para bk-p ${(W || /^data\//.test(bk.url)) && isVerse(unHead(p)) ? 'verse' : ''} ${at ? 'at' : ''}" id="bp-${i}" data-pid="b${i}" data-ts="bp" data-v="${i}">${at ? '<span class="bk-flag">讀到這裡</span>' : ''}${vref[i] ? `<span class="vref">${esc(vref[i])}</span> ` : ''}<span class="tx">${hlText(unHead(p), hlList(marks['b' + i]), 'b' + i)}</span></div>`; };
      if (W) {   // 晨興聖言體：綱目／週一…週六 分頁
        if (ts.wd == null) ts.wd = isCur && bk.at != null ? Math.max(0, W.findIndex(w => w.a != null && bk.at >= w.a && bk.at < w.b)) : 0;
        const w = W[ts.wd] || W[0];
        body = `<div class="seg bk-days">${W.map((x, k) => `<button data-ts="wd" data-v="${k}" class="${k === ts.wd ? 'on' : ''}">${esc(x.n)}</button>`).join('')}</div>`
          + (w.a == null ? (pre.read ? `<div class="bk-pre-b bk-read"><b>讀經：</b>${esc(pre.read)}</div>` : '') + `<div class="bk-pre-b bk-olw">${olHtml(pre.ol || [])}</div>`
            : Array.from({ length: w.b - w.a }, (_, j) => w.a + j).filter(i => i > w.a || !/^[週周][一二三四五六日]/.test(unHead(d.paras[i]))).map(i => paraHtml(i) + (/學習與光照/.test(w.n) && /[？?]\s*$/.test(d.paras[i]) ? bkAnsHtml(`${bk.id}|${ci}|${i}`) : '')).join(''));   // 初信讀本：每天的課名留著
      } else body = (pre ? (pre.read ? `<details class="bk-pre"><summary>讀經</summary><div class="bk-pre-b">${esc(pre.read)}</div></details>` : '')
        + ((pre.ol || []).length ? `<details class="bk-pre"><summary>綱目</summary><div class="bk-pre-b">${pre.ol.map(x => { const k = x.indexOf('|'), l = k > 0 ? +x.slice(0, k) || 1 : 1; return `<div class="bk-ol" style="padding-left:${(Math.min(l, 6) - 1) * 1.1}em">${esc(k > 0 ? x.slice(k + 1) : x)}</div>`; }).join('')}</div></details>` : '') : '')
        + (() => {   // 「參考資料」一律收到最下面、縮小、收合（段落編號不變，劃記照舊）
          const ref = new Set();
          d.paras.forEach((p, i) => { if (isHead(p) && /^(參考資料|參考書目|參讀)[:：]?$/.test(unHead(p).trim())) { ref.add(i); for (let j = i + 1; j < d.paras.length && !isHead(d.paras[j]) && !d.paras[j].startsWith('§'); j++) ref.add(j); }
            else if (/^參考資料[:：]/.test(p)) ref.add(i); });
          const main = d.paras.map((p, i) => ref.has(i) ? '' : paraHtml(i)).join('');
          const rp = [...ref].filter(i => !isHead(d.paras[i])).map(i => d.paras[i].replace(/^參考資料[:：]\s*/, ''));
          return main + (rp.length ? `<details class="bk-fold"><summary>參考資料</summary><div>${rp.map(x => `<p>${esc(x)}</p>`).join('')}</div></details>` : '');
        })();
      body += (N > 1 ? `<div class="bk-nav">
            ${ci > 0 ? `<button class="btn ghost" data-ts="ch" data-v="${ci - 1}">‹ 上一篇</button>` : '<span></span>'}
            <button class="btn ghost" data-ts="toc">目錄</button>
            ${W && ts.wd < W.length - 1 ? `<button class="btn" data-ts="wd" data-v="${ts.wd + 1}">${esc(W[ts.wd + 1].n)} ›</button>` : ci < N - 1 ? `<button class="btn" data-ts="next">讀完・下一篇 ›</button>` : `<button class="btn" data-ts="next">${bk.done.includes(ci) ? '已讀完 ✓' : '讀完這本'}</button>`}
          </div>` : `<div class="bk-foot">${/^local:/.test(bk.url) ? '<span class="muted small">上傳的 PDF</span>' : `<a class="muted small" href="${esc(bk.url)}" target="_blank" rel="noopener">原文網址</a>`}<button class="btn ghost sm" data-ts="bk-del">從書架移除</button></div>`);
      done = null;
    }
  } else if (ts.kind === 'dg') {
    title = d.title; sub = '職事文摘';
    const L = ts.list || [];
    body = (L.length > 1 ? `<div class="seg bk-days">${L.map((y, i) => `<button data-ts="dgi" data-v="${i}" class="${i === ts.i ? 'on' : ''}">${esc(y.title.split(/[：:]/)[0].slice(0, 8))}</button>`).join('')}</div>` : '') + d.blocks.map((x, i) => x.h ? (i ? `<h4 id="bp-${i}">${esc(x.h)}</h4>` : `<h4 class="bk-h" id="bp-${i}">${esc(x.h)}</h4>`)
      : `<div class="para bk-p" id="bp-${i}" data-pid="p${i}"><span class="tx">${hlText(x.p, hlList(marks['p' + i]), 'p' + i)}</span></div>`).join('')
      + (ts.i < L.length - 1 ? `<div class="bk-nav"><span></span><button class="btn" data-ts="dgi" data-v="${ts.i + 1}">下一篇：${esc(L[ts.i + 1].title.split(/[：:]/)[0].slice(0, 8))} ›</button></div>` : '');
    done = null;
  } else if (ts.view === 'toc') {
    const b = ts.tb;
    title = '生命讀經目錄'; sub = `${d.book || lsName(b) + '生命讀經'}・共 ${d.total} 篇`;
    body = `<select class="ls-book" data-ts-book>${BOOKS.map(([n], i) => `<option value="${i + 1}" ${b === i + 1 ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <div class="toc">${Array.from({ length: d.total }, (_, i) => { const m = i + 1, k = `${b}_${m}`, dn = lsRead().includes(k), cur = b === db.ls.b && m === db.ls.m, t = db.ls.titles[k];
        return `<button class="toc-i ${dn ? 'done' : ''} ${cur ? 'cur' : ''}" id="toc-${i}" data-ts="lsm" data-v="${m}">
          <span class="ls-ck">${dn ? SVG.check : ''}</span><span class="toc-n">第${zhNum(m)}篇</span><span class="toc-t">${t ? esc(t.replace(/^第.{1,6}篇\s*/, '')) : ''}</span>${cur ? '<span class="bk-flag">讀到這</span>' : ''}</button>`; }).join('')}</div>
      <div class="bk-foot"><span class="muted small">${Math.min(d.total, lsRead().filter(k => k.startsWith(b + '_')).length)} / ${d.total} 篇</span><button class="btn ghost sm danger-t" data-ts="ls-reset">清除這卷進度</button></div>`;
    const nd = lsRead().filter(k => k.startsWith(b + '_')).length;
    if (d.total && nd >= d.total) body = `<div class="again"><b>這卷讀完了 🎉</b><button class="btn sm" data-ts="ls-reset">再讀一遍</button></div>` + body;
    done = null;
  } else {
    const isCur = d.b === db.ls.b && d.m === db.ls.m;
    title = d.title; sub = `${d.book}・第 ${d.m} / ${d.total} 篇`;
    body = d.blocks.map((x, i) => { if (x.h) return `<h4 class="lv${x.lv}" id="bp-${i}">${esc(x.h)}</h4>`; const at = isCur && i === db.ls.at;
      return `<div class="para bk-p ${/^讀經[:：]/.test(x.p) ? 'meta' : ''} ${at ? 'at' : ''}" id="bp-${i}" data-pid="p${i}" data-ts="bp" data-v="${i}">${at ? '<span class="bk-flag">讀到這裡</span>' : ''}<span class="tx">${hlText(x.p, hlList(marks['p' + i]), 'p' + i)}</span></div>`; }).join('')
      + `<div class="bk-nav">
          ${d.m > 1 ? `<button class="btn ghost" data-ts="lsm" data-v="${d.m - 1}">‹ 上一篇</button>` : '<span></span>'}
          <button class="btn ghost" data-ts="lstoc">目錄</button>
          <button class="btn" data-ts="lsnext">${lsRead().includes(`${d.b}_${d.m}`) ? '下一篇 ›' : '讀完・下一篇 ›'}</button>
        </div>`;
    done = null;
  }
  // 綱目：這篇的小標題（點了跳過去）＋全書目錄
  const hasOl = ts.view !== 'toc' && (ts.kind === 'book' || ts.kind === 'ls' || ts.kind === 'gs' || ts.kind === 'bible' || ts.kind === 'gd');
  let ol = '';
  if (hasOl && ts.ol && ts.kind === 'gd' && ts.olTab !== 'bol') {   // 讀經指引：每日目錄（照週分），點一天就打開
    const T = gdTocs[d.k] || [], done = BP()[gdF(d.k)] || 0;
    let wk = 0;
    ol = `<div class="ol-pop bol gd-days"><div class="seg ol-tabs"><button class="on" data-ts="oltab" data-v="day">每日目錄</button><button data-ts="oltab" data-v="bol">整卷綱目</button></div>${T.map((x, i) => (x.wk !== wk ? `<div class="gd-wk">第${zhNum(wk = x.wk)}週</div>` : '') + `<button class="ol-i gd-di ${i === d.i ? 'cur' : ''}" data-ts="gdd" data-v="${i}">${i < done ? '<span class="gd-ok">✓</span>' : ''}${esc(x.d)}<span class="ol-r">${esc(x.r)}</span></button>`).join('')}</div>`;
  } else if (hasOl && ts.ol && (ts.kind === 'bible' || ts.kind === 'gd')) {
    const bk = tsBook(), cc = ts.kind === 'bible' ? [CHAPTERS[ts.arg][1]] : [...new Set(d.verses.map(v => CHAPTERS[v.ch][1]))];
    ol = `<div class="ol-pop bol">${ts.kind === 'gd' ? '<div class="seg ol-tabs"><button data-ts="oltab" data-v="day">每日目錄</button><button class="on" data-ts="oltab" data-v="bol">整卷綱目</button></div>' : ''}<div class="bol-t">${esc(bk)}　綱目</div>${!ts.bol ? '<div class="muted small">載入中…</div>' : ts.bol.length ? ts.bol.map(o => { const m = o.t.match(/^(.*)　(\S+)$/); return `<button class="ol-i bl${Math.min(o.l || 1, 5)} ${cc.includes(o.c) ? 'cur' : ''}" data-ts="bjump" data-c="${o.c}" data-v="${o.v}">${esc(m ? m[1] : o.t)}${m ? ` <span class="ol-r">${esc(m[2])}</span>` : ''}</button>`; }).join('') : '<div class="muted small">這卷書沒有綱目</div>'}</div>`;
  } else if (hasOl && ts.ol) {
    const heads = ts.kind === 'book' ? d.paras.map((p, i) => isHead(p) ? [i, unHead(p)] : null).filter(Boolean)
      : d.blocks.map((x, i) => x.h ? [i, x.h, x.lv] : null).filter(Boolean);
    const multi = ts.kind === 'ls' || ts.kind === 'gs' || bookFix(shelf().find(x => x.id === ts.arg)).toc.length > 1;
    ol = `<div class="ol-pop">${heads.map(([i, h, lv]) => `<button class="ol-i lv${lv || 1}" data-ts="jump" data-v="${i}">${esc(h)}</button>`).join('') || '<div class="muted small">這篇沒有小標題</div>'}
      ${multi ? `<button class="btn ghost ol-toc" data-ts="${ts.kind === 'gs' ? 'gsweek' : ts.kind === 'ls' ? 'lstoc' : 'toc'}">${ts.kind === 'gs' ? '本週目錄' : '全書目錄'}</button>` : ''}</div>`;
  }
  const trBox = document.getElementById('tour'), trIn = trBox && dlg.contains(trBox);
  dlg.innerHTML = `
  <div class="rd-head"><div class="grab"></div>
    <div class="rd-row">${hasOl ? `<button class="ol-btn ${ts.ol ? 'on' : ''}" data-ts="ol">綱目</button>` : ''}<div class="rd-tt"><div class="rd-t">${esc(title)}</div><div class="muted small">${esc(sub)}</div></div><button class="x" data-ts="close" aria-label="關閉">✕</button></div>
    ${auBar()}
    ${ol}
    ${ts.view === 'toc' ? '' : penHtml()}
  </div>
  <div class="rd-body ${pm ? 'pm' : ''}">${body}
    ${ts.view === 'toc' ? '' : noteHtml()}${foot}
    ${done === null ? '' : `<button class="btn done-btn ${done ? 'ghost' : ''}" data-ts="done">${done ? '已讀完 ✓' : '讀完了'}</button>`}
  </div>`;
  if (trIn) { dlg.appendChild(trBox); setTimeout(tourPlace, 30); }
  if (ts.nbOpen) Object.keys(ts.nbOpen).forEach(nbFill);
  if (ts.kind === 'gd') favShow();
  if (ts.kind === 'book') vrWrap(dlg);
    if (ts.kind === 'book' || ts.kind === 'ls' || ts.kind === 'gs') pnRender(dlg);
  { const c = ts.ol && dlg.querySelector('.ol-pop.bol .cur'); if (c) c.closest('.ol-pop').scrollTop = c.offsetTop - 80; }
  barScroll(dlg);  auAfter();
}
document.getElementById('textSheet').addEventListener('click', ev => {
  const dlg = ev.currentTarget;
  if (ev.target === dlg) return dlg.close();
  if (sharedClick(ev)) return;
  if (auTap(ev)) return;
  const b = ev.target.closest('[data-ts]');
  if (!b) return;
  if (b.dataset.ts === 'close') return dlg.close();
  if (/^au(-|$)/.test(b.dataset.ts)) return auClick(b);
  if (b.dataset.ts === 'bp') {   // 點段落 → 出現「讀到這裡」按鈕
    if (!getSelection().isCollapsed) return;
    const old = dlg.querySelector('.bk-mark'); if (old) { const same = old.parentNode === b; old.remove(); if (same) return; }
    b.insertAdjacentHTML('beforeend', `<button class="bk-mark" data-ts="bm" data-v="${b.dataset.v}">📍 讀到這裡</button>`);
    return;
  }
  if (b.dataset.ts === 'dgi') { if (AU.id && AU.id[0] === 'd') auStop(); mrOpt.di = +b.dataset.v; return openDigest(ts.list, +b.dataset.v); }
  if (b.dataset.ts === 'lstoc') return openLSToc(ts.data && ts.data.b);
  if (b.dataset.ts === 'gsweek') return openGsWeek(ts.arg ? ts.arg.k : ts.tw);
  if (b.dataset.ts === 'gsw') return openGsWeek(+b.dataset.v);
  if (b.dataset.ts === 'gsnow') { const x = coDay(+b.dataset.v, 1); db.ls.coAnchor = { mon: ymd(mondayOf(new Date())), b: x.b, m: x.m }; save(); toast('已設成本週'); return openGsWeek(0); }
  if (b.dataset.ts === 'coi') return openCo(+b.dataset.k, +b.dataset.n);
  if (b.dataset.ts === 'gsnext') {
    const { k: wk0, n, x } = ts.arg, k = coKey(x);
    if (!coRead().includes(k)) coRead().push(k);
    gsCheckin(wk0, n, (db.ls.coTitles || {})[k] || ts.data.title); save();
    if (n < 6) return openCo(wk0, n + 1);
    toast('本週讀完了'); return renderText();
  }
  if (b.dataset.ts === 'ol' && (ts.kind === 'bible' || ts.kind === 'gd') && !ts.ol && !ts.bol) {
    const n = bookNo(tsBook());
    getJSON(`api/bible?b=${n}&ol=1`, `bol-${n}`).then(r => { ts.bol = r.ol || []; if (ts.ol) renderText(); }).catch(() => { ts.bol = []; if (ts.ol) renderText(); });
  }
  if (b.dataset.ts === 'bjump') {
    const c = +b.dataset.c, v = +b.dataset.v, bk = tsBook(), ci = CHAPTERS.findIndex(([n, x]) => n === bk && x === c);
    const vi = ts.data.verses.findIndex(x => x.v === v && (ts.kind === 'bible' ? ts.arg === ci : x.ch === ci));
    if (vi < 0) { if (ci >= 0) { const keep = ts.bol; openText('bible', ci); ts.bol = keep; ts.goV = v; } return; }
    ts.ol = false; renderText(); bvScroll(vi); return;
  }
  if (b.dataset.ts === 'ol') { ts.ol = !ts.ol; const y = dlg.querySelector('.rd-body').scrollTop; renderText(); dlg.querySelector('.rd-body').scrollTop = y; return; }
  if (b.dataset.ts === 'jump') {
    const i = b.dataset.v; ts.ol = false; const y = dlg.querySelector('.rd-body').scrollTop; renderText();
    const body = dlg.querySelector('.rd-body'); body.scrollTop = y;
    const el = document.getElementById('bp-' + i); if (el) body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top - 12;
    return;
  }
  if (b.dataset.ts === 'lsm') return openLS(ts.view === 'toc' ? ts.tb : ts.data.b, +b.dataset.v);
  if (b.dataset.ts === 'lsnext') {
    const d = ts.data, k = `${d.b}_${d.m}`;
    if (!lsRead().includes(k)) lsRead().push(k);
    lsCheckin(d);
    return openLS(d.b, d.m + 1);   // 超過這卷的篇數，伺服器會接到下一卷
  }
  if (b.dataset.ts === 'bm') {
    ev.stopPropagation();
    const top = b.closest('.para').getBoundingClientRect().top;
    if (ts.kind === 'ls') {
      Object.assign(db.ls, { b: ts.data.b, m: ts.data.m, at: +b.dataset.v });
      lsCheckin(ts.data); save(); toast('已記錄讀到這裡');
    } else {
      if (ts.ci !== bookFix(shelf().find(x => x.id === ts.arg)).ci) shelf().find(x => x.id === ts.arg).ci = ts.ci;
      markBook(ts.arg, +b.dataset.v);
    }
    renderText();
    const nb = dlg.querySelector('.rd-body'), el = document.getElementById('bp-' + b.dataset.v);
    nb.scrollTop += el.getBoundingClientRect().top - top;
    return;
  }
  if (b.dataset.ts === 'ls-reset') {   // 生命讀經：這一卷讀過的篇清掉，從第一篇重新開始（打卡紀錄保留）
    const bb = ts.tb;
    if (!confirm(`清除${lsName(bb)}生命讀經的進度？\n讀過的篇都會清掉，從第一篇重新開始。\n打卡紀錄會保留。`)) return;
    db.ls.read = lsRead().filter(k => !k.startsWith(bb + '_'));
    db.ls.b = bb; db.ls.m = 1; db.ls.at = null;
    save(); toast('已清除，從第一篇重新開始'); renderText(); if (current === 'today') { keepScroll = true; render(); } return;
  }
  if (b.dataset.ts === 'bk-reset') {   // 讀到哪、讀完的篇清掉，從第一篇重新開始（劃記保留）；沒劃記的篇順便重抓
    if (!confirm('清除這本的閱讀紀錄？\n讀到哪、讀完的篇都會清掉，從第一篇重新開始。\n劃記和打卡紀錄會保留。')) return;
    const bk = bookFix(shelf().find(x => x.id === ts.arg));
    bk.done = []; bk.ci = 0; bk.at = null; delete bk.atN;
    bk.toc.forEach((x, i) => { if (!Object.keys((db.hl[bookHlKey(ts.arg, i)] || {}).items || {}).length) localStorage.removeItem(chKey(ts.arg, i)); });
    save(); toast('已清除，從第一篇重新開始'); renderText(); return;
  }
  if (b.dataset.ts === 'bk-del') {
    if (!confirm('從書架移除這本？（打卡紀錄會保留）')) return;
    const bk = bookFix(shelf().find(x => x.id === ts.arg));
    bk.toc.forEach((x, i) => localStorage.removeItem(chKey(ts.arg, i)));
    { const bk = shelf().find(x => x.id === ts.arg); if (bk && /^local:/.test(bk.url)) pdfDel(bk.url.slice(6)); }
    { const a = shelf(), j = a.findIndex(x => x.id === ts.arg); if (j >= 0) a.splice(j, 1); } save();
    return dlg.close();
  }
  if (b.dataset.ts === 'toc') return openToc(ts.arg);
  if (b.dataset.ts === 'ch') return openBook(ts.arg, +b.dataset.v);
  if (b.dataset.ts === 'wd') { ts.wd = +b.dataset.v; renderText(); document.querySelector('#textSheet .rd-body').scrollTop = 0; return; }
  if (b.dataset.ts === 'next') {
    const bk = bookFix(shelf().find(x => x.id === ts.arg)), ci = ts.ci;
    if (!bk.done.includes(ci)) bk.done.push(ci);
    bookCheckin(bk);
    if (ci < bk.toc.length - 1) { bk.ci = ci + 1; bk.at = null; delete bk.atN; save(); return openBook(ts.arg, ci + 1); }
    save(); toast('這本讀完了'); return renderText();
  }
  if (b.dataset.ts === 'nbgo') return nbGo(b.dataset.id, +b.dataset.d);
  if (b.dataset.ts === 'fav' || b.dataset.ts === 'favx') {   // 點經節號碼：加進／移出「你喜歡的經節」；卡片上的 ✕ 移出
    const box = dlg.querySelector('.gd-favs'); if (!box) return;
    const k = box.dataset.gk, A = db.gdAns || (db.gdAns = {}), R = A[k] || (A[k] = {});
    const r = b.dataset.ts === 'favx' ? b.dataset.r : favRef(ts.data.verses[+b.dataset.v]);
    const L = ['f0', 'f1', 'f2'].map(j => R[j]).filter(Boolean).join('、').split(/[、，,\s]+/).filter(Boolean), on = L.includes(r);
    const N = on ? L.filter(x => x !== r) : [...L, r];
    delete R.f1; delete R.f2; if (N.length) R.f0 = N.join('、'); else delete R.f0;
    if (!Object.keys(R).length) delete A[k];
    save();
    dlg.querySelectorAll('.gd-vn').forEach(el => el.classList.toggle('on', N.includes(favRef(ts.data.verses[+el.dataset.v]))));
    favShow(N); toast(on ? `已移出 ${r}` : `已加入喜歡的經節 ${r}`); return;
  }
  if (b.dataset.ts === 'gdr' || b.dataset.ts === 'note') {
    const o = b.dataset.ts === 'gdr' ? { t: 'gdr', v: b.dataset.v } : { t: 'note', vi: +b.dataset.v, xi: +b.dataset.i };
    const id = o.t === 'gdr' ? 'gdn-' + o.v.split('-').slice(0, 2).join('-') : 'nb-' + o.vi, tag = o.t === 'gdr' ? o.v : o.vi + '-' + o.xi;
    const N = ts.nbOpen || (ts.nbOpen = {});
    if (N[id] && N[id].tag === tag) { delete N[id]; const box = document.getElementById(id); if (box) box.hidden = true; return; }
    N[id] = { ...o, tag }; nbFill(id); return;
  }
  if (b.dataset.ts === 'oltab') { ts.olTab = b.dataset.v; return renderTextKeep(); }
  if (b.dataset.ts === 'gdapply') {
    const box = dlg.querySelector('.gd-in, .gd-ta'); if (!box) return;
    const key = box.dataset.gk, A = db.gdAns || (db.gdAns = {}), R = A[key] || (A[key] = {});
    let c = 0;
    dlg.querySelectorAll('.gd-in, .gd-ta').forEach(el => { const g = el.dataset.gi; if (R[g]) return; const f = gdSrc(key).find(x => x.r[g]); if (f) { R[g] = f.r[g]; c++; } });
    save(); toast(c ? `已帶入 ${c} 格` : '沒有可以帶入的答案'); return renderTextKeep();
  }
  if (b.dataset.ts === 'gdtoc') { ts.ol = true; ts.olTab = 'day'; renderText(); const p = dlg.querySelector('.rd-body'); if (p) p.scrollTop = 0; return; }
  if (b.dataset.ts === 'gdd') { ts.ol = false; return openText('gd', { k: ts.data.k, i: +b.dataset.v }); }
  if (b.dataset.ts === 'done' && ts.data) {
    if (ts.kind === 'bible') {
      if (!BP().read.includes(ts.arg)) readChapter(ts.arg, true);
    }
    if (ts.kind === 'gd') gdDone(ts.data);
    dlg.close();
  }
});
document.getElementById('textSheet').addEventListener('change', ev => {
  if (ev.target.matches('[data-ts-book]')) openLSToc(+ev.target.value);
});
document.getElementById('textSheet').addEventListener('close', () => { if (AU.id && AU.id[0] !== 'm') auStop(); hideBar(); keepScroll = true; render(); });

/* ---------- 朗讀 ---------- */
// 讀經：恢復本章節 mp3 ＋ 每節時間軸；生命讀經／共追：line.twgbr.org 的 mp3，段落位置按字數估算再對齊句子停頓；書報：手機內建語音
// 音檔都是串流播放，不存在手機裡
var AU = { el: null, id: '', mode: '', marks: [], cur: -1, from: 0, to: Infinity, playing: false, loading: false, auto: '', rate: +localStorage.getItem(STORE + '-rate') || 1, tok: 0, ti: 0, userAt: 0, title: '' };
var AU_EN = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel', '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs', 'Ecclesiastes', 'Song of Songs', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter', '1 John', '2 John', '3 John', 'Jude', 'Revelation'];
var AU_RATES = [0.75, 1, 1.25, 1.5, 2];
var auPauseMemo = {};
function auMrOn() { const R = document.getElementById('reader'); return R.open && rd.data; }
function auId() {
  if (auMrOn()) return 'm' + hlKey(rd.data);
  if (!document.getElementById('textSheet').open || !ts || !ts.data || ts.view === 'toc') return '';
  if (ts.kind === 'bible') return 'b' + ts.arg;
  if (ts.kind === 'ls') return `l${ts.data.b}_${ts.data.m}`;
  if (ts.kind === 'gs') return `g${ts.arg.x.b}_${ts.arg.x.m}_${ts.arg.x.p}`;
  if (ts.kind === 'book') return `k${ts.arg}_${ts.ci}`;
  if (ts.kind === 'dg') return ts.data.audio ? 'd' + ts.data.key : '';
  return '';
}
const auFmt = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function auBar() {
  const id = auId(); if (!id) return '';
  const sw = on => `<button class="au-start ${on ? 'on' : ''}" data-ts="${on ? 'au-x' : 'au'}" role="switch" aria-checked="${on}">${SVG_AU} ${id[0] === 'd' ? '五分鐘文摘' : '朗讀'}<i></i></button>`;
  if (AU.id !== id) return `<div class="au-bar">${sw(false)}</div>`;
  return `<div class="au-bar on">${sw(true)}<button class="au-pp" data-ts="au-pp" aria-label="播放／暫停">${AU.loading ? '…' : AU.playing ? '❚❚' : '▶'}</button>
    <span class="au-t" id="auT"></span><input type="range" id="auR" min="0" max="1000" value="0" aria-label="進度"><span class="au-t" id="auD"></span>
    <button class="au-rate" data-ts="au-rate">${AU.rate}x</button></div>${AU.id[0] === 'd' ? '' : AU.hint ? '<div class="muted small au-hint">點哪一節／哪一段，就從那裡往下念</div>' : ''}`;
}
var SVG_AU = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
function auEl() {
  if (AU.el) return AU.el;
  const a = AU.el = new Audio(); a.preload = 'auto';
  a.addEventListener('timeupdate', auTick);
  a.addEventListener('play', () => { AU.playing = true; auSync(); });
  a.addEventListener('pause', () => { AU.playing = false; auSync(); });
  a.addEventListener('loadedmetadata', auSync);
  a.addEventListener('ended', auEnded);
  a.addEventListener('error', () => { if (AU.mode === 'mp3' && AU.el.src) { toast('音檔載入失敗'); AU.loading = false; AU.playing = false; auSync(); } });
  return a;
}
function auDlg() { return AU.dlg || document.getElementById(auMrOn() ? 'reader' : 'textSheet'); }
function auNode(m) { return m && auDlg().querySelector(m.sel); }
// 標出正在念的那段
function auAfter() {
  const dlg = auDlg(), id = auId();
  if (AU.auto && AU.auto === id) { AU.auto = ''; auStart(); return; }
  if (!id || AU.id !== id) return;
  const body = dlg.querySelector('.rd-body');
  if (body && !body.dataset.au) { body.dataset.au = 1; ['touchmove', 'wheel'].forEach(e => body.addEventListener(e, () => { AU.userAt = Date.now(); }, { passive: true })); }
  auMark(true); auSync();
}
function auMark(force) {
  const dlg = auDlg();
  dlg.querySelectorAll('.au-on').forEach(x => x.classList.remove('au-on'));
  const el = auNode(AU.marks[AU.cur]); if (!el) return;
  el.classList.add('au-on');
  if (!force && Date.now() - AU.userAt > 5000) {
    const body = dlg.querySelector('.rd-body'), r = el.getBoundingClientRect(), b = body.getBoundingClientRect();
    if (r.top < b.top + 40 || r.bottom > b.bottom - 40) body.scrollTo({ top: body.scrollTop + r.top - b.top - b.height * 0.3, behavior: 'smooth' });
  }
}
function auSync() {
  const dlg = auDlg(); if (!dlg.open || AU.id !== auId()) return;
  const pp = dlg.querySelector('.au-pp'); if (pp) pp.textContent = AU.loading ? '…' : AU.playing ? '❚❚' : '▶';
  const T = dlg.querySelector('#auT'), D = dlg.querySelector('#auD'), R = dlg.querySelector('#auR');
  if (!T) return;
  if (AU.mode === 'tts') { const n = AU.marks.length; T.textContent = `${Math.min(n, AU.cur + 1)}/${n}`; D.textContent = '段'; if (document.activeElement !== R) R.value = n ? Math.round(Math.max(0, AU.cur) / n * 1000) : 0; return; }
  const a = AU.el, end = Math.min(AU.to, a && a.duration || AU.to), len = end - AU.from;
  const t = a ? a.currentTime : 0;
  T.textContent = auFmt(t - AU.from); D.textContent = isFinite(len) ? auFmt(len) : '';
  if (document.activeElement !== R && isFinite(len) && len > 0) R.value = Math.round((t - AU.from) / len * 1000);
}
function auTick() {
  const t = AU.el.currentTime;
  if (t >= AU.to && AU.playing) { AU.el.pause(); toast('這段念完了'); }
  let c = -1; for (let i = 0; i < AU.marks.length; i++) { if (AU.marks[i].t <= t + 0.05) c = i; else break; }
  if (c !== AU.cur) { AU.cur = c; if (auDlg().open && AU.id === auId()) auMark(); }
  auSync();
}
function auEnded() {
  AU.playing = false; auSync();
  if (AU.id[0] !== 'b') return;
  const arg = +AU.id.slice(1);
  if (!BP().read.includes(arg)) { readChapter(arg, true); toast(`${chName(arg)} 已打卡`); }
  if (arg + 1 < CHAPTERS.length && auDlg().open && ts && ts.kind === 'bible' && ts.arg === arg) { AU.auto = 'b' + (arg + 1); openText('bible', arg + 1); }
}
function auStop() {
  AU.tok++; AU.playing = false; AU.loading = false; AU.id = ''; AU.marks = []; AU.cur = -1; AU.dlg = null;
  if (AU.el) { AU.el.pause(); AU.el.removeAttribute('src'); AU.el.load(); }
  if (window.speechSynthesis) speechSynthesis.cancel();
}
// 停頓：伺服器分段算每格音量，低音量連續 0.3 秒以上當作句子之間的停頓
async function auPauses(src) {
  if (auPauseMemo[src]) return auPauseMemo[src];
  const get = k => fetch(`api/au?k=${k}&u=${encodeURIComponent(src)}`).then(r => r.json()).then(j => { if (j.error) throw new Error(j.error); return j; });
  const j0 = await get(0), rest = await Promise.all(Array.from({ length: j0.segs - 1 }, (_, i) => get(i + 1)));
  const hex = [j0, ...rest].map(j => j.g).join(''), step = j0.step, n = hex.length >> 1, g = new Uint8Array(n);
  for (let i = 0; i < n; i++) g[i] = parseInt(hex.substr(i * 2, 2), 16);
  const hist = new Uint32Array(256); g.forEach(v => hist[v]++);
  let acc = 0, th = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * 0.15) { th = v + 1; break; } }
  // 靜音裡常夾著一兩格小雜音（呼吸、底噪）：門檻放寬一點，相隔 4 格以內的靜音併成一段
  const P = [], minRun = Math.ceil(0.3 / step); let s = -1, last = -1;
  for (let i = 0; i <= n; i++) { const q = i < n && g[i] <= th + 5; if (q) { if (s < 0) s = i; last = i; } else if (s >= 0 && (i === n || i - last > 4)) { if (last + 1 - s >= minRun) P.push([s * step, (last + 1) * step]); s = -1; } }
  return (auPauseMemo[src] = { P, dur: n * step });
}
function auSnap(est, P) {
  let best = null, sc = 1e9;
  for (const [a, b] of P) { if (b < est - 8) continue; if (b > est + 4) break; const v = Math.abs(b - est) - 2 * Math.min(b - a, 1.5); if (v < sc) { sc = v; best = b; } }
  return best == null ? est : Math.max(0, best - 0.15);
}
// 生命讀經／共追：把畫面上的段落對到整篇信息的字數位置
function auLsMarks(full, view, dur, P) {
  const N = s => norm(s || '');
  const F = full.blocks.map(x => N(x.p || x.h)), L = F.map(t => t.length), cum = [0]; L.forEach(n => cum.push(cum[cum.length - 1] + n));
  const total = cum[cum.length - 1] || 1, nb = F.length;
  // 音檔開頭先念「感謝主，我們現在來到○○生命讀經第○篇（篇名）」，文字裡沒有 → 先扣掉這段
  const ic = full.book || full.title ? N('感謝主我們現在來到' + (full.book || '') + (full.title || '')).length : 0;
  const t0 = ic / (total + ic) * dur, est = cum.map(c => t0 + c / total * (dur - t0));
  let T = est;
  if (P && nb > 1) {
    // 每段的起點對到一個停頓：在估計位置前後 20 秒內挑，讓每段的語速都接近整篇的平均（動態規劃）
    const r0 = total / (dur - t0);
    const cands = F.map((_, i) => {
      if (i === 0) return [{ t: Math.max(0, auSnap(t0, P)), w: 1 }];
      const c = P.filter(([a, b]) => b > est[i] - 20 && b < est[i] + 20 && b - a >= 0.4).map(([a, b]) => ({ t: b - 0.15, w: Math.min(b - a, 1.5) }));
      c.push({ t: est[i], w: -0.5 }); return c;
    });
    const cost = [cands[0].map(() => 0)], back = [null];
    for (let i = 1; i < nb; i++) {
      cost[i] = []; back[i] = [];
      cands[i].forEach((c, k) => {
        let bc = 1e9, bk = 0;
        cands[i - 1].forEach((p, j) => { if (c.t <= p.t + 0.5) return; const v = cost[i - 1][j] + 6 * Math.abs(Math.log(L[i - 1] / (c.t - p.t) / r0)) * Math.sqrt(L[i - 1] / 100) - c.w; if (v < bc) { bc = v; bk = j; } });
        cost[i][k] = bc; back[i][k] = bk;
      });
    }
    const last = cost[nb - 1]; let k = last.indexOf(Math.min(...last)); T = [];
    for (let i = nb - 1; i >= 0; i--) { T[i] = cands[i][k].t; k = i ? back[i][k] : 0; }
    T.push(dur);
  }
  const marks = []; let j = 0, lastK = -1;
  view.forEach((x, i) => {
    const t = N(x.p || x.h); if (t.length < 4) return;
    const key = t.slice(0, 12);
    for (let k = j; k < F.length; k++) { const o = F[k].indexOf(key); if (o >= 0) { j = k; lastK = k; marks.push({ sel: '#bp-' + i, t: T[k] + (o ? o / (L[k] || 1) * (T[k + 1] - T[k]) : 0) }); return; } }
  });
  const end = lastK >= 0 && lastK + 1 < F.length ? T[lastK + 1] : dur;
  for (let i = 1; i < marks.length; i++) if (marks[i].t < marks[i - 1].t) marks[i].t = marks[i - 1].t;
  // 共追當天開頭列的經節（「14因這緣故…」）：信息裡可能在很前面就引用過，對到那裡會先播一大段畫面上沒有的內容 → 經節不對時間
  const fp = marks.findIndex(m => !/^\d/.test((view[+m.sel.slice(4)] || {}).p || ''));
  if (fp > 0 && marks[fp].t - marks[fp - 1].t > 45) marks.splice(0, fp);
  return { marks, end };
}
// 晨興：音檔開頭還有別的（報系列、週次等），用「信息選讀」前的長停頓定位兩段，各段內再照字數分
function mrMarks(view, dur, P) {
  const H = v => v.h || ((v.p || '').length < 12 && /晨興[餧餵喂]養|信息選讀/.test(v.p) ? v.p : '');   // 「📖信息選讀」是一般段落
  view = view.map(v => H(v) ? { h: H(v), wasP: !v.h } : v);
  const k1 = view.findIndex(v => v.h && /晨興[餧餵喂]養/.test(v.h)), k2 = view.findIndex(v => v.h && /信息選讀/.test(v.h));
  if (k1 < 0 || k2 < k1) return null;
  const idx = []; let q = 0; view.forEach((v, j) => { if (!v.h || v.wasP) idx[j] = q++; });
  const ps = view.map((v, j) => ({ j, n: v.h ? 0 : norm(v.p || '').length })).filter(x => !view[x.j].h);
  const sum = L => L.reduce((n, x) => n + x.n, 0);
  const V = ps.filter(x => x.j < k1), E = ps.filter(x => x.j > k1 && x.j < k2), M = ps.filter(x => x.j > k2), cV = sum(V), cE = sum(E), cM = sum(M);
  if (!cE || !cM) return null;
  // 「晨興餧養」「信息選讀」前面都有長停頓：找兩個長停頓，讓兩段的語速最一致
  const L = P.filter(([a, b]) => b - a >= 1.2);
  let best = null;
  for (const [a2, t2] of L) {
    const r2 = cM / (dur - t2); if (r2 < 1.8 || r2 > 5.5) continue;
    for (const [a1, t1] of L) {
      if (t1 >= t2 - 5) break;
      const r1 = cE / (t2 - t1), t0 = t1 - cV / r2;
      if (r1 < 1.8 || r1 > 5.5 || t0 < -3) continue;
      const sc = 3 * Math.abs(Math.log(r1 / r2)) - 0.5 * ((t1 - a1) + (t2 - a2));
      if (!best || sc < best.sc) best = { sc, t0: Math.max(0, t0), t1, t2 };
    }
  }
  if (!best) return null;
  const marks = [];
  const lay = (L, c, from, to, skip) => { let acc = 0; L.forEach(x => { marks.push({ i: idx[x.j], t: Math.max(from, auSnap(from + (acc ? acc / c * (to - from) : skip), P)) }); acc += x.n; }); };   // skip：跳過「晨興餧養」「信息選讀」幾個字
  view.forEach((v, j) => { if (v.wasP) marks.push({ i: idx[j], t: j === k2 ? best.t2 : best.t1 }); });
  lay(V, cV || 1, cV ? auSnap(best.t0, P) : 0, best.t1, 0); lay(E, cE, best.t1, best.t2, 1.2); lay(M, cM, best.t2, dur, 1.2);
  marks.sort((x, y) => x.i - y.i);
  for (let i = 1; i < marks.length; i++) if (marks[i].t < marks[i - 1].t) marks[i].t = marks[i - 1].t;
  return { marks, end: dur };
}
async function auStart(fromIdx) {
  const id = auId(); if (!id) return;
  auStop(); const tok = AU.tok;
  AU.hint = !localStorage.getItem(STORE + '-auHint'); localStorage.setItem(STORE + '-auHint', 1);
  AU.dlg = document.getElementById(id[0] === 'm' ? 'reader' : 'textSheet');
  Object.assign(AU, { id, loading: true, from: 0, to: Infinity, cur: -1, title: AU.dlg.querySelector('.rd-t') ? AU.dlg.querySelector('.rd-t').textContent : '' });
  renderTextKeep();
  try {
    if (id[0] !== 'm' && ts && ts.kind === 'book') return auTts(fromIdx);
    const a = auEl(); a.playbackRate = AU.rate; AU.mode = 'mp3';
    let src, marks = [], at = 0;
    if (id[0] === 'm') {
      const data = rd.data, r0 = await fetch(`api/mrau?s=${encodeURIComponent(data.series)}&w=${data.week}&d=${data.day}`).then(r => r.json());
      if (tok !== AU.tok) return;
      if (!r0.url) throw new Error('這天的朗讀還沒有上線');
      src = r0.url; a.src = src;
      // 段落：畫面上有 data-pid 的（綱目插入的那幾段不在朗讀裡，略過）
      const view = [...AU.dlg.querySelectorAll('.rd-body [data-pid]')].filter(el => !el.classList.contains('outline')).map(el => ({ sel: `.rd-body [data-pid="${el.dataset.pid}"]`, p: el.querySelector('.tx') ? el.querySelector('.tx').textContent : '' }));
      const heads = [...AU.dlg.querySelectorAll('.rd-body h4, .rd-body [data-pid]')].filter(el => !el.classList.contains('outline')).map(el => el.matches('h4') ? { h: el.textContent } : { p: el.querySelector('.tx') ? el.querySelector('.tx').textContent : '' });
      const plan = (dur, P) => { const m = P && mrMarks(heads, dur, P); if (m) { m.marks.forEach(x => { x.sel = view[x.i].sel; }); return m; } const full = { blocks: view.map(v => ({ p: v.p })) }, r = auLsMarks(full, view.map(v => ({ p: v.p })), dur, P); r.marks.forEach(m => { m.sel = view[+m.sel.slice(4)].sel; }); return r; };
      const dur = await new Promise(res => { if (a.duration) return res(a.duration); a.addEventListener('loadedmetadata', () => res(a.duration), { once: true }); a.addEventListener('error', () => res(0), { once: true }); setTimeout(() => res(a.duration || 0), 8000); });
      if (tok !== AU.tok) return;
      if (!dur) throw new Error('這天的朗讀還沒有上線');
      AU.marks = plan(dur, null).marks;
      a.currentTime = fromIdx != null && AU.marks[fromIdx] ? AU.marks[fromIdx].t : 0; a.play().catch(() => {});
      auPauses(src).then(pz => { if (tok !== AU.tok) return; const r2 = plan(a.duration || pz.dur, pz.P), by = {}; r2.marks.forEach(m => { by[m.sel] = m.t; }); AU.marks.forEach(m => { if (by[m.sel] != null) m.t = by[m.sel]; }); }).catch(() => {});
    } else if (ts.kind === 'bible') {
      const b = bookNo(CHAPTERS[ts.arg][0]), c = CHAPTERS[ts.arg][1];
      src = `https://plan.bible365.today/plan/mp3/bible/${String(b).padStart(2, '0')}/${String(c).padStart(b === 19 ? 3 : 2, '0')}-${encodeURIComponent(AU_EN[b - 1])}.mp3`;
      a.src = src; a.play().catch(() => {});
      const tl = await fetch(`api/tl?b=${b}&c=${c}`).then(r => r.json()).catch(() => ({ v: [] }));
      if (tok !== AU.tok) return;
      const map = {}; (tl.v || []).forEach(([v, t]) => { map[v] = t; });
      marks = ts.data.verses.map((v, vi) => ({ sel: `[data-pid="v${vi}"]`, t: map[+v.v] })).filter(m => m.t != null);
      AU.marks = marks;
      // 音檔開頭先念書名、本章綱目（畫面上沒有），直接從第 1 節開始
      const k = fromIdx != null && marks[fromIdx] ? fromIdx : 0;
      if (marks[k]) { const go = () => { a.currentTime = Math.max(0, marks[k].t - (k ? 0 : 0.3)); }; if (a.readyState >= 1) go(); else a.addEventListener('loadedmetadata', go, { once: true }); }
    } else {
      if (ts.kind === 'dg') {   // 職事文摘的音檔是挑重點句念（跳過很多段），對不到段落：只播放，不跟著亮
        if (!ts.data.audio) throw new Error('這份文摘沒有音檔');
        src = ts.data.audio; a.src = src; AU.marks = []; a.play().catch(() => {});
        AU.loading = false; auMedia(); renderTextKeep(); return;
      }
      const x = ts.kind === 'ls' ? { b: ts.data.b, m: ts.data.m } : ts.kind === 'dg' ? null : ts.arg.x;
      let full = ts.kind === 'ls' || ts.kind === 'dg' ? ts.data : null;
      if ((!full || !full.audio) && x) full = await fetch(`api/ls?b=${x.b}&m=${x.m}`).then(r => r.json());
      if (tok !== AU.tok) return;
      if (!full.audio) throw new Error('這篇沒有音檔');
      src = full.audio; a.src = src;
      const view = ts.data.blocks;
      const est = d => auLsMarks(full, view, d, null);
      const dur = await new Promise(res => { if (a.duration) return res(a.duration); a.addEventListener('loadedmetadata', () => res(a.duration), { once: true }); setTimeout(() => res(a.duration || 0), 8000); });
      if (tok !== AU.tok) return;
      let r = est(dur || 1800);
      AU.marks = r.marks; if (ts.kind === 'gs') { AU.from = r.marks[0] ? r.marks[0].t : 0; AU.to = r.end; }
      // 分天讀：這篇有「讀到這裡」的記號 → 從記號那段開始念，不從頭
      if (fromIdx == null && ts.kind === 'ls' && db.ls.at != null && db.ls.b === ts.data.b && db.ls.m === ts.data.m) {
        const k = r.marks.findIndex(m => +m.sel.slice(4) >= db.ls.at); if (k > 0) fromIdx = k;
      }
      at = fromIdx != null && r.marks[fromIdx] ? r.marks[fromIdx].t : AU.from;
      a.currentTime = at; a.play().catch(() => {});
      // 停頓資料到了再把每段的起點對齊到句子之間
      auPauses(src).then(pz => {
        if (tok !== AU.tok) return;
        const r2 = auLsMarks(full, view, a.duration || pz.dur, pz.P), was = AU.marks.map(m => m.t);
        const by = {}; r2.marks.forEach(m => { by[m.sel] = m.t; }); AU.marks.forEach(m => { if (by[m.sel] != null) m.t = by[m.sel]; });
        if (ts.kind === 'gs') { AU.from = AU.marks[0] ? AU.marks[0].t : 0; AU.to = r2.end; }
        // 剛按下去還沒念多久：直接跳到對齊後的起點
        const k = fromIdx != null ? fromIdx : 0;
        if (AU.marks[k] && Math.abs(a.currentTime - was[k]) < 6) a.currentTime = AU.marks[k].t;
      }).catch(() => {});
    }
    AU.loading = false;
    auMedia(); renderTextKeep();
  } catch (e) { if (tok === AU.tok) { toast(e.message || '朗讀失敗'); auStop(); renderTextKeep(); } }
}
function auMedia() {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: AU.title, artist: AU.id[0] === 'm' ? '晨興聖言' : AU.id[0] === 'b' ? '聖經恢復本' : AU.id[0] === 'k' ? '書報' : AU.id[0] === 'd' ? '職事文摘' : '生命讀經', artwork: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] });
    navigator.mediaSession.setActionHandler('play', () => auPP(true));
    navigator.mediaSession.setActionHandler('pause', () => auPP(false));
    navigator.mediaSession.setActionHandler('seekbackward', () => { if (AU.el) AU.el.currentTime -= 10; });
    navigator.mediaSession.setActionHandler('seekforward', () => { if (AU.el) AU.el.currentTime += 10; });
  } catch (e) {}
}
// 書報：手機內建語音，一段一段念（長段落切成句子，避免被系統截斷）
var auVoice = null;
function auPickVoice() {
  if (!window.speechSynthesis) return null;
  const vs = speechSynthesis.getVoices();
  return vs.find(v => /zh[-_]TW/i.test(v.lang)) || vs.find(v => /zh[-_](HK|Hant)/i.test(v.lang)) || vs.find(v => /^zh|cmn/i.test(v.lang)) || null;
}
function auTts(fromIdx) {
  if (!window.speechSynthesis) throw new Error('這支手機不支援語音朗讀');
  AU.mode = 'tts'; AU.loading = false;
  AU.marks = ts.data.paras.map((p, i) => ({ sel: '#bp-' + i, text: unHead(p) }));
  AU.cur = fromIdx != null ? fromIdx : Math.max(0, (bookFix(shelf().find(x => x.id === ts.arg)).ci === ts.ci && bookFix(shelf().find(x => x.id === ts.arg)).at) || 0);
  auVoice = auPickVoice();
  renderTextKeep(); auSay();
}
function auSay() {
  const tok = ++AU.tok, m = AU.marks[AU.cur];
  speechSynthesis.cancel();
  if (!m) { AU.playing = false; auSync(); toast('這篇念完了'); return; }
  AU.playing = true; auMark(); auSync();
  const parts = m.text.match(/[^。！？；!?;]+[。！？；!?;」』”]*|.+$/g) || [m.text];
  let k = 0;
  const next = () => {
    if (tok !== AU.tok) return;
    if (k >= parts.length) { AU.cur++; return auSay(); }
    const u = new SpeechSynthesisUtterance(parts[k++]);
    u.lang = auVoice ? auVoice.lang : 'zh-TW'; if (auVoice) u.voice = auVoice; u.rate = AU.rate;
    u.onend = next; u.onerror = e => { if (tok === AU.tok && e.error !== 'interrupted' && e.error !== 'canceled') next(); };
    speechSynthesis.speak(u);
  };
  next();
}
function auPP(play) {
  if (AU.mode === 'tts') { if (play == null) play = !AU.playing; if (play) auSay(); else { AU.tok++; speechSynthesis.cancel(); AU.playing = false; auSync(); } return; }
  const a = AU.el; if (!a) return;
  if (play == null) play = a.paused;
  if (play) { if (a.currentTime >= AU.to - 0.3) a.currentTime = AU.from; a.play().catch(() => {}); } else a.pause();
}
function renderTextKeep() { const dlg = auDlg(); if (!dlg.open) return; if (dlg.id === 'reader') return rd.data && renderReader(); if (!ts || !ts.data) return; const b = dlg.querySelector('.rd-body'), y = b ? b.scrollTop : 0; renderText(); const nb = dlg.querySelector('.rd-body'); if (nb) nb.scrollTop = y; }
// 朗讀開著的時候：點一節／一段就從那裡往下念（拖曳劃記、點註解、點劃記不算）
function auTap(ev) {
  if (!AU.id || AU.id !== auId() || !getSelection().isCollapsed) return false;
  if (ev.target.closest('button,a,sup,input,textarea,select,summary,.ol-vs,.note-box,.au-bar,.hl')) return false;
  const i = AU.marks.findIndex(m => { const el = auNode(m); return el && el.contains(ev.target); });
  if (i < 0) return false;
  auGo(i); return true;
}
function auGo(i) {
  const m = AU.marks[i]; if (!m) return;
  AU.userAt = 0; AU.cur = i; auMark(true);
  if (AU.mode === 'tts') return auSay();
  AU.el.currentTime = m.t; AU.el.play().catch(() => {});
}
function auClick(b) {
  const k = b.dataset.ts;
  if (k === 'au') return auStart();
  if (k === 'au-x') { auStop(); return renderTextKeep(); }
  if (k === 'au-pp') return auPP();
  if (k === 'au-rate') {
    AU.rate = AU_RATES[(AU_RATES.indexOf(AU.rate) + 1) % AU_RATES.length]; localStorage.setItem(STORE + '-rate', AU.rate);
    if (AU.el) AU.el.playbackRate = AU.rate; b.textContent = AU.rate + 'x';
    if (AU.mode === 'tts' && AU.playing) auSay();
    return;
  }
}
const auInput = ev => {
  if (ev.target.id !== 'auR') return;
  const v = +ev.target.value / 1000;
  if (AU.mode === 'tts') { AU.cur = Math.min(AU.marks.length - 1, Math.floor(v * AU.marks.length)); auSync(); if (AU.playing) auSay(); else auMark(); return; }
  const a = AU.el; if (!a) return; const end = Math.min(AU.to, a.duration || AU.to);
  if (isFinite(end)) a.currentTime = AU.from + v * (end - AU.from);
};
document.getElementById('textSheet').addEventListener('input', auInput);
document.getElementById('reader').addEventListener('input', auInput);

/* ---------- 晨興聖言閱讀 ---------- */
const PEN_COLORS = ['#f2c94c', '#6fbf73', '#5aa9e6', '#e88aa0', '#f0a04b', '#a98bd6'];
const PEN_STYLES = [['marker', '螢光筆'], ['half', '半格螢光'], ['under', '底線'], ['wave', '波浪線']];
const PEN_ALPHA = [0.25, 0.4, 0.55, 0.7];
let pen = Object.assign({ c: 0, s: 'marker', a: 0.4 }, JSON.parse(localStorage.getItem(STORE + '-pen') || '{}'));
let rd = { lang: 'zh', hl: false, data: null, title: '', date: null, outline: null };

function mrReader() {
  return `
  <div class="reader">
    <div class="seg-row">
      <span class="seg"><button data-act="mr-day" class="${!mrOpt.outline && !mrOpt.dg ? 'on' : ''}">本日</button><button data-act="mr-outline" class="${mrOpt.outline ? 'on' : ''}">綱目</button><button data-act="mr-dg" class="${mrOpt.dg ? 'on' : ''}">職事文摘</button></span>
    </div>
    <div id="mrBody" class="mr-body"><div class="muted small center">載入中…</div></div>
    <button class="more" data-act="rd-open" id="mrMore" hidden>閱讀全文</button>
  </div>`;
}

const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
function hlStyle(h) {
  const col = PEN_COLORS[h.c] || PEN_COLORS[0];
  if (h.s === 'half') return `background:linear-gradient(transparent 55%,${hexA(col, h.a)} 55%)`;
  if (h.s === 'under') return `text-decoration:underline ${hexA(col, Math.min(1, h.a + .3))};text-decoration-thickness:3px;text-underline-offset:5px`;
  if (h.s === 'wave') return `text-decoration:underline wavy ${hexA(col, Math.min(1, h.a + .3))};text-decoration-thickness:2px;text-underline-offset:5px`;
  return `background:${hexA(col, h.a)}`;
}

// 把文章拆成段落區塊：{h:標題} 或 {p:內容, id, kind}
function blocks(lines, lang) {
  const out = []; let i = 0;
  for (let l of lines) {
    l = l.replace(/^📖\s*(信息選讀)$/, '$1');   // notion 來源的標題帶圖示
    if (/^(第.+[週周].*[週周].|WEEK\s+\d+\s*[—-]\s*DAY\s*\d+)$/i.test(l)) continue;
    if (/^(晨興餧養|信息選讀|Morning Nourishment|Today'?s Reading)$/i.test(l) || /^【週.】$/.test(l)) { out.push({ h: l }); continue; }
    if (/^(詩歌|讀經|Hymns?|Scripture Reading)[:：]/i.test(l)) { out.push({ p: l, id: `${lang}-${i++}`, kind: 'meta' }); continue; }
    const kind = /^(參讀|Further Reading)/i.test(l) ? 'ref'
      : /^[^\d壹貳參肆伍陸柒捌玖拾一二三四五六七八九十（(a-z][^『]{0,14}『|^[1-3]?\s?[A-Z][a-z]+\.?\s\d+:\d+/.test(l) && l.length < 260 ? 'verse' : '';
    out.push({ p: l, id: `${lang}-${i++}`, kind });
  }
  // 晨興餧養區：經節標為「禱讀」，經節之後的段落才是「晨興餧養」
  const h = out.findIndex(b => b.h && /^(晨興餧養|Morning Nourishment)$/i.test(b.h));
  if (h >= 0 && out[h + 1] && out[h + 1].kind === 'verse') {
    const en = lang === 'en';
    out[h] = { h: en ? 'Pray-reading' : '禱讀' };
    let j = h + 1; while (j < out.length && out[j].kind === 'verse') j++;
    if (out[j] && !out[j].h) out.splice(j, 0, { h: en ? 'Morning Nourishment' : '晨興餧養' });
  }
  return out;
}
// 在晨興經節後面插入本週綱目中當天（【週X】）的段落
function withOutline(bs, lines, day) {
  const tag = `【週${DAYS[day - 1]}】`;
  const a = lines.findIndex(l => l.replace(/\s/g, '') === tag);
  if (a < 0) return bs;
  let b = lines.findIndex((l, i) => i > a && /^【週.】$/.test(l.replace(/\s/g, '')));
  if (b < 0) b = lines.length;
  const part = lines.slice(a + 1, b).map((l, i) => ({ p: l, id: `ol-${i}`, kind: 'outline' }));
  if (!part.length) return bs;
  let i = bs.findIndex(x => x.kind === 'verse');
  if (i < 0) i = 0; else while (i < bs.length && bs[i].kind === 'verse') i++;
  return [...bs.slice(0, i), { h: '綱目' }, ...part, ...bs.slice(i)];
}
const hlKey = data => `${data.series}|${data.week}|${data.day}`;
// 劃記：每段存成區間陣列 [{from,to,c,s,a,t}]；舊版整段劃記 {c,s,a,t} 視為整段
const hlList = v => Array.isArray(v) ? v : v ? [{ from: 0, to: 1e9, ...v }] : [];
// 劃線不包括括號裡的經文出處：如「…不是個人生活（羅十二4～5，林前十二27）。」只劃到「個人生活」
const hlIsRef = inner => {
  const s = inner.replace(/\s/g, '');
  if (!s || s.length > 40) return false;
  // 書報出處：如（傳道書生命讀經，二至三、七至八頁）（李常受文集一九六五年第一冊，二○○頁）
  if (/[一二三四五六七八九十百廿0-9○]/.test(s) && (/頁/.test(s) || /(生命讀經|文集|文摘)/.test(s))) return true;
  return s.split(/[，、；;]/).every(seg => {
    const m = seg.match(/^(?:參見|參|見)?([\u4e00-\u9fff]{1,3})?([一二三四五六七八九十百廿0-9○]+)([0-9上下至～~\-—：:節章頁]*)$/);
    return !!m && seg.length <= 12 && (!!m[1] || /[0-9]/.test(seg));
  });
};
function hlRefRanges(text) {   // 出處括號的區間（全形半形括號混用也算）；出處後面的句號也不要劃
  const out = [], re = /[（(][^（）()]{1,40}[）)]/g; let m;
  while ((m = re.exec(text))) {
    if (!hlIsRef(m[0].slice(1, -1))) continue;
    let e = m.index + m[0].length;
    while (e < text.length && /[。！？；!?」』”’]/.test(text[e])) e++;
    out.push([m.index, e]);
  }
  return out;
}
const hlStripRef = t => String(t || '').replace(/[（(][^（）()]{1,40}[）)]/g, m => hlIsRef(m.slice(1, -1)) ? '' : m).trim();   // 簿本清單只拿掉出處括號，句號留著分句
function hlText(text, all, pid, base = 0) {
  const refs = hlRefRanges(text);
  const list = [];
  all.forEach((r, oi) => {   // 顯示時把出處括號挖掉（舊劃記也適用），data-r 仍指回原區間
    let segs = [[r.from - base, r.to - base]];
    refs.forEach(([a, b]) => { segs = segs.flatMap(([x, y]) => b <= x || a >= y ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, b), y]]); });
    segs.filter(([x, y]) => y > x).forEach(([x, y]) => list.push({ ...r, from: x, to: y, oi }));
  });
  if (!list.some(r => r.to > 0 && r.from < text.length)) return esc(text);
  const cut = new Set([0, text.length]);
  list.forEach(r => { cut.add(Math.max(0, Math.min(text.length, r.from))); cut.add(Math.max(0, Math.min(text.length, r.to))); });
  const pts = [...cut].sort((a, b) => a - b);
  let out = '';
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k], b = pts[k + 1], seg = esc(text.slice(a, b));
    let ri = -1; list.forEach(r => { if (r.from <= a && r.to >= b) ri = r.oi; });
    out += ri < 0 ? seg : `<span class="hl" data-r="${pid}|${ri}" style="${hlStyle(all[ri])}">${seg}</span>`;
  }
  return out;
}
// 綱目、要點：同一排兩個按鈕，點了在下面展開（再點一次收起）
var mrPts = {};
// 網站的要點（文字）；網站只放圖片時，用 data/mrq.json 裏整理好的「_p|系列|週」
const ptsRaw = d => { const r = (((mrPts[`${d.series}|${d.week}`] || {}).days || {})[d.day]) || null; if (r && (r.p || []).length) return r; const s = (((mrQ || {})[`_p|${d.series}|${d.week}`]) || {})[d.day]; return s ? { ...(r || {}), t: s.t, p: s.p } : r; };
// 自訂要點、問題（大家共用）：網站沒有時有人打了，全部人都看得到；有打就以自訂的為準
var mrX = {}, mrxReg = {};
const mrxOf = d => (((mrX[`${d.series}|${d.week}`] || {}).days || {})[d.day]) || null;
const ptsOf = d => {
  const r = ptsRaw(d), x = mrxOf(d);
  if (!x || !(x.t || (x.p || []).length)) return r;
  return { ...(r || {}), t: x.t || (r && r.t) || '要點', p: (x.p || []).length ? x.p : (r ? r.p : []), x: 1, by: x.by };
};
async function mrxLoad(d) {
  const k = `${d.series}|${d.week}`, c = mrX[k];
  if (c && Date.now() - c.at < 6e4) return false;
  try {
    const j = await (await fetch(`api/mrx?series=${encodeURIComponent(d.series || '')}&w=${d.week}`)).json();
    const ch = JSON.stringify((c || {}).days || {}) !== JSON.stringify(j.days || {});
    mrX[k] = { days: j.days || {}, at: Date.now() }; return ch;
  } catch (e) { return false; }
}
async function ptsLoad(d) { const [a, b, c] = await Promise.all([ptsLoad0(d), mrxLoad(d), mrQ === null ? mrQLoad().then(() => true) : false]); return a || b || c; }
const mrxBtn = (d, f, t) => { const k = `${d.series}|${d.week}|${d.day}`; mrxReg[k] = d; return `<button type="button" class="cp-b mrx-b" data-mrx="${esc(k)}" data-f="${f}">${t}</button>`; };
function mrxEdit(k, f) {
  const d = mrxReg[k]; if (!d) return;
  const c = syncCfg(); if (!c) { alert('要先設定同步密碼（設定 → 同步）才能編輯，大家才知道是誰打的。'); return; }
  const P = ptsOf(d) || {}, Q = mrQOf(d), x = mrxOf(d);
  let dl = document.getElementById('mrxDlg');
  if (!dl) { dl = document.createElement('dialog'); dl.id = 'mrxDlg'; document.body.appendChild(dl); }
  const strip = t => String(t).replace(/[（(]\s*P[^）)]*[）)]/g, '').trim();
  dl.innerHTML = `<div class="ld-h"><h3>週${'日一二三四五六'[d.day]}的要點、問題</h3><button class="x ld-x" type="button" data-x>✕</button></div>
    <p class="muted small">打好儲存後，所有人都會看到。${x && x.by ? `上次由 ${esc(x.by)} 修改。` : ''}一行一點，不用打編號。</p>
    <form class="sy-form" id="mrxForm">
      <label class="f">主題</label><input type="text" name="t" maxlength="200" value="${esc(P.t && P.t !== '要點' ? P.t : '')}" data-nomic>
      <label class="f">要點</label><textarea name="p" rows="4">${esc((P.p || []).join('\n'))}</textarea>
      <label class="f">問題</label><textarea name="q" rows="4">${esc(Q.map(strip).join('\n'))}</textarea>
      <div class="btns"><button class="btn" type="submit">儲存</button></div></form>`;
  dl.querySelector('[data-x]').onclick = () => dl.close();
  dl.showModal();
  const el = dl.querySelector(f === 'q' ? '[name=q]' : '[name=t]'); setTimeout(() => el.focus(), 50);
  dl.querySelector('form').onsubmit = async ev => {
    ev.preventDefault(); const F = ev.target, btn = F.querySelector('[type=submit]');
    const L = v => v.split('\n').map(t => t.replace(/^\s*\d+\s*[.．、)）]\s*/, '').trim()).filter(Boolean);
    const body = { id: c.id || c.name, auth: c.auth, series: d.series, w: d.week, d: d.day, t: F.t.value.trim(), p: L(F.p.value), q: L(F.q.value), nick: db.name || '' };
    btn.disabled = true; btn.textContent = '儲存中…';
    try {
      const r = await fetch('api/mrx', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || '儲存失敗');
      const mk = `${d.series}|${d.week}`, m = mrX[mk] || (mrX[mk] = { days: {}, at: Date.now() });
      if (body.t || body.p.length || body.q.length) m.days[d.day] = { t: body.t, p: body.p, q: body.q, by: body.nick, upd: Date.now() }; else delete m.days[d.day];
      dl.close(); toast('已儲存，大家都看得到');
      const rdl = document.getElementById('reader'); if (rdl.open && rd.data) renderReader();
      keepScroll = true; render();
    } catch (e) { alert(navigator.onLine ? e.message : '要連上網路才能儲存'); btn.disabled = false; btn.textContent = '儲存'; }
  };
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-mrx]'); if (!b) return;
  e.preventDefault(); e.stopPropagation(); mrxEdit(b.dataset.mrx, b.dataset.f);
}, true);
async function ptsLoad0(d) {
  const k = `${d.series}|${d.week}`, c = mrPts[k];
  if (c && (c.ok || Date.now() - c.at < 6e5)) return false;
  try { const j = await (await fetch(`api/mr?pts=1&series=${encodeURIComponent(d.series || '')}&w=${d.week}`)).json(); const ok = Object.keys(j.days || {}).length > 0; mrPts[k] = { days: j.days || {}, ok, at: Date.now() }; return ok; } catch (e) { return false; }
}
// 負擔應用（綱目分頁）：notion 每篇的「负担应用」
var mrBd = {};
const bdOf = d => (mrBd[`${d.series}|${d.week}`] || {}).lines || [];
async function bdLoad(d) {
  const k = `${d.series}|${d.week}`, c = mrBd[k];
  if (c && (c.lines.length || Date.now() - c.at < 6e5)) return false;
  try {
    const j = await (await fetch(`api/mr?burden=1&series=${encodeURIComponent(d.series || '')}&w=${d.week}`)).json();
    const L = j.lines || [], T = L.length ? await toTrad(L) : [];
    mrBd[k] = { lines: T.map(t => t.replace(/借著/g, '藉著')), at: Date.now() }; return T.length > 0;
  } catch (e) { return false; }
}
function bdHtml(d) {
  const L = bdOf(d); if (!L.length) return '';
  const head = t => t.length <= 30 && /^([一二三四五六七八九十]+|\d+)[、.．]/.test(t);
  return `<div class="fold-row"><button type="button" class="fold-b ${rd.fold === 'bd' ? 'on' : ''}" data-fold="bd">負擔應用</button></div>
    <div class="fold-p bd" data-fp="bd"${rd.fold === 'bd' ? '' : ' hidden'}>${L.map(t => head(t) ? `<div class="bd-h">${esc(t)}</div>` : `<p>${esc(t)}</p>`).join('')}</div>`;
}
function foldRow(d, lg) {
  const P = lg === 'zh' && (ptsOf(d) || {}).t;
  return `<div class="fold-row"><button type="button" class="fold-b ${rd.fold === 'ol' ? 'on' : ''}" data-fold="ol">綱目</button>${lg === 'zh' && d.day ? `<button type="button" class="fold-b ${rd.fold === 'pt' ? 'on' : ''} ${P ? '' : 'dim'}" data-fold="pt">要點</button>` : ''}</div>`;
}
function ptsPanel(d) {
  const P = ptsOf(d); if (!d.day) return '';
  if (!P || !P.t) return `<div class="fold-p pts" data-fp="pt"${rd.fold === 'pt' ? '' : ' hidden'}><div class="muted small">這週的要點部落格還沒放上來，放上來後約 10 分鐘內會出現。也可以自己打，大家都會看到。</div><div class="cp-row">${mrxBtn(d, 'p', '自己打要點')}</div></div>`;
  const cp = [`週${'日一二三四五六'[d.day]}要點`, P.t, ...P.p.map((x, i) => `${i + 1}. ${x}`)].join('\n');
  return `<div class="fold-p pts" data-fp="pt"${rd.fold === 'pt' ? '' : ' hidden'}><div class="pts-t">${esc(P.t)}<button type="button" class="cp-b" data-copy="${esc(cp)}">複製</button>${mrxBtn(d, 'p', '編輯')}</div>${P.p.map((x, i) => `<div class="pts-i"><b>${i + 1}</b>${esc(x)}</div>`).join('')}${P.x && P.by ? `<div class="muted small mrx-by">${esc(P.by)} 打的</div>` : ''}</div>`;
}
document.addEventListener('click', e => {   // 要點、問題的「複製」
  const b = e.target.closest('[data-copy]'); if (!b) return;
  e.preventDefault(); e.stopPropagation(); yrCopy(b.dataset.copy);
}, true);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fold]'); if (!b) return;
  const v = b.dataset.fold; rd.fold = rd.fold === v ? null : v;
  const box = b.closest('.rd-body, .mr-body') || document;
  box.querySelectorAll('[data-fold]').forEach(x => x.classList.toggle('on', x.dataset.fold === rd.fold));
  box.querySelectorAll('[data-fp]').forEach(x => { x.hidden = x.dataset.fp !== rd.fold; });
  if (box.classList && box.classList.contains('mr-body')) box.classList.toggle('open', !!rd.fold);
});
function blocksHtml(data, lang, limit) {
  const marks = (db.hl[hlKey(data)] || {}).items || {};
  const langs = lang === 'both' ? ['zh', 'en'] : [lang === 'en' && data.en && data.en.length ? 'en' : 'zh'];
  let html = '';
  for (const lg of langs) {
    let bs = blocks(data[lg] || [], lg);
    if (lg === 'zh' && data.day === 0 && (data.ol0 || []).length) {   // 綱目分頁（notion）：每天一段，分層排版，每點可展開經文
      // 篇題做成標題；讀經那行附經文（收合）
      const top = (data.top || []).map((o, j) => /^第.{1,3}篇/.test(o.p) ? { h: o.p.replace(/^(第.{1,3}篇)[\s　]*(.*)$/, (m, a, t) => a + '　' + t.replace(/[\s　]+/g, '')), cls: 'bk-h ol-title' } : { p: o.p, id: `top-${j}`, kind: 'meta ol-read', vs: o.vs });
      bs = [...bs, ...top, ...data.ol0.flatMap(g => [{ h: '【' + dayName(g.d) + '】' }, ...g.items.map((o, j) => ({ p: o.p, id: `o${g.d}-${j}`, kind: 'outline', vs: o.vs }))])];
    } else if (lg === 'zh' && data.day > 0 && (data.outline || []).length) {   // 備用來源：當天綱目直接附在資料裡，每點帶經文
      const i = 0;   // 綱目、要點放在禱讀上面
      bs = [...bs.slice(0, i), { h: '綱目' }, ...data.outline.map((o, j) => ({ p: o.p, id: `ol-${j}`, kind: 'outline', vs: o.vs })), ...bs.slice(i)];
    } else if (lg === 'zh' && data.day > 0 && rd.outline && rd.outline.week === data.week) bs = withOutline(bs, rd.outline.zh, data.day);
    if (lg === 'zh' && data.day === 0) html += bdHtml(data);   // 綱目分頁最上面：負擔應用（收合）
    if (lang === 'both' && lg === 'en') html += '<div class="lang-sep">English</div>';
    if (limit) { let n = 0, k = 0; for (; k < bs.length && n < limit; k++) if (bs[k].kind !== 'outline' || data.day === 0) n++; bs = bs.slice(0, k); }   // 收合的綱目不算預覽份量
    // 綱目：連續的綱目點放在同一張卡裡，照層級縮排，方便一眼掃到要的那一點
    const olLv = t => /^[壹貳參叁叄肆伍陸柒捌玖拾]/.test(t) ? 0 : /^[一二三四五六七八九十]+[\s、　]/.test(t) ? 1 : /^[0-9０-９]+[\s　.]/.test(t) ? 2 : /^[a-zａ-ｚ][\s　.]/.test(t) ? 3 : 1;
    const olFold = (b, j) => b.h === '綱目' && (bs[j + 1] || {}).kind === 'outline';   // 當天的綱目預設收合，點開才看
    html += bs.map((b, j) => b.h ? (olFold(b, j) ? foldRow(data, lg) + (lg === 'zh' ? ptsPanel(data) : '') + `<div class="fold-p" data-fp="ol"${rd.fold === 'ol' ? '' : ' hidden'}>` : `<h4${b.cls ? ` class="${b.cls}"` : ''}>${esc(b.h)}</h4>`)
      : (b.kind === 'outline' && (bs[j - 1] || {}).kind !== 'outline' ? '<div class="ol-box">' : '') + `<div class="para ${b.kind}${b.kind === 'outline' ? ' ol-lv' + olLv(b.p) : ''}" data-pid="${b.id}"><span class="tx">${hlText(b.p, hlList(marks[b.id]), b.id)}</span>${(b.vs || []).length ? `<details class="ol-vs"><summary>${b.kind === "outline" ? "" : "經文"}</summary>${b.vs.map(v => `<div>${esc(v)}</div>`).join('')}</details>` : ''}</div>` + (b.kind === 'outline' && (bs[j + 1] || {}).kind !== 'outline' ? '</div>' + (bs.some((x, k) => k < j && olFold(x, k) && bs.slice(k + 1, j + 1).every(y => y.kind === 'outline')) ? '</div>' : '') : '')).join('');
  }
  return html;
}

const mrCache = () => JSON.parse(localStorage.getItem(STORE + '-mr5') || '{}');
async function getMR(week, d, sr = mrSeries()) {
  if (!sr && !mrSeriesList) await loadSeriesList();   // 自動系列：先確認最新是哪一本，避免拿到舊系列的快取
  const key = `${sr || (mrSeriesList || [])[0] || '?'}|${week}|${d}`;
  const cache = mrCache();
  if (cache[key] && !key.startsWith('?')) return cache[key];
  const r = await fetch(`api/mr?series=${encodeURIComponent(sr)}&w=${week}&d=${d}`);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || '讀取失敗');
  if (data.simp) {   // 備用來源（notion）是簡體：轉繁體；系列名稱沿用自己選的，劃記和朗讀才對得上
    const ol = [...(data.outline || []), ...(data.top || []), ...(data.ol0 || []).flatMap(g => g.items)], flat = [...data.zh, ...ol.map(o => o.p), ...ol.flatMap(o => o.vs), data.wtitle || '', data.series || ''];
    const tt = await toTrad(flat); let k = 0;
    data.zh = data.zh.map(() => tt[k++].replace(/^晨興[餵喂]養$/, '晨興餧養')); ol.forEach(o => { o.p = tt[k++]; }); ol.forEach(o => { o.vs = o.vs.map(() => tt[k++]); });
    data.wtitle = tt[k++]; data.series = sr || tt[k]; delete data.simp;
  }
  const c2 = mrCache(); const keys = Object.keys(c2); if (keys.length > 40) delete c2[keys[0]];
  c2[key] = data; localStorage.setItem(STORE + '-mr5', JSON.stringify(c2));
  return data;
}

async function loadMR() {
  const body = document.getElementById('mrBody');
  const date = mrViewDate();
  const at = mrAt(date);
  const d = mrOpt.outline ? 0 : at.day;
  body.classList.remove('short');
  if (mrOpt.dg) return loadDigest(body, at);
  try {
    const data = await getMR(at.week, d, at.series);
    if (!document.body.contains(body)) return;
    rd.data = data; rd.date = ymd(date);
    body.innerHTML = blocksHtml(data, 'zh', 10);
    const mm = document.getElementById('mrMore'); mm.hidden = false; mm.dataset.act = 'rd-open'; mm.textContent = '閱讀全文';
    (data.day === 0 ? bdLoad(data) : ptsLoad(data)).then(ok => { if (ok && document.body.contains(body) && rd.data === data) body.innerHTML = blocksHtml(data, 'zh', 10); });
    // 週標題（來自綱目第一行）
    if (!(rd.outline && rd.outline.week === at.week && rd.outline.series === data.series) && d > 0) {
      getMR(at.week, 0, at.series).then(o => {
        rd.outline = o; rd.title = (o.zh[0] || '').replace(/\s+/g, ' ').trim();
        if (document.body.contains(body)) body.innerHTML = blocksHtml(rd.data, 'zh', 10);
      }).catch(() => {});
    }
  } catch (e) {
    if (document.body.contains(body)) body.innerHTML = `<div class="muted small center">${esc(navigator.onLine ? e.message : '離線中，無法載入')}</div>`;
  }
}

// 職事文摘：這週那篇配的文摘（PDF＋音檔，來源 notion）
const dgCache = {};
// 自己新增的文檔配上對應的五分鐘音檔：同分類、標題相像就合併成一篇（文檔在前、音檔掛上去），不再另外列一篇只有音檔的
function dgMerge(src, cx) {
  const norm = t => String(t || '').replace(/^(真理|生命|事奉)\s*\d*\s*[-－—：:]\s*/, '').replace(/[\s\-－—：:，。、]/g, '');
  const cat = t => (String(t || '').match(/^(真理|生命|事奉)/) || [])[1] || '';
  const sim = (a, b) => { a = norm(a); b = norm(b); if (!a || !b) return 0; const B = new Set(b); return [...a].filter(c => B.has(c)).length / Math.max(a.length, b.length); };
  const used = new Set(), out = [];
  for (const x of src) {
    let best = null, bs = 0;
    for (const c of cx) {
      if (used.has(c) || (cat(x.title) && cat(c.title) && cat(x.title) !== cat(c.title))) continue;
      const s = sim(x.title, c.title); if (s > bs) { bs = s; best = c; }
    }
    if (best && bs >= 0.5 && best.auto && x.pdf) { used.add(best); out.push(x); }   // 來源本來就有全文，自動補的不用
    else if (best && bs >= 0.5) {
      used.add(best);
      // 顯示照來源的編號：真理1、事奉1（分頁與標題都用這個，不用文檔存的「真理-」）
      const label = ((x.title.match(/^(真理|生命|事奉)\s*\d+/) || [])[0] || '').replace(/\s/g, '');
      const core = best.title.replace(/^(真理|生命|事奉)\s*\d*\s*[-－—：:]\s*/, '');
      out.push({ ...best, title: label ? `${label}：${core}` : best.title, audio: best.audio || x.audio, pdf: best.pdf || x.pdf });
    }
    else out.push(x);
  }
  for (const c of cx) {
    if (used.has(c)) continue;
    if (c.auto && src.some(x => (!cat(x.title) || !cat(c.title) || cat(x.title) === cat(c.title)) && sim(x.title, c.title) >= 0.5)) continue;   // 已有自己文檔或來源全文配上，自動補的不要重複列
    out.push(c);
  }
  return out;
}
// 自動補全文：來源沒有 PDF 時，用 repo 裡 dg/<系列>-w<週>.json（由完整信息 PDF 轉文字，定期更新）
async function dgAutoGet(at) {
  try {
    const r = await fetch(`dg/${encodeURIComponent(at.series || '')}-w${at.week}.json`);
    if (!r.ok) return [];
    const j = await r.json();
    return (j.items || []).map((c, i) => { const k = `x:auto-${at.series}-w${at.week}-${i}`; dgText[k] = c.paras || []; return { title: c.title, pdf: k, auto: 1, by: c.by || '' }; });
  } catch (e) { return []; }
}
async function loadDigest(body, at) {
  const key = `${at.series}|${at.week}`;
  try {
    if (!dgCache[key] || (!dgCache[key].length && Date.now() - dgCache[key].at > 6e5)) {   // 沒有文摘的結果 10 分鐘後再問一次
      const [j, cx0] = await Promise.all([fetch(`api/mr?digest=1&series=${encodeURIComponent(at.series || '')}&w=${at.week}`).then(r => r.json()).catch(() => ({})), dgxGet(at)]);
      const src = j.items || [];
      const cx = src.some(x => !x.pdf) ? [...cx0, ...await dgAutoGet(at)] : cx0;   // 來源有全文就不補
      const all = [...src, ...cx], tt = all.length ? await toTrad(all.map(x => x.title)) : [];
      all.forEach((x, i) => { x.title = (tt[i] || x.title).replace(/併/g, '並'); });
      const items = dgMerge(src, cx); items.at = Date.now(); dgCache[key] = items;
    }
    if (!document.body.contains(body)) return;
    const items = dgCache[key]; dgAt[key] = at;
    const up = '';   // 自己上傳文摘已取消（辨識錯字太多）
    // 好幾份文摘：上面一排分頁切換，一次只顯示一份
    const di = Math.min(mrOpt.di || 0, Math.max(0, items.length - 1)), x = items[di];
    body.innerHTML = items.length ? up + (items.length > 1 ? `<div class="seg bk-days dg-tabs">${items.map((y, i) => `<button data-act="dg-tab" data-v="${i}" class="${i === di ? 'on' : ''}">${esc(y.title.split(/[：:]/)[0].slice(0, 8))}</button>`).join('')}</div>` : '')
      + `<div class="dg-item"><div class="dg-t">${esc(x.title)}</div>
      ${x.cid ? `<div class="muted small dg-by">${esc(x.by || '')} 上傳<button class="dg-lk" type="button" data-dged="${x.cid}" data-k="${esc(key)}">編輯</button>${dgMine().includes(x.cid) ? `<button class="dg-lk" type="button" data-dgdel="${x.cid}" data-k="${esc(key)}">刪除</button>` : ''}</div>` : ''}
      ${x.pdf ? `<div class="dg-body muted small" data-pdf="${esc(x.pdf)}">文摘載入中…</div>` : x.audio ? `<div class="dg-body muted small">這篇只有五分鐘文摘音檔，沒有文字稿，點下面打開播放。</div>` : ''}
</div>`
      : `<div class="muted small center">這週（第${at.week}週）還沒有職事文摘</div>` + up;
    body.querySelectorAll('.dg-body[data-pdf]').forEach(dgLoad);
    // 預覽高度跟本日、綱目一樣；「閱讀全文」用卡片下面那顆
    body.classList.remove('open'); body.classList.toggle('short', !items.length);
    const mm = document.getElementById('mrMore');
    if (mm) { mm.hidden = !items.length; mm.dataset.act = 'dg-open'; mm.dataset.v = di; mm.textContent = (x && !x.pdf && x.audio ? '打開文摘' : '閱讀全文') + (x && x.audio ? '・五分鐘文摘' : ''); }
  } catch (e) { if (document.body.contains(body)) body.innerHTML = `<div class="muted small center">${navigator.onLine ? '讀不到職事文摘' : '離線中，無法載入'}</div>`; }
}

// 文摘 PDF：在手機上取出文字、轉繁體，直接顯示
var dgText = {}, dgAt = {};
async function dgTextOf(u) {
  if (!u) return [];   // 只有音檔、沒有 PDF 的文摘（例如雅歌系列）
  if (u.startsWith('x:')) return dgText[u] || [];
  if (!dgText[u]) {
    const doc = await pdfDoc(u), lines = await pdfLines(doc, 1, doc.numPages);
    dgText[u] = (await toTrad(pdfParas(lines))).map(t => t.replace(/併/g, '並').replace(/借著/g, '藉著').replace(/(?<![公千萬鄉鄰故])里(?!程)/g, '裡'));
  }
  return dgText[u];
}
// 文摘分類：標題寫成「真理-標題」
const DG_CAT = ['真理', '生命', '事奉'];
const dgTitle = (c, t) => (c ? c + '-' : '') + t.replace(/^(真理|生命|事奉)\s*[-－—]\s*/, '');
const dgSplit = T => { const m = String(T || '').match(/^(真理|生命|事奉)\s*\d*\s*[-－—：:]\s*(.*)$/); return m ? { c: m[1], t: m[2] } : { c: '', t: String(T || '') }; };
const dgCatHtml = c => `<label class="f">分類</label><div class="seg dg-cat">${DG_CAT.map(x => `<button type="button" data-c="${x}" class="${x === c ? 'on' : ''}">${x}</button>`).join('')}</div>`;
function dgCatWire(root) { root.querySelectorAll('.dg-cat button').forEach(b => { b.onclick = () => { const on = !b.classList.contains('on'); root.querySelectorAll('.dg-cat button').forEach(x => x.classList.remove('on')); b.classList.toggle('on', on); }; }); }
const dgCatOf = root => ((root.querySelector('.dg-cat button.on') || {}).dataset || {}).c || '';
// 上傳時：標題＋分類
function dgMeta(t, c) {
  return new Promise(ok => {
    let dl = document.getElementById('dgMetaDlg');
    if (!dl) { dl = document.createElement('dialog'); dl.id = 'dgMetaDlg'; document.body.appendChild(dl); }
    dl.innerHTML = `<div class="ld-h"><h3>文摘標題</h3><button class="x ld-x" type="button" data-x>✕</button></div>
      <form class="sy-form">${dgCatHtml(c)}<label class="f">標題</label><input type="text" name="t" maxlength="200" value="${esc(t)}" data-nomic>
      <div class="btns"><button class="btn" type="submit">上傳</button></div></form>`;
    dgCatWire(dl);
    let done = false; const end = v => { if (done) return; done = true; dl.close(); ok(v); };
    dl.querySelector('[data-x]').onclick = () => end(null); dl.onclose = () => end(null);
    dl.querySelector('form').onsubmit = e => { e.preventDefault(); const v = e.target.t.value.trim(); if (!v) return; end({ t: v, c: dgCatOf(dl) }); };
    dl.showModal(); if (document.activeElement) document.activeElement.blur();
  });
}
// 大家上傳的文摘（PDF 在手機轉成文字後存到伺服器）
const dgMine = () => JSON.parse(localStorage.getItem(STORE + '-dgmine') || '[]');
async function dgxGet(at) {
  try {
    const j = await (await fetch(`api/mrx?dg=1&series=${encodeURIComponent(at.series || '')}&w=${at.week}`)).json();
    return (j.items || []).map(c => { dgText['x:' + c.id] = c.paras; return { title: c.title, pdf: 'x:' + c.id, cid: c.id, by: c.by }; });
  } catch (e) { return []; }
}
async function dgReload(k) { delete dgCache[k]; const m = document.getElementById('mrBody'); if (m && dgAt[k]) loadDigest(m, dgAt[k]); }
document.addEventListener('change', async ev => {
  const inp = ev.target.closest('.dg-pdf'); if (!inp) return;
  const f = inp.files && inp.files[0], k = inp.dataset.k, at = dgAt[k]; inp.value = ''; if (!f || !at) return;
  const c = syncCfg(); if (!c) { alert('要先設定同步密碼（設定 → 同步）才能上傳，大家才知道是誰傳的。'); return; }
  const box = document.getElementById('mrBody'), say = h => { if (box && box.isConnected) box.innerHTML = `<div class="muted small center pad">${h}</div>`; };
  try {
    say('讀取 PDF 中…');
    if (!pdfLib) { pdfLib = await import('./vendor/pdfjs/pdf.min.mjs'); pdfLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.mjs'; }
    const doc = await pdfLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false, verbosity: 0, cMapUrl: 'vendor/pdfjs/cmaps/', cMapPacked: true }).promise;
    const lines = await pdfLines(doc, 1, doc.numPages);
    let paras;
    if (lines.length) paras = pdfParas(lines);
    else { ocrProg = say; try { paras = await ocrPages(doc, 1, doc.numPages); } finally { ocrProg = null; } }
    paras = (await toTrad(paras)).map(t => t.replace(/併/g, '並').replace(/借著/g, '藉著')).filter(t => t.trim());
    if (!paras.length) throw new Error('這個 PDF 讀不到文字');
    const t0 = dgHead(paras[0]) ? paras[0] : f.name.replace(/\.pdf$/i, ''), raw = paras.slice(0, 3).join('');
    const cat0 = DG_CAT.find(c => raw.slice(0, 40).includes(c)) || '';
    const m = await dgMeta(t0, cat0); if (!m) { dgReload(k); return; }
    if (paras[0] === t0 && m.t === t0) paras.shift();
    const title = dgTitle(m.c, m.t);
    say('上傳中…');
    const r = await fetch('api/mrx', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'dg', id: c.id || c.name, auth: c.auth, series: at.series, w: at.week, title, paras, nick: db.name || '' }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || '上傳失敗');
    localStorage.setItem(STORE + '-dgmine', JSON.stringify([...dgMine(), j.id]));
    const n = (dgCache[k] || []).length; mrOpt.di = n; toast('已上傳，大家都看得到');
  } catch (e) { alert(navigator.onLine ? (e.message || '上傳失敗') : '要連上網路才能上傳'); }
  dgReload(k);
});
// 編輯上傳的文摘文字（修正辨識錯字）：空一行＝分段
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-dged]'); if (!b) return;
  ev.preventDefault(); ev.stopPropagation();
  const id = +b.dataset.dged, k = b.dataset.k, it = (dgCache[k] || []).find(x => x.cid === id), P = dgText['x:' + id] || [];
  const c = syncCfg(); if (!c) { alert('要先設定同步密碼才能修改'); return; }
  let dl = document.getElementById('dgEdDlg');
  if (!dl) { dl = document.createElement('dialog'); dl.id = 'dgEdDlg'; document.body.appendChild(dl); }
  dl.innerHTML = `<div class="ld-h"><h3>編輯文摘文字</h3><button class="x ld-x" type="button" data-x>✕</button></div>
    <p class="muted small">修正辨識錯字。空一行代表分段；短、沒有標點的一行會當小標題。改好儲存，大家看到的也會更新。</p>
    <form class="sy-form" id="dgEdForm">${dgCatHtml(dgSplit(it && it.title).c)}<label class="f">標題</label><input type="text" name="t" maxlength="200" value="${esc(dgSplit(it && it.title).t)}" data-nomic>
    <label class="f">內文 <button type="button" class="dg-lk" data-fix>自動修正錯字</button></label><textarea name="p" class="dg-ed-ta" data-nomic>${esc(P.join('\n\n'))}</textarea>
    <div class="btns"><button class="btn" type="submit">儲存</button></div></form>`;
  dl.querySelector('[data-x]').onclick = () => dl.close(); dgCatWire(dl);
  dl.querySelector('[data-fix]').onclick = () => { const ta = dl.querySelector('[name=p]'), o = ta.value, n = o.split(/\n\s*\n/).map(ocrSmart).join('\n\n'); ta.value = n; let k = 0; for (let i = 0; i < o.length; i++) if (o[i] !== n[i]) k++; toast(n === o ? '沒有找到要修正的字' : '已修正，檢查一下再儲存'); };
  dl.showModal(); if (document.activeElement) document.activeElement.blur();
  dl.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const F = e.target, btn = F.querySelector('[type=submit]');
    const paras = F.p.value.split(/\n\s*\n/).map(t => t.replace(/\s*\n\s*/g, '').trim()).filter(Boolean), title = F.t.value.trim() ? dgTitle(dgCatOf(dl), F.t.value.trim()) : '';
    if (!paras.length) { alert('內容不能是空的'); return; }
    btn.disabled = true; btn.textContent = '儲存中…';
    try {
      const r = await fetch('api/mrx', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'dgedit', id: c.id || c.name, auth: c.auth, did: id, title, paras }) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || '儲存失敗');
      dl.close(); toast('已儲存'); dgReload(k);
    } catch (err) { alert(navigator.onLine ? err.message : '要連上網路才能儲存'); btn.disabled = false; btn.textContent = '儲存'; }
  };
}, true);
document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-dgdel]'); if (!b) return;
  ev.preventDefault(); ev.stopPropagation();
  if (!confirm('刪除這份上傳的文摘？大家都會看不到。')) return;
  const c = syncCfg() || {};
  try {
    const r = await fetch('api/mrx', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'dgdel', id: c.id || c.name, auth: c.auth, did: +b.dataset.dgdel }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || '刪除失敗');
    localStorage.setItem(STORE + '-dgmine', JSON.stringify(dgMine().filter(x => x !== +b.dataset.dgdel)));
    mrOpt.di = 0; toast('已刪除'); dgReload(b.dataset.k);
  } catch (e) { alert(navigator.onLine ? e.message : '要連上網路才能刪除'); }
}, true);
const dgHead = t => t.length <= 24 && !/[，。；：、？！」』）)]$/.test(t);   // 短、沒有句讀的行是小標題
// 今日卡片：每份文摘先直接顯示開頭幾段，「閱讀全文」打開抽屜（可朗讀）
async function dgLoad(box) {
  const u = box.dataset.pdf;
  try {
    const T = (await dgTextOf(u)).filter((t, i) => i || !dgHead(t));
    if (!document.body.contains(box)) return;
    box.className = 'dg-body'; box.innerHTML = T.slice(0, 3).map(t => dgHead(t) ? `<h4>${esc(t)}</h4>` : `<div class="para">${esc(t)}</div>`).join('');
  } catch (err) { if (document.body.contains(box)) box.innerHTML = `${navigator.onLine ? '文摘讀取失敗' : '離線中，無法載入'}　<button class="chip ghost" type="button" onclick="dgLoad(this.parentNode)">再試一次</button>`; }
}
async function openDigest(list, i) {
  const x = list[i]; if (!x) return;
  ts = { kind: 'dg', arg: x, list, i };
  const dlg = document.getElementById('textSheet');
  dlg.innerHTML = `<div class="rd-head"><div class="grab"></div><div class="rd-row"><div class="rd-t">載入中…</div><button class="x" data-ts="close" aria-label="關閉">✕</button></div></div><div class="rd-body"><div class="muted center pad">載入中…</div></div>`;
  if (!dlg.open) dlg.showModal();
  try {
    const T = await dgTextOf(x.pdf);
    // 音檔開頭會先念標題：標題當第一段，朗讀才對得上
    const blocks = [{ h: x.title }, ...T.filter((t, i) => i || !dgHead(t)).map(t => dgHead(t) ? { h: t } : { p: t })];
    if (!x.pdf && x.audio) blocks.push({ p: '這篇文摘只有五分鐘音檔，沒有文字稿。按上方「五分鐘文摘」就可以播放。' });
    if (ts.kind !== 'dg' || ts.arg !== x) return;
    ts.data = { key: (x.audio || x.pdf).replace(/^.*attachment%3A([0-9a-f-]{36}).*$/i, '$1').slice(0, 40), title: x.title, blocks, audio: x.audio || '' };
    renderText();
  } catch (e) { dlg.querySelector('.rd-body').innerHTML = `<div class="muted center pad">${navigator.onLine ? '文摘讀取失敗' : '離線中，無法載入'}</div>`; }
}

/* 全文閱讀（底部抽屜） */
function openReader() {
  if (!rd.data) return;
  const dlg = document.getElementById('reader');
  dlg.showModal();
  renderReader();
  dlg.querySelector('.rd-body').scrollTop = 0;
}
function renderReader() {
  const dlg = document.getElementById('reader');
  const data = rd.data;
  const dt = parseYmd(rd.date);
  const dayLabel = data.day === 0 ? '綱目' : dayName(data.day);
  const n = Object.values((db.hl[hlKey(data)] || {}).items || {}).flatMap(hlList).length;
  const scroll = dlg.querySelector('.rd-body') ? dlg.querySelector('.rd-body').scrollTop : 0;
  const trBox = document.getElementById('tour'), trIn = trBox && dlg.contains(trBox);   // 重畫會洗掉導覽框，先記下
  dlg.innerHTML = `
  <div class="rd-head">
    <div class="grab"></div>
    <div class="rd-row"><div><div class="rd-t">晨興聖言・${dayLabel}（${dt.getMonth() + 1}/${dt.getDate()}）</div>
      <div class="muted small">${esc(rd.title || (data.wtitle ? `第${zhNum(data.week)}週 ${data.wtitle}` : `第${data.week}週`))}</div></div>
      <button class="x" data-rd="close" aria-label="關閉">✕</button>
    </div>
    ${auBar()}
    ${penHtml()}
  </div>
  <div class="rd-body ${pm ? 'pm' : ''}">
    ${blocksHtml(data, 'zh')}
    ${mrQHtml(data)}
    ${noteHtml()}
  </div>`;
  if (trIn) { dlg.appendChild(trBox); setTimeout(tourPlace, 30); }
  dlg.querySelector('.rd-body').scrollTop = scroll;
  if (mrQ === null) mrQLoad().then(() => { if (dlg.open && rd.data === data && mrQOf(data).length) renderReader(); });
  (data.day === 0 ? bdLoad(data) : ptsLoad(data)).then(ok => { if (ok && dlg.open && rd.data === data) renderReader(); });
  barScroll(dlg);
  auAfter();
}

/* ---------- 劃記與筆記（晨興、經文、生命讀經、書報共用） ---------- */
function tsKey() {
  const d = ts && ts.data;
  if (!d) return '';
  if (ts.view === 'toc') return '';
  return ts.kind === 'gs' ? (ts.arg.w ? `gs|${ts.arg.w}|${ts.arg.d}` : `co|${ts.arg.x.b}|${ts.arg.x.m}|${ts.arg.x.p}`) : ts.kind === 'bible' ? `bible|${ts.arg}` : ts.kind === 'gd' ? `gd|${d.k === 'ot' ? 'o' : ''}${d.p}` : ts.kind === 'ls' ? `ls|${d.b}|${d.m}` : ts.kind === 'dg' ? `dg|${d.key}` : bookHlKey(ts.arg, ts.ci);
}
function hlCtx() {
  const R = document.getElementById('reader'), T = document.getElementById('textSheet');
  if (R.open && rd.data) return { dlg: R, key: hlKey(rd.data), meta: { kind: 'mr', label: `晨興・${rd.data.day === 0 ? '綱目' : dayName(rd.data.day)}`, date: rd.date, week: rd.data.week, day: rd.data.day }, redraw: renderReader };
  if (T.open && ts && ts.data && ts.view !== 'toc') {
    const d = ts.data;
    const label = ts.kind === 'gs' ? `共追・${d.title}` : ts.kind === 'bible' ? chName(ts.arg) : ts.kind === 'gd' ? `讀經指引・${d.r}` : ts.kind === 'ls' ? `${d.book} ${d.title}` : ts.kind === 'dg' ? `職事文摘・${d.title}` : (bk => bk.toc.length > 1 ? `${bk.title}・${bk.toc[ts.ci].t}` : bk.title)(bookFix(shelf().find(x => x.id === ts.arg)));
    return { dlg: T, key: tsKey(), meta: { kind: ts.kind === 'gs' ? 'ls' : ts.kind === 'dg' ? 'book' : ts.kind === 'gd' ? 'bible' : ts.kind, label, date: today() }, redraw: () => { const y = T.querySelector('.rd-body').scrollTop; renderText(); T.querySelector('.rd-body').scrollTop = y; } };
  }
  return null;
}
const hlCount = key => Object.values((db.hl[key] || {}).items || {}).flatMap(hlList).length;
// 劃記開關放在抽屜標題列，捲到哪段都按得到
const modeSwitch = () => `<button class="pen-mode ${pm ? 'on' : ''}" data-pen="mode" role="switch" aria-checked="${pm}">劃記<i></i></button>`;
function penHtml() {
  const c = hlCtx(), n = c ? hlCount(c.key) : 0;
  return `<div class="pen">
      <div class="pen-row">
        <button class="pen-toggle ${rd.hl ? 'on' : ''}" data-pen="toggle">筆的樣式 <span class="pen-sw" style="${hlStyle(pen)}">樣</span> ${rd.hl ? '▴' : '▾'}</button>
        ${modeSwitch()}
      </div>
      ${rd.hl ? `
      <div class="muted small">${pm ? '左右劃過文字即可劃記' : '已關閉劃記，可長按選字複製'}・已存 ${n} 處</div>
      <div class="pen-colors">${PEN_COLORS.map((c, i) => `<button data-pen="c" data-v="${i}" style="background:${c}" class="${pen.c === i ? 'on' : ''}" aria-label="顏色"></button>`).join('')}</div>
      <div class="seg pen-styles">${PEN_STYLES.map(([k, t]) => `<button data-pen="s" data-v="${k}" class="${pen.s === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="pen-alpha"><span class="muted small">濃度</span>${PEN_ALPHA.map(a => `<button data-pen="a" data-v="${a}" class="${pen.a === a ? 'on' : ''}">${Math.round(a * 100)}%</button>`).join('')}
        ${n ? '<button class="x sm" data-pen="clear" aria-label="清除全部重點">✕</button>' : ''}</div>` : ''}
    </div>`;
}
// 讀的時候寫的摸著，存在 db.rnote[key]（舊的「筆記」併進摸著）
const touchText = r => [r.note, r.word, ...Object.keys(r.pn || {}).sort((a, b) => a - b).map(i => r.pn[i].t)].filter(x => x && x.trim()).join('\n');
// 書報、生命讀經：每按一次「讀到這裡」，那段下面多一個摸著框（存在 db.rnote[key].pn[段落] = {t, d}）；以前的框留在原處
function pnRender(dlg) {
  const c = hlCtx(); if (!c) return;
  const at = dlg.querySelector('.bk-p.at'), r0 = db.rnote[c.key];
  // 舊的：寫在最下面摸著框的，搬到讀到這裡的框
  if (at && r0 && !r0.pn && (r0.word || r0.note || '').trim()) { r0.pn = { [at.dataset.v]: { t: [r0.note, r0.word].filter(x => x && x.trim()).join('\n'), d: r0.date || today() } }; delete r0.word; delete r0.note; save(); const w = dlg.querySelector('textarea[data-rn=word]'); if (w) w.value = ''; }
  const P = ((db.rnote[c.key] || {}).pn) || {}, ids = new Set(Object.keys(P));
  if (at) ids.add(at.dataset.v);
  [...ids].forEach(i => { const p = document.getElementById('bp-' + i); if (!p) return; const x = P[i] || {};
    p.insertAdjacentHTML('afterend', `<div class="card rnote at-note"><label class="f">摸著${x.d ? `<span class="muted small">　${x.d.slice(5).replace('-', '/')}</span>` : ''}</label><textarea data-pn="${i}" rows="2" placeholder="讀到這裡摸著的">${esc(x.t || '')}</textarea></div>`); });
}
document.addEventListener('input', ev => {
  const t = ev.target.closest('[data-pn]'); if (!t) return;
  const c = hlCtx(); if (!c) return;
  const r = db.rnote[c.key] || (db.rnote[c.key] = { ...c.meta }), P = r.pn || (r.pn = {});
  if (t.value.trim()) P[t.dataset.pn] = { t: t.value, d: (P[t.dataset.pn] || {}).d || today() }; else delete P[t.dataset.pn];
  if (!Object.keys(P).length) delete r.pn;
  r.date = c.meta.date;
  if (!touchText(r).trim()) delete db.rnote[c.key];
  clearTimeout(pnT); pnT = setTimeout(save, 500);
});
let pnT = 0;
// 晨興每天的問題：幫助釐清思路，回答存在 db.bkAns（不進本週摸著）
var mrQ = null;
async function mrQLoad() { try { mrQ = await (await fetch('data/mrq.json', { cache: 'no-cache' })).json(); } catch (e) { mrQ = mrQ || {}; } }
function mrQOf(d) { const x = mrxOf(d); if (x && (x.q || []).length) return x.q; return (((mrQ || {})[`${d.series}|${d.week}`] || {})[d.day]) || []; }
function mrQHtml(d) {
  const Q = mrQOf(d);
  if (!Q.length) {   // 文字版還沒整理：直接看部落格上這週的問題圖（跟要點同一篇）
    if (!d.day) return '';
    const g = (ptsOf(d) || {}).q; if (!g) return `<div class="mr-q mrx-add">${mrxBtn(d, 'q', '＋ 打這天的問題（大家都會看到）')}</div>`;
    const k = `mr|${d.series}|${d.week}|${d.day}|img`;
    return `<details class="mr-q fold-q"${(db.bkAns || {})[k] ? ' open' : ''}><summary>問題</summary><div class="cp-row">${mrxBtn(d, 'q', '打成文字')}</div><img class="mr-q-img" src="https://drive.google.com/thumbnail?id=${encodeURIComponent(g)}&sz=w1600" alt="這週的問題" loading="lazy">${bkAnsHtml(k)}</details>`;
  }
  const has = Q.some((q, i) => (db.bkAns || {})[`mr|${d.series}|${d.week}|${d.day}|${i}`]);
  return `<details class="mr-q fold-q"${has ? ' open' : ''}><summary>問題（${Q.length}）</summary><div class="cp-row"><button type="button" class="cp-b" data-copy="${esc(`週${'日一二三四五六'[d.day] || ''}問題\n` + Q.map((q, i) => `${i + 1}. ${q.replace(/[（(]\s*P[^）)]*[）)]/g, '')}`).join('\n'))}">複製問題</button>${mrxBtn(d, 'q', '編輯')}</div>${Q.map((q, i) => `<div class="mr-q-i"><div class="mr-q-t">${i + 1}. ${esc(q.replace(/[（(]\s*P[^）)]*[）)]/g, ''))}</div>${bkAnsHtml(`mr|${d.series}|${d.week}|${d.day}|${i}`)}</div>`).join('')}</details>`;
}
function noteHtml() {
  const c = hlCtx(), r = (c && db.rnote[c.key]) || {};
  return `<div class="card rnote">
      <label class="f">摸著</label><textarea data-rn="word" rows="3" placeholder="讀的時候摸著的">${esc([r.note, r.word].filter(x => x && x.trim()).join('\n'))}</textarea>
      <div class="muted small rn-st">${(r.word || r.note) ? '已儲存' : '打字會自動儲存'}</div>
    </div>`;
}
document.addEventListener('input', ev => {
  const yr = ev.target.closest('[data-yr]');
  if (yr) { const r = db.yr[yr.dataset.yr] || (db.yr[yr.dataset.yr] = { a: [] }); if (yr.dataset.i === 't') r.text = yr.value; else { r.a = r.a || []; r.a[+yr.dataset.i] = yr.value; } save(); const st = document.querySelector('.yr-st'); if (st) st.textContent = '已儲存'; return; }
  const qa = ev.target.closest('[data-qa]');
  if (qa) { const A = db.qaAns || (db.qaAns = {}); if (qa.value.trim()) A[qa.dataset.qa] = qa.value; else delete A[qa.dataset.qa]; save(); const st = qa.closest('.qa').querySelector('.qa-st'); if (st) st.textContent = '已儲存'; return; }
  const pn = ev.target.closest('[data-pr-note]');
  if (pn) { const x = db.prayer.find(p => p.id === pn.dataset.prNote); if (x) { x.result = pn.value; x.noteDate = today(); save(); } return; }
  const t = ev.target.closest('[data-rn]'); if (!t) return;
  const c = hlCtx(); if (!c) return;
  const r = db.rnote[c.key] || (db.rnote[c.key] = { ...c.meta });
  r.date = c.meta.date; r.word = t.value; delete r.note;
  if (!touchText(r).trim()) delete db.rnote[c.key];
  save();
  const st = t.closest('.rnote').querySelector('.rn-st'); if (st) st.textContent = '已儲存';
});
function addHL(parts) {
  const c = hlCtx(); if (!c) return;
  const rec = db.hl[c.key] || (db.hl[c.key] = { ...c.meta, items: {} });
  Object.assign(rec, c.meta);
  parts.forEach(({ pid, from, to, t }) => {
    const list = hlList(rec.items[pid]);
    list.push({ from, to, c: pen.c, s: pen.s, a: pen.a, t });
    rec.items[pid] = list;
  });
  save();
}
function removeHL(ref) {
  const c = hlCtx(); if (!c) return;
  const [pid, ri] = ref.split('|'), rec = db.hl[c.key];
  if (!rec) return;
  const list = hlList(rec.items[pid]); list.splice(+ri, 1);
  if (list.length) rec.items[pid] = list; else delete rec.items[pid];
  if (!Object.keys(rec.items).length) delete db.hl[c.key];
  save();
}
// 只算正文文字（不算經節號、註解記號、書籤標籤）
const txSkip = n => n.parentElement.closest('sup,.bk-flag,.bk-mark');
function txNodes(tx) { const w = document.createTreeWalker(tx, NodeFilter.SHOW_TEXT), a = []; let n; while ((n = w.nextNode())) if (!txSkip(n)) a.push(n); return a; }
function txOff(tx, node, o) {
  const pt = document.createRange(); pt.setStart(node, o);
  let t = 0;
  for (const n of txNodes(tx)) {
    if (n === node) return t + o;
    if (pt.comparePoint(n, n.length) < 0) t += n.length; else break;
  }
  return t;
}
// 目前選取範圍 → 各段的 {pid, from, to, t}
function selParts() {
  const sel = getSelection();
  if (!sel.rangeCount || sel.isCollapsed) return null;
  return rangeParts(sel.getRangeAt(0));
}
function rangeParts(r) {
  const c = hlCtx(); if (!c) return null;
  const body = c.dlg.querySelector('.rd-body');
  if (!body || !body.contains(r.commonAncestorContainer)) return null;
  const parts = [];
  body.querySelectorAll('[data-pid] > .tx').forEach(tx => {
    if (!r.intersectsNode(tx)) return;
    const text = txNodes(tx).map(n => n.data).join('');
    const from = tx.contains(r.startContainer) ? txOff(tx, r.startContainer, r.startOffset) : 0;
    const to = tx.contains(r.endContainer) ? txOff(tx, r.endContainer, r.endOffset) : text.length;
    // 新劃記直接避開出處括號（存進去的區間就不含出處）
    let segs = [[from, to]];
    hlRefRanges(text).forEach(([a, b]) => { segs = segs.flatMap(([x, y]) => b <= x || a >= y ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, b), y]]); });
    segs.forEach(([x, y]) => { const t = text.slice(x, y); if (t.trim()) parts.push({ pid: tx.parentNode.dataset.pid, from: x, to: y, t }); });
  });
  return parts.length ? { parts, rect: r.getBoundingClientRect() } : null;
}
let selBar = null;   // { kind:'mark', parts } 或 { kind:'del', ref }
function showBar(rect, html, state) {
  const c = hlCtx(); if (!c) return;
  const dlg = c.dlg, box = dlg.getBoundingClientRect();
  let bar = dlg.querySelector('.sel-bar');
  if (!bar) { bar = document.createElement('div'); bar.className = 'sel-bar'; dlg.appendChild(bar); }
  bar.innerHTML = html; bar.classList.toggle('put', !!state.put);
  bar.style.position = 'absolute';
  const hw = Math.max(70, bar.offsetWidth / 2 + 8);
  bar.style.left = Math.min(box.width - hw, Math.max(hw, rect.left + rect.width / 2 - box.left)) + 'px';
  const up = rect.top - box.top - 10 - bar.offsetHeight > 60;   // 上面放不下就放到下面
  bar.style.transform = up ? '' : 'translate(-50%,0)';
  bar.style.top = (up ? rect.top - box.top - 10 : rect.bottom - box.top + 10) + 'px';
  selBar = state;
}
// 點劃記 → 把那段文字放進下面的摸著或問題回答
function hlPut(c, ref, v) {
  const dlg = c.dlg, t = [...dlg.querySelectorAll(`.hl[data-r="${ref}"]`)].map(e => e.textContent).join('').trim(); if (!t) return;
  const ta = v === 'n' ? (dlg.querySelector('.bk-p.at + .at-note textarea') || dlg.querySelector('textarea[data-rn=word]')) : qTas(dlg)[+v]; if (!ta) return;
  const q = ta.closest('details'); if (q) q.open = true;
  ta.value = (ta.value.trim() ? ta.value.replace(/\s+$/, '') + '\n' : '') + t + '\n';
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  toast(v === 'n' ? '已放進摸著' : '已放進問題' + (qTas(dlg).length > 1 ? +v + 1 : ''));
}
function gdDone(d) {
  const P = BP(), f = gdF(d.k); P[f] = Math.max(P[f] || 0, d.i + 1);
  d.full.forEach(c => { if (!P.read.includes(c)) readChapter(c, true); });
  if (!curLamb() && !todayEntry('bible')) db.bible.push({ id: uid(), date: today(), progress: `指引 ${d.r}`, word: '', auto: 1 });
  save(); toast(`${d.name} 讀完了`);
}
// 可以放進的問題回答框：晨興問題、生命讀經問答
const qTas = dlg => [...dlg.querySelectorAll('.mr-q .bk-ans, .card.qa textarea[data-qa]')];
function hideBar() { document.querySelectorAll('.sel-bar').forEach(b => b.remove()); selBar = null; }
const MARK_BTN = `<button class="mk" data-hl="mark">劃記</button>`;
function barScroll(dlg) {
  dlg.querySelector('.rd-body').addEventListener('scroll', () => {
    if (!selBar) return;
    if (selBar.kind === 'del') {
      const h = dlg.querySelector(`.hl[data-r="${selBar.ref}"]`);
      return h ? showBar(h.getBoundingClientRect(), dlg.querySelector('.sel-bar').innerHTML, selBar) : hideBar();
    }
    const x = selParts();
    if (x) showBar(x.rect, MARK_BTN, { kind: 'mark', parts: x.parts }); else hideBar();
  }, { passive: true });
}
// 劃記模式：不用系統選字（避免跳出複製／搜尋選單），手指橫向劃過就畫上
let pm = localStorage.getItem(STORE + '-pm') === '1';   // 劃記預設關閉；打開後會記住
function caretAt(x, y) {
  if (document.caretPositionFromPoint) { const q = document.caretPositionFromPoint(x, y); if (q && q.offsetNode) return [q.offsetNode, q.offset]; }
  if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (r) return [r.startContainer, r.startOffset]; }
  return null;
}
let drag = null;
function dragRange(e) {
  if (!drag.a[0].isConnected) return null;
  const b = caretAt(e.clientX, e.clientY); if (!b) return null;
  const r = document.createRange(), [an, ao] = drag.a;
  r.setStart(an, ao); r.setEnd(an, ao);
  if (r.comparePoint(b[0], b[1]) < 0) { r.setStart(b[0], b[1]); } else r.setEnd(b[0], b[1]);
  return snapSentence(r);
}
// 劃記自動對齊整句：起點往前到句首、終點往後到句點（年長者常劃不到第一個字）
const SEN_END = /[。！？；!?]/, SEN_TAIL = /[」』”’）)〉》]/;
function txPoint(tx, off) {
  let t = 0; const ns = txNodes(tx);
  for (const n of ns) { if (off <= t + n.length) return [n, off - t]; t += n.length; }
  const l = ns[ns.length - 1]; return l ? [l, l.length] : null;
}
function snapSentence(r) {
  if (r.collapsed) return r;
  const txOf = n => (n.nodeType === 1 ? n : n.parentNode).closest('[data-pid] > .tx');
  const ta = txOf(r.startContainer), tb = txOf(r.endContainer);
  if (!ta || !tb) return r;
  const A = txNodes(ta).map(n => n.data).join(''), B = ta === tb ? A : txNodes(tb).map(n => n.data).join('');
  let from = txOff(ta, r.startContainer, r.startOffset), to = txOff(tb, r.endContainer, r.endOffset);
  // 起點：剛好落在上一句的句點／引號上 → 往後跳過；否則往前找到句首
  while (from < A.length && (SEN_END.test(A[from]) || SEN_TAIL.test(A[from]) || /\s/.test(A[from]))) from++;
  let i = from; while (i > 0 && !SEN_END.test(A[i - 1]) && !(SEN_TAIL.test(A[i - 1]) && i > 1 && SEN_END.test(A[i - 2]))) i--;
  while (i < A.length && (SEN_TAIL.test(A[i]) || /\s/.test(A[i]))) i++;
  from = i;
  // 終點：只超過句點一兩個字 → 收回到那個句點；否則往後找到句點
  const lo = ta === tb ? from : 0;
  let k = to - 1; while (k >= lo && k >= to - 3 && !SEN_END.test(B[k])) k--;
  let e;
  if (k >= lo && k >= to - 3 && SEN_END.test(B[k]) && k + 1 < to) e = k + 1;
  else { e = Math.max(to - 1, lo); while (e < B.length && !SEN_END.test(B[e])) e++; e = Math.min(B.length, e + 1); }
  while (e < B.length && SEN_TAIL.test(B[e])) e++;
  if (ta === tb && e <= from) return r;
  const ps = txPoint(ta, from), pe = txPoint(tb, e); if (!ps || !pe) return r;
  const n = document.createRange(); n.setStart(ps[0], ps[1]); n.setEnd(pe[0], pe[1]);
  return n.collapsed ? r : n;
}
// 劃的時候即時顯示：用色塊蓋在字上（iPhone 舊版不支援 CSS Highlight，所以自己畫）
function previewRange(r) {
  let L = document.getElementById('penPv');
  if (!r) { if (L) L.remove(); return; }
  const D = drag && drag.D; if (!D) return;
  if (!L || L.parentNode !== D) { if (L) L.remove(); L = document.createElement('div'); L.id = 'penPv'; D.appendChild(L); }
  const o = D.getBoundingClientRect(), col = PEN_COLORS[pen.c] || PEN_COLORS[0];
  const M = [];   // 同一行的合成一塊，不會重疊變深
  [...r.getClientRects()].filter(q => q.width > 1 && q.height > 1).forEach(q => {
    const m = M.find(m => Math.abs(m.top + m.height / 2 - (q.top + q.height / 2)) < Math.min(m.height, q.height) / 2);
    if (m) { const l = Math.min(m.left, q.left), rr = Math.max(m.left + m.width, q.right), t = Math.min(m.top, q.top), bb = Math.max(m.top + m.height, q.bottom); Object.assign(m, { left: l, width: rr - l, top: t, height: bb - t }); }
    else M.push({ left: q.left, top: q.top, width: q.width, height: q.height });
  });
  L.innerHTML = M.map(q => `<i style="left:${q.left - o.left}px;top:${q.top - o.top}px;width:${q.width}px;height:${q.height}px;background:${col}"></i>`).join('');
}
// 手機用 touch 事件（橫向劃＝劃記，直向＝捲動）；電腦用滑鼠拖曳
function dragStart(D, x, y, target) {
  if (!pm || !target.closest('[data-pid] > .tx') || target.closest('.hl,sup,.bk-mark')) return false;
  const a = caretAt(x, y); if (!a) return false;
  drag = { D, a, x, y, on: false, off: false };
  return true;
}
function dragMove(x, y) {
  if (!drag || drag.off) return false;
  if (!drag.on) {
    const dx = Math.abs(x - drag.x), dy = Math.abs(y - drag.y);
    if (dx < 6 && dy < 6) return false;
    if (dy > dx) { drag.off = true; return false; }   // 直向 → 交給捲動
    drag.on = true; hideBar();
  }
  drag.r = dragRange({ clientX: x, clientY: y }); previewRange(drag.r);
  return true;
}
function dragEnd(ok) {
  if (!drag) return;
  const d = drag; drag = null; previewRange(null);
  if (ok && d.on && d.r && !d.r.collapsed) {
    const x = rangeParts(d.r);
    if (x) { addHL(x.parts); const c = hlCtx(); if (c) c.redraw(); }
    d.D.dataset.dragged = '1'; setTimeout(() => delete d.D.dataset.dragged, 400);
  }
}
['reader', 'textSheet'].forEach(id => {
  const D = document.getElementById(id);
  D.addEventListener('touchstart', e => { if (e.touches.length === 1) dragStart(D, e.touches[0].clientX, e.touches[0].clientY, e.target); }, { passive: true });
  D.addEventListener('touchmove', e => {
    if (!drag) return;
    if (dragMove(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault();
  }, { passive: false });
  D.addEventListener('touchend', () => dragEnd(true));
  D.addEventListener('touchcancel', () => dragEnd(false));
  D.addEventListener('contextmenu', e => { if (pm && e.target.closest('[data-pid] > .tx')) e.preventDefault(); });
  D.addEventListener('mousedown', e => { if (e.button === 0 && !('ontouchstart' in window) && dragStart(D, e.clientX, e.clientY, e.target)) e.preventDefault(); });
  D.addEventListener('mousemove', e => { if (drag && !('ontouchstart' in window)) dragMove(e.clientX, e.clientY); });
  D.addEventListener('mouseup', () => { if (!('ontouchstart' in window)) dragEnd(true); });
});
let barTouch = false;
document.addEventListener('selectionchange', () => {
  if (!hlCtx() || barTouch) return;
  const s = selParts();
  if (s) showBar(s.rect, MARK_BTN, { kind: 'mark', parts: s.parts });
  else if (selBar && selBar.kind === 'mark') setTimeout(() => { if (!barTouch && !selParts()) hideBar(); }, 250);
});
['reader', 'textSheet'].forEach(id => ['pointerdown', 'touchstart', 'mousedown'].forEach(t => document.getElementById(id).addEventListener(t, ev => {
  if (ev.target.closest('.sel-bar')) { barTouch = true; if (t === 'mousedown') ev.preventDefault(); }
}, { passive: false })));
// 劃記按鈕、筆設定、點已劃文字：回傳 true 表示已處理
function sharedClick(ev) {
  const c = hlCtx(); if (!c) return false;
  if (c.dlg.dataset.dragged) return true;
  const hb = ev.target.closest('[data-hl]');
  if (hb) {
    barTouch = false;
    if (hb.dataset.hl === 'mark' && selBar && selBar.parts) addHL(selBar.parts);
    if (hb.dataset.hl === 'unmark' && selBar && selBar.ref) removeHL(selBar.ref);
    if (hb.dataset.hl === 'put' && selBar && selBar.ref) { hlPut(c, selBar.ref, hb.dataset.v); getSelection().removeAllRanges(); hideBar(); return true; }
    getSelection().removeAllRanges(); hideBar();
    c.redraw(); return true;
  }
  const pb = ev.target.closest('[data-pen]');
  if (pb) {
    const { pen: act, v } = pb.dataset;
    if (act === 'toggle') rd.hl = !rd.hl;
    if (act === 'mode') { pm = !pm; localStorage.setItem(STORE + '-pm', pm ? '1' : ''); }
    if (act === 'c') pen.c = +v;
    if (act === 's') pen.s = v;
    if (act === 'a') pen.a = +v;
    if (act === 'clear' && confirm('清除這篇所有重點？')) { delete db.hl[c.key]; save(); }
    localStorage.setItem(STORE + '-pen', JSON.stringify(pen));
    c.redraw(); return true;
  }
  barTouch = false;
  if (ev.target.closest('textarea,input')) return true;
  const h = ev.target.closest('[data-pid] .hl');
  if (h && getSelection().isCollapsed) {
    const QT = qTas(c.dlg), qn = QT.length, hasN = !!c.dlg.querySelector('textarea[data-rn=word], textarea[data-pn]');
    const Q0 = qn && rd.data && c.dlg.id === 'reader' ? mrQOf(rd.data).map(q => q.replace(/[（(]\s*P[^）)]*[）)]/g, '')) : [];
    const Q = QT.map((t, i) => t.dataset.qa ? ((t.closest('.mic-wrap') || t).previousElementSibling || {}).textContent || '' : Q0[i] || '');
    showBar(h.getBoundingClientRect(), (hasN || qn ? `<div class="pt-l">放進</div>` : '') + (hasN ? `<button class="pt pt-mo" data-hl="put" data-v="n">摸著</button>` : '')
      + Q.slice(0, qn).map((q, i) => `<button class="pt" data-hl="put" data-v="${i}"><span class="pt-n">${i + 1}</span>${esc(q)}</button>`).join('')
      + `<button class="pt pt-del" data-hl="unmark">移除劃記</button>`, { kind: 'del', ref: h.dataset.r, put: 1 });
    return true;
  }
  if (!getSelection().isCollapsed) return true;   // 正在選字，不要觸發段落點擊
  hideBar();
  return false;
}

document.getElementById('reader').addEventListener('click', ev => {
  const dlg = ev.currentTarget;
  if (ev.target === dlg) return dlg.close();      // 點背景關閉
  if (sharedClick(ev)) return;
  if (auTap(ev)) return;
  const au = ev.target.closest('[data-ts]'); if (au && /^au(-|$)/.test(au.dataset.ts)) return auClick(au);
  const b = ev.target.closest('[data-rd]');
  if (b) {
    const { rd: act, v } = b.dataset;
    if (act === 'close') return dlg.close();
    if (act === 'lang') rd.lang = v;
    return renderReader();
  }
});
document.getElementById('reader').addEventListener('close', () => { if (AU.id[0] === 'm') auStop(); hideBar(); keepScroll = true; render(); });

async function loadSeriesList() {
  if (mrSeriesList) return;
  try {
    { const L = await (await fetch('api/mr?list=1')).json(); mrSeriesList = L.simp ? await toTrad(L.series || []) : L.series || [];
      const nw = L.now, M = db.mr, W = L.weeks || {};
      if (mrSeriesList.length) localStorage.setItem(STORE + '-mrinfo', JSON.stringify({ list: mrSeriesList, weeks: W }));
      if (M.series) {
        // 自己選的系列：照自己的週數，讀完這本（超過篇數）就接下一本，多出來的週數帶過去
        const at = mrAt(new Date()), moved = at.series !== M.series ? at.series : '';
        if (moved) { M.series = moved; M.week = at.week; M.anchor = ymd(mondayOf(new Date())); }
        if (moved) { save(); keepScroll = true; render(); toast(`晨興已接到下一本：${moved} 第${M.week}週`); }
      } else if (nw && nw.anchor && M.auto !== nw.series + nw.anchor && M.cur !== nw.series) {
        // 自動：跟 podcast 的進度；新系列開始的那週一到了才換
        if (mondayOf(new Date()) >= parseYmd(nw.anchor)) {
          M.cur = nw.series; M.auto = nw.series + nw.anchor; M.week = 1; M.anchor = nw.anchor;
          save(); keepScroll = true; render(); toast('晨興已進到新系列：' + nw.series);
        } else if (!M.cur && mrSeriesList[1]) {   // 新系列還沒開始：這週是上一本的最後一週
          M.cur = mrSeriesList[1]; if (W[M.cur]) { M.week = W[M.cur]; M.anchor = ymd(mondayOf(new Date())); }
          save(); keepScroll = true; render();
        }
      }
    }
    const sel = document.getElementById('seriesSel');
    if (sel) sel.innerHTML = seriesOptions();
  } catch (e) {}
}

/* ---------- 晨興進度設定 ---------- */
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

/* ---------- 簿本 ---------- */
function notebookView() {
  const secs = [['week', '本週摸著'], ['prophecy', '申言稿'], ['year', '年終數算']];
  return `
  <h2 class="page-t">簿本</h2>
  <div class="seg big">${secs.map(([k, n]) => `<button data-act="nb-sec" data-key="${k}" class="${nbSec === k ? 'on' : ''}">${n}</button>`).join('')}</div>
  ${nbSec === 'prophecy' ? prophecyView() : nbSec === 'year' ? yearView() : weekNotes()}`;
}

function nbField(name, label, val, rows = 2, ph = '') {
  return `<label class="f">${label}</label><textarea name="${name}" rows="${rows}" placeholder="${ph}">${esc(val)}</textarea>`;
}
function formBtns(isEdit) {
  return `<div class="btns"><button class="btn ghost" type="button" data-act="cancel">取消</button><button class="btn" type="submit">${isEdit ? '儲存' : '新增'}</button></div>`;
}
function actsHtml(key, id) {
  return `<span class="acts"><button data-act="edit" data-key="${key}" data-id="${id}">編輯</button><button class="del" data-act="del" data-key="${key}" data-id="${id}">刪除</button></span>`;
}
const isEditing = (key, id) => editing && editing.key === key && editing.id === id;

/* 本週摸著：晨興、讀經、生命讀經、書報、代禱 */
function weekNotes() {
  if (nbHist) return histView();
  const mon = mondayOf(new Date()); mon.setDate(mon.getDate() + nbWeek * 7);
  const sun = new Date(mon); sun.setDate(sun.getDate() + 6);
  const from = ymd(mon), to = ymd(sun);
  const label = nbWeek === 0 ? '本週' : nbWeek === -1 ? '上週' : `${mon.getMonth() + 1}/${mon.getDate()} 那週`;
  return `
  <div class="mr-bar wk">
    <button class="step sm" data-act="nb-prev" aria-label="上一週">‹</button>
    <div class="mr-bar-t"><small>${mon.getMonth() + 1}/${mon.getDate()} – ${sun.getMonth() + 1}/${sun.getDate()}</small>${label}</div>
    <button class="step sm" data-act="nb-next" aria-label="下一週" ${nbWeek >= 0 ? 'disabled' : ''}>›</button>
  </div>
  <div class="hist-link"><button data-act="nb-hist">查看全部紀錄 ›</button></div>
  ${LOGS.map(l => {
    const kind = { morning: 'mr', bible: 'bible', lifestudy: 'ls', books: 'book' }[l.key];
    // 愛心：收進年終數算的靈感
    const items = readNotes(kind, from, to);
    const old = db[l.key].filter(e => e.date >= from && e.date <= to && (e.mark || e.note || e.word)).sort((a, b) => a.date.localeCompare(b.date));
    return `
    <section class="card">
      <div class="task-h">
        <span class="task-ic">${SVG[l.key]}</span>
        <div class="task-t">${l.name}<div class="task-sub">${items.length ? `${items.length} 篇有劃記或摸著` : '讀的時候劃記、寫摸著，會出現在這裡'}</div></div>
      </div>
      ${items.map(x => noteEntry(x, l)).join('')}
      ${old.map(e => oldEntry(e, l)).join('')}
    </section>`;
  }).join('')}
  ${weekPray(from, to)}
  ${weekLand(from, to)}
  ${collectView(from, to)}`;
}
// 複製：劃記＋摸著整理成一段，方便貼到申言稿
const CPY = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg>';
const cpBtn = t => `<i hidden data-cp="${esc(t)}"></i>`;   // 不顯示；長按加到申言稿時從這裡取文字
function noteEntry(x, l, lab) { return `
        <div class="entry">
          <div class="meta"><span>${fmtDate(x.date)} · ${esc(lab || x.label)}</span></div>
          ${x.hls.length ? `<details class="hl-fold"><summary class="lbl">劃記 ${x.hls.length} 處</summary>${x.hls.flatMap(h => sentences(hlStripRef(h.t)).map(t => `<div class="hl-item fav-row" data-hk="${esc(x.k)}" data-hp="${esc(h.pid)}" data-hf="${h.from}" style="border-color:${PEN_COLORS[h.c] || PEN_COLORS[0]}"><span><span style="${hlStyle(h)}">${esc(t)}</span></span>${cpBtn(t)}${favBtn('h|' + x.k + '|' + t, { date: x.date, cat: l.name, label: x.label, text: t })}<button class="sw-del" type="button">刪除</button></div>`)).join('')}</details>` : ''}
          ${x.word ? `<div class="lbl">摸著</div><div class="word res">${favWhole('w|' + x.k, x.word, { date: x.date, cat: l.name, label: x.label })}</div>` : ''}
        </div>`; }
function oldEntry(e, l) { return `
        <div class="entry">
          <div class="meta"><span>${fmtDate(e.date)}${e.progress ? ' · ' + esc(e.progress) : ''}</span></div>
          ${e.mark ? `<details class="hl-fold"><summary class="lbl">劃記</summary><div class="word mark">${favLines('em|' + e.id, e.mark, { date: e.date, cat: l.name, label: e.progress || '' })}</div></details>` : ''}
          ${touchText(e) ? `<div class="lbl">摸著</div><div class="word res">${favWhole('ew|' + e.id, touchText(e), { date: e.date, cat: l.name, label: e.progress || '' })}</div>` : ''}
        </div>`; }
// 全部紀錄：照書／書卷／系列分組，收合起來；上面可搜尋
let nbHist = false;
function histGroup(kind, x) {
  const L = x.label || '';
  if (kind === 'mr') return x.k.split('|')[0] || '晨興';
  if (kind === 'book') return L.split('・')[0];
  if (kind === 'bible') return L.split(' ')[0];
  return L.startsWith('共追') ? '共追' : L.split(' ')[0];
}
function histView() {
  const secs = LOGS.map(l => {
    const kind = { morning: 'mr', bible: 'bible', lifestudy: 'ls', books: 'book' }[l.key];
    const G = {};
    const add = (name, date, html) => { const g = G[name] || (G[name] = { name, last: '', list: [] }); g.list.push({ date, html }); if (date > g.last) g.last = date; };
    readNotes(kind, '0000', '9999').forEach(x => add(histGroup(kind, x), x.date, noteEntry(x, l, kind === 'mr' ? `第${x.k.split('|')[1]}週・${x.label.replace(/^晨興・/, '')}` : '')));
    db[l.key].filter(e => e.mark || e.note || e.word).forEach(e => add('打卡時寫的', e.date, oldEntry(e, l)));
    const gs = Object.values(G).sort((a, b) => b.last.localeCompare(a.last));
    if (!gs.length) return '';
    return `<section class="card hist-sec"><div class="hist-h"><span class="task-ic">${SVG[l.key]}</span>${l.name}</div>
      ${gs.map(g => `<details class="hist-g"><summary><b>${esc(g.name)}</b><span class="muted small">${g.list.length} 筆・${fmtDate(g.last)}</span></summary>
        ${g.list.sort((a, b) => b.date.localeCompare(a.date)).map(x => x.html).join('')}</details>`).join('')}</section>`;
  }).join('');
  return `<div class="hist-top"><button class="chip ghost" data-act="nb-hist">‹ 回本週</button><input id="histQ" type="search" placeholder="搜尋劃記、摸著" data-nomic></div>
    ${secs || '<div class="muted center pad">還沒有劃記或摸著</div>'}
    <div class="muted small center pad" id="histNone" hidden>找不到</div>`;
}
document.addEventListener('input', ev => {
  if (ev.target.id !== 'histQ') return;
  const q = ev.target.value.trim();
  let any = false;
  document.querySelectorAll('.hist-g').forEach(d => {
    let n = 0;
    d.querySelectorAll('.entry').forEach(e => { const ok = !q || e.textContent.includes(q) || d.querySelector('summary').textContent.includes(q); e.hidden = !ok; if (ok) n++; });
    d.hidden = !n; d.open = !!q && n > 0; if (n) any = true;
  });
  document.querySelectorAll('.hist-sec').forEach(s => { s.hidden = !s.querySelector('.hist-g:not([hidden])'); });
  document.getElementById('histNone').hidden = any || !q;
});
/* ---------- 年終數算 ---------- */
const favReg = {};   // 畫面上可按愛心的內容
const HEART = '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.3-8.7-8.6C2.1 8.3 4.1 5 7.3 5c2 0 3.4 1.1 4.7 2.8C13.3 6.1 14.7 5 16.7 5c3.2 0 5.2 3.3 4 6.4C19 15.7 12 20 12 20z"/></svg>';
// 一段劃記照句號、問號、驚嘆號、分號切成一句一句
const sentences = t => String(t || '').split(/(?<=[。！？；!?;])/).map(x => x.trim()).filter(Boolean);
// 每一句（一行）各自一顆愛心
const favLines = (k, text, info) => String(text).split('\n').flatMap(sentences)
  .map(t => `<div class="fav-row"><span>${esc(t)}</span>${cpBtn(t)}${favBtn(k + '|' + t, { ...info, text: t })}</div>`).join('');
// 摸著：一天一顆愛心（整段）
const favWhole = (k, text, info) => `<div class="fav-row sw-row" data-mo="${esc(k)}"><span>${String(text).split('\n').map(esc).join('<br>')}</span>${cpBtn(String(text))}${favBtn(k, { ...info, text: info.text || String(text) })}<button class="sw-del" type="button">刪除</button></div>`;
function favBtn(k, info) {
  favReg[k] = info;
  const on = !!db.fav[k] || Object.keys(db.fav).some(x => x.startsWith(k + '|'));
  return `<button class="fav ${on ? 'on' : ''}" data-act="fav" data-k="${esc(k)}" aria-label="${on ? '取消收集' : '收集到年終數算'}">${HEART}</button>`;
}
let yrTmplOpen = false;   // 思考範本預設收起來
const YR_Q = [
  '已過一年我參加過哪些活動或聚會，令我印象深刻？（至少兩個）',
  '已過一年讀了很多東西、聽了很多東西，最讓我印象深刻的內容是什麼？為什麼？（至少兩個）（晨興聖言、生命讀經、信息、見證、聚會、詩歌）',
  '已過一年我或是家人身上有發生什麼重要的大事嗎？在發生事情時或是在生活裡，我有沒有呼求主名或是向主禱告？我有沒有曾經想起在聚會中聽到的東西，成為我的幫助或提醒？這些事情後來怎麼了呢？我感覺怎麼樣呢？',
  '在以上這個過程中我認識到主耶穌是怎樣的一位神？',
  '已過一年我在什麼事情上有進步呢？',
  '在屬靈生命的成長上，誰是讓我羨慕的人？我羨慕什麼？我對自己屬靈生命成長的期許是什麼？',
  '為著已過一年，我想要感謝主耶穌、召會弟兄姊妹的事情是什麼？'];
let yrYear = null;
function yrText(Y, full) {
  const r = db.yr[Y] || {}, body = (r.text || '').trim();
  if (!full) return body;
  const qa = YR_Q.map((q, i) => ((r.a || [])[i] || '').trim() ? `${i + 1}. ${q}\n${r.a[i].trim()}` : '').filter(Boolean).join('\n\n');
  return [`${Y} 年蒙恩見證`, body, qa ? `——思考範本——\n\n${qa}` : ''].filter(Boolean).join('\n\n');
}
async function yrCopy(t) {
  try { await navigator.clipboard.writeText(t); toast('已複製'); }
  catch (e) { const a = document.createElement('textarea'); a.value = t; (document.querySelector('dialog[open]') || document.body).append(a); a.select(); document.execCommand('copy'); a.remove(); toast('已複製'); }
}
function yearView() {
  const Y = yrYear || new Date().getFullYear();
  const favs = Object.entries(db.fav).filter(([, v]) => (v.date || '').startsWith(String(Y))).sort((a, b) => a[1].date.localeCompare(b[1].date));
  const r = db.yr[Y] || {};
  const filled = (r.a || []).filter(x => (x || '').trim()).length;
  return `
  <div class="mr-bar wk">
    <button class="step sm" data-act="yr-prev" aria-label="前一年">‹</button>
    <div class="mr-bar-t"><small>年終數算</small>${Y} 年</div>
    <button class="step sm" data-act="yr-next" aria-label="下一年" ${Y >= new Date().getFullYear() ? 'disabled' : ''}>›</button>
  </div>
  <section class="card">
    <div class="task-h"><span class="task-ic">${HEART}</span>
      <div class="task-t">靈感<div class="task-sub">${favs.length ? `收集了 ${favs.length} 則` : '在「本週摸著」按愛心，會收集到這裡'}</div></div></div>
    ${favs.map(([k, v]) => `
      <div class="entry">
        <div class="meta"><span>${fmtDate(v.date)} · ${esc(v.cat)}${v.label ? ' · ' + esc(v.label) : ''}</span><button class="fav on" data-act="fav" data-k="${esc(k)}" aria-label="取消收集">${HEART}</button></div>
        <div class="word res fav-row yr-fav"><span>${esc(v.text || '')}</span>${cpBtn(v.text || '')}</div>
      </div>`).join('')}
  </section>
  <section class="card">
    <div class="task-h"><span class="task-ic">${SVG.prayer}</span>
      <div class="task-t">蒙恩見證<div class="task-sub">照著範本一題一題想，再寫成見證</div></div></div>
    <details class="yr-tmpl" ${yrTmplOpen ? 'open' : ''}>
      <summary>思考範本 <span class="muted small">${filled}/${YR_Q.length} 題</span></summary>
      ${YR_Q.map((q, i) => `<div class="yr-q">${i + 1}. ${esc(q)}</div><textarea data-yr="${Y}" data-i="${i}" rows="3" placeholder="寫下來…">${esc((r.a || [])[i] || '')}</textarea>`).join('')}
    </details>
    <label class="f">我的蒙恩見證</label>
    <textarea data-yr="${Y}" data-i="t" rows="10" placeholder="把上面想到的整理成一篇見證…">${esc(r.text || '')}</textarea>
    <div class="muted small yr-st">打字會自動儲存</div>
    <div class="yr-acts"><button class="btn" data-act="yr-share" data-v="${Y}">分享</button></div>
  </section>`;
}

// 美地：這週記的每一則，照日期、時間排
function weekLand(from, to) {
  const list = db.land.filter(e => e.date >= from && e.date <= to).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  return `
    <section class="card">
      <div class="task-h">
        <span class="task-ic">${SVG.land}</span>
        <div class="task-t">美地<div class="task-sub">${list.length ? `${list.length} 則` : '在今日記美地，會出現在這裡'}</div></div>
      </div>
      ${list.map(e => `
        <div class="entry">
          <div class="meta"><span>${fmtDate(e.date)} · ${hhmm(e.time)}</span>${favBtn('l|' + e.id, { date: e.date, cat: '美地', label: hhmm(e.time), text: e.word })}</div>
          <div class="word res">${esc(e.word)}</div>
        </div>`).join('')}
    </section>`;
}
// 代禱：這週寫了摸著的事項
function weekPray(from, to) {
  const list = db.prayer.filter(x => (x.result || '').trim() && (x.noteDate || x.okDate || x.date) >= from && (x.noteDate || x.okDate || x.date) <= to)
    .sort((a, b) => (a.noteDate || a.okDate || a.date).localeCompare(b.noteDate || b.okDate || b.date));
  return `
    <section class="card">
      <div class="task-h">
        <span class="task-ic">${SVG.prayer}</span>
        <div class="task-t">代禱<div class="task-sub">${list.length ? `${list.length} 項有摸著` : '代禱事項寫了摸著，會出現在這裡'}</div></div>
      </div>
      ${list.map(x => `
        <div class="entry">
          <div class="meta"><span>${fmtDate(x.noteDate || x.okDate || x.date)} · ${esc([x.who, x.content].filter(Boolean).join('：'))}</span></div>
          <div class="lbl">摸著</div><div class="word res">${favWhole('pw|' + x.id, x.result, { date: x.noteDate || x.okDate || x.date, cat: '代禱', label: [x.who, x.content].filter(Boolean).join('：'), text: x.result })}</div>
        </div>`).join('')}
    </section>`;
}

// 某類讀物在這週的劃記＋筆記，依篇整理
function readNotes(kind, from, to) {
  const map = {};
  const get = (k, r) => map[k] || (map[k] = { k, date: r.date, label: r.label || `晨興・${r.day === 0 ? '綱目' : dayName(r.day)}`, hls: [], note: '', word: '' });
  for (const [k, r] of Object.entries(db.hl)) {
    if ((r.kind || 'mr') !== kind || r.date < from || r.date > to) continue;
    const x = get(k, r);
    x.hls = Object.entries(r.items).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).flatMap(([pid, v]) => hlList(v).slice().sort((a, b) => a.from - b.from).map(h => ({ ...h, pid })));
  }
  for (const [k, r] of Object.entries(db.rnote)) {
    if ((r.kind || 'mr') !== kind || r.date < from || r.date > to) continue;
    const x = get(k, r); x.word = touchText(r);
    if (r.date > x.date) x.date = r.date;
  }
  return Object.values(map).sort((a, b) => a.date.localeCompare(b.date));
}

function logForm(l, e, weekStart) {
  let date = e ? e.date : today();
  if (!e && weekStart && nbWeek !== 0) date = weekStart;
  return `<form data-form="log" data-key="${l.key}" ${e ? `data-id="${e.id}"` : ''}>
    <div class="row">
      <div><label class="f">日期</label><input type="date" name="date" value="${date}" required></div>
      <div><label class="f">進度</label><input type="text" name="progress" value="${esc(e ? e.progress : l.key === 'morning' ? mrText(parseYmd(date)) : '')}" placeholder="${l.ph || '進度'}"></div>
    </div>
    ${nbField('mark', '劃記', e ? e.mark : '', 2, '劃線的經文、句子')}
    ${nbField('word', '摸著', e ? touchText(e) : '', 2)}
    ${formBtns(!!e)}
  </form>`;
}

/* 美地 */
let landDay = null;      // 選取的日期 ymd
let landWeek = 0;        // 與本週相差幾週
let landEdit = null;     // 編輯中的 id
const hhmm = t => (t || '').replace(':', '');
function nowHHMM() { const n = new Date(); return pad(n.getHours()) + pad(n.getMinutes()); }
function normTime(v) {
  const d = String(v || '').replace(/\D/g, '').padStart(4, '0').slice(-4);
  const h = Math.min(23, +d.slice(0, 2)), m = Math.min(59, +d.slice(2));
  return pad(h) + ':' + pad(m);
}
function landView() {
  if (!landDay) landDay = today();
  const mon = mondayOf(new Date()); mon.setDate(mon.getDate() + landWeek * 7);
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(d.getDate() + i); return d; });
  if (!days.some(d => ymd(d) === landDay)) landDay = ymd(days[landWeek === 0 ? (new Date().getDay() + 6) % 7 : 0]);
  const sel = parseYmd(landDay);
  const list = db.land.filter(e => e.date === landDay).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  return `
  <section class="card land-week">
    <div class="lw-head">
      <button class="step sm" data-act="lw-prev" aria-label="上一週">‹</button>
      <span>${mon.getMonth() + 1}/${mon.getDate()} – ${days[6].getMonth() + 1}/${days[6].getDate()}</span>
      <button class="step sm" data-act="lw-next" aria-label="下一週" ${landWeek >= 0 ? 'disabled' : ''}>›</button>
    </div>
    <div class="lw-days">
      ${days.map(d => {
        const k = ymd(d), n = db.land.filter(e => e.date === k).length;
        return `<button data-act="lw-day" data-v="${k}" class="${k === landDay ? 'on' : ''} ${k === today() ? 'is-today' : ''}">
          <small>${'日一二三四五六'[d.getDay()]}</small><b>${n || '·'}</b></button>`;
      }).join('')}
    </div>
    <div class="lw-verse" id="landVerse">
      <span class="lv-ic">${SVG.land}</span><span class="muted small">${dayName(sel.getDay())}經文</span>
      <span class="lv-ref">…</span><span class="lv-n">${list.length} 則</span>
    </div>
  </section>
  ${list.map(e => landEdit === e.id ? `
    <section class="card land-item">
      <form data-form="landq" data-id="${e.id}" class="land-q">
        <div class="lq-time"><input type="text" name="time" value="${hhmm(e.time)}" inputmode="numeric" maxlength="4"><span class="muted small">時間點</span></div>
        <textarea name="word" rows="4" required>${esc(e.word)}</textarea>
        <div class="btns"><button class="btn ghost" type="button" data-act="land-cancel">取消</button><button class="btn" type="submit">儲存</button></div>
      </form>
    </section>` : `
    <section class="card land-item" data-act-card="land-edit" data-id="${e.id}">
      <div class="li-top"><span class="tbadge">${hhmm(e.time)}</span><button class="trash" data-act="del" data-key="land" data-id="${e.id}" aria-label="刪除">${SVG.trash}</button></div>
      <div class="li-text">${esc(e.word)}</div>
    </section>`).join('')}
  <section class="card">
    <form data-form="landq" class="land-q">
      <div class="lq-time"><input type="text" name="time" value="${nowHHMM()}" inputmode="numeric" maxlength="4" aria-label="時間點"><span class="muted small">時間點（例：0650）</span></div>
      <div class="lq-row">
        <textarea name="word" rows="1" placeholder="寫下此刻對主話的享受與禱告…" required></textarea>
        <button class="btn" type="submit">記一則</button>
      </div>
    </form>
  </section>`;
}
// 載入當天晨興經文（第一段經文）
async function loadLandVerse() {
  const box = document.getElementById('landVerse');
  if (!box) return;
  const date = parseYmd(landDay), at = mrAt(date);
  const ref = box.querySelector('.lv-ref');
  if (at.day === 0) { ref.textContent = '主日'; return; }
  try {
    const data = await getMR(at.week, at.day, at.series);
    const v = blocks(data.zh, 'zh').find(b => b.kind === 'verse');
    if (!v || !document.body.contains(box)) return;
    const m = v.p.match(/^([^『]+?)\s*『/);
    ref.textContent = m ? m[1].trim() : '';
    box.insertAdjacentHTML('beforeend', `<button class="chip lv-add" data-act="land-take">收入</button>`);
    box.dataset.verse = v.p;
  } catch (e) { ref.textContent = ''; }
}

/* 申言稿 */
const PROPH = [
  ['topic', '主題', 1], ['verses', '經文', 2], ['truth', '真理要點', 4],
  ['burden', '啟示與負擔', 3], ['exp', '經歷與應用', 3],
];
function prophecyView() {
  // 一週只有一篇：本週那篇直接可寫，以前的往下列
  const mon = ymd(mondayOf(new Date())), sun = ymd(new Date(mondayOf(new Date()).getTime() + 6 * 864e5));
  const cur = db.prophecy.find(e => e.date >= mon && e.date <= sun);
  const past = sortDesc(db.prophecy.filter(e => e !== cur));
  const form = e => `<form data-form="prophecy" ${e ? `data-id="${e.id}"` : ''}>
    <input type="hidden" name="date" value="${e ? e.date : today()}">
    ${PROPH.map(([k, n, r]) => k === 'topic'
      ? `<label class="f">${n}</label><input type="text" name="topic" value="${esc(e ? e.topic : '')}" required>`
      : (() => { const fld = nbField(k, n, e ? e[k] : '', r).replace('class="f"', 'class="f proph-f"');
          return k === 'verses' ? fld.replace('</label>', '</label>' + phMrRow()) : fld; })()).join('')}
    <div class="btns">${e && !e.draft ? '<button class="btn ghost" type="button" data-act="cancel">取消</button>' : ''}<button class="btn" type="submit">儲存</button></div>
  </form>`;
  const show = e => `${PROPH.slice(1).map(([k, n]) => e[k] ? `<div class="proph-sec"><div class="proph-h">${n}</div><div class="word">${esc(e[k])}</div></div>` : '').join('')}`;
  return `
  <section class="card">
    <div class="card-t">本週申言稿 <span class="muted small">${fmtDate(mon)} – ${fmtDate(sun)}</span></div>
    ${!cur ? form(null) : isEditing('prophecy', cur.id) || cur.draft ? form(cur)
      : `<div class="proph-t">${esc(cur.topic)}</div>${show(cur)}<div class="proph-acts">${actsHtml('prophecy', cur.id)}</div>`}
  </section>
  ${(() => {
    const one = e => isEditing('prophecy', e.id) ? `<section class="card">${form(e)}</section>` : `
    <details class="card proph">
      <summary><span class="muted small">${fmtDate(e.date)} 那週</span><div class="proph-t">${esc(e.topic)}</div></summary>
      ${show(e)}
      <div class="proph-acts">${actsHtml('prophecy', e.id)}</div>
    </details>`;
    // 今年的照常列；以前的年份收成一年一格
    const Y = String(new Date().getFullYear()), years = [...new Set(past.map(e => e.date.slice(0, 4)))].filter(y => y < Y);
    return past.filter(e => e.date.slice(0, 4) >= Y).map(one).join('')
      + years.map(y => { const l = past.filter(e => e.date.slice(0, 4) === y);
        return `<details class="proph-yr" ${l.some(e => isEditing('prophecy', e.id)) ? 'open' : ''}><summary>${y} 年<span class="muted small">${l.length} 篇</span></summary>${l.map(one).join('')}</details>`; }).join('');
  })()}`;
}

/* ---------- 代禱 ---------- */
// 代禱：只有禱告事項；應允了按一下；偶爾記一下摸著
let prayNote = null;   // 正在寫摸著的那一項
function prayerView() {
  const all0 = sortDesc(db.prayer).filter(x => !prCat || x.cat === prCat);
  const wait = all0.filter(x => !x.arch), arch = all0.filter(x => x.arch);
  const text = x => [x.who, x.content].filter(Boolean).join('：');
  const item = x => prEdit === x.id ? `
    <form class="pr-item pr-edit" data-form="predit" data-id="${x.id}">
      <div class="pr-main">
        <div class="pc-row sm">${pcats().map(c => `<label class="pc"><input type="radio" name="cat" value="${c}" ${c === x.cat ? 'checked' : ''} hidden>${c}</label>`).join('')}</div>
        <textarea name="content" rows="2" required>${esc(text(x))}</textarea>
        <div class="btns"><button class="btn ghost" type="button" data-act="pr-edit-x">取消</button><button class="btn" type="submit">儲存</button></div>
      </div>
    </form>` : `
    <div class="pr-item sw-row ${prayedToday(x) ? 'ok' : ''}" data-pr="${x.id}">
      ${prHeart(x)}
      <div class="pr-main">
        <div class="pr-t" data-act="pr-edit" data-id="${x.id}">${prCat ? '' : `<span class="pr-cat">${esc(x.cat)}</span>`}${esc(text(x))}</div>
        ${prayNote === x.id ? `<textarea class="pr-note" data-pr-note="${x.id}" rows="2" placeholder="摸著的…">${esc(x.result || '')}</textarea>`
          : x.result ? `<div class="pr-res" data-act="pr-note" data-id="${x.id}">${esc(x.result)}</div>` : ''}
      </div>
      <div class="pr-acts">
        ${prayNote === x.id || x.result ? '' : `<button class="chip ghost" data-act="pr-note" data-id="${x.id}">摸著</button>`}
      </div>
      <button class="sw-arc" type="button">封存</button><button class="sw-del" type="button">刪除</button>
    </div>`;
  const addCat = prCat || dayCat();
  return `
  <h2 class="page-t">代禱</h2>
  <div class="pc-row tabs"><button class="pc ${!prCat ? 'on' : ''}" data-act="pr-cat" data-v="">全部</button>${pcats().map(c => `<button class="pc ${c === prCat ? 'on' : ''}" data-act="pr-cat" data-v="${esc(c)}">${esc(c)}<small>${db.prayer.filter(x => x.cat === c && !x.arch).length || ''}</small></button>`).join('')}<button class="pc pc-ed" data-act="pc-edit" aria-label="編輯分類">✎ 編輯</button></div>
  ${pcEdit ? `
  <section class="card">
    <div class="lbl">編輯分類<span class="muted small">　清空就是刪除，週一起每天輪一個</span></div>
    <form data-form="pcats" class="pc-form">
      ${pcats().map((c, i) => `<input type="text" name="c${i}" value="${esc(c)}" maxlength="8" data-nomic>`).join('')}
      <input type="text" name="cnew" placeholder="＋ 新增分類" maxlength="8" data-nomic>
      <div class="btns"><button class="btn ghost" type="button" data-act="pc-reset">恢復預設</button><button class="btn ghost" type="button" data-act="pc-edit">取消</button><button class="btn" type="submit">儲存</button></div>
    </form>
  </section>` : ''}
  <section class="card">
    <form data-form="prayq" class="lq-row">
      <input type="hidden" name="cat" value="${addCat}">
      <textarea name="content" rows="1" placeholder="為「${addCat}」的禱告事項…" required></textarea>
      <button class="btn" type="submit">加入</button>
    </form>
  </section>
  <section class="card">
    <div class="lbl">禱告事項 ${wait.length}<span class="muted small">　點事項可以修改</span></div>
    ${wait.map(item).join('') || '<div class="muted small pad0">目前沒有代禱事項</div>'}
    ${arch.length ? `<details class="pr-arch"><summary class="muted small">已封存 ${arch.length}</summary>${arch.map(x => `<div class="pr-arch-i"><span>${prCat ? '' : `<span class="pr-cat">${esc(x.cat)}</span>`}${esc(text(x))}${x.result ? `<span class="muted small">　${esc(x.result)}</span>` : ''}</span><button class="chip ghost" data-act="pr-unarch" data-id="${x.id}">取消封存</button></div>`).join('')}</details>` : ''}
  </section>
`;
}

/* 一鍵打卡 */
function togglePill(key) {
  const t = today();
  if (key === 'pray') {
    if (db.prayLog.includes(t)) { db.prayLog = db.prayLog.filter(x => x !== t); delete db.prayDone[t]; } else db.prayLog = [...db.prayLog, t];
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
  current = tab; editing = null; adding = null; mrOff = 0; nbWeek = 0; landWeek = 0; landDay = null; landEdit = null;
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
  if (form.id === 'gpPubForm') return grpPubSave(form);
  if (form.id === 'gpNewForm' || form.id === 'gpJoinForm') return;   // 自己有 onsubmit
  const f = Object.fromEntries(new FormData(form));
  if (form.id === 'coForm') {
    const b = +f.book, m = Math.max(1, +f.m || 1), T = db.ls.tot || {};
    if (T[b] && m > T[b]) return toast(`${BOOKS[b - 1][0]}只有 ${T[b]} 篇`);
    db.ls.coAnchor = { mon: ymd(mondayOf(new Date())), b, m }; coTot(b);
    save(); toast(`本週：${uwTitle(0)}`); keepScroll = true; return render();
  }
  if (form.id === 'gdForm') { BP()[gdF(form.dataset.k)] = +f.gi || 0; save(); keepScroll = true; render(); toast('指引進度已更新'); return; }
  if (form.id === 'bkLambForm') { const L = bkLamb(), n = (f.name || '').trim().slice(0, 20); if (L && n) { L.name = n; save(); keepScroll = true; render(); toast('已改名'); } return; }
  if (form.id === 'lambForm') { const L = curLamb(), n = (f.name || '').trim().slice(0, 20); if (L && n) { L.name = n; save(); keepScroll = true; render(); toast('已改名'); } return; }
  if (form.id === 'bpForm2') {
    const bi = +f.book; const ch = Math.max(1, Math.min(BOOKS[bi][1], parseInt(f.ch) || 1));
    const pos = CHAPTERS.findIndex(([b, c]) => b === BOOKS[bi][0] && c === ch);
    const k = pos < OT_END ? 'ot' : 'nt', [, , from, to] = TRACKS.find(t => t[0] === k);
    BP()[k] = { pos, date: today() };
    BP().read = BP().read.filter(i => i < from || i >= to || i < pos);   // 這章之後的勾選清掉，重新算
    save(); keepScroll = true; render(); toast('進度已更新'); return;
  }
  if (form.id === 'bkForm') {
    const v = f.url.trim();
    if (/^https?:\/\//i.test(v)) { if (!bookBusy) addBook(v); return; }
    const h = document.querySelector('#bkRes .bk-hit'); if (h) h.click(); else bkSearch(v); return;
  }
  if (form.id === 'mrForm') {
    db.mr = { series: (f.series || '').trim(), week: Math.max(1, parseInt(f.week) || 1), anchor: ymd(mondayOf(new Date())), auto: db.mr.auto, cur: db.mr.cur, def8: 1 };
    mrOff = 0;
    save(); keepScroll = true; render(); toast('進度已更新');
    mrSeriesList = null; loadSeriesList();   // 重新檢查要不要接下一本
    return;
  }
  const type = form.dataset.form;
  if (type === 'predit') {
    const x = db.prayer.find(p => p.id === form.dataset.id), content = (f.content || '').trim();
    if (x && content) { x.content = content; x.who = ''; if (pcats().includes(f.cat)) x.cat = f.cat; save(); toast('已儲存'); }
    prEdit = null; keepScroll = true; return render();
  }
  if (type === 'pcats') {
    // 改名：該分類的事項跟著改；刪除：事項移到第一個分類
    const old = pcats().slice(), next = [], ren = {};
    old.forEach((c, i) => { const v = (f['c' + i] || '').trim(); if (v && !next.includes(v)) { next.push(v); ren[c] = v; } });
    const nv = (f.cnew || '').trim(); if (nv && !next.includes(nv)) next.push(nv);
    if (!next.length) return toast('至少要一個分類');
    db.prayer.forEach(x => { x.cat = ren[x.cat] || next[0]; });
    db.pcats = next; if (prCat && !next.includes(prCat)) prCat = ren[prCat] || null;
    tdCat = null; pcEdit = false; save(); toast('已儲存分類'); keepScroll = true; return render();
  }
  if (type === 'prayq') {
    const content = (f.content || '').trim(); if (!content) return;
    db.prayer.push({ id: uid(), date: today(), who: '', content, result: '', answered: false, cat: pcats().includes(f.cat) ? f.cat : dayCat() });
    save(); keepScroll = true; render();
    const t = document.querySelector('form[data-form=prayq] textarea'); if (t) t.focus();
    return;
  }
  if (type === 'landq') {
    const word = (f.word || '').trim();
    if (!word) return;
    if (form.dataset.id) { Object.assign(db.land.find(x => x.id === form.dataset.id), { time: normTime(f.time), word }); toast('已儲存'); }
    else { db.land.push({ id: uid(), date: current === 'today' ? today() : landDay, time: normTime(f.time), word }); toast('已記下'); }
    landEdit = null; save(); keepScroll = true; return render();
  }
  const key = type === 'log' ? form.dataset.key : type;
  const id = form.dataset.id;
  const t = v => (v || '').trim();
  let rec;
  if (type === 'prayer') rec = { date: f.date, who: t(f.who), content: t(f.content), result: t(f.result), answered: !!f.answered };
  else if (type === 'land') rec = { date: f.date, time: f.time, word: t(f.word) };
  else if (type === 'prophecy') { rec = { date: f.date }; PROPH.forEach(([k]) => rec[k] = t(f[k])); }
  else { rec = { date: f.date }; ['progress', 'word', 'note', 'mark'].forEach(k => { if (k in f) rec[k] = t(f[k]); }); if ('word' in f) rec.note = ''; }
  if (id) {
    const x = db[key].find(x => x.id === id); Object.assign(x, rec); delete x.draft;   // 申言稿：按儲存才算寫好
    toast('已儲存');
  } else {
    db[key].push({ id: uid(), ...rec });
    toast(type === 'log' && current === 'today' ? '打卡完成' : type === 'prophecy' ? '已儲存' : '已新增');
  }
  adding = null;
  editing = null; save(); keepScroll = true; render();
});

// 簿本：長按劃記刪除（整筆劃記，閱讀頁的顏色也一起拿掉）
function delHL(el, sure) {
  const r = db.hl[el.dataset.hk]; if (!r) return;
  const pid = el.dataset.hp, from = +el.dataset.hf, v = r.items[pid];
  if (!sure && !confirm('刪除這筆劃記？')) return;
  if (Array.isArray(v)) { const nv = v.filter(h => h.from !== from); if (nv.length) r.items[pid] = nv; else delete r.items[pid]; }
  else delete r.items[pid];
  if (!Object.keys(r.items).length) delete db.hl[el.dataset.hk];
  save(); toast('已刪除劃記'); keepScroll = true; render();
}
// 左滑刪除摸著：讀的時候寫的（w|）、舊紀錄（ew|）、代禱的（pw|）
function delMo(k) {
  const [t, id] = [k.slice(0, k.indexOf('|')), k.slice(k.indexOf('|') + 1)];
  if (t === 'w') delete db.rnote[id];
  else if (t === 'ew') { for (const l of LOGS) { const e = db[l.key].find(x => x.id === id); if (e) { e.word = ''; e.note = ''; } } }
  else if (t === 'pw') { const x = db.prayer.find(x => x.id === id); if (x) x.result = ''; }
  else if (t === 'c') { const x = db.collect.find(x => x.id === id); if (x) { x.del = 1; x.t = ''; } save(); toast('已從收集刪除'); keepScroll = true; return render(); }   // 留個刪除記號，同步才不會又跑回來
  else return;
  save(); toast('已刪除摸著'); keepScroll = true; render();
}
// 簿本：長按一段劃記／摸著 → 選申言稿的分類，文字直接加進本週申言稿（劃記也可在這裡刪除）
function phWeek() {
  const mon = ymd(mondayOf(new Date())), sun = ymd(new Date(mondayOf(new Date()).getTime() + 6 * 864e5));
  return db.prophecy.find(e => e.date >= mon && e.date <= sun);
}
function phAdd(k, text) {
  let e = phWeek();
  if (!e) { e = { id: uid(), date: today(), topic: '' }; PROPH.forEach(([f]) => { if (f !== 'topic') e[f] = ''; }); db.prophecy.push(e); }
  if ((e[k] || '').split('\n').includes(text)) return toast('已經在申言稿裡了');
  e[k] = e[k] ? e[k].replace(/\s+$/, '') + '\n' + text : text;
  e.draft = 1;   // 申言稿頁維持編輯中，自己按儲存
  save(); toast(`已加到申言稿「${PROPH.find(x => x[0] === k)[1]}」`);
}
// 長按：手指旁邊冒出申言稿分類，不放手直接滑過去放開就加入；左滑劃記：出現「刪除」
var lp = null, swRow = null;
const lpRow = t => t.closest && (current === 'today' ? t.closest('.bk-row[data-bk]') : current === 'notebook' ? t.closest('.entry .fav-row, .hist-g .fav-row') : current === 'group' ? t.closest('.gp-col') : current === 'prayer' ? t.closest('.pr-item.sw-row') : null);
// 年終數算的靈感 → 蒙恩見證／思考範本哪一題
const YR_SHORT = ['活動、聚會', '印象深刻的內容', '重要的事、禱告', '認識主是怎樣的神', '進步', '羨慕的人、期許', '感謝'];
function yrAdd(i, text) {
  const Y = yrYear || new Date().getFullYear(), r = db.yr[Y] || (db.yr[Y] = {});
  if (i === 't') { if ((r.text || '').includes(text)) return toast('已經在見證裡了'); r.text = r.text ? r.text.replace(/\s+$/, '') + '\n' + text : text; }
  else { r.a = r.a || []; for (let j = 0; j < YR_Q.length; j++) if (r.a[j] == null) r.a[j] = ''; const v = r.a[i] || ''; if (v.includes(text)) return toast('已經在這題裡了'); r.a[i] = v ? v.replace(/\s+$/, '') + '\n' + text : text; yrTmplOpen = true; }
  save(); toast(i === 't' ? '已加到蒙恩見證' : `已加到第 ${+i + 1} 題`); keepScroll = true; render();
}
function lpMenu(row, x, y) {
  if (row.matches('.gp-col')) { colAdd(row); return null; }   // 小組：長按組員的摸著直接存到簿本「收集」
  const cp = row.querySelector('[data-cp]'); if (!cp) return null;
  lpClose();
  const m = document.createElement('div'), yr = row.matches('.yr-fav'); m.className = 'lp-menu';
  m.innerHTML = yr ? `<div class="lp-t">加到蒙恩見證</div><button type="button" data-ph="t">我的蒙恩見證</button><div class="lp-t">思考範本</div>` + YR_SHORT.map((n, i) => `<button type="button" data-ph="${i}">${i + 1}. ${n}</button>`).join('')
    : (row.matches('.hl-item') && row.dataset.hk ? `<div class="lp-t">放進</div><button type="button" data-ph="rn">這篇的摸著</button>` : '') + `<div class="lp-t">加到申言稿</div>` + PROPH.slice(1).map(([k, n]) => `<button type="button" data-ph="${k}">${n}</button>`).join('');
  if (yr) m.dataset.yr = 1;
  if (row.dataset.hk) m.dataset.hk = row.dataset.hk;
  document.body.appendChild(m);
  const w = m.offsetWidth, h = m.offsetHeight, W = innerWidth;
  m.style.left = Math.max(8, Math.min(W - w - 8, x - w / 2)) + 'px';
  m.style.top = Math.max(8, Math.min(innerHeight - h - 8, y - h - 24 > 8 ? y - h - 24 : y + 24)) + 'px';
  m.dataset.text = cp.dataset.cp;
  row.classList.add('lp-on');
  m.onclick = ev => { const b = ev.target.closest('[data-ph]'); if (b) lpApply(m, b.dataset.ph); };
  if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
  return m;
}
function lpApply(m, k) { const t = m.dataset.text, yr = m.dataset.yr, hk = m.dataset.hk; lpClose(); if (k === 'rn') rnAdd(hk, t); else if (yr) yrAdd(k, t); else phAdd(k, t); }
// 簿本的劃記 → 放進那篇的摸著
function rnAdd(key, text) {
  const h = db.hl[key] || {}, r = db.rnote[key] || (db.rnote[key] = { kind: h.kind, label: h.label, date: h.date || today(), week: h.week, day: h.day });
  if (touchText(r).split('\n').includes(text)) return toast('已經在摸著裡了');
  const w = [r.note, r.word].filter(x => x && x.trim()).join('\n');
  r.word = w ? w.replace(/\s+$/, '') + '\n' + text : text; delete r.note;
  save(); toast('已放進摸著'); keepScroll = true; render();
}
function lpClose() { document.querySelectorAll('.lp-menu').forEach(x => x.remove()); document.querySelectorAll('.lp-on').forEach(x => x.classList.remove('lp-on')); }
function swClose() { if (swRow) { swRow.style.transform = ''; swRow.classList.remove('sw-open'); swRow = null; } }
function lpHit(x, y) { const el = document.elementFromPoint(x, y); const b = el && el.closest('.lp-menu [data-ph]'); document.querySelectorAll('.lp-menu [data-ph]').forEach(z => z.classList.toggle('hov', z === b)); return b; }
view.addEventListener('touchstart', ev => {
  if (ev.touches.length !== 1) return;
  const t = ev.touches[0], row = lpRow(ev.target);
  if (swRow && !ev.target.closest('.sw-del, .sw-arc')) { swClose(); swEat = Date.now(); if (row) return; }
  if (!row || (ev.target.closest('button') && !row.matches('.bk-row')) || ev.target.closest('textarea')) return;
  lp = { row, x: t.clientX, y: t.clientY, st: 'wait', dx: 0, moved: false };
  lp.t = setTimeout(() => { if (lp && lp.st === 'wait') { lp.menu = lpMenu(row, lp.x, lp.y); lp.st = lp.menu ? 'menu' : 'off'; } }, 450);
}, { passive: true });
view.addEventListener('touchmove', ev => {
  if (!lp) return;
  const t = ev.touches[0], dx = t.clientX - lp.x, dy = t.clientY - lp.y;
  if (lp.st === 'wait') {
    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) && lp.row.querySelector('.sw-del')) { clearTimeout(lp.t); lp.st = 'swipe'; lp.row.style.transition = 'none'; }
    else if (Math.hypot(dx, dy) > 10) { clearTimeout(lp.t); lp = null; return; }
  }
  if (lp.st === 'swipe') { ev.preventDefault(); lp.dx = Math.max(lp.row.querySelector('.sw-arc') ? -170 : -90, Math.min(0, dx)); lp.row.style.transform = `translateX(${lp.dx}px)`; }
  if (lp.st === 'menu') { ev.preventDefault(); if (Math.hypot(dx, dy) > 8) lp.moved = true; lpHit(t.clientX, t.clientY); }
}, { passive: false });
view.addEventListener('touchend', ev => {
  if (!lp) return;
  clearTimeout(lp.t);
  const t = ev.changedTouches[0];
  if (lp.st === 'swipe') {
    lp.row.style.transition = '';
    if (lp.dx < -40) { lp.row.style.transform = `translateX(${lp.row.querySelector('.sw-arc') ? -160 : -80}px)`; lp.row.classList.add('sw-open'); swRow = lp.row; }
    else lp.row.style.transform = '';
  }
  if (lp.st === 'menu') {
    ev.preventDefault();
    const b = lpHit(t.clientX, t.clientY);
    if (b) lpApply(lp.menu, b.dataset.ph);
    else if (lp.moved) lpClose();   // 沒放在分類上就收起來；原地放開則留著讓你點
  }
  lp = null;
});
view.addEventListener('touchcancel', () => { if (lp) { clearTimeout(lp.t); if (lp.st === 'swipe') lp.row.style.transform = ''; lp = null; } });
view.addEventListener('contextmenu', ev => {   // 長按時瀏覽器自己的選單不要出來；電腦按右鍵也能用
  const row = lpRow(ev.target); if (!row) return;
  ev.preventDefault();
  if (!document.querySelector('.lp-menu')) lpMenu(row, ev.clientX, ev.clientY);
});
document.addEventListener('pointerdown', ev => { if (document.querySelector('.lp-menu') && !ev.target.closest('.lp-menu') && !(lp && lp.st === 'menu')) lpClose(); }, true);
var swEat = 0;
view.addEventListener('click', ev => {
  if (Date.now() - swEat < 500 && !ev.target.closest('.sw-del, .sw-arc')) { swEat = 0; ev.preventDefault(); ev.stopPropagation(); return; }   // 點一下收起左滑，不要順便打開
  const d = ev.target.closest('.sw-del, .sw-arc'); if (!d) return;
  ev.preventDefault(); ev.stopPropagation();
  const row = d.closest('.fav-row, .bk-row, .pr-item'); swRow = null;
  if (row.matches('.pr-item[data-pr]')) {   // 代禱：左滑封存或刪除
    const x = db.prayer.find(p => p.id === row.dataset.pr); if (!x) return;
    if (d.matches('.sw-arc')) { x.arch = today(); toast('已封存，在最下面「已封存」可以找回'); }
    else { db.prayer = db.prayer.filter(p => p !== x); toast('已刪除'); }
    save(); keepScroll = true; return render();
  }
  if (row.matches('.bk-row[data-bk]')) { const id = row.dataset.bk, bk = shelf().find(x => x.id === id); if (bk) { (bk.toc || []).forEach((x, i) => localStorage.removeItem(chKey(id, i))); if (/^local:/.test(bk.url)) pdfDel(bk.url.slice(6)); } { const a = shelf(), j = a.findIndex(x => x.id === id); if (j >= 0) a.splice(j, 1); } save(); toast('已從書架移除'); keepScroll = true; return render(); }
  if (row.matches('.hl-item[data-hk]')) return delHL(row, true);
  delMo(row.dataset.mo);
}, true);
view.addEventListener('contextmenu', ev => {
  const c = ev.target.closest('.chn'); if (!c) return;
  ev.preventDefault(); readChapter(+c.dataset.ch); keepScroll = true; render();
});
view.addEventListener('contextmenu', ev => {
  const h = ev.target.closest('.pr-ht'); if (!h) return;
  ev.preventDefault();
  const x = db.prayer.find(p => p.id === h.dataset.id);
  if (x && prayItem(x, true)) { toast('已減一次'); keepScroll = true; render(); }
});
// iPhone 長按不會觸發 contextmenu（只會跳出選字／複製）→ 自己計時，按住 0.5 秒就當長按
if (isIOS()) {
  let ip = null, ipEat = 0;
  view.addEventListener('touchstart', ev => {
    const el = ev.touches.length === 1 && ev.target.closest('.pr-ht,.chn'); if (!el) return;
    const t = ev.touches[0];
    ip = { el, x: t.clientX, y: t.clientY, t: setTimeout(() => {
      ip = null; ipEat = Date.now();
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: t.clientX, clientY: t.clientY }));
      if (navigator.vibrate) navigator.vibrate(15);
    }, 500) };
  }, { passive: true });
  view.addEventListener('touchmove', ev => { if (ip && Math.hypot(ev.touches[0].clientX - ip.x, ev.touches[0].clientY - ip.y) > 10) { clearTimeout(ip.t); ip = null; } }, { passive: true });
  ['touchend', 'touchcancel'].forEach(t => view.addEventListener(t, () => { if (ip) { clearTimeout(ip.t); ip = null; } }, { passive: true }));
  view.addEventListener('click', ev => { if (Date.now() - ipEat < 700 && ev.target.closest('.pr-ht,.chn')) { ipEat = 0; ev.preventDefault(); ev.stopPropagation(); } }, true);
}
view.addEventListener('toggle', ev => { if (ev.target.matches('.yr-tmpl')) yrTmplOpen = ev.target.open; }, true);
view.addEventListener('toggle', ev => { if (ev.target.matches('[data-pr-fold]')) prayerFilter = ev.target.open ? 'ok' : 'wait'; }, true);
view.addEventListener('click', ev => {
  const g = ev.target.closest('[data-tab-go]');
  if (g) return go(g.dataset.tabGo);
  const fb = ev.target.closest('button[data-filter]');
  if (fb) { prayerFilter = fb.dataset.filter; keepScroll = true; return render(); }
  if (prayNote && !ev.target.closest('[data-pr-note],[data-act=pr-note]')) { prayNote = null; keepScroll = true; render(); }
  const pr = ev.target.closest('.pr-res[data-act]');
  if (pr) { prayNote = pr.dataset.id; keepScroll = true; render(); const t = document.querySelector(`[data-pr-note="${prayNote}"]`); if (t) t.focus(); return; }
  const pe = ev.target.closest('.pr-t[data-act=pr-edit]');
  if (pe) { prEdit = pe.dataset.id; prayNote = null; keepScroll = true; render(); const t = document.querySelector('form[data-form=predit] textarea'); if (t) t.focus(); return; }
  const b = ev.target.closest('button[data-act]');
  const card = ev.target.closest('[data-act-card]');
  if (!b && card) { landEdit = card.dataset.id; keepScroll = true; return render(); }
  if (!b) return;
  const { act, id, key } = b.dataset;
  if (act === 'lw-day') { landDay = b.dataset.v; landEdit = null; keepScroll = true; return render(); }
  if (act === 'lw-prev' || act === 'lw-next') { landWeek = Math.min(0, landWeek + (act === 'lw-next' ? 1 : -1)); landDay = null; landEdit = null; keepScroll = true; return render(); }
  if (act === 'land-cancel') { landEdit = null; keepScroll = true; return render(); }
  if (act === 'land-take') {
    const v = document.getElementById('landVerse').dataset.verse;
    db.land.push({ id: uid(), date: landDay, time: normTime(nowHHMM()), word: '從晨興收入：' + v });
    save(); toast('已收入美地'); keepScroll = true; return render();
  }
  if (act === 'mr-prev' || act === 'mr-next' || act === 'mr-today') {
    mrOff = act === 'mr-today' ? 0 : mrOff + (act === 'mr-next' ? 1 : -1);
    keepScroll = true; return render();
  }
  if (act === 'fav') {
    const k = b.dataset.k;
    const old = Object.keys(db.fav).filter(x => x.startsWith(k + '|'));   // 舊的逐句愛心
    if (db.fav[k] || old.length) { delete db.fav[k]; old.forEach(x => delete db.fav[x]); }
    else if (favReg[k]) { db.fav[k] = { ...favReg[k] }; toast('已收集到年終數算'); }
    save(); keepScroll = true; return render();
  }
  if (act === 'yr-share' || act === 'yr-copy' || act === 'yr-file') {
    const Y = b.dataset.v, t = yrText(Y, act === 'yr-file');
    if (!t.trim() || (act !== 'yr-file' && !(db.yr[Y] || {}).text)) return toast('還沒寫見證');
    if (act === 'yr-copy') return yrCopy(t);
    if (act === 'yr-share') {
      if (navigator.share) return navigator.share({ title: `${Y} 年蒙恩見證`, text: t }).catch(() => {});
      return yrCopy(t);
    }
    const f = new File([t], `${Y}年蒙恩見證.txt`, { type: 'text/plain' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f], title: `${Y} 年蒙恩見證` }).catch(() => {});
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return;
  }
  if (act === 'yr-prev' || act === 'yr-next') { yrYear = (yrYear || new Date().getFullYear()) + (act === 'yr-next' ? 1 : -1); keepScroll = true; return render(); }
  if (act === 'nb-hist') { nbHist = !nbHist; adding = null; editing = null; render(); return window.scrollTo(0, 0); }
  if (act === 'bp-way') { BP().way = b.dataset.v === 'gd' ? 'gd' : ''; save(); keepScroll = true; return render(); }
  if (act === 'gd-open') return openText('gd', { k: b.dataset.k, i: +b.dataset.v });
  if (act === 'gd-reset') { const k = b.dataset.k; if (!confirm(`${GD_NAME[k]}從第一天重新開始？`)) return; BP()[gdF(k)] = 0; save(); keepScroll = true; return render(); }
  if (act === 'bp-mode') { db.bpMode = b.dataset.v === 'lamb' ? 'lamb' : ''; save(); keepScroll = true; return render(); }
  if (act === 'bk-mode') { db.bkMode = b.dataset.v === 'lamb' ? 'lamb' : ''; save(); keepScroll = true; return render(); }
  if (act === 'bk-lamb') { db.bkLamb = b.dataset.v; save(); keepScroll = true; return render(); }
  if (act === 'bk-lamb-add') {
    const n = (prompt('小羊的名字') || '').trim(); if (!n) return;
    const x = { id: uid(), name: n.slice(0, 20), shelf: [] }; bkLambs().push(x); db.bkMode = 'lamb'; db.bkLamb = x.id;
    save(); keepScroll = true; render(); return toast(`已新增 ${x.name}，搜尋書名加入他要讀的書`);
  }
  if (act === 'bk-lamb-del') {
    const L = bkLamb(); if (!L || !confirm(`刪除「${L.name}」和他的書報進度？`)) return;
    (L.shelf || []).forEach(bk => (bk.toc || []).forEach((x, i) => localStorage.removeItem(chKey(bk.id, i))));
    db.bkLambs = bkLambs().filter(x => x !== L); db.bkLamb = (db.bkLambs[0] || {}).id; save(); keepScroll = true; return render();
  }
  if (act === 'bp-lamb') { db.bpLamb = b.dataset.v; save(); keepScroll = true; return render(); }
  if (act === 'lamb-add') {
    const n = (prompt('小羊的名字') || '').trim(); if (!n) return;
    const x = { id: uid(), name: n.slice(0, 20) }; lambs().push(x); db.bpMode = 'lamb'; db.bpLamb = x.id;
    BP(); save(); keepScroll = true; render(); return toast(`已新增 ${x.name}，到「設定進度」選從哪裡開始`);
  }
  if (act === 'lamb-del') {
    const L = curLamb(); if (!L || !confirm(`刪除「${L.name}」和他的讀經進度？`)) return;
    db.lambs = lambs().filter(x => x !== L); db.bpLamb = (db.lambs[0] || {}).id; save(); keepScroll = true; return render();
  }
  if (act === 'bp-reset') {   // 讀經：這一約讀過的章全部清掉，從第一卷第一章重新開始（打卡紀錄保留）
    const [, n, from, to] = TRACKS.find(t => t[0] === key);
    if (!confirm(`清除${n}的讀經進度？\n讀過的章都會清掉，從${CHAPTERS[from][0]}第 1 章重新開始。\n打卡紀錄會保留。`)) return;
    BP().read = BP().read.filter(i => i < from || i >= to);
    BP()[key] = { pos: from, date: today() };
    save(); keepScroll = true; render(); return toast(`已清除${n}進度`);
  }
  if (act === 'nb-sec') { nbSec = key; nbHist = false; adding = null; editing = null; return render(); }
  if (act === 'nb-prev' || act === 'nb-next') { nbWeek = Math.min(0, nbWeek + (act === 'nb-next' ? 1 : -1)); adding = null; editing = null; keepScroll = true; return render(); }
  if (act === 'nb-add') { adding = key; editing = null; keepScroll = true; return render(); }
  if (act === 'rd-open') return openReader();
  if (act === 'ch') { readChapter(+b.dataset.v); keepScroll = true; return render(); }
  if (act === 'ch-open') return openText('bible', +b.dataset.v);
  if (act === 'ls-open') return openLS(db.ls.b, db.ls.m);
  if (act === 'ls-toc') return openLSToc();
  if (act === 'ls-mode') { db.ls.mode = b.dataset.v; save(); keepScroll = true; return render(); }
  if (act === 'gs-open') { const g = coToday(); return openCo(g.k, g.n); }
  if (act === 'gs-week') return openGsWeek(coToday().k);
  if (act === 'bk-open') return openBook(b.dataset.v);
  if (act === 'pill-go') {   // 點項目名稱：捲到那張卡片（打卡要點左邊的圓圈）
    const c = [...document.querySelectorAll(`main [data-act=toggle][data-key="${b.dataset.key}"]`)].map(x => x.closest('section.card')).find(x => x && !x.classList.contains('hero'));
    if (!c) return;
    c.scrollIntoView({ behavior: 'smooth', block: 'start' }); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); return;
  }
  if (act === 'bk-pick') {
    const it = bkIdx && bkIdx[+b.dataset.i]; if (!it) return;
    const ex = shelf().find(x => x.url === it.u); if (ex) return openBook(ex.id);
    if (!bookBusy) addBook(it.u, it.t, it); return;
  }
  if (act === 'bk-toc') return openToc(b.dataset.v);
  if (act === 'dg-tab') { mrOpt.di = +b.dataset.v; const m = document.getElementById('mrBody'); if (m) loadDigest(m, mrAt(mrViewDate())); return; }
  if (act === 'dg-open') { const at = mrAt(mrViewDate()), it = (dgCache[`${at.series}|${at.week}`] || [])[+b.dataset.v]; if (it) openDigest(dgCache[`${at.series}|${at.week}`], +b.dataset.v); return; }
  if (act.startsWith('mr-')) {
    if (act === 'mr-day') { mrOpt.outline = false; mrOpt.dg = false; }
    if (act === 'mr-outline') { mrOpt.outline = true; mrOpt.dg = false; }
    if (act === 'mr-dg') { mrOpt.outline = false; mrOpt.dg = true; }
    keepScroll = true; return render();
  }
  if (act === 'toggle' && key === 'land') { const c = document.getElementById('landCard'); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); const t = c.querySelector('form.land-q:last-of-type textarea'); if (t) t.focus({ preventScroll: true }); } return; }
  if (act === 'bell') return openBell(b.dataset.key);
  if (act === 'shr') return openShare(b.dataset.key);
  if (act === 'toggle') { togglePill(key); keepScroll = true; return render(); }
  if (act === 'td-cat') { tdCat = b.dataset.v === dayCat() ? null : b.dataset.v; keepScroll = true; return render(); }
  if (act === 'pc-edit') { pcEdit = !pcEdit; keepScroll = true; return render(); }
  if (act === 'pc-reset') {
    if (!confirm('恢復成預設的七個分類？不在預設裡的事項會移到「自己」。')) return;
    db.prayer.forEach(x => { if (!PCATS_DEF.includes(x.cat)) x.cat = PCATS_DEF[0]; });
    db.pcats = PCATS_DEF.slice(); prCat = null; tdCat = null; pcEdit = false; save(); keepScroll = true; return render();
  }
  if (act === 'pr-cat') { prCat = b.dataset.v || null; prEdit = null; keepScroll = true; return render(); }
  if (act === 'pr-edit-x') { prEdit = null; keepScroll = true; return render(); }
  if (act === 'pr-unarch') { const x = db.prayer.find(p => p.id === b.dataset.id); if (x) delete x.arch; save(); keepScroll = true; return render(); }
  if (act === 'pr-did') { const x = db.prayer.find(p => p.id === b.dataset.id); if (x) prayItem(x); keepScroll = true; return render(); }
  if (act === 'pr-ok') {
    const x = db.prayer.find(p => p.id === b.dataset.id);
    x.answered = !x.answered; x.okDate = x.answered ? today() : undefined;
    save(); if (x.answered) toast('感謝主！'); keepScroll = true; return render();
  }
  if (act === 'pr-note') {
    prayNote = b.dataset.id; keepScroll = true; render();
    const t = document.querySelector(`[data-pr-note="${prayNote}"]`); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
    return;
  }
  if (act === 'edit') { editing = { key, id }; adding = null; keepScroll = true; render(); }
  if (act === 'cancel') { editing = null; adding = null; keepScroll = true; render(); }
  if (act === 'del' && confirm('確定刪除這筆紀錄？')) {
    db[key] = db[key].filter(x => x.id !== id);
    editing = null; save(); keepScroll = true; render();
  }
});

view.addEventListener('toggle', ev => {
  if (ev.target.classList && ev.target.classList.contains('mr-set') && ev.target.open) loadSeriesList();
}, true);

const uiGet = () => JSON.parse(localStorage.getItem(STORE + '-ui') || '{}');
function renderSettings() {
  const u = uiGet(), fz = u.fz == null ? 1 : u.fz, th = u.th || 0;
  document.getElementById('fzSeg').innerHTML = FZ.map(([n], i) => `<button class="${i === fz ? 'on' : ''}" data-fz="${i}">${n}</button>`).join('');
  document.getElementById('thRow').innerHTML = THEMES.map(([n, c, soft], i) => `<div class="th-item"><button class="th ${i === th ? 'on' : ''}" data-th="${i}" style="background:${c}" aria-label="${n}">${i === th ? '✓' : ''}</button><div class="th-name">${n}</div></div>`).join('');
}
document.getElementById('menu').addEventListener('click', ev => {
  const b = ev.target.closest('[data-fz],[data-th]'); if (!b) return;
  const u = uiGet();
  if (b.dataset.fz != null) u.fz = +b.dataset.fz; else u.th = +b.dataset.th;
  localStorage.setItem(STORE + '-ui', JSON.stringify(u));
  applyUI(); renderSettings();
});
document.getElementById('menuBtn').onclick = () => { renderSync(); renderGrpSet(); renderSettings(); document.getElementById('nameShow').textContent = db.name || '（還沒設定）'; const m = document.getElementById('menu'); m.showModal(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); };

// 名字：標題「〇〇的屬靈打卡」；第一次打開時輸入（不用帳號、不用驗證）
function showName() {
  const n = (db.name || '').trim(), h = document.getElementById('appTitle');
  h.innerHTML = n ? `<span class="${/^[A-Za-z][A-Za-z .'-]*$/.test(n) ? 'script' : 'nm'}">${esc(n)}</span>的屬靈打卡` : '屬靈打卡';
  document.title = n ? `${n}的屬靈打卡` : '屬靈打卡';
}
showName();
function invLanding() {
  let d = document.getElementById('invDlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'invDlg'; document.body.appendChild(d); }
  d.innerHTML = `<h3>小組邀請</h3>
    <p><b>已經在用屬靈打卡？</b><br>關掉這頁，從手機桌面打開 App → 小組 → 「掃描加入」再掃一次，就會直接加入。</p>
    <p class="muted small">（手機相機掃到的連結會開在瀏覽器，不是桌面的 App。）</p>
    <div class="btns"><button class="btn" type="button" data-v="new">我是第一次用</button></div>`;
  d.oncancel = e => e.preventDefault();
  d.querySelector('[data-v=new]').onclick = () => { sessionStorage.setItem('invNew', '1'); d.close(); startFlow(); };
  d.showModal();
}
function startFlow() {
  if (!(db.name || '').trim() && localStorage.getItem(STORE + '-inv') && !sessionStorage.getItem('invNew') && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone) invLanding();
  else if (!(db.name || '').trim()) document.getElementById('nameDlg').showModal();
  else if (!syncCfg() && !sessionStorage.getItem('pwLater')) showPwDlg();
  else if (syncCfg() && localStorage.getItem(STORE + '-inv')) grpInvite().finally(() => { if ((db.guided || 0) < 3) showGuide(); });
  else if ((db.guided || 0) < 3) showGuide();
  else if ((+localStorage.getItem(STORE + '-seenV') || 1) < NEWV) showNew();
}
document.getElementById('nameDlg').addEventListener('cancel', e => e.preventDefault());
document.getElementById('nameForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = e.target.querySelector('input').value.trim(); if (!v) return;
  db.name = v; save(); showName(); document.getElementById('nameDlg').close();
  showPwDlg();
});
/* ---------- 使用說明：在畫面上框出位置和按鈕，一步一步講 ---------- */
// [分頁, 要框的元素, 標題, 說明]；找不到的元素（例如沒用共追）自動跳過
const TOUR = [
  ['today', '.pills', '今日打卡', '點左邊的圓圈打卡；點項目名稱會跳到那一項。', '今日打卡', 24],
  ['today', '.bell.shr', '分享', '點這個圖示，會擬好邀大家上線的文字，可以改，再分享到 LINE 等。', '今日打卡'],
  ['today', '.bell:not(.shr)', '提醒', '點鈴鐺設定每天的提醒時間。到點還沒打卡，手機會跳通知。iPhone 要先「加入主畫面」再從主畫面打開。', '今日打卡'],
  ['today', 'section.task:has(#mrBody) .mr-set', '晨興：先設定進度', '第一次先點「設定進度」，選系列和這週是第幾週，按儲存。之後每週自動往下。', '晨興'],
  ['today', '#mrMore:not([hidden]) || section.task:has(#mrBody) .mr-body', '晨興：閱讀', '每天的晨興在這裡，按「閱讀全文」打開來讀。', '晨興'],
  ['today', '[data-act=mr-dg]', '職事文摘', '晨興上方切到「職事文摘」，這週配的文摘開頭直接顯示，按「閱讀全文」看全部，可以上下篇切換；打開「五分鐘文摘」可以聽重點音檔。', '晨興', 12],
  ['reader', '#reader .mrx-b', '自己打要點、問題', '網站上沒有要點或問題時，按「自己打要點」「打這天的問題」或「編輯」打進去。儲存後所有人都會看到，會標示是誰打的。', '晨興', 22],
  ['reader', '#reader [data-pen=mode]', '劃記開關', '打開後，手指左右劃過文字就能劃記，會自動對齊整句（從句首劃到句點），不用對準第一個字；關掉就可以長按選字複製。', '晨興', 21],
  ['reader', '#reader [data-pen=toggle]', '筆的樣式', '換顏色、螢光筆／底線／波浪線、濃度。劃錯了，長按那段劃記可以刪除。', '晨興'],
  ['reader', '#reader .fold-row', '綱目與要點', '經文下面的「綱目」「要點」點了才展開，再點一次收起。要點是當天的主題和兩三個重點；「綱目」分頁最上面還有這週的「負擔應用」。', '晨興', 14],
  ['reader', '#reader .mr-q', '晨興問題', '有問題的日子，晨興最後有「問題」，點開來看。回答寫在下面的格子，會自動儲存，不會放進本週摸著。', '晨興', 14],
  ['reader', '#reader .rnote', '劃記放進摸著', '點一下劃過的句子，會出現「放進摸著」「問題」，按了就把那句加到下面的摸著或問題回答裡。', '晨興', 15],
  ['reader', '#reader .rnote textarea', '摸著', '讀完把摸著寫在這裡，會自動儲存，整理到簿本的「本週摸著」。', '晨興'],
  ['today', 'section.task:has(.bp-stats) .mr-set', '讀經：先設定進度', '選舊約、新約各從哪一卷哪一章開始讀，按儲存。之後從讀到的地方自動接下去。', '讀經'],
  ['today', '.bp-way', '讀經：章節／指引', '「章節」是一章一章讀；「指引」照《新約聖經恢復本讀經指引（進階版）》一天一段：禱告、禱讀、當天經文都放在一起，填空直接點格子打字，會自動儲存。點底線的經節或註解可以看內容。', '讀經', 17],
  ['today', '.bp-way', '讀經：綱目', '經文裡會插著恢復本的綱目。打開一章後，按左上角「綱目」看整卷書的綱目，點一條就跳到那段經文。', '讀經', 20],
  ['today', '.bp-who', '讀經：陪小羊', '切到「陪小羊」，按「＋ 新增小羊」取名字（之後新增、改名、刪除都在「管理小羊」裡），每隻小羊有自己的進度。陪他讀的章不會算到你自己的打卡。', '讀經', 16],
  ['today', '.bp-stats', '讀經：閱讀', '點「舊約」或「新約」打開下一章，讀完按「讀完」，自動打卡、接到下一章。', '讀經'],
  ['today', '.ls-mode', '生命讀經：選讀法', '「共追」跟著大家的進度，兩篇分 6 天；「自己讀」自己選卷、選篇。', '生命讀經'],
  ['today', '.co-set', '共追：先設定進度', '點「設定共追進度」，選書卷、輸入本週從第幾篇開始，按儲存。一週兩篇，分 6 天讀。', '生命讀經'],
  ['today', '[data-act=gs-open]', '共追：閱讀', '「本週」看這週 6 天的目錄；「讀今天」打開今天的內容，讀完按「讀完・下一日」就打卡。', '生命讀經'],
  ['today:self', '[data-act=ls-toc]', '自己讀：選篇', '從目錄選卷、選篇。', '生命讀經'],
  ['today:self', '[data-act=ls-open]', '自己讀：繼續讀', '點篇名就打開上次讀到的那篇，自動跳到上次讀到的段落。', '生命讀經'],
  ['text', '#textSheet .bk-mark', '記得讀到哪裡', '讀的時候點一下段落，會出現「📍 讀到這裡」，按下去就記住了。下次點篇名或書名，直接跳回這裡。書報也一樣。', '生命讀經'],
  ['text', '#textSheet .au-start', '朗讀', '讀經、生命讀經、晨興都能聽朗讀，書報用手機內建語音。打開「朗讀」後，點哪一節、哪一段就從那裡往下念；不用就關掉。讀經念完自動打卡接下一章。音檔線上串流，不佔手機空間。', '生命讀經', 9],
  ['today', '#bkForm', '書報', '打書名關鍵字搜尋（mana、水流職事站、lightinnj 的書，以及初信餵養、李常受文集、倪柝聲文集都在裡面；李文集可加年份，如「李文集 1968」），點一本就加入書架；也可以直接貼目錄連結。分章閱讀，一樣點段落按「📍 讀到這裡」記住讀到哪。不讀的書往左滑就能刪除。', '書報', 11],
  ['today', '#landCard', '美地', '用美地球記下的會出現在這裡，自動帶入時間；點一則可以修改。本週的美地會出現在簿本。', '美地', 5],
  ['today', '#landFab', '美地懸浮球', '在哪個分頁都能點這顆球，馬上記一則美地。長按球直接說話，放開就自動記下；點一下則打開框打字。按住球拖動可以移到旁邊。所有打字框的麥克風都一樣：按住說、放開停。', '美地', 25],
  ['today', '#prayCard', '今日代禱', '每天輪一個分類。每禱告一次就按一下愛心，愛心上是次數；長按減一次。', '代禱'],
  ['prayer', 'form[data-form=prayq]', '加入代禱事項', '輸入事項按「加入」，會放進上面選的分類。按住右邊的麥克風說話，放開就停。', '代禱'],
  ['prayer', '.pc-row.tabs', '代禱分類', '點分類只看那一類的事項（以下是示範內容）。', '代禱'],
  ['prayer', '.pc-ed', '編輯分類', '分類可以改名、刪除、新增。', '代禱'],
  ['prayer', '.pr-item.ok .pr-ht || .pr-item .pr-ht', '禱告一次按一下', '每為這項禱告一次就按一下愛心，數字是總次數；今天禱告過會變實心。按錯了長按減一次。', '代禱'],
  ['prayer', '.pr-item.sw-row', '左滑封存或刪除', '事項往左滑，出現「封存」「刪除」。封存的收到最下面「已封存」，點開可以取消封存。', '代禱', 25],
  ['prayer', '.pr-item .pr-t', '修改事項', '點事項文字可以修改內容、換分類。', '代禱'],
  ['prayer', '.pr-item .pr-res || [data-act=pr-note]', '代禱的摸著', '禱告中有摸著、主的回應，寫在這裡，會整理到簿本的「本週摸著」。', '代禱'],
  ['notebook', '.seg.big', '簿本', '分成本週摸著、申言稿、年終數算（以下是示範內容）。', '簿本'],
  ['notebook', '.hl-fold', '劃記', '這週在閱讀頁劃的句子收在「劃記」裡，點一下展開。長按一句會跳出「這篇的摸著」和申言稿分類，手指滑過去放開就加進去；往左滑可以刪除。', '簿本', 2],
  ['notebook', '.col-card', '收集', '在小組分頁按住任何組員分享的摸著，會存到本週摸著最下面的「收集」。這裡一樣可以長按加到申言稿、左滑刪除。', '簿本', 7],
  ['notebook', '.hl-item .fav', '收進年終數算', '喜歡的句子按愛心，會收集到「年終數算」的靈感。', '簿本'],
  ['notebook', '.entry .word.res', '摸著', '讀的時候寫的摸著會直接列出來，按愛心收進年終數算；長按可以加到申言稿，往左滑可以刪除。', '簿本', 3],
  ['notebook:prophecy', '[name=verses]', '帶入晨興經文', '點「經文」這格，上面會列出本週晨興聖言的經節，點一節就帶入；可以切換星期幾。', '簿本', 8],
  ['notebook:prophecy', 'form[data-form=prophecy] || .proph-t', '申言稿', '一週一篇，打字、刪字都會自動存；從本週摸著長按加進來的句子也在這裡。寫完按「儲存」收起來。', '簿本', 2],
  ['notebook:year', '.mr-bar.wk + section.card', '年終數算・靈感', '一年裡按過愛心的句子都在這裡，寫見證時可以參考。', '簿本'],
  ['notebook:year', '.yr-fav', '靈感加到見證', '長按一則靈感，手指滑到「我的蒙恩見證」或思考範本的某一題放開，就加進去。', '簿本', 3],
  ['notebook:year', '.yr-tmpl > summary', '思考範本', '點開有 7 題範本，一題一題回答，幫助整理這一年。', '簿本'],
  ['notebook:year', '[data-act=yr-share]', '分享', '寫好蒙恩見證，按這裡分享到 LINE 或其他 App。', '簿本'],
  ['group', 'nav button[data-tab=group]', '小組', '和朋友一起打卡、看彼此進度。小組不公開，只有被邀請的人看得到。', '小組', 2],
  ['group', '#grpEmpty [data-gs=new]', '建立小組', '建立小組，取名字、勾選組員看得到的項目。之後按「邀請」用 QR code 或連結邀人。', '小組', 2],
  ['group', '#grpEmpty [data-gs=join]', '加入小組', '收到邀請連結點開就能加入，也可以貼上邀請碼。', '小組', 2],
  ['group', '#grpEmpty [data-gs=scan]', '掃描加入', '別人給你看小組 QR code 時，在 App 裡按這裡掃，直接加入、不用再輸入名字。（用手機相機掃會開到瀏覽器，不是這個 App。）', '小組', 19],
  ['group', '.gp-g .gp-sum', '收合小組', '每個小組可以收起來只剩名稱，點名稱展開；會記住你上次的開合。', '小組', 4],
  ['group', '.gp-head [data-g=inv]', '邀請', '當面掃 QR code，或把連結傳到 LINE 群組。預設只有房主能邀請。', '小組', 2],
  ['group', '.gp-opt', '分享到小組', '房主開放摸著、申言稿後，你自己勾了才會分享出去。代禱事項一律不分享。', '小組', 2],
  ['group', '.gp-pgd', '閱讀進度', '組員的讀經、生命讀經、書報進度，點開看。', '小組', 2],
  ['group', '.gp-admin', '房主設定', '決定組員看得到哪些項目、要不要讓組員也能邀請；也可以移出成員、解散小組。', '小組', 2],
  ['today', '#menuBtn', '設定', '名字、字體大小、介面顏色、同步都在這裡。開了同步，換手機也能接上資料。說明也可以從這裡再看。', '設定'],
];
let tourAt = -1, tourEl = null, tourOpened = null, tourList = [], tourMode = 'all';   // 這次要跑的步驟（TOUR 的編號）；all / group / new
const NEWV = 25;   // 新功能版本：沒看過的人打開時展示一次
function tourBox() {
  let o = document.getElementById('tour');
  if (!o) {
    document.body.insertAdjacentHTML('beforeend', `<div id="tour"><div class="tr-hole"></div><div class="tr-tip"></div></div>`);
    o = document.getElementById('tour');
    o.addEventListener('click', e => {
      const b = e.target.closest('[data-tr]'); if (!b) return;
      const a = b.dataset.tr;
      if (a === 'next') tourGo(tourAt + 1, 1); else if (a === 'prev') tourGo(tourAt - 1, -1); else tourEnd();
    });
    addEventListener('resize', tourPlace); addEventListener('scroll', tourPlace, { passive: true, capture: true });
  }
  return o;
}
// 導覽時簿本、代禱放示範內容（不存檔，結束就拿掉）
function demoOn() {
  if (realDb) return;
  realDb = db; db = JSON.parse(JSON.stringify(db));
  const t = today(), c = pcats();
  db.prayer.push(
    { id: 'demo1', date: t, who: '', content: '爸爸身體健康、得救', result: '', cat: c[1] || c[0], pd: [t, t, t] },
    { id: 'demo2', date: t, who: '', content: '小明這週能來小排', result: '主開了門，他答應週六來！', noteDate: t, cat: c[4] || c[0], pd: [t] },
    { id: 'demo3', date: t, who: '', content: '每天早起晨興', result: '', cat: c[0], pd: [] });
  db.hl['demo|mr'] = { kind: 'mr', date: t, label: '晨興・示範', items: {
    p1: [{ from: 0, to: 20, t: '我們要長大成熟，就必須享受這位把神供應給我們的基督。', c: 0, s: 'marker', a: 0.4 }],
    p2: [{ from: 0, to: 9, t: '基督是我們的生命。', c: 1, s: 'marker', a: 0.4 }] } };
  db.rnote['demo|mr'] = { kind: 'mr', date: t, word: '要天天享受基督\n不停留在吃奶的階段' };
  const fk = 'h|demo|mr|基督是我們的生命。';
  db.fav[fk] = { date: t, cat: '晨興', label: '晨興・示範', text: '基督是我們的生命。' };
}
function demoOff() { if (!realDb) return; db = realDb; realDb = null; render(); }
const findSel = sel => sel.split(' || ').map(x => document.querySelector(x)).find(x => x && x.getClientRects().length);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let tourBusy = false;
async function tourGo(i, dir = 1) {
  if (tourBusy) return; tourBusy = true;
  try {
    const rdDlg = document.getElementById('reader'), txDlg = document.getElementById('textSheet');
    demoOn();
    if (tourOpened) { tourOpened.open = false; tourOpened = null; }
    while (i >= 0 && i < tourList.length) {
      const [tab, sel] = TOUR[tourList[i]];
      const [tb, sec] = tab.split(':');
      let el = null;
      if (tb === 'reader') {
        if (txDlg.open) txDlg.close();
        if (!rdDlg.open) { if (current !== 'today') go('today'); const m = document.getElementById('mrMore'); if (m && !m.hidden) { tourBox().classList.remove('on'); m.click(); } }
        for (let t = 0; t < 30 && !(el = rdDlg.open && findSel(sel)); t++) await sleep(150);   // 等閱讀頁載入
      } else if (tb === 'text') {
        // 示範「讀到這裡」：打開生命讀經（自己讀），點一下段落
        if (rdDlg.open) rdDlg.close();
        if (!txDlg.open || !ts || ts.kind !== 'ls') { tourBox().classList.remove('on'); db.ls.mode = 'self'; openLS(db.ls.b, db.ls.m); }
        let p = null; for (let t = 0; t < 40 && !(p = txDlg.open && document.querySelectorAll('#textSheet .bk-p')[2]); t++) await sleep(150);
        if (p && !txDlg.querySelector('.bk-mark')) { p.scrollIntoView({ block: 'center', behavior: 'instant' }); p.click(); await sleep(50); }
        el = findSel(sel);
      } else {
        if (rdDlg.open) rdDlg.close();
        if (txDlg.open) txDlg.close();
        if (tb === 'today') { const md = sec === 'self' ? 'self' : 'co'; if (db.ls.mode !== md) { db.ls.mode = md; if (current === 'today') render(); } }
        if (/gs-open|co-set/.test(sel) && !gsWeeks) { await loadGsWeeks(); render(); }
        if (tb === 'notebook') { const ns = sec || 'week'; if (nbSec !== ns) { nbSec = ns; nbWeek = 0; if (current === 'notebook') render(); } }
        if (tb === 'notebook') { const f = document.querySelector('.hl-fold'); if (f) f.open = true; }   // 示範時把劃記展開
        if (current !== tb) go(tb);
        el = findSel(sel);
      }
      if (el) { tourAt = i; tourEl = el; if (el.tagName === 'DETAILS' && !el.open) { el.open = true; tourOpened = el; } break; }
      i += dir;
    }
    if (i < 0 || i >= tourList.length) return tourEnd();
    const o = tourBox(), host = rdDlg.open ? rdDlg : txDlg.open ? txDlg : document.body;
    if (o.parentNode !== host) host.appendChild(o);   // 閱讀頁是最上層的對話框，導覽要放進去才看得到
    o.classList.add('on');
    const [, , t, txt, grp] = TOUR[tourList[tourAt]];
    const last = tourAt === tourList.length - 1, all = tourMode === 'all';
    o.querySelector('.tr-tip').innerHTML = `<div class="tr-n">${all ? grp : tourMode === 'new' ? '新功能・' + grp : grp}</div><b>${t}</b><p>${esc(txt)}</p>
      <div class="tr-acts"><button class="tr-skip" data-tr="end">${all ? '略過' : '結束'}</button>
      ${tourAt > 0 ? '<button class="btn ghost sm" data-tr="prev">上一步</button>' : ''}<button class="btn sm" data-tr="${last ? 'end' : 'next'}">${last ? (all ? '開始使用' : '完成') : '下一步'}</button></div>`;
    tourEl.scrollIntoView({ block: 'center', behavior: 'instant' });
    tourPlace(); [120, 350, 700].forEach(ms => setTimeout(tourPlace, ms));   // 閱讀頁滑上來的動畫結束後再對一次位置
  } finally { tourBusy = false; }
}
function tourPlace() {
  const o = document.getElementById('tour'); if (!o || !o.classList.contains('on') || !tourEl) return;
  if (!tourEl.isConnected) {   // 畫面重畫過（例如關閉閱讀頁），重新找一次
    const el = findSel(TOUR[tourList[tourAt]][1]); if (!el) return; tourEl = el;
    if (el.tagName === 'DETAILS' && !el.open) { el.open = true; tourOpened = el; }
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
  }
  const r = tourEl.getBoundingClientRect(), pad = 6, hole = o.querySelector('.tr-hole'), tip = o.querySelector('.tr-tip');
  Object.assign(hole.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
  const th = tip.offsetHeight, below = r.bottom + pad + 12, vh = innerHeight;
  tip.style.top = (below + th < vh - 8 ? below : Math.max(8, r.top - pad - 12 - th)) + 'px';
}
function tourEnd() {
  const o = document.getElementById('tour'); if (o) o.classList.remove('on');
  ['reader', 'textSheet'].forEach(id => { const r = document.getElementById(id); if (r.open) r.close(); });
  if (tourOpened) { tourOpened.open = false; tourOpened = null; }
  demoOff(); nbSec = 'week';
  tourAt = -1; tourEl = null; db.guided = 3; save(); localStorage.setItem(STORE + '-seenV', NEWV); go('today'); window.scrollTo(0, 0);
}
// 從頭看的導覽只講表面看不出來的操作（長按、滑動、按住說話…）；看得到的按鈕不解釋，其餘在「說明」裏照分類點開看
const TOUR_KEY = new Set(['.pills', '#reader [data-pen=mode]', '#reader [data-pen=toggle]', '#reader .rnote', '#textSheet .bk-mark', '#bkForm', '#landFab', '#prayCard', '.hl-fold', '.col-card', '.entry .word.res', '.yr-fav', '.pr-item.sw-row']);
// g：只看某一類（例如「代禱」）；不給就從頭看重點
const showGuide = g => {
  tourMode = g ? 'group' : 'all';
  tourList = TOUR.map((x, i) => [x, i]).filter(([x]) => g ? x[4] === g : TOUR_KEY.has(x[1])).map(([, i]) => i);
  setTimeout(() => tourGo(0, 1), 300);
};
// 只展示沒看過的新功能
function showNew() {
  const seen = +localStorage.getItem(STORE + '-seenV') || 1;
  tourMode = 'new'; tourList = TOUR.map((x, i) => [x[5] || 1, i]).filter(([v]) => v > seen).map(([, i]) => i);
  if (!tourList.length) return localStorage.setItem(STORE + '-seenV', NEWV);
  toast('有新功能，帶你看一下');
  setTimeout(() => tourGo(0, 1), 900);
}
const TOUR_GROUPS = [...new Set(TOUR.map(x => x[4]))].filter(g => g !== '設定');   // 已經在設定裡，不用再列
document.getElementById('guideRow').innerHTML = `<button class="chip" data-guide="">從頭全部</button>` + TOUR_GROUPS.map(g => `<button class="chip ghost" data-guide="${g}">${g}</button>`).join('');
document.getElementById('guideRow').addEventListener('click', e => {
  const b = e.target.closest('[data-guide]'); if (!b) return;
  document.getElementById('menu').close(); showGuide(b.dataset.guide || undefined);
});
document.getElementById('guideRow').insertAdjacentHTML('afterbegin', '<button class="chip ghost" data-install>加到主畫面</button>');
document.getElementById('guideRow').addEventListener('click', e => { if (e.target.closest('[data-install]')) { document.getElementById('menu').close(); showInstall(true); } });
grpCapture();
if (!standalone() && isMobile() && !db.installSeen && !localStorage.getItem(STORE + '-inv')) showInstall(); else startFlow();
document.getElementById('nameEdit').onclick = () => { const v = prompt('你的名字', db.name || ''); if (v == null || !v.trim()) return; db.name = v.trim().slice(0, 12); save(); showName(); document.getElementById('nameShow').textContent = db.name; };
render();
loadSeriesList();   // 開 App 就確認有沒有換新系列
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

/* ---------- 語音打字：每個打字框右下角一個麥克風 ---------- */
(() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;
  const MIC = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  const sel = 'textarea, input[type=text]:not([inputmode=numeric]):not([data-nomic])';
  // 按住麥克風說話，放開就結束。Android Chrome 連續模式會把同一句送兩次，所以一次聽一句、按著沒放就自動再聽
  let sess = null, last = '', lastT = 0;
  function put(el, text) {
    text = text.trim(); if (!text || !document.contains(el)) return;
    if (text === last && Date.now() - lastT < 4000) return;   // 保險：同一句不重複打
    last = text; lastT = Date.now();
    const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a;
    const before = el.value.slice(0, a);
    // 講一句停一下就換行（單行的框改用逗號隔開）
    if (before && !/\n$/.test(before)) text = (el.tagName === 'TEXTAREA' ? '\n' : (/[，。！？、,\s]$/.test(before) ? '' : '，')) + text;
    el.value = before + text + el.value.slice(b);
    const p = a + text.length; try { el.setSelectionRange(p, p); } catch (e) {}
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function done(s) { if (sess === s || !sess || sess.b !== s.b) { s.b.classList.remove('on'); s.b.dataset.tip = ''; } if (sess === s) sess = null; }
  function listen(s) {
    const r = new SR(); s.r = r;
    r.lang = 'zh-TW'; r.continuous = isIOS(); r.interimResults = true; r.maxAlternatives = 1;
    let got = false; s.cur = '';
    r.onresult = ev => {
      if (s.dead) return;   // 已經放開：後到的不要
      if (isIOS()) {   // iPhone：連續模式，每句定稿就打；沒定稿的先記著，放開時補打
        for (let i = ev.resultIndex; i < ev.results.length; i++) { const x = ev.results[i]; if (x.isFinal) { put(s.el, x[0].transcript); s.cur = ''; } else s.cur = x[0].transcript; }
        s.b.dataset.tip = s.cur; return;
      }
      const res = ev.results[ev.results.length - 1];
      if (res.isFinal) { if (!got) { got = true; put(s.el, res[0].transcript); } s.cur = ''; s.b.dataset.tip = ''; }
      else s.b.dataset.tip = s.cur = res[0].transcript;
    };
    r.onerror = ev => { if (!/^(aborted|no-speech|not-allowed|service-not-allowed)$/.test(ev.error)) toast('語音錯誤：' + ev.error); if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { toast('請允許使用麥克風'); s.hold = false; } };
    // 還按著：再聽下一句（隔一下再開，避免手機上一直重開卡住）；放開了：結束
    r.onend = () => { if (s.hold && sess === s && document.contains(s.el)) setTimeout(() => { if (s.hold && sess === s) { try { listen(s); } catch (e) { done(s); } } else done(s); }, 120); else done(s); };
    srRun(r);
  }
  function begin(el, b) {
    if (sess) release();
    if (srIOS) { const s = sess = { el, b, hold: true, ios: 1, t: '' }; b.classList.add('on'); srIOS.begin(t => { s.t = t; b.dataset.tip = t; }); return; }
    const s = sess = { el, b, hold: true }; b.classList.add('on');
    try { listen(s); } catch (e) { done(s); }
  }
  // 放開：讓這句說完的話送出來（stop 不是 abort），不再重開
  // 放開＝結束：手上有的字馬上打進去，麥克風立刻關
  function release() { const s = sess; if (!s || !s.hold) return;
    if (s.ios) { s.hold = false; sess = null; srIOS.end(); s.b.classList.remove('on'); s.b.dataset.tip = ''; if (s.t) put(s.el, s.t); return; }
    s.hold = false; s.dead = true; if (s.cur) put(s.el, s.cur); s.cur = ''; srStop(s.r); done(s); }
  window.micRelease = release;
  function add() {
    document.querySelectorAll(sel).forEach(el => {
      if (el.dataset.mic || el.disabled || el.readOnly) return;
      el.dataset.mic = 1;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'mic' + (el.tagName === 'INPUT' ? ' in' : ''); b.innerHTML = MIC; b.setAttribute('aria-label', '語音輸入');
      b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch (x) {} begin(el, b); });   // 按住開始（不讓打字框失去焦點）
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => b.addEventListener(t, () => release()));
      b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
      b.addEventListener('contextmenu', e => e.preventDefault());
      // 包一層，麥克風固定在框的右下角；外距、flex 交給外層
      const cs = getComputedStyle(el), w = document.createElement('div');
      w.className = 'mic-wrap';
      Object.assign(w.style, { marginTop: cs.marginTop, marginBottom: cs.marginBottom, flex: cs.flex, alignSelf: cs.alignSelf });
      el.classList.add('has-mic');
      el.before(w); w.append(el, b);
    });
  }
  let q = 0;
  new MutationObserver(() => { if (!q) q = requestAnimationFrame(() => { q = 0; add(); }); }).observe(document.body, { childList: true, subtree: true });
  add();
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
})();

/* ---------- 提醒推播 ---------- */
function bell(k) { return `<button class="bell shr" data-act="shr" data-key="${k}" aria-label="分享提醒">${SHR}</button>` + bell0(k); }
function bell0(k) { const t = (db.rem || {})[k]; return `<button class="bell ${t ? 'on' : ''}" data-act="bell" data-key="${k}" aria-label="提醒">${BELL}${t ? `<b>${t}</b>` : ''}</button>`; }
const pushOK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
function doneKeys() { const t = today(); return [...LOGS.map(l => l.key), 'pray'].filter(k => k === 'pray' ? db.prayLog.includes(t) : (db[k] && todayEntry(k))); }
const opts = (n, v) => Array.from({ length: n }, (_, i) => `<option value="${String(i).padStart(2, '0')}" ${i === v ? 'selected' : ''}>${String(i).padStart(2, '0')}</option>`).join('');
function openBell(k) {
  const name = (LOGS.find(l => l.key === k) || {}).name || '代禱', t = (db.rem || {})[k] || '';
  let d = document.getElementById('bellDlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'bellDlg'; document.body.appendChild(d); }
  const warn = !pushOK() ? (isIOS() && !standalone() ? 'iPhone 要先「分享 → 加入主畫面」，從主畫面打開才能收通知。' : '這個瀏覽器不支援通知。')
    : Notification.permission === 'denied' ? (isIOS() ? '通知被關掉了。到 iPhone「設定 → 通知」，找到這個 App，打開「允許通知」。' : standalone() ? '通知被關掉了。長按桌面上的 App 圖示 →「應用程式資訊」→「通知」→ 打開。' : '通知被關掉了。點網址列左邊的圖示 →「權限」或「網站設定」→「通知」→ 允許。') : '';
  d.innerHTML = `<h3>${name}提醒</h3><p class="muted small">每天到這個時間，如果還沒打卡，就會跳通知。</p>
    ${warn ? `<p class="small bell-warn">${warn}</p>` : ''}
    <form id="bellForm"><div class="bell-t"><select name="h">${opts(24, +(t || '07:00').split(':')[0])}</select><b>:</b><select name="m">${opts(60, +(t || '07:00').split(':')[1])}</select></div>
    <div class="btns">${t ? '<button class="btn ghost" type="button" id="bellOff">關閉提醒</button>' : '<button class="btn ghost" type="button" id="bellX">取消</button>'}<button class="btn" type="submit" ${!pushOK() ? 'disabled' : ''}>儲存</button></div></form>`;
  d.showModal();
  const close = () => d.close();
  (d.querySelector('#bellX') || {}).onclick = close;
  const off = d.querySelector('#bellOff');
  if (off) off.onclick = async () => { const r = { ...(db.rem || {}) }; delete r[k]; await setRem(r); close(); };
  d.querySelector('#bellForm').onsubmit = async ev => { ev.preventDefault(); const v = ev.target.h.value + ':' + ev.target.m.value; if (await setRem({ ...(db.rem || {}), [k]: v })) { close(); toast(`每天 ${v} 提醒${name}`); } };
}
async function pushSub(ask) {
  if (!pushOK()) return null;
  const reg = await navigator.serviceWorker.ready;
  let s = await reg.pushManager.getSubscription();
  if (s || !ask) return s;
  if (await Notification.requestPermission() !== 'granted') { alert('沒有允許通知，提醒無法送出。'); return null; }
  const raw = atob(VAPID_PUB.replace(/-/g, '+').replace(/_/g, '/'));
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) });
}
async function setRem(r) {
  const on = Object.keys(r).length;
  try {
    const s = await pushSub(on);
    if (on && !s) return false;
    if (s) await pushSend(s, r);
    if (!on && s) await s.unsubscribe().catch(() => {});
  } catch (e) { alert('提醒設定失敗：' + (e.message || e)); return false; }
  db.rem = r; save(); keepScroll = true; render(); return true;
}
async function pushSend(s, r) {
  const body = JSON.stringify({ sub: s.toJSON(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone, rem: r, done: { d: today(), k: doneKeys() }, off: Object.keys(r).length ? 0 : 1 });
  const res = await fetch('api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  if (!res.ok) throw new Error('伺服器 ' + res.status);
  pushLast = body;
}
function pushSyncSoon() {
  clearTimeout(pushT);
  pushT = setTimeout(async () => {
    try { const s = await pushSub(false); if (!s || !db.rem || !Object.keys(db.rem).length) return;
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const body = JSON.stringify({ sub: s.toJSON(), tz, rem: db.rem, done: { d: today(), k: doneKeys() }, off: 0 });
      if (body !== pushLast) await pushSend(s, db.rem);
    } catch (e) {}
  }, 1500);
}
if (db.rem && Object.keys(db.rem).length) pushSyncSoon();   // 開啟時同步一次（換日、換訂閱）

/* ---------- 加到主畫面教學（依機型） ---------- */
addEventListener('beforeinstallprompt', e => { e.preventDefault(); bip = e; const b = document.getElementById('insBtn'); if (b) b.hidden = false; });
addEventListener('appinstalled', () => { db.installSeen = 1; save(); const d = document.getElementById('insDlg'); if (d && d.open) d.close(); });
function isMobile() { return isIOS() || /Android|Mobile/i.test(navigator.userAgent); }
function installSteps() {
  const ua = navigator.userAgent;
  if (/Line\//i.test(ua)) return { t: '先用瀏覽器打開', s: isIOS() ? ['點右下角「分享」或右上「⋯」', '選「用 Safari 開啟」', '在 Safari 裡再點這個按鈕看下一步'] : ['點右上角「⋮」', '選「用其他應用程式開啟」→ Chrome', '在 Chrome 裡會再出現這個教學'] };
  if (/FBAN|FBAV|Instagram|MicroMessenger/i.test(ua)) return { t: '先用瀏覽器打開', s: ['點右上角「⋯」', isIOS() ? '選「用 Safari 開啟」' : '選「用瀏覽器開啟」', '打開後會再出現這個教學'] };
  if (isIOS()) {
    if (/CriOS|FxiOS|EdgiOS/i.test(ua)) return { t: 'iPhone（Chrome）', s: ['點網址列右邊的「分享」<span class="ins-ic">⬆︎</span>', '往下滑，選「加入主畫面」', '按右上「新增」', '之後從主畫面的圖示打開'] };
    return { t: 'iPhone（Safari）', s: ['點下方的「分享」<span class="ins-ic">⬆︎</span>（方框加箭頭）', '往下滑，選「加入主畫面」', '按右上「新增」', '之後從主畫面的圖示打開，才收得到提醒'] };
  }
  if (/SamsungBrowser/i.test(ua)) return { t: 'Samsung 網際網路', s: ['點右下角選單「≡」', '選「新增頁面至」→「主螢幕」', '按「新增」'] };
  if (/Android/i.test(ua)) return { t: 'Android（Chrome）', s: ['點右上角「⋮」', '選「安裝應用程式」或「加到主畫面」', '按「安裝」'] };
  return { t: '電腦', s: ['Chrome / Edge：點網址列右邊的「安裝」圖示', '或選單 →「投放、儲存及分享」→「安裝」'] };
}
function showInstall(manual) {
  let d = document.getElementById('insDlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'insDlg'; document.body.appendChild(d); }
  const st = standalone(), x = installSteps();
  d.innerHTML = st ? `<h3>已經是 App 了</h3><p class="muted small">你現在就是從主畫面打開的，不用再加。</p><div class="btns"><button class="btn" id="insOk">好</button></div>`
    : `<h3>先存到桌面，變成 App</h3><p class="muted small">存到主畫面後，像 App 一樣全螢幕打開，也才能收提醒通知。</p>
    <button class="btn ins-go" id="insBtn" ${bip ? '' : 'hidden'}>一鍵安裝</button>
    <div class="ins-t">${x.t}</div><ol class="ins-s">${x.s.map(v => `<li>${v}</li>`).join('')}</ol>
    ${isIOS() ? '<p class="muted small">注意：iPhone 主畫面的 App 和 Safari 資料是分開的，建議先加好，再從主畫面開始使用。</p>' : ''}
    <div class="btns"><button class="btn ghost" id="insOk">${manual ? '關閉' : '之後再說'}</button></div>`;
  d.showModal();
  const done = () => { d.close(); if (!manual) { db.installSeen = 1; save(); startFlow(); } };
  d.querySelector('#insOk').onclick = done;
  d.oncancel = e => { e.preventDefault(); done(); };
  const b = d.querySelector('#insBtn');
  if (b) b.onclick = async () => { if (!bip) return; bip.prompt(); const r = await bip.userChoice; bip = null; b.hidden = true; if (r.outcome === 'accepted') done(); };
}

/* ---------- 分享提醒文字（邀大家上線） ---------- */
const shareDate = () => { const d = new Date(); return `${d.getMonth() + 1}/${d.getDate()}（週${'日一二三四五六'[d.getDay()]}）`; };
const DATE_RE = /\d{1,2}\/\d{1,2}（週[日一二三四五六]）/;
function shareDraft(k) { return `📅 ${shareDate()}\n` + shareDraft0(k); }
function shareDraft0(k) {
  const t = (db.rem || {})[k], at = t ? `⏰ ${t}\n` : '';
  if (k === 'morning') return `☀️ 晨興時間到了！\n今天：${mrText()}\n${at}大家一起上線晨興，同享主話 🙌`;
  if (k === 'bible') { const ch = TRACKS.map(([x]) => trackDay(x)).filter(x => !x.finished).map(x => `${x.name}：${chName(x.next)}`).join('、');
    return `📖 一起讀經！\n${ch ? `今天接著讀 ${ch}\n` : ''}${at}大家上線一起讀 🙌`; }
  if (k === 'lifestudy') { if (db.ls.mode === 'co') { const g = coToday(), tt = (db.ls.coTitles || {})[coKey(g)];
      return `📚 生命讀經共追\n本週：${uwTitle(g.k)}\n今天：${gsDay(g.n)}${tt ? ' ' + tt : ''}\n${at}大家上線一起追求 🙌`; }
    return `📚 生命讀經\n今天讀：${lsName(db.ls.b)}第${db.ls.m}篇\n${at}大家上線一起讀 🙌`; }
  if (k === 'books') return `📘 書報追求時間\n${at}大家上線一起讀 🙌`;
  return `🙏 禱告時間\n今天為「${dayCat()}」代禱\n${at}大家一起上線禱告 🙌`;
}
// 今天內容的原始網址（不用進這個網頁也能讀）
async function shareLink(k) {
  try {
    if (k === 'morning') { const at = mrAt(new Date()); const d = await getMR(at.week, at.day, at.series); return d.url || ''; }
    if (k === 'bible') { const t = TRACKS.map(([x]) => trackDay(x)).filter(x => !x.finished); return t.map(x => `${x.name}：https://recoveryversion.com.tw/verse/${bookNo(CHAPTERS[x.next][0])}/${CHAPTERS[x.next][1]}`).join('\n'); }
    if (k === 'lifestudy') {
      const lsU = (b, m) => `https://line.twgbr.org/life-study/${b}${m > 1 ? '_' + m : ''}.html`;
      if (db.ls.mode !== 'co') return lsU(db.ls.b, db.ls.m);
      const g = coToday();
      if (!gsWeeks) await loadGsWeeks();
      const pos = gsFind(g);
      if (pos) { const day = (await gsDaysW(pos.w)).find(y => y.d === pos.d); if (day) return 'https://sites.google.com' + encodeURI(day.u); }
      return lsU(g.b, g.m);
    }
    if (k === 'books') { const b = myShelf().map(bookFix).sort((a, b) => (b.read || b.added).localeCompare(a.read || a.added))[0]; if (!b) return ''; const c = b.toc[b.ci || 0]; return (c && c.u) || b.url || ''; }
  } catch (e) {}
  return '';
}
// 長網址換成本站短網址（失敗就用原網址）
async function shortLinks(t) {
  const urls = [...new Set((t || '').match(/https:\/\/\S+/g) || [])];
  for (const u of urls) {
    if (u.length < 50) continue;
    try { const r = await fetch('api/short', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: u }) }); const d = await r.json(); if (r.ok && d.s) t = t.split(u).join(location.origin + d.s); } catch (e) {}
  }
  return t;
}
function openShare(k) {
  const name = (LOGS.find(l => l.key === k) || {}).name || '代禱';
  const S = db.shareTxt || (db.shareTxt = {}), L = db.shareLk || (db.shareLk = {});
  let d = document.getElementById('shrDlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'shrDlg'; document.body.appendChild(d); }
  d.innerHTML = `<h3>分享${name}提醒</h3><p class="muted small">邀大家上線。文字可以改，改過會記住。</p>
    <textarea id="shrTx" rows="7" data-nomic>${esc(S[k] ? S[k].replace(DATE_RE, shareDate()) : shareDraft(k))}</textarea>
    <label class="shr-lk" ${k === 'pray' ? 'hidden' : ''}><input type="checkbox" id="shrL" ${L[k] === 0 ? '' : 'checked'}> 附上今天的閱讀連結（不用進這個網頁也能讀）</label>
    <div class="muted small shr-u" id="shrU"></div>
    <div class="btns"><button class="btn ghost" type="button" id="shrRe">恢復預設</button><button class="btn ghost" type="button" id="shrCp">複製</button><button class="btn" type="button" id="shrGo">分享</button></div>
    <button class="btn ghost shr-x" type="button" id="shrX">關閉</button>`;
  d.showModal();
  const tx = d.querySelector('#shrTx');
  let link = '';
  const lk = d.querySelector('#shrL'), uEl = d.querySelector('#shrU');
  const showU = () => { uEl.textContent = lk.checked ? (link || (k === 'pray' ? '' : '找連結中…')) : ''; };
  lk.onchange = () => { L[k] = lk.checked ? 1 : 0; save(); showU(); };
  showU();
  if (k !== 'pray') shareLink(k).then(shortLinks).then(u => { link = u; if (!u) uEl.textContent = lk.checked ? '這項沒有找到連結' : ''; else showU(); });
  const full = () => tx.value + (lk.checked && link ? '\n\n' + link : '');
  tx.oninput = () => { S[k] = tx.value; save(); };
  d.querySelector('#shrRe').onclick = () => { delete S[k]; save(); tx.value = shareDraft(k); };
  d.querySelector('#shrX').onclick = () => d.close();
  d.querySelector('#shrCp').onclick = async () => { try { await navigator.clipboard.writeText(full()); toast('已複製'); } catch (e) { const t = document.createElement('textarea'); t.value = full(); d.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); toast('已複製'); } };
  d.querySelector('#shrGo').onclick = async () => {
    if (navigator.share) { try { await navigator.share({ text: full() }); } catch (e) {} return; }
    location.href = 'https://line.me/R/msg/text/?' + encodeURIComponent(full());
  };
}

/* ---------- 同步（同步名稱＋密碼，不用登入；資料在手機上加密後才上傳） ---------- */
const SYNC_LOCAL = ['rem', 'installSeen', 'guided'];   // 每支手機各自的設定，不同步
function syncCfg() { return JSON.parse(localStorage.getItem(STORE + '-sync') || 'null'); }
function syncSet(c) { if (c) localStorage.setItem(STORE + '-sync', JSON.stringify(c)); else localStorage.removeItem(STORE + '-sync'); }
const b64 = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function syncDerive(pw, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: 200000 }, base, 512));
  return { key: b64(bits.slice(0, 32)), auth: b64(bits.slice(32)) };
}
const aesKey = k => crypto.subtle.importKey('raw', unb64(k), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function pipeBytes(u8, stream) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer()); }
async function syncEnc(obj, k) {
  let raw = new TextEncoder().encode(JSON.stringify(obj)), flag = 0;
  if (window.CompressionStream) { raw = await pipeBytes(raw, new CompressionStream('gzip')); flag = 1; }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(k), raw));
  return flag + '.' + b64(iv) + '.' + b64(ct);
}
async function syncDec(s, k) {
  const [flag, iv, ct] = s.split('.');
  let raw = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aesKey(k), unb64(ct)));
  if (flag === '1') raw = await pipeBytes(raw, new DecompressionStream('gzip'));
  return JSON.parse(new TextDecoder().decode(raw));
}
async function syncApi(body) {
  const r = await fetch('api/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok && !(r.status === 409 && d.conflict)) { const e = new Error(d.error || '同步失敗（' + r.status + '）'); e.status = r.status; throw e; }
  return d;
}
// 合併：有 id 的清單照 id 聯集、一般清單聯集（一個是另一個的開頭就取長的）、物件逐項合併；其他以 a 為準
function syncMerge(a, b) {
  if (a === undefined) return b;
  if (b === undefined) return a;
  if (Array.isArray(a) && Array.isArray(b)) {
    const obj = x => x && typeof x === 'object' && x.id != null;
    if (a.every(obj) && b.every(obj)) { const m = new Map(b.map(x => [x.id, x])); a.forEach(x => m.set(x.id, m.has(x.id) ? syncMerge(x, m.get(x.id)) : x)); return [...m.values()]; }
    if (a.every(x => typeof x !== 'object') && b.every(x => typeof x !== 'object')) {
      const [s, l] = a.length <= b.length ? [a, b] : [b, a];
      if (s.every((x, i) => l[i] === x)) return l.slice();
      return [...new Set([...b, ...a])];
    }
    return a;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') { const o = { ...b }; for (const k in a) o[k] = syncMerge(a[k], b[k]); return o; }
  return a;
}
const syncOut = () => { const o = { ...db }; SYNC_LOCAL.forEach(k => delete o[k]); return o; };
function syncApply(remote) {   // 把雲端資料放進來，保留這支手機自己的設定
  const keep = {}; SYNC_LOCAL.forEach(k => { if (db[k] !== undefined) keep[k] = db[k]; });
  syncApplying = true;
  try { db = withDefaults({ ...remote, ...keep }); save(); } finally { syncApplying = false; }
  showName(); if (!document.querySelector('dialog[open]')) { keepScroll = true; render(); }
}
var syncT = 0, syncBusy = false, syncAgain = false, syncMsg = '';   // var：save() 在檔案前面就會呼叫
function syncDirty() { const c = syncCfg(); if (!c) return; if (!c.dirty) { c.dirty = 1; syncSet(c); } clearTimeout(syncT); syncT = setTimeout(syncNow, 3000); }
async function syncNow() {
  const c = syncCfg(); if (!c || realDb) return;
  if (syncBusy) { syncAgain = true; return; }
  syncBusy = true; syncMsg = '同步中…'; syncShow();
  try {
    const r = await syncApi({ op: 'get', name: c.id || c.name, auth: c.auth });
    if (r.ver > c.ver && r.data) {   // 別支手機有更新
      const remote = await syncDec(r.data, c.key);
      if (c.dirty) syncApply(syncMerge(syncOut(), remote)); else syncApply(remote);
      c.ver = r.ver; syncSet(c);
    }
    if (c.dirty || !r.data) {
      let base = r.ver;
      for (let i = 0; i < 3; i++) {
        const p = await syncApi({ op: 'put', name: c.id || c.name, auth: c.auth, ver: base, data: await syncEnc(syncOut(), c.key) });
        if (!p.conflict) { c.ver = p.ver; break; }
        syncApply(syncMerge(syncOut(), await syncDec(p.data, c.key))); base = p.ver;
      }
      c.dirty = 0; syncSet(c);
    }
    c.at = Date.now(); syncSet(c); syncMsg = '';
  } catch (e) {
    syncMsg = navigator.onLine ? e.message : '離線中，連上網路後會自動同步';
    if (e.status === 404) { syncMsg = '雲端資料不見了，請到設定重新設定'; syncSet(null); }
  } finally {
    syncBusy = false; syncShow();
    if (syncAgain) { syncAgain = false; syncNow(); }
  }
}
function syncShow() {
  const st = document.getElementById('syncSt'); if (!st) return;
  const c = syncCfg();
  st.textContent = syncMsg || (c ? (c.at ? `上次 ${new Date(c.at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}` : '') : '');
}
// 名字＋密碼＝同步身分：兩個都一樣才會接到同一份資料
async function syncIdent(name, pw) {
  const n = name.trim().toLowerCase();
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('ariel-sync|' + n), iterations: 200000 }, base, 768));
  return { key: b64(bits.slice(0, 32)), id: b64(bits.slice(32, 48)), auth: b64(bits.slice(48)) };
}
// 找到就接上（合併），沒有就問要不要建立新的；回傳 'join' / 'new' / null（取消）
async function syncOpen(name, pw) {
  const k = await syncIdent(name, pw);
  let r = null;
  try { r = await syncApi({ op: 'get', name: k.id, auth: k.auth }); }
  catch (e) {
    if (e.status !== 404) throw e;
    if (!confirm(`沒有找到「${name}」＋這組密碼的資料。\n\n第一次使用 → 按「確定」建立\n換手機要接上舊資料 → 按「取消」，檢查名字和密碼有沒有打錯`)) return null;
    await syncApi({ op: 'create', name: k.id, salt: 'nameandpasswordv2', auth: k.auth });
  }
  if (r && r.data) syncApply(syncMerge(await syncDec(r.data, k.key), syncOut()));   // 雲端為主，這支手機多的補進去
  syncSet({ name: name.trim(), id: k.id, key: k.key, auth: k.auth, ver: r ? r.ver : 0, dirty: 1 });
  await syncNow();
  return r && r.data ? 'join' : 'new';
}
function pwForm(name, back) {
  return `<form class="sy-form" id="pwForm">
    ${name == null ? '<input name="nm" placeholder="名字" required maxlength="12" data-nomic>' : `<p class="sy-who">名字：<b>${esc(name)}</b></p>`}
    <input name="pw" type="password" placeholder="密碼（至少 4 個字）" autocomplete="current-password" required minlength="4" data-nomic>
    <input name="pw2" type="password" placeholder="再輸入一次" autocomplete="current-password" required minlength="4" data-nomic>
    <p class="muted small bk-note">資料會自動同步保存。換手機時，輸入同樣的名字和密碼就會接上。密碼忘了救不回來，請記好。</p>
    <div class="btns">${back ? `<button class="btn ghost" type="button" data-pw="back">${back}</button>` : ''}<button class="btn" type="submit">確定</button></div></form>`;
}
async function pwSubmit(f, name) {
  const nm = name == null ? f.nm.value.trim() : name, pw = f.pw.value, btn = f.querySelector('[type=submit]');
  if (!nm) return null;
  if (pw !== f.pw2.value) { alert('兩次密碼不一樣'); return null; }
  btn.disabled = true; btn.textContent = '處理中…';
  try { return await syncOpen(nm, pw); }
  catch (e) { alert(navigator.onLine ? e.message : '要連上網路才能設定'); return null; }
  finally { btn.disabled = false; btn.textContent = '確定'; }
}
// 第一次輸入名字後的下一步：設密碼
function showPwDlg() {
  let d = document.getElementById('pwDlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'pwDlg'; document.body.appendChild(d); }
  d.innerHTML = `<h3>設定密碼</h3><p class="muted small">用來同步保存你的資料，不用登入。</p>${pwForm(db.name, navigator.onLine ? '' : '稍後再設')}`;
  d.oncancel = e => e.preventDefault();
  d.showModal();
  const later = d.querySelector('[data-pw=back]');
  if (later) later.onclick = () => { sessionStorage.setItem('pwLater', '1'); d.close(); startFlow(); };
  d.querySelector('#pwForm').onsubmit = async ev => {
    ev.preventDefault();
    const r = await pwSubmit(ev.target, db.name); if (!r) return;
    d.close();
    if (r === 'join') { toast('已接上你的資料'); db.guided = 3; save(); }
    else toast('已設定');
    grpMine(); startFlow();
  };
}
function renderSync(mode) {
  const box = document.getElementById('syncBox'); if (!box) return;
  const c = syncCfg();
  if (mode) {
    box.innerHTML = pwForm(null, '取消');
    box.querySelector('[name=nm]').value = db.name || '';
    box.querySelector('[data-pw=back]').onclick = () => renderSync();
    box.querySelector('#pwForm').onsubmit = async ev => {
      ev.preventDefault();
      const r = await pwSubmit(ev.target, null); if (!r) return;
      renderSync(); toast(r === 'join' ? '已接上資料' : '已設定');
      await grpMine(); renderGrpSet(); if (localStorage.getItem(STORE + '-inv')) grpInvite();
    };
  } else if (c) {
    box.innerHTML = `<div class="bk-row"><span>名字：<b class="sy-n">${esc(c.name)}</b></span><span class="bk-chips"><button class="chip" id="syNow">立即同步</button><button class="chip ghost" id="syRe">換一組</button></span></div>
      <p class="muted small bk-note">資料自動同步保存。換手機時，輸入名字「${esc(c.name)}」和密碼就會接上。</p>`;
    box.querySelector('#syNow').onclick = () => syncNow();
    box.querySelector('#syRe').onclick = () => renderSync('re');
  } else {
    box.innerHTML = `<div class="bk-row"><span class="muted small">還沒設定密碼，資料只在這支手機</span><button class="chip" id="syRe">設定</button></div>`;
    box.querySelector('#syRe').onclick = () => renderSync('re');
  }
  syncShow();
}
if (syncCfg()) syncNow();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && syncCfg()) syncNow(); });


/* ---------- 小組：拿到邀請碼才能加入、只有成員看得到；房主決定公開哪些項目 ---------- */
// 全部用 var／function：save()、render() 在檔案前面就會呼叫
function grpList() { try { return JSON.parse(localStorage.getItem(STORE + '-grp') || '[]'); } catch (e) { return []; } }
function tabsNow() { return [...TABS, { key: 'group', name: '小組' }]; }   // 分頁一直都在；看得到哪些小組要被邀請才有
async function grpApi(body) {
  const c = syncCfg() || {};
  const r = await fetch('api/group', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: c.id || c.name, auth: c.auth, ...body }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || '連線失敗（' + r.status + '）'); e.status = r.status; throw e; }
  return d;
}
// 我在哪些小組（存在這支手機，決定要不要顯示「小組」分頁）
async function grpMine() {
  if (!syncCfg()) return;
  try {
    const d = await grpApi({ op: 'mine' });
    const old = localStorage.getItem(STORE + '-grp') || '[]', nw = JSON.stringify(d.groups);
    if (old === nw) return;
    localStorage.setItem(STORE + '-grp', nw);
    grpColFix();
    if (!document.querySelector('dialog.sheet[open]')) { keepScroll = true; render(); }
    renderGrpSet(); grpSoon();
  } catch (e) {}
}
// 要給小組看的今天狀態（伺服器會再依房主設定過濾）
function grpStat() {
  const t = today(), L = grpList(), st = {};
  LOGS.forEach(l => { st[l.key] = streak(l.key); });
  const o = { d: t, chk: doneKeys().filter(k => k !== 'pray'), st };
  try { o.pg = grpProg(); } catch (e) {}
  if (L.some(g => g.pub && g.pub.mo)) {
    o.mo = [];
    LOGS.forEach(l => {
      const kind = { morning: 'mr', bible: 'bible', lifestudy: 'ls', books: 'book' }[l.key];
      readNotes(kind, t, t).forEach(x => { if (x.word) o.mo.push({ c: l.name, t: x.word }); });
      db[l.key].forEach(e => { if (e.date === t && e.word) o.mo.push({ c: l.name, t: e.word }); });
    });
  }
  if (L.some(g => g.pub && g.pub.ph)) {   // 本週申言稿
    const mon = ymd(mondayOf(new Date())), sun = ymd(new Date(mondayOf(new Date()).getTime() + 6 * 864e5));
    const e = db.prophecy.find(x => x.date >= mon && x.date <= sun);
    if (e) o.ph = { w: mon, topic: e.topic || '', verses: e.verses || '', truth: e.truth || '', burden: e.burden || '', exp: e.exp || '' };
  }
  return o;
}
function grpSoon() { if (realDb || !syncCfg() || !grpList().length) return; clearTimeout(grpT); grpT = setTimeout(grpPush, 4000); }
async function grpPush() {
  clearTimeout(grpT);
  if (realDb || !syncCfg() || !grpList().length) return;
  const body = { stat: grpStat(), nick: db.name || '' }, k = JSON.stringify(body);
  if (localStorage.getItem(STORE + '-gst') === k) return;   // 沒變就不送
  try { await grpApi({ op: 'stat', ...body }); localStorage.setItem(STORE + '-gst', k); } catch (e) {}
}
// 閱讀進度：一項一行，越短越好
function grpProg() {
  const pg = {};
  // 讀經：今天讀的章（連續的併成一段）＋舊約／新約讀完幾 %
  const td = bpToday().slice().sort((a, b) => a - b), runs = [];
  td.forEach(i => { const r = runs[runs.length - 1]; if (r && i === r[1] + 1) r[1] = i; else runs.push([i, i]); });
  const per = (n, d) => { const v = n * 100 / d; return v > 0 && v < 1 ? '<1%' : Math.floor(v) + '%'; };
  const pct = TRACKS.map(([, n, from, to]) => `${n} ${per(db.bp.read.filter(i => i >= from && i < to).length, to - from)}`).join('・');
  const sh = i => BK_SHORT[bookNo(CHAPTERS[i][0]) - 1];
  const rng = (a, b) => a === b ? `${sh(a)} ${CHAPTERS[a][1]}` : sh(a) === sh(b) ? `${sh(a)} ${CHAPTERS[a][1]}–${CHAPTERS[b][1]}` : `${sh(a)} ${CHAPTERS[a][1]}–${sh(b)} ${CHAPTERS[b][1]}`;
  pg.bible = (td.length ? `今天 ${td.length} 章（${runs.map(([a, b]) => rng(a, b)).join('、')}）・` : '') + pct;
  // 生命讀經
  if (db.ls.mode === 'co') { const g = coToday(); pg.ls = `共追 ${uwTitle(g.k)}・${gsDay(g.n)}${coRead().includes(coKey(g)) ? ' ✓' : ''}`; }
  else { const { b, m } = db.ls, T = (db.ls.tot || {})[b]; pg.ls = `${lsName(b)} 第${m}篇${T ? ` / ${T}篇` : ''}`; }
  // 書報：最近讀的兩本，讀完幾 %
  const bks = myShelf().map(bookFix).sort((a, b) => (b.read || b.added || '').localeCompare(a.read || a.added || '')).slice(0, 2);
  if (bks.length) pg.book = bks.map(x => `${x.title} ${bookPct(x)}`).join('、');
  return pg;
}
// 邀請連結 ?g=邀請碼：先記下來，等名字、密碼都設好再問要不要加入
function grpCapture() {
  const u = new URL(location.href), g = u.searchParams.get('g');
  if (!g) return;
  localStorage.setItem(STORE + '-inv', g.trim());
  u.searchParams.delete('g'); history.replaceState(null, '', u.pathname + u.search + u.hash);
}
async function grpInvite() {
  const code = localStorage.getItem(STORE + '-inv'); if (!code) return;
  localStorage.removeItem(STORE + '-inv');
  await grpJoin(code);
}
async function grpJoin(code) {
  code = String(code || '').trim(); const m = code.match(/[?&]g=([^&#\s]+)/); if (m) code = m[1];
  if (!code) return;
  try {
    const p = await grpApi({ op: 'peek', code });
    const d = await grpApi({ op: 'join', code, nick: db.name || '' });
    grpSel = d.gid; localStorage.setItem(STORE + '-gsel', grpSel); grpOpen[d.gid] = 1; localStorage.setItem(STORE + '-gopen', JSON.stringify(grpOpen));
    localStorage.removeItem(STORE + '-gst');
    await grpMine(); grpPush();
    toast(d.already ? `你已經在「${p.name}」裡` : `已加入「${p.name}」`);
    go('group');
  } catch (e) { alert(navigator.onLine ? e.message : '要連上網路才能加入小組'); }
}
// App 內掃描邀請 QR code（iPhone 掃了會開 Safari，不是主畫面的 App，所以在 App 裡掃）
function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  return new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'vendor/jsqr/jsQR.min.js'; sc.onload = () => ok(window.jsQR); sc.onerror = () => no(new Error('掃描器載入失敗')); document.head.appendChild(sc); });
}
async function grpScan() {
  let d = document.getElementById('qrDlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'qrDlg'; d.className = 'qr-dlg'; document.body.appendChild(d); }
  d.innerHTML = `<div class="ld-h"><h3>掃描邀請 QR code</h3><button class="x ld-x" type="button" data-x>✕</button></div>
    <div class="qr-v"><video playsinline muted></video><i></i></div><p class="muted small qr-m">對準小組的邀請 QR code</p>`;
  let st = null, on = true, cv = null;
  const stop = () => { on = false; if (st) st.getTracks().forEach(t => t.stop()); if (d.open) d.close(); };
  d.querySelector('[data-x]').onclick = stop; d.onclose = () => { on = false; if (st) st.getTracks().forEach(t => t.stop()); };
  d.showModal();
  const v = d.querySelector('video'), msg = d.querySelector('.qr-m');
  try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); }
  catch (e) { msg.textContent = '打不開相機：請在設定允許相機，或改用「輸入邀請碼」。'; return; }
  if (!on) { st.getTracks().forEach(t => t.stop()); return; }
  v.srcObject = st; await v.play().catch(() => {});
  let det = null;
  try { if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) det = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) {}
  const J = det ? null : await loadJsQR().catch(() => null);
  if (!det && !J) { msg.textContent = '這台手機不能掃描，請改用「輸入邀請碼」。'; return; }
  const found = async txt => {
    const m = String(txt).match(/[?&]g=([^&#\s]+)/) || (/^[\w-]{4,40}$/.test(txt) ? [0, txt] : null);
    if (!m) { msg.textContent = '這不是小組邀請的 QR code'; return false; }
    stop(); await grpJoin(m[1]); return true;
  };
  const tick = async () => {
    if (!on) return;
    if (v.readyState >= 2 && v.videoWidth) {
      try {
        if (det) { const r = await det.detect(v); if (r[0] && await found(r[0].rawValue)) return; }
        else {
          const w = Math.min(640, v.videoWidth), h = Math.round(v.videoHeight * w / v.videoWidth);
          cv = cv || document.createElement('canvas'); cv.width = w; cv.height = h;
          const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(v, 0, 0, w, h);
          const r = J(c.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
          if (r && r.data && await found(r.data)) return;
        }
      } catch (e) {}
    }
    setTimeout(tick, 200);
  };
  tick();
}
// 每個小組一個顏色（照加入順序）
// 顏色第一次看到這個小組時配好就記住（會同步），退出別組也不會變
function grpColFix() {
  const m = db.gcol || {}, L = grpList(); let ch = false;
  L.forEach(g => {
    if (m[g.gid] != null) return;
    const used = L.map(x => m[x.gid]).filter(x => x != null);
    let i = 0; while (used.includes(i) && i < GCOL.length) i++;
    m[g.gid] = i % GCOL.length; ch = true;
  });
  if (ch) { db.gcol = m; save(); }
}
function grpCol(gid) { const i = (db.gcol || {})[gid]; return GCOL[(i == null ? 0 : i) % GCOL.length]; }
function groupView() {
  const L = grpList(); grpColFix();
  if (!L.length) return `<h2 class="page-t">小組</h2><section class="card"><div id="grpEmpty"></div></section>`;
  return `<h2 class="page-t">小組</h2>` + L.map(g => {
    const d = grpData[g.gid];
    return `<details class="card gp-g" data-gid="${g.gid}" style="--gc:${grpCol(g.gid)}" ${grpIsOpen(g.gid) ? 'open' : ''}>
      <summary class="gp-sum"><b class="gp-name">${esc(g.name)}</b><span class="muted small" id="gs-${g.gid}">${d ? grpSumTxt(d) : ''}</span></summary>
      <div class="gp-body" id="gb-${g.gid}">${d ? grpHtml(d) : '<p class="muted small gp-load">載入中…</p>'}</div></details>`;
  }).join('') + `<div class="gp-more" id="grpEmpty"></div>`;
}
// 收合狀態：只有一個小組時預設打開
function grpIsOpen(gid) { return grpOpen[gid] != null ? !!grpOpen[gid] : grpList().length === 1; }
function grpSumTxt(d) { const t = today(), n = d.members.filter(m => m.stat && m.stat.d === t && (m.stat.chk || []).length).length; return `${d.members.length} 人${d.pub && d.pub.chk ? `・今天 ${n} 人打卡` : ''}`; }
async function grpLoad(gid) {
  if (gid === undefined) { const L = grpList(); await grpPush(); return Promise.all(L.filter(g => grpIsOpen(g.gid)).map(g => grpLoad(g.gid))); }
  if (!gid || !grpList().length) return;
  try {
    const d = await grpApi({ op: 'view', gid });
    grpData[gid] = d;
    grpBody(gid);
  } catch (e) {
    if (e.status === 404) { delete grpData[gid]; grpMine(); return; }
    const b = document.getElementById('gb-' + gid);
    if (b && !grpData[gid]) b.innerHTML = `<p class="muted small">${esc(navigator.onLine ? e.message : '離線中，連上網路才看得到小組')}</p>`;
  }
}
function grpBody(gid = grpSel) {
  const b = document.getElementById('gb-' + gid), d = grpData[gid]; if (!b || current !== 'group' || !d) return;
  b.innerHTML = grpHtml(d); const sm = document.getElementById('gs-' + gid); if (sm) sm.textContent = grpSumTxt(d);
}
function grpPubHtml(p) { return GPUB.map(([k, n]) => (k === 'inv' ? '<label class="f">邀請權限</label>' : '') + `<label class="gp-ck"><input type="checkbox" name="${k}" ${p[k] ? 'checked' : ''}> ${n}</label>`).join(''); }
function grpHtml(d) {
  const t = today(), P = d.pub || {}, keys = LOGS.map(l => [l.key, l.name]);
  const live = m => m.stat && m.stat.d === t;
  const done = d.members.filter(m => live(m) && (m.stat.chk || []).length).length;
  const opt = '';   // 摸著、申言稿：房主勾了就分享，不用組員另外同意
  const mem = m => {
    const s = live(m) ? m.stat : null, chk = (s && s.chk) || [], st = (s && s.st) || {};
    let body = '';
    const ph = P.ph && m.stat && m.stat.ph && m.stat.ph.w === ymd(mondayOf(new Date())) ? m.stat.ph : null;   // 申言稿一週一篇，不限今天
    const phHtml = ph ? `<details class="gp-ph gp-blk"><summary><span class="lbl">申言稿</span>${esc(ph.topic || '（沒有主題）')}</summary>${PROPH.slice(1).map(([k, n]) => ph[k] ? `<div class="proph-sec"><div class="proph-h">${n}</div><div class="word">${esc(ph[k])}</div></div>` : '').join('')}</details>` : '';
    if (!s) body = '<p class="muted small">今天還沒有動態</p>' + phHtml;
    else {
      if (P.chk) body += `<div class="gp-pills">${keys.map(([k, n]) => `<span class="gp-p ${chk.includes(k) ? 'on' : ''}">${chk.includes(k) ? '✓ ' : ''}${n}${P.streak && st[k] ? `<small>${st[k]}天</small>` : ''}</span>`).join('')}</div>`;
      else if (P.streak) body += `<div class="gp-pills">${keys.filter(([k]) => st[k]).map(([k, n]) => `<span class="gp-p">${n}<small>連續${st[k]}天</small></span>`).join('') || '<span class="muted small">還沒有連續紀錄</span>'}</div>`;
      if (P.co && s.pg) body += `<details class="gp-blk gp-pgd" data-mk="${m.mk}" ${grpPgOpen[m.mk] ? 'open' : ''}><summary class="gp-blk-t">閱讀進度</summary><div class="gp-pg">${[['bible', '讀經'], ['ls', '生命讀經'], ['book', '書報']].filter(([k]) => s.pg[k]).map(([k, n]) => `<div><span class="lbl">${n}</span><span>${esc(s.pg[k])}</span></div>`).join('')}</div></details>`;
      else if (P.co && s.co) body += `<div class="gp-co"><span class="lbl">共追</span>${esc(s.co)}</div>`;
      if (s.mo && s.mo.length) body += `<div class="gp-blk"><div class="gp-blk-t">摸著</div>${s.mo.map(x => `<div class="gp-mo${m.me ? '' : ' gp-col'}${!m.me && colHas(m.nick, x.t) ? ' col-ok' : ''}" data-who="${esc(m.nick || '')}" data-c="${esc(x.c)}" data-t="${esc(x.t)}"><span class="lbl">${esc(x.c)}</span>${esc(x.t).replace(/\n/g, '<br>')}</div>`).join('')}</div>`;
      body += phHtml;
    }
    return `<section class="card gp-m ${m.me ? 'me' : ''}"><div class="gp-mh"><b>${esc(m.nick)}</b>${m.own ? '<span class="gp-tag">房主</span>' : ''}${m.me ? '<span class="gp-tag me">我</span>' : ''}</div>${body}</section>`;
  };
  const admin = d.own ? `<details class="card gp-admin" ${grpAdminOpen ? 'open' : ''}><summary>房主設定</summary>
      <form id="gpPubForm"><label class="f">小組名稱</label><input type="text" name="name" maxlength="20" value="${esc(d.name)}" data-nomic>
        <label class="f">公開給組員看的項目</label>${grpPubHtml(P)}
        <div class="btns"><button class="btn ghost" type="submit">儲存</button></div></form>
      ${d.members.some(m => !m.me) ? `<label class="f">成員</label>${d.members.filter(m => !m.me).map(m => `<div class="bk-row"><span>${esc(m.nick)}</span><button class="chip ghost" data-g="kick" data-mk="${m.mk}" data-n="${esc(m.nick)}">移出</button></div>`).join('')}` : ''}
      <button class="btn ghost gp-danger" data-g="dissolve">解散小組</button></details>` : '';
  const head = d.code || opt ? `<div class="gp-head"><div class="gp-hrow">${d.code ? '<button class="chip" data-g="inv">邀請</button>' : ''}</div>${opt}</div>` : '';
  return `${head}
    ${d.members.map(mem).join('')}
    ${admin}
    ${d.own ? '' : '<div class="gp-foot"><button class="chip ghost" data-g="leave">退出小組</button></div>'}`;
}
const grpInvUrl = d => location.origin + location.pathname.replace(/index\.html$/, '') + '?g=' + d.code;
function grpInvText(d) { return `邀請你加入「${d.name}」小組，一起屬靈打卡、互相扶持：\n${grpInvUrl(d)}\n（邀請碼：${d.code}）`; }
// QR code 用的程式只在要顯示時才載入
function loadQR() {
  if (window.qrcode) return Promise.resolve(window.qrcode);
  return new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'qr.js?v=1'; sc.onload = () => ok(window.qrcode); sc.onerror = () => no(new Error('QR code 載入失敗')); document.head.appendChild(sc); });
}
// 邀請：QR code（當面掃）＋分享連結（傳 LINE）
async function grpInvDlg(d) {
  let g = document.getElementById('gpInvDlg');
  if (!g) { g = document.createElement('dialog'); g.id = 'gpInvDlg'; document.body.appendChild(g); }
  g.innerHTML = `<h3>邀請加入</h3><p class="muted small">「${esc(d.name)}」：當面掃 QR code，或把連結傳到 LINE 群組</p>
    <div class="gp-qr" id="gpQr"><span class="muted small">產生中…</span></div>
    <div class="gp-qr-code">邀請碼 <b>${esc(d.code)}</b>${d.own ? '<button class="gp-recode" type="button" data-q="recode">換新的</button>' : ''}</div>
    <div class="btns"><button class="btn ghost" type="button" data-q="save">存圖片</button><button class="btn ghost" type="button" data-q="copy">複製連結</button><button class="btn" type="button" data-q="share">分享連結</button></div>
    <button class="btn ghost" type="button" data-q="x">關閉</button>`;
  g.showModal();
  let cv = null;
  try {
    const qrcode = await loadQR(), q = qrcode(0, 'M'); q.addData(grpInvUrl(d)); q.make();
    const n = q.getModuleCount(), cell = Math.ceil(480 / (n + 8)), size = cell * (n + 8);
    cv = document.createElement('canvas'); cv.width = cv.height = size;
    const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, size, size); c.fillStyle = '#1f2d3a';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) c.fillRect((k + 4) * cell, (r + 4) * cell, cell, cell);
    const box = g.querySelector('#gpQr'); box.innerHTML = ''; box.appendChild(cv);
  } catch (e) { g.querySelector('#gpQr').innerHTML = `<span class="muted small">${esc(navigator.onLine ? e.message : '離線中，QR code 載入不了')}</span>`; }
  g.onclick = async ev => {
    const b = ev.target.closest('[data-q]'); if (!b) return;
    const a = b.dataset.q, t = grpInvText(d);
    if (a === 'x') return g.close();
    if (a === 'recode') {
      if (!confirm('換新的邀請碼？舊的連結和 QR code 就不能再加入。')) return;
      try { const r = await grpApi({ op: 'recode', gid: grpSel }); d.code = r.code; toast('已換新的邀請碼'); return grpInvDlg(d); } catch (e) { return alert(e.message); }
    }
    if (a === 'copy') return yrCopy(t);
    if (a === 'share') {
      if (navigator.share) { try { await navigator.share({ text: t }); } catch (e) {} }
      else location.href = 'https://line.me/R/msg/text/?' + encodeURIComponent(t);
      return;
    }
    if (a === 'save' && cv) {
      const blob = await new Promise(r => cv.toBlob(r, 'image/png')), name = `小組邀請-${d.name}.png`;
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], text: t }); } catch (e) {} return; }
      const u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = name; l.click(); setTimeout(() => URL.revokeObjectURL(u), 3000);
    }
  };
}
async function grpPubSave(form) {
  grpSel = form.closest('[data-gid]').dataset.gid;
  const d = grpData[grpSel]; if (!d) return;
  const pub = Object.fromEntries(GPUB.map(([k]) => [k, form.elements[k].checked ? 1 : 0]));
  try { await grpApi({ op: 'pub', gid: grpSel, pub, name: form.elements.name.value }); toast('已儲存'); await grpMine(); localStorage.removeItem(STORE + '-gst'); await grpPush(); await grpLoad(grpSel); }
  catch (e) { alert(e.message); }
}
view.addEventListener('toggle', ev => {
  if (ev.target.matches('.gp-g')) { const g = ev.target.dataset.gid; grpOpen[g] = ev.target.open ? 1 : 0; localStorage.setItem(STORE + '-gopen', JSON.stringify(grpOpen)); if (ev.target.open) grpLoad(g); }
  if (ev.target.matches('.gp-admin')) grpAdminOpen = ev.target.open; if (ev.target.matches('.gp-pgd')) grpPgOpen[ev.target.dataset.mk] = ev.target.open; }, true);
view.addEventListener('change', async ev => {
  const c = ev.target.closest('[data-g=opt]'); if (!c) return;
  grpSel = c.closest('[data-gid]').dataset.gid;
  const d = grpData[grpSel]; if (!d) return;
  const o = { ...d.opt, [c.dataset.k]: c.checked ? 1 : 0 };
  try { await grpApi({ op: 'opt', gid: grpSel, opt: o }); d.opt = o; await grpMine(); await grpPush(); await grpLoad(grpSel); toast(c.checked ? '已分享到這組' : '已停止分享'); }
  catch (e) { c.checked = !c.checked; alert(e.message); }
});
view.addEventListener('click', async ev => {
  const b = ev.target.closest('button[data-g]'); if (!b) return;
  ev.preventDefault();
  const card = b.closest('[data-gid]'); if (card) grpSel = card.dataset.gid;
  const act = b.dataset.g, d = grpData[grpSel];
  try {
    if (act === 'sel') { grpSel = b.dataset.id; localStorage.setItem(STORE + '-gsel', grpSel); keepScroll = true; render(); return; }
    if (!d) return;
    if (act === 'inv') return grpInvDlg(d);
    if (act === 'recode') { if (!confirm('換新的邀請碼？舊的連結就不能再加入。')) return; const r = await grpApi({ op: 'recode', gid: grpSel }); d.code = r.code; grpBody(); toast('已換新的邀請碼'); return; }
    if (act === 'kick') { if (!confirm(`把「${b.dataset.n}」移出小組？`)) return; await grpApi({ op: 'kick', gid: grpSel, mk: b.dataset.mk }); toast('已移出'); return grpLoad(grpSel); }
    if (act === 'dissolve') { if (!confirm(`解散「${d.name}」？所有人都會離開這個小組，不能復原。`)) return; await grpApi({ op: 'dissolve', gid: grpSel }); delete grpData[grpSel]; toast('小組已解散'); return grpMine(); }
    if (act === 'leave') { if (!confirm(`退出「${d.name}」？`)) return; await grpApi({ op: 'leave', gid: grpSel }); delete grpData[grpSel]; toast('已退出'); return grpMine(); }
  } catch (e) { alert(navigator.onLine ? e.message : '要連上網路'); }
});
// 設定裡的「小組」：建立、輸入邀請碼
function renderGrpSet(mode, box = document.getElementById('grpSet')) {
  if (!box) return;
  const L = grpList(), c = syncCfg(), inv = localStorage.getItem(STORE + '-inv');
  if (!c) { box.innerHTML = `<p class="muted small">要先到設定裡設定同步密碼，才能建立或加入小組。${inv ? '（有一個小組邀請等你加入）' : ''}</p>`; return; }
  if (mode === 'new') {
    box.innerHTML = `<form class="sy-form" id="gpNewForm"><input type="text" name="name" maxlength="20" placeholder="小組名稱，例如：青職晨興小組" required data-nomic>
      <label class="f">公開給組員看的項目（之後可以改）</label>${grpPubHtml({ chk: 1, streak: 1, co: 1, mo: 1, ph: 1 })}
      <p class="muted small">小組不會公開，只有拿到邀請的人能加入。</p>
      <div class="btns"><button class="btn ghost" type="button" data-gs="back">取消</button><button class="btn" type="submit">建立</button></div></form>`;
    box.querySelector('[data-gs=back]').onclick = () => renderGrpSet(undefined, box);
    box.querySelector('form').onsubmit = async ev => {
      ev.preventDefault(); const f = ev.target, btn = f.querySelector('[type=submit]');
      const pub = Object.fromEntries(GPUB.map(([k]) => [k, f.elements[k].checked ? 1 : 0]));
      btn.disabled = true;
      try {
        const r = await grpApi({ op: 'create', name: f.elements.name.value, pub, nick: db.name || '' });
        grpSel = r.gid; localStorage.setItem(STORE + '-gsel', grpSel); grpOpen[r.gid] = 1; localStorage.setItem(STORE + '-gopen', JSON.stringify(grpOpen)); localStorage.removeItem(STORE + '-gst');
        await grpMine(); document.getElementById('menu').close(); go('group'); toast('已建立，按「邀請」把連結傳到 LINE 群組');
      } catch (e) { alert(navigator.onLine ? e.message : '要連上網路才能建立'); btn.disabled = false; }
    };
    return;
  }
  if (mode === 'join') {
    box.innerHTML = `<form class="sy-form" id="gpJoinForm"><input type="text" name="code" placeholder="貼上邀請連結或邀請碼" required data-nomic>
      <div class="btns"><button class="btn ghost" type="button" data-gs="back">取消</button><button class="btn" type="submit">加入</button></div></form>`;
    box.querySelector('[data-gs=back]').onclick = () => renderGrpSet(undefined, box);
    box.querySelector('form').onsubmit = async ev => { ev.preventDefault(); const v = ev.target.elements.code.value; document.getElementById('menu').close(); await grpJoin(v); renderGrpSet(undefined, box); };
    return;
  }
  box.innerHTML = `${L.length && box.id !== 'grpSet' ? '' : L.length ? `<div class="gp-set-l">${L.map(g => `<span class="gp-set-g" style="--gc:${grpCol(g.gid)}">${esc(g.name)}${g.own ? '<small>房主</small>' : ''}</span>`).join('')}</div>` : '<p class="muted small">和朋友一起打卡、看彼此進度。小組不公開，只有拿到邀請的人能加入。</p>'}
    <div class="gp-acts"><button class="chip" data-gs="new">建立小組</button><button class="chip" data-gs="scan">掃描加入</button><button class="chip ghost" data-gs="join">輸入邀請碼</button></div>`;
  box.querySelector('[data-gs=new]').onclick = () => renderGrpSet('new', box);
  box.querySelector('[data-gs=scan]').onclick = async () => { if (!syncCfg()) { alert('要先設定密碼（設定 → 同步）才能加入小組'); return; } const m = document.getElementById('menu'); if (m && m.open) m.close(); await grpScan(); renderGrpSet(undefined, box); };
  box.querySelector('[data-gs=join]').onclick = () => renderGrpSet('join', box);
}
if (syncCfg()) grpMine().then(grpPush);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !syncCfg()) return;
  grpMine().then(() => { grpPush(); if (current === 'group' && !document.querySelector('dialog[open]')) grpLoad(); });
});

view.addEventListener('click', ev => { const b = ev.target.closest('[data-cp]'); if (b) { ev.preventDefault(); ev.stopPropagation(); yrCopy(b.dataset.cp); } }, true);
// 申言稿：打字、刪字都直接存（還沒按儲存前維持編輯中）
view.addEventListener('input', ev => {
  const f = ev.target.closest('form[data-form=prophecy]'); if (!f || !ev.target.name) return;
  let e = f.dataset.id ? db.prophecy.find(x => x.id === f.dataset.id) : null;
  if (!e) {
    const d = f.elements.date ? f.elements.date.value : today();
    e = { id: uid(), date: d, topic: '' }; PROPH.forEach(([k]) => { if (k !== 'topic') e[k] = ''; });
    db.prophecy.push(e); f.dataset.id = e.id;
  }
  if (!(ev.target.name in e) && !PROPH.some(([k]) => k === ev.target.name)) return;
  e[ev.target.name] = ev.target.value; e.draft = 1; save();
});

// 申言稿・經文：點進經文那格，上面預覽本週晨興聖言的經節，點一節就帶入
var phVpDay = 0;
function phMrRow() { return '<div class="ph-vp" hidden></div>'; }
function mrVerses(data) {   // 「晨興餧養」下面那幾節經文
  const z = data.zh || [], i = z.findIndex(x => /晨興餧養|晨興喂養/.test(x)), out = [];
  let bk = '';
  for (let j = i + 1; i >= 0 && j < z.length; j++) {
    let t = z[j].trim(); const q = t.indexOf('『'); if (q < 0 || q > 14) break;
    const m = t.match(/^([^\s〇一二三四五六七八九十百]*)[〇一二三四五六七八九十百]/);
    if (m) { if (m[1]) bk = m[1]; else if (bk) t = bk + t; }   // 「十二 11」補上前一節的書名
    out.push(t);
  }
  return out;
}
async function phVpShow(box) {
  const f = box.closest('form'), ta = f && f.elements.verses; if (!ta) return;
  const wd = new Date().getDay(), d = phVpDay || (wd >= 1 && wd <= 6 ? wd : 1), { week, series: vpS } = mrAt(new Date());
  box.hidden = false; box.dataset.d = d;
  const tabs = `<div class="ph-vp-d"><span class="muted small">晨興經文</span>${[1, 2, 3, 4, 5, 6].map(i => `<button type="button" class="chip ${i === d ? '' : 'ghost'}" data-vpd="${i}">${DAYS[i - 1]}</button>`).join('')}</div>`;
  box.innerHTML = tabs + '<div class="muted small ph-vp-l">讀取中…</div>';
  let vs;
  try { vs = mrVerses(await getMR(week, d, vpS)); } catch (e) { if (+box.dataset.d === d) box.innerHTML = tabs + `<div class="muted small ph-vp-l">${navigator.onLine ? '讀不到這天的晨興' : '離線中，讀不到晨興'}</div>`; return; }
  if (+box.dataset.d !== d) return;   // 已經切到別天
  const have = ta.value.split('\n').map(x => x.trim());
  box.innerHTML = tabs + (vs.length ? `<div class="ph-vp-l">${vs.map(v => { const q = v.indexOf('『'), ref = q > 0 ? v.slice(0, q) : '', tx = q > 0 ? v.slice(q + 1).replace(/』\s*$/, '') : v;
    return `<button type="button" class="ph-v ${have.includes(v) ? 'on' : ''}" data-v="${esc(v)}"><b>${esc(ref)}</b><span>${esc(tx)}</span></button>`; }).join('')}</div>` : '<div class="muted small ph-vp-l">這天找不到經文</div>');
}
view.addEventListener('focusin', ev => {
  const ta = ev.target; if (!ta.matches || !ta.matches('textarea[name=verses]')) return;
  const box = ta.closest('form').querySelector('.ph-vp'); if (box && box.hidden) phVpShow(box);
});
view.addEventListener('focusout', ev => {
  const ta = ev.target; if (!ta.matches || !ta.matches('textarea[name=verses]')) return;
  const box = ta.closest('form').querySelector('.ph-vp');
  setTimeout(() => { if (box && document.activeElement !== ta && !box.contains(document.activeElement)) box.hidden = true; }, 200);
});
view.addEventListener('pointerdown', ev => { if (ev.target.closest('.ph-vp')) ev.preventDefault(); });   // 點預覽時游標留在經文格
view.addEventListener('click', ev => {
  const box = ev.target.closest('.ph-vp'); if (!box) return;
  ev.preventDefault();
  const dd = ev.target.closest('[data-vpd]'); if (dd) { phVpDay = +dd.dataset.vpd; return phVpShow(box); }
  const b = ev.target.closest('.ph-v'); if (!b) return;
  const ta = box.closest('form').elements.verses, v = b.dataset.v, have = ta.value.split('\n').map(x => x.trim());
  if (have.includes(v)) return toast('已經帶入過了');
  ta.value = (ta.value.trim() ? ta.value.replace(/\s+$/, '') + '\n' : '') + v;
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  b.classList.add('on');
});

/* ---------- 美地懸浮球：每個分頁都在，拖得動，點一下就記 ---------- */
(function () {
  const K = STORE + '-fab', b = document.createElement('button');
  b.id = 'landFab'; b.type = 'button'; b.setAttribute('aria-label', '記美地'); b.innerHTML = SVG.land;
  document.body.append(b);
  let pos; try { pos = JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { pos = {}; }
  const place = () => {
    const H = innerHeight, y = Math.min(Math.max(pos.y ?? 150, 90), H - 80);   // y：離底部多遠，不擋到下面的分頁列、上面的標題
    b.style.bottom = y + 'px'; b.classList.toggle('l', pos.s === 'l');
    b.style.left = b.style.right = ''; b.style.transform = '';
  };
  place(); addEventListener('resize', place);
  // 長按球：直接語音打字，放開就存成一則美地（不打開框）
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const tip = document.createElement('div'); tip.id = 'landTip'; tip.hidden = true; document.body.append(tip);
  const showTip = t => { const r = b.getBoundingClientRect(); tip.textContent = t; tip.hidden = false; tip.style.bottom = (innerHeight - r.top + 10) + 'px'; tip.classList.toggle('l', pos.s === 'l'); };
  let vs = null;
  // iPhone：一定要在手指按下的那一刻就開麥克風（不能等長按計時後才開），而且用連續模式；結果常常只有暫定字，放開時也要收
  function vListen(s) {
    const r = new SR(); s.r = r; r.lang = 'zh-TW'; r.continuous = isIOS(); r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = ev => { s.cur = Array.from(ev.results).map(x => x[0].transcript).join('').trim(); if (s.armed) showTip([...s.txt, s.cur].filter(Boolean).join('，') || '聽你說…'); };
    r.onerror = ev => { if (!/^(aborted|no-speech|not-allowed|service-not-allowed)$/.test(ev.error)) toast('語音錯誤：' + ev.error); if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { if (s.armed) toast('請允許使用麥克風'); s.hold = false; } };
    r.onend = () => { vPush(s); if (s.hold && vs === s) setTimeout(() => { if (s.hold && vs === s) { try { vListen(s); } catch (e) { vEnd(s); } } else vEnd(s); }, 120); else vEnd(s); };
    srRun(r);
  }
  const vPush = s => { const t = (s.cur || '').trim(); s.cur = ''; if (t && t !== s.txt[s.txt.length - 1]) s.txt.push(t); };
  function vPre() { if (vs) { if (vs.hold) vCancel(); else vEnd(vs); }   /* 上一段還在收尾：先存起來 */ const s = vs = { hold: true, txt: [], cur: '', armed: false, ios: !!srIOS }; if (srIOS) { srIOS.begin(t => { s.cur = t; if (s.armed) showTip(t || '聽你說…'); }); return; } try { vListen(s); } catch (e) { vs = null; } }
  function vArm() { const s = vs; if (!s) return; s.armed = true; b.classList.add('rec'); showTip([...s.txt, s.cur].filter(Boolean).join('，') || '聽你說…（放開就記下）'); if (navigator.vibrate) navigator.vibrate(30); }
  function vCancel() { const s = vs; if (!s) return; vs = null; s.hold = false; if (s.ios) srIOS.end(); else srStop(s.r); }
  function vRelease() { const s = vs; if (!s || !s.hold) return; s.hold = false; if (s.ios) srIOS.end(); vEnd(s); if (!s.ios) srStop(s.r); }   // 放開＝結束，馬上存
  function vEnd(s) {
    if (vs !== s) return; vPush(s); vs = null; s.armed = false; b.classList.remove('rec'); tip.hidden = true;
    const word = s.txt.join('\n').trim(); if (!word) return toast('沒有聽到聲音');
    db.land.push({ id: uid(), date: today(), time: normTime(nowHHMM()), word }); save(); toast('已記下美地'); keepScroll = true; render();
  }
  let sx, sy, drag = false, down = false, voice = false, lpT = 0;
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('pointerdown', e => { down = true; drag = false; voice = false; sx = e.clientX; sy = e.clientY; b.setPointerCapture(e.pointerId);
    clearTimeout(lpT); if (SR) { vPre(); lpT = setTimeout(() => { if (down && !drag) { voice = true; vArm(); } }, 450); } });
  b.addEventListener('pointermove', e => {
    if (!down || voice) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!drag && Math.hypot(dx, dy) < 8) return;
    clearTimeout(lpT); if (!drag) vCancel(); drag = true; b.classList.add('drag'); b.style.transform = `translate(${dx}px,${dy}px)`;
  });
  const up = e => {
    clearTimeout(lpT);
    if (!down) return; down = false; b.classList.remove('drag');
    if (voice) { vRelease(); return; }
    vCancel();
    if (!drag) return;
    const r = b.getBoundingClientRect();
    pos = { s: r.left + r.width / 2 < innerWidth / 2 ? 'l' : 'r', y: innerHeight - r.bottom };
    localStorage.setItem(K, JSON.stringify(pos)); place();
  };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  b.addEventListener('click', e => { if (drag || voice) { drag = voice = false; e.preventDefault(); return; } landQuick(true); });
})();
function landQuick(voice) {
  let d = document.getElementById('landDlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'landDlg'; document.body.append(d); d.addEventListener('click', e => { if (e.target === d) d.close(); }); d.addEventListener('close', () => { if (window.micRelease) micRelease(); }); }
  const list = db.land.filter(e => e.date === today()).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  d.innerHTML = `<h3 class="ld-h">${SVG.land}美地<button class="x ld-x" type="button" data-x aria-label="關閉">✕</button></h3>
    ${list.length ? `<div class="ld-list">${list.slice(-3).map(e => `<div class="td-land-i"><span class="tl-t">${hhmm(e.time)}</span><span class="tl-w">${esc(e.word)}</span></div>`).join('')}</div>` : ''}
    <form class="land-q ld-form"><input type="text" name="time" value="${nowHHMM()}" inputmode="numeric" maxlength="4" aria-label="時間點" class="tl-time">
      <textarea name="word" rows="4" placeholder="此刻的享受與禱告…" required></textarea>
      <div class="btns"><button class="btn" type="submit">記</button></div></form>`;
  d.querySelectorAll('[data-x]').forEach(x => { x.onclick = () => d.close(); });
  d.querySelector('form').onsubmit = ev => {
    ev.preventDefault(); const f = ev.target.elements, word = f.word.value.trim(); if (!word) return;
    db.land.push({ id: uid(), date: today(), time: normTime(f.time.value), word });
    save(); d.close(); toast('已記下'); keepScroll = true; render();
  };
  d.showModal();
  // 一打開就開始語音輸入（麥克風按鈕是另外掛上去的，等它出現再按）；不支援語音的手機就只是游標放進框
  const ta = d.querySelector('textarea'); ta.focus();
}
// 從桌面捷徑「記美地」打開：直接跳出記美地的框
{ const q = new URLSearchParams(location.search);
  if (q.get('go') === 'land') { history.replaceState(null, '', location.pathname); setTimeout(() => landQuick(true), 300); }   // 桌面捷徑：直接開麥克風（手機不允許時就只開框）
  else if (q.has('text') || q.has('title') || q.has('url')) {   // 從別的 App 分享文字進來 → 記成美地
    const t = [q.get('title'), q.get('text'), q.get('url')].filter(Boolean).join('\n'); history.replaceState(null, '', location.pathname);
    setTimeout(() => { landQuick(); const ta = document.querySelector('#landDlg textarea'); if (ta) ta.value = t; }, 300);
  } }

/* ---------- 收集：小組組員分享的摸著，長按存到自己的簿本 ---------- */
const colHas = (who, t) => db.collect.some(x => !x.del && x.who === (who || '') && x.t === t);
function colAdd(row) {
  const who = row.dataset.who || '', t = row.dataset.t || '', g = row.closest('[data-gid]'), gn = g ? ((grpList().find(x => x.gid === g.dataset.gid) || {}).name || '') : '';
  if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
  if (!t) return;
  if (colHas(who, t)) return toast('已經在收集裡了');
  db.collect.push({ id: uid(), date: today(), who, grp: gn, c: row.dataset.c || '', t });
  save(); row.classList.add('col-ok'); toast('已存到簿本「收集」');
}
function collectView(from, to) {
  const L = db.collect.filter(x => !x.del && x.date >= from && x.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  return `<section class="card col-card"><div class="task-h"><span class="task-ic">${SVG.group || '✦'}</span>
    <div class="task-t">收集<div class="task-sub">${L.length ? `${L.length} 則・組員分享的摸著` : '在小組分頁按住任何組員分享的摸著，會存到這裡'}</div></div></div>
    ${L.map(x => `<div class="entry"><div class="meta"><span>${fmtDate(x.date)}・${esc(x.who)}${x.grp ? `・${esc(x.grp)}` : ''}${x.c ? `・${esc(x.c)}` : ''}</span></div>
      <div class="word">${favWhole('c|' + x.id, x.t, { date: x.date, cat: '收集', label: x.who, text: x.t })}</div></div>`).join('')}</section>`;
}

/* ---------- 所有輸入格隨字數長高，不用在格子裡捲動 ---------- */
function autoGrow(t) {
  if (!t || t.tagName !== 'TEXTAREA' || !t.offsetParent || t.classList.contains('dg-ed-ta')) return;   // 文摘全文編輯框太長，固定高度自己捲
  const b = t.offsetHeight - t.clientHeight;   // 邊框
  t.style.height = 'auto'; t.style.height = t.scrollHeight + b + 'px';
}
const growAll = root => (root.querySelectorAll ? root.querySelectorAll('textarea') : []).forEach(autoGrow);
document.addEventListener('input', ev => autoGrow(ev.target), true);
document.addEventListener('toggle', ev => growAll(ev.target), true);   // 收合的格子打開時
let growQ = 0;
new MutationObserver(() => { if (growQ) return; growQ = requestAnimationFrame(() => { growQ = 0; growAll(document); }); })
  .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open'] });
addEventListener('resize', () => growAll(document));

// 讀經指引的填空：打字就存，格子跟著字數變寬
let gdT = 0;
document.addEventListener('input', ev => {
  const t = ev.target; if (!t.matches || !t.matches('.gd-in, .gd-ta')) return;
  const A = db.gdAns || (db.gdAns = {}), r = A[t.dataset.gk] || (A[t.dataset.gk] = {});
  if (t.value.trim()) r[t.dataset.gi] = t.value; else delete r[t.dataset.gi];
  if (t.dataset.gi === 'f0') { delete r.f1; delete r.f2; }   // 舊版分三格，合成一格
  if (t.tagName === 'INPUT') t.style.width = Math.max(4, [...t.value].length + 1) + 'em';
  clearTimeout(gdT); gdT = setTimeout(save, 600);
});

// 點開的註解：左右滑換上一個／下一個（劃記開著時，從文字上劃是劃記）
(() => {
  const D = document.getElementById('textSheet'); let sw = null;
  D.addEventListener('touchstart', e => { const box = e.target.closest('.note-box'); sw = box && e.touches.length === 1 && !(pm && e.target.closest('[data-pid] > .tx')) ? { id: box.id, x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
  D.addEventListener('touchend', e => { if (!sw) return; const t = e.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) nbGo(sw.id, dx < 0 ? 1 : -1); sw = null; });
})();


document.addEventListener('change', async ev => {
  if (ev.target.id !== 'bkPdf') return;
  const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!f || bookBusy) return;
  if (f.size > 80e6) return toast('檔案太大（超過 80MB）');
  const id = uid();
  try { await pdfPut(id, await f.arrayBuffer()); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); }
  catch (e) { return toast('手機空間不足，存不下這個 PDF'); }
  await addBook('local:' + id, f.name.replace(/\.pdf$/i, ''), { pdf: 1 });
  if (!allBooks().some(b => b.url === 'local:' + id)) pdfDel(id);   // 加入失敗：檔案也清掉
});

/* 打字時（鍵盤打開）把下面的分頁列、美地球收起來，不擋住打字框 */
(() => {
  const isField = el => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|file|range|color)$/.test(el.type)) || el.isContentEditable);
  const upd = () => {
    const vv = window.visualViewport, kbd = vv ? innerHeight - vv.height > 120 : false;
    document.body.classList.toggle('kb', isField(document.activeElement) && (kbd || isMobile()));
  };
  document.addEventListener('focusin', upd); document.addEventListener('focusout', () => setTimeout(upd, 50));
  if (window.visualViewport) visualViewport.addEventListener('resize', upd);
})();
