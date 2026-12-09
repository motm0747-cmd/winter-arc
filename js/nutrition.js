/* ═══════════════════════════════════════════════════════════════════════
 * 식단 에이전트 — FRIDAY와 합의한 기간별 목표, 식단 검토, 말로 기록
 *
 *  · 목표는 처음부터 고정하지 않는다. 규칙 계산값(health.targets)은 '출발점'일 뿐이고,
 *    FRIDAY와 대화해 기간별로 정한 목표(nutriPlans)가 있으면 그게 우선한다.
 *  · AI 가 제안한 숫자는 안전 범위(guard)를 거친다.
 *      칼로리: 기초대사량 이상, 유지 칼로리 −1000 ~ +400
 *      단백질: 체중×1.6g 이상 (감량기 근육 유지의 하한, Morton 외 2018 · Helms 외 2014)
 *      지방  : 체중×0.6g 이상 (호르몬 건강을 위한 하한으로 흔히 쓰는 값)
 *      감량 속도가 주당 체중 1%를 넘으면 경고 (Helms 외 2014)
 * ═══════════════════════════════════════════════════════════════════════ */
import { num, uid, addDays, weekStart, isYmd, fmtFull, dow, DOW_KO, round1 } from './core.js';
import { ARC, PHASES, phaseOf } from './arc.js';
import { targets, latestBody, weightTrend, fatGoal, foodsOf, proteinOf, mealCounts, ageOf, SPLITS, workoutOn, workoutDone } from './health.js';
import { buildChat } from './friday.js';

const KCAL_PER_KG = 7700;                    // 체지방 1kg ≈ 7,700kcal (근사값)

/* ── 기간별 목표 ── */
export function plansOf(state) {
  return (state.nutriPlans || []).filter((p) => p && isYmd(p.from) && isYmd(p.to) && p.from <= p.to)
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : (a.at < b.at ? -1 : 1)));
}
export function planOn(state, date) {
  const hits = plansOf(state).filter((p) => p.from <= date && p.to >= date);
  return hits.length ? hits.sort((a, b) => (a.at < b.at ? 1 : -1))[0] : null;
}

/* 그날의 목표: FRIDAY와 합의한 값이 있으면 그것, 없으면 규칙 계산값 */
export function targetsFor(state, date) {
  const base = targets(state, phaseOf(date));
  if (!base) return null;
  const p = planOn(state, date);
  if (!p) return { ...base, src: 'rule', plan: null };
  return { ...base, kcal: p.kcal, protein: p.protein, fat: p.fat, carbs: p.carbs, cut: p.kcal < base.maint - 150, src: 'friday', plan: p };
}

/* AI 가 낸 숫자를 안전 범위로 — hard 는 고쳐서 적용, notes 는 알려만 */
export function guard(state, date, raw) {
  const base = targets(state, phaseOf(date)) || targets(state, phaseOf(ARC.week1));
  if (!base) return null;
  const w = base.weight;
  const notes = [];
  let kcal = Math.round(num(raw.kcal, base.kcal) / 10) * 10;
  let protein = Math.round(num(raw.protein, base.protein));
  let fat = Math.round(num(raw.fat, base.fat));
  const kMin = Math.ceil(Math.max(base.bmr, base.maint - 1000) / 10) * 10, kMax = Math.floor((base.maint + 400) / 10) * 10;
  if (kcal < kMin) { notes.push({ hard: true, text: `칼로리 ${kcal} → ${kMin}kcal (기초대사량·유지 −1000 아래로는 내리지 않아요)` }); kcal = kMin; }
  if (kcal > kMax) { notes.push({ hard: true, text: `칼로리 ${kcal} → ${kMax}kcal (유지 +400 위로는 올리지 않아요)` }); kcal = kMax; }
  const pMin = Math.ceil(w * 1.6 / 5) * 5;
  if (protein < pMin) { notes.push({ hard: true, text: `단백질 ${protein} → ${pMin}g (근육 유지 하한: 체중×1.6g)` }); protein = pMin; }
  if (protein > w * 2.8) notes.push({ text: `단백질 ${protein}g은 체중×2.8g을 넘어요. 더 먹어도 근육에 큰 차이는 없어요.` });
  const fMin = Math.ceil(w * 0.6 / 5) * 5;
  if (fat < fMin) { notes.push({ hard: true, text: `지방 ${fat} → ${fMin}g (하한: 체중×0.6g)` }); fat = fMin; }
  let carbs = Math.round(num(raw.carbs, NaN));
  const fromKcal = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4 / 5) * 5);
  if (!Number.isFinite(carbs) || Math.abs(carbs * 4 + protein * 4 + fat * 9 - kcal) > 120) carbs = fromKcal;
  if (carbs < 120) notes.push({ text: `탄수화물 ${carbs}g은 낮은 편이에요. 운동 수행이 떨어지면 먼저 올려요.` });
  const weekly = ((kcal - base.maint) * 7) / KCAL_PER_KG;            // kg/주 (근사)
  const pct = round1((weekly / w) * 100);
  if (pct < -1) notes.push({ text: `예상 감량 속도 주당 약 ${Math.abs(pct)}% — 권장(0.5~1%)보다 빨라 근손실 위험이 있어요.` });
  return { kcal, protein, fat, carbs, weeklyPct: pct, maint: base.maint, notes };
}

/* 제안 → 적용할 기간 목록 (날짜 정리 + 안전 범위) */
export function readProposal(state, today, obj) {
  const src = obj && (obj.proposal || obj);
  const list = Array.isArray(src && src.periods) ? src.periods : [];
  const out = [];
  list.slice(0, 6).forEach((p) => {
    let from = isYmd(p.from) ? p.from : null, to = isYmd(p.to) ? p.to : null;
    if (!from || !to) return;
    if (from < today) from = today;
    if (to > ARC.end) to = ARC.end;
    if (from > to) return;
    const g = guard(state, from, p);
    if (!g) return;
    out.push({ from, to, label: String(p.label || '').slice(0, 24) || '목표', why: String(p.why || '').slice(0, 160), ...g });
  });
  out.sort((a, b) => (a.from < b.from ? -1 : 1));
  // 겹치면 뒤 기간이 이긴다 — 앞 기간을 잘라 낸다
  for (let i = 0; i < out.length - 1; i++) if (out[i].to >= out[i + 1].from) out[i].to = addDays(out[i + 1].from, -1);
  const periods = out.filter((p) => p.from <= p.to);
  if (!periods.length) return null;
  const checkin = isYmd(src.checkin) && src.checkin > today ? src.checkin : addDays(weekStart(today), 7);
  return { periods, checkin };
}

/* 합의한 기간을 저장 — 새 기간과 겹치는 앞으로의 옛 목표는 잘라 낸다 */
export function applyProposal(state, prop, today, src = 'friday') {
  const at = new Date().toISOString();
  const first = prop.periods[0].from, last = prop.periods[prop.periods.length - 1].to;
  const keep = [];
  plansOf(state).forEach((p) => {
    if (p.to < first || p.from > last) { keep.push(p); return; }
    if (p.from < first) keep.push({ ...p, to: addDays(first, -1) });          // 지난 부분은 기록으로 남긴다
    if (p.to > last) keep.push({ ...p, id: uid(), from: addDays(last, 1) });
  });
  prop.periods.forEach((p) => keep.push({ id: uid(), from: p.from, to: p.to, label: p.label, kcal: p.kcal, protein: p.protein, fat: p.fat, carbs: p.carbs, why: p.why, src, at }));
  state.nutriPlans = keep;
  state.settings.nutriCheckin = prop.checkin;
  return keep;
}

/* 다시 이야기할 때인가 */
export function talkDue(state, today) {
  const p = planOn(state, today);
  if (!p) return { due: true, why: plansOf(state).length ? '지금 적용 중인 합의 목표가 없어요.' : '아직 FRIDAY와 목표를 정하지 않았어요. 지금은 기본 계산값이에요.' };
  const ci = state.settings.nutriCheckin;
  if (ci && today >= ci) return { due: true, why: '약속한 점검일이에요. 지난 기간 결과를 보고 다음 목표를 정해요.' };
  if (p.to <= addDays(today, 1)) return { due: true, why: `지금 목표가 ${fmtFull(p.to)}에 끝나요.` };
  const ph = phaseOf(today), next = phaseOf(addDays(today, 3));
  if (ph && next && ph.id !== next.id && !planOn(state, addDays(today, 3))) return { due: true, why: `곧 ${next.name} 단계로 넘어가요.` };
  return { due: false, why: '' };
}

/* ── FRIDAY 에게 줄 사실 ── */
function recentDays(state, today, n) {
  const out = [];
  for (let i = n; i >= 1; i--) out.push(addDays(today, -i));
  return out;
}
export function adherence(state, today, n = 14) {
  const days = recentDays(state, today, n).filter((d) => d >= ARC.start || (state.days[d] && state.days[d].meals && state.days[d].meals.length));
  let logged = 0, hit = 0, pSum = 0, kSum = 0, kDays = 0;
  const c = { clean: 0, normal: 0, free: 0 };
  days.forEach((d) => {
    const r = state.days[d];
    if (!r || !r.meals || !r.meals.length) return;
    logged++;
    const p = proteinOf(r); pSum += p;
    const t = targetsFor(state, d);
    if (t && p >= t.protein * 0.9) hit++;
    const mc = mealCounts(r); c.clean += mc.clean; c.normal += mc.normal; c.free += mc.free;
    const k = kcalOf(r); if (k) { kSum += k; kDays++; }
  });
  return { days: days.length, logged, hit, avgP: logged ? Math.round(pSum / logged) : null, avgK: kDays ? Math.round(kSum / kDays) : null, kDays, meals: c };
}
export const kcalOf = (r) => Math.round((r?.meals || []).reduce((a, m) => a + (num(m.kcal) || 0), 0));

export function nutritionFacts(state, today) {
  const b = latestBody(state);
  const base = targets(state, phaseOf(today)) || targets(state, phaseOf(ARC.week1));
  const tr = weightTrend(state, today);
  const fg = fatGoal(state);
  const ad = adherence(state, today);
  const freq = {}; (state.profile.split || []).forEach((s) => { freq[s] = (freq[s] || 0) + 1; });
  const lines = [
    `오늘: ${today} (${DOW_KO[dow(today)]}) · Arc 기간 ${ARC.start} ~ ${ARC.end}`,
    `사용자: ${ageOf(state.profile) || '?'}세 ${state.profile.sex === 'F' ? '여' : '남'}, ${state.profile.heightCm || '?'}cm, 최근 체중 ${b.weight ?? '?'}kg${b.fatPct ? `, 인바디 체지방 ${b.fatPct}%·골격근 ${b.smm}kg (${b.inbody.date})` : ''}`,
    fg ? `제지방 유지 시 체지방 12% 체중 ≈ ${fg.goalWeight}kg (현재보다 ${fg.toLose}kg). 3/1 현실 목표는 14~15%.` : '',
    tr && tr.avg7 ? `아침 체중 7일 평균 ${tr.avg7}kg${tr.ratePct != null ? `, 주당 변화 ${tr.ratePct}%` : ''}` : '아침 체중 기록이 아직 적음',
    base ? `규칙 계산: 기초대사 ${base.bmr}kcal, 유지 약 ${base.maint}kcal (활동계수 1.55). 앱 기본안 = 유지기 ${base.maint}kcal, 감량기 ${base.maint - 500}kcal, 단백질 ${base.protein}g, 지방 ${base.fat}g` : '',
    `Arc 단계: ${PHASES.map((p) => `${p.name} ${p.from}~${p.to}${p.diet === 'cut' ? '(감량 예정)' : '(유지 예정)'}`).join(' / ')}`,
    `운동: 주 ${state.profile.weeklySessions}회 (가슴·어깨 ${freq.chest || 0}, 등·팔 ${freq.back || 0}, 하체 ${freq.legs || 0}), 하체 날 빼고 복근·유산소. PT 남은 횟수 ${state.profile.ptLeft || 0}`,
    `생활: 집에서 지냄. 집에 있는 음식 ${foodsOf(state).map((f) => `${f.name}(단백질 ${f.p}g${f.k ? `·${f.k}kcal` : ''})`).join(', ')}. 일요일은 하루 자유식, 평일에도 일반식 한 끼 정도는 현실적으로 있음. 알바(서서 일함)·과외가 주마다 바뀜.`,
    `최근 ${ad.days}일 식단: 기록한 날 ${ad.logged}일, 단백질 목표 달성 ${ad.hit}일, 평균 단백질 ${ad.avgP ?? '?'}g${ad.avgK ? `, 칼로리 기록 평균 ${ad.avgK}kcal(${ad.kDays}일, 추정치)` : ''}, 끼니 클린 ${ad.meals.clean}·일반식 ${ad.meals.normal}·자유식 ${ad.meals.free}`,
    planLines(state, today)
  ];
  return lines.filter(Boolean).join('\n');
}
function planLines(state, today) {
  const ps = plansOf(state).filter((p) => p.to >= addDays(today, -21));
  if (!ps.length) return '합의한 목표: 아직 없음 (규칙 기본안 사용 중)';
  return '합의한 목표: ' + ps.map((p) => `${p.from}~${p.to} ${p.label} ${p.kcal}kcal·P${p.protein}·F${p.fat}·C${p.carbs}`).join(' / ');
}

/* 목표 정하기 대화 */
export function targetChatPrompt(state, today, history, user) {
  const first = !history.length && !user;
  return buildChat({
    role: '지금은 보스의 영양 코치로서, 기간별 칼로리·단백질·지방·탄수화물 목표를 보스와 대화로 정한다.',
    facts: nutritionFacts(state, today),
    rules: [
      '목표는 근육 유지·증가와 체지방 감량. PT가 남아 있는 동안은 유지 칼로리 근처, PT가 끝나면 감량하는 단계적 접근을 보스가 이미 택했다(일정은 대화로 바꿀 수 있다).',
      '한 번에 질문은 2개까지. 보스의 상황(배고픔, 근무, 외식, 운동 컨디션, 원하는 속도)을 듣고 맞춘다.',
      '감량 속도는 주당 체중의 0.5~1.0%. 단백질은 체중×1.6~2.2g. 지방은 체중×0.6g 이상. 기초대사량 아래 칼로리는 제안하지 않는다.',
      '일요일 자유식과 평일 일반식 한 끼를 전제로 현실적인 숫자를 낸다. 매일 칼로리를 세지 않아도 지킬 수 있게 단백질 우선.',
      `제안할 준비가 되면(또는 보스가 바로 정하자고 하면) 설명 2~4문장 뒤에 아래 형식의 JSON을 \`\`\`json 블록으로 붙인다. 기간은 ${today} 이후, ${ARC.end} 이전. 1~4개 기간, 겹치지 않게. checkin은 다시 이야기할 날짜.`,
      '```json\n{"proposal":{"periods":[{"from":"YYYY-MM-DD","to":"YYYY-MM-DD","label":"짧은 이름","kcal":0,"protein":0,"fat":0,"carbs":0,"why":"한 문장 이유"}],"checkin":"YYYY-MM-DD"}}\n```',
      '아직 제안할 때가 아니면 JSON 없이 대화만 한다.'
    ].join('\n'),
    history,
    user,
    task: first
      ? '대화를 시작한다. 지금 상황을 [사실]의 숫자로 2~3문장 요약하고, 목표를 정하는 데 꼭 필요한 질문을 1~2개 한다. 아직 JSON은 내지 않는다.'
      : '보스의 말에 답한다. 충분히 들었으면 제안(JSON 포함)을 하고, 아니면 짧게 더 묻는다.'
  });
}

/* ── 그날 식단 검토 ── */
export function dayFacts(state, date) {
  const r = state.days[date] || { meals: [] };
  const t = targetsFor(state, date);
  const wo = workoutOn(state, date);
  const sh = (state.shifts || []).filter((s) => s.date === date);
  const meals = (r.meals || []).map((m) => `${m.slot || ''} [${({ clean: '클린', normal: '일반식', free: '자유식' })[m.kind] || ''}] ${[...(m.items || []), m.memo || ''].filter(Boolean).join(', ') || '(내용 없음)'} — 단백질 ${num(m.p) || 0}g${m.kcal ? `, 약 ${m.kcal}kcal` : ''}`);
  return [
    `날짜: ${date} (${DOW_KO[dow(date)]})${dow(date) === 6 ? ' — 자유식 날' : ''}`,
    t ? `목표: ${t.kcal}kcal · 단백질 ${t.protein}g · 지방 ${t.fat}g · 탄수 ${t.carbs}g (${t.src === 'friday' ? `FRIDAY와 합의 「${t.plan.label}」` : '기본 계산값'})` : '',
    `먹은 것:\n${meals.length ? meals.join('\n') : '(기록 없음)'}`,
    `합계: 단백질 ${proteinOf(r)}g${kcalOf(r) ? `, 칼로리 약 ${kcalOf(r)}kcal(기록한 것만, 추정치)` : ''}`,
    workoutDone(wo) ? `운동: ${SPLITS[wo.split]?.name || '운동'}${wo.cardio ? `, 유산소 ${wo.cardio}분` : ''}` : '운동: 기록 없음',
    sh.length ? `근무: ${sh.map((s) => `${s.start}-${s.end} ${s.kind === 'tutor' ? '과외' : '알바'}`).join(', ')}` : '',
    r.sleep != null ? `수면 ${r.sleep}시간` : '',
    `집에 있는 음식: ${foodsOf(state).map((f) => f.name).join(', ')}`
  ].filter(Boolean).join('\n');
}
export function mealReviewPrompt(state, date, hour) {
  return buildChat({
    role: '지금은 보스의 영양 코치로서 오늘 먹은 것을 검토한다.',
    facts: dayFacts(state, date),
    rules: '칭찬 하나, 조정 하나를 반드시. 일반식·자유식은 실패가 아니라 계획의 일부로 다룬다. 칼로리는 추정치이니 단정하지 않는다. 남은 끼니가 있으면 집에 있는 음식으로 구체적인 다음 끼니(예: 닭가슴살 1팩 + 햇반 반 개)를 제안한다.',
    task: `지금 ${hour}시. "• "로 시작하는 3~4줄로 답한다. 마지막 줄은 남은 단백질과 다음 끼니 제안.`
  });
}
export function weekReviewPrompt(state, ws, today) {
  const days = []; for (let i = 0; i < 7; i++) days.push(addDays(ws, i));
  const lines = days.filter((d) => d <= today).map((d) => {
    const r = state.days[d]; const t = targetsFor(state, d); const c = mealCounts(r);
    return `${d}(${DOW_KO[dow(d)]}) 단백질 ${proteinOf(r)}/${t ? t.protein : '?'}g, 클린 ${c.clean}·일반 ${c.normal}·자유 ${c.free}${kcalOf(r) ? `, 약 ${kcalOf(r)}kcal` : ''}`;
  });
  return buildChat({
    role: '지금은 보스의 영양 코치로서 이번 주 식단 흐름을 돌아본다.',
    facts: nutritionFacts(state, today) + '\n이번 주:\n' + lines.join('\n'),
    rules: '패턴을 찾는다(어느 요일·끼니가 약한지). 비난하지 않는다. 다음 주에 바꿀 것은 딱 하나만 제안한다.',
    task: '"• "로 시작하는 3~4줄. 마지막 줄은 다음 주 실험 하나.'
  });
}

/* ── 말로 기록: "점심에 순대국밥" → 항목·단백질·칼로리 추정 ── */
export function mealParsePrompt(state, text, slot) {
  return buildChat({
    role: '지금은 보스가 말로 적은 식사를 기록용 숫자로 바꾼다.',
    facts: `보스가 적은 것: "${String(text).slice(0, 300)}"\n선택한 끼니: ${slot}\n집에 있는 음식(단백질g·kcal): ${foodsOf(state).map((f) => `${f.name} ${f.p}g${f.k ? `/${f.k}kcal` : ''}`).join(', ')}`,
    rules: '한국 일반 1인분 기준으로 단백질(g)과 칼로리(kcal)를 추정한다. 집에 있는 음식 이름과 같으면 그 숫자를 쓴다. 양이 불분명하면 보통 1인분. kind: 집밥 위주 계획식은 clean, 외식·가족식은 normal, 자유식이라고 했거나 패스트푸드·술자리는 free.',
    task: '설명 없이 아래 JSON만 ```json 블록으로 답한다.\n```json\n{"meal":{"slot":"아침|점심|저녁|간식","kind":"clean|normal|free","items":[{"name":"음식","p":0,"kcal":0}],"note":"추정 근거 한 줄"}}\n```'
  });
}
export function readMeal(obj, fallbackSlot) {
  const m = obj && (obj.meal || obj);
  if (!m || !Array.isArray(m.items)) return null;
  const items = m.items.slice(0, 10).map((x) => ({
    name: String(x.name || '').trim().slice(0, 30),
    p: Math.max(0, Math.min(150, Math.round(num(x.p, 0)))),
    kcal: Math.max(0, Math.min(2500, Math.round(num(x.kcal, 0) / 10) * 10))
  })).filter((x) => x.name);
  if (!items.length) return null;
  const slots = ['아침', '점심', '저녁', '간식'];
  return {
    slot: slots.includes(m.slot) ? m.slot : fallbackSlot,
    kind: ['clean', 'normal', 'free'].includes(m.kind) ? m.kind : 'normal',
    items, note: String(m.note || '').slice(0, 120)
  };
}

/* AI 없이도 쓰는 기본 제안 — 규칙 계산값을 Arc 단계대로 */
export function ruleProposal(state, today) {
  const periods = [];
  PHASES.forEach((ph) => {
    if (ph.to < today) return;
    const from = ph.from < today ? today : ph.from;
    const t = targets(state, ph);
    if (!t) return;
    periods.push({ from, to: ph.to, label: ph.name, kcal: t.kcal, protein: t.protein, fat: t.fat, carbs: t.carbs, why: ph.diet === 'cut' ? '유지 칼로리 −500kcal' : '유지 칼로리' });
  });
  return periods.length ? readProposal(state, today, { periods: periods.slice(0, 4) }) : null;
}
