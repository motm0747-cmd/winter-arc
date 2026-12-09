/* ═══════════════════════════════════════════════════════════════════════
 * Winter Arc — iCalendar(.ics) 읽기
 *
 * 애플 캘린더의 '공개 캘린더' 링크나 구글 캘린더의 비공개 iCal 주소가 주는
 * 텍스트를 일정 목록으로 바꾼다. 반복 일정(RRULE)·제외일(EXDATE)·
 * 개별 수정(RECURRENCE-ID)·하루 종일 일정·시간대(TZID)를 다룬다.
 * 결과의 날짜·시각은 이 기기의 시간대 기준이다.
 * ═══════════════════════════════════════════════════════════════════════ */
import { pad, ymd, addDays, parseYmd } from './core.js';

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const MAX_ITER = 4000;

function unfold(text) {
  return String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}
const unescapeText = (v) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();

function parseLine(line) {
  const i = line.indexOf(':');
  if (i < 0) return null;
  const head = line.slice(0, i), value = line.slice(i + 1);
  const [name, ...ps] = head.split(';');
  const params = {};
  ps.forEach((p) => { const j = p.indexOf('='); if (j > 0) params[p.slice(0, j).toUpperCase()] = p.slice(j + 1).replace(/^"|"$/g, ''); });
  return { name: name.toUpperCase(), params, value };
}

/* 시간대 tz 에서 본 벽시계 시각 → 실제 순간(ms). Intl 로 오프셋을 구한다 */
function tzOffsetMs(tz, utcMs) {
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const p = {}; f.formatToParts(new Date(utcMs)).forEach((x) => { p[x.type] = x.value; });
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
    return asUtc - utcMs;
  } catch (e) { return null; }
}

/* 값 → { ms(순간) | null, allDay, date(로컬 YYYY-MM-DD), time('HH:MM'|null) } */
export function parseDate(value, params = {}) {
  const v = String(value || '').trim();
  if (params.VALUE === 'DATE' || /^\d{8}$/.test(v)) {
    const date = `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
    return { allDay: true, date, time: null, ms: parseYmd(date).getTime() };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(v);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = [+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0)];
  let ms;
  if (m[7]) ms = Date.UTC(y, mo - 1, d, h, mi, s);
  else if (params.TZID) {
    const guess = Date.UTC(y, mo - 1, d, h, mi, s);
    const off = tzOffsetMs(params.TZID, guess);
    ms = off == null ? new Date(y, mo - 1, d, h, mi, s).getTime() : guess - off;
    const off2 = off == null ? null : tzOffsetMs(params.TZID, ms);   // 서머타임 경계 보정
    if (off2 != null && off2 !== off) ms = guess - off2;
  } else ms = new Date(y, mo - 1, d, h, mi, s).getTime();
  const local = new Date(ms);
  return { allDay: false, ms, date: ymd(local), time: `${pad(local.getHours())}:${pad(local.getMinutes())}` };
}

function parseDuration(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v || '').trim());
  if (!m) return 0;
  const sign = m[1] === '-' ? -1 : 1;
  return sign * ((+m[2] || 0) * 7 * 864e5 + (+m[3] || 0) * 864e5 + (+m[4] || 0) * 36e5 + (+m[5] || 0) * 6e4 + (+m[6] || 0) * 1e3);
}

function parseRule(v) {
  const r = {};
  String(v || '').split(';').forEach((kv) => { const [k, val] = kv.split('='); if (k && val != null) r[k.toUpperCase()] = val; });
  return r;
}

export function parseICS(text) {
  const lines = unfold(text);
  const events = [];
  let cur = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = { exdates: [] }; continue; }
    if (line === 'END:VEVENT') { if (cur && cur.start) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const p = parseLine(line);
    if (!p) continue;
    switch (p.name) {
      case 'UID': cur.uid = p.value.trim(); break;
      case 'SUMMARY': cur.title = unescapeText(p.value); break;
      case 'LOCATION': cur.location = unescapeText(p.value); break;
      case 'DTSTART': cur.start = parseDate(p.value, p.params); break;
      case 'DTEND': cur.end = parseDate(p.value, p.params); break;
      case 'DURATION': cur.duration = parseDuration(p.value); break;
      case 'RRULE': cur.rrule = parseRule(p.value); break;
      case 'EXDATE': p.value.split(',').forEach((x) => { const d = parseDate(x, p.params); if (d) cur.exdates.push(d); }); break;
      case 'RECURRENCE-ID': cur.recurrenceId = parseDate(p.value, p.params); break;
      case 'STATUS': cur.cancelled = /CANCELLED/i.test(p.value); break;
      default: break;
    }
  }
  return events;
}

const keyOf = (d) => (d.allDay ? d.date : String(d.ms));

/* 반복 일정의 발생 시각(시작 ms)들 — [fromMs, toMs) 와 겹칠 수 있는 것만 */
function occurrences(ev, fromMs, toMs, len) {
  const st = ev.start;
  if (!ev.rrule) return [st.ms];
  const r = ev.rrule;
  const freq = r.FREQ, interval = Math.max(1, +r.INTERVAL || 1);
  const count = r.COUNT ? +r.COUNT : Infinity;
  let untilMs = Infinity;
  if (r.UNTIL) {
    const u = parseDate(r.UNTIL);
    if (u) untilMs = u.allDay ? u.ms + 12 * 36e5 - 1 : u.ms;     // 날짜만 있으면 그날 끝까지
  }
  const base = new Date(st.ms);
  const hh = base.getHours(), mm = base.getMinutes();
  const byday = r.BYDAY ? r.BYDAY.split(',') : null;
  const bymd = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : null;
  const at = (y, m, d) => new Date(y, m, d, hh, mm).getTime();
  const out = [];
  let n = 0, iter = 0;
  const push = (ms) => {
    if (ms < st.ms) return true;
    if (ms > untilMs || n >= count) return false;
    n++;
    if (ms + len > fromMs && ms < toMs) out.push(ms);
    return ms < toMs;
  };
  if (freq === 'DAILY') {
    for (let d = new Date(st.ms); iter++ < MAX_ITER; d.setDate(d.getDate() + interval)) {
      if (byday && !byday.includes(DAYS[d.getDay()])) continue;
      if (!push(at(d.getFullYear(), d.getMonth(), d.getDate()))) break;
    }
  } else if (freq === 'WEEKLY') {
    const days = (byday || [DAYS[base.getDay()]]).map((x) => DAYS.indexOf(x.slice(-2))).filter((x) => x >= 0).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    const wkst = new Date(base.getFullYear(), base.getMonth(), base.getDate() - ((base.getDay() + 6) % 7));
    outer: for (let w = new Date(wkst); iter++ < MAX_ITER; w.setDate(w.getDate() + 7 * interval)) {
      for (const dd of days) {
        const t = new Date(w.getFullYear(), w.getMonth(), w.getDate() + ((dd + 6) % 7));
        if (!push(at(t.getFullYear(), t.getMonth(), t.getDate()))) break outer;
      }
    }
  } else if (freq === 'MONTHLY') {
    for (let k = 0; iter++ < MAX_ITER; k += interval) {
      const y = base.getFullYear(), m = base.getMonth() + k;
      const first = new Date(y, m, 1), dim = new Date(y, m + 1, 0).getDate();
      let ds = [];
      if (bymd) ds = bymd.map((x) => (x < 0 ? dim + x + 1 : x)).filter((x) => x >= 1 && x <= dim);
      else if (byday) {
        byday.forEach((b) => {
          const mm2 = /^([+-]?\d)?([A-Z]{2})$/.exec(b); if (!mm2) return;
          const wd = DAYS.indexOf(mm2[2]); const ord = mm2[1] ? +mm2[1] : 0;
          const all = []; for (let d = 1; d <= dim; d++) if (new Date(first.getFullYear(), first.getMonth(), d).getDay() === wd) all.push(d);
          if (!ord) ds.push(...all); else { const x = ord > 0 ? all[ord - 1] : all[all.length + ord]; if (x) ds.push(x); }
        });
      } else if (base.getDate() <= dim) ds = [base.getDate()];
      ds.sort((a, b) => a - b);
      let stop = false;
      for (const d of ds) { if (!push(at(first.getFullYear(), first.getMonth(), d))) { stop = true; break; } }
      if (stop) break;
    }
  } else if (freq === 'YEARLY') {
    for (let k = 0; iter++ < MAX_ITER; k += interval) {
      const y = base.getFullYear() + k;
      if (base.getMonth() === 1 && base.getDate() === 29 && new Date(y, 1, 29).getMonth() !== 1) continue;
      if (!push(at(y, base.getMonth(), base.getDate()))) break;
    }
  } else return [st.ms];
  return out;
}

/* from~to(포함) 날짜 범위의 일정 인스턴스. 정렬해서 돌려준다 */
export function eventsBetween(events, from, to) {
  const fromMs = parseYmd(from).getTime() - 12 * 36e5;
  const toMs = parseYmd(addDays(to, 1)).getTime() - 12 * 36e5;
  const overrides = {};
  events.filter((e) => e.recurrenceId && e.uid).forEach((e) => { (overrides[e.uid] = overrides[e.uid] || {})[keyOf(e.recurrenceId)] = e; });
  const out = [];
  const emit = (ev, startMs) => {
    if (ev.cancelled) return;
    const allDay = ev.start.allDay;
    let len;
    if (ev.end) len = ev.end.ms - ev.start.ms;
    else if (ev.duration) len = ev.duration;
    else len = allDay ? 864e5 : 0;
    const s = new Date(startMs), e = new Date(startMs + Math.max(0, len));
    // 하루 종일 일정은 끝 날짜가 '다음 날'(배타)이다
    const endDate = allDay ? addDays(ymd(s), Math.max(1, Math.round(len / 864e5)) - 1) : ymd(e);
    out.push({
      title: ev.title || '(제목 없음)', location: ev.location || '', uid: ev.uid || '',
      date: ymd(s), endDate, allDay,
      start: allDay ? null : `${pad(s.getHours())}:${pad(s.getMinutes())}`,
      end: allDay ? null : `${pad(e.getHours())}:${pad(e.getMinutes())}`,
      ms: startMs
    });
  };
  events.forEach((ev) => {
    if (ev.recurrenceId) return;
    const len = ev.end ? ev.end.ms - ev.start.ms : (ev.duration || (ev.start.allDay ? 864e5 : 0));
    const ex = new Set(ev.exdates.map(keyOf));
    occurrences(ev, fromMs, toMs, len).forEach((ms) => {
      const k = ev.start.allDay ? ymd(new Date(ms)) : String(ms);
      if (ex.has(k)) return;
      const ov = ev.uid && overrides[ev.uid] && overrides[ev.uid][k];
      if (ov) return;                      // 수정된 회차는 아래에서 따로
      emit(ev, ms);
    });
  });
  Object.values(overrides).forEach((m) => Object.values(m).forEach((ov) => {
    const len = ov.end ? ov.end.ms - ov.start.ms : (ov.duration || 0);
    if (ov.start.ms + len > fromMs && ov.start.ms < toMs) emit(ov, ov.start.ms);
  }));
  return out.sort((a, b) => (a.allDay === b.allDay ? a.ms - b.ms : a.allDay ? -1 : 1));
}

/* 그날 걸쳐 있는 일정 (여러 날 하루 종일 일정 포함) */
export function eventsOn(list, date) {
  return list.filter((e) => e.date <= date && e.endDate >= date);
}

/* 제목으로 근무·과외를 알아본다 */
export function shiftKindOf(title, settings) {
  const t = String(title || '');
  const has = (ws) => (ws || []).some((w) => w && t.includes(w));
  if (has(settings.tutorWords)) return 'tutor';
  if (has(settings.shiftWords)) return 'work';
  return null;
}
