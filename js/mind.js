/* ═══════════════════════════════════════════════════════════════════════
 * 마음 — 3단계 멘탈 에이전트
 *
 *  · 저녁 체크인(기분·에너지·스트레스)으로 2주 흐름과 패턴(운동·수면·근무와의 관계)을
 *    규칙으로 계산한다. AI 는 그 요약을 보고 따뜻하게 대화하고 "작은 행동"을 제안한다.
 *  · 2주마다 PHQ-9(우울)·GAD-7(불안) 자가점검. 진단이 아니라 흐름을 보는 도구다.
 *    점수 구간: Kroenke 2001 (PHQ-9), Spitzer 2006 (GAD-7). 10점 이상이면 전문가 상담을 권한다.
 *  · 안전: PHQ-9 9번 문항이 0보다 크거나, 대화에 위기 표현이 있으면 AI 답을 기다리지 않고
 *    앱이 먼저 상담 번호(109 · 1577-0199 · 119)를 보여 준다.
 *  · AI 에 보내지 않는 것: 한 줄 메모(일기), 문항별 답(9번 포함). 총점·구간·평균만 보낸다.
 *    점수 공유는 보스가 동의해야 켜진다(settings.mindAI).
 * ═══════════════════════════════════════════════════════════════════════ */
import { addDays, diffDays, weekStart, num, uid, fmtMD, isYmd, DOW_KO, dow } from './core.js';
import { workoutOn, workoutDone, proteinOf } from './health.js';
import { proteinTarget, shiftsOn } from './plan.js';
import { buildChat } from './friday.js';

export const CHECK_EVERY = 14;
export const SCALE_NOTE = '문항은 자가점검용 번역이에요. 공식 한국어판과 표현이 조금 다를 수 있어요.';
export const STEM = '지난 2주 동안, 다음 문제들로 얼마나 자주 불편을 겪었나요?';
export const OPTIONS = [[0, '전혀 없음'], [1, '며칠'], [2, '절반 이상'], [3, '거의 매일']];

export const TESTS = {
  phq9: {
    id: 'phq9', name: 'PHQ-9', what: '우울', max: 27,
    items: [
      '일에 흥미나 즐거움이 거의 없었다',
      '기분이 가라앉거나, 우울하거나, 희망이 없다고 느꼈다',
      '잠들기 어렵거나 자주 깼다, 또는 너무 많이 잤다',
      '피곤하거나 기운이 거의 없었다',
      '식욕이 줄었다, 또는 너무 많이 먹었다',
      '내가 잘못했다거나 실패자라고 느꼈다, 또는 나 자신이나 가족을 실망시켰다고 느꼈다',
      '책을 읽거나 영상을 보는 것 같은 일상적인 일에 집중하기 어려웠다',
      '남들이 알아챌 정도로 말이나 움직임이 느려졌다, 또는 반대로 너무 안절부절못해서 평소보다 많이 돌아다녔다',
      '차라리 죽는 게 낫겠다는 생각, 또는 어떻게든 나를 해치고 싶다는 생각이 들었다'
    ],
    bands: [[4, '거의 없음', 'ok'], [9, '가벼운 수준', 'mild'], [14, '중간 수준', 'mod'], [19, '다소 높은 수준', 'high'], [27, '높은 수준', 'high']]
  },
  gad7: {
    id: 'gad7', name: 'GAD-7', what: '불안', max: 21,
    items: [
      '초조하거나 불안하거나 조마조마했다',
      '걱정을 멈추거나 조절할 수 없었다',
      '여러 가지 일에 대해 걱정을 너무 많이 했다',
      '편하게 쉬기가 어려웠다',
      '너무 안절부절못해서 가만히 있기 힘들었다',
      '쉽게 짜증이 나거나 화가 났다',
      '끔찍한 일이 생길 것처럼 두려웠다'
    ],
    bands: [[4, '거의 없음', 'ok'], [9, '가벼운 수준', 'mild'], [14, '중간 수준', 'mod'], [21, '높은 수준', 'high']]
  }
};

export const HELP = [
  { name: '자살예방상담전화', tel: '109', note: '24시간' },
  { name: '정신건강위기상담', tel: '1577-0199', note: '24시간 · 지역 정신건강복지센터 연결' },
  { name: '응급 상황', tel: '119', note: '지금 위험하면' }
];

/* ── 자가점검 ── */
export function scoreTest(kind, answers) {
  const t = TESTS[kind];
  if (!t || !Array.isArray(answers) || answers.length !== t.items.length) return null;
  const a = answers.map((x) => num(x, -1));
  if (a.some((x) => !Number.isInteger(x) || x < 0 || x > 3)) return null;
  const score = a.reduce((s, x) => s + x, 0);
  const b = t.bands.find(([hi]) => score <= hi);
  return { kind, score, band: b[1], level: b[2], items: a, safety: kind === 'phq9' && a[8] > 0 };
}
export function bandOf(kind, score) {
  const t = TESTS[kind]; if (!t) return null;
  const b = t.bands.find(([hi]) => score <= hi) || t.bands[t.bands.length - 1];
  return { band: b[1], level: b[2] };
}
export function testsOf(state, kind) {
  return (state.mindTests || []).filter((t) => !kind || t.kind === kind).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.at || '') < (b.at || '') ? -1 : 1));
}
export function lastTest(state, kind) { const l = testsOf(state, kind); return l[l.length - 1] || null; }

export function addTest(state, kind, answers, date) {
  const r = scoreTest(kind, answers);
  if (!r) return null;
  const rec = { id: uid(), date, kind, items: r.items, score: r.score, at: new Date().toISOString() };
  state.mindTests = state.mindTests || [];
  state.mindTests.push(rec);
  return { ...r, rec };
}

/* 이번에 점검할 때인가 — 2주마다. 기분이 사흘 낮으면 1주 만에라도 권한다 */
export function checkDue(state, today) {
  const p = lastTest(state, 'phq9');
  if (!p) return { due: true, why: '첫 자가점검 — 2주 흐름의 기준점을 만들어요.' };
  const gap = diffDays(p.date, today);
  if (gap >= CHECK_EVERY) return { due: true, why: `마지막 점검이 ${gap}일 전이에요.` };
  if (gap >= 7 && lowStreak(state, today) >= 3) return { due: true, why: '요 며칠 기분이 계속 낮았어요. 한 번 점검해 볼까요?' };
  return { due: false, next: addDays(p.date, CHECK_EVERY), gap };
}

/* 최근 PHQ-9 의 9번 문항이 0보다 크면 14일 동안 안전 카드를 보여 준다 (오늘 '괜찮아요'를 누르면 작게) */
export function safetyFlag(state, today) {
  const p = lastTest(state, 'phq9');
  if (!p || !(num(p.items && p.items[8], 0) > 0)) return null;
  if (diffDays(p.date, today) > CHECK_EVERY) return null;
  const ack = state.settings.mindSafeAck;
  return { date: p.date, acked: ack === today };
}

/* 대화에서 위기 표현 — AI 답보다 먼저 앱이 상담 번호를 띄운다 */
const CRISIS = /(죽고\s*싶|죽어\s*버리|죽을\s*래|자살|자해|목숨을?\s*끊|극단적\s*(인\s*)?선택|사라지고\s*싶|살기\s*싫|살고\s*싶지\s*않|끝내고\s*싶|다\s*끝내|손목을?\s*긋|뛰어내리)/;
export function crisisIn(text) { return CRISIS.test(String(text || '').replace(/\s+/g, ' ')); }
export const CRISIS_TEXT = '보스, 그런 마음이 들 만큼 힘들었군요. 말해 줘서 고마워요. 지금 이 순간은 저보다 사람이 더 도움이 될 수 있어요. 아래 번호는 24시간 열려 있어요. 지금 위험하다면 119로 바로 연락해 주세요. 저는 여기 계속 있을게요.';

/* ── 하루 기록 → 흐름 ── */
export function checkinsIn(state, from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const c = state.days[d] && state.days[d].checkin;
    if (c && num(c.mood) != null) out.push({ date: d, mood: +c.mood, energy: num(c.energy, 3), stress: num(c.stress, 3) });
  }
  return out;
}
export function lowStreak(state, today) {
  let n = 0;
  for (let d = addDays(today, -1); n < 30; d = addDays(d, -1)) {
    const c = state.days[d] && state.days[d].checkin;
    if (c && c.mood <= 2) n++; else break;
  }
  return n;
}
const avg = (xs) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);

export function trend(state, today) {
  const a = checkinsIn(state, addDays(today, -6), today);
  const b = checkinsIn(state, addDays(today, -13), addDays(today, -7));
  const m = (l, k) => avg(l.map((x) => x[k]));
  return {
    now: { n: a.length, mood: m(a, 'mood'), energy: m(a, 'energy'), stress: m(a, 'stress') },
    prev: { n: b.length, mood: m(b, 'mood'), energy: m(b, 'energy'), stress: m(b, 'stress') }
  };
}

/* 패턴 — 무엇이 있는 날과 없는 날 기분·스트레스 평균 비교 (각 3일 이상일 때만) */
export function patterns(state, today, days = 28) {
  const list = checkinsIn(state, addDays(today, -(days - 1)), today);
  if (list.length < 6) return { n: list.length, items: [] };
  const factors = [
    { key: 'workout', yes: '운동한 날', no: '안 한 날', f: (d) => workoutDone(workoutOn(state, d)) },
    { key: 'sleep', yes: '6시간 넘게 잔 날', no: '6시간 이하로 잔 날', f: (d) => { const s = state.days[d] && state.days[d].sleep; return s == null ? null : s > 6; } },
    { key: 'shift', yes: '근무한 날', no: '근무 없는 날', f: (d) => shiftsOn(state, d).some((s) => s.kind !== 'tutor') },
    { key: 'protein', yes: '단백질 목표 채운 날', no: '못 채운 날', f: (d) => { const r = state.days[d]; return r && (r.meals || []).length ? proteinOf(r) >= proteinTarget(state, d) * 0.9 : null; } }
  ];
  const items = [];
  factors.forEach((fc) => {
    const y = [], n = [];
    list.forEach((c) => { const v = fc.f(c.date); if (v === true) y.push(c); else if (v === false) n.push(c); });
    if (y.length < 3 || n.length < 3) return;
    const dm = avg(y.map((c) => c.mood)) - avg(n.map((c) => c.mood));
    const ds = avg(y.map((c) => c.stress)) - avg(n.map((c) => c.stress));
    if (Math.abs(dm) >= 0.5) items.push({ key: fc.key, what: 'mood', diff: Math.round(dm * 10) / 10, text: `${fc.yes} 기분 평균 ${avg(y.map((c) => c.mood))} · ${fc.no} ${avg(n.map((c) => c.mood))}`, ny: y.length, nn: n.length });
    else if (Math.abs(ds) >= 0.5) items.push({ key: fc.key, what: 'stress', diff: Math.round(ds * 10) / 10, text: `${fc.yes} 스트레스 평균 ${avg(y.map((c) => c.stress))} · ${fc.no} ${avg(n.map((c) => c.stress))}`, ny: y.length, nn: n.length });
  });
  // 요일 — 가장 낮은 요일 (그 요일 기록이 2번 이상일 때)
  const byDow = Array.from({ length: 7 }, () => []);
  list.forEach((c) => byDow[dow(c.date)].push(c.mood));
  const all = avg(list.map((c) => c.mood));
  const low = byDow.map((l, i) => ({ i, n: l.length, a: avg(l) })).filter((x) => x.n >= 2).sort((a, b) => a.a - b.a)[0];
  if (low && all - low.a >= 0.7) items.push({ key: 'dow', what: 'mood', diff: Math.round((low.a - all) * 10) / 10, text: `${DOW_KO[low.i]}요일 기분이 평균보다 낮아요 (${low.a} · 전체 ${all})` });
  items.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  return { n: list.length, items: items.slice(0, 4) };
}

/* 앱 전체의 말투 — 힘든 시기엔 목표를 낮추고 부드럽게 */
export function toneOf(state, today) {
  const recent = (k) => { const t = lastTest(state, k); return t && diffDays(t.date, today) <= CHECK_EVERY + 7 ? t : null; };
  const p = recent('phq9'), g = recent('gad7');
  const tr = trend(state, today).now;
  if ((p && p.score >= 10) || (g && g.score >= 10) || lowStreak(state, today) >= 3 || safetyFlag(state, today)) return 'care';
  if ((p && p.score >= 5) || (g && g.score >= 5) || (tr.n >= 3 && (tr.mood <= 2.6 || tr.stress >= 3.8))) return 'gentle';
  return 'normal';
}

/* ── 작은 행동 (FRIDAY가 제안 → 보스가 적용) ── */
export const KINDS = { move: '몸', rest: '쉼', connect: '사람', reframe: '생각', sleep: '잠', joy: '즐거움' };
export function actionsOf(state, from, to) {
  return (state.mindActions || []).filter((a) => (!from || a.date >= from) && (!to || a.date <= to)).sort((a, b) => (a.date < b.date ? -1 : 1));
}
export function readAction(obj, today) {
  const a = obj && (obj.action || obj);
  if (!a || typeof a !== 'object') return null;
  const text = String(a.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!text) return null;
  let date = isYmd(a.when) ? a.when : a.when === 'tomorrow' ? addDays(today, 1) : today;
  if (date < today) date = today;
  if (date > addDays(today, 7)) date = addDays(today, 7);
  const min = Math.min(60, Math.max(1, Math.round(num(a.min, 10))));
  const kind = KINDS[a.kind] ? a.kind : 'rest';
  return { text, date, min, kind, why: String(a.why || '').slice(0, 120) };
}
export function addAction(state, a) {
  state.mindActions = state.mindActions || [];
  const rec = { id: uid(), text: a.text, date: a.date, min: a.min, kind: a.kind, why: a.why || '', done: false, at: new Date().toISOString() };
  state.mindActions.push(rec);
  return rec;
}

/* ── AI 에 줄 사실 — 메모·문항별 답은 넣지 않는다 ── */
export function mindFacts(state, today) {
  const L = [];
  L.push(`오늘 ${today} (${DOW_KO[dow(today)]}).`);
  if (state.settings.mindAI !== true) {
    L.push('보스가 마음 점수 공유를 켜지 않았다. 점수·기록은 모른다. 대화 내용만으로 이야기한다.');
    return L.join('\n');
  }
  const list = checkinsIn(state, addDays(today, -13), today);
  if (list.length) {
    L.push('최근 2주 저녁 체크인 (1~5, 스트레스는 높을수록 나쁨):');
    list.forEach((c) => {
      const tags = [];
      if (workoutDone(workoutOn(state, c.date))) tags.push('운동');
      if (shiftsOn(state, c.date).some((s) => s.kind !== 'tutor')) tags.push('근무');
      const sl = state.days[c.date] && state.days[c.date].sleep; if (sl != null) tags.push(`수면${sl}h`);
      L.push(`- ${fmtMD(c.date)} 기분${c.mood} 에너지${c.energy} 스트레스${c.stress}${tags.length ? ' · ' + tags.join('·') : ''}`);
    });
  } else L.push('최근 2주 체크인 기록이 없다.');
  const tr = trend(state, today);
  if (tr.now.n && tr.prev.n) L.push(`이번 7일 평균 기분 ${tr.now.mood}/스트레스 ${tr.now.stress} · 그 전 7일 ${tr.prev.mood}/${tr.prev.stress}`);
  const ls = lowStreak(state, today); if (ls >= 2) L.push(`기분 2 이하가 ${ls}일 연속.`);
  const pt = patterns(state, today);
  if (pt.items.length) { L.push('앱이 계산한 패턴(상관일 뿐 원인은 아님):'); pt.items.forEach((x) => L.push(`- ${x.text}`)); }
  ['phq9', 'gad7'].forEach((k) => {
    const l = testsOf(state, k).slice(-3);
    if (l.length) L.push(`${TESTS[k].name}(${TESTS[k].what}) 총점: ${l.map((t) => `${fmtMD(t.date)} ${t.score}점(${bandOf(k, t.score).band})`).join(' → ')}`);
  });
  const acts = actionsOf(state, addDays(today, -7), addDays(today, 7));
  if (acts.length) L.push(`최근 정한 작은 행동: ${acts.map((a) => `${fmtMD(a.date)} ${a.text}${a.done ? '(함)' : a.date < today ? '(못함)' : ''}`).join(' / ')}`);
  L.push(`앱 말투 단계: ${toneOf(state, today)} (care 면 목표를 낮추고 쉬는 쪽을 권한다).`);
  return L.join('\n');
}

const MIND_ROLE = '지금은 보스의 마음 코치다. 판단하지 않고 먼저 공감한다. 감정을 이름 붙여 되짚어 주고, 인지행동치료·행동 활성화에서 쓰는 쉬운 방법(생각 다시 보기, 아주 작은 행동, 수면·햇빛·움직임, 사람과 연결)을 일상 말로 권한다. 짧고 따뜻하게, 질문은 한 번에 하나.';
const MIND_RULES = [
  '진단명이나 약을 말하지 않는다. 자가점검 점수는 "흐름을 보는 숫자"로만 말한다.',
  'PHQ-9 이나 GAD-7 이 10점 이상이면, 겁주지 않고 학교 학생상담센터나 지역 정신건강복지센터(1577-0199) 같은 전문가와 이야기해 보길 한 번 권한다.',
  '죽음·자해 이야기가 나오면 다른 무엇보다 안전을 먼저: 지금 안전한지 묻고 109(자살예방상담전화)·1577-0199·위급하면 119 를 안내한다. 혼자 해결하라고 하지 않는다.',
  '운동·식단 목표를 더 하라고 밀지 않는다. 힘든 시기에는 "기본만 해도 충분하다"는 쪽으로.',
  '패턴은 상관일 뿐이라고 가볍게 짚는다. [사실]에 없는 기록을 지어내지 않는다.',
  '구체적인 작은 행동을 함께 정할 때가 되면 설명 뒤에 JSON 을 붙인다 (하나만, 10분 안팎, 오늘~7일 안):',
  '```json\n{"action":{"text":"짧은 행동","when":"YYYY-MM-DD","min":10,"kind":"move|rest|connect|reframe|sleep|joy","why":"한 문장"}}\n```',
  '아직 정할 때가 아니면 JSON 없이 대화한다.'
].join('\n');

export function mindChatPrompt(state, today, history, user) {
  const first = !history.length && !user;
  return buildChat({
    role: MIND_ROLE,
    facts: mindFacts(state, today),
    rules: MIND_RULES,
    history, user,
    task: first
      ? '대화를 시작한다. 최근 흐름을 한두 문장으로 부드럽게 짚고(기록이 없으면 생략), 요즘 마음이 어떤지 질문 하나를 한다. JSON 은 아직 붙이지 않는다.'
      : (crisisIn(user) ? '보스가 위기 표현을 했다. 앱이 이미 상담 번호를 보여 줬다. 따뜻하게 공감하고 지금 안전한지 묻고, 사람에게 연락하도록 부드럽게 권한다. JSON 은 붙이지 않는다.' : '보스의 말에 답한다. 필요하면 작은 행동 하나를 JSON 으로 제안한다.')
  });
}

export function mindWeekPrompt(state, today) {
  return buildChat({
    role: MIND_ROLE,
    facts: mindFacts(state, today),
    rules: MIND_RULES.split('\n').slice(0, 5).join('\n'),
    task: '이번 주 마음 돌아보기. "• "로 시작하는 3줄: ① 이번 주 흐름 한 줄(좋았던 점부터) ② 눈에 띄는 패턴 하나와 그 의미(없으면 기록을 이어 가자는 말) ③ 다음 주에 해 볼 아주 작은 것 하나.'
  });
}

export function testReplyPrompt(state, today, kind, score) {
  return buildChat({
    role: MIND_ROLE,
    facts: mindFacts(state, today),
    rules: MIND_RULES.split('\n').slice(0, 5).join('\n'),
    task: `보스가 방금 ${TESTS[kind].name}(${TESTS[kind].what}) 자가점검을 마쳤다: ${score}점(${bandOf(kind, score).band}). 지난 점수가 있으면 변화도 짚는다. 3문장 안으로, 점수를 판정하지 말고 지금 상태를 인정해 주고 이번 주 해 볼 것 하나를 권한다.`
  });
}
