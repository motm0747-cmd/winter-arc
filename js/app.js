/* ═══════════════════════════════════════════════════════════════════════
 * Winter Arc by FRIDAY — 앱 시작점
 * 화면 전환, 클릭 위임, 캘린더·AI 불러오기, 동기화 연결.
 * ═══════════════════════════════════════════════════════════════════════ */
import { loadState, saveState, normalize, today as todayOf, hourNow, addDays, weekStart, KEY } from './core.js';
import { refreshPushPlan } from './push.js';
import { VERSION } from './version.js';
import { ensureWeek, planWeek, realignArc } from './plan.js';
import { calendarsOf, expandAll, syncShifts } from './calendars.js';
import { parseICS, eventsOn } from './ics.js';
import { morningReport, aiPrompt } from './coach.js';
import { closeSheet, sheetOpen, toast } from './ui.js';
import * as Today from './views/today.js';
import * as Train from './views/train.js';
import * as Food from './views/food.js';
import * as Week from './views/week.js';
import * as Me from './views/me.js';
import * as Money from './views/money.js';
import * as Mind from './views/mind.js';
import { openFriday } from './views/hub.js';
import * as Onboard from './views/onboard.js';

const VIEWS = { today: Today, train: Train, food: Food, week: Week, money: Money, mind: Mind, me: Me };
const ICS_CACHE = 'arc_ics_cache';
const ACTIONS = {
  ...Today.actions, ...Train.actions, ...Food.actions, ...Week.actions, ...Money.actions, ...Mind.actions, ...Me.actions, ...Onboard.actions,
  'sheet-close': () => closeSheet(),
  tab: (ctx, el) => ctx.go(el.dataset.v),
  friday: (ctx) => openFriday(ctx)
};
/* 탭 묶음 — 아래 탭은 5개. 「오늘」 안에 오늘/이번 주, 「생활」 안에 돈/마음 */
const GROUPS = { today: ['today', 'week'], life: ['mind', 'money'] };
const groupOf = (tab) => Object.keys(GROUPS).find((g) => GROUPS[g].includes(tab)) || tab;
const SUB_LABEL = { today: '오늘', week: '이번 주', mind: '마음', money: '돈' };

const ctx = {
  state: loadState(),
  tab: 'today',
  today: todayOf(),
  hour: hourNow(),
  events: { loaded: [], list: null, today: null, status: 'off', message: '' },
  ai: { text: '', status: 'idle' },
  trainDate: null, weekView: null, trainSplit: null, onboard: null,

  save() { saveState(this.state); },
  replaceState(s) { this.state = s; this.save(); this.render(); },
  go(tab, opts = {}) {
    if (tab === 'life') tab = this.lastLife || 'mind';
    if (!VIEWS[tab]) tab = 'today';
    if (GROUPS.life.includes(tab)) this.lastLife = tab;
    this.tab = tab;
    if (tab === 'train') this.trainDate = opts.date || null;
    if (tab === 'week') this.weekView = opts.ws || null;
    closeSheet(true);
    this.render();
    window.scrollTo(0, 0);
    try { history.replaceState(null, '', `#${tab}`); } catch (e) {}
  },
  render() { render(); },
  refreshCalendar(force) { return refreshCalendar(force); }
};

/* ── 그리기 ── */
function render() {
  ctx.today = todayOf();
  ctx.hour = hourNow();
  const view = document.getElementById('view');
  const onboarding = !ctx.state.profile.setupDone;
  document.body.classList.toggle('onboarding', onboarding);
  const y = window.scrollY;
  try {
    if (!onboarding) {
      const ws = weekStart(ctx.today);
      const fresh = !ctx.state.weeks[ws];
      ensureWeek(ctx.state, ws);
      if (fresh) ctx.save();            // 새 주의 계획은 만들자마자 저장 (다른 기기와 같은 계획을 보게)
      if (realignArc(ctx.state, ctx.today)) ctx.save();   // Arc 시작일이 바뀐 뒤 첫 실행 — 첫 주 다시 잡기
      if (refreshPushPlan(ctx.state, ctx.today)) ctx.save();   // 알림 문구 7일치 (알림을 켰을 때만)
    }
    const g = GROUPS[groupOf(ctx.tab)];
    const sub = !onboarding && g ? `<div class="subtabs" role="tablist">${g.map((t) => `<button role="tab" data-act="tab" data-v="${t}" class="${t === ctx.tab ? 'on' : ''}" aria-selected="${t === ctx.tab}">${SUB_LABEL[t]}</button>`).join('')}</div>` : '';
    view.innerHTML = onboarding ? Onboard.render(ctx) : sub + VIEWS[ctx.tab].render(ctx);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<section class="card"><b>화면을 그리다 문제가 생겼어요.</b><p class="sub">기록은 안전해요. 새로고침해 주세요. (${String(e && e.message || e).replace(/</g, '&lt;')})</p></section>`;
  }
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', (b.dataset.group || b.dataset.v) === groupOf(ctx.tab)));
  if (!onboarding) window.scrollTo(0, y);
  renderSyncDot();
}

function renderSyncDot() {
  const el = document.getElementById('sync-dot');
  if (!el) return;
  const sy = window.Sync;
  const st = !sy || !sy.signedIn || !sy.signedIn() ? 'off' : sy.status;
  el.dataset.st = st;
  el.title = { off: '로그인하지 않음 — 이 기기에만 저장', synced: '동기화됨', syncing: '동기화 중', error: '동기화 오류', connecting: '연결 중', conflict: '병합함' }[st] || st;
}

/* ── 클릭·변경 위임 ── */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACTIONS[el.dataset.act];
  if (!fn) return;
  if (el.tagName === 'A') e.preventDefault();
  try { fn(ctx, el, e); } catch (err) { console.error(err); toast('처리하다 문제가 생겼어요. 다시 시도해 주세요.'); }
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-act-change]');
  if (!el) return;
  const fn = ACTIONS[el.dataset.actChange];
  if (fn) { try { fn(ctx, el, e); } catch (err) { console.error(err); toast('처리하다 문제가 생겼어요.'); } }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && sheetOpen()) closeSheet();
  if (e.key === 'Enter' && !e.isComposing && e.target && e.target.id === 'f-say') { e.preventDefault(); ACTIONS['f-say'](ctx); }
});

/* ── 캘린더: Supabase 함수가 링크를 대신 받아 오고, 해석은 기기에서 ──
 * 캘린더가 여러 개면 동시에 받아 오고, 캘린더마다 30분 캐시. 하나가 실패해도 나머지는 보여 준다. */
function readCache() {
  try { const c = JSON.parse(localStorage.getItem(ICS_CACHE) || 'null'); return c && c.v === 2 && c.items ? c.items : {}; } catch (e) { return {}; }
}
function writeCache(items) {
  try { localStorage.setItem(ICS_CACHE, JSON.stringify({ v: 2, items })); } catch (e) {}
}
const hm = (at) => { const t = new Date(at); return `${t.getMonth() + 1}/${t.getDate()} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`; };

function applyLoaded(loaded) {
  const ok = loaded.filter((l) => l.raw);
  ctx.events.loaded = loaded;
  ctx.events.list = ok.length ? expandAll(ok, addDays(ctx.today, -7), addDays(ctx.today, 28)) : null;
  ctx.events.today = ctx.events.list ? eventsOn(ctx.events.list, ctx.today) : null;
  const bad = loaded.filter((l) => l.error);
  ctx.events.status = !ok.length ? 'error' : bad.length ? 'partial' : 'ok';
  ctx.events.message = ok.length
    ? `캘린더 ${ok.length}개 불러옴${bad.length ? ` · ${bad.length}개 실패` : ''}`
    : (bad[0] && bad[0].error) || '';
  // 근무·과외 캘린더 → 「이번 주」 근무로 반영하고 운동 배치를 다시 맞춘다
  if (ok.length && ctx.state.profile.setupDone) {
    const fresh = ok.filter((l) => l.fresh).map((l) => l.cal.id);
    const weeks = syncShifts(ctx.state, ctx.events.list, fresh, ctx.today);
    weeks.forEach((ws) => { ensureWeek(ctx.state, ws); planWeek(ctx.state, ws, ctx.today > ws ? ctx.today : ws); });
    if (weeks.length) ctx.save();
  }
}

async function refreshCalendar(force) {
  const cals = calendarsOf(ctx.state.settings);
  if (!cals.length) {
    ctx.events = { loaded: [], raw: null, list: null, today: null, status: 'off', message: '' };
    try { localStorage.removeItem(ICS_CACHE); } catch (e) {}
    render(); return;
  }
  const cache = readCache();
  const fromCache = (cal) => {
    const c = cache[cal.url];
    if (!c || !c.text) return null;
    try { return { cal, raw: parseICS(c.text), at: c.at, fresh: Date.now() - c.at < 30 * 60e3 }; } catch (e) { return null; }
  };
  let loaded = cals.map((cal) => fromCache(cal) || { cal, raw: null });
  applyLoaded(loaded);
  const stale = cals.filter((cal, i) => force || !loaded[i].fresh);
  if (!stale.length) { render(); return; }
  const sy = window.Sync;
  if (!sy || !sy.aiReady || !sy.aiReady()) {
    loaded = loaded.map((l) => (l.raw ? l : { ...l, error: '로그인해야 불러올 수 있어요 (링크를 서버가 대신 받아 와요)' }));
    applyLoaded(loaded); render(); return;
  }
  ctx.events.message = '불러오는 중…'; if (force) render();
  const results = await Promise.all(stale.map(async (cal) => {
    try {
      const res = await sy.client.functions.invoke('arc-calendar', { body: { url: cal.url } });
      if (res.error) throw new Error((await errText(res)) || '캘린더 함수 호출 실패 — Supabase에 arc-calendar 함수를 배포했는지 확인해 주세요.');
      if (!res.data || !res.data.ics) throw new Error((res.data && res.data.error) || '캘린더 응답이 비어 있어요');
      const raw = parseICS(res.data.ics);
      const at = Date.now();
      cache[cal.url] = { text: res.data.ics, at };
      return { cal, raw, at, fresh: true };
    } catch (e) {
      const prev = loaded.find((l) => l.cal.id === cal.id);
      return { cal, raw: prev && prev.raw, at: prev && prev.at, fresh: false, error: (prev && prev.raw ? '최신 일정을 못 받아와 저장된 일정을 보여줘요. ' : '') + (e.message || String(e)) };
    }
  }));
  // 지금 연결된 캘린더의 캐시만 남긴다
  const keepUrls = new Set(cals.map((c) => c.url));
  Object.keys(cache).forEach((u) => { if (!keepUrls.has(u)) delete cache[u]; });
  writeCache(cache);
  loaded = loaded.map((l) => results.find((r) => r.cal.id === l.cal.id) || l);
  applyLoaded(loaded);
  if (force) toast(results.some((r) => r.error) ? '일부 캘린더를 불러오지 못했어요 — 「나」에서 확인해 주세요' : '캘린더를 불러왔어요');
  render();
}
ctx.calendarStatus = (id) => {
  const l = (ctx.events.loaded || []).find((x) => x.cal.id === id);
  if (!l) return { text: '', bad: false };
  if (l.error) return { text: l.error, bad: true };
  if (l.raw) return { text: `불러옴 · ${hm(l.at)} · 일정 ${l.raw.length}개`, bad: false };
  return { text: '', bad: false };
};
async function errText(res) {
  try { const c = res.error && res.error.context; if (c && c.json) { const b = await c.json(); return b.error || b.message; } } catch (e) {}
  return '';
}

/* ── AI 브리핑: 하루 한 번, 실패한 날은 다시 부르지 않는다 ── */
async function refreshAI() {
  const s = ctx.state, d = ctx.today;
  const cached = s.friday[d];
  if (cached && cached.text) { ctx.ai.text = cached.text; return; }
  ctx.ai.text = '';
  const sy = window.Sync;
  if (!s.settings.ai || !s.profile.setupDone || !sy || !sy.aiReady || !sy.aiReady()) return;
  if (cached && cached.failDay === d) return;
  if (ctx.ai.status === 'loading') return;
  ctx.ai.status = 'loading';
  try {
    const rep = morningReport(s, d, ctx.events.today, ctx.hour);
    const text = String(await sy.callAI(aiPrompt(rep)) || '').replace(/\s+/g, ' ').trim().slice(0, 400);
    if (text) { s.friday[d] = { text, at: new Date().toISOString() }; ctx.ai.text = text; }
  } catch (e) {
    s.friday[d] = { failDay: d, at: new Date().toISOString() };
  }
  // 오래된 문장은 정리
  Object.keys(s.friday).forEach((k) => { if (k < addDays(d, -14)) delete s.friday[k]; });
  ctx.ai.status = 'idle';
  ctx.save();
  if (ctx.tab === 'today') render();
}

/* ── 동기화가 다른 기기의 기록을 받아오면 ── */
window.reloadStateFromStorage = () => {
  try { ctx.state = normalize(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) {}
  if (!sheetOpen()) render();
};
window.toast = toast;

function startSync() {
  const sy = window.Sync;
  if (!sy) return;
  sy.on(() => {
    renderSyncDot();
    if (sy.signedIn() && sy.status === 'synced' && !startSync.after) {
      startSync.after = true;
      refreshCalendar(false).then(refreshAI);
    }
    if (ctx.tab === 'me' && !sheetOpen() && !document.activeElement?.matches('input,textarea,select')) render();
  });
  try { sy.init(); } catch (e) { console.error(e); }
}

/* 앱이 다시 보이면 날짜가 바뀌었는지 확인 */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const d = todayOf();
  if (d !== ctx.today) { ctx.ai.text = ''; render(); refreshCalendar(false).then(refreshAI); }
});

/* ── 시작 ── */
const hashTab = (location.hash || '').slice(1);
if (VIEWS[hashTab]) ctx.tab = hashTab;
{ const c = ctx.state.friday[ctx.today]; if (c && c.text) ctx.ai.text = c.text; }
render();
if (document.readyState === 'complete') startSync();
else window.addEventListener('load', startSync);
refreshCalendar(false);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    // 앱을 오래 켜 두어도 30분마다 새 버전을 확인한다
    setInterval(() => reg.update().catch(() => {}), 30 * 60e3);
  }).catch(() => {});
  // 새 서비스워커가 자리를 잡으면 = 새 버전 파일이 준비됨 → 새로 고침 안내
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || document.getElementById('upd-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'upd-bar'; bar.className = 'upd-bar';
    bar.innerHTML = '<span>새 버전이 준비됐어요</span><button class="btn primary sm">새로 고침</button>';
    bar.querySelector('button').onclick = () => location.reload();
    document.body.appendChild(bar);
  });
}
/* 버전이 바뀐 뒤 처음 열면 한 번 알려 준다 */
try {
  const seen = localStorage.getItem('arc_version');
  if (seen && seen !== VERSION) setTimeout(() => toast(`새 버전 ${VERSION}으로 업데이트됐어요`), 600);
  localStorage.setItem('arc_version', VERSION);
} catch (e) {}

window.__arc = ctx;   // 테스트·디버깅용
