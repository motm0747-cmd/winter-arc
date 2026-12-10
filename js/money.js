/* ═══════════════════════════════════════════════════════════════════════
 * 머니 에이전트 — 근무 일정으로 월급 추정 · FRIDAY Flow 가계부 읽기 · 저축 목표 가능성
 *
 * 규칙 (모두 「돈 → 급여 설정」에서 바꿀 수 있다)
 *  · 최저임금: 2026년 10,320원, 2027년 10,700원 (최저임금위원회 고시)
 *  · 휴게시간: 4시간 이상 30분, 8시간 이상 1시간 (근로기준법 제54조) — 무급으로 빼는 게 기본
 *  · 야간수당: 22시~06시 근무에 통상임금의 50% 가산 (근로기준법 제56조, 5인 이상 사업장)
 *  · 주휴수당: 한 주 소정근로 15시간 이상이면 (주 시간/40)×8시간분 (근로기준법 제55조·시행령)
 *              — 그 주에 빠짐없이 나갔다고 가정
 *  · 4대보험(근로자 몫): 국민연금 2026 4.75%·2027 5%, 건강보험 3.595%(2026·2027 동결),
 *              장기요양 = 건강보험료 × 13.14%(2026)·13.90%(2027), 고용보험 0.9%
 *              월 60시간 미만이면 대상이 아닐 수 있다
 *  · 소득세: 이 정도 월급(약 106만 원 미만)이면 간이세액표상 0원 — 넘으면 '확인 필요'로 둔다
 * 숫자는 모두 '추정'이다. 실제 급여명세서와 다르면 설정을 고친다.
 * Flow 데이터는 읽기만 한다. 고치거나 저장하지 않는다(가계부는 Flow 에서).
 * ═══════════════════════════════════════════════════════════════════════ */
import { num, addDays, weekStart, spanHours, toMin, isYmd, parseYmd, ymd, diffDays } from './core.js';
import { ARC } from './arc.js';
import { SYNC_DAYS } from './calendars.js';
import { buildChat } from './friday.js';

export const WAGE = { 2026: 10320, 2027: 10700 };
export const RATES = {
  2026: { pension: 0.0475, health: 0.03595, ltcOfHealth: 0.1314, employ: 0.009 },
  2027: { pension: 0.05, health: 0.03595, ltcOfHealth: 0.1390, employ: 0.009 }
};
export const TAX_FREE_UNDER = 1060000;

/* 급여명세서 보정 {ym, actual, ratio} — 비율은 0.6~1.4 로 제한 */
export function calibOf(state) {
  const c = state.money && state.money.calib;
  if (!c || !/^\d{4}-\d{2}$/.test(c.ym) || !(num(c.actual) > 0) || !(num(c.ratio) > 0)) return null;
  return { ym: c.ym, actual: Math.round(num(c.actual)), ratio: Math.min(1.4, Math.max(0.6, num(c.ratio))) };
}
export function makeCalib(state, ym, actual, today) {
  const a = Math.round(num(actual, 0));
  if (!(a >= 10000 && a <= 10000000)) return { error: '받은 금액을 확인해 주세요 (1만~1,000만 원)' };
  const est = monthPay(state, ym, today, { raw: true });
  if (!(est.raw > 0)) return { error: '그 달의 근무 기록이 없어 비교할 수 없어요' };
  const r = a / est.raw;
  if (r < 0.6 || r > 1.4) return { error: `추정(${est.raw.toLocaleString('ko-KR')}원)과 차이가 너무 커요. 시급·4대보험 시작일·근무 기록을 먼저 확인해 주세요`, est: est.raw };
  return { calib: { ym, actual: a, ratio: Math.round(r * 1000) / 1000, est: est.raw, at: new Date().toISOString() } };
}

export function moneyOf(state) {
  const m = state.money || {};
  return {
    hourly: num(m.hourly) || null,              // 비우면 연도별 최저임금
    unpaidBreak: m.unpaidBreak !== false,
    nightPay: m.nightPay !== false,
    holidayPay: m.holidayPay !== false,
    insuredFrom: isYmd(m.insuredFrom) ? m.insuredFrom : '',
    payDay: Math.min(28, Math.max(1, Math.round(num(m.payDay, 10)))),
    tutorRate: Math.max(0, Math.round(num(m.tutorRate, 30000))),
    weeklyWork: num(m.weeklyWork) != null && m.weeklyWork !== '' ? num(m.weeklyWork) : null,   // 앞으로의 주당 알바 시간(비우면 최근 평균)
    weeklyTutor: num(m.weeklyTutor) != null && m.weeklyTutor !== '' ? num(m.weeklyTutor) : null,
    goal: m.goal && num(m.goal.amount) > 0 ? m.goal : null
  };
}

const yearOf = (d) => +String(d).slice(0, 4);
export const wageOn = (date, m) => m.hourly || WAGE[yearOf(date)] || WAGE[2027];
export const ratesOn = (date) => RATES[yearOf(date)] || RATES[2027];
export const breakHours = (h) => (h >= 8 ? 1 : h >= 4 ? 0.5 : 0);

/* 22:00~06:00 과 겹치는 시간 */
export function nightHours(start, end) {
  let s = toMin(start), e = toMin(end);
  if (s == null || e == null) return 0;
  if (e <= s) e += 1440;
  const wins = [[0, 360], [1320, 1800], [1800, 1800 + 360]];
  let m = 0;
  wins.forEach(([a, b]) => { m += Math.max(0, Math.min(e, b) - Math.max(s, a)); });
  return m / 60;
}

export function shiftPay(sh, m) {
  const h = spanHours(sh.start, sh.end);
  if (!h) return { hours: 0, pay: 0, base: 0, night: 0 };
  if (sh.kind === 'tutor') return { hours: h, pay: Math.round(h * m.tutorRate), base: Math.round(h * m.tutorRate), night: 0, tutor: true };
  const paid = Math.max(0, h - (m.unpaidBreak ? breakHours(h) : 0));
  const w = wageOn(sh.date, m);
  const nightH = Math.min(paid, nightHours(sh.start, sh.end) * (paid / h));
  const base = Math.round(paid * w);
  const night = m.nightPay ? Math.round(nightH * w * 0.5) : 0;
  return { hours: paid, base, night, pay: base + night, nightH };
}

const ymOf = (d) => String(d).slice(0, 7);
const monthDays = (ym) => { const [y, mo] = ym.split('-').map(Number); return new Date(y, mo, 0).getDate(); };
const monthEnd = (ym) => `${ym}-${String(monthDays(ym)).padStart(2, '0')}`;
export const nextYm = (ym) => { const [y, mo] = ym.split('-').map(Number); const d = new Date(y, mo, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const payDateOf = (ym, m) => `${nextYm(ym)}-${String(m.payDay).padStart(2, '0')}`;

/* 앞으로의 주당 시간 — 설정값, 없으면 최근 4주(알고 있는 근무까지) 평균 */
export function weeklyHours(state, today, kind) {
  const m = moneyOf(state);
  const set = kind === 'tutor' ? m.weeklyTutor : m.weeklyWork;
  if (set != null) return set;
  const known = addDays(today, SYNC_DAYS - 1);
  const from = addDays(known, -27);
  const h = (state.shifts || []).filter((s) => s.kind === kind && s.date >= from && s.date <= known)
    .reduce((a, s) => a + spanHours(s.start, s.end), 0);
  return Math.round((h / 4) * 10) / 10;
}

/* 한 달 근무 → 세전·공제·실수령 (일정에 없는 앞날은 주당 평균으로 추정) */
export function monthPay(state, ym, today, opts = {}) {
  const m = moneyOf(state);
  const known = addDays(today, SYNC_DAYS - 1);
  const first = `${ym}-01`, last = monthEnd(ym);
  const shifts = (state.shifts || []).filter((s) => ymOf(s.date) === ym && s.kind === 'work');
  let hours = 0, base = 0, night = 0, nightH = 0;
  shifts.forEach((s) => { const p = shiftPay(s, m); hours += p.hours; base += p.base; night += p.night; nightH += p.nightH || 0; });
  // 앞날 추정
  let estH = 0, estPay = 0;
  if (last > known) {
    const wk = weeklyHours(state, today, 'work');
    const startD = known >= first ? addDays(known, 1) : first;
    const n = diffDays(startD, last) + 1;
    const perShift = 5;                                          // 추정 근무 한 번의 길이(휴게 차감 계산용)
    const raw = (wk / 7) * n;
    const paid = m.unpaidBreak ? raw * (1 - breakHours(perShift) / perShift) : raw;
    estH = Math.round(paid * 10) / 10;
    estPay = Math.round(paid * wageOn(last, m));
  }
  // 주휴수당: 주의 마지막 날(일요일)이 이 달에 있는 주
  let holiday = 0;
  const holidayWeeks = [];
  if (m.holidayPay) {
    let ws = weekStart(first);
    while (ws <= last) {
      const sun = addDays(ws, 6);
      if (sun >= first && sun <= last) {
        let wh = 0;
        if (sun <= known) {
          (state.shifts || []).forEach((s) => { if (s.kind === 'work' && s.date >= ws && s.date <= sun) wh += shiftPay(s, m).hours; });
        } else wh = weeklyHours(state, today, 'work') * (m.unpaidBreak ? 0.9 : 1);
        if (wh >= 15) { const hp = Math.round((Math.min(wh, 40) / 40) * 8 * wageOn(sun, m)); holiday += hp; holidayWeeks.push({ ws, hours: Math.round(wh * 10) / 10, pay: hp, est: sun > known }); }
      }
      ws = addDays(ws, 7);
    }
  }
  const gross = base + night + estPay + holiday;
  const totalH = hours + estH;
  const insured = m.insuredFrom && m.insuredFrom <= last;
  const notes = [];
  let ded = { pension: 0, health: 0, ltc: 0, employ: 0, tax: 0 };
  if (insured) {
    if (totalH < 60) notes.push('월 60시간 미만이면 4대보험 대상이 아닐 수 있어요 (공제 0원으로 계산).');
    else {
      const r = ratesOn(last);
      const f10 = (x) => Math.floor(x / 10) * 10;
      const health = f10(gross * r.health);
      ded = { pension: f10(gross * r.pension), health, ltc: f10(health * r.ltcOfHealth), employ: f10(gross * r.employ), tax: 0 };
    }
  }
  if (gross >= TAX_FREE_UNDER) notes.push('월 106만 원을 넘으면 소득세가 조금 생길 수 있어요 (간이세액표 확인).');
  const dedSum = ded.pension + ded.health + ded.ltc + ded.employ + ded.tax;
  // 급여명세서 보정 — 실제로 받은 달은 그 금액 그대로, 다른 달은 같은 비율로
  const raw = gross - dedSum, cb = opts.raw ? null : calibOf(state);
  let net = raw, calibrated = false;
  if (cb && raw > 0) {
    if (cb.ym === ym) { net = cb.actual; calibrated = 'actual'; }
    else { net = Math.round((raw * cb.ratio) / 10) * 10; calibrated = 'ratio'; notes.push(`${+cb.ym.slice(5)}월 급여명세서 기준으로 ×${cb.ratio} 보정했어요.`); }
  }
  return {
    ym, payDate: payDateOf(ym, m), shifts: shifts.length,
    hours: Math.round(hours * 10) / 10, estHours: estH, base, night, estPay, holiday, holidayWeeks,
    gross, ded, dedSum, raw, net, calibrated, insured: !!insured, notes,
    estimated: calibrated !== 'actual' && (estPay > 0 || holidayWeeks.some((w) => w.est))
  };
}

export function monthTutor(state, ym, today) {
  const m = moneyOf(state);
  const known = addDays(today, SYNC_DAYS - 1);
  const list = (state.shifts || []).filter((s) => s.kind === 'tutor' && ymOf(s.date) === ym);
  let hours = 0; list.forEach((s) => { hours += spanHours(s.start, s.end); });
  let estH = 0;
  const last = monthEnd(ym), first = `${ym}-01`;
  if (last > known) {
    const startD = known >= first ? addDays(known, 1) : first;
    estH = Math.round(((weeklyHours(state, today, 'tutor') / 7) * (diffDays(startD, last) + 1)) * 10) / 10;
  }
  return { ym, hours: Math.round(hours * 10) / 10, estHours: estH, pay: Math.round((hours + estH) * m.tutorRate), estimated: estH > 0 };
}

/* Arc 동안 들어올 돈 — 알바는 다음 달 급여일, 과외는 그 달 */
export function arcIncome(state, today) {
  const months = [];
  let ym = ymOf(today < ARC.start ? today : ARC.start);
  const endYm = ymOf(ARC.end);
  while (ym <= endYm) { months.push(ym); ym = nextYm(ym); }
  const prevYm = (() => { const [y, mo] = ymOf(today).split('-').map(Number); const d = new Date(y, mo - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
  const rows = [...new Set([prevYm, ...months])].sort().map((x) => ({ work: monthPay(state, x, today), tutor: monthTutor(state, x, today) }));
  return rows;
}

/* 오늘부터 기한까지 들어올 돈 합계 (추정) */
export function incomeUntil(state, today, due) {
  let sum = 0;
  const parts = [];
  arcIncomeRange(state, today, due).forEach((r) => {
    if (r.work.payDate > today && r.work.payDate <= due && r.work.net > 0) { sum += r.work.net; parts.push({ what: `${+r.work.ym.slice(5)}월 알바 급여 (${r.work.payDate.slice(5).replace('-', '/')})`, amt: r.work.net, est: r.work.estimated }); }
    const tutorLeft = tutorBetween(state, r.tutor.ym, today, due);
    if (tutorLeft > 0) { sum += tutorLeft; parts.push({ what: `${+r.tutor.ym.slice(5)}월 과외`, amt: tutorLeft, est: r.tutor.estimated }); }
  });
  return { sum, parts };
}
function arcIncomeRange(state, today, due) {
  const out = [];
  let [y, mo] = today.split('-').map(Number);
  let d = new Date(y, mo - 2, 1);
  for (let i = 0; i < 18; i++) {
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (`${ym}-01` > due) break;
    out.push({ work: monthPay(state, ym, today), tutor: monthTutor(state, ym, today) });
    d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  }
  return out;
}
function tutorBetween(state, ym, from, to) {
  const m = moneyOf(state);
  const t = monthTutor(state, ym, from);
  const first = `${ym}-01`, last = monthEnd(ym);
  if (last <= from || first > to) return 0;
  // 확정 과외 중 from 이후, 그리고 추정분은 기간 비율로
  const done = (state.shifts || []).filter((s) => s.kind === 'tutor' && ymOf(s.date) === ym && s.date > from && s.date <= to)
    .reduce((a, s) => a + spanHours(s.start, s.end), 0);
  const estRatio = t.estHours ? Math.min(1, (diffDays(from > first ? from : first, to < last ? to : last) + 1) / monthDays(ym)) : 0;
  return Math.round((done + t.estHours * estRatio) * m.tutorRate);
}

/* ── FRIDAY Flow 가계부 요약 (읽기 전용) ── */
export async function fetchFlow() {
  const sy = globalThis.Sync;
  if (!sy || !sy.client || !sy.signedIn || !sy.signedIn()) throw new Error('로그인해야 Flow 가계부를 읽을 수 있어요');
  const { data, error } = await sy.client.from('flow_state').select('data, updated_at').limit(1).maybeSingle();
  if (error) throw new Error(error.message || 'Flow 데이터를 읽지 못했어요');
  if (!data || !data.data) throw new Error('Flow 가계부 데이터가 아직 없어요');
  return { data: data.data, updatedAt: data.updated_at };
}

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
export function summarizeFlow(raw, today) {
  const S = isObj(raw) ? raw : {};
  const tx = Array.isArray(S.tx) ? S.tx.filter((t) => t && typeof t.date === 'string' && Number.isFinite(+t.amount)) : [];
  const ym = ymOf(today);
  const tot = (m) => {
    let inc = 0, exp = 0;
    tx.forEach((t) => { if (ymOf(t.date) !== m) return; if (t.type === 'income') inc += +t.amount; else if (t.type === 'expense') exp += +t.amount; else if (t.type === 'discount') exp -= +t.amount; });
    return { ym: m, inc: Math.round(inc), exp: Math.round(exp) };
  };
  const prev = []; let p = ym;
  for (let i = 0; i < 3; i++) { const [y, mo] = p.split('-').map(Number); const d = new Date(y, mo - 2, 1); p = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; prev.push(tot(p)); }
  const cur = tot(ym);
  const day = +today.slice(8, 10), days = monthDays(ym);
  const cats = {};
  tx.forEach((t) => { if (t.type === 'expense' && ymOf(t.date) === ym) cats[t.cat || '기타'] = (cats[t.cat || '기타'] || 0) + +t.amount; });
  const topCats = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, a]) => [String(c).slice(0, 12), Math.round(a)]);
  const fixed = Array.isArray(S.fixed) ? S.fixed.filter((f) => f && f.active !== false && (!f.to || f.to >= `${ym}-01`) && (!f.from || f.from <= monthEnd(ym))) : [];
  const fixedExp = Math.round(fixed.filter((f) => (f.kind || 'expense') === 'expense').reduce((a, f) => a + (+f.amount || 0), 0));
  const accs = Array.isArray(S.accounts) ? S.accounts : [];
  const accKRW = (a) => ((a.cur || 'KRW') === 'KRW' ? +a.balance || 0 : 0);
  const cash = Math.round(accs.filter((a) => ['checking', 'deposit', 'saving'].includes(a.type)).reduce((s, a) => s + accKRW(a), 0));
  const goals = (Array.isArray(S.goals) ? S.goals : []).slice(0, 6).map((g) => {
    const acc = g.accountId && accs.find((a) => a.id === g.accountId);
    return { name: String(g.name || '목표').slice(0, 20), target: Math.round(+g.target || 0), saved: Math.round(acc ? accKRW(acc) : +g.saved || 0), due: isYmd(g.due) ? g.due : '' };
  });
  const full = prev.filter((x) => x.exp > 0 || x.inc > 0);
  const avgExp = full.length ? Math.round(full.reduce((a, x) => a + x.exp, 0) / full.length) : null;
  const pace = day >= 3 ? Math.round((cur.exp / day) * days) : null;      // 이번 달 이 속도면
  const incCats = {};
  tx.forEach((t) => { if (t.type === 'income' && prev.concat(cur).some((x) => x.ym === ymOf(t.date))) incCats[t.cat || '기타수입'] = (incCats[t.cat || '기타수입'] || 0) + +t.amount; });
  return { at: new Date().toISOString(), ym, day, days, cur, prev, avgExp, pace, topCats, fixedExp, cash, goals, txCount: tx.length, incCats: Object.entries(incCats).map(([c, a]) => [c, Math.round(a)]) };
}

/* 앞으로 나갈 돈 추정: Flow 최근 평균(없으면 이번 달 속도) × 남은 기간 */
export function spendUntil(flow, today, due) {
  if (!flow) return null;
  const monthly = flow.avgExp || flow.pace;
  if (!monthly) return null;
  const days = Math.max(0, diffDays(today, due));
  return { monthly, sum: Math.round((monthly / 30.4) * days) };
}

/* 저축 목표 가능성 — 규칙으로 계산 */
export function goalCheck(state, flow, today) {
  const m = moneyOf(state);
  const g = m.goal;
  if (!g) return null;
  const due = isYmd(g.due) ? g.due : ARC.end;
  const have = Math.max(0, Math.round(num(g.start, 0)));
  const need = Math.max(0, Math.round(num(g.amount)) - have);
  const inc = incomeUntil(state, today, due);
  const out = spendUntil(flow, today, due);
  const days = Math.max(1, diffDays(today, due));
  const weeks = Math.max(1, Math.ceil(days / 7));
  const room = out ? inc.sum - out.sum : null;              // 들어올 돈 − 나갈 돈
  let level = 'unknown', text = 'Flow 가계부를 불러오면 가능성을 계산해요.';
  if (room != null) {
    const ratio = need ? room / need : 9;
    if (ratio >= 1.2) { level = 'ok'; text = '지금 페이스면 여유 있게 가능해요.'; }
    else if (ratio >= 1) { level = 'tight'; text = '가능하지만 빠듯해요. 지출이 조금만 늘어도 어려워져요.'; }
    else if (ratio >= 0.7) { level = 'stretch'; text = `약 ${Math.round(need - room).toLocaleString('ko-KR')}원이 모자라요. 지출을 줄이거나 근무를 조금 늘리면 돼요.`; }
    else { level = 'hard'; text = '지금 계획으로는 어려워요. 목표나 기한을 조정하는 게 좋아요.'; }
  }
  return { goal: g, due, need, have, inc, out, room, perWeek: Math.ceil(need / weeks / 1000) * 1000, weeks, level, text };
}

/* ── FRIDAY 에게 줄 사실 (메모·가게 이름 같은 원문은 보내지 않는다) ── */
const won = (n) => (n == null ? '?' : `${Math.round(n).toLocaleString('ko-KR')}원`);
export function moneyFacts(state, flow, today) {
  const m = moneyOf(state);
  const rows = arcIncome(state, today);
  const gc = goalCheck(state, flow, today);
  const lines = [
    `오늘 ${today}. Arc 기간 ${ARC.start}~${ARC.end}.`,
    `급여 규칙: 시급 ${m.hourly ? won(m.hourly) : '최저임금(2026 10,320원·2027 10,700원)'}, 휴게 무급 ${m.unpaidBreak ? '예' : '아니오'}, 야간수당 ${m.nightPay ? '예' : '아니오'}, 주휴수당 ${m.holidayPay ? '15시간 이상 주에 반영' : '안 함'}, 4대보험 ${m.insuredFrom ? `${m.insuredFrom}부터` : '없음'}, 급여일 매달 ${m.payDay}일(전달 근무분), 과외 시급 ${won(m.tutorRate)}`,
    `앞으로 주당 시간(추정): 알바 ${weeklyHours(state, today, 'work')}시간, 과외 ${weeklyHours(state, today, 'tutor')}시간`,
    '월별 알바(세전→실수령, 급여일) / 과외:',
    ...rows.map((r) => `  ${r.work.ym}: 알바 ${r.work.hours + r.work.estHours}시간 → 세전 ${won(r.work.gross)}(주휴 ${won(r.work.holiday)}, 야간 ${won(r.work.night)}) → 실수령 ${won(r.work.net)} (${r.work.payDate} 지급)${r.work.estimated ? ' [일부 추정]' : ''} / 과외 ${r.tutor.hours + r.tutor.estHours}시간 ${won(r.tutor.pay)}${r.tutor.estimated ? ' [일부 추정]' : ''}`)
  ];
  if (flow) {
    lines.push(`Flow 가계부: 이번 달(${flow.ym}, ${flow.day}/${flow.days}일) 수입 ${won(flow.cur.inc)}, 지출 ${won(flow.cur.exp)}${flow.pace ? `, 이 속도면 월 ${won(flow.pace)}` : ''}`);
    lines.push(`지난 3달 지출: ${flow.prev.map((x) => `${x.ym} ${won(x.exp)}`).join(', ')}${flow.avgExp ? ` (평균 ${won(flow.avgExp)})` : ''}`);
    if (flow.topCats.length) lines.push(`이번 달 지출 많은 분류: ${flow.topCats.map(([c, a]) => `${c} ${won(a)}`).join(', ')}`);
    lines.push(`고정 지출 월 ${won(flow.fixedExp)}, 입출금·예적금 잔액 합계 ${won(flow.cash)}`);
    if (flow.goals.length) lines.push(`Flow에 있는 목표: ${flow.goals.map((g) => `${g.name} ${won(g.saved)}/${won(g.target)}${g.due ? ` (${g.due})` : ''}`).join(', ')}`);
  } else lines.push('Flow 가계부: 아직 불러오지 않음');
  if (gc) lines.push(`저축 목표: ${gc.goal.name} ${won(gc.goal.amount)} (기한 ${gc.due}, 이미 모은 돈 ${won(gc.have)}) → 남은 ${won(gc.need)}, 주당 ${won(gc.perWeek)} 필요. 기한까지 들어올 돈 ${won(gc.inc.sum)}${gc.out ? `, 나갈 돈 추정 ${won(gc.out.sum)}` : ''} → ${gc.text}`);
  else lines.push('저축 목표: 아직 없음');
  return lines.join('\n');
}

export function moneyChatPrompt(state, flow, today, history, user) {
  const first = !history.length && !user;
  return buildChat({
    role: '지금은 보스의 머니 코치로서 알바·과외 수입, 지출, 저축 목표를 함께 본다.',
    facts: moneyFacts(state, flow, today),
    rules: [
      '수입 추정은 앱이 계산한 숫자만 쓴다. 숫자를 새로 만들지 않는다. 추정이라는 점은 필요할 때만 짧게.',
      '절약 조언은 [사실]의 지출 분류를 근거로 구체적으로 하나씩. 대학생 생활을 존중하고, 데이트·친구 약속을 무조건 줄이라고 하지 않는다.',
      '투자 상품 추천은 하지 않는다. 비상금(생활비 1달치)을 먼저 두는 원칙은 말해도 된다.',
      '저축 목표를 정하거나 바꾸자고 하면, 질문은 2개까지 하고 준비되면 설명 뒤에 JSON을 붙인다:',
      `\`\`\`json\n{"goal":{"name":"짧은 이름","amount":0,"due":"YYYY-MM-DD","start":0,"why":"한 문장"}}\n\`\`\``,
      `due 기본값은 ${ARC.end}(개강 전). start 는 이미 모아 둔 돈(모르면 0). 아직 정할 때가 아니면 JSON 없이 대화.`
    ].join('\n'),
    history, user,
    task: first
      ? '대화를 시작한다. 이번 달·다음 달 들어올 돈과 지출 흐름을 2~3문장으로 요약하고, 저축 목표가 없으면 정하자고 제안하며 질문 1~2개를 한다.'
      : '보스의 말에 답한다. 목표를 정할 준비가 됐으면 JSON 을 붙인다.'
  });
}
export function moneyBriefPrompt(state, flow, today) {
  return buildChat({
    role: '지금은 보스의 머니 코치로서 짧은 점검을 한다.',
    facts: moneyFacts(state, flow, today),
    rules: '숫자는 [사실]에서만. 비난하지 않는다. 바로 할 수 있는 행동 하나를 준다.',
    task: '"• "로 시작하는 3줄: ① 이번 달 흐름 ② 저축 목표 상황 ③ 이번 주 할 일 하나.'
  });
}
export function readGoal(obj, today) {
  const g = obj && (obj.goal || obj);
  if (!g) return null;
  const amount = Math.round(num(g.amount, 0) / 1000) * 1000;
  if (!(amount >= 10000 && amount <= 100000000)) return null;
  const due = isYmd(g.due) && g.due > today ? g.due : ARC.end;
  return { name: String(g.name || '저축 목표').slice(0, 20), amount, due, start: Math.max(0, Math.round(num(g.start, 0))), why: String(g.why || '').slice(0, 160) };
}
