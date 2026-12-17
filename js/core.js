/* ═══════════════════════════════════════════════════════════════════════
 * Winter Arc — 공통: 날짜, 저장소, 상태 모양
 *
 * 날짜는 전부 'YYYY-MM-DD' 문자열로 다룬다. 시간대는 기기 시간(한국)을 따른다.
 * 하루의 경계는 새벽 4시다 — 밤 근무가 자정을 넘겨 끝나도 그날 기록은 그날에 붙는다.
 * ═══════════════════════════════════════════════════════════════════════ */

export const KEY = 'arc_v1';
export const DAY_START_HOUR = 4;

/* 테스트가 시각을 고정할 수 있게 한 곳에서만 '지금'을 읽는다 */
export function now() {
  const o = globalThis.__ARC_NOW;
  return o ? new Date(o) : new Date();
}

export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function isYmd(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
}

/* 정오로 만든다 — 날짜 산술이 시간대·서머타임에 흔들리지 않게 */
export function parseYmd(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12);
}
export function addDays(s, n) { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
export function diffDays(a, b) { return Math.round((parseYmd(b) - parseYmd(a)) / 864e5); }

/* 논리적 '오늘' — 새벽 4시 전이면 어제 */
export function today() {
  const d = now();
  if (d.getHours() < DAY_START_HOUR) d.setDate(d.getDate() - 1);
  return ymd(d);
}
export function hourNow() { return now().getHours(); }

/* 월=0 … 일=6 */
export function dow(s) { return (parseYmd(s).getDay() + 6) % 7; }
export function weekStart(s) { return addDays(s, -dow(s)); }
export function weekDays(ws) { return Array.from({ length: 7 }, (_, i) => addDays(ws, i)); }

export const DOW_KO = ['월', '화', '수', '목', '금', '토', '일'];
export function fmtMD(s) { const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}`; }
export function fmtFull(s) { const d = parseYmd(s); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW_KO[dow(s)]})`; }

/* "18:30" → 분 */
export function toMin(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return null;
  const h = +m[1], mi = +m[2];
  if (h > 29 || mi > 59) return null;
  return h * 60 + mi;
}
/* 근무 시간(시간 단위). 끝이 시작보다 이르면 자정을 넘긴 것으로 본다 */
export function spanHours(start, end) {
  const a = toMin(start), b = toMin(end);
  if (a == null || b == null) return 0;
  let d = b - a; if (d <= 0) d += 24 * 60;
  return Math.round(d / 6) / 10;
}

export const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const num = (v, def = null) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : def;
};
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const round1 = (v) => Math.round(v * 10) / 10;

/* ───────────────────────── 상태 ───────────────────────── */

export function defaultState() {
  return {
    v: 1,
    profile: {
      setupDone: false,
      name: '보스',
      birthYear: null, sex: 'M', heightCm: null,
      weeklySessions: 5,
      split: ['chest', 'back', 'legs', 'chest', 'back'],
      weekly: null,                       // 요일 고정 [월..일] 'chest'|'back'|'legs'|'rest' — 비우면 FRIDAY 자동 배치
      proteinTarget: null,                // 비우면 체중으로 계산
      ptLeft: 0                           // 남은 PT 회차
    },
    settings: {
      icsUrl: '',                         // (예전 버전) 하나짜리 링크 — calendars 로 옮긴다
      calendars: [],                      // {id,name,url,role:'work'|'tutor'|'auto'|'info'}
      icsHidden: [],                      // 직접 지운 캘린더 근무 (다시 넣지 않음)
      routines: null,                     // 분할별 루틴 — 비우면 기본 루틴
      ai: true,
      shiftWords: ['알바', '근무', '과외'],
      tutorWords: ['과외'],
      foods: null                         // 비우면 기본 단백질 블록
    },
    inbody: [],                           // {id,date,weight,smm,fatPct}
    weights: [],                          // {id,date,kg}  — 아침 체중(선택)
    workouts: [],                         // {id,date,split,pt,minimal,sets:[{ex,w,r,rpe}],cardio,abs,note}
    shifts: [],                           // {id,date,kind:'work'|'tutor',start,end,label}
    resets: [],                           // {id,date,day,reason,choice,at}
    weeks: {},                            // 'YYYY-MM-DD'(월요일) → {targets,plan,review,raisedWarn}
    days: {},                             // 'YYYY-MM-DD' → {checkin,meals,sleep,hard}
    friday: {},                           // 'YYYY-MM-DD' → {text,at,src}  — AI 문장 캐시(기기별)
    nutriPlans: [],                       // FRIDAY와 합의한 기간별 식단 목표 {id,from,to,label,kcal,protein,fat,carbs,why,src,at}
    chat: [],                             // FRIDAY 대화 {id,topic:'food'|'money',role:'me'|'fri',text,at,proposal?}
    money: {},                            // 급여 설정·저축 목표 (money.js moneyOf 가 기본값을 채움)
    aiCache: {},                          // 'food:YYYY-MM-DD' 같은 키 → {text,sig,at}  — AI 검토 결과
    mindTests: [],                        // 2주 자가점검 {id,date,kind:'phq9'|'gad7',items:[0-3],score,at}
    mindActions: [],                      // FRIDAY와 정한 작은 행동 {id,date,text,min,kind,why,done,at}
    pushPlan: {}                          // 알림 문구 7일치 (push.js) — 서버 arc-push 가 읽어서 보낸다
  };
}

const arr = (x) => (Array.isArray(x) ? x : []);
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});

/* 저장소에서 읽은 값이 옛 버전이거나 깨져 있어도 앱이 죽지 않게 모양을 맞춘다 */
export function normalize(raw) {
  const d = defaultState();
  const s = obj(raw);
  const out = { ...d, ...s };
  out.profile = { ...d.profile, ...obj(s.profile) };
  out.settings = { ...d.settings, ...obj(s.settings) };
  if (!Array.isArray(out.profile.split) || !out.profile.split.length) out.profile.split = d.profile.split.slice();
  out.profile.weeklySessions = clamp(Math.round(num(out.profile.weeklySessions, 5)), 2, 7);
  {
    const wk = out.profile.weekly;
    const okWk = Array.isArray(wk) && wk.length === 7 && wk.every((x) => ['chest', 'back', 'legs', 'rest'].includes(x)) && wk.filter((x) => x !== 'rest').length >= 2;
    out.profile.weekly = okWk ? wk.slice() : null;
  }
  if (!Array.isArray(out.settings.shiftWords)) out.settings.shiftWords = d.settings.shiftWords.slice();
  if (!Array.isArray(out.settings.tutorWords)) out.settings.tutorWords = d.settings.tutorWords.slice();
  if (!Array.isArray(out.settings.calendars)) out.settings.calendars = [];
  out.chat = arr(s.chat).filter((m) => m && typeof m === 'object' && typeof m.text === 'string' && m.topic).map((m) => (m.id ? m : { ...m, id: uid() }));
  out.nutriPlans = arr(s.nutriPlans).filter((p) => p && isYmd(p.from) && isYmd(p.to) && num(p.kcal) > 0).map((p) => (p.id ? p : { ...p, id: uid() }));
  out.money = obj(s.money);
  out.aiCache = obj(s.aiCache);
  out.pushPlan = obj(s.pushPlan);
  out.mindTests = arr(s.mindTests).filter((t) => t && isYmd(t.date) && (t.kind === 'phq9' || t.kind === 'gad7') && Number.isFinite(+t.score)).map((t) => (t.id ? t : { ...t, id: uid() }));
  out.mindActions = arr(s.mindActions).filter((a) => a && isYmd(a.date) && typeof a.text === 'string' && a.text).map((a) => (a.id ? a : { ...a, id: uid() }));
  if (!Array.isArray(out.settings.icsHidden)) out.settings.icsHidden = [];
  if (out.settings.icsUrl && !out.settings.calendars.length) {
    out.settings.calendars = [{ id: 'cal-legacy', name: '캘린더', url: String(out.settings.icsUrl), role: 'auto' }];
  }
  out.settings.icsUrl = '';
  const r = out.settings.routines;
  out.settings.routines = r && typeof r === 'object' && !Array.isArray(r) ? r : null;

  const withId = (list, need) => arr(list)
    .filter((x) => x && typeof x === 'object' && (!need || isYmd(x[need])))
    .map((x) => (x.id ? x : { ...x, id: uid() }));
  out.inbody = withId(s.inbody, 'date');
  out.weights = withId(s.weights, 'date').filter((w) => num(w.kg) != null);
  out.workouts = withId(s.workouts, 'date').map((w) => ({ ...w, sets: arr(w.sets).filter((x) => x && x.ex) }));
  out.shifts = withId(s.shifts, 'date');
  out.resets = withId(s.resets, 'date');

  out.weeks = {};
  Object.entries(obj(s.weeks)).forEach(([k, v]) => { if (isYmd(k) && v && typeof v === 'object') out.weeks[k] = v; });
  out.days = {};
  Object.entries(obj(s.days)).forEach(([k, v]) => {
    if (!isYmd(k) || !v || typeof v !== 'object') return;
    out.days[k] = { ...v, meals: arr(v.meals).filter((m) => m && typeof m === 'object') };
  });
  out.friday = obj(s.friday);
  return out;
}

export function loadState() {
  try { return normalize(JSON.parse(localStorage.getItem(KEY) || 'null')); }
  catch (e) { return defaultState(); }
}

export function saveState(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { return false; }
  try { if (globalThis.Sync && globalThis.Sync.markDirty) globalThis.Sync.markDirty(); } catch (e) {}
  return true;
}

export function day(state, date) {
  if (!state.days[date]) state.days[date] = { meals: [] };
  if (!Array.isArray(state.days[date].meals)) state.days[date].meals = [];
  return state.days[date];
}
