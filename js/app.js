/* ═══════════════════════════════════════════════════════════════════════
 * Winter Arc by FRIDAY — 앱 시작점
 * 화면 전환, 클릭 위임, 캘린더·AI 불러오기, 동기화 연결.
 * ═══════════════════════════════════════════════════════════════════════ */
import { loadState, saveState, normalize, today as todayOf, hourNow, addDays, weekStart, KEY } from './core.js';
import { ensureWeek } from './plan.js';
import { parseICS, eventsBetween, eventsOn } from './ics.js';
import { morningReport, aiPrompt } from './coach.js';
import { closeSheet, sheetOpen, toast } from './ui.js';
import * as Today from './views/today.js';
import * as Train from './views/train.js';
import * as Food from './views/food.js';
import * as Week from './views/week.js';
import * as Me from './views/me.js';
import * as Onboard from './views/onboard.js';

const VIEWS = { today: Today, train: Train, food: Food, week: Week, me: Me };
const ICS_CACHE = 'arc_ics_cache';
const ACTIONS = {
  ...Today.actions, ...Train.actions, ...Food.actions, ...Week.actions, ...Me.actions, ...Onboard.actions,
  'sheet-close': () => closeSheet(),
  tab: (ctx, el) => ctx.go(el.dataset.v)
};

const ctx = {
  state: loadState(),
  tab: 'today',
  today: todayOf(),
  hour: hourNow(),
  events: { raw: null, list: null, today: null, status: 'off', message: '' },
  ai: { text: '', status: 'idle' },
  trainDate: null, weekView: null, trainSplit: null, onboard: null,

  save() { saveState(this.state); },
  replaceState(s) { this.state = s; this.save(); this.render(); },
  go(tab, opts = {}) {
    if (!VIEWS[tab]) tab = 'today';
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
    }
    view.innerHTML = onboarding ? Onboard.render(ctx) : VIEWS[ctx.tab].render(ctx);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<section class="card"><b>화면을 그리다 문제가 생겼어요.</b><p class="sub">기록은 안전해요. 새로고침해 주세요. (${String(e && e.message || e).replace(/</g, '&lt;')})</p></section>`;
  }
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.v === ctx.tab));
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
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetOpen()) closeSheet(); });

/* ── 캘린더: Supabase 함수가 링크를 대신 받아 오고, 해석은 기기에서 ── */
function applyIcs(text, at) {
  try {
    const raw = parseICS(text);
    ctx.events.raw = raw;
    ctx.events.list = eventsBetween(raw, addDays(ctx.today, -7), addDays(ctx.today, 21));
    ctx.events.today = eventsOn(ctx.events.list, ctx.today);
    ctx.events.status = 'ok';
    const t = new Date(at);
    ctx.events.message = `불러옴 · ${t.getMonth() + 1}/${t.getDate()} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')} · 일정 ${raw.length}개`;
  } catch (e) {
    ctx.events.status = 'error'; ctx.events.message = '캘린더를 해석하지 못했어요.';
  }
}

async function refreshCalendar(force) {
  const url = ctx.state.settings.icsUrl;
  if (!url) {
    ctx.events = { raw: null, list: null, today: null, status: 'off', message: '' };
    try { localStorage.removeItem(ICS_CACHE); } catch (e) {}
    render(); return;
  }
  let cache = null;
  try { cache = JSON.parse(localStorage.getItem(ICS_CACHE) || 'null'); } catch (e) {}
  if (cache && cache.url === url && cache.text) {
    applyIcs(cache.text, cache.at);
    if (!force && Date.now() - cache.at < 30 * 60e3) { render(); return; }
  }
  const sy = window.Sync;
  if (!sy || !sy.aiReady || !sy.aiReady()) {
    if (!ctx.events.raw) { ctx.events.status = 'error'; ctx.events.message = '캘린더는 로그인해야 불러올 수 있어요 (링크를 서버가 대신 받아 와요).'; }
    render(); return;
  }
  ctx.events.message = '불러오는 중…'; if (force) render();
  try {
    const res = await sy.client.functions.invoke('arc-calendar', { body: { url } });
    if (res.error) throw new Error((await errText(res)) || '캘린더 함수 호출 실패 — Supabase에 arc-calendar 함수를 배포했는지 확인해 주세요.');
    if (!res.data || !res.data.ics) throw new Error((res.data && res.data.error) || '캘린더 응답이 비어 있어요');
    const at = Date.now();
    try { localStorage.setItem(ICS_CACHE, JSON.stringify({ url, text: res.data.ics, at })); } catch (e) {}
    applyIcs(res.data.ics, at);
    if (force) toast('캘린더를 불러왔어요');
  } catch (e) {
    ctx.events.status = 'error';
    ctx.events.message = (ctx.events.raw ? '최신 일정을 못 받아와 저장된 일정을 보여줘요. ' : '') + (e.message || String(e));
  }
  render();
}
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
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

window.__arc = ctx;   // 테스트·디버깅용
