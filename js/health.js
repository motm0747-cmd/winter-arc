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
import { num, round1, now, addDays, clamp } from './core.js';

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

/* 기본 루틴 — 처음 값일 뿐, 「운동 → 루틴 편집」에서 자유롭게 바꾼다.
 * 항목: ex 종목, sets 세트, lo~hi 반복 범위, lower 하체 복합(증량 5kg), bw 맨몸(횟수로 진행),
 *       ss 다음 종목과 슈퍼세트, alt 대체 종목(메모) */
export const DEFAULT_ROUTINES = {
  chest: [
    { ex: '머신 체스트프레스', sets: 4, lo: 8, hi: 12 },
    { ex: '덤벨 숄더프레스', sets: 3, lo: 8, hi: 12 },
    { ex: '펙덱 플라이', sets: 3, lo: 10, hi: 15 },
    { ex: '사이드 레터럴 레이즈', sets: 4, lo: 12, hi: 20, alt: '머신 / 덤벨' },
    { ex: '푸쉬업', sets: 2, lo: 10, hi: 25, bw: true }
  ],
  back: [
    { ex: '암풀다운', sets: 3, lo: 10, hi: 15 },
    { ex: '풀업', sets: 3, lo: 5, hi: 10, bw: true },
    { ex: '시티드 로우 머신', sets: 3, lo: 8, hi: 12 },
    { ex: '랫풀다운', sets: 3, lo: 8, hi: 12 },
    { ex: '시티드 롱풀', sets: 3, lo: 10, hi: 12 },
    { ex: '덤벨컬', sets: 3, lo: 10, hi: 15, ss: true },
    { ex: '케이블 로프 푸쉬다운', sets: 3, lo: 10, hi: 15 },
    { ex: '바벨컬', sets: 3, lo: 8, hi: 12, ss: true },
    { ex: '덤벨 오버헤드프레스', sets: 3, lo: 10, hi: 15 }
  ],
  legs: [
    { ex: '레그컬', sets: 3, lo: 10, hi: 15 },
    { ex: '레그익스텐션', sets: 3, lo: 12, hi: 15 },
    { ex: '스쿼트', sets: 4, lo: 6, hi: 10, lower: true }
  ],
  full: [
    { ex: '머신 체스트프레스', sets: 2, lo: 8, hi: 12 },
    { ex: '랫풀다운', sets: 2, lo: 8, hi: 12 },
    { ex: '스쿼트', sets: 2, lo: 6, hi: 10, lower: true }
  ]
};
export const ROUTINE_SPLITS = ['chest', 'back', 'legs', 'full'];

/* 저장된 루틴을 깨끗한 모양으로 */
export function cleanItem(x) {
  const ex = String(x?.ex || '').trim().slice(0, 30);
  if (!ex) return null;
  const sets = clamp(Math.round(num(x.sets, 3)), 1, 10);
  let lo = clamp(Math.round(num(x.lo, 8)), 1, 50), hi = clamp(Math.round(num(x.hi, 12)), 1, 100);
  if (hi < lo) [lo, hi] = [hi, lo];
  const o = { ex, sets, lo, hi };
  if (x.lower) o.lower = true;
  if (x.bw) o.bw = true;
  if (x.ss) o.ss = true;
  const alt = String(x.alt || '').trim().slice(0, 30);
  if (alt) o.alt = alt;
  return o;
}
export function routineOf(state, split) {
  const r = state.settings && state.settings.routines && state.settings.routines[split];
  const list = Array.isArray(r) ? r.map(cleanItem).filter(Boolean) : null;
  return (list && list.length ? list : (DEFAULT_ROUTINES[split] || [])).map((x) => ({ ...x }));
}
export const isCustomRoutine = (state, split) => !!(state.settings.routines && Array.isArray(state.settings.routines[split]) && state.settings.routines[split].length);

export function templateFor(state, split, deload) {
  const t = routineOf(state, split);
  t.forEach((x, i) => { if (x.ss && !t[i + 1]) delete x.ss; });
  if (deload) t.forEach((x) => { x.sets = Math.max(2, Math.round(x.sets * 0.6)); });
  return t;
}

/* ── 루틴 점검: 규칙으로 계산하고, AI 는 이 결과를 말로 풀어 준다 ──
 * 근육별 주간 세트는 주 10세트 이상에서 근비대가 더 크다는 메타분석
 * (Schoenfeld, Ogborn & Krieger 2017, J Sports Sci 35(11):1073–1082)을 기준으로 삼는다. */
const MUSCLE_RULES = [
  [/레그\s*컬|라잉\s*컬|시티드\s*컬/, ['햄스트링']],
  [/레그\s*익스텐션/, ['대퇴사두']],
  [/루마니안|RDL|스티프|굿모닝/i, ['햄스트링', '둔근']],
  [/데드리프트/, ['등', '햄스트링', '둔근']],
  [/힙\s*쓰러스트|힙\s*스러스트|글루트|킥백.*(힙|둔)/, ['둔근']],
  [/스쿼트|레그\s*프레스|런지|핵\s*스쿼트|스플릿/, ['대퇴사두', '둔근']],
  [/카프/, ['종아리']],
  [/리어|페이스\s*풀|후면/, ['후면 어깨']],
  [/레터럴|사레레|측면/, ['측면 어깨']],
  [/숄더\s*프레스|밀리터리|프론트\s*레이즈|오버헤드\s*프레스|아놀드/, ['전면 어깨', '삼두']],
  [/푸쉬\s*다운|푸시\s*다운|트라이셉|삼두|킥백|스컬|오버헤드\s*익스텐션|익스텐션/, ['삼두']],
  [/컬/, ['이두']],
  [/딥스/, ['가슴', '삼두']],
  [/체스트|벤치|플라이|펙덱|크로스\s*오버|푸쉬업|푸시업|팔굽혀/, ['가슴', '전면 어깨', '삼두']],
  [/암\s*풀\s*다운|스트레이트\s*암/, ['등']],
  [/풀\s*다운|풀업|턱걸이|친업|로우|롱\s*풀|풀\s*오버/, ['등', '이두']],
  [/크런치|플랭크|레그\s*레이즈|복근|싯업|ab/i, ['복근']]
];
export function musclesOf(ex) {
  for (const [re, g] of MUSCLE_RULES) if (re.test(ex)) return g;
  return [];
}
const LOW_FIX = {
  '햄스트링': '하체 날에 루마니안 데드리프트 3세트를 더하면 햄스트링·둔근을 함께 채울 수 있어요.',
  '대퇴사두': '하체가 주 1회라면 스쿼트나 레그프레스 세트를 1~2개 늘리는 게 가장 간단해요.',
  '측면 어깨': '사이드 레터럴 레이즈 세트를 조금 늘려요 — 회복이 빠른 부위예요.'
};
const MAIN_GROUPS = ['가슴', '등', '측면 어깨', '이두', '삼두', '대퇴사두', '햄스트링'];

export function routineCheck(state) {
  const freq = {};
  (state.profile.split || []).forEach((s) => { freq[s] = (freq[s] || 0) + 1; });
  const vol = {};
  const add = (g, n) => { vol[g] = (vol[g] || 0) + n; };
  const sessions = {};
  const items = [];
  ['chest', 'back', 'legs'].forEach((split) => {
    const r = routineOf(state, split);
    const f = freq[split] || 0;
    let min = 8;                                     // 준비운동
    r.forEach((x, i) => {
      const g = musclesOf(x.ex);
      if (f) g.forEach((m, j) => add(m, x.sets * f * (j === 0 ? 1 : 0.5)));
      // 세트+휴식 약 2.5분, 슈퍼세트 짝은 한 번 쉬니 두 종목 합쳐 약 3.5분
      min += x.sets * (r[i - 1] && r[i - 1].ss ? 1 : 2.5);
    });
    if (SPLITS[split].cardio) min += 20;             // 복근·유산소
    sessions[split] = Math.round(min / 5) * 5;
    // 순서: 무거운 복합(하체)이 같은 부위 고립 뒤에 오면
    const heavy = r.findIndex((x) => x.lower);
    const iso = r.findIndex((x) => /레그\s*컬|레그\s*익스텐션/.test(x.ex));
    if (heavy > -1 && iso > -1 && heavy > iso) items.push({ level: 'tip', key: 'order-' + split, text: `${SPLITS[split].name}: ${r[heavy].ex}가 고립 운동 뒤에 있어요. 힘이 남아 있을 때 먼저 하면 무게를 더 올리기 쉬워요. 무릎 워밍업 목적이라면 지금 순서도 괜찮아요.` });
    // 등·팔 날의 오버헤드 '프레스'가 컬과 슈퍼세트 → 삼두 익스텐션일 가능성
    r.forEach((x, i) => {
      if (/오버헤드\s*프레스/.test(x.ex) && r[i - 1] && r[i - 1].ss && /컬/.test(r[i - 1].ex))
        items.push({ level: 'tip', key: 'ohp-' + split, text: `'${x.ex}'를 컬과 슈퍼세트로 하네요. 삼두 운동(오버헤드 익스텐션)이라면 이름을 바꿔 두면 분석이 정확해져요.` });
    });
    if (r.length > 8) items.push({ level: 'tip', key: 'many-' + split, text: `${SPLITS[split].name}이 ${r.length}종목이에요. 비슷한 동작은 하나로 합쳐도 효과는 비슷하고 시간이 줄어요.` });
    if (f && sessions[split] > 95) items.push({ level: 'warn', key: 'long-' + split, text: `${SPLITS[split].name} 예상 ${sessions[split]}분 — 길어요. 근무 있는 날엔 버거울 수 있으니 세트를 줄인 '바쁜 날 버전'을 생각해 둬요.` });
  });
  MAIN_GROUPS.forEach((g) => {
    const v = Math.round(vol[g] || 0);
    if (v === 0) items.push({ level: 'warn', key: 'none-' + g, text: `${g} 직접 운동이 없어요.` });
    else if (v < 8) items.push({ level: 'warn', key: 'low-' + g, text: `${g} 주 ${v}세트 — 적어요. 주 10세트 이상이 근육 유지·성장에 유리해요.${LOW_FIX[g] ? ' ' + LOW_FIX[g] : ''}` });
    else if (v > 24) items.push({ level: 'tip', key: 'high-' + g, text: `${g} 주 ${v}세트 — 많은 편이에요. 감량기엔 회복이 느려지니 무게가 떨어지면 먼저 줄여요.` });
  });
  if (!vol['후면 어깨']) items.push({ level: 'tip', key: 'rear', text: '후면 어깨 운동이 따로 없어요. 로우·풀다운으로 일부 자극되지만, 페이스풀이나 리어델트 플라이 2~3세트를 넣으면 어깨 균형에 좋아요.' });
  if (!vol['종아리'] && freq.legs) items.push({ level: 'tip', key: 'calf', text: '종아리 운동이 없어요. 필요하면 하체 날 끝에 카프레이즈 3세트면 충분해요.' });
  const vols = Object.fromEntries(Object.entries(vol).map(([k, v]) => [k, Math.round(v)]));
  return { vol: vols, sessions, freq, items };
}

/* AI 에게 보낼 루틴 조언 요청 — 운동 이름과 숫자만 */
export function routinePrompt(state, check, phase) {
  const lines = ['chest', 'back', 'legs'].map((s) => `${SPLITS[s].name} (주 ${check.freq[s] || 0}회, 예상 ${check.sessions[s]}분): ` +
    routineOf(state, s).map((x) => `${x.ex} ${x.sets}×${x.lo}-${x.hi}${x.ss ? '(다음과 슈퍼세트)' : ''}`).join(', ')).join('\n');
  return `너는 사용자의 개인 AI 비서 FRIDAY이며, 근력운동 코치 역할을 한다. 호칭은 "보스", 침착하고 간결하게.
목표: 근육량 유지·증가하면서 체지방 감량. 현재 단계: ${phase ? phase.name : '준비'} (${phase && phase.diet === 'cut' ? '감량기 −500kcal' : '유지 칼로리'}). 운동 경력: 초중급. 각 운동 날 끝에 복근·유산소(하체 날 제외).
루틴:
${lines}
규칙 기반 점검 결과(이미 계산됨, 숫자를 바꾸지 마라):
주간 세트: ${Object.entries(check.vol).map(([k, v]) => `${k} ${v}`).join(', ')}
${check.items.map((i) => '- ' + i.text).join('\n') || '- 큰 문제 없음'}
위 내용을 바탕으로 한국어로 조언 3~4개를 "• "로 시작하는 짧은 줄로 써라. 루틴을 통째로 갈아엎지 말고 작은 조정만 제안한다. 잘 짜인 점도 하나 짚어 준다. 부상·통증은 전문가 상담을 권한다. 없는 사실을 지어내지 마라.`;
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
  if (tpl.bw && top === 0 && !deload) {
    const best = Math.max(...last.sets.map((s) => num(s.r)));
    const allTopBw = last.sets.every((s) => num(s.r) >= tpl.hi);
    return allTopBw
      ? { w: 0, r: tpl.hi, note: `맨몸으로 전 세트 ${tpl.hi}회 성공 — 천천히 내리거나 중량을 조금 더해요`, last }
      : { w: 0, r: Math.min(tpl.hi, best + 1), note: `맨몸 — 횟수를 하나씩 늘려요 (목표 ${Math.min(tpl.hi, best + 1)}회)`, last };
  }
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
  { id: 'chicken', name: '닭가슴살 1팩', p: 23, k: 110 },
  { id: 'friedrice', name: '닭가슴살 볶음밥 1팩', p: 15, k: 300 },
  { id: 'egg', name: '계란 1개', p: 6, k: 80 },
  { id: 'shake', name: '단백질 쉐이크 1스쿱', p: 24, k: 120 },
  { id: 'rice', name: '햇반 1개', p: 5, k: 310 },
  { id: 'milk', name: '우유 1팩(200ml)', p: 6, k: 130 },
  { id: 'greek', name: '그릭요거트 1컵', p: 10, k: 100 },
  { id: 'tofu', name: '두부 반 모', p: 13, k: 130 },
  { id: 'meat', name: '고기 반찬 한 접시', p: 20, k: 300 },
  { id: 'meal', name: '일반식 한 끼(추정)', p: 25, k: 700 }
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
