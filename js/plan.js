/* ═══════════════════════════════════════════════════════════════════════
 * Winter Arc — 주간 계획과 '다시 맞추기'
 *
 * 이 앱의 중심. 원칙:
 *  1) 목표는 두 개 — 기본(나쁜 주에도 할 수 있는 양)과 도전(잘 되는 주의 양).
 *     기본만 채워도 그 주는 성공이다.
 *  2) 하루를 놓치면 '실패'가 아니라 '조정' 이벤트가 생긴다. 이유를 묻고
 *     남은 날에 다시 배치 / 이번 주 목표 낮추기 / 오늘 최소 버전 중 하나를 고른다.
 *  3) 연속 기록은 '이틀 연속 빼먹지 않기'로 센다. 하루 빠져도 끊기지 않는다.
 *  4) 다음 주 목표는 이번 주 실적으로 정한다. 실적보다 크게 올리면 말린다.
 * ═══════════════════════════════════════════════════════════════════════ */
import { addDays, diffDays, weekDays, weekStart, uid, num, clamp, day as dayOf, spanHours, toMin, dow, DOW_KO } from './core.js';
import { ARC, phaseOf } from './arc.js';
import { workoutOn, workoutDone, proteinOf } from './health.js';
import { targetsFor } from './nutrition.js';

export const METRICS = {
  workout: { name: '운동', unit: '회', min: 2 },
  protein: { name: '단백질 목표', unit: '일', min: 3 },
  checkin: { name: '저녁 체크인', unit: '일', min: 3 }
};
const TRAIN = ['chest', 'back', 'legs', 'full'];
export const isTrain = (split) => TRAIN.includes(split);

/* ── 요일 고정 루틴 ──
 * profile.weekly = [월, 화, …, 일] 각 칸은 'chest' | 'back' | 'legs' | 'rest'. null 이면 FRIDAY 자동 배치.
 * 고정해도 '안 그만두기' 규칙은 그대로다: 놓친 운동은 쉬는 날로 옮길 수 있고,
 * 목표를 낮추면 뒤쪽 요일부터 쉬는 날이 된다. 하루만 바꾸고 싶으면 「이번 주」에서 그날만 고른다. */
export const WEEKLY_SPLITS = ['chest', 'back', 'legs', 'rest'];
export function weeklyOf(state) {
  const wk = state.profile && state.profile.weekly;
  return Array.isArray(wk) && wk.length === 7 ? wk : null;
}
export const weeklyCount = (wk) => wk.filter((x) => isTrain(x)).length;

/* 요일 표를 저장하기 전에 볼 점 — 막지는 않고 알려만 준다 (휴식 없음은 막는다) */
export function weeklyCheck(state, wk, today) {
  const n = weeklyCount(wk);
  const out = { ok: n >= 2, error: '', notes: [] };
  if (n < 2) { out.error = '운동하는 요일을 2일 이상 골라 주세요'; return out; }
  if (n === 7) { out.ok = false; out.error = '쉬는 날이 하루는 있어야 해요. 회복해야 근육이 자라요'; return out; }
  for (let i = 0; i < 7; i++) {
    const a = wk[i], b = wk[(i + 1) % 7];
    if (isTrain(a) && a === b) out.notes.push(`${DOW_KO[i]}·${DOW_KO[(i + 1) % 7]} 이틀 연속 같은 부위예요. 회복할 틈(48시간쯤)을 두면 더 좋아요.`);
  }
  if (n === 6) out.notes.push('주 6일은 꽤 많아요. 힘든 주엔 「오늘 힘들어요」로 최소 버전을 써도 괜찮아요.');
  /* 앞으로 2주 근무와 겹치는 날 */
  const clash = [];
  for (let k = 0; k < 14; k++) {
    const d = addDays(today, k);
    if (d < ARC.start || d > ARC.end) continue;
    if (isTrain(wk[dow(d)]) && dayScore(state, d) <= -2.4) clash.push(d);
  }
  if (clash.length) out.notes.push(`앞으로 2주 중 ${clash.length}일은 운동 요일에 긴 근무가 있어요 (${clash.map((d) => `${+d.slice(5, 7)}/${+d.slice(8)}(${DOW_KO[dow(d)]})`).join(', ')}). 그날은 「이번 주」에서 그날만 바꾸거나 최소 버전으로 해요.`);
  return out;
}

/* 요일 표 저장 — 이번 주부터 적용. 지난날과 오늘 직접 고른 계획은 그대로 둔다 */
export function setWeekly(state, wk, today) {
  const at = new Date().toISOString();
  if (wk) {
    state.profile.weekly = wk.slice();
    state.profile.split = wk.filter((x) => isTrain(x));
    state.profile.weeklySessions = state.profile.split.length;
  } else {
    state.profile.weekly = null;
  }
  const cur = weekStart(today);
  Object.keys(state.weeks).filter((ws) => ws >= cur).forEach((ws) => {
    const w = ensureWeek(state, ws);
    Object.keys(w.manual).forEach((d) => { if (d > today) delete w.manual[d]; });
    if (wk) {
      const n = activeDays(ws).filter((d) => isTrain(wk[dow(d)])).length;
      const t = w.targets.workout;
      const next = { base: Math.max(1, Math.min(t.base, n - (n >= 3 ? 1 : 0))), stretch: n };
      if (n && (next.base !== t.base || next.stretch !== t.stretch)) {
        w.history.push({ at, metric: 'workout', from: { ...t }, to: next, why: 'weekly' });
        w.targets.workout = next;
      }
    }
    planWeek(state, ws, today > ws ? today : ws);
  });
}

/* Arc 안의 날만 계획한다. Arc 전에 미리 써 보는 주는 7일 모두 */
export function activeDays(ws) {
  const days = weekDays(ws);
  const inArc = days.filter((d) => d >= ARC.start && d <= ARC.end);
  return inArc.length || ws > ARC.end ? inArc : days;
}

function hasHistory(state, beforeWs) {
  return Object.keys(state.weeks).some((k) => k < beforeWs);
}

export function defaultTargets(state, ws) {
  const sessions = state.profile.weeklySessions;
  const prevWs = addDays(ws, -7);
  /* 시작 전 주(준비)의 목표는 Arc 첫 주로 넘기지 않는다 — 첫 주는 늘 작게 새로 */
  const prev = ws > weekStart(ARC.start) ? state.weeks[prevWs] : null;
  let t;
  if (prev && prev.review && prev.review.next) t = JSON.parse(JSON.stringify(prev.review.next));
  else if (prev && prev.targets) t = JSON.parse(JSON.stringify(prev.targets));
  else {
    /* 첫 주는 작게 — 초반에 크게 벌리면 지친다 */
    t = {
      workout: { base: Math.max(2, sessions - 1), stretch: sessions },
      protein: { base: 4, stretch: 6 },
      checkin: { base: 5, stretch: 7 }
    };
  }
  const n = activeDays(ws).length;
  if (n < 7) {
    Object.keys(t).forEach((k) => {
      t[k].stretch = Math.min(t[k].stretch, n);
      t[k].base = Math.min(t[k].base, Math.max(1, Math.round((t[k].base * n) / 7)), t[k].stretch);
    });
  }
  return t;
}

/* Arc 시작일이 바뀐 뒤 처음 열 때 한 번 — 이미 만들어진 첫 주를 새 시작일 기준으로 다시 잡는다.
 * 직접 바꾼 목표(기록 있음)나 끝낸 회고는 건드리지 않는다. 운동·식단 기록은 그대로다. */
export function realignArc(state, today) {
  if (state.settings.arcStart === ARC.start) return false;
  const w1 = weekStart(ARC.start);
  const w = state.weeks[w1];
  if (w && !(w.history || []).length && !w.review) {
    w.targets = defaultTargets(state, w1);
    planWeek(state, w1, today > w1 ? today : w1);
  }
  state.settings.arcStart = ARC.start;
  return true;
}

export function ensureWeek(state, ws) {
  if (!state.weeks[ws]) {
    state.weeks[ws] = { targets: defaultTargets(state, ws), plan: {}, manual: {}, history: [], created: new Date().toISOString() };
    planWeek(state, ws, activeDays(ws)[0] || ws);
  }
  const w = state.weeks[ws];
  w.plan = w.plan || {}; w.manual = w.manual || {}; w.history = w.history || [];
  if (!w.targets) w.targets = defaultTargets(state, ws);
  return w;
}

/* ── 근무 일정 ── */
export function shiftsOn(state, date) {
  return state.shifts.filter((s) => s.date === date).sort((a, b) => (toMin(a.start) ?? 0) - (toMin(b.start) ?? 0));
}

/* 그날 운동하기 좋은 정도. 높을수록 좋다 */
export function dayScore(state, date) {
  let s = 0;
  shiftsOn(state, date).forEach((sh) => {
    const h = spanHours(sh.start, sh.end);
    if (sh.kind === 'tutor') { s -= 0.5; return; }
    const st = toMin(sh.start);
    const evening = st != null && st >= 15 * 60;
    s -= evening && h <= 6 ? 0.4 : h * 0.4;      // 저녁 근무면 낮에 운동할 시간이 있다 (일요일 휴식보다 낫다)
  });
  const d = dow(date);
  if (d === 6) s -= 0.6;                          // 일요일 — 쉬고 자유식
  if (d === 5) s -= 0.1;
  return s;
}

/* 이번 주 남은 날에 운동을 배치한다. fromDate 이전 날과 직접 고른 날은 건드리지 않는다 */
export function planWeek(state, ws, fromDate) {
  const w = state.weeks[ws];
  if (!w) return;
  const days = activeDays(ws);
  const seq = state.profile.split.slice();
  while (seq.length < state.profile.weeklySessions) seq.push(...state.profile.split);
  const want = Math.min(w.targets.workout.stretch, state.profile.weeklySessions);

  // 이미 끝낸 운동·직접 고정한 날은 그 분할을 순서에서 뺀다
  const remaining = seq.slice(0, Math.max(want, 0));
  const take = (split) => { const i = remaining.indexOf(split); if (i >= 0) remaining.splice(i, 1); else remaining.shift(); };
  let placed = 0;
  days.forEach((d) => {
    const wo = workoutOn(state, d);
    if (workoutDone(wo)) {
      take(wo.split); placed++;
      if (d >= fromDate && !w.manual[d]) w.plan[d] = wo.split || 'full';
    } else if (d >= fromDate && w.manual[d] && isTrain(w.plan[d])) {
      take(w.plan[d]); placed++;
    }
  });

  const open = days.filter((d) => d >= fromDate && !w.manual[d] && !workoutDone(workoutOn(state, d)));
  const wk = weeklyOf(state);
  if (wk) {
    /* 요일 고정: 그 요일의 부위를 먼저 넣고, 남은 몫(놓친 운동)은 쉬는 날 중 좋은 날로 */
    const set = {};
    open.forEach((d) => {
      const t = wk[dow(d)];
      const i = isTrain(t) ? remaining.indexOf(t) : -1;
      if (i >= 0) { set[d] = t; remaining.splice(i, 1); }
    });
    const free = open.filter((d) => !set[d])
      .map((d) => ({ d, fixed: isTrain(wk[dow(d)]) ? 1 : 0, s: dayScore(state, d) }))
      .sort((a, b) => b.fixed - a.fixed || b.s - a.s || (a.d < b.d ? -1 : 1));
    const extra = free.slice(0, Math.min(remaining.length, free.length)).map((x) => x.d).sort();
    extra.forEach((d, i) => { set[d] = remaining[i]; });
    open.forEach((d) => { w.plan[d] = set[d] || 'rest'; });
    const got = Object.keys(set).length;
    return { placed: placed + got, want, short: want - placed - got };
  }
  const n = Math.max(0, Math.min(remaining.length, open.length));
  const chosen = open.map((d) => ({ d, s: dayScore(state, d) }))
    .sort((a, b) => b.s - a.s || (a.d < b.d ? -1 : 1))
    .slice(0, n).map((x) => x.d).sort();
  open.forEach((d) => { w.plan[d] = 'rest'; });
  chosen.forEach((d, i) => { w.plan[d] = remaining[i]; });
  return { placed: placed + chosen.length, want, short: want - placed - chosen.length };
}

/* ── 하루·한 주 상태 ── */
export function proteinTarget(state, date) {
  const t = targetsFor(state, date);
  return t ? t.protein : (num(state.profile.proteinTarget) || 140);
}
export const proteinHit = (state, date) => proteinOf(state.days[date]) >= proteinTarget(state, date) * 0.9;
export const checkedIn = (state, date) => !!(state.days[date] && state.days[date].checkin);

export function dayStatus(state, ws, date, today) {
  const w = state.weeks[ws] || { plan: {} };
  const plan = w.plan[date];
  const wo = workoutOn(state, date);
  if (!activeDays(ws).includes(date)) return 'off';
  if (workoutDone(wo)) return wo.minimal ? 'minimal' : 'done';
  if (date === today) return isTrain(plan) ? 'today' : 'rest';
  if (date > today) return isTrain(plan) ? 'upcoming' : 'rest';
  return isTrain(plan) ? 'missed' : 'rest';
}

export function weekProgress(state, ws, today) {
  const w = ensureWeek(state, ws);
  const days = activeDays(ws);
  const upto = days.filter((d) => d <= today);
  const counts = {
    workout: days.filter((d) => workoutDone(workoutOn(state, d))).length,
    protein: upto.filter((d) => proteinHit(state, d)).length,
    checkin: upto.filter((d) => checkedIn(state, d)).length
  };
  const left = days.filter((d) => d >= today).length;
  const res = {};
  Object.keys(METRICS).forEach((k) => {
    const t = w.targets[k], c = counts[k];
    res[k] = {
      done: c, base: t.base, stretch: t.stretch,
      level: c >= t.stretch ? 'stretch' : c >= t.base ? 'base' : 'below',
      reachable: c + left >= t.base
    };
  });
  return { metrics: res, days: days.map((d) => ({ date: d, plan: w.plan[d] || 'rest', status: dayStatus(state, ws, d, today) })), left };
}

/* ── 놓친 날 ── */
export function missedDays(state, today) {
  const ws = weekStart(today);
  const w = state.weeks[ws];
  if (!w) return [];
  const acked = new Set(state.resets.map((r) => r.day));
  /* 시작 전(준비) 날은 놓쳐도 묻지 않는다 */
  return activeDays(ws).filter((d) => d >= ARC.start && d < today && isTrain(w.plan[d]) && !workoutDone(workoutOn(state, d)) && !acked.has(d));
}

export const REASONS = [
  { id: 'time', label: '시간이 없었어', emoji: '⏱' },
  { id: 'tired', label: '너무 피곤했어', emoji: '🔋' },
  { id: 'mood', label: '의욕이 안 났어', emoji: '🌫' },
  { id: 'schedule', label: '일정이 바뀌었어', emoji: '📅' },
  { id: 'sick', label: '몸이 안 좋았어', emoji: '🤒' },
  { id: 'forgot', label: '깜빡했어', emoji: '💭' }
];

/* 남은 날(오늘 포함) 중 아직 운동 안 한 날 */
function capacity(state, ws, today) {
  return activeDays(ws).filter((d) => d >= today && !workoutDone(workoutOn(state, d))).length;
}

export function recoveryOptions(state, today, reason) {
  const ws = weekStart(today);
  const w = ensureWeek(state, ws);
  const prog = weekProgress(state, ws, today);
  const done = prog.metrics.workout.done;
  const cap = capacity(state, ws, today);
  const t = w.targets.workout;
  const todayDone = workoutDone(workoutOn(state, today));
  const twoInRow = missedDays(state, today).length >= 2 || (missedDays(state, today).length === 1 && chain(state, today).yesterdayEmpty && chain(state, today).dayBeforeEmpty);

  const opts = [];
  const reach = Math.min(t.stretch, done + cap);
  opts.push({
    id: 'shift', title: '남은 날에 다시 배치',
    desc: reach >= t.stretch
      ? (t.stretch - done >= 3 && cap <= t.stretch - done
        ? `${t.stretch}회를 채우려면 남은 ${cap}일을 쉬는 날 없이 운동해야 해요 — 무리하지 않는 쪽을 권해요`
        : `이번 주 ${t.stretch}회 그대로 갈 수 있어요`)
      : `남은 날로는 최대 ${reach}회예요${reach >= t.base ? ' — 기본 목표는 지켜요' : ''}`,
    feasible: cap > 0
  });
  const newStretch = Math.max(t.base, t.stretch - 1);
  const newBase = done + cap < t.base ? Math.max(1, Math.min(t.base, done + cap)) : t.base;
  opts.push({
    id: 'lower', title: '이번 주 목표 낮추기',
    desc: `도전 ${t.stretch}→${newStretch}회${newBase !== t.base ? `, 기본 ${t.base}→${newBase}회` : ''} · 다음 주에 다시 올리면 돼요`,
    feasible: newStretch !== t.stretch || newBase !== t.base,
    newTargets: { base: newBase, stretch: Math.max(newBase, newStretch) }
  });
  opts.push({
    id: 'minimal', title: '오늘 최소 버전 (20분)',
    desc: '3종목 × 2세트. 시작만 해도 기록이 이어져요',
    feasible: !todayDone
  });

  let rec;
  if (reason === 'sick') rec = 'lower';
  else if (twoInRow) rec = !todayDone ? 'minimal' : 'lower';
  else if (reason === 'tired') rec = 'lower';
  else if (reason === 'mood') rec = !todayDone ? 'minimal' : 'shift';
  else if (reason === 'time') rec = reach >= t.stretch ? 'shift' : (!todayDone ? 'minimal' : 'lower');
  else rec = cap > 0 ? 'shift' : 'lower';
  if (!opts.find((o) => o.id === rec && o.feasible)) rec = (opts.find((o) => o.feasible) || opts[0]).id;
  opts.forEach((o) => { o.recommended = o.id === rec; });
  return { options: opts, recommended: rec, twoInRow, done, cap, targets: { ...t } };
}

export function applyRecovery(state, today, missed, reason, choice) {
  const ws = weekStart(today);
  const w = ensureWeek(state, ws);
  const info = recoveryOptions(state, today, reason);
  const at = new Date().toISOString();
  missed.forEach((d) => state.resets.push({ id: uid(), date: today, day: d, reason, choice, at }));
  if (choice === 'lower') {
    const o = info.options.find((x) => x.id === 'lower');
    w.history.push({ at, metric: 'workout', from: { ...w.targets.workout }, to: { ...o.newTargets }, why: reason });
    w.targets.workout = { ...o.newTargets };
    planWeek(state, ws, today);
  } else if (choice === 'minimal') {
    w.plan[today] = 'full'; w.manual[today] = true;
    if (info.twoInRow) {
      /* 이틀 비운 뒤엔 남은 날을 꽉 채우지 않도록 도전 목표를 한 칸 내린다 */
      const cur = w.targets.workout;
      const next = { base: cur.base, stretch: Math.max(cur.base, cur.stretch - 1) };
      if (next.stretch !== cur.stretch) {
        w.history.push({ at, metric: 'workout', from: { ...cur }, to: { ...next }, why: reason });
        w.targets.workout = next;
      }
    }
    planWeek(state, ws, today);   // 오늘은 manual이라 그대로, 오늘 몫까지 세고 나머지 배치
  } else if (choice === 'shift') {
    planWeek(state, ws, today);
  }
  return info;
}

/* '오늘 힘들어요' — 놓치기 전에 미리 최소 버전으로 */
export function makeMinimal(state, today) {
  const ws = weekStart(today);
  const w = ensureWeek(state, ws);
  const rec = dayOf(state, today);
  rec.hard = true;
  if (isTrain(w.plan[today]) && !workoutDone(workoutOn(state, today))) {
    w.plan[today] = 'full'; w.manual[today] = true;
    planWeek(state, ws, today);   // 오늘은 manual이라 그대로, 오늘 몫까지 세고 나머지 배치
  }
}

/* ── 연속 기록: 이틀 연속 빈 날이 나오기 전까지 ── */
export function activeDay(state, date) {
  const d = state.days[date];
  return workoutDone(workoutOn(state, date)) || !!(d && (d.checkin || (d.meals && d.meals.length)));
}

export function firstDataDate(state) {
  const ds = [
    ...Object.keys(state.days).filter((k) => activeDay(state, k)),
    ...state.workouts.filter(workoutDone).map((w) => w.date)
  ].sort();
  return ds[0] || null;
}

export function chain(state, today) {
  const first = firstDataDate(state);
  const yesterdayEmpty = !activeDay(state, addDays(today, -1));
  const dayBeforeEmpty = !activeDay(state, addDays(today, -2));
  if (!first || first > today) return { days: 0, yesterdayEmpty, dayBeforeEmpty, atRisk: false, started: !!first };
  let start = first;
  for (let d = addDays(today, -1); addDays(d, -1) >= first; d = addDays(d, -1)) {
    if (!activeDay(state, d) && !activeDay(state, addDays(d, -1))) { start = addDays(d, 1); break; }
  }
  const len = diffDays(start, today) + (activeDay(state, today) ? 1 : 0);
  return {
    days: Math.max(0, len), start, yesterdayEmpty, dayBeforeEmpty, started: true,
    atRisk: yesterdayEmpty && !activeDay(state, today) && addDays(today, -1) >= first
  };
}

/* ── 주간 회고 ── */
export const EXPERIMENTS = {
  time: '근무가 있는 날엔 출근 전 40분, 안 되면 최소 버전으로 대체한다',
  tired: '잠이 7시간 미만인 다음 날은 최소 버전으로 시작한다',
  mood: "가기 싫은 날엔 '헬스장 도착까지만' 약속한다 — 도착하면 그다음은 그때 정한다",
  schedule: '일요일 밤 10분, 다음 주 근무·과외를 먼저 입력한다',
  sick: '아픈 날은 쉬는 게 계획이다 — 회복 후 첫 운동은 최소 버전으로',
  forgot: '전날 밤 운동 가방을 현관에 두고, 오전 알림을 확인한다',
  none: '잘 되는 방식은 바꾸지 않는다 — 이번 주 그대로'
};

export function reviewWeek(state, ws) {
  const w = ensureWeek(state, ws);
  const end = addDays(ws, 6);
  const prog = weekProgress(state, ws, addDays(end, 1));
  const prevW = state.weeks[addDays(ws, -7)];
  const prevProg = prevW ? weekProgress(state, addDays(ws, -7), ws) : null;
  const next = {};
  const notes = [];
  Object.entries(prog.metrics).forEach(([k, m]) => {
    const meta = METRICS[k];
    const maxS = k === 'workout' ? state.profile.weeklySessions : 7;
    let base = m.base, stretch = Math.min(Math.max(m.stretch, base), maxS);
    if (m.level === 'stretch' && prevProg && prevProg.metrics[k].level === 'stretch') {
      base = Math.min(base + 1, stretch);
      if (base !== m.base) notes.push(`${meta.name}: 2주 연속 도전 목표 달성 → 기본 ${m.base}→${base}`);
    } else if (m.level === 'below') {
      base = Math.max(meta.min, Math.min(m.base - 1, m.done + 1));
      if (m.done <= m.base - 2) stretch = Math.max(base, stretch - 1);
      notes.push(`${meta.name}: 기본 목표 미달 → 기본 ${m.base}→${base}로 줄여서 다시`);
    }
    // 다음 주가 Arc 를 벗어나 짧으면 defaultTargets 가 다시 줄인다
    next[k] = { base: clamp(base, 1, maxS), stretch: clamp(stretch, base, maxS) };
  });
  const hits = Object.values(prog.metrics).filter((m) => m.level !== 'below').length;
  const reasons = state.resets.filter((r) => r.day >= ws && r.day <= end).map((r) => r.reason);
  const freq = {};
  reasons.forEach((r) => { freq[r] = (freq[r] || 0) + 1; });
  const blocker = Object.keys(freq).sort((a, b) => freq[b] - freq[a])[0] || 'none';
  const verdict = hits === 3 ? 'strong' : hits === 2 ? 'steady' : hits === 1 ? 'adjust' : 'reset';
  return { ws, metrics: prog.metrics, hits, verdict, blocker, experiment: EXPERIMENTS[blocker], next, notes, resets: reasons.length };
}

export function saveReview(state, ws, review, experiment) {
  const w = ensureWeek(state, ws);
  w.review = { at: new Date().toISOString(), hits: review.hits, verdict: review.verdict, blocker: review.blocker, experiment: experiment || review.experiment, next: review.next };
}

/* 회고를 안 한 지난주 — 월요일 이후 처음 열 때 묻는다 */
export function pendingReview(state, today) {
  const prev = addDays(weekStart(today), -7);
  const w = state.weeks[prev];
  if (w && w.review) return null;
  if (addDays(prev, 6) < ARC.start) return null;
  // 그 주 화면을 안 열었어도 기록이 있으면 회고할 거리가 있다
  if (!w && !activeDays(prev).some((d) => activeDay(state, d))) return null;
  return prev;
}

/* 목표를 직접 올릴 때 — 실적보다 크게 올리면 말린다 */
export function overreach(state, ws, metric, newBase) {
  const prevWs = addDays(ws, -7);
  const hasPast = state.workouts.some((w) => w.date < ws && workoutDone(w)) || Object.keys(state.days).some((d) => d < ws);
  if (!hasPast) {
    const sessions = state.profile.weeklySessions;
    if (metric === 'workout' && newBase >= sessions) return '첫 주부터 기본 목표를 최대치로 잡으면 한 번만 삐끗해도 실패가 돼요. 기본은 한 단계 낮게 두는 걸 권해요.';
    return null;
  }
  // 지난주 실적 — 그 주 화면을 안 열었어도 기록으로 센다
  const days = activeDays(prevWs);
  const done = metric === 'workout' ? days.filter((d) => workoutDone(workoutOn(state, d))).length
    : metric === 'protein' ? days.filter((d) => proteinHit(state, d)).length
      : days.filter((d) => checkedIn(state, d)).length;
  if (newBase > done + 1) return `지난주 실적은 ${done}${METRICS[metric].unit}이에요. 기본 목표는 '컨디션 나쁜 주에도 되는 양' — ${done + 1}${METRICS[metric].unit} 이하를 권해요.`;
  return null;
}

export function setTargets(state, ws, metric, base, stretch, why) {
  const w = ensureWeek(state, ws);
  const maxS = 7;
  const nb = clamp(Math.round(base), 1, maxS), ns = clamp(Math.round(stretch), nb, maxS);
  w.history.push({ at: new Date().toISOString(), metric, from: { ...w.targets[metric] }, to: { base: nb, stretch: ns }, why: why || 'manual' });
  w.targets[metric] = { base: nb, stretch: ns };
}
