/* ═══════════════════════════════════════════════════════════════════════
 * Winter Arc — FRIDAY 의 말
 *
 * 무엇을 말할지(숫자·순서·판단)는 전부 규칙이 정한다. AI 는 켜져 있을 때
 * 그 사실을 FRIDAY 말투로 다듬기만 하고, 꺼지거나 실패하면 이 문장이 그대로 나간다.
 * 말투: 침착하고 간결하게, 보고하듯. 호칭은 '보스'. 실패를 탓하지 않는다.
 * ═══════════════════════════════════════════════════════════════════════ */
import { addDays, weekStart, dow, spanHours, toMin, esc } from './core.js';
import { arcInfo, phaseOf, weekLabel } from './arc.js';
import { targets, SPLITS, workoutOn, workoutDone, proteinOf, mealCounts, weightTrend, rateAdvice } from './health.js';
import { targetsFor } from './nutrition.js';
import { toneOf } from './mind.js';
import { ensureWeek, weekProgress, shiftsOn, isTrain, chain, missedDays, proteinTarget } from './plan.js';

export function greeting(hour, name = '보스') {
  if (hour >= 4 && hour < 11) return `좋은 아침입니다, ${name}.`;
  if (hour >= 11 && hour < 17) return `${name}, 오후 브리핑입니다.`;
  if (hour >= 17 && hour < 22) return `수고 많으셨습니다, ${name}.`;
  return `늦은 시간이네요, ${name}.`;
}

/* 근무 시간에 맞춘 운동 시간 제안 */
export function trainWindow(state, date) {
  const sh = shiftsOn(state, date).filter((s) => s.kind === 'work');
  if (!sh.length) return null;
  const s = sh[0];
  const st = toMin(s.start);
  if (st != null && st >= 15 * 60) return `근무가 ${s.start}에 시작해요 — 출근 전 낮 시간에 운동하는 걸 추천해요.`;
  if (st != null && st < 12 * 60) return `오전 근무(${s.start}~${s.end}) 후 운동이에요. 퇴근 후 간단히 먹고 가요.`;
  return `근무 ${s.start}~${s.end} — 근무 전후로 1시간을 확보해 두세요.`;
}

/* ── 모닝 리포트 ──
 * events: 캘린더에서 읽은 오늘 일정(없으면 null = 연결 안 됨) */
export function morningReport(state, date, events, hour = 8) {
  const name = state.profile.name || '보스';
  const info = arcInfo(date);
  const phase = phaseOf(date) || info.phase;
  const ws = weekStart(date);
  const w = ensureWeek(state, ws);
  const prog = weekProgress(state, ws, date);
  const plan = w.plan[date] || 'rest';
  const t = targetsFor(state, date);
  const y = addDays(date, -1);
  const yRec = state.days[y] || {};
  const tRec = state.days[date] || {};
  const ch = chain(state, date);
  const missed = missedDays(state, date);
  const sun = dow(date) === 6;

  const status = info.status === 'before'
    ? `Winter Arc 시작까지 ${info.dToStart}일`
    : info.status === 'after'
      ? 'Winter Arc 완주 — 수고했어요'
      : `Arc ${info.dayN}일차 · ${weekLabel(ws)} · ${phase.name} · D-${info.dLeft}`;

  const sections = [];

  /* 어제 */
  const yl = [];
  const yWo = workoutOn(state, y);
  if (workoutDone(yWo)) yl.push(yWo.minimal ? '최소 버전 운동 완료 — 출석했습니다.' : `${SPLITS[yWo.split]?.name || '운동'} 완료${yWo.sets?.length ? ` · ${yWo.sets.length}세트` : ''}.`);
  if (tRec.sleep != null) yl.push(`수면 ${tRec.sleep}시간${tRec.sleep < 6 ? ' — 부족해요. 오늘 강도는 몸 상태 보고 정해요.' : ''}`);
  if (yRec.checkin) yl.push(`기분 ${yRec.checkin.mood}/5 · 에너지 ${yRec.checkin.energy}/5`);
  const yp = proteinOf(yRec);
  if (yp) yl.push(`단백질 ${yp}g / ${proteinTarget(state, y)}g`);
  if (yl.length) sections.push({ key: 'yesterday', title: '어제', lines: yl });

  /* 오늘 일정 */
  // 화면에는 제목까지, AI 에는 시간과 캘린더 이름만 (일정 제목은 개인 정보일 수 있어서)
  const tl = [], al = [];
  const shifts = shiftsOn(state, date);
  if (Array.isArray(events)) events.forEach((e) => {
    if (!e.allDay && shifts.some((s) => s.start === e.start && s.label === String(e.title).slice(0, 20))) return;   // 근무로 따로 적는다
    const when = e.allDay ? '종일' : `${e.start}–${e.end}`;
    tl.push(`${when} · ${e.title}${e.calName ? ` [${e.calName}]` : ''}`);
    al.push(`${when} · ${e.calName || '일정'}`);
  });
  shifts.forEach((s) => {
    const k = s.kind === 'tutor' ? '과외' : '근무';
    tl.push(`${s.start}–${s.end} · ${k}${s.label ? ` (${s.label})` : ''} · ${spanHours(s.start, s.end)}시간`);
    al.push(`${s.start}–${s.end} · ${k} · ${spanHours(s.start, s.end)}시간`);
  });
  const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  tl.sort(order); al.sort(order);
  if (!tl.length) { const m = events === null ? '캘린더가 연결되지 않았어요. 일정은 「이번 주」에서 넣을 수 있어요.' : '등록된 일정이 없어요.'; tl.push(m); al.push(m); }
  sections.push({ key: 'schedule', title: '오늘 일정', lines: tl, aiLines: al });

  /* 운동 */
  const wl = [];
  const tWo = workoutOn(state, date);
  if (workoutDone(tWo)) wl.push('오늘 운동은 이미 기록됐어요. 좋습니다.');
  else if (isTrain(plan)) {
    wl.push(`${SPLITS[plan].name}${phase.deload ? ' (디로드 — 무게 10%↓, 세트 줄여서)' : ''}${SPLITS[plan].cardio ? ' + 복근 + 유산소 20~30분' : ''}`);
    const tw = trainWindow(state, date); if (tw) wl.push(tw);
    if (state.profile.ptLeft > 0) wl.push(`PT ${state.profile.ptLeft}회 남음 — PT 날은 트레이너 루틴이 우선이에요.`);
  } else wl.push(sun ? '휴식일. 일요일은 회복과 자유식입니다.' : '휴식일. 가벼운 걷기면 충분해요.');
  const wAi = wl.slice();                                   // 마음 상태는 보스가 공유를 켰을 때만 AI 로
  if (isTrain(plan) && !workoutDone(tWo) && toneOf(state, date) === 'care') {
    wl.push('요즘 마음이 지쳐 있어요. 오늘은 최소 버전(20분)만 해도 충분해요 — 출석이 목표예요.');
    if (state.settings.mindAI === true) wAi.push('보스가 요즘 지쳐 있음 — 최소 버전도 충분하다고 말해 줄 것');
  }
  sections.push({ key: 'workout', title: '운동', lines: wl, aiLines: wAi });

  /* 식단 */
  const nl = [];
  if (t) {
    if (sun) nl.push('오늘은 자유식. 단백질만 챙기면 계획대로예요.');
    else nl.push(`${t.src === 'friday' ? `「${t.plan.label}」` : t.cut ? '감량기' : '유지기'} 목표 약 ${t.kcal.toLocaleString()}kcal · 단백질 ${t.protein}g${t.src === 'friday' ? '' : ' (기본 계산값 — 식단 탭에서 FRIDAY와 정해요)'}`);
    if (!sun) nl.push('일반식 한 끼가 생겨도 괜찮아요 — 다음 끼니 단백질만 맞추면 됩니다.');
  } else nl.push('프로필(키·출생 연도·체중)을 넣으면 칼로리·단백질 목표를 계산해요.');
  const tr = weightTrend(state, date);
  const ra = rateAdvice(tr, phase);
  if (tr && tr.avg7) nl.push(`7일 평균 체중 ${tr.avg7}kg${tr.ratePct != null ? ` (주당 ${tr.ratePct > 0 ? '+' : ''}${tr.ratePct}%)` : ''}${ra ? ` — ${ra.text}` : ''}`);
  sections.push({ key: 'food', title: '식단', lines: nl });

  /* 이번 주 */
  const m = prog.metrics;
  sections.push({
    key: 'week', title: '이번 주',
    lines: [`운동 ${m.workout.done}/${m.workout.base}회 (도전 ${m.workout.stretch}) · 단백질 ${m.protein.done}/${m.protein.base}일 · 체크인 ${m.checkin.done}/${m.checkin.base}일`]
  });

  /* 오늘의 세 가지 — 작게. 힘든 날이면 더 작게 */
  const focus = [];
  if (tRec.hard) focus.push('최소 버전 20분 — 시작만 하면 성공');
  else if (isTrain(plan) && !workoutDone(tWo)) focus.push(`${SPLITS[plan].short} 운동`);
  else focus.push(sun ? '푹 쉬기' : '20분 걷기');
  focus.push(t ? `단백질 ${t.protein}g` : '프로필 채우기');
  focus.push('자기 전 30초 체크인');

  /* 한마디 */
  let line;
  if (missed.length) line = '지난 세션이 비어 있네요. 문제없습니다 — 아래에서 이번 주를 다시 맞추죠.';
  else if (ch.atRisk) line = '어제는 비었어요. 오늘 하나만 하면 기록은 이어집니다. 두 번 연속만 피하면 돼요.';
  else if (info.status === 'before') line = '시작 전에 계획은 작게 잡아 두세요. 크게 벌리는 것보다 끝까지 가는 게 이깁니다.';
  else if (m.workout.level === 'stretch') line = '이번 주 도전 목표까지 채웠어요. 남은 날은 회복도 훈련입니다.';
  else if (m.workout.level === 'base') line = '기본 목표 달성. 여기서부터는 보너스예요.';
  else if (ch.days >= 7) line = `${ch.days}일째 이어지고 있어요. 완벽하지 않아도 꾸준함이 이깁니다.`;
  else line = '오늘 할 일은 세 가지뿐이에요. 하나씩 가죠.';

  return { greeting: greeting(hour, name), status, sections, focus, line, chain: ch, missed, plan, phase };
}

/* AI 에게는 숫자와 사실만 보낸다. 메모·일기 원문은 보내지 않는다 */
export function aiPrompt(report) {
  const facts = report.sections.map((s) => `[${s.title}] ${(s.aiLines || s.lines).join(' / ')}`).join('\n');
  return `너는 사용자의 개인 AI 비서 FRIDAY다. 침착하고 간결하게, 상황을 보고하듯 말한다. 호칭은 "보스". 약간의 위트는 좋지만 과장·이모지·영어 섞기는 하지 않는다. 실패나 빠진 날을 탓하지 않고, 작게 다시 시작하도록 돕는다. 의학적 진단이나 처방은 하지 않는다.
아래 사실만 사용해서 오늘 아침 브리핑을 한국어 2~3문장으로 써라. 숫자를 바꾸거나 없는 사실을 지어내지 마라. 목록·제목 없이 문장만.

상태: ${report.status}
${facts}
오늘 할 일: ${report.focus.join(', ')}`;
}

/* ── 놓친 날 대응 ── */
export const RECOVERY_LINES = {
  time: '시간이 모자란 건 의지 문제가 아니라 일정 문제예요. 일정을 바꾸면 됩니다.',
  tired: '피곤한 날 쉬는 건 계획의 일부예요. 회복도 훈련입니다.',
  mood: '의욕은 행동 뒤에 따라오는 경우가 많아요. 시작을 아주 작게 만들죠.',
  schedule: '일정이 바뀌면 계획도 바뀌는 게 정상이에요. 다시 배치하겠습니다.',
  sick: '아플 땐 쉬는 게 정답이에요. 회복하고 나서 최소 버전부터 갑니다.',
  forgot: '깜빡하는 건 시스템으로 막을 수 있어요. 알림과 준비물로 해결하죠.'
};

export function recoveryIntro(missed, twoInRow) {
  if (twoInRow) return '이틀 연속 비었어요. 여기가 갈림길입니다 — 오늘 아주 작게라도 하면 다시 궤도예요. 자책은 필요 없습니다.';
  return missed.length > 1
    ? `이번 주 ${missed.length}번의 세션이 비어 있어요. 괜찮습니다. 계획은 바꾸라고 있는 거예요.`
    : '지난 세션이 비어 있어요. 괜찮습니다. 계획은 바꾸라고 있는 거예요.';
}

/* ── 흔들릴 때 볼 원칙 ── */
export const MINDSET = [
  { t: '기본 목표만 채워도 성공이다', d: '기본 목표는 컨디션 나쁜 주에도 할 수 있는 양이에요. 도전 목표는 보너스입니다.' },
  { t: '한 번은 사고, 두 번은 패턴', d: '하루 빠지는 건 아무 일도 아니에요. 두 번 연속만 막으면 습관은 살아 있어요.' },
  { t: '최소 버전도 출석이다', d: '20분짜리 운동도, 체크인 한 줄도 기록이 이어지는 하루예요. 0과 1의 차이가 1과 5의 차이보다 큽니다.' },
  { t: '계획을 고치는 건 포기가 아니라 운영이다', d: '알바 일정이 바뀌면 운동 일정도 바뀌는 게 정상이에요. 고집하다 무너지는 것보다 고쳐서 계속 가는 게 이깁니다.' },
  { t: '자책 대신 다정하게', d: '실패한 뒤 자신을 다정하게 대한 사람이 오히려 더 개선하려 애썼다는 연구가 있어요 (Breines & Chen, 2012, Personality and Social Psychology Bulletin).' },
  { t: '"~하면 ~한다"로 정해 두기', d: '언제·어디서 할지 미리 정해 두면 실행률이 올라가요 (Gollwitzer, 1999, American Psychologist). 예: 근무 있는 날엔 출근 전 40분.' },
  { t: '비교 대상은 지난주의 나', d: '다른 사람의 하이라이트와 내 평범한 하루를 비교하지 않아요. 지난주보다 하나 나으면 충분합니다.' },
  { t: '감정은 날씨다', d: '기분이 가라앉는 날도 지나가요. 기록해 두고, 그날 할 수 있는 만큼만 합니다.' }
];

export const VERDICT = {
  strong: { title: '탄탄한 한 주', text: '세 가지 모두 기본 목표 이상이에요. 다음 주도 같은 리듬이면 충분합니다.' },
  steady: { title: '계획대로 가는 중', text: '세 가지 중 두 개를 지켰어요. 완벽할 필요는 없습니다 — 이게 지속 가능한 페이스예요.' },
  adjust: { title: '조정하는 주', text: '하나만 지켰어요. 목표가 지금 생활에 비해 컸다는 신호예요. 줄여서 다시 갑니다.' },
  reset: { title: '다시 시작하는 주', text: '이번 주는 쉬어 갔어요. 괜찮습니다. 다음 주는 아주 작게 — 기본 목표를 낮춰서 다시 시작해요.' }
};

export function reviewText(review) {
  const v = VERDICT[review.verdict];
  return { title: v.title, text: v.text };
}

export { esc };
