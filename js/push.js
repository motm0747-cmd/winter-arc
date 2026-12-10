/* 알림 문구 미리 계산 — 서버(arc-push)는 시간 맞춰 배달만 하고, 내용은 앱이 만든다.
 * 7일치를 state.pushPlan 에 넣어 동기화한다. 잠금화면에 보이므로 민감한 내용(기분·점수·메모)은 넣지 않는다. */
import { addDays, weekStart, toMin, pad } from './core.js';
import { arcInfo, phaseOf } from './arc.js';
import { SPLITS } from './health.js';
import { proteinTarget, shiftsOn, isTrain } from './plan.js';
import { actionsOf } from './mind.js';

export const PUSH_DEFAULT = { on: false, morning: '08:00', evening: '21:30', morningOn: true, eveningOn: true };
export function pushOf(state) { return { ...PUSH_DEFAULT, ...(state.settings.push || {}) }; }

/* 저녁 알림은 근무가 끝난 뒤로 미룬다 (끝나고 30분 뒤, 23:30 까지) */
export function eveningAt(state, date, base) {
  let at = toMin(base) ?? 1290;
  shiftsOn(state, date).forEach((s) => {
    let e = toMin(s.end); if (e == null) return;
    const st = toMin(s.start) ?? 0;
    if (e <= st) e += 1440;                         // 자정 넘기는 근무
    if (e + 30 > at) at = e + 30;
  });
  at = Math.min(Math.ceil(at / 30) * 30, 23 * 60 + 30);
  return `${pad(Math.floor(at / 60))}:${pad(at % 60)}`;
}

export function buildPushPlan(state, today, days = 7) {
  const set = pushOf(state);
  const out = {};
  for (let i = 0; i < days; i++) {
    const d = addDays(today, i);
    const info = arcInfo(d);
    if (info.status === 'after') break;
    const w = state.weeks[weekStart(d)];
    const split = w && w.plan ? w.plan[d] : null;
    const parts = [];
    if (split) parts.push(isTrain(split) ? `${SPLITS[split].name}${phaseOf(d)?.deload ? ' (디로드)' : ''}` : '휴식일');
    const pt = proteinTarget(state, d);
    parts.push(`단백질 ${pt}g`);
    const sh = shiftsOn(state, d).filter((s) => s.kind !== 'tutor');
    if (sh.length) parts.push(`근무 ${sh[0].start}`);
    const acts = actionsOf(state, d, d).filter((a) => !a.done);
    if (acts.length) parts.push(`작은 행동 ${acts.length}개`);
    const title = info.status === 'before' ? `Winter Arc 시작까지 D-${info.dToStart}` : `FRIDAY · D-${info.dLeft} ${info.phase?.name || ''}`.trim();
    out[d] = { morning: { title, body: parts.join(' · ') }, protein: pt, eveningAt: eveningAt(state, d, set.evening) };
  }
  return out;
}

/* 바뀐 경우에만 저장 (렌더마다 불러도 된다) */
export function refreshPushPlan(state, today) {
  if (!pushOf(state).on) return false;
  const next = buildPushPlan(state, today);
  if (JSON.stringify(next) === JSON.stringify(state.pushPlan || {})) return false;
  state.pushPlan = next;
  return true;
}
