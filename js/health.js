/* ═══════════════════════════════════════════════════════════════════════
 * Winter Arc — 헬스 계산
 *
 * 근거
 *  · 기초대사량: Mifflin–St Jeor (Am J Clin Nutr, 1990)
 *  · 감량 속도: 주당 체중의 0.5~1.0% (Helms, Aragon & Fitschen, JISSN 2014)
 *  · 단백질: 감량기 제지방 1kg당 2.3~3.1g (Helms 외, 2014) — 앱 기본값은 체중×2.0g
 *  · 추정 1RM: Epley (1985)
 * 숫자는 모두 '추정'이다. 실제 변화(체중 추세·인바디)를 보고 2주마다 조정한다.
 * ═══════════════════════════════════════════════════════════════════════ */
import { num, round1, now, addDays } from './core.js';

export const ACTIVITY = 1.55;           // 주 5회 근력 + 유산소 + 서서 하는 알바
export const CUT_KCAL = 500;

export function ageOf(profile, ref = now()) {
  const y = num(profile.birthYear);
  return y ? ref.getFullYear() - y : null;     // 출생 연도만 받으므로 ±1세 오차
}

export function latestBody(state) {
  const ib = [...state.inbody].sort((a, b) => (a.date < b.date ? -1 : 1));
  const last = ib[ib.length - 1] || null;
  const ws = [...state.weights].sort((a, b) => (a.date < b.date ? -1 : 1));
  const lastW = ws[ws.length - 1] || null;
  let weight = last ? num(last.weight) : null;
  if (lastW && (!last || lastW.date >= last.date)) weight = num(lastW.kg);
  return { inbody: last, weight, fatPct: last ? num(last.fatPct) : null, smm: last ? num(last.smm) : null };
}

export function bmr(profile, weight) {
  const h = num(profile.heightCm), a = ageOf(profile), w = num(weight);
  if (!h || !a || !w) return null;
  return Math.round(10 * w + 6.25 * h - 5 * a + (profile.sex === 'F' ? -161 : 5));
}

/* 단계별 목표. diet: 'maint' | 'cut' */
export function targets(state, phase) {
  const body = latestBody(state);
  const b = bmr(state.profile, body.weight);
  if (!b) return null;
  const maint = Math.round((b * ACTIVITY) / 10) * 10;
  const cut = !!(phase && phase.diet === 'cut');
  const kcal = cut ? maint - CUT_KCAL : maint;
  const protein = num(state.profile.proteinTarget) || Math.ceil(body.weight * 2.0 / 5) * 5;
  const fat = Math.ceil(body.weight * 0.8 / 5) * 5;
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4 / 5) * 5);
  return { bmr: b, maint, kcal, cut, protein, fat, carbs, weight: body.weight };
}

/* 체지방 목표 경로 — 제지방을 지킨다고 가정했을 때의 목표 체중 */
export function fatGoal(state, goalPct = 12) {
  const body = latestBody(state);
  if (!body.weight || !body.fatPct) return null;
  const ffm = body.weight * (1 - body.fatPct / 100);
  const goalW = ffm / (1 - goalPct / 100);
  return { ffm: round1(ffm), fatKg: round1(body.weight - ffm), goalWeight: round1(goalW), toLose: round1(body.weight - goalW) };
}

/* 아침 체중의 7일 평균과 주당 변화율 */
export function weightTrend(state, date) {
  const ws = state.weights.filter((w) => w.date <= date).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!ws.length) return null;
  const avg = (from, to) => {
    const xs = ws.filter((w) => w.date > from && w.date <= to).map((w) => num(w.kg)).filter((x) => x != null);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const shift = addDays;
  const thisW = avg(shift(date, -7), date);
  const prevW = avg(shift(date, -14), shift(date, -7));
  const rate = thisW != null && prevW != null ? Math.round(((thisW - prevW) / prevW) * 1000) / 10 : null;   // %/주, 소수 한 자리
  return { avg7: thisW != null ? round1(thisW) : null, prev7: prevW != null ? round1(prevW) : null, ratePct: rate };
}

export function rateAdvice(trend, phase) {
  if (!trend || trend.ratePct == null) return null;
  const r = trend.ratePct;
  if (phase && phase.diet === 'cut') {
    if (r > -0.2) return { level: 'slow', text: '감량이 거의 멈췄어요. 2주 연속이면 하루 150~200kcal 더 줄이기를 검토해요.' };
    if (r < -1.0) return { level: 'fast', text: '주당 1%보다 빨라요. 근손실 위험 — 탄수화물을 조금 늘려요.' };
    if (r > -0.5) return { level: 'ok', text: '권장(주당 0.5~1.0%)보다 조금 느리지만 괜찮아요. 근육 지키기엔 오히려 안전한 쪽이에요.' };
    return { level: 'ok', text: '권장 속도(주당 0.5~1.0%) 안에 있어요.' };
  }
  if (r > 0.5) return { level: 'fast', text: '유지기인데 체중이 빠르게 늘고 있어요. 일반식 횟수를 확인해 봐요.' };
  return { level: 'ok', text: '유지기 범위예요.' };
}

/* ───────────────────────── 운동 ───────────────────────── */

export const SPLITS = {
  chest: { name: '가슴 · 어깨', short: '가슴', cardio: true },
  back:  { name: '등 · 팔',     short: '등',   cardio: true },
  legs:  { name: '하체',        short: '하체', cardio: false },
  full:  { name: '최소 버전 (전신 20분)', short: '최소', cardio: false },
  rest:  { name: '휴식',        short: '휴식', cardio: false }
};

/* 기본 루틴 — 반복 범위 8~12, RPE 7~9. lower=true 는 하체(증량 폭이 큼) */
export const TEMPLATES = {
  chest: [
    { ex: '벤치프레스', sets: 4, lo: 6, hi: 10 },
    { ex: '인클라인 덤벨프레스', sets: 3, lo: 8, hi: 12 },
    { ex: '케이블 플라이', sets: 3, lo: 10, hi: 15 },
    { ex: '덤벨 숄더프레스', sets: 3, lo: 8, hi: 12 },
    { ex: '사이드 레터럴 레이즈', sets: 4, lo: 12, hi: 20 },
    { ex: '리어델트 플라이', sets: 3, lo: 12, hi: 20 }
  ],
  back: [
    { ex: '랫풀다운', sets: 4, lo: 8, hi: 12 },
    { ex: '바벨로우', sets: 3, lo: 6, hi: 10 },
    { ex: '시티드 케이블로우', sets: 3, lo: 8, hi: 12 },
    { ex: '바벨컬', sets: 3, lo: 8, hi: 12 },
    { ex: '해머컬', sets: 3, lo: 10, hi: 15 },
    { ex: '케이블 푸시다운', sets: 3, lo: 10, hi: 15 }
  ],
  legs: [
    { ex: '스쿼트', sets: 4, lo: 5, hi: 8, lower: true },
    { ex: '루마니안 데드리프트', sets: 3, lo: 6, hi: 10, lower: true },
    { ex: '레그프레스', sets: 3, lo: 10, hi: 15, lower: true },
    { ex: '레그컬', sets: 3, lo: 10, hi: 15 },
    { ex: '레그익스텐션', sets: 3, lo: 12, hi: 15 },
    { ex: '카프레이즈', sets: 3, lo: 12, hi: 20 }
  ],
  full: [
    { ex: '벤치프레스', sets: 2, lo: 6, hi: 10 },
    { ex: '랫풀다운', sets: 2, lo: 8, hi: 12 },
    { ex: '레그프레스', sets: 2, lo: 10, hi: 15, lower: true }
  ]
};

export function templateFor(split, deload) {
  const t = (TEMPLATES[split] || []).map((x) => ({ ...x }));
  if (deload) t.forEach((x) => { x.sets = Math.max(2, Math.round(x.sets * 0.6)); });
  return t;
}

export const e1rm = (w, r) => {
  w = num(w); r = num(r);
  if (!w || !r || r < 1) return null;
  return r === 1 ? w : round1(w * (1 + r / 30));
};

/* 운동 종목의 지난 기록 (오늘 이전, 가장 최근 세션) */
export function lastSession(state, ex, beforeDate) {
  const ws = state.workouts
    .filter((w) => w.date < beforeDate && (w.sets || []).some((s) => s.ex === ex))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  if (!ws.length) return null;
  const sets = ws[0].sets.filter((s) => s.ex === ex && num(s.w) != null && num(s.r) != null);
  return sets.length ? { date: ws[0].date, sets } : null;
}

/* 더블 프로그레션
 * 모든 세트가 반복 범위 위끝에 닿고 RPE 9 이하 → 증량(상체 2.5kg, 하체 5kg)
 * 아니면 같은 무게로 반복 수 늘리기. 디로드 주간은 무게 10% 낮춤. */
export function suggest(state, tpl, date, deload) {
  const last = lastSession(state, tpl.ex, date);
  if (!last) return { w: null, r: tpl.lo, note: '첫 기록 — 여유 있게 2~3회 남기는 무게로' };
  const top = Math.max(...last.sets.map((s) => num(s.w)));
  const work = last.sets.filter((s) => num(s.w) === top);
  const allTop = work.length > 0 && work.every((s) => num(s.r) >= tpl.hi && (num(s.rpe) == null || num(s.rpe) <= 9));
  const anyLow = work.some((s) => num(s.r) < tpl.lo);
  const step = tpl.lower ? 5 : 2.5;
  let w = top, r = tpl.lo, note;
  if (deload) { w = Math.round((top * 0.9) / 2.5) * 2.5; note = '디로드 — 무게 10%↓, 세트 줄여서 가볍게'; }
  else if (allTop) { w = top + step; note = `지난번 전 세트 ${tpl.hi}회 성공 → +${step}kg`; }
  else if (anyLow) { note = `지난번 ${tpl.lo}회 미만 세트가 있어요 — 같은 무게 유지`; }
  else {
    const best = Math.max(...work.map((s) => num(s.r)));
    r = Math.min(tpl.hi, best + 1);
    note = `같은 무게로 ${r}회 목표`;
  }
  return { w, r, note, last };
}

/* 감량기에 근력이 떨어지는지 — 같은 종목 최근 2회의 추정 1RM 이 최고치보다 10% 이상 낮으면 */
export function strengthDrop(state, ex, date) {
  const hist = state.workouts.filter((w) => w.date <= date)
    .map((w) => ({ date: w.date, best: Math.max(0, ...(w.sets || []).filter((s) => s.ex === ex).map((s) => e1rm(s.w, s.r) || 0)) }))
    .filter((h) => h.best > 0).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (hist.length < 4) return null;
  const peak = Math.max(...hist.slice(0, -2).map((h) => h.best));
  const recent = hist.slice(-2);
  if (recent.every((h) => h.best < peak * 0.9)) return { ex, peak, recent: recent.map((h) => h.best) };
  return null;
}

export function workoutOn(state, date) {
  return state.workouts.find((w) => w.date === date) || null;
}
export function workoutDone(w) {
  return !!w && ((w.sets || []).length > 0 || num(w.cardio) > 0);      // 최소 버전도 세트를 기록해야 센다
}

/* ───────────────────────── 식단 ─────────────────────────
 * 단백질 블록 — 집에 있는 것 위주. 값은 흔한 제품 기준의 대략치라
 * 설정에서 실제 제품 라벨대로 고칠 수 있다. */
export const DEFAULT_FOODS = [
  { id: 'chicken', name: '닭가슴살 1팩', p: 23 },
  { id: 'friedrice', name: '닭가슴살 볶음밥 1팩', p: 15 },
  { id: 'egg', name: '계란 1개', p: 6 },
  { id: 'shake', name: '단백질 쉐이크 1스쿱', p: 24 },
  { id: 'rice', name: '햇반 1개', p: 5 },
  { id: 'milk', name: '우유 1팩(200ml)', p: 6 },
  { id: 'greek', name: '그릭요거트 1컵', p: 10 },
  { id: 'tofu', name: '두부 반 모', p: 13 },
  { id: 'meat', name: '고기 반찬 한 접시', p: 20 },
  { id: 'meal', name: '일반식 한 끼(추정)', p: 25 }
];
export const foodsOf = (state) => (Array.isArray(state.settings.foods) && state.settings.foods.length ? state.settings.foods : DEFAULT_FOODS);

export const MEAL_KINDS = {
  clean: { name: '클린', hint: '계획대로' },
  normal: { name: '일반식', hint: '밖에서·가족 식사' },
  free: { name: '자유식', hint: '일요일' }
};

export function proteinOf(dayRec) {
  return Math.round((dayRec?.meals || []).reduce((a, m) => a + (num(m.p) || 0), 0));
}
export function mealCounts(dayRec) {
  const c = { clean: 0, normal: 0, free: 0 };
  (dayRec?.meals || []).forEach((m) => { if (c[m.kind] != null) c[m.kind]++; });
  return c;
}
