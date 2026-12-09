/* 여러 캘린더 연결 — 캘린더마다 역할을 정한다
 *  work  : 이 캘린더의 일정은 모두 근무(알바)
 *  tutor : 모두 과외
 *  auto  : 제목에 정해 둔 단어가 있을 때만 근무·과외로 본다
 *  info  : 브리핑에 일정으로만 보여 준다 (근무로 세지 않음)
 * 근무·과외 일정은 「이번 주」 근무로 자동 반영되고 운동 배치에 쓰인다.
 * AI 에는 일정 제목을 보내지 않는다 — 시간과 캘린더 이름만. */
import { uid, addDays, weekStart, spanHours } from './core.js';
import { eventsBetween, shiftKindOf } from './ics.js';

export const ROLES = {
  work: { name: '알바 — 전부 근무', short: '근무' },
  tutor: { name: '과외 — 전부 과외', short: '과외' },
  auto: { name: '단어로 알아보기', short: '자동' },
  info: { name: '브리핑에만 표시', short: '일정' }
};
export const MAX_CALENDARS = 10;
export const SYNC_DAYS = 21;          // 오늘부터 3주치 근무를 맞춘다

export function guessRole(name) {
  const n = String(name || '');
  if (/과외|레슨/.test(n)) return 'tutor';
  if (/알바|아르바이트|근무|출근|시프트|shift|work/i.test(n)) return 'work';
  if (/운동|헬스|PT/i.test(n)) return 'info';
  return 'auto';
}

export function cleanCalendar(c) {
  const url = String(c?.url || '').trim();
  if (!/^(webcal|https?):\/\/\S+$/i.test(url)) return null;
  return {
    id: String(c.id || uid()),
    name: String(c.name || '캘린더').trim().slice(0, 20) || '캘린더',
    url,
    role: ROLES[c.role] ? c.role : 'auto'
  };
}

export function calendarsOf(settings) {
  const list = Array.isArray(settings.calendars) ? settings.calendars.map(cleanCalendar).filter(Boolean) : [];
  return list.slice(0, MAX_CALENDARS);
}

/* 캘린더별 일정(파싱된 원본)을 기간으로 펼치고 어느 캘린더인지 표시 */
export function expandAll(loaded, from, to) {
  const out = [];
  (loaded || []).forEach(({ cal, raw }) => {
    eventsBetween(raw || [], from, to).forEach((e) => out.push({ ...e, cal: cal.id, calName: cal.name, role: cal.role }));
  });
  return out.sort((a, b) => a.ms - b.ms);
}

export function kindOfEvent(e, settings) {
  if (e.allDay) return null;
  if (e.role === 'work') return 'work';
  if (e.role === 'tutor') return 'tutor';
  if (e.role === 'info') return null;
  return shiftKindOf(e.title, settings);
}

export const shiftKey = (e) => `${e.cal}|${e.uid || e.title}|${e.date}|${e.start}`;

/* 캘린더 → 근무 목록 맞추기
 * - 오늘 이후 SYNC_DAYS 일 안의 캘린더 근무를 state.shifts 에 넣고, 캘린더에서 사라진 건 뺀다
 * - 불러오기에 성공한 캘린더에서 온 근무만 건드린다(실패한 캘린더의 근무는 그대로)
 * - 직접 넣은 근무는 건드리지 않는다. 직접 지운 캘린더 근무는 다시 넣지 않는다
 * 반환: 바뀐 주(월요일) 목록 */
export function syncShifts(state, events, okCalIds, today) {
  const end = addDays(today, SYNC_DAYS - 1);
  const hidden = new Set(state.settings.icsHidden || []);
  const want = new Map();
  events.forEach((e) => {
    if (e.date < today || e.date > end) return;
    const kind = kindOfEvent(e, state.settings);
    if (!kind || !e.start || !e.end || spanHours(e.start, e.end) <= 0) return;
    const key = shiftKey(e);
    if (hidden.has(key)) return;
    want.set(key, { kind, date: e.date, start: e.start, end: e.end, label: String(e.title).slice(0, 20), cal: e.cal });
  });
  const ok = new Set(okCalIds);
  const touched = new Set();
  const keep = [];
  state.shifts.forEach((s) => {
    const mine = s.src === 'ics' && s.date >= today && s.date <= end && (!s.cal || ok.has(s.cal));
    if (!mine) { keep.push(s); return; }
    const w = s.key && want.get(s.key);
    if (w) {
      if (w.start !== s.start || w.end !== s.end || w.kind !== s.kind) { Object.assign(s, w); touched.add(weekStart(s.date)); }
      want.delete(s.key); keep.push(s);
    } else if (!s.key) {
      // 예전 방식(수동 불러오기)으로 들어온 근무: 같은 날·같은 시작이면 이어받는다
      const hit = [...want.entries()].find(([, v]) => v.date === s.date && v.start === s.start);
      if (hit) { Object.assign(s, hit[1], { key: hit[0] }); want.delete(hit[0]); keep.push(s); }
      else touched.add(weekStart(s.date));
    } else touched.add(weekStart(s.date));          // 캘린더에서 사라짐 → 뺀다
  });
  want.forEach((v, key) => {
    // 같은 시간에 직접 넣은 근무가 있으면 중복으로 넣지 않는다
    if (keep.some((s) => s.date === v.date && s.start === v.start)) return;
    keep.push({ id: uid(), ...v, src: 'ics', key });
    touched.add(weekStart(v.date));
  });
  state.shifts = keep;
  return [...touched];
}

/* 사용자가 캘린더에서 온 근무를 지우면 다음 동기화 때 다시 넣지 않는다 */
export function hideShift(state, s) {
  if (s.src !== 'ics' || !s.key) return;
  const h = (state.settings.icsHidden || []).filter((k) => k !== s.key);
  h.push(s.key);
  state.settings.icsHidden = h.slice(-200);
}
