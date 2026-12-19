/* ═══════════════════════════════════════════════════════════════════════
 * Winter Arc — 기간과 단계
 *
 * 12/21(월)부터 개강 전날(3/1)까지 71일. 첫날이 곧 1주차 월요일이라
 * 10주가 지나면 3/1 이 된다. 시작 전 며칠은 '준비' — 기록은 되지만 Arc 일수에는 들지 않는다.
 * 식단 단계: 적응기는 유지 칼로리(트레이너 방침), 가속·피크는 하루 약 500kcal 적게,
 * 설 연휴 주간은 훈련 디로드 + 유지 칼로리(다이어트 휴식).
 * ═══════════════════════════════════════════════════════════════════════ */
import { diffDays, addDays, weekStart } from './core.js';

export const ARC = { start: '2026-12-21', week1: '2026-12-21', end: '2027-03-01' };

export const PHASES = [
  { id: 'adapt',  name: '1단계 · 적응',     from: '2026-12-21', to: '2027-01-10', diet: 'maint', deload: false,
    focus: 'PT 마무리 · 리듬 만들기 · 유지 칼로리의 클린 식단' },
  { id: 'accel',  name: '2단계 · 가속',     from: '2027-01-11', to: '2027-01-31', diet: 'cut', deload: false,
    focus: '하루 약 500kcal 적게 · 근력 유지가 최우선' },
  { id: 'deload', name: '디로드 · 설 연휴', from: '2027-02-01', to: '2027-02-07', diet: 'maint', deload: true,
    focus: '훈련 볼륨 60% · 유지 칼로리로 쉬어가기' },
  { id: 'peak',   name: '3단계 · 피크',     from: '2027-02-08', to: '2027-02-28', diet: 'cut', deload: false,
    focus: '하루 약 500kcal 적게 · 마지막 3주' },
  { id: 'finish', name: '마무리',           from: '2027-03-01', to: '2027-03-01', diet: 'maint', deload: false,
    focus: '최종 인바디 · Arc 리포트' }
];

/* 시작 전 며칠 — 단계는 아니고, 시작 전 화면·브리핑에서만 쓴다 */
export const PREP = { id: 'prep', name: '시작 전 준비', from: null, to: null, diet: 'maint', deload: false,
  focus: '인바디 입력 · 첫 주 근무 일정 넣기 · 요일별 루틴 정하기' };

export function phaseOf(date) {
  return PHASES.find((p) => date >= p.from && date <= p.to) || null;
}

/* 날짜 → Arc 안에서의 위치 */
export function arcInfo(date) {
  const total = diffDays(ARC.start, ARC.end) + 1;
  if (date < ARC.start) {
    return { status: 'before', dToStart: diffDays(date, ARC.start), total, week: null, phase: PREP, dayN: 0, pct: 0, dLeft: diffDays(date, ARC.end) };
  }
  if (date > ARC.end) {
    return { status: 'after', total, week: 10, phase: PHASES[PHASES.length - 1], dayN: total, pct: 100, dLeft: 0 };
  }
  const dayN = diffDays(ARC.start, date) + 1;
  const week = date < ARC.week1 ? 0 : Math.min(10, Math.floor(diffDays(ARC.week1, date) / 7) + 1);
  return {
    status: 'active', total, dayN, week,
    phase: phaseOf(date),
    pct: Math.round((dayN / total) * 100),
    dLeft: diffDays(date, ARC.end)
  };
}

/* Arc 에 걸친 주(월요일 시작) 목록 */
export function arcWeeks() {
  const out = [];
  for (let ws = weekStart(ARC.start); ws <= ARC.end; ws = addDays(ws, 7)) out.push(ws);
  return out;
}

export function weekLabel(ws) {
  if (ws < ARC.week1) return '시작 전';
  const n = Math.floor(diffDays(ARC.week1, ws) / 7) + 1;
  return n > 10 ? '마무리' : `${n}주차`;
}
